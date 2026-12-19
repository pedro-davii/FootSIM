import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, View } from 'react-native';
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
import { CareerHomeScreen, SaveStateContext } from './src/screens/CareerHomeScreen';
import { Team } from './src/types/game';
import { saveCareer, StoredCareer } from './src/storage/careerStorage';

const CareerScreen = React.memo(CareerHomeScreen);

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

  const [saveState,setSaveState] = useState<'Salvo'|'Salvando…'|'Não salvo'>('Salvo');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dirtySince = useRef(0);
  const pending = useRef<StoredCareer | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);

  const flush = useCallback((): Promise<boolean> => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    dirtySince.current = 0;
    if (saving.current) return saving.current;
    if (!pending.current) return Promise.resolve(true);
    setSaveState('Salvando…');
    saving.current = (async () => {
      try {
        while (pending.current) {
          const snapshot = pending.current;
          await saveCareer(snapshot);
          if (pending.current === snapshot) {
            pending.current = null;
            dirtySince.current=0;
          }
        }
        setSaveState('Salvo');
        return true;
      } catch (error) {
        setSaveState('Não salvo');
        const reason = error instanceof Error ? error.message : String(error);
        Alert.alert('Carreira não salva', 'Seu progresso continua aberto. Tente novamente antes de sair.\n\n'+reason.slice(0,220), [
          { text: 'Voltar ao jogo' },
          { text: 'Tentar novamente', onPress: () => { void flush(); } },
        ]);
        return false;
      } finally {
        saving.current = null;
      }
    })();
    return saving.current;
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') void flush();
    });
    return () => {
      subscription.remove();
      void flush();
    };
  }, [flush]);

  const handleCareerUpdated = useCallback((updated: StoredCareer) => {
    setActiveSession(prev => prev ? { ...prev, career: updated } : prev);
    pending.current = updated;
    setSaveState('Salvando…');
    // Agrupa os dias da simulação. Sair do jogo ou voltar ao menu continua forçando a gravação.
    if(saving.current)return;
    const now=Date.now();
    if(!dirtySince.current)dirtySince.current=now;
    if(saveTimerRef.current)clearTimeout(saveTimerRef.current);
    const delay=Math.max(0,Math.min(550,dirtySince.current+1800-now));
    saveTimerRef.current=setTimeout(()=>{void flush();},delay);
  }, [flush]);

  const backToMenu = useCallback(async () => {
    if (await flush() && !pending.current) setActiveSession(null);
  }, [flush]);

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
        <SaveStateContext.Provider value={saveState}>
          <CareerScreen
            team={activeSession.team}
            career={activeSession.career}
            retrySave={flush}
            onCareerUpdated={handleCareerUpdated}
            onBackToMenu={backToMenu}
          />
        </SaveStateContext.Provider>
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
