import { rounds } from '../data/world';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatMoneyBRL } from '../engine/marketEngine';
import { SeasonState } from '../engine/seasonEngine';
import { Team } from '../types/game';
import { TeamCrest } from './TeamCrest';
import { MoneyIcon, TargetIcon } from './Icons';

interface BoardViewProps {
  team: Team;
  season: SeasonState;
}

function getConfidenceStatus(val: number): { label: string; color: string } {
  if (val >= 80) return { label: 'Prestígio em alta', color: '#5CE1B8' };
  if (val >= 60) return { label: 'Trabalho respaldado', color: '#38BDF8' };
  if (val >= 40) return { label: 'Sinal de alerta', color: '#FACC15' };
  return { label: 'Cargo ameaçado', color: '#F87171' };
}

function getMoraleStatus(val: number): {
  label: string;
  effect: string;
  color: string;
} {
  if (val >= 80) {
    return {
      label: 'Vestiário voando',
      effect: '+1,8% nos atributos técnicos',
      color: '#5CE1B8',
    };
  }
  if (val >= 60) {
    return {
      label: 'Ambiente positivo',
      effect: 'Desempenho normal em campo',
      color: '#38BDF8',
    };
  }
  if (val > 40) {
    return {
      label: 'Clima tenso',
      effect: 'Desempenho normal em campo',
      color: '#FACC15',
    };
  }
  return {
    label: 'Elenco abalado',
    effect: '−2% nos atributos técnicos',
    color: '#F87171',
  };
}

export function BoardView({ team, season }: BoardViewProps) {
  const currentPos = useMemo(() => {
    const idx = season.standings.findIndex((s) => s.clubId === team.id);
    return idx >= 0 ? idx + 1 : 0;
  }, [season.standings, team.id]);

  const onTarget =
    currentPos > 0 && currentPos <= season.seasonObjective.targetMaxPos;
  const confStatus = getConfidenceStatus(season.boardConfidence);
  const moraleStatus = getMoraleStatus(season.teamMorale);

  const transferBalance = useMemo(() => {
    let spent = 0;
    let earned = 0;
    let count = 0;
    for (const tr of season.transfers) {
      if (tr.id.startsWith('tr-ai-')) continue;
      count += 1;
      if (tr.type === 'buy') spent += tr.fee;
      else earned += tr.fee;
    }
    return { spent, earned, count };
  }, [season.transfers]);

  return (
    <View style={styles.root}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <TeamCrest team={team} size={28} />
          <View>
            <Text style={styles.title}>Diretoria</Text>
            <Text style={styles.sub}>
              Metas da temporada {season.year}, confiança, moral do elenco e
              finanças
            </Text>
          </View>
        </View>
        <View style={styles.budgetPill}>
          <Text style={styles.budgetLabel}>CAIXA DO CLUBE</Text>
          <Text style={styles.budgetVal}>{formatMoneyBRL(season.budget)}</Text>
        </View>
      </View>

      <View style={styles.columns}>
        {/* Coluna Esquerda: Meta e Confiança */}
        <ScrollView
          style={styles.col}
          contentContainerStyle={styles.colContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Meta da Temporada */}
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.kickerRow}>
                <TargetIcon size={14} color="#5CE1B8" />
                <Text style={styles.cardKicker}>META DA TEMPORADA</Text>
              </View>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: onTarget
                      ? 'rgba(92, 225, 184, 0.16)'
                      : 'rgba(250, 204, 21, 0.16)',
                    borderColor: onTarget ? '#5CE1B8' : '#FACC15',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillTxt,
                    { color: onTarget ? '#5CE1B8' : '#FACC15' },
                  ]}
                >
                  {onTarget ? 'NO ALVO' : 'ABAIXO DA META'}
                </Text>
              </View>
            </View>

            <Text style={styles.objectiveTitle}>
              {season.seasonObjective.label}
            </Text>
            <Text style={styles.objectiveSub}>
              Posição atual na {season.leagueName}: {currentPos}º lugar · Alvo: até{' '}
              {season.seasonObjective.targetMaxPos}º · Rodada{' '}
              {Math.min(rounds(season.leagueName),season.currentRound)}/{rounds(season.leagueName)}
            </Text>
          </View>

          {/* Confiança da Diretoria */}
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardKicker}>CONFIANÇA DA DIRETORIA</Text>
              <Text style={[styles.bigPct, { color: confStatus.color }]}>
                {season.boardConfidence}%
              </Text>
            </View>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${season.boardConfidence}%`,
                    backgroundColor: confStatus.color,
                  },
                ]}
              />
            </View>
            <View style={styles.cardFooter}>
              <Text style={[styles.footerStatus, { color: confStatus.color }]}>
                {confStatus.label}
              </Text>
              <Text style={styles.footerHint}>
                Sobe com vitórias, G-alvo e avanços na Copa
              </Text>
            </View>
          </View>
        </ScrollView>

        {/* Coluna Direita: Moral do Elenco e Resumo Financeiro */}
        <ScrollView
          style={styles.col}
          contentContainerStyle={styles.colContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Moral do Elenco */}
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardKicker}>MORAL DO ELENCO</Text>
              <Text style={[styles.bigPct, { color: moraleStatus.color }]}>
                {season.teamMorale}%
              </Text>
            </View>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${season.teamMorale}%`,
                    backgroundColor: moraleStatus.color,
                  },
                ]}
              />
            </View>
            <View style={styles.cardFooter}>
              <Text style={[styles.footerStatus, { color: moraleStatus.color }]}>
                {moraleStatus.label}
              </Text>
              <Text style={styles.footerHint}>{moraleStatus.effect}</Text>
            </View>
          </View>

          {/* Resumo Financeiro */}
          <View style={styles.card}>
            <View style={styles.kickerRow}>
              <MoneyIcon size={14} color="#5CE1B8" />
              <Text style={styles.cardKicker}>RESUMO FINANCEIRO</Text>
            </View>
            <View style={styles.finRow}>
              <Text style={styles.finLabel}>Caixa disponível</Text>
              <Text style={[styles.finVal, { color: '#5CE1B8' }]}>
                {formatMoneyBRL(season.budget)}
              </Text>
            </View>
            <View style={styles.finRow}>
              <Text style={styles.finLabel}>Investido em compras</Text>
              <Text style={[styles.finVal, { color: '#F87171' }]}>
                -{formatMoneyBRL(transferBalance.spent)}
              </Text>
            </View>
            <View style={styles.finRow}>
              <Text style={styles.finLabel}>Arrecadado em vendas</Text>
              <Text style={[styles.finVal, { color: '#4ADE80' }]}>
                +{formatMoneyBRL(transferBalance.earned)}
              </Text>
            </View>
            <View style={styles.finRow}>
              <Text style={styles.finLabel}>Movimentações na temporada</Text>
              <Text style={[styles.finVal, { color: '#CBD5E1' }]}>
                {transferBalance.count} negócio(s)
              </Text>
            </View>
            <Text style={styles.finNote}>
              A liga paga a premiação no fim da temporada. A Copa do Brasil paga por fase avançada.
            </Text>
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
    gap: 12,
    minHeight: 0,
  },
  col: {
    flex: 1,
  },
  colContent: {
    gap: 10,
    paddingBottom: 14,
  },
  card: {
    backgroundColor: '#131F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 14,
    gap: 8,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardKicker: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    letterSpacing: 0.9,
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusPill: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusPillTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    letterSpacing: 0.6,
  },
  objectiveTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 17,
  },
  objectiveSub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
  },
  bigPct: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 18,
  },
  barTrack: {
    height: 8,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 99,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerStatus: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  footerHint: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
    flexShrink: 1,
    textAlign: 'right',
  },
  countBadge: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  emptyTxt: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
  },
  list: {
    gap: 6,
  },
  dmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(251, 146, 60, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(251, 146, 60, 0.3)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  suspRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(248, 113, 113, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  posChip: {
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  posChipTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
  },
  dmInfo: {
    flex: 1,
    minWidth: 0,
  },
  dmName: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    flex: 1,
  },
  dmReason: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
  },
  roundsBadge: {
    backgroundColor: 'rgba(251, 146, 60, 0.2)',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  roundsBadgeTxt: {
    color: '#FB923C',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  suspTxt: {
    color: '#F87171',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  finRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  finLabel: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
  },
  finVal: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
  finNote: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
    marginTop: 2,
  },
  historyRow: {
    backgroundColor: '#0E1726',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 2,
  },
  historyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyYear: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  historyMeta: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
    flex: 1,
    textAlign: 'right',
  },
  historyTrophy: {
    color: '#FACC15',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  historySub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
  },
});
