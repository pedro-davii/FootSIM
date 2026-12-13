import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  CUP_PRIZES,
  CUP_SCHEDULE_AFTER_ROUND,
  CupStage,
  CupState,
} from '../engine/cupEngine';
import {
  formatMoneyBRL,
  TRAINING_FOCUSES,
  TrainingFocus,
  TrainingLogEntry,
} from '../engine/marketEngine';
import { getTeamById } from '../engine/seasonEngine';

interface CupTrainingViewProps {
  cup: CupState;
  pendingCupStage: Exclude<CupStage, 'Encerrada'> | null;
  userTeamId: string;
  budget: number;
  trainingFocus: TrainingFocus;
  trainingLogs: TrainingLogEntry[];
  onChangeTrainingFocus: (focus: TrainingFocus) => void;
  onGoToCupMatch: () => void;
}

const STAGES: Exclude<CupStage, 'Encerrada'>[] = [
  'Oitavas',
  'Quartas',
  'Semifinal',
  'Final',
];

export function CupTrainingView({
  cup,
  pendingCupStage,
  userTeamId,
  budget,
  trainingFocus,
  trainingLogs,
  onChangeTrainingFocus,
  onGoToCupMatch,
}: CupTrainingViewProps) {
  const championTeam = cup.championId ? getTeamById(cup.championId) : null;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Copa do Brasil & Treinos</Text>
          <Text style={styles.sub}>
            Mata-mata com pênaltis + evolução semanal dos jovens
          </Text>
        </View>
        <View style={styles.budgetPill}>
          <Text style={styles.budgetLabel}>CAIXA</Text>
          <Text style={styles.budgetVal}>{formatMoneyBRL(budget)}</Text>
        </View>
      </View>

      <View style={styles.columns}>
        {/* Coluna Esquerda: Copa do Brasil */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.cardTitle}>
                🏆 {cup.name} {cup.year}
              </Text>
              <Text style={styles.cardSub}>
                {cup.stage === 'Encerrada'
                  ? `Campeão: ${championTeam?.name ?? '—'}`
                  : pendingCupStage
                  ? `HOJE · ${pendingCupStage} · Prêmio: +${formatMoneyBRL(
                      CUP_PRIZES[pendingCupStage]
                    )}`
                  : `${cup.stage} após a Rodada ${
                      CUP_SCHEDULE_AFTER_ROUND[cup.stage]
                    } · Prêmio: +${formatMoneyBRL(CUP_PRIZES[cup.stage])}`}
              </Text>
            </View>

            {pendingCupStage && (
              <Pressable
                onPress={onGoToCupMatch}
                style={({ pressed }) => [
                  styles.playBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.playBtnTxt}>
                  Jogar {pendingCupStage} →
                </Text>
              </Pressable>
            )}
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {STAGES.map((stage) => {
              const stageMatches = cup.matches.filter((m) => m.stage === stage);
              if (stageMatches.length === 0) return null;

              return (
                <View key={stage} style={styles.stageBlock}>
                  <Text style={styles.stageTitle}>{stage.toUpperCase()}</Text>
                  {stageMatches.map((m) => {
                    const home = getTeamById(m.homeTeamId);
                    const away = getTeamById(m.awayTeamId);
                    const isUser =
                      m.homeTeamId === userTeamId ||
                      m.awayTeamId === userTeamId;

                    return (
                      <View
                        key={m.id}
                        style={[
                          styles.cupRow,
                          isUser && styles.cupRowUser,
                        ]}
                      >
                        <Text
                          style={[
                            styles.cupTeam,
                            m.winnerId === home.id && styles.cupWinner,
                          ]}
                          numberOfLines={1}
                        >
                          {home.shortName}
                        </Text>

                        <Text style={styles.cupScore}>
                          {m.played
                            ? `${m.homeGoals} × ${m.awayGoals}${
                                m.penalties
                                  ? ` (${m.penalties.home}–${m.penalties.away}p)`
                                  : ''
                              }`
                            : '×'}
                        </Text>

                        <Text
                          style={[
                            styles.cupTeam,
                            styles.textRight,
                            m.winnerId === away.id && styles.cupWinner,
                          ]}
                          numberOfLines={1}
                        >
                          {away.shortName}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </ScrollView>
        </View>

        {/* Coluna Direita: Treinos & Evolução */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>⚡ Foco de Treino Semanal</Text>
          <Text style={styles.cardSub}>
            A cada rodada, jovens (≤23 anos) evoluem no foco escolhido
          </Text>

          <View style={styles.focusGrid}>
            {TRAINING_FOCUSES.map((focus) => {
              const active = focus === trainingFocus;
              return (
                <Pressable
                  key={focus}
                  onPress={() => onChangeTrainingFocus(focus)}
                  style={[styles.focusPill, active && styles.focusPillActive]}
                >
                  <Text
                    style={[
                      styles.focusTxt,
                      active && styles.focusTxtActive,
                    ]}
                  >
                    {focus}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.stageTitle, { marginTop: 12 }]}>
            RELATÓRIO DE EVOLUÇÃO
          </Text>

          <ScrollView showsVerticalScrollIndicator={false}>
            {trainingLogs.length === 0 ? (
              <Text style={styles.empty}>
                Avance rodadas para acompanhar evoluções de jovens e desgaste de
                veteranos.
              </Text>
            ) : (
              trainingLogs.map((log) => (
                <View key={log.id} style={styles.logRow}>
                  <Text
                    style={[
                      styles.logBadge,
                      log.change === '+1' ? styles.logUp : styles.logDown,
                    ]}
                  >
                    {log.change === '+1' ? '↑' : '↓'}
                  </Text>
                  <View style={styles.logBody}>
                    <Text style={styles.logName}>{log.playerName}</Text>
                    <Text style={styles.logDetail}>
                      R{log.round} · {log.detail}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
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
  budgetPill: {
    backgroundColor: '#162436',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignItems: 'flex-end',
  },
  budgetLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.9,
  },
  budgetVal: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 0,
  },
  card: {
    flex: 1,
    backgroundColor: '#131F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 12,
    minHeight: 0,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  cardTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  cardSub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
    marginTop: 1,
  },
  playBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  playBtnTxt: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  pressed: {
    opacity: 0.78,
  },
  stageBlock: {
    marginBottom: 10,
  },
  stageTitle: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.9,
    marginBottom: 5,
  },
  cupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    marginBottom: 4,
  },
  cupRowUser: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.4)',
  },
  cupTeam: {
    flex: 1,
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  cupWinner: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
  },
  textRight: {
    textAlign: 'right',
  },
  cupScore: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    paddingHorizontal: 8,
  },
  focusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  focusPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    backgroundColor: '#162436',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  focusPillActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.18)',
    borderColor: '#5CE1B8',
  },
  focusTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
  },
  focusTxtActive: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },
  logBadge: {
    width: 22,
    textAlign: 'center',
    fontFamily: 'Outfit_900Black',
    fontSize: 13,
  },
  logUp: {
    color: '#4ADE80',
  },
  logDown: {
    color: '#F87171',
  },
  logBody: {
    flex: 1,
  },
  logName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  logDetail: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  empty: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    paddingVertical: 16,
  },
});
