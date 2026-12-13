import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CalendarScheduleItem,
  getTeamById,
  hasReachedCalendarTarget,
  SeasonState,
  simulateSingleNextMatch,
  SingleSimMatchSummary,
} from '../engine/seasonEngine';
import { TeamLineupConfig } from '../types/match';
import { TeamCrest } from './TeamCrest';

interface CalendarSimModalProps {
  visible: boolean;
  target: CalendarScheduleItem | null;
  season: SeasonState;
  userLineup: TeamLineupConfig;
  onSeasonStep: (nextSeason: SeasonState) => void;
  onClose: () => void;
}

export function CalendarSimModal({
  visible,
  target,
  season,
  userLineup,
  onSeasonStep,
  onClose,
}: CalendarSimModalProps) {
  const [results, setResults] = useState<SingleSimMatchSummary[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [finished, setFinished] = useState(false);

  const seasonRef = useRef(season);
  seasonRef.current = season;
  const lineupRef = useRef(userLineup);
  lineupRef.current = userLineup;
  const onStepRef = useRef(onSeasonStep);
  onStepRef.current = onSeasonStep;

  useEffect(() => {
    if (visible && target) {
      setResults([]);
      setFinished(false);
      setIsRunning(true);
    } else {
      setIsRunning(false);
    }
  }, [visible, target]);

  useEffect(() => {
    if (!visible || !target || !isRunning) return;

    const timer = setTimeout(() => {
      const cur = seasonRef.current;
      if (
        hasReachedCalendarTarget(cur, {
          competition: target.competition,
          round: target.round,
          cupStage: target.cupStage,
        })
      ) {
        setIsRunning(false);
        setFinished(true);
        return;
      }

      const step = simulateSingleNextMatch(cur, lineupRef.current);
      if (!step) {
        setIsRunning(false);
        setFinished(true);
        return;
      }

      onStepRef.current(step.nextSeason);
      setResults((prev) => [step.match, ...prev]);

      if (
        hasReachedCalendarTarget(step.nextSeason, {
          competition: target.competition,
          round: target.round,
          cupStage: target.cupStage,
        })
      ) {
        setIsRunning(false);
        setFinished(true);
      }
    }, 360);

    return () => clearTimeout(timer);
  }, [visible, target, isRunning, results.length]);

  if (!target) return null;

  const currentPos =
    season.standings.findIndex((s) => s.clubId === season.userTeamId) + 1;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={() => {
        if (!isRunning) onClose();
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>
                {finished
                  ? 'SIMULAÇÃO CONCLUÍDA'
                  : isRunning
                  ? 'SIMULANDO JOGO A JOGO (MOTOR 2D)...'
                  : 'SIMULAÇÃO PAUSADA'}
              </Text>
              <Text style={styles.title} numberOfLines={1}>
                Até {target.competition} ({target.label}) × {target.opponentName}
              </Text>
              <Text style={styles.sub}>
                {results.length} partida(s) simulada(s) · Posição atual:{' '}
                {currentPos}º lugar
              </Text>
            </View>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {results.length === 0 ? (
              <Text style={styles.emptyTxt}>Preparando próxima partida...</Text>
            ) : (
              results.map((m) => {
                const home = getTeamById(m.homeTeamId);
                const away = getTeamById(m.awayTeamId);
                const isCup = m.competition === 'Copa do Brasil';
                const resBg =
                  m.userResult === 'V'
                    ? 'rgba(92, 225, 184, 0.2)'
                    : m.userResult === 'D'
                    ? 'rgba(248, 113, 113, 0.2)'
                    : 'rgba(148, 163, 184, 0.2)';
                const resColor =
                  m.userResult === 'V'
                    ? '#5CE1B8'
                    : m.userResult === 'D'
                    ? '#F87171'
                    : '#CBD5E1';

                return (
                  <View key={m.id} style={styles.row}>
                    <Text
                      style={[styles.label, isCup && { color: '#FACC15' }]}
                      numberOfLines={1}
                    >
                      {m.label}
                    </Text>

                    <View style={styles.teamsWrap}>
                      <View style={styles.teamSide}>
                        <Text style={styles.teamName} numberOfLines={1}>
                          {home.shortName}
                        </Text>
                        <TeamCrest team={home} size={18} />
                      </View>

                      <Text style={styles.scoreTxt}>
                        {m.homeGoals} × {m.awayGoals}
                        {m.penaltiesTxt ? ` (${m.penaltiesTxt})` : ''}
                      </Text>

                      <View style={[styles.teamSide, styles.teamRight]}>
                        <TeamCrest team={away} size={18} />
                        <Text style={styles.teamName} numberOfLines={1}>
                          {away.shortName}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.resBadge, { backgroundColor: resBg }]}>
                      <Text style={[styles.resTxt, { color: resColor }]}>
                        {m.userResult}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={styles.footer}>
            {isRunning ? (
              <Pressable
                onPress={() => setIsRunning(false)}
                style={styles.stopBtn}
              >
                <Text style={styles.stopTxt}>Pausar</Text>
              </Pressable>
            ) : !finished ? (
              <>
                <Pressable
                  onPress={() => setIsRunning(true)}
                  style={styles.resumeBtn}
                >
                  <Text style={styles.resumeTxt}>Continuar</Text>
                </Pressable>
                <Pressable onPress={onClose} style={styles.closeBtn}>
                  <Text style={styles.closeTxt}>Fechar</Text>
                </Pressable>
              </>
            ) : (
              <Pressable onPress={onClose} style={styles.resumeBtn}>
                <Text style={styles.resumeTxt}>Concluir</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.86)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '86%',
    backgroundColor: '#111C2D',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.9,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
    marginTop: 2,
  },
  sub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
  },
  list: {
    maxHeight: 280,
  },
  listContent: {
    gap: 6,
  },
  emptyTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0C1524',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  label: {
    width: 68,
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  teamsWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  teamSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  teamRight: {
    justifyContent: 'flex-start',
  },
  teamName: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  scoreTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    minWidth: 46,
    textAlign: 'center',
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
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  stopBtn: {
    backgroundColor: 'rgba(248, 113, 113, 0.16)',
    borderWidth: 1,
    borderColor: '#F87171',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  stopTxt: {
    color: '#FCA5A5',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  resumeBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  resumeTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  closeBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  closeTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
});
