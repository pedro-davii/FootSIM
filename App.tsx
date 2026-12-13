import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
  Outfit_800ExtraBold,
  Outfit_900Black,
} from '@expo-google-fonts/outfit';
import { MainMenuScreen } from './src/screens/MainMenuScreen';
import { CareerHomeScreen } from './src/screens/CareerHomeScreen';
import { CareerSave, Team } from './src/types/game';

interface ActiveCareerSession {
  team: Team;
  save: CareerSave;
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
    Outfit_900Black,
  });

  const [activeCareer, setActiveCareer] = useState<ActiveCareerSession | null>(null);

  if (!fontsLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#FFFFFF" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" hidden />
      {activeCareer ? (
        <CareerHomeScreen
          team={activeCareer.team}
          save={activeCareer.save}
          onBackToMenu={() => setActiveCareer(null)}
        />
      ) : (
        <MainMenuScreen
          onContinueCareer={(team, save) => setActiveCareer({ team, save })}
        />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#0A0D12',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
