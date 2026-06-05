# Greek Freestyle Rap Training

A React Native + Expo freestyle trainer for practicing Greek rap delivery on beat.

## Features

- Beat selection from `data/beats.json`
- BPM-synced target word rotation: one rhyme target every 4 bars
- Dark, high-contrast hip-hop inspired UI
- Countdown/progress bar synced to the active target word
- Microphone recording with local playback using `expo-av`

## Install

```bash
npm install
```

If you are adding these pieces to another Expo project, install the required packages:

```bash
npm install expo expo-av react react-native react-native-reanimated
npm install --save-dev typescript @types/react
```

Reanimated also needs the Babel plugin in `babel.config.js`:

```js
module.exports = function (api) {
  api.cache(true);

  return {
    presets: ['babel-preset-expo'],
    plugins: ['react-native-reanimated/plugin'],
  };
};
```

## Run

```bash
npm start
```

Then open the app in Expo Go, an Android emulator, or an iOS simulator.

## Beat data

The beat library lives in `data/beats.json`. Each beat has:

- `bpm`: used to calculate target timing
- `audioUri`: remote or local beat audio URI
- `rhyme_chain`: Greek words to cycle through while the beat plays

The trainer currently assumes 4 beats per bar and 4 bars per word, so each target word is shown for `16 * (60000 / bpm)` milliseconds.
