import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CareerSave, Team } from '../types/game';
import { getCareerDashboardData } from '../data/careerMock';
import { TeamCrest } from '../components/TeamCrest';
import { TacticsView } from '../components/TacticsView';

interface CareerHomeScreenProps {
  team: Team;
  save: CareerSave;
  onBackToMenu: () => void;
}

type SidebarTab = 'central' | 'tatica' | 'partida';

const TEXTURE_SOURCE = require('../../assets/textures/bg-texture.jpg');

export function CareerHomeScreen({
  team,
  save,
  onBackToMenu,
}: CareerHomeScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<SidebarTab>('central');

  const dashboard = useMemo(
    () => getCareerDashboardData(team, save.seasonYear),
    [team, save.seasonYear]
  );

  const formSummary = useMemo(() => {
    const wins = dashboard.recentForm.filter((m) => m.result === 'V').length;
    const draws = dashboard.recentForm.filter((m) => m.result === 'E').length;
    const losses = dashboard.recentForm.filter((m) => m.result === 'D').length;
    return { wins, draws, losses };
  }, [dashboard.recentForm]);

  const isCompact = width < 720;

  const handleSelectTab = (tab: SidebarTab) => {
    if (tab === 'central' || tab === 'tatica') {
      setActiveTab(tab);
      return;
    }
    Alert.alert(
      'Partida',
      'A tela de simulação da partida será o próximo passo!'
    );
  };

  return (
    <View style={styles.root}>
      {/* Textura orgânica bem sutil no fundo escuro */}
      <Image
        source={TEXTURE_SOURCE}
        resizeMode="cover"
        pointerEvents="none"
        style={styles.bgTexture}
      />

      <View style={styles.layout}>
          {/* Barra lateral esquerda encostada 100% nas bordas */}
          <View
            style={[
              styles.sidebar,
              isCompact && styles.sidebarCompact,
              {
                width: (isCompact ? 124 : 148) + insets.left,
                paddingLeft: Math.max(insets.left, 16),
                paddingTop: Math.max(insets.top, 16),
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View>
              <Text style={styles.brand}>FootSIM</Text>
              <View style={styles.sidebarDivider} />

              <Pressable
                onPress={onBackToMenu}
                style={({ pressed }) => [
                  styles.navItem,
                  pressed && styles.navItemPressed,
                ]}
              >
                <Text style={styles.navText}>Menu</Text>
              </Pressable>

              <Pressable
                onPress={() => handleSelectTab('central')}
                style={({ pressed }) => [
                  styles.navItem,
                  activeTab === 'central' && styles.navItemActive,
                  pressed && styles.navItemPressed,
                ]}
              >
                {activeTab === 'central' && <View style={styles.navActiveBar} />}
                <Text
                  style={[
                    styles.navText,
                    activeTab === 'central' && styles.navTextActive,
                  ]}
                >
                  Central
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleSelectTab('tatica')}
                style={({ pressed }) => [
                  styles.navItem,
                  activeTab === 'tatica' && styles.navItemActive,
                  pressed && styles.navItemPressed,
                ]}
              >
                {activeTab === 'tatica' && <View style={styles.navActiveBar} />}
                <Text
                  style={[
                    styles.navText,
                    activeTab === 'tatica' && styles.navTextActive,
                  ]}
                >
                  Tática
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleSelectTab('partida')}
                style={({ pressed }) => [
                  styles.navItem,
                  pressed && styles.navItemPressed,
                ]}
              >
                <Text style={styles.navText}>Partida</Text>
              </Pressable>
            </View>

            <View>
              <View style={styles.sidebarDivider} />
              <Text style={styles.sidebarLeague}>
                {save.leagueName.toUpperCase()}
              </Text>
              <Text style={styles.sidebarYear}>{save.seasonYear}</Text>
            </View>
          </View>

          {/* Conteúdo principal */}
          {activeTab === 'tatica' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <TacticsView team={team} />
            </View>
          ) : (
            <ScrollView
              style={styles.main}
              contentContainerStyle={[
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
              showsVerticalScrollIndicator={false}
            >
            {/* Cabeçalho */}
            <View style={styles.header}>
              <View style={styles.clubHeader}>
                <View style={styles.miniCrestWrap}>
                  <TeamCrest team={team} size={26} />
                </View>
                <Text style={styles.clubTitle} numberOfLines={1}>
                  {team.name}
                </Text>
              </View>
              <Text style={styles.dateLabel}>{dashboard.currentDateLabel}</Text>
            </View>

            {/* Linha superior: Próximo Jogo + Classificação alinhados */}
            <View style={styles.topRow}>
              <View style={styles.leftColumn}>
                <View style={styles.nextMatchCard}>
                  <Text style={styles.cardKicker}>
                    PRÓXIMO JOGO   /   RODADA {dashboard.round}
                  </Text>

                  <Text style={styles.matchHomeTeam} numberOfLines={1}>
                    {team.name}
                  </Text>
                  <Text style={styles.matchAwayTeam} numberOfLines={1}>
                    × {dashboard.nextMatch.opponent}
                  </Text>

                  <Text style={styles.matchMeta}>
                    {dashboard.nextMatch.dateTimeLabel} · {dashboard.nextMatch.stadium}
                  </Text>

                  <Pressable
                    onPress={() => handleSelectTab('tatica')}
                    style={({ pressed }) => [
                      styles.ctaButton,
                      pressed && styles.ctaButtonPressed,
                    ]}
                  >
                    <Text style={styles.ctaButtonText}>Preparar equipe</Text>
                    <Text style={styles.ctaButtonArrow}>→</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.rightColumn}>
                <View style={styles.standingsSection}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Classificação</Text>
                    <Text style={styles.seriesBadge}>SÉRIE A</Text>
                  </View>

                  <View style={styles.tableHeader}>
                    <Text style={[styles.th, styles.colPos]}>#</Text>
                    <Text style={[styles.th, styles.colClub]}>CLUBE</Text>
                    <Text style={[styles.th, styles.colNum]}>J</Text>
                    <Text style={[styles.th, styles.colNum]}>SG</Text>
                    <Text style={[styles.th, styles.colPts]}>PTS</Text>
                  </View>

                  {dashboard.standings.map((row) => {
                    const isUserClub = row.clubId === team.id;
                    return (
                      <View
                        key={row.position}
                        style={[
                          styles.tableRow,
                          isUserClub && styles.tableRowHighlight,
                        ]}
                      >
                        {isUserClub && <View style={styles.rowHighlightBar} />}
                        <Text
                          style={[
                            styles.tdMuted,
                            styles.colPos,
                            isUserClub && styles.tdHighlight,
                          ]}
                        >
                          {row.position}
                        </Text>
                        <Text
                          style={[
                            styles.tdClub,
                            styles.colClub,
                            isUserClub && styles.tdClubHighlight,
                          ]}
                          numberOfLines={1}
                        >
                          {row.clubName}
                        </Text>
                        <Text style={[styles.tdMuted, styles.colNum]}>
                          {row.played}
                        </Text>
                        <Text style={[styles.tdMuted, styles.colNum]}>
                          {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                        </Text>
                        <Text
                          style={[
                            styles.tdPts,
                            styles.colPts,
                            isUserClub && styles.tdPtsHighlight,
                          ]}
                        >
                          {row.points}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={styles.sectionDivider} />

            {/* Linha inferior: Próximos jogos + Forma recente perfeitamente alinhados */}
            <View style={styles.bottomRow}>
              <View style={styles.leftColumn}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Próximos jogos</Text>
                  <Pressable
                    onPress={() =>
                      Alert.alert('Calendário', 'Calendário completo em breve.')
                    }
                  >
                    <Text style={styles.sectionArrow}>→</Text>
                  </Pressable>
                </View>

                {dashboard.upcomingMatches.map((match, idx) => (
                  <View
                    key={match.id}
                    style={[
                      styles.upcomingRow,
                      idx > 0 && styles.upcomingRowBorder,
                    ]}
                  >
                    <Text style={styles.upcomingDate}>{match.dateLabel}</Text>
                    <Text style={styles.upcomingOpponent} numberOfLines={1}>
                      {match.opponent}
                    </Text>
                    <Text style={styles.upcomingVenue}>{match.venue}</Text>
                    <Text style={styles.upcomingTime}>{match.time}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.rightColumn}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Forma recente</Text>
                  <Text style={styles.formSummaryText}>
                    {formSummary.wins}V   {formSummary.draws}E   {formSummary.losses}D
                  </Text>
                </View>

                <View style={styles.formRow}>
                  {dashboard.recentForm.map((item) => {
                    const badgeStyle =
                      item.result === 'V'
                        ? styles.formBadgeWin
                        : item.result === 'D'
                        ? styles.formBadgeLoss
                        : styles.formBadgeDraw;
                    const letterStyle =
                      item.result === 'V'
                        ? styles.formLetterWin
                        : item.result === 'D'
                        ? styles.formLetterLoss
                        : styles.formLetterDraw;

                    return (
                      <View key={item.id} style={styles.formItem}>
                        <View style={[styles.formBadge, badgeStyle]}>
                          <Text style={[styles.formLetter, letterStyle]}>
                            {item.result}
                          </Text>
                        </View>
                        <Text style={styles.formScore}>{item.score}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>
            </ScrollView>
          )}
        </View>
    </View>
  );
}

const COLORS = {
  bg: '#0E1726',
  sidebar: '#0A111B',
  card: '#162436',
  border: 'rgba(255, 255, 255, 0.08)',
  mint: '#5CE1B8',
  mintButton: '#6EE7B7',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  textDim: '#64748B',
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  bgTexture: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: 0.04,
  },
  safeArea: {
    flex: 1,
  },
  layout: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 148,
    backgroundColor: COLORS.sidebar,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 18,
    justifyContent: 'space-between',
  },
  sidebarCompact: {
    width: 124,
    paddingHorizontal: 12,
  },
  brand: {
    color: COLORS.text,
    fontFamily: 'Outfit_500Medium',
    fontSize: 19,
    letterSpacing: 0.4,
    marginBottom: 14,
  },
  sidebarDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginBottom: 14,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginBottom: 4,
    position: 'relative',
  },
  navItemActive: {
    backgroundColor: COLORS.card,
  },
  navItemPressed: {
    opacity: 0.75,
  },
  navActiveBar: {
    position: 'absolute',
    left: 0,
    top: 7,
    bottom: 7,
    width: 3,
    borderRadius: 2,
    backgroundColor: COLORS.mint,
  },
  navText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
  },
  navTextActive: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  sidebarLeague: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.2,
  },
  sidebarYear: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    marginTop: 2,
  },
  main: {
    flex: 1,
  },
  mainContent: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    flexGrow: 1,
  },
  mainContentCompact: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  clubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  miniCrestWrap: {
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clubTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 26,
    letterSpacing: -0.4,
  },
  dateLabel: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    letterSpacing: 1.1,
  },
  topRow: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'stretch',
  },
  bottomRow: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'flex-start',
  },
  leftColumn: {
    flex: 1.02,
  },
  rightColumn: {
    flex: 1,
  },
  nextMatchCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardKicker: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  matchHomeTeam: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 24,
    lineHeight: 28,
  },
  matchAwayTeam: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_500Medium',
    fontSize: 17,
    marginTop: 2,
  },
  matchMeta: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    marginTop: 10,
    marginBottom: 14,
  },
  ctaButton: {
    backgroundColor: COLORS.mintButton,
    borderRadius: 8,
    paddingVertical: 11,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  ctaButtonText: {
    color: '#06201A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  ctaButtonArrow: {
    color: '#06201A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
  },
  sectionBlock: {
    marginTop: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
  },
  sectionArrow: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 16,
  },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  upcomingRowBorder: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  upcomingDate: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    width: 52,
  },
  upcomingOpponent: {
    color: COLORS.text,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
    flex: 1,
  },
  upcomingVenue: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    width: 44,
    textAlign: 'right',
    marginRight: 12,
  },
  upcomingTime: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    width: 44,
    textAlign: 'right',
  },
  standingsSection: {},
  seriesBadge: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.2,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 4,
  },
  th: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 0.8,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 6,
    position: 'relative',
  },
  tableRowHighlight: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
  },
  rowHighlightBar: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    width: 3,
    borderRadius: 2,
    backgroundColor: COLORS.mint,
  },
  colPos: {
    width: 22,
  },
  colClub: {
    flex: 1,
  },
  colNum: {
    width: 34,
    textAlign: 'right',
  },
  colPts: {
    width: 38,
    textAlign: 'right',
  },
  tdMuted: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
  },
  tdHighlight: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  tdClub: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
  },
  tdClubHighlight: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  tdPts: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  tdPtsHighlight: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
  },
  sectionDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 10,
  },
  formSection: {},
  formSummaryText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    letterSpacing: 0.8,
  },
  formRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  formItem: {
    flex: 1,
    alignItems: 'center',
  },
  formBadge: {
    width: '100%',
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formBadgeWin: {
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
  },
  formBadgeDraw: {
    backgroundColor: 'rgba(148, 163, 184, 0.18)',
  },
  formBadgeLoss: {
    backgroundColor: 'rgba(248, 113, 113, 0.18)',
  },
  formLetter: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  formLetterWin: {
    color: COLORS.mint,
  },
  formLetterDraw: {
    color: '#CBD5E1',
  },
  formLetterLoss: {
    color: '#F87171',
  },
  formScore: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    marginTop: 5,
  },
});
