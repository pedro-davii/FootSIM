import React, { useMemo, useState } from 'react';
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
import teamsData from '../data/teams.json';
import { CareerSave, Team } from '../types/game';
import { TeamCrest } from '../components/TeamCrest';
import { BackgroundTexture } from '../components/BackgroundTexture';

const TEAMS: Team[] = teamsData as Team[];

const INITIAL_SAVES: CareerSave[] = [
  {
    id: 'save-flamengo',
    teamId: 'flamengo',
    leagueName: 'Brasileirão',
    seasonYear: 2027,
    lastPlayed: 'Hoje',
  },
  {
    id: 'save-fluminense',
    teamId: 'fluminense',
    leagueName: 'Brasileirão',
    seasonYear: 2027,
    lastPlayed: 'Ontem',
  },
  {
    id: 'save-botafogo',
    teamId: 'botafogo',
    leagueName: 'Brasileirão',
    seasonYear: 2027,
    lastPlayed: '3 dias atrás',
  },
  {
    id: 'save-vasco',
    teamId: 'vasco',
    leagueName: 'Brasileirão',
    seasonYear: 2027,
    lastPlayed: '1 semana atrás',
  },
];

interface MainMenuScreenProps {
  onContinueCareer: (team: Team, save: CareerSave) => void;
}

export function MainMenuScreen({ onContinueCareer }: MainMenuScreenProps) {
  const { width, height } = useWindowDimensions();
  const [activeSaveId, setActiveSaveId] = useState<string>(INITIAL_SAVES[0].id);
  const [savesModalVisible, setSavesModalVisible] = useState(false);

  const activeSave = useMemo(
    () => INITIAL_SAVES.find((s) => s.id === activeSaveId) ?? INITIAL_SAVES[0],
    [activeSaveId]
  );

  const activeTeam = useMemo(
    () => TEAMS.find((t) => t.id === activeSave.teamId) ?? TEAMS[0],
    [activeSave]
  );

  const isCompact = width < 680;
  const crestSize = Math.max(height * 1.28, width * 0.50);

  const handleContinueCareer = () => {
    onContinueCareer(activeTeam, activeSave);
  };

  const handleSettings = () => {
    Alert.alert('Configurações', 'Tela de configurações será adicionada em breve.');
  };

  return (
    <View style={[styles.root, { backgroundColor: activeTeam.primaryColor }]}>
      {/* Textura sutil de fundo + iluminação */}
      <BackgroundTexture primaryColor={activeTeam.primaryColor} />

      {/* Escudo gigante inclinado à direita, preenchendo toda a lateral sem pontas visíveis */}
      <View
        pointerEvents="none"
        style={[
          styles.crestBackdrop,
          {
            right: -crestSize * 0.28,
            top: height * 0.5 - (crestSize * 1.15) / 2,
          },
        ]}
      >
        <TeamCrest team={activeTeam} size={crestSize} />
      </View>

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
        <View style={[styles.content, isCompact && styles.contentCompact]}>
          {/* Topo: Logo */}
          <Text style={styles.brand}>FootSIM</Text>

          {/* Meio: Carreira Atual */}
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
              {activeSave.leagueName} (Ano {activeSave.seasonYear})
            </Text>

            <Pressable
              onPress={handleContinueCareer}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.primaryButtonPressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>Continuar carreira</Text>
              <Text style={styles.primaryButtonArrow}>→</Text>
            </Pressable>
          </View>

          {/* Rodapé: Jogos Salvos | Configurações */}
          <View style={styles.footer}>
            <View style={styles.divider} />
            <View style={styles.footerRow}>
              <Pressable
                onPress={() => setSavesModalVisible(true)}
                style={({ pressed }) => [
                  styles.footerAction,
                  pressed && styles.footerActionPressed,
                ]}
              >
                <Text style={styles.footerActionText}>Jogos Salvos</Text>
                <Text style={styles.footerActionArrow}>→</Text>
              </Pressable>

              <View style={styles.verticalDivider} />

              <Pressable
                onPress={handleSettings}
                style={({ pressed }) => [
                  styles.footerAction,
                  pressed && styles.footerActionPressed,
                ]}
              >
                <Text style={styles.footerActionText}>Configurações</Text>
                <Text style={styles.footerActionArrow}>→</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </SafeAreaView>

      {/* Modal de Jogos Salvos (permite testar os 4 temas imediatamente) */}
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
              {INITIAL_SAVES.map((save) => {
                const team = TEAMS.find((t) => t.id === save.teamId) ?? TEAMS[0];
                const isSelected = save.id === activeSave.id;

                return (
                  <Pressable
                    key={save.id}
                    onPress={() => {
                      setActiveSaveId(save.id);
                      setSavesModalVisible(false);
                    }}
                    style={({ pressed }) => [
                      styles.saveItem,
                      isSelected && styles.saveItemSelected,
                      pressed && styles.saveItemPressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.saveColorDot,
                        { backgroundColor: team.primaryColor },
                      ]}
                    />
                    <View style={styles.saveInfo}>
                      <Text style={styles.saveTeamName}>{team.name}</Text>
                      <Text style={styles.saveMeta}>
                        {save.leagueName} ({save.seasonYear}) • {save.lastPlayed}
                      </Text>
                    </View>
                    {isSelected && <Text style={styles.activeBadge}>ATUAL</Text>}
                  </Pressable>
                );
              })}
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
    transform: [{ rotate: '-20deg' }],
    zIndex: 0,
  },
  safeArea: {
    flex: 1,
    zIndex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 32,
    paddingVertical: 20,
    maxWidth: '72%',
  },
  contentCompact: {
    paddingHorizontal: 20,
    maxWidth: '88%',
  },
  brand: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_500Medium',
    fontSize: 22,
    letterSpacing: 0.6,
  },
  heroSection: {
    marginVertical: 8,
  },
  kicker: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    letterSpacing: 1.6,
    marginBottom: 4,
  },
  teamName: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_900Black',
    fontSize: 54,
    letterSpacing: -1.2,
    lineHeight: 60,
  },
  teamNameCompact: {
    fontSize: 38,
    lineHeight: 44,
  },
  subtitle: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontFamily: 'Outfit_400Regular',
    fontSize: 16,
    marginTop: 4,
    marginBottom: 20,
  },
  primaryButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: 265,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 5,
  },
  primaryButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.98 }],
  },
  primaryButtonText: {
    color: '#0D1B2A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
  },
  primaryButtonArrow: {
    color: '#0D1B2A',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 18,
  },
  footer: {
    width: '100%',
    maxWidth: 560,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    marginBottom: 14,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  footerAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingRight: 16,
  },
  footerActionPressed: {
    opacity: 0.7,
  },
  footerActionText: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
  },
  footerActionArrow: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_500Medium',
    fontSize: 18,
  },
  verticalDivider: {
    width: 1,
    height: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    marginHorizontal: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '85%',
    backgroundColor: '#12161F',
    borderRadius: 12,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  modalClose: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '600',
  },
  modalList: {
    flexGrow: 0,
  },
  saveItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#1C2230',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  saveItemSelected: {
    borderColor: '#FFFFFF',
  },
  saveItemPressed: {
    opacity: 0.85,
  },
  saveColorDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    marginRight: 12,
  },
  saveInfo: {
    flex: 1,
  },
  saveTeamName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  saveMeta: {
    color: '#9CA3AF',
    fontSize: 12,
    marginTop: 2,
  },
  activeBadge: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
});
