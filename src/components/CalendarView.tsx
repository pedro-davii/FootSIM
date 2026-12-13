import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  CalendarScheduleItem,
  getInterleavedUpcomingSchedule,
  getRoundShortDate,
  getTeamById,
  SeasonState,
} from '../engine/seasonEngine';
import { Team } from '../types/game';
import { TeamCrest } from './TeamCrest';

interface CalendarViewProps {
  team: Team;
  season: SeasonState;
  onGoToMatch: () => void;
  onSimulateUntil: (item: CalendarScheduleItem) => void;
}

type CalMode = 'upcoming' | 'results';
type CompFilter = 'TODAS' | 'Brasileirão' | 'Copa do Brasil';

export function CalendarView({
  team,
  season,
  onGoToMatch,
  onSimulateUntil,
}: CalendarViewProps) {
  const [mode, setMode] = useState<CalMode>('upcoming');
  const [compFilter, setCompFilter] = useState<CompFilter>('TODAS');

  const upcomingAll = useMemo(
    () => getInterleavedUpcomingSchedule(season, 45, true),
    [season]
  );

  const upcomingFiltered = useMemo(() => {
    if (compFilter === 'TODAS') return upcomingAll;
    return upcomingAll.filter((item) => item.competition === compFilter);
  }, [upcomingAll, compFilter]);

  const pastResults = useMemo(() => {
    const leaguePast = season.fixtures
      .filter(
        (f) =>
          f.played &&
          (f.homeTeamId === team.id || f.awayTeamId === team.id)
      )
      .map((f) => {
        const isHome = f.homeTeamId === team.id;
        const opp = getTeamById(isHome ? f.awayTeamId : f.homeTeamId);
        const myG = (isHome ? f.homeGoals : f.awayGoals) ?? 0;
        const oppG = (isHome ? f.awayGoals : f.homeGoals) ?? 0;
        const res: 'V' | 'E' | 'D' = myG > oppG ? 'V' : myG < oppG ? 'D' : 'E';
        return {
          id: f.id,
          sortKey: f.round * 10,
          competition: 'Brasileirão' as const,
          label: `R${f.round}`,
          dateLabel: getRoundShortDate(f.round, season.year),
          opponentId: opp.id,
          opponentName: opp.name,
          venue: isHome ? ('Casa' as const) : ('Fora' as const),
          score: `${myG} × ${oppG}`,
          result: res,
        };
      });

    const cupPast = season.cup.matches
      .filter(
        (m) =>
          m.played &&
          (m.homeTeamId === team.id || m.awayTeamId === team.id)
      )
      .map((m, idx) => {
        const isHome = m.homeTeamId === team.id;
        const opp = getTeamById(isHome ? m.awayTeamId : m.homeTeamId);
        const myG = isHome ? m.homeGoals : m.awayGoals;
        const oppG = isHome ? m.awayGoals : m.homeGoals;
        const penTxt = m.penalties
          ? ` (${isHome ? m.penalties.home : m.penalties.away}–${
              isHome ? m.penalties.away : m.penalties.home
            }p)`
          : '';
        const res: 'V' | 'E' | 'D' =
          m.winnerId === team.id ? 'V' : myG === oppG ? 'E' : 'D';
        return {
          id: m.id,
          sortKey: (idx + 1) * 85,
          competition: 'Copa do Brasil' as const,
          label: m.stage,
          dateLabel: 'Copa',
          opponentId: opp.id,
          opponentName: opp.name,
          venue: isHome ? ('Casa' as const) : ('Fora' as const),
          score: `${myG} × ${oppG}${penTxt}`,
          result: res,
        };
      });

    const merged = [...leaguePast, ...cupPast].sort(
      (a, b) => b.sortKey - a.sortKey
    );
    if (compFilter === 'TODAS') return merged;
    return merged.filter((item) => item.competition === compFilter);
  }, [season.fixtures, season.cup.matches, season.year, team.id, compFilter]);

  return (
    <View style={styles.root}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Calendário · {season.year}</Text>
          <Text style={styles.sub}>
            Agenda oficial intercalando Brasileirão Série A e Copa do Brasil
          </Text>
        </View>

        <View style={styles.modeSwitch}>
          <Pressable
            onPress={() => setMode('upcoming')}
            style={[
              styles.modeBtn,
              mode === 'upcoming' && styles.modeBtnActive,
            ]}
          >
            <Text
              style={[
                styles.modeTxt,
                mode === 'upcoming' && styles.modeTxtActive,
              ]}
            >
              Próximos ({upcomingAll.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('results')}
            style={[
              styles.modeBtn,
              mode === 'results' && styles.modeBtnActive,
            ]}
          >
            <Text
              style={[
                styles.modeTxt,
                mode === 'results' && styles.modeTxtActive,
              ]}
            >
              Resultados ({pastResults.length})
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Filtros de Competição */}
      <View style={styles.filterRow}>
        {(['TODAS', 'Brasileirão', 'Copa do Brasil'] as CompFilter[]).map(
          (f) => (
            <Pressable
              key={f}
              onPress={() => setCompFilter(f)}
              style={[
                styles.filterBtn,
                compFilter === f && styles.filterBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.filterTxt,
                  compFilter === f && styles.filterTxtActive,
                ]}
              >
                {f === 'TODAS' ? 'Todas as competições' : f}
              </Text>
            </Pressable>
          )
        )}
      </View>

      {/* Lista de jogos */}
      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {mode === 'upcoming' ? (
          upcomingFiltered.length === 0 ? (
            <Text style={styles.emptyTxt}>
              Nenhum compromisso restante para este filtro na temporada.
            </Text>
          ) : (
            upcomingFiltered.map((item) => {
              const oppTeam = item.opponentId
                ? getTeamById(item.opponentId)
                : null;
              const isCup = item.competition === 'Copa do Brasil';
              const isTight = item.restDays <= 3;

              return (
                <View
                  key={item.id}
                  style={[
                    styles.matchRow,
                    item.isNext && styles.matchRowNext,
                    isCup && styles.matchRowCup,
                  ]}
                >
                  <View style={styles.dateCol}>
                    <Text
                      style={[
                        styles.dateTxt,
                        item.isNext && styles.dateTxtNext,
                        isCup && styles.dateTxtCup,
                      ]}
                    >
                      {item.dateLabel}
                    </Text>
                    <Text style={styles.roundLabel}>{item.label}</Text>
                  </View>

                  <View
                    style={[
                      styles.compBadge,
                      isCup ? styles.compBadgeCup : styles.compBadgeLeague,
                    ]}
                  >
                    <Text
                      style={[
                        styles.compBadgeTxt,
                        isCup ? styles.compTxtCup : styles.compTxtLeague,
                      ]}
                    >
                      {isCup ? 'COPA' : 'SÉRIE A'}
                    </Text>
                  </View>

                  <View style={styles.oppCol}>
                    {oppTeam ? (
                      <TeamCrest team={oppTeam} size={22} />
                    ) : (
                      <View style={styles.tbdCrest}>
                        <Text style={styles.tbdTxt}>?</Text>
                      </View>
                    )}
                    <View style={styles.oppTextWrap}>
                      <Text style={styles.oppName} numberOfLines={1}>
                        {item.venue === 'Casa' ? 'vs ' : '@ '}
                        {item.opponentName}
                      </Text>
                      <Text style={styles.stadiumTxt} numberOfLines={1}>
                        {item.venue} · {item.stadium ?? 'Estádio'}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.restPill,
                      isTight ? styles.restTight : styles.restNormal,
                    ]}
                  >
                    <Text
                      style={[
                        styles.restTxt,
                        isTight ? styles.restTxtTight : styles.restTxtNormal,
                      ]}
                    >
                      {item.restDays}d desc.
                    </Text>
                  </View>

                  {item.isNext ? (
                    <Pressable
                      onPress={onGoToMatch}
                      style={({ pressed }) => [
                        styles.playNowBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.playNowTxt}>Jogar →</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() =>
                        Alert.alert(
                          'Simular até esta partida',
                          `Simular automaticamente todos os jogos anteriores até ${item.competition} (${item.label}) contra ${item.opponentName}?`,
                          [
                            { text: 'Cancelar', style: 'cancel' },
                            {
                              text: 'Simular',
                              onPress: () => onSimulateUntil(item),
                            },
                          ]
                        )
                      }
                      style={({ pressed }) => [
                        styles.simUntilBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={styles.simUntilTxt}>Simular até aqui</Text>
                    </Pressable>
                  )}
                </View>
              );
            })
          )
        ) : pastResults.length === 0 ? (
          <Text style={styles.emptyTxt}>
            Nenhuma partida disputada ainda nesta temporada.
          </Text>
        ) : (
          pastResults.map((item) => {
            const oppTeam = getTeamById(item.opponentId);
            const isCup = item.competition === 'Copa do Brasil';
            const resBg =
              item.result === 'V'
                ? 'rgba(92, 225, 184, 0.18)'
                : item.result === 'D'
                ? 'rgba(248, 113, 113, 0.18)'
                : 'rgba(148, 163, 184, 0.18)';
            const resColor =
              item.result === 'V'
                ? '#5CE1B8'
                : item.result === 'D'
                ? '#F87171'
                : '#CBD5E1';

            return (
              <View key={item.id} style={styles.matchRow}>
                <View style={styles.dateCol}>
                  <Text style={styles.dateTxt}>{item.dateLabel}</Text>
                  <Text style={styles.roundLabel}>{item.label}</Text>
                </View>

                <View
                  style={[
                    styles.compBadge,
                    isCup ? styles.compBadgeCup : styles.compBadgeLeague,
                  ]}
                >
                  <Text
                    style={[
                      styles.compBadgeTxt,
                      isCup ? styles.compTxtCup : styles.compTxtLeague,
                    ]}
                  >
                    {isCup ? 'COPA' : 'SÉRIE A'}
                  </Text>
                </View>

                <View style={styles.oppCol}>
                  <TeamCrest team={oppTeam} size={22} />
                  <View style={styles.oppTextWrap}>
                    <Text style={styles.oppName} numberOfLines={1}>
                      {item.venue === 'Casa' ? 'vs ' : '@ '}
                      {item.opponentName}
                    </Text>
                    <Text style={styles.stadiumTxt}>{item.venue}</Text>
                  </View>
                </View>

                <Text style={styles.scoreResult}>{item.score}</Text>

                <View style={[styles.resBadge, { backgroundColor: resBg }]}>
                  <Text style={[styles.resTxt, { color: resColor }]}>
                    {item.result}
                  </Text>
                </View>
              </View>
            );
          })
        )}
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
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: '#131F30',
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  modeBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 6,
  },
  modeBtnActive: {
    backgroundColor: '#5CE1B8',
  },
  modeTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  modeTxtActive: {
    color: '#0A111B',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#162436',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  filterBtnActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.18)',
    borderColor: '#5CE1B8',
  },
  filterTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  filterTxtActive: {
    color: '#5CE1B8',
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: 6,
    paddingBottom: 16,
  },
  emptyTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    paddingVertical: 14,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#131F30',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  matchRowNext: {
    borderColor: 'rgba(92, 225, 184, 0.55)',
    backgroundColor: 'rgba(92, 225, 184, 0.07)',
  },
  matchRowCup: {
    borderColor: 'rgba(250, 204, 21, 0.35)',
  },
  dateCol: {
    width: 66,
  },
  dateTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  dateTxtNext: {
    color: '#5CE1B8',
  },
  dateTxtCup: {
    color: '#FACC15',
  },
  roundLabel: {
    color: '#64748B',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
  },
  compBadge: {
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    width: 56,
    alignItems: 'center',
  },
  compBadgeLeague: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
  },
  compBadgeCup: {
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
  },
  compBadgeTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
    letterSpacing: 0.5,
  },
  compTxtLeague: {
    color: '#38BDF8',
  },
  compTxtCup: {
    color: '#FACC15',
  },
  oppCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  tbdCrest: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tbdTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  oppTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  oppName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12.5,
  },
  stadiumTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
  },
  restPill: {
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  restNormal: {
    backgroundColor: 'rgba(92, 225, 184, 0.12)',
  },
  restTight: {
    backgroundColor: 'rgba(251, 146, 60, 0.16)',
  },
  restTxt: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  restTxtNormal: {
    color: '#5CE1B8',
  },
  restTxtTight: {
    color: '#FB923C',
  },
  playNowBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  playNowTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  simUntilBtn: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  simUntilTxt: {
    color: '#38BDF8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  scoreResult: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12.5,
  },
  resBadge: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
  pressed: {
    opacity: 0.78,
  },
});
