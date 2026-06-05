import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Audio, AVPlaybackStatus } from 'expo-av';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import beats from '../data/beats.json';

type Beat = {
  id: string;
  title: string;
  bpm: number;
  vibe: string;
  audioUri: string;
  rhyme_chain: string[];
};

const beatLibrary = beats as Beat[];

const BEATS_PER_BAR = 4;
const BARS_PER_WORD = 4;

const getWordDurationMs = (bpm: number) => (60_000 / bpm) * BEATS_PER_BAR * BARS_PER_WORD;

const formatSeconds = (milliseconds: number) => `${(milliseconds / 1000).toFixed(1)}s`;

export default function FreestyleGame() {
  const [selectedBeatIndex, setSelectedBeatIndex] = useState(0);
  const [targetIndex, setTargetIndex] = useState(0);
  const [isBeatLoading, setIsBeatLoading] = useState(false);
  const [isBeatPlaying, setIsBeatPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isStoppingRecording, setIsStoppingRecording] = useState(false);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [isRecordingPlaybackActive, setIsRecordingPlaybackActive] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const beatSoundRef = useRef<Audio.Sound | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordingPlaybackRef = useRef<Audio.Sound | null>(null);
  const targetIndexRef = useRef(0);

  const progress = useSharedValue(1);
  const wordScale = useSharedValue(1);

  const activeBeat = beatLibrary[selectedBeatIndex];
  const wordDurationMs = useMemo(() => getWordDurationMs(activeBeat.bpm), [activeBeat.bpm]);
  const currentTargetWord = activeBeat.rhyme_chain[targetIndex] ?? activeBeat.rhyme_chain[0];
  const nextTargetWord =
    activeBeat.rhyme_chain[(targetIndex + 1) % activeBeat.rhyme_chain.length] ?? '';

  const progressStyle = useAnimatedStyle(() => ({
    width: `${Math.max(0, Math.min(1, progress.value)) * 100}%`,
  }));

  const wordStyle = useAnimatedStyle(() => ({
    transform: [{ scale: wordScale.value }],
  }));

  const animateWordWindow = useCallback(
    (durationMs: number) => {
      cancelAnimation(progress);
      cancelAnimation(wordScale);

      progress.value = 1;
      progress.value = withTiming(0, {
        duration: durationMs,
        easing: Easing.linear,
      });

      wordScale.value = 1.08;
      wordScale.value = withTiming(1, {
        duration: 220,
        easing: Easing.out(Easing.cubic),
      });
    },
    [progress, wordScale],
  );

  const resetWordState = useCallback(() => {
    cancelAnimation(progress);
    cancelAnimation(wordScale);
    progress.value = 1;
    wordScale.value = 1;
    targetIndexRef.current = 0;
    setTargetIndex(0);
  }, [progress, wordScale]);

  const syncTargetWordFromPlayback = useCallback(
    (positionMillis: number) => {
      const nextIndex =
        Math.floor(positionMillis / wordDurationMs) % activeBeat.rhyme_chain.length;

      if (targetIndexRef.current !== nextIndex) {
        targetIndexRef.current = nextIndex;
        setTargetIndex(nextIndex);
        animateWordWindow(wordDurationMs);
      }
    },
    [activeBeat.rhyme_chain.length, animateWordWindow, wordDurationMs],
  );

  const unloadBeat = useCallback(async () => {
    const sound = beatSoundRef.current;

    if (!sound) {
      return;
    }

    sound.setOnPlaybackStatusUpdate(null);
    beatSoundRef.current = null;
    await sound.unloadAsync();
  }, []);

  const stopBeat = useCallback(async () => {
    try {
      await unloadBeat();
    } finally {
      setIsBeatPlaying(false);
      setIsBeatLoading(false);
      resetWordState();
    }
  }, [resetWordState, unloadBeat]);

  const handlePlaybackStatus = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) {
        if ('error' in status && status.error) {
          setErrorMessage(status.error);
        }
        return;
      }

      setIsBeatPlaying(status.isPlaying);

      if (status.isPlaying) {
        syncTargetWordFromPlayback(status.positionMillis);
      }
    },
    [syncTargetWordFromPlayback],
  );

  const startBeat = useCallback(async () => {
    setErrorMessage(null);
    setIsBeatLoading(true);

    try {
      await unloadBeat();
      resetWordState();

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const { sound } = await Audio.Sound.createAsync(
        { uri: activeBeat.audioUri },
        {
          isLooping: true,
          progressUpdateIntervalMillis: 100,
          shouldPlay: true,
        },
        handlePlaybackStatus,
      );

      beatSoundRef.current = sound;
      targetIndexRef.current = 0;
      setTargetIndex(0);
      animateWordWindow(wordDurationMs);
      setIsBeatPlaying(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not start the beat.');
      await unloadBeat();
      resetWordState();
    } finally {
      setIsBeatLoading(false);
    }
  }, [
    activeBeat.audioUri,
    animateWordWindow,
    handlePlaybackStatus,
    resetWordState,
    unloadBeat,
    wordDurationMs,
  ]);

  const toggleBeat = useCallback(async () => {
    if (isBeatPlaying || isBeatLoading) {
      await stopBeat();
      return;
    }

    await startBeat();
  }, [isBeatLoading, isBeatPlaying, startBeat, stopBeat]);

  const selectBeat = useCallback(
    async (index: number) => {
      if (index === selectedBeatIndex) {
        return;
      }

      await stopBeat();
      setSelectedBeatIndex(index);
    },
    [selectedBeatIndex, stopBeat],
  );

  const stopRecordingPlayback = useCallback(async () => {
    const sound = recordingPlaybackRef.current;

    if (!sound) {
      return;
    }

    sound.setOnPlaybackStatusUpdate(null);
    recordingPlaybackRef.current = null;
    setIsRecordingPlaybackActive(false);
    await sound.unloadAsync();
  }, []);

  const startRecording = useCallback(async () => {
    setErrorMessage(null);

    try {
      const permission = await Audio.requestPermissionsAsync();

      if (!permission.granted) {
        setErrorMessage('Microphone permission is required to record your freestyle.');
        return;
      }

      await stopRecordingPlayback();
      setRecordingUri(null);

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: false,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
      );

      recordingRef.current = recording;
      setIsRecording(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not start recording.');
      recordingRef.current = null;
      setIsRecording(false);
    }
  }, [stopRecordingPlayback]);

  const stopRecording = useCallback(async () => {
    const recording = recordingRef.current;

    if (!recording || isStoppingRecording) {
      return;
    }

    setIsStoppingRecording(true);
    setErrorMessage(null);

    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();

      recordingRef.current = null;
      setRecordingUri(uri);
      setIsRecording(false);

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not stop recording.');
    } finally {
      setIsStoppingRecording(false);
    }
  }, [isStoppingRecording]);

  const toggleRecording = useCallback(async () => {
    if (isRecording) {
      await stopRecording();
      return;
    }

    await startRecording();
  }, [isRecording, startRecording, stopRecording]);

  const playRecording = useCallback(async () => {
    if (!recordingUri) {
      return;
    }

    if (isRecordingPlaybackActive) {
      await stopRecordingPlayback();
      return;
    }

    setErrorMessage(null);

    try {
      const { sound } = await Audio.Sound.createAsync(
        { uri: recordingUri },
        { shouldPlay: true },
      );

      recordingPlaybackRef.current = sound;
      setIsRecordingPlaybackActive(true);
      sound.setOnPlaybackStatusUpdate(async (status) => {
        if (status.isLoaded && status.didJustFinish) {
          await stopRecordingPlayback();
        }
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not play recording.');
      await stopRecordingPlayback();
    }
  }, [isRecordingPlaybackActive, recordingUri, stopRecordingPlayback]);

  useEffect(() => {
    return () => {
      cancelAnimation(progress);
      cancelAnimation(wordScale);
      beatSoundRef.current?.unloadAsync();
      recordingPlaybackRef.current?.unloadAsync();
      recordingRef.current?.stopAndUnloadAsync();
    };
  }, [progress, wordScale]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>Greek Freestyle Rap Training</Text>
          <Text style={styles.title}>Rhyme on beat.</Text>
          <Text style={styles.subtitle}>
            Every target word stays live for 4 bars. Hit it before the bar burns down.
          </Text>
        </View>

        <View style={styles.beatPicker}>
          {beatLibrary.map((beat, index) => {
            const isSelected = index === selectedBeatIndex;

            return (
              <Pressable
                key={beat.id}
                onPress={() => selectBeat(index)}
                style={[styles.beatCard, isSelected && styles.beatCardSelected]}
              >
                <Text style={[styles.beatTitle, isSelected && styles.beatTitleSelected]}>
                  {beat.title}
                </Text>
                <Text style={styles.beatMeta}>
                  {beat.bpm} BPM · {beat.vibe}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.stage}>
          <View style={styles.stageTopRow}>
            <View>
              <Text style={styles.stageLabel}>Target word</Text>
              <Text style={styles.stageMeta}>
                4 bars · {formatSeconds(wordDurationMs)} · {activeBeat.bpm} BPM
              </Text>
            </View>
            <View style={[styles.liveBadge, isBeatPlaying && styles.liveBadgeActive]}>
              <Text style={[styles.liveBadgeText, isBeatPlaying && styles.liveBadgeTextActive]}>
                {isBeatPlaying ? 'LIVE' : 'READY'}
              </Text>
            </View>
          </View>

          <Animated.Text style={[styles.targetWord, wordStyle]}>
            {currentTargetWord}
          </Animated.Text>

          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressFill, progressStyle]} />
          </View>

          <View style={styles.chainPreview}>
            <Text style={styles.chainLabel}>Up next</Text>
            <Text style={styles.nextWord}>{nextTargetWord}</Text>
          </View>

          <Pressable
            onPress={toggleBeat}
            disabled={isBeatLoading}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.buttonPressed,
              isBeatPlaying && styles.stopButton,
              isBeatLoading && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {isBeatLoading ? 'Loading beat...' : isBeatPlaying ? 'Stop beat' : 'Start beat'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.recorderPanel}>
          <View>
            <Text style={styles.panelTitle}>Record your take</Text>
            <Text style={styles.panelCopy}>
              Capture your freestyle over the beat, then play it back for review.
            </Text>
          </View>

          <View style={styles.recordControls}>
            <Pressable
              onPress={toggleRecording}
              disabled={isStoppingRecording}
              style={({ pressed }) => [
                styles.recordButton,
                isRecording && styles.recordButtonActive,
                pressed && styles.buttonPressed,
                isStoppingRecording && styles.buttonDisabled,
              ]}
            >
              <View style={[styles.recordDot, isRecording && styles.recordDotActive]} />
              <Text style={styles.recordButtonText}>
                {isStoppingRecording ? 'Saving...' : isRecording ? 'Stop record' : 'Record'}
              </Text>
            </Pressable>

            <Pressable
              onPress={playRecording}
              disabled={!recordingUri || isRecording}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
                (!recordingUri || isRecording) && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.secondaryButtonText}>
                {isRecordingPlaybackActive ? 'Stop playback' : 'Play take'}
              </Text>
            </Pressable>
          </View>

          {recordingUri ? (
            <Text style={styles.savedText}>Saved locally: {recordingUri}</Text>
          ) : (
            <Text style={styles.savedTextMuted}>No take recorded yet.</Text>
          )}
        </View>

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#07070a',
  },
  container: {
    gap: 22,
    padding: 20,
    paddingBottom: 42,
  },
  header: {
    gap: 8,
    paddingTop: 12,
  },
  eyebrow: {
    color: '#ff2d55',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  title: {
    color: '#f8f8ff',
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: -1.4,
  },
  subtitle: {
    color: '#a5a6b8',
    fontSize: 16,
    lineHeight: 23,
  },
  beatPicker: {
    gap: 10,
  },
  beatCard: {
    backgroundColor: '#111118',
    borderColor: '#242432',
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
  },
  beatCardSelected: {
    backgroundColor: '#19131d',
    borderColor: '#ff2d55',
  },
  beatTitle: {
    color: '#f4f4fa',
    fontSize: 17,
    fontWeight: '800',
  },
  beatTitleSelected: {
    color: '#ffffff',
  },
  beatMeta: {
    color: '#8f90a2',
    fontSize: 13,
    marginTop: 5,
  },
  stage: {
    backgroundColor: '#101015',
    borderColor: '#2b2b38',
    borderRadius: 28,
    borderWidth: 1,
    gap: 20,
    overflow: 'hidden',
    padding: 22,
    shadowColor: '#ff2d55',
    shadowOpacity: 0.16,
    shadowRadius: 24,
  },
  stageTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  stageLabel: {
    color: '#f5f5fb',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  stageMeta: {
    color: '#838497',
    fontSize: 12,
    marginTop: 4,
  },
  liveBadge: {
    backgroundColor: '#20202a',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  liveBadgeActive: {
    backgroundColor: '#2cff7a',
  },
  liveBadgeText: {
    color: '#8f90a2',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  liveBadgeTextActive: {
    color: '#08120b',
  },
  targetWord: {
    color: '#ffffff',
    fontSize: 58,
    fontWeight: '900',
    letterSpacing: -1.8,
    textAlign: 'center',
    textShadowColor: 'rgba(255, 45, 85, 0.45)',
    textShadowOffset: { height: 0, width: 0 },
    textShadowRadius: 22,
  },
  progressTrack: {
    backgroundColor: '#242432',
    borderRadius: 999,
    height: 12,
    overflow: 'hidden',
  },
  progressFill: {
    backgroundColor: '#ff2d55',
    borderRadius: 999,
    height: '100%',
  },
  chainPreview: {
    alignItems: 'center',
    backgroundColor: '#151520',
    borderRadius: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 14,
  },
  chainLabel: {
    color: '#77788c',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  nextWord: {
    color: '#f4f4fa',
    fontSize: 18,
    fontWeight: '900',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#ff2d55',
    borderRadius: 18,
    paddingVertical: 16,
  },
  stopButton: {
    backgroundColor: '#f4f4fa',
  },
  primaryButtonText: {
    color: '#09090d',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  recorderPanel: {
    backgroundColor: '#0d0d12',
    borderColor: '#252532',
    borderRadius: 24,
    borderWidth: 1,
    gap: 18,
    padding: 18,
  },
  panelTitle: {
    color: '#f4f4fa',
    fontSize: 20,
    fontWeight: '900',
  },
  panelCopy: {
    color: '#8c8da0',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  recordControls: {
    flexDirection: 'row',
    gap: 12,
  },
  recordButton: {
    alignItems: 'center',
    backgroundColor: '#1b1b25',
    borderColor: '#353546',
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    paddingVertical: 14,
  },
  recordButtonActive: {
    backgroundColor: '#2a0d17',
    borderColor: '#ff2d55',
  },
  recordDot: {
    backgroundColor: '#6d6e80',
    borderRadius: 999,
    height: 10,
    width: 10,
  },
  recordDotActive: {
    backgroundColor: '#ff2d55',
  },
  recordButtonText: {
    color: '#f4f4fa',
    fontSize: 14,
    fontWeight: '900',
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#f4f4fa',
    borderRadius: 16,
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 14,
  },
  secondaryButtonText: {
    color: '#09090d',
    fontSize: 14,
    fontWeight: '900',
  },
  buttonPressed: {
    opacity: 0.78,
    transform: [{ scale: 0.99 }],
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  savedText: {
    color: '#8f90a2',
    fontSize: 11,
  },
  savedTextMuted: {
    color: '#626377',
    fontSize: 12,
  },
  errorText: {
    backgroundColor: '#2a0d17',
    borderColor: '#ff2d55',
    borderRadius: 14,
    borderWidth: 1,
    color: '#ffd7df',
    padding: 12,
  },
});
