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
  diffDaysIso,
  formatDateIsoFull,
  formatDateIsoShort,
  getTeamById,
  hasReachedDateTarget,
  isMatchDay,
  SeasonState,
  simulateOneCalendarStep,
  SingleSimMatchSummary,
} from '../engine/seasonEngine';
import { TeamLineupConfig } from '../types/match';
import { TeamCrest } from './TeamCrest';

export interface CalendarSimTarget {
  targetDateIso: string;
  title: string;
  subtitle?: string;
}

interface CalendarSimModalProps {
  visible: boolean;
  target: CalendarSimTarget | null;
  season: SeasonState;
  userLineup: TeamLineupConfig;
  onSeasonStep: (nextSeason: SeasonState) => void;
  onGoToMatch?: () => void;
  onClose: () => void;
}

type FeedEntry =
  | { kind: 'match'; id: string; dateIso: string; match: SingleSimMatchSummary }
  | { kind: 'note'; id: string; dateIso: string; text: string };

export function CalendarSimModal({
  visible,
  target,
  season,
  userLineup,
  onSeasonStep,
  onGoToMatch,
  onClose,
}: CalendarSimModalProps) {
  const [entries, setEntries] = useState<FeedEntry[]>([]);
  const [daysSimulated, setDaysSimulated] = useState(0);
  const [totalDaysTarget, setTotalDaysTarget] = useState(1);
  const [matchesSimulated, setMatchesSimulated] = useState(0);
  const [stepCount, setStepCount] = useState(0);
  const [lastWasMatch, setLastWasMatch] = useState(false);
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
      const span = Math.max(
        1,
        diffDaysIso(seasonRef.current.currentDateIso, target.targetDateIso)
      );
      setEntries([]);
      setDaysSimulated(0);
      setTotalDaysTarget(span);
      setMatchesSimulated(0);
      setStepCount(0);
      setLastWasMatch(false);
      setFinished(false);
      setIsRunning(true);
    } else {
      setIsRunning(false);
    }
  }, [visible, target]);

  useEffect(() => {
    if (!visible || !target || !isRunning) return;

    const delayMs = lastWasMatch ? 340 : 85;
    const timer = setTimeout(() => {
      const cur = seasonRef.current;
      if (hasReachedDateTarget(cur, target.targetDateIso)) {
        setIsRunning(false);
        setFinished(true);
        return;
      }

      const step = simulateOneCalendarStep(
        cur,
        target.targetDateIso,
        lineupRef.current
      );
      if (!step) {
        setIsRunning(false);
        setFinished(true);
        return;
      }

      onStepRef.current(step.nextSeason);
      setDaysSimulated((d) => d + 1);
      setStepCount((c) => c + 1);

      if (step.kind === 'match') {
        setLastWasMatch(true);
        setMatchesSimulated((m) => m + 1);
        setEntries((prev) => [
          {
            kind: 'match',
            id: step.match.id,
            dateIso: cur.currentDateIso,
            match: step.match,
          },
          ...prev,
        ]);
      } else {
        setLastWasMatch(false);
        if (step.dayNotes.length > 0) {
          setEntries((prev) => [
            ...step.dayNotes.map((text, idx) => ({
              kind: 'note' as const,
              id: `note-${step.dateIso}-${idx}`,
              dateIso: step.dateIso,
              text,
            })),
            ...prev,
          ]);
        }
      }

      if (hasReachedDateTarget(step.nextSeason, target.targetDateIso)) {
        setIsRunning(false);
        setFinished(true);
      }
    }, delayMs);

    return () => clearTimeout(timer);
  }, [visible, target, isRunning, stepCount, lastWasMatch]);

  if (!target) return null;

  const currentPos =
    season.standings.findIndex((s) => s.clubId === season.userTeamId) + 1;
  const progressPct = Math.min(
    100,
    Math.round((daysSimulated / Math.max(1, totalDaysTarget)) * 100)
  );
  const landedOnMatchDay = finished && isMatchDay(season);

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
                  ? landedOnMatchDay
                    ? 'DIA DE JOGO!'
                    : 'SIMULAÇÃO CONCLUÍDA'
                  : isRunning
                  ? 'AVANÇANDO DIA A DIA...'
                  : 'SIMULAÇÃO PAUSADA'}
              </Text>
              <Text style={styles.title} numberOfLines={1}>
                {target.title}
              </Text>
              <Text style={styles.sub}>
                {daysSimulated} dia(s) · {matchesSimulated} jogo(s) · Posição:{' '}
                {currentPos}º lugar
              </Text>
            </View>

            <View style={styles.liveDatePill}>
              <Text style={styles.liveDateLabel}>DATA ATUAL</Text>
              <Text style={styles.liveDateVal}>
                {formatDateIsoFull(season.currentDateIso)}
              </Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {entries.length === 0 ? (
              <Text style={styles.emptyTxt}>
                {finished
                  ? 'Dias avançados sem partidas no período. Elenco recuperado!'
                  : 'Avançando dias de treino e recuperação...'}
              </Text>
            ) : (
              entries.map((entry) => {
                if (entry.kind === 'note') {
                  return (
                    <View key={entry.id} style={styles.noteRow}>
                      <Text style={styles.noteDate}>
                        {formatDateIsoShort(entry.dateIso)}
                      </Text>
                      <Text style={styles.noteTxt} numberOfLines={1}>
                        Treino: {entry.text}
                      </Text>
                    </View>
                  );
                }

                const m = entry.match;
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
                  <View key={entry.id} style={styles.row}>
                    <View style={styles.labelCol}>
                      <Text
                        style={[styles.label, isCup && { color: '#FACC15' }]}
                        numberOfLines={1}
                      >
                        {m.label}
                      </Text>
                      <Text style={styles.dateMini}>
                        {formatDateIsoShort(entry.dateIso)}
                      </Text>
                    </View>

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
              <>
                {landedOnMatchDay && onGoToMatch && (
                  <Pressable
                    onPress={() => {
                      onClose();
                      onGoToMatch();
                    }}
                    style={styles.resumeBtn}
                  >
                    <Text style={styles.resumeTxt}>Ir para o jogo →</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={onClose}
                  style={landedOnMatchDay && onGoToMatch ? styles.closeBtn : styles.resumeBtn}
                >
                  <Text
                    style={
                      landedOnMatchDay && onGoToMatch
                        ? styles.closeTxt
                        : styles.resumeTxt
                    }
                  >
                    Concluir
                  </Text>
                </Pressable>
              </>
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
    maxWidth: 560,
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
    gap: 10,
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
  liveDatePill: {
    backgroundColor: '#0C1524',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: 'flex-end',
  },
  liveDateLabel: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8,
    letterSpacing: 0.8,
  },
  liveDateVal: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#5CE1B8',
  },
  list: {
    maxHeight: 260,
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
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(56, 189, 248, 0.09)',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  noteDate: {
    color: '#38BDF8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    width: 48,
  },
  noteTxt: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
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
  labelCol: {
    width: 70,
  },
  label: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  dateMini: {
    color: '#64748B',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9,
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
  },
  stopBtn: {
    backgroundColor: 'rgba(248, 113, 113, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  stopTxt: {
    color: '#F87171',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  resumeBtn: {
    backgroundColor: '#5CE1B8',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  resumeTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  closeBtn: {
    backgroundColor: '#1B2A40',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  closeTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
});
