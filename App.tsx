import React, {useEffect} from 'react';
import {Platform} from 'react-native';
import BootSplash from 'react-native-bootsplash';
import AppNavigator from './src/navigation/AppNavigator';

export default function App() {
  useEffect(() => {
    if (Platform.OS === 'android') {
      void BootSplash.hide({fade: true});
    }
  }, []);

  return <AppNavigator />;
}
