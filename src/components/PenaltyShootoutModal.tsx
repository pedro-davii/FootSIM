import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Agent2D } from '../engine/matchSim2D';
import { Team } from '../types/game';
import { TeamCrest } from './TeamCrest';

interface PenaltyShootoutModalProps {
  visible: boolean;
  homeTeam: Team;
  awayTeam: Team;
  agents: Agent2D[];
  stageLabel: string;
  preferredPenaltyTakerId?: string;
  onComplete: (penalties: { home: number; away: number }) => void;
}

type KickOutcome = 'goal' | 'saved' | 'missed';
type AimDir = 'left' | 'center' | 'right';

interface KickRecord {
  side: 'home' | 'away';
  takerName: string;
  outcome: KickOutcome;
  aim: AimDir;
  gkDive: AimDir;
}

const DIRS: AimDir[] = ['left', 'center', 'right'];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function PenaltyShootoutModal({
  visible,
  homeTeam,
  awayTeam,
  agents,
  stageLabel,
  preferredPenaltyTakerId,
  onComplete,
}: PenaltyShootoutModalProps) {
  const homeTakers = useMemo(() => {
    const list = agents
      .filter((a) => a.side === 'home' && !a.sentOff && !a.isGoalkeeper)
      .sort((a, b) => b.fin * 1.4 + b.ovr - (a.fin * 1.4 + a.ovr));
    if (preferredPenaltyTakerId) {
      const idx = list.findIndex((a) => a.id === preferredPenaltyTakerId);
      if (idx > 0) {
        const [first] = list.splice(idx, 1);
        list.unshift(first);
      }
    }
    return list;
  }, [agents, preferredPenaltyTakerId]);
  const awayTakers = useMemo(() => {
    const list = agents
      .filter((a) => a.side === 'away' && !a.sentOff && !a.isGoalkeeper)
      .sort((a, b) => b.fin * 1.4 + b.ovr - (a.fin * 1.4 + a.ovr));
    if (preferredPenaltyTakerId) {
      const idx = list.findIndex((a) => a.id === preferredPenaltyTakerId);
      if (idx > 0) {
        const [first] = list.splice(idx, 1);
        list.unshift(first);
      }
    }
    return list;
  }, [agents, preferredPenaltyTakerId]);

  const homeGk = useMemo(
    () => agents.find((a) => a.side === 'home' && a.isGoalkeeper),
    [agents]
  );
  const awayGk = useMemo(
    () => agents.find((a) => a.side === 'away' && a.isGoalkeeper),
    [agents]
  );

  const [kicks, setKicks] = useState<KickRecord[]>([]);
  const [autoPlay, setAutoPlay] = useState(false);

  useEffect(() => {
    if (visible) {
      setKicks([]);
      setAutoPlay(false);
    }
  }, [visible]);

  const homeKicks = kicks.filter((k) => k.side === 'home');
  const awayKicks = kicks.filter((k) => k.side === 'away');
  const homeScore = homeKicks.filter((k) => k.outcome === 'goal').length;
  const awayScore = awayKicks.filter((k) => k.outcome === 'goal').length;

  // Verifica encerramento matemático (5 cobranças ou morte súbita)
  const isFinished = useMemo(() => {
    const hCount = homeKicks.length;
    const aCount = awayKicks.length;
    if (hCount < 5 || aCount < 5) {
      const hRem = Math.max(0, 5 - hCount);
      const aRem = Math.max(0, 5 - aCount);
      if (homeScore > awayScore + aRem) return true;
      if (awayScore > homeScore + hRem) return true;
      return false;
    }
    return hCount === aCount && homeScore !== awayScore;
  }, [homeKicks.length, awayKicks.length, homeScore, awayScore]);

  const nextSide: 'home' | 'away' =
    homeKicks.length <= awayKicks.length ? 'home' : 'away';

  const takeNextKick = () => {
    if (isFinished) return;

    const side = nextSide;
    const takers = side === 'home' ? homeTakers : awayTakers;
    const gk = side === 'home' ? awayGk : homeGk;
    const kickIdx = side === 'home' ? homeKicks.length : awayKicks.length;
    const taker = takers[kickIdx % Math.max(1, takers.length)];

    const aim = pickRandom(DIRS);
    const gkDive = pickRandom(DIRS);

    const fin = taker ? taker.fin : 13;
    const gkOvr = gk ? gk.ovr : 78;
    const baseGoalProb = Math.max(
      0.58,
      Math.min(0.88, 0.74 + (fin - 14) * 0.015 - (gkOvr - 80) * 0.005)
    );

    const roll = Math.random();
    let outcome: KickOutcome = 'goal';
    if (roll < baseGoalProb) {
      outcome = 'goal';
    } else if (roll < baseGoalProb + 0.16) {
      outcome = 'saved';
    } else {
      outcome = 'missed';
    }

    // Ajusta visualmente o salto do goleiro para fazer sentido com a defesa
    const visualGkDive: AimDir =
      outcome === 'saved'
        ? aim
        : outcome === 'goal' && aim === gkDive
        ? DIRS.find((d) => d !== aim) ?? gkDive
        : gkDive;

    setKicks((prev) => [
      ...prev,
      {
        side,
        takerName: taker?.name ?? (side === 'home' ? homeTeam.shortName : awayTeam.shortName),
        outcome,
        aim,
        gkDive: visualGkDive,
      },
    ]);
  };

  useEffect(() => {
    if (!autoPlay || isFinished || !visible) return;
    const t = setTimeout(() => {
      takeNextKick();
    }, 850);
    return () => clearTimeout(t);
  });

  const lastKick = kicks.length > 0 ? kicks[kicks.length - 1] : null;
  const winnerTeam = isFinished
    ? homeScore > awayScore
      ? homeTeam
      : awayTeam
    : null;

  const getBallLeftPct = (aim: AimDir) =>
    aim === 'left' ? '18%' : aim === 'right' ? '78%' : '48%';
  const getGkLeftPct = (dive: AimDir) =>
    dive === 'left' ? '22%' : dive === 'right' ? '72%' : '47%';

  const totalSlots = Math.max(5, homeKicks.length, awayKicks.length);

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.kicker}>
            🏆 COPA DO BRASIL · {stageLabel.toUpperCase()} · PÊNALTIS
          </Text>

          {/* Placar dos Pênaltis */}
          <View style={styles.scoreHeader}>
            <View style={styles.teamCol}>
              <TeamCrest team={homeTeam} size={26} />
              <Text style={styles.teamName} numberOfLines={1}>
                {homeTeam.shortName}
              </Text>
            </View>
            <View style={styles.scoreBox}>
              <Text style={styles.scoreNum}>{homeScore}</Text>
              <Text style={styles.scoreSep}>×</Text>
              <Text style={styles.scoreNum}>{awayScore}</Text>
            </View>
            <View style={[styles.teamCol, styles.teamColRight]}>
              <Text style={styles.teamName} numberOfLines={1}>
                {awayTeam.shortName}
              </Text>
              <TeamCrest team={awayTeam} size={26} />
            </View>
          </View>

          {/* Visual 2D do Gol e da Cobrança */}
          <View style={styles.goalFrame}>
            <View style={styles.crossbar} />
            <View style={styles.postLeft} />
            <View style={styles.postRight} />

            {/* Goleiro */}
            <View
              style={[
                styles.gkMarker,
                {
                  left: lastKick ? getGkLeftPct(lastKick.gkDive) : '47%',
                },
              ]}
            >
              <Text style={styles.gkTxt}>GOL</Text>
            </View>

            {/* Bola */}
            {lastKick && (
              <View
                style={[
                  styles.ballMarker,
                  {
                    left: getBallLeftPct(lastKick.aim),
                    top: lastKick.outcome === 'missed' ? 6 : 34,
                  },
                ]}
              />
            )}

            {/* Resultado do último chute */}
            <View style={styles.lastKickOverlay}>
              {lastKick ? (
                <>
                  <Text
                    style={[
                      styles.outcomeTxt,
                      lastKick.outcome === 'goal'
                        ? styles.outcomeGoal
                        : styles.outcomeMiss,
                    ]}
                  >
                    {lastKick.outcome === 'goal'
                      ? 'GOL!'
                      : lastKick.outcome === 'saved'
                      ? 'DEFENDEU!'
                      : 'PRA FORA!'}
                  </Text>
                  <Text style={styles.takerSub}>
                    {lastKick.takerName} (
                    {lastKick.side === 'home'
                      ? homeTeam.shortName
                      : awayTeam.shortName}
                    )
                  </Text>
                </>
              ) : (
                <Text style={styles.takerSub}>
                  Empate nos 90 minutos — decisão na marca da cal!
                </Text>
              )}
            </View>
          </View>

          {/* Bolinhas das cobranças */}
          <View style={styles.dotsSection}>
            <View style={styles.dotsRow}>
              <Text style={styles.dotsAbbr}>{homeTeam.shortName}</Text>
              <View style={styles.dotsList}>
                {Array.from({ length: totalSlots }).map((_, i) => {
                  const k = homeKicks[i];
                  return (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        k?.outcome === 'goal' && styles.dotGoal,
                        k && k.outcome !== 'goal' && styles.dotMiss,
                      ]}
                    />
                  );
                })}
              </View>
            </View>

            <View style={styles.dotsRow}>
              <Text style={styles.dotsAbbr}>{awayTeam.shortName}</Text>
              <View style={styles.dotsList}>
                {Array.from({ length: totalSlots }).map((_, i) => {
                  const k = awayKicks[i];
                  return (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        k?.outcome === 'goal' && styles.dotGoal,
                        k && k.outcome !== 'goal' && styles.dotMiss,
                      ]}
                    />
                  );
                })}
              </View>
            </View>
          </View>

          {/* Controles */}
          <View style={styles.footer}>
            {isFinished && winnerTeam ? (
              <Pressable
                onPress={() => onComplete({ home: homeScore, away: awayScore })}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnTxt}>
                  {winnerTeam.id === homeTeam.id
                    ? `Classificado! Continuar →`
                    : `${winnerTeam.shortName} vence nos pênaltis · Continuar →`}
                </Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  onPress={() => setAutoPlay((v) => !v)}
                  style={styles.ghostBtn}
                >
                  <Text style={styles.ghostBtnTxt}>
                    {autoPlay ? 'Pausar Auto' : 'Auto'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={takeNextKick}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnTxt}>
                    Cobrar ({nextSide === 'home' ? homeTeam.shortName : awayTeam.shortName}) →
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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#0E1726',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    padding: 16,
    gap: 12,
  },
  kicker: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 1.1,
    textAlign: 'center',
  },
  scoreHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  teamCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  teamColRight: {
    justifyContent: 'flex-end',
  },
  teamName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
  },
  scoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#162436',
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  scoreNum: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_900Black',
    fontSize: 22,
  },
  scoreSep: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  goalFrame: {
    height: 112,
    backgroundColor: '#15542E',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 10,
  },
  crossbar: {
    position: 'absolute',
    top: 14,
    left: '12%',
    right: '12%',
    height: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
  },
  postLeft: {
    position: 'absolute',
    top: 14,
    bottom: 24,
    left: '12%',
    width: 4,
    backgroundColor: '#FFFFFF',
  },
  postRight: {
    position: 'absolute',
    top: 14,
    bottom: 24,
    right: '12%',
    width: 4,
    backgroundColor: '#FFFFFF',
  },
  gkMarker: {
    position: 'absolute',
    top: 38,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FACC15',
    borderWidth: 2,
    borderColor: '#0A111B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gkTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_900Black',
    fontSize: 7.5,
  },
  ballMarker: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#0A111B',
  },
  lastKickOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(10, 17, 27, 0.78)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
  },
  outcomeTxt: {
    fontFamily: 'Outfit_900Black',
    fontSize: 15,
    letterSpacing: 0.8,
  },
  outcomeGoal: {
    color: '#5CE1B8',
  },
  outcomeMiss: {
    color: '#F87171',
  },
  takerSub: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
  },
  dotsSection: {
    gap: 6,
    backgroundColor: '#131F30',
    borderRadius: 9,
    padding: 10,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dotsAbbr: {
    width: 36,
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  dotsList: {
    flexDirection: 'row',
    gap: 7,
    flexWrap: 'wrap',
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  dotGoal: {
    backgroundColor: '#5CE1B8',
    borderColor: '#5CE1B8',
  },
  dotMiss: {
    backgroundColor: '#F87171',
    borderColor: '#F87171',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  ghostBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  ghostBtnTxt: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  primaryBtn: {
    backgroundColor: '#6EE7B7',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 7,
  },
  primaryBtnTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
});
