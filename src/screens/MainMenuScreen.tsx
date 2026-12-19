import { leagues, europeLeague } from '../data/world';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WORLD as TEAMS, SERIE_A_TEAMS, SERIE_B_TEAMS } from '../engine/divisions';
import { Team } from '../types/game';
import { TeamCrest } from '../components/TeamCrest';
import { BackgroundTexture } from '../components/BackgroundTexture';
import {
  createNewStoredCareer,
  deleteAndListSummaries,
  loadCareerSummaries, loadCareer, type CareerSummary,
  saveCareer,
  StoredCareer,
} from '../storage/careerStorage';



interface MainMenuScreenProps {
  onContinueCareer: (team: Team, career: StoredCareer) => void;
}

export function MainMenuScreen({ onContinueCareer }: MainMenuScreenProps) {
  const { width, height } = useWindowDimensions();
  const [careers, setCareers] = useState<CareerSummary[]>([]);
  const [loadedStorage, setLoadedStorage] = useState(false);
  const [activeSaveId, setActiveSaveId] = useState<string>('');
  const [savesModalVisible, setSavesModalVisible] = useState(false);
  const [newCareerModalVisible, setNewCareerModalVisible] = useState(false);

  // Carrega saves reais salvos no AsyncStorage ao abrir o menu (NUNCA cria carreira fictícia pronta!)
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let mounted = true;
    loadCareerSummaries().then((loaded) => {
      if (!mounted) return;
      setCareers(loaded);
      if (loaded.length > 0) {
        setActiveSaveId(loaded[0].save.id);
      }
      setLoadedStorage(true);
    }).catch(() => {
      if (mounted) Alert.alert('Falha ao carregar carreiras', 'Não foi possível ler os dados salvos.', [
        { text: 'Tentar novamente', onPress: () => setRetry(n => n + 1) },
      ]);
    });
    return () => {
      mounted = false;
    };
  }, [retry]);

  const activeCareer = useMemo<CareerSummary | null>(
    () =>
      careers.length > 0
        ? careers.find((c) => c.save.id === activeSaveId) ?? careers[0]
        : null,
    [careers, activeSaveId]
  );

  const [division, setDivision] = useState(leagues[0]);
  const activeTeam = useMemo<Team | null>(
    () =>
      activeCareer
        ? TEAMS.find((t) => t.id === activeCareer.save.teamId) ?? TEAMS[0]
        : null,
    [activeCareer]
  );

  const activePosition = useMemo(() => {
    if (!activeCareer || !activeTeam) return 1;
    const idx = activeCareer.season.standings.findIndex(
      (s) => s.clubId === activeTeam.id
    );
    return idx >= 0 ? idx + 1 : 1;
  }, [activeCareer, activeTeam]);

  const isCompact = width < 680;
  const crestSize = Math.max(height * 1.12, width * 0.42);

  const [opening,setOpening]=useState(false);
  const handleContinueCareer = async () => {
    if(opening)return;
    if (!activeTeam || !activeCareer) {
      setNewCareerModalVisible(true);
      return;
    }
    setOpening(true);
    try{
      const full=await loadCareer(activeCareer.save.id);
      onContinueCareer(activeTeam,full);
    }catch{
      Alert.alert('Falha ao abrir a carreira','Confira o armazenamento e tente novamente.');
    }finally{setOpening(false);}
  };

  const handleStartNewCareer = async (team: Team) => {
    const fresh = createNewStoredCareer(team.id, 2027);
    try {
      await saveCareer(fresh);
    } catch {
      Alert.alert('Não foi possível salvar a nova carreira. Tente novamente.');
      return;
    }
    setCareers(prev => [fresh, ...prev]);
    setActiveSaveId(fresh.save.id);
    setNewCareerModalVisible(false);
    onContinueCareer(team, fresh);
  };

  const handleDeleteSave = async (saveId: string) => {
    let remaining: CareerSummary[];
    try {
      remaining = await deleteAndListSummaries(saveId);
    } catch {
      Alert.alert('Falha ao excluir ou atualizar a lista de carreiras.');
      setRetry(n => n + 1);
      return;
    }
    setCareers(remaining);
    if (remaining.length === 0) {
      setActiveSaveId('');
      setSavesModalVisible(false);
      return;
    }
    if (activeSaveId === saveId) {
      setActiveSaveId(remaining[0].save.id);
    }
  };

  // Garante contraste no fundo caso não haja save ou o clube seja branco/amarelo
  const bgColor = !activeTeam
    ? '#0E1726'
    : activeTeam.primaryColor === '#F8FAFC'
    ? '#141B26'
    : activeTeam.primaryColor === '#FACC15'
    ? '#854D0E'
    : activeTeam.primaryColor;

  return (
    <View pointerEvents={opening?'none':'auto'} style={[styles.root, { backgroundColor: bgColor }]}>
      <BackgroundTexture primaryColor={bgColor} />

      <SafeAreaView
        style={styles.safeArea}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <View style={[styles.content, isCompact && styles.contentCompact]}>
          <Text style={styles.brand}>FootSIM</Text>

          {!loadedStorage ? (
            <View style={styles.heroSection}>
              <Text style={styles.kicker}>CARREGANDO...</Text>
            </View>
          ) : activeCareer && activeTeam ? (
            <View style={styles.heroSection}>
              <Text style={styles.kicker}>CARREIRA ATUAL</Text>
              <Text
                style={[styles.teamName, isCompact && styles.teamNameCompact]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {activeTeam.name}
              </Text>
              <Text style={styles.subtitle}>
                {activeCareer.save.leagueName} {activeCareer.save.seasonYear} ·
                Rodada {activeCareer.season.currentRound} · {activePosition}º
                lugar
              </Text>

              <Pressable
                disabled={opening} onPress={handleContinueCareer}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>{opening?'Abrindo…':'Continuar carreira'}</Text>
                <Text style={styles.primaryButtonArrow}>→</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.heroSection}>
              <Text style={styles.kicker}>5 LIGAS · 98 CLUBES · 2027</Text>
              <Text
                style={[styles.teamName, isCompact && styles.teamNameCompact]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                FootSIM
              </Text>
              <Text style={styles.subtitle}>
                Escolha seu clube, monte sua tática, contrate reforços e leve seu
                time ao título.
              </Text>

              <Pressable
                onPress={() => setNewCareerModalVisible(true)}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>
                  Iniciar Nova Carreira
                </Text>
                <Text style={styles.primaryButtonArrow}>→</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.footer}>
            <View style={styles.divider} />
            <View style={styles.footerRow}>
              {careers.length > 0 && (
                <>
                  <Pressable
                    onPress={() => setSavesModalVisible(true)}
                    style={({ pressed }) => [
                      styles.footerAction,
                      pressed && styles.footerActionPressed,
                    ]}
                  >
                    <Text style={styles.footerActionText}>
                      Jogos Salvos ({careers.length})
                    </Text>
                    <Text style={styles.footerActionArrow}>→</Text>
                  </Pressable>

                  <View style={styles.verticalDivider} />
                </>
              )}

              <Pressable
                onPress={() => setNewCareerModalVisible(true)}
                style={({ pressed }) => [
                  styles.footerAction,
                  pressed && styles.footerActionPressed,
                ]}
              >
                <Text style={styles.footerActionText}>Nova Carreira</Text>
                <Text style={styles.footerActionArrow}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </SafeAreaView>

      {/* Escudo na camada mais à frente quando há carreira ativa */}
      {activeTeam && (
        <View
          pointerEvents="none"
          style={[
            styles.crestBackdrop,
            {
              right: -crestSize * 0.12,
              top: height * 0.5 - (crestSize * 1.15) / 2,
            },
          ]}
        >
          <TeamCrest team={activeTeam} size={crestSize} />
        </View>
      )}

      {/* Modal: Jogos Salvos */}
      <Modal
        visible={savesModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSavesModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Jogos Salvos</Text>
              <Pressable onPress={() => setSavesModalVisible(false)}>
                <Text style={styles.modalClose}>Fechar</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.modalList}>
              {careers.map((career) => {
                const team =
                  TEAMS.find((t) => t.id === career.save.teamId) ?? TEAMS[0];
                const isSelected =
                  activeCareer !== null &&
                  career.save.id === activeCareer.save.id;
                const pos =
                  career.season.standings.findIndex(
                    (s) => s.clubId === team.id
                  ) + 1;

                return (
                  <View
                    key={career.save.id}
                    style={[
                      styles.saveItem,
                      isSelected && styles.saveItemSelected,
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        setActiveSaveId(career.save.id);
                        setSavesModalVisible(false);
                      }}
                      style={styles.saveItemMain}
                    >
                      <TeamCrest team={team} size={24} />
                      <View style={styles.saveInfo}>
                        <Text style={styles.saveTeamName}>{team.name}</Text>
                        <Text style={styles.saveMeta}>
                          Rodada {career.season.currentRound} · {pos}º lugar ·{' '}
                          {career.save.lastPlayed}
                        </Text>
                      </View>
                    </Pressable>

                    <Pressable
                      onPress={() => handleDeleteSave(career.save.id)}
                      style={styles.deleteBtn}
                    >
                      <Text style={styles.deleteBtnText}>✕</Text>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Nova Carreira (Séries A e B) */}
      <Modal
        visible={newCareerModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setNewCareerModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Nova Carreira · 2027
              </Text>
              <Pressable onPress={() => setNewCareerModalVisible(false)}>
                <Text style={styles.modalClose}>Fechar</Text>
              </Pressable>
            </View>

            <View style={{flexDirection:'row',gap:8,marginBottom:8}}>
              {leagues.map((label) => (
                <Pressable key={label} onPress={() => setDivision(label)}
                  style={{flex:1,paddingVertical:9,paddingHorizontal:3,borderRadius:8,alignItems:'center',backgroundColor:division===label?'#08725F':'#20384B'}}>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.saveTeamName,{fontSize:12}]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <ScrollView key={division} style={styles.modalList}>
              {(division==='Série A'?SERIE_A_TEAMS:division==='Série B'?SERIE_B_TEAMS:TEAMS.filter(t=>europeLeague(t.id)===division)).map((team) => (
                <Pressable
                  key={team.id}
                  onPress={() => handleStartNewCareer(team)}
                  style={({ pressed }) => [
                    styles.saveItem,
                    pressed && styles.saveItemPressed,
                  ]}
                >
                  <TeamCrest team={team} size={24} />
                  <View style={styles.saveInfo}>
                    <Text style={styles.saveTeamName}>{team.name}</Text>
                    <Text style={styles.saveMeta}>
                      {team.shortName} · {team.stadium ?? division}
                    </Text>
                  </View>
                  <Text style={styles.selectArrow}>→</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  crestBackdrop: {
    position: 'absolute',
    zIndex: 10,
    elevation: 10,
    opacity: 1,
    transform: [{ rotate: '-6deg' }],
  },
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 38,
    paddingVertical: 24,
    justifyContent: 'space-between',
  },
  contentCompact: {
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  brand: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 22,
    letterSpacing: 0.5,
  },
  heroSection: {
    maxWidth: '58%',
    justifyContent: 'center',
  },
  kicker: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    letterSpacing: 2,
    marginBottom: 4,
  },
  teamName: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_900Black',
    fontSize: 54,
    lineHeight: 58,
    letterSpacing: -1.2,
  },
  teamNameCompact: {
    fontSize: 40,
    lineHeight: 44,
  },
  subtitle: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontFamily: 'Outfit_500Medium',
    fontSize: 15,
    marginTop: 4,
    marginBottom: 20,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: 10,
    gap: 10,
  },
  primaryButtonPressed: {
    opacity: 0.85,
  },
  primaryButtonText: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
  },
  primaryButtonArrow: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 16,
  },
  footer: {
    gap: 12,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  footerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  footerActionPressed: {
    opacity: 0.7,
  },
  footerActionText: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 14,
  },
  footerActionArrow: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  verticalDivider: {
    width: 1,
    height: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '86%',
    backgroundColor: '#0E1726',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 16,
  },
  modalClose: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  modalList: {
    maxHeight: 320,
  },
  saveItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 9,
    marginBottom: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 10,
  },
  saveItemSelected: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.12)',
  },
  saveItemPressed: {
    opacity: 0.78,
  },
  saveItemMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  saveColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  saveInfo: {
    flex: 1,
  },
  saveTeamName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  saveMeta: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
  },
  deleteBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  deleteBtnText: {
    color: '#F87171',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  selectArrow: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
});
