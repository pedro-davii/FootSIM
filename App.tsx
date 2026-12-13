import React, { useCallback, useRef, useState } from 'react';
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
import { Team } from './src/types/game';
import { saveCareer, StoredCareer } from './src/storage/careerStorage';

interface ActiveCareerSession {
  team: Team;
  career: StoredCareer;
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

  const [activeSession, setActiveSession] =
    useState<ActiveCareerSession | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCareerUpdated = useCallback((updated: StoredCareer) => {
    setActiveSession((prev) =>
      prev ? { ...prev, career: updated } : prev
    );
    // Debounce de 200ms evita race conditions ao arrastar jogadores no campo tático
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveCareer(updated).catch(() => {});
    }, 200);
  }, []);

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
      {activeSession ? (
        <CareerHomeScreen
          team={activeSession.team}
          career={activeSession.career}
          onCareerUpdated={handleCareerUpdated}
          onBackToMenu={() => setActiveSession(null)}
        />
      ) : (
        <MainMenuScreen
          onContinueCareer={(team, career) =>
            setActiveSession({ team, career })
          }
        />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#0A111B',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
