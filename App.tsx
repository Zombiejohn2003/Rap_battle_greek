import { StatusBar, StyleSheet, View } from 'react-native';

import FreestyleGame from './components/FreestyleGame';

export default function App() {
  return (
    <View style={styles.app}>
      <StatusBar barStyle="light-content" />
      <FreestyleGame />
    </View>
  );
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
    backgroundColor: '#07070a',
  },
});
