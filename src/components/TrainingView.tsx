import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  CT_LEVEL_INFO,
  FACILITY_UPGRADE_COSTS,
  formatFacilityStars,
  formatMoneyBRL,
  RosterPlayer,
  TRAINING_FOCUSES,
  TRAINING_INTENSITIES,
  TrainingFocus,
  TrainingIntensity,
  TrainingLogEntry,
} from '../engine/marketEngine';
import { PlayerInjuryInfo } from '../engine/seasonEngine';
import {
  BoltIcon,
  PassIcon,
  ScaleIcon,
  ShieldIcon,
  StarRating,
  TargetIcon,
} from './Icons';

interface TrainingViewProps {
  roster: RosterPlayer[];
  trainingCenterLevel: number;
  budget: number;
  playerCondition: Record<string, number>;
  injuries: Record<string, PlayerInjuryInfo>;
  nextRestDays: number;
  trainingFocus: TrainingFocus;
  trainingIntensity: TrainingIntensity;
  trainingLogs: TrainingLogEntry[];
  onChangeTrainingFocus: (focus: TrainingFocus) => void;
  onChangeTrainingIntensity: (intensity: TrainingIntensity) => void;
  onUpgradeTrainingCenter: () => void;
}

const FOCUS_META: Record<
  TrainingFocus,
  { stat: string; desc: string }
> = {
  Equilibrado: {
    stat: 'Todos',
    desc: 'Evolução balanceada em todos os atributos dos jovens.',
  },
  Finalização: {
    stat: 'FIN',
    desc: 'Foco em chutes, posicionamento na área e precisão.',
  },
  'Passe & Posse': {
    stat: 'PAS',
    desc: 'Melhora visão de jogo, qualidade de passe e criação.',
  },
  Defesa: {
    stat: 'DEF',
    desc: 'Aprimora desarme, cobertura e posicionamento defensivo.',
  },
  Físico: {
    stat: 'FIS',
    desc: 'Aumenta vigor físico, aceleração e resistência na partida.',
  },
};

function renderFocusIcon(focus: TrainingFocus, active: boolean) {
  const color = active ? '#5CE1B8' : '#94A3B8';
  switch (focus) {
    case 'Finalização':
      return <TargetIcon size={17} color={active ? '#5CE1B8' : '#F87171'} />;
    case 'Passe & Posse':
      return <PassIcon size={17} color={active ? '#5CE1B8' : '#38BDF8'} />;
    case 'Defesa':
      return <ShieldIcon size={17} color={active ? '#5CE1B8' : '#A78BFA'} />;
    case 'Físico':
      return <BoltIcon size={17} color={active ? '#5CE1B8' : '#FACC15'} />;
    case 'Equilibrado':
    default:
      return <ScaleIcon size={17} color={color} />;
  }
}

const INTENSITY_META: Record<
  TrainingIntensity,
  { desc: string; badge: string; color: string }
> = {
  Leve: {
    desc: 'Prioriza recuperação física (+2 por dia), evolução mais lenta.',
    badge: '+7% Recup.',
    color: '#5CE1B8',
  },
  Moderado: {
    desc: 'Equilíbrio padrão entre recuperação e evolução de jovens.',
    badge: 'Padrão',
    color: '#38BDF8',
  },
  Intenso: {
    desc: 'Jovens evoluem bem mais rápido, com 1 ponto a menos de recuperação diária.',
    badge: '+58% Evol.',
    color: '#FB923C',
  },
};

export function TrainingView({
  roster,
  trainingCenterLevel,
  budget,
  playerCondition,
  injuries,
  nextRestDays,
  trainingFocus,
  trainingIntensity,
  trainingLogs,
  onChangeTrainingFocus,
  onChangeTrainingIntensity,
  onUpgradeTrainingCenter,
}: TrainingViewProps) {
  const ctInfo = CT_LEVEL_INFO[trainingCenterLevel] ?? CT_LEVEL_INFO[2];
  const upgradeCost = FACILITY_UPGRADE_COSTS[trainingCenterLevel];
  const canUpgrade = typeof upgradeCost === 'number' && budget >= upgradeCost;

  const handleUpgradePress = () => {
    if (typeof upgradeCost !== 'number') return;
    if (budget < upgradeCost) {
      Alert.alert(
        'Caixa insuficiente',
        `Você precisa de ${formatMoneyBRL(upgradeCost)} para expandir o CT (caixa atual: ${formatMoneyBRL(budget)}).`
      );
      return;
    }
    Alert.alert(
      'Expandir Centro de Treinamento',
      `Investir ${formatMoneyBRL(upgradeCost)} para evoluir o CT para ${formatFacilityStars(trainingCenterLevel + 1)} estrelas (${CT_LEVEL_INFO[trainingCenterLevel + 1]?.name})?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Expandir', onPress: onUpgradeTrainingCenter },
      ]
    );
  };
  const { avgCond, tiredPlayers, youthsCount } = useMemo(() => {
    if (roster.length === 0) {
      return { avgCond: 100, tiredPlayers: [], youthsCount: 0 };
    }
    let sum = 0;
    let youths = 0;
    const withCond = roster.map((p) => {
      const cond = playerCondition[p.id] ?? 100;
      sum += cond;
      if (p.age <= 23) youths += 1;
      return { player: p, cond };
    });
    const tired = withCond
      .filter((x) => x.cond < 80)
      .sort((a, b) => a.cond - b.cond)
      .slice(0, 6);
    return {
      avgCond: Math.round(sum / roster.length),
      tiredPlayers: tired,
      youthsCount: youths,
    };
  }, [roster, playerCondition]);

  const dmCount = Object.keys(injuries).length;
  const avgColor =
    avgCond >= 82 ? '#5CE1B8' : avgCond >= 68 ? '#FACC15' : '#F87171';

  return (
    <View style={styles.root}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Centro de Treinamento</Text>
          <Text style={styles.sub}>
            Defina intensidade e foco semanal · {youthsCount} jovens (≤23 anos) em
            evolução
          </Text>
        </View>
        <View style={styles.restPill}>
          <Text style={styles.restLabel}>PRÓXIMO DESCANSO</Text>
          <Text
            style={[
              styles.restVal,
              nextRestDays <= 3 && { color: '#FB923C' },
            ]}
          >
            {nextRestDays} dias
          </Text>
        </View>
      </View>

      <View style={styles.columns}>
        {/* Coluna Esquerda: Intensidade + Foco */}
        <ScrollView
          style={styles.col}
          contentContainerStyle={styles.colContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Intensidade */}
          <View style={styles.card}>
            <Text style={styles.cardKicker}>INTENSIDADE SEMANAL</Text>
            <View style={styles.intensityRow}>
              {TRAINING_INTENSITIES.map((lvl) => {
                const active = lvl === trainingIntensity;
                const meta = INTENSITY_META[lvl];
                return (
                  <Pressable
                    key={lvl}
                    onPress={() => onChangeTrainingIntensity(lvl)}
                    style={[
                      styles.intensityCard,
                      active && {
                        borderColor: meta.color,
                        backgroundColor: 'rgba(255, 255, 255, 0.06)',
                      },
                    ]}
                  >
                    <View style={styles.intensityTop}>
                      <Text
                        style={[
                          styles.intensityTitle,
                          active && { color: meta.color },
                        ]}
                      >
                        {lvl}
                      </Text>
                      <Text
                        style={[styles.intensityBadge, { color: meta.color }]}
                      >
                        {meta.badge}
                      </Text>
                    </View>
                    <Text style={styles.intensityDesc}>{meta.desc}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Foco de Treino */}
          <View style={styles.card}>
            <Text style={styles.cardKicker}>FOCO TÉCNICO / TÁTICO</Text>
            <View style={styles.focusList}>
              {TRAINING_FOCUSES.map((focus) => {
                const active = focus === trainingFocus;
                const meta = FOCUS_META[focus];
                return (
                  <Pressable
                    key={focus}
                    onPress={() => onChangeTrainingFocus(focus)}
                    style={[
                      styles.focusRow,
                      active && styles.focusRowActive,
                    ]}
                  >
                    <View style={styles.focusIconWrap}>
                      {renderFocusIcon(focus, active)}
                    </View>
                    <View style={styles.focusBody}>
                      <View style={styles.focusNameRow}>
                        <Text
                          style={[
                            styles.focusTitle,
                            active && styles.focusTitleActive,
                          ]}
                        >
                          {focus}
                        </Text>
                        <View style={styles.statTag}>
                          <Text style={styles.statTagTxt}>{meta.stat}</Text>
                        </View>
                      </View>
                      <Text style={styles.focusDesc}>{meta.desc}</Text>
                    </View>
                    {active && <Text style={styles.checkMark}>✓</Text>}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>

        {/* Coluna Direita: Condição Física + Relatório de Evolução */}
        <ScrollView
          style={styles.col}
          contentContainerStyle={styles.colContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Condição Física do Elenco */}
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardKicker}>CONDIÇÃO FÍSICA DO ELENCO</Text>
              <Text style={[styles.avgCondVal, { color: avgColor }]}>
                {avgCond}% média
              </Text>
            </View>

            <View style={styles.condTrack}>
              <View
                style={[
                  styles.condFill,
                  { width: `${avgCond}%`, backgroundColor: avgColor },
                ]}
              />
            </View>

            <Text style={styles.condSub}>
              {tiredPlayers.length} atleta(s) abaixo de 80% · {dmCount} no DM
              {nextRestDays <= 3
                ? ' · Dica: semana curta, considere treino Leve!'
                : ''}
            </Text>

            {tiredPlayers.length > 0 && (
              <View style={styles.tiredList}>
                {tiredPlayers.map(({ player, cond }) => {
                  const c =
                    cond >= 65 ? '#FACC15' : '#F87171';
                  return (
                    <View key={player.id} style={styles.tiredRow}>
                      <Text style={styles.tiredPos}>{player.position}</Text>
                      <Text style={styles.tiredName} numberOfLines={1}>
                        {player.name}
                      </Text>
                      <Text style={[styles.tiredCond, { color: c }]}>
                        {cond}%
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          {/* Infraestrutura: Centro de Treinamento (0.5★ a 5.0★) */}
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardKicker}>
                CENTRO DE TREINAMENTO · {formatFacilityStars(trainingCenterLevel)} / 5.0
              </Text>
              <Text style={[styles.avgCondVal, { color: '#5CE1B8' }]}>
                {ctInfo.name} ({ctInfo.mult.toFixed(2)}×)
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <StarRating level={trainingCenterLevel} size={16} color="#5CE1B8" />
              <Text style={styles.condSub}>Nv {trainingCenterLevel}/10</Text>
            </View>

            <Text style={styles.condSub}>{ctInfo.desc}</Text>

            {typeof upgradeCost === 'number' ? (
              <Pressable
                onPress={handleUpgradePress}
                style={[
                  styles.upgradeBtn,
                  !canUpgrade && styles.upgradeBtnDisabled,
                ]}
              >
                <Text
                  style={[
                    styles.upgradeBtnTxt,
                    !canUpgrade && styles.upgradeBtnTxtDisabled,
                  ]}
                >
                  Expandir para {formatFacilityStars(trainingCenterLevel + 1)}★ ·{' '}
                  {formatMoneyBRL(upgradeCost)}
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.maxLvlTxt}>
                Nível máximo alcançado (5.0★ · Classe Mundial)
              </Text>
            )}
          </View>

          {/* Relatório de Evolução */}
          <View style={styles.card}>
            <Text style={styles.cardKicker}>RELATÓRIO DE EVOLUÇÃO</Text>
            {trainingLogs.length === 0 ? (
              <Text style={styles.emptyTxt}>
                Avance rodadas para acompanhar evoluções de jovens (≤23 anos) e
                desgaste natural de veteranos.
              </Text>
            ) : (
              <View style={styles.logList}>
                {trainingLogs.map((log) => (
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
                        Rodada {log.round} · {log.detail}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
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
  restPill: {
    backgroundColor: '#162436',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignItems: 'flex-end',
  },
  restLabel: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.9,
  },
  restVal: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 0,
  },
  col: {
    flex: 1,
  },
  colContent: {
    gap: 10,
    paddingBottom: 16,
  },
  card: {
    backgroundColor: '#131F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 13,
    gap: 9,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardKicker: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    letterSpacing: 0.9,
  },
  intensityRow: {
    flexDirection: 'row',
    gap: 7,
  },
  intensityCard: {
    flex: 1,
    backgroundColor: '#0E1726',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 8,
    gap: 4,
  },
  intensityTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
  },
  intensityTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  intensityBadge: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  intensityDesc: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 9.5,
    lineHeight: 13,
  },
  focusList: {
    gap: 6,
  },
  focusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#0E1726',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  focusRowActive: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.1)',
  },
  focusIconWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusBody: {
    flex: 1,
    minWidth: 0,
  },
  focusNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  focusTitle: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
  focusTitleActive: {
    color: '#5CE1B8',
  },
  statTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  statTagTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
  },
  focusDesc: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
    marginTop: 1,
  },
  checkMark: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
  },
  avgCondVal: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13.5,
  },
  condTrack: {
    height: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  condFill: {
    height: '100%',
    borderRadius: 99,
  },
  condSub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  tiredList: {
    gap: 4,
    marginTop: 2,
  },
  tiredRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0E1726',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  tiredPos: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    width: 30,
  },
  tiredName: {
    flex: 1,
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  tiredCond: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
  emptyTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
  },
  logList: {
    gap: 6,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0E1726',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  logBadge: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13,
    width: 16,
    textAlign: 'center',
  },
  logUp: {
    color: '#4ADE80',
  },
  logDown: {
    color: '#F87171',
  },
  logBody: {
    flex: 1,
    minWidth: 0,
  },
  logName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  logDetail: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
  },
  indGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  indChip: {
    width: '48.6%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0E1726',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  indChipActive: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.1)',
  },
  indName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  indMeta: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 9,
  },
  youthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0E1726',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.25)',
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  youthPos: {
    backgroundColor: 'rgba(250, 204, 21, 0.15)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  youthPosTxt: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
  },
  promoteBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  promoteTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  levelBars: {
    flexDirection: 'row',
    gap: 5,
  },
  levelSeg: {
    flex: 1,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  levelSegActive: {
    backgroundColor: '#5CE1B8',
  },
  upgradeBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  upgradeBtnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  upgradeBtnTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  upgradeBtnTxtDisabled: {
    color: '#64748B',
  },
  maxLvlTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
});
