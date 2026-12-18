import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { SeasonState } from '../engine/seasonEngine';
import { isEuropeanLeague, nationalCupName, seasonLabel } from '../data/world';
import { Team } from '../types/game';
import { TeamCrest } from './TeamCrest';

interface TrophyRoomViewProps {
  team: Team;
  season: SeasonState;
}

function LeagueTrophySvg({ unlocked, size = 76 }: { unlocked: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80" fill="none">
      <Defs>
        <LinearGradient id="goldLeague" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={unlocked ? '#FEF08A' : '#475569'} />
          <Stop offset="0.5" stopColor={unlocked ? '#EAB308' : '#334155'} />
          <Stop offset="1" stopColor={unlocked ? '#A16207' : '#1E293B'} />
        </LinearGradient>
      </Defs>
      {/* Globo superior estilo Brasileirão */}
      <Circle
        cx="40"
        cy="26"
        r="16"
        fill="url(#goldLeague)"
        stroke={unlocked ? '#FEF9C3' : '#64748B'}
        strokeWidth="1.8"
      />
      <Circle
        cx="40"
        cy="26"
        r="7"
        fill={unlocked ? '#10B981' : '#1E293B'}
        stroke={unlocked ? '#FEF08A' : '#475569'}
        strokeWidth="1.5"
      />
      {/* Alças laterais */}
      <Path
        d="M24 22C15 22 14 34 24 38M56 22C65 22 66 34 56 38"
        stroke="url(#goldLeague)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Haste */}
      <Path d="M35 42h10l3 16H32l3-16Z" fill="url(#goldLeague)" />
      {/* Base */}
      <Rect
        x="22"
        y="58"
        width="36"
        height="7"
        rx="2"
        fill={unlocked ? '#1E293B' : '#0F172A'}
        stroke={unlocked ? '#EAB308' : '#334155'}
        strokeWidth="1.5"
      />
      <Rect
        x="17"
        y="65"
        width="46"
        height="7"
        rx="2.5"
        fill={unlocked ? '#0F172A' : '#0B1120'}
        stroke={unlocked ? '#CA8A04' : '#334155'}
        strokeWidth="1.5"
      />
    </Svg>
  );
}

function CupTrophySvg({ unlocked, size = 76 }: { unlocked: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80" fill="none">
      <Defs>
        <LinearGradient id="goldCup" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={unlocked ? '#FEF08A' : '#475569'} />
          <Stop offset="0.5" stopColor={unlocked ? '#F59E0B' : '#334155'} />
          <Stop offset="1" stopColor={unlocked ? '#B45309' : '#1E293B'} />
        </LinearGradient>
      </Defs>
      {/* Taça cálice estilo Copa do Brasil */}
      <Path
        d="M23 14h34l-4 22c-1.5 8-7 13-13 13s-11.5-5-13-13L23 14Z"
        fill="url(#goldCup)"
        stroke={unlocked ? '#FEF9C3' : '#64748B'}
        strokeWidth="1.8"
      />
      <Path
        d="M24 19H14c0 10 4 16 11 17M56 19h10c0 10-4 16-11 17"
        stroke="url(#goldCup)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle
        cx="40"
        cy="28"
        r="5.5"
        fill={unlocked ? '#38BDF8' : '#1E293B'}
        stroke={unlocked ? '#FEF08A' : '#475569'}
        strokeWidth="1.5"
      />
      {/* Pedestal */}
      <Rect x="36" y="49" width="8" height="10" fill="url(#goldCup)" />
      <Rect
        x="24"
        y="59"
        width="32"
        height="6"
        rx="2"
        fill={unlocked ? '#1E293B' : '#0F172A'}
        stroke={unlocked ? '#F59E0B' : '#334155'}
        strokeWidth="1.5"
      />
      <Rect
        x="18"
        y="65"
        width="44"
        height="7"
        rx="2.5"
        fill={unlocked ? '#0F172A' : '#0B1120'}
        stroke={unlocked ? '#B45309' : '#334155'}
        strokeWidth="1.5"
      />
    </Svg>
  );
}

export function TrophyRoomView({ team, season }: TrophyRoomViewProps) {
  const leagueTitle = isEuropeanLeague(season.leagueName)
    ? season.leagueName
    : 'Campeonato Brasileiro';
  const cupTitle = season.cup.name || nationalCupName(season.leagueName);

  const { leagueYears, cupYears } = useMemo(() => {
    const lYears: string[] = [];
    const cYears: string[] = [];

    for (const h of season.careerHistory) {
      const lbl = seasonLabel(h.year, h.leagueName);
      if (h.trophies.some((t) => t.startsWith('Brasileirão') || (!!h.leagueName && t.startsWith(h.leagueName)))) {
        lYears.push(lbl);
      }
      if (h.trophies.some((t) => t.startsWith('Copa do Brasil') || t.startsWith('FA Cup') || t.startsWith('Copa del Rey') || t.startsWith('DFB-Pokal'))) {
        cYears.push(lbl);
      }
    }

    // Também inclui Copa já vencida na temporada atual em andamento!
    const curLabel = seasonLabel(season.year, season.leagueName);
    if (
      season.cup.stage === 'Encerrada' &&
      season.cup.championId === team.id &&
      !cYears.includes(curLabel)
    ) {
      cYears.unshift(curLabel);
    }

    return { leagueYears: lYears, cupYears: cYears };
  }, [season.careerHistory, season.cup, season.year, season.leagueName, team.id]);

  const totalTrophies = leagueYears.length + cupYears.length;

  return (
    <View style={styles.root}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <TeamCrest team={team} size={28} />
          <View>
            <Text style={styles.title}>Sala de Troféus</Text>
            <Text style={styles.sub}>
              Galeria de conquistas e campanhas de {team.name}
            </Text>
          </View>
        </View>

        <View style={styles.totalPill}>
          <Text style={styles.totalLabel}>TOTAL DE TÍTULOS</Text>
          <Text style={styles.totalVal}>{totalTrophies}</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Vitrine Principal com as Taças em SVG */}
        <View style={styles.showcaseRow}>
          <View
            style={[
              styles.trophyCard,
              leagueYears.length > 0 && styles.trophyCardUnlocked,
            ]}
          >
            <LeagueTrophySvg unlocked={leagueYears.length > 0} size={82} />
            <Text style={styles.trophyName}>{leagueTitle}</Text>
            <Text
              style={[
                styles.trophyCount,
                leagueYears.length > 0 && styles.trophyCountGold,
              ]}
            >
              {leagueYears.length}× Campeão
            </Text>
            <Text style={styles.trophyYears}>
              {leagueYears.length > 0
                ? leagueYears.join(' · ')
                : 'Ainda não conquistado'}
            </Text>
          </View>

          <View
            style={[
              styles.trophyCard,
              cupYears.length > 0 && styles.trophyCardUnlocked,
            ]}
          >
            <CupTrophySvg unlocked={cupYears.length > 0} size={82} />
            <Text style={styles.trophyName}>{cupTitle}</Text>
            <Text
              style={[
                styles.trophyCount,
                cupYears.length > 0 && styles.trophyCountGold,
              ]}
            >
              {cupYears.length}× Campeão
            </Text>
            <Text style={styles.trophyYears}>
              {cupYears.length > 0
                ? cupYears.join(' · ')
                : 'Ainda não conquistado'}
            </Text>
          </View>
        </View>

        {/* Histórico de Temporadas */}
        <View style={styles.historyCard}>
          <View style={styles.historyHeader}>
            <Text style={styles.sectionKicker}>HISTÓRICO DE CAMPANHAS</Text>
            <Text style={styles.seasonsCount}>
              {season.careerHistory.length} temporada(s) concluída(s)
            </Text>
          </View>

          {season.careerHistory.length === 0 ? (
            <Text style={styles.emptyTxt}>
              Sua primeira temporada ({seasonLabel(season.year, season.leagueName)}) está em andamento. Ao
              encerrar a temporada, sua campanha e taças ficarão eternizadas
              aqui!
            </Text>
          ) : (
            <View style={styles.historyList}>
              {season.careerHistory.map((h) => {
                const leagueLabel = h.leagueName ?? 'Série A';
                return (
                  <View key={h.year} style={styles.historyRow}>
                    <View style={styles.yearBadge}>
                      <Text style={styles.yearTxt}>{seasonLabel(h.year, h.leagueName)}</Text>
                    </View>

                    <View style={styles.histMain}>
                      <View style={styles.histTopRow}>
                        <Text style={styles.histLine} numberOfLines={1}>
                          {leagueLabel} · {h.leaguePos}º ({h.leaguePoints} pts)
                        </Text>
                        {!!h.movement && (
                          <View style={styles.moveChip}>
                            <Text style={styles.moveChipTxt}>{h.movement}</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.histSub} numberOfLines={1}>
                        Copa: {h.cupCampaign}
                        {h.clubTopScorer ? `  ·  Artilheiro: ${h.clubTopScorer}` : ''}
                      </Text>
                    </View>

                    {h.trophies.length > 0 && (
                      <View style={styles.champPill}>
                        <Text style={styles.champTxt}>
                          {h.trophies.length} TAÇA{h.trophies.length > 1 ? 'S' : ''}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 10,
    minHeight: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 20,
  },
  sub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
  },
  totalPill: {
    backgroundColor: '#162436',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.4)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    alignItems: 'flex-end',
  },
  totalLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.9,
  },
  totalVal: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 16,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 16,
  },
  showcaseRow: {
    flexDirection: 'row',
    gap: 12,
  },
  trophyCard: {
    flex: 1,
    backgroundColor: '#131F30',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 4,
  },
  trophyCardUnlocked: {
    borderColor: 'rgba(250, 204, 21, 0.55)',
    backgroundColor: 'rgba(250, 204, 21, 0.07)',
  },
  trophyName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
    marginTop: 4,
  },
  trophyCount: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
  trophyCountGold: {
    color: '#FACC15',
  },
  trophyYears: {
    color: '#94A3B8',
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
    textAlign: 'center',
  },
  historyCard: {
    backgroundColor: '#131F30',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 14,
    gap: 9,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionKicker: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    letterSpacing: 0.9,
  },
  seasonsCount: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  emptyTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
  },
  historyList: {
    gap: 8,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0C1524',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  histMain: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  histTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
  },
  moveChip: {
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  moveChipTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  yearBadge: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  yearTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  histLine: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  histSub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  champPill: {
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.5)',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  champTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
  },
});
