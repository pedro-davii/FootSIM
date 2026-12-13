import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  computePlayerMarketValue,
  formatMoneyBRL,
  RosterPlayer,
} from '../engine/marketEngine';
import { PlayerInjuryInfo, PlayerSeasonStat } from '../engine/seasonEngine';
import { Team } from '../types/game';
import { CardIcon, MedicalIcon } from './Icons';
import { PlayerDetailModal, PlayerWithMeta } from './PlayerDetailModal';

interface SquadViewProps {
  team: Team;
  roster: RosterPlayer[];
  budget: number;
  playerStats: Record<string, PlayerSeasonStat>;
  playerCondition: Record<string, number>;
  yellowCards: Record<string, number>;
  suspendedIds: string[];
  injuries: Record<string, PlayerInjuryInfo>;
  transferListedIds?: string[];
  comparePool?: PlayerWithMeta[];
  onToggleTransferList?: (playerId: string) => void;
  onSellPlayer: (player: RosterPlayer, fee: number) => void;
}

type SectorFilter = 'TODOS' | 'GOL' | 'DEF' | 'MEI' | 'ATA';
type SortKey =
  | 'pos'
  | 'name'
  | 'age'
  | 'fin'
  | 'pas'
  | 'dri'
  | 'fis'
  | 'def'
  | 'cond'
  | 'rating'
  | 'ovr'
  | 'val';

const POS_ORDER: Record<string, number> = {
  GOL: 1,
  ZAG: 2,
  LE: 3,
  LD: 4,
  VOL: 5,
  MC: 6,
  MEI: 7,
  ME: 8,
  MD: 9,
  PE: 10,
  PD: 11,
  ATA: 12,
};

function matchesSector(pos: string, filter: SectorFilter): boolean {
  if (filter === 'TODOS') return true;
  if (filter === 'GOL') return pos === 'GOL';
  if (filter === 'DEF') return pos === 'ZAG' || pos === 'LE' || pos === 'LD';
  if (filter === 'MEI')
    return pos === 'VOL' || pos === 'MC' || pos === 'MEI' || pos === 'ME' || pos === 'MD';
  return pos === 'ATA' || pos === 'PE' || pos === 'PD';
}

export function SquadView({
  team,
  roster,
  budget,
  playerStats,
  playerCondition,
  yellowCards,
  suspendedIds,
  injuries,
  transferListedIds = [],
  comparePool,
  onToggleTransferList,
  onSellPlayer,
}: SquadViewProps) {
  const [sector, setSector] = useState<SectorFilter>('TODOS');
  const [sortKey, setSortKey] = useState<SortKey>('ovr');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerWithMeta | null>(
    null
  );
  const suspendedSet = useMemo(() => new Set(suspendedIds), [suspendedIds]);
  const listedSet = useMemo(() => new Set(transferListedIds), [transferListedIds]);
  const injuredCount = Object.keys(injuries).length;
  const penduradosCount = useMemo(
    () =>
      roster.filter(
        (p) => !suspendedSet.has(p.id) && (yellowCards[p.id] ?? 0) === 2
      ).length,
    [roster, suspendedSet, yellowCards]
  );

  const getAvgRating = (playerId: string): number => {
    const st = playerStats[playerId];
    if (!st || !st.ratingCount || !st.ratingSum) return 0;
    return st.ratingSum / st.ratingCount;
  };

  const handleSortPress = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'pos' ? 'asc' : 'desc');
    }
  };

  const filtered = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return roster
      .filter((p) => matchesSector(p.position, sector))
      .sort((a, b) => {
        switch (sortKey) {
          case 'pos':
            return (
              ((POS_ORDER[a.position] ?? 99) - (POS_ORDER[b.position] ?? 99)) *
                dir || b.ovr - a.ovr
            );
          case 'name':
            return a.name.localeCompare(b.name) * dir;
          case 'age':
            return (a.age - b.age) * dir;
          case 'fin':
            return (a.stats.fin - b.stats.fin) * dir;
          case 'pas':
            return (a.stats.pas - b.stats.pas) * dir;
          case 'dri':
            return (a.stats.dri - b.stats.dri) * dir;
          case 'fis':
            return (a.stats.fis - b.stats.fis) * dir;
          case 'def':
            return (a.stats.def - b.stats.def) * dir;
          case 'cond':
            return (
              ((playerCondition[a.id] ?? 100) - (playerCondition[b.id] ?? 100)) *
              dir
            );
          case 'rating':
            return (getAvgRating(a.id) - getAvgRating(b.id)) * dir;
          case 'val':
            return (
              (computePlayerMarketValue(a) - computePlayerMarketValue(b)) * dir
            );
          case 'ovr':
          default:
            return (a.ovr - b.ovr) * dir;
        }
      });
  }, [roster, sector, sortKey, sortDir, playerCondition]);

  const localComparePool = useMemo<PlayerWithMeta[]>(() => {
    if (comparePool && comparePool.length > 0) return comparePool;
    return roster.map((p) => ({
      player: p,
      clubName: team.name,
      condition: playerCondition[p.id] ?? 100,
      stats: playerStats[p.id],
    }));
  }, [comparePool, roster, team.name, playerCondition, playerStats]);

  const renderSortLabel = (label: string, key: SortKey) => {
    if (sortKey !== key) return label;
    return `${label}${sortDir === 'desc' ? '▼' : '▲'}`;
  };

  const handleSellPress = (player: RosterPlayer) => {
    if (roster.length <= 18) {
      Alert.alert(
        'Elenco mínimo',
        'Você precisa manter pelo menos 18 jogadores no elenco.'
      );
      return;
    }
    const fee = computePlayerMarketValue(player);
    Alert.alert(
      'Confirmar venda',
      `Vender ${player.name} (${player.position}, OVR ${player.ovr}) por ${formatMoneyBRL(fee)}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Vender',
          style: 'destructive',
          onPress: () => onSellPlayer(player, fee),
        },
      ]
    );
  };

  return (
    <View style={styles.root}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Elenco · {team.name}</Text>
          <Text style={styles.sub}>
            {roster.length} atletas · {injuredCount} DM · {suspendedIds.length}{' '}
            suspenso(s) · {penduradosCount} pendurado(s)
          </Text>
        </View>

        <View style={styles.budgetPill}>
          <Text style={styles.budgetLabel}>CAIXA</Text>
          <Text style={styles.budgetVal}>{formatMoneyBRL(budget)}</Text>
        </View>
      </View>

      {/* Filtros de setor */}
      <View style={styles.filterRow}>
        {(['TODOS', 'GOL', 'DEF', 'MEI', 'ATA'] as SectorFilter[]).map((s) => (
          <Pressable
            key={s}
            onPress={() => setSector(s)}
            style={[styles.filterBtn, sector === s && styles.filterBtnActive]}
          >
            <Text
              style={[
                styles.filterTxt,
                sector === s && styles.filterTxtActive,
              ]}
            >
              {s}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Cabeçalho da tabela (clicável para ordenar) */}
      <View style={styles.tableHead}>
        <Pressable onPress={() => handleSortPress('pos')} style={styles.colPos}>
          <Text style={[styles.th, sortKey === 'pos' && styles.thActive]}>
            {renderSortLabel('POS', 'pos')}
          </Text>
        </Pressable>
        <Pressable onPress={() => handleSortPress('name')} style={styles.colName}>
          <Text
            style={[
              styles.th,
              { textAlign: 'left' },
              sortKey === 'name' && styles.thActive,
            ]}
          >
            {renderSortLabel('JOGADOR', 'name')}
          </Text>
        </Pressable>
        {(
          [
            ['ID', 'age', styles.colSmall],
            ['FIN', 'fin', styles.colSmall],
            ['PAS', 'pas', styles.colSmall],
            ['DRI', 'dri', styles.colSmall],
            ['FIS', 'fis', styles.colSmall],
            ['DEF', 'def', styles.colSmall],
            ['COND', 'cond', styles.colCond],
            ['NOTA', 'rating', styles.colCond],
            ['OVR', 'ovr', styles.colOvr],
            ['VALOR', 'val', styles.colVal],
          ] as [string, SortKey, any][]
        ).map(([lbl, key, colStyle]) => (
          <Pressable
            key={key}
            onPress={() => handleSortPress(key)}
            style={colStyle}
          >
            <Text style={[styles.th, sortKey === key && styles.thActive]}>
              {renderSortLabel(lbl, key)}
            </Text>
          </Pressable>
        ))}
        <Text style={[styles.th, styles.colAct]}></Text>
      </View>

      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {filtered.map((p) => {
          const isSusp = suspendedSet.has(p.id);
          const injury = injuries[p.id];
          const yellows = yellowCards[p.id] ?? 0;
          const st = playerStats[p.id];
          const fee = computePlayerMarketValue(p);
          const delta = p.ovrDelta ?? 0;

          return (
            <View
              key={p.id}
              style={[
                styles.row,
                isSusp && styles.rowSuspended,
                !isSusp && injury && styles.rowInjured,
              ]}
            >
              <View style={styles.colPos}>
                <View style={styles.posBadge}>
                  <Text style={styles.posTxt}>{p.position}</Text>
                </View>
              </View>

              <Pressable
                onPress={() =>
                  setSelectedPlayer({
                    player: p,
                    clubName: team.name,
                    condition: playerCondition[p.id] ?? 100,
                    stats: st,
                  })
                }
                style={[styles.colName, styles.nameCol]}
              >
                <Text style={styles.nameTxt} numberOfLines={1}>
                  {p.name}
                </Text>
                {injury && (
                  <View style={styles.dmInline}>
                    <MedicalIcon size={11} color="#FB923C" />
                    <Text style={styles.dmTag}>DM ({injury.roundsLeft}r)</Text>
                  </View>
                )}
                {isSusp && <Text style={styles.suspTag}>SUSPENSO</Text>}
                {!isSusp && yellows === 2 && (
                  <View style={styles.yellowInline}>
                    <CardIcon size={11} color="#FACC15" />
                    <Text style={styles.pendTag}>PEND.</Text>
                  </View>
                )}
                {!isSusp && yellows === 1 && (
                  <View style={styles.yellowInline}>
                    <CardIcon size={11} color="#FACC15" />
                    <Text style={styles.yellowTag}>1</Text>
                  </View>
                )}
              </Pressable>

              <Text style={[styles.tdMuted, styles.colSmall]}>{p.age}</Text>
              <Text style={[styles.tdAttr, styles.colSmall]}>{p.stats.fin}</Text>
              <Text style={[styles.tdAttr, styles.colSmall]}>{p.stats.pas}</Text>
              <Text style={[styles.tdAttr, styles.colSmall]}>{p.stats.dri}</Text>
              <Text style={[styles.tdAttr, styles.colSmall]}>{p.stats.fis}</Text>
              <Text style={[styles.tdAttr, styles.colSmall]}>{p.stats.def}</Text>
              {(() => {
                const cond = playerCondition[p.id] ?? 100;
                const condColor =
                  cond >= 82 ? '#5CE1B8' : cond >= 65 ? '#FACC15' : '#F87171';
                return (
                  <Text
                    style={[
                      styles.tdAttr,
                      styles.colCond,
                      { color: condColor },
                    ]}
                  >
                    {cond}%
                  </Text>
                );
              })()}
              {(() => {
                const avgR = getAvgRating(p.id);
                const rColor =
                  avgR >= 7.4
                    ? '#5CE1B8'
                    : avgR >= 6.6
                    ? '#38BDF8'
                    : avgR > 0
                    ? '#FACC15'
                    : '#64748B';
                return (
                  <Text
                    style={[styles.tdAttr, styles.colCond, { color: rColor }]}
                  >
                    {avgR > 0 ? avgR.toFixed(1) : '—'}
                  </Text>
                );
              })()}

              <View style={[styles.colOvr, styles.ovrWrap]}>
                <Text style={styles.ovrTxt}>{p.ovr}</Text>
                {delta > 0 && <Text style={styles.deltaUp}>↑{delta}</Text>}
                {delta < 0 && <Text style={styles.deltaDown}>↓{Math.abs(delta)}</Text>}
              </View>

              <Text style={[styles.tdVal, styles.colVal]}>
                {formatMoneyBRL(fee)}
              </Text>

              <View style={styles.colAct}>
                {onToggleTransferList ? (
                  <Pressable
                    onPress={() => onToggleTransferList(p.id)}
                    style={({ pressed }) => [
                      styles.sellBtn,
                      listedSet.has(p.id) && styles.listedBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sellBtnTxt,
                        listedSet.has(p.id) && styles.listedBtnTxt,
                      ]}
                    >
                      {listedSet.has(p.id) ? 'Listado' : 'Listar'}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => handleSellPress(p)}
                    style={({ pressed }) => [
                      styles.sellBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.sellBtnTxt}>Vender</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <PlayerDetailModal
        visible={Boolean(selectedPlayer)}
        target={selectedPlayer}
        comparePool={localComparePool}
        onClose={() => setSelectedPlayer(null)}
      />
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
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterBtn: {
    paddingHorizontal: 12,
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
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  th: {
    color: '#64748B',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  thActive: {
    color: '#5CE1B8',
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: 4,
    paddingBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#131F30',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  rowSuspended: {
    borderColor: 'rgba(248, 113, 113, 0.5)',
    backgroundColor: 'rgba(248, 113, 113, 0.08)',
  },
  rowInjured: {
    borderColor: 'rgba(251, 146, 60, 0.5)',
    backgroundColor: 'rgba(251, 146, 60, 0.08)',
  },
  colPos: { width: 38, alignItems: 'center' },
  colName: { flex: 1, minWidth: 90, paddingRight: 6 },
  colSmall: { width: 28, textAlign: 'center' },
  colCond: { width: 38, textAlign: 'center' },
  colOvr: { width: 46, alignItems: 'center' },
  colVal: { width: 64, textAlign: 'right' },
  colAct: { width: 54, alignItems: 'flex-end' },
  posBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  posTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
  },
  nameCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  nameTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    flexShrink: 1,
  },
  suspTag: {
    color: '#F87171',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  dmTag: {
    color: '#FB923C',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  dmInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  yellowInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
  },
  yellowTag: {
    color: '#FACC15',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
  },
  pendTag: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  tdMuted: {
    color: '#94A3B8',
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
  },
  tdAttr: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  ovrWrap: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  ovrTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  deltaUp: {
    color: '#4ADE80',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
  },
  deltaDown: {
    color: '#F87171',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
  },
  tdVal: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
  },
  sellBtn: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.4)',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  sellBtnTxt: {
    color: '#FCA5A5',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  listedBtn: {
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
    borderColor: '#FACC15',
  },
  listedBtnTxt: {
    color: '#FACC15',
  },
  pressed: {
    opacity: 0.75,
  },
});
