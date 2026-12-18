import { ContractMenu } from './ContractMenu';
import { RenewalView } from './RenewalView';
import { SettlementShare, contractDate, payroll, reais } from '../engine/contracts';
import { ContractControls, ContractSignal } from './ContractsView';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  computePlayerMarketValue,
  formatMoneyBRL,
  getPotentialRange,
  RosterPlayer,
} from '../engine/marketEngine';
import { PlayerInjuryInfo, PlayerSeasonStat } from '../engine/seasonEngine';
import { createClubTheme } from '../theme/clubTheme';
import { Team } from '../types/game';
import { PlayerDetailModal, PlayerWithMeta } from './PlayerDetailModal';

interface SquadViewProps extends ContractControls {
  team: Team;
  roster: RosterPlayer[];
  budget: number;
  playerStats: Record<string, PlayerSeasonStat>;
  playerCondition: Record<string, number>;
  yellowCards: Record<string, number>;
  suspendedIds: string[];
  injuries: Record<string, PlayerInjuryInfo>;
  transferListedIds?: string[];
  saleOffers: import('../engine/transferMarketEngine').IncomingOffer[];
  onSalePolicy: (id: string, mode: 'list' | 'block' | 'normal', price?: number) => void;
  comparePool?: PlayerWithMeta[];
  adjustment?: number;
  loanListedIds?: string[];
  onListing: (id: string, loan: boolean) => void;
  onRelease: (id: string, share: SettlementShare) => void;
}

const statsColumns = [
  ['matches', 'J', 'Jogos'],
  ['goals', 'G', 'Gols'],
  ['assists', 'A', 'Assistências'],
  ['yellowCards', 'CA', 'Cartões amarelos'],
  ['redCards', 'CV', 'Cartões vermelhos'],
  ['cleanSheets', 'SG', 'Jogos sem sofrer gols'],
] as const;
type StatKey = (typeof statsColumns)[number][0];
type SortKey =
  | 'pos'
  | StatKey
  | 'name'
  | 'age'
  | 'pot'
  | 'cond'
  | 'rating'
  | 'ovr'
  | 'salary'
  | 'expires'
  | 'happiness'
  | 'interest'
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

function MiniRedCard() {
  return <View style={styles.miniRedCard} accessible accessibilityLabel="Suspenso" />;
}

function MiniYellowCard() {
  return <View style={styles.miniYellowCard} accessible accessibilityLabel="Pendurado" />;
}

function MiniMedicalCross() {
  return (
    <View style={styles.miniMedCross} accessible accessibilityLabel="Lesionado">
      <View style={styles.miniMedBarH} />
      <View style={styles.miniMedBarV} />
    </View>
  );
}

export function SquadView({
  wages,
  date,
  onRenew,
  team,
  roster,
  budget,
  playerStats,
  playerCondition,
  yellowCards,
  suspendedIds,
  injuries,
  transferListedIds = [],
  saleOffers,
  onSalePolicy,
  comparePool,
  adjustment = 0,
  loanListedIds = [],
  onListing,
  onRelease,
}: SquadViewProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompact = width < 720;
  const theme = useMemo(() => createClubTheme(team), [team]);

  const [contracts, setContracts] = useState(true);
  const tableWidth = contracts ? 604 : 538;
  const total = useMemo(() => payroll(roster) + adjustment, [roster, adjustment]);
  const limit = wages.limits[team.id];
  const percentUsed = Math.min(100, (100 * total) / Math.max(limit, 1));
  const seasonEndIso = `${date.slice(0, 4)}-12-31`;
  const expiring = useMemo(
    () =>
      new Set(
        roster
          .filter(
            (p) =>
              p.contract?.clubId === team.id &&
              p.contract.expires <= seasonEndIso
          )
          .map((p) => p.id)
      ),
    [roster, team.id, seasonEndIso]
  );

  const [sortKey, setSortKey] = useState<SortKey>('expires');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [negotiatingId, setNegotiatingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const horizontal = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const rows = React.useRef<FlatList<RosterPlayer>>(null);
  const viewport = React.useRef<React.ComponentRef<typeof View>>(null);
  const scrollY = React.useRef(0);
  const expandedRow = React.useRef<React.ComponentRef<typeof View>>(null);

  const revealMenu = React.useCallback(() => {
    const row = expandedRow.current;
    if (!row || !viewport.current) return;
    viewport.current.measureInWindow((_x, top, _w, visibleHeight) => {
      if (!visibleHeight || row !== expandedRow.current) return;
      row.measureInWindow((_left, y, _width, height) => {
        if (!height || row !== expandedRow.current) return;
        const start = y - top;
        const end = start + height - visibleHeight;
        if (start < 0 || end > 0) {
          const delta = start < 0 ? start : Math.min(start, end);
          rows.current?.scrollToOffset({
            offset: Math.max(0, scrollY.current + delta),
            animated: true,
          });
        }
      });
    });
  }, []);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedPlayer = roster.find((p) => p.id === selectedId);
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

  const openPlayer = React.useCallback(
    (id: string) => {
      if (contracts) setExpandedId((current) => (current === id ? null : id));
      else setSelectedId(id);
    },
    [contracts]
  );

  const handleSortPress = (key: SortKey) => {
    setExpandedId(null);
    rows.current?.scrollToOffset({ offset: 0, animated: false });
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(
        key === 'name' || key === 'pos' || key === 'expires' ? 'asc' : 'desc'
      );
    }
  };

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...roster].sort((a, b) => {
      switch (sortKey) {
        case 'expires':
          return (
            (a.contract?.expires ?? '').localeCompare(b.contract?.expires ?? '') *
              dir || b.ovr - a.ovr
          );
        case 'salary':
          return ((a.contract?.monthly ?? 0) - (b.contract?.monthly ?? 0)) * dir;
        case 'happiness':
        case 'interest':
          return ((a.contract?.[sortKey] ?? 0) - (b.contract?.[sortKey] ?? 0)) * dir;
        case 'pos':
          return (
            ((POS_ORDER[a.position] ?? 99) - (POS_ORDER[b.position] ?? 99)) *
              dir || b.ovr - a.ovr
          );
        case 'cleanSheets':
        case 'matches':
        case 'goals':
        case 'assists':
        case 'yellowCards':
        case 'redCards':
          if (sortKey === 'cleanSheets') {
            const keeperOrder =
              Number(b.position === 'GOL') - Number(a.position === 'GOL');
            if (keeperOrder) return keeperOrder;
          }
          return (
            ((playerStats[a.id]?.[sortKey] ?? 0) -
              (playerStats[b.id]?.[sortKey] ?? 0)) *
            dir
          );
        case 'name':
          return a.name.localeCompare(b.name) * dir;
        case 'age':
          return (a.age - b.age) * dir;
        case 'pot':
          return (
            ((a.potential ?? a.ovr) - (b.potential ?? b.ovr)) * dir ||
            (a.ovr - b.ovr) * dir
          );
        case 'cond':
          return (
            ((playerCondition[a.id] ?? 100) - (playerCondition[b.id] ?? 100)) *
            dir
          );
        case 'rating':
          return (
            (averageRating(playerStats[a.id]) -
              averageRating(playerStats[b.id])) *
            dir
          );
        case 'val':
          return (
            (computePlayerMarketValue(a) - computePlayerMarketValue(b)) * dir
          );
        case 'ovr':
        default:
          return (a.ovr - b.ovr) * dir;
      }
    });
  }, [roster, playerStats, sortKey, sortDir, playerCondition]);

  const localComparePool = useMemo<PlayerWithMeta[]>(() => {
    if (!selectedId) return [];
    if (comparePool && comparePool.length > 0) return comparePool;
    return roster.map((p) => ({
      player: p,
      clubName: team.name,
      condition: playerCondition[p.id] ?? 100,
      stats: playerStats[p.id],
    }));
  }, [selectedId, comparePool, roster, team.name, playerCondition, playerStats]);

  const renderSortLabel = (label: string, key: SortKey) => {
    if (sortKey !== key) return label;
    return `${label}${sortDir === 'desc' ? '▼' : '▲'}`;
  };

  if (selectedPlayer) {
    return (
      <PlayerDetailModal
        key={selectedPlayer.id}
        visible
        profile={{
          team,
          status: injuries[selectedPlayer.id]
            ? 'Lesionado'
            : suspendedSet.has(selectedPlayer.id)
            ? 'Suspenso'
            : 'Apto',
          date,
        }}
        target={{
          player: selectedPlayer,
          clubName: team.name,
          condition: playerCondition[selectedPlayer.id] ?? 100,
          stats: playerStats[selectedPlayer.id],
        }}
        comparePool={localComparePool}
        onClose={() => setSelectedId(null)}
      />
    );
  }

  const negotiating = roster.find((p) => p.id === negotiatingId);
  if (negotiating?.contract?.clubId === team.id) {
    return (
      <View
        style={[
          styles.renewalWrap,
          {
            backgroundColor: theme.bg,
            paddingTop: Math.max(insets.top, 10),
            paddingRight: Math.max(insets.right, 14),
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <RenewalView
          key={negotiating.id}
          player={negotiating}
          club={team.id}
          roster={roster}
          date={date}
          room={limit - total}
          onRenew={onRenew}
          onBack={() => setNegotiatingId(null)}
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Barra Superior (HUD) do Elenco */}
      <View
        style={[
          styles.topHudBar,
          {
            backgroundColor: theme.hdrBg,
            borderBottomColor: theme.accent,
            paddingTop: Math.max(insets.top, 8),
            paddingRight: Math.max(insets.right, isCompact ? 10 : 14),
          },
        ]}
      >
        <View style={styles.hudLeft}>
          <View style={[styles.hudAccentBar, { backgroundColor: theme.accent }]} />
          <View style={styles.identity}>
            <Text style={styles.title} numberOfLines={1}>
              ELENCO
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {roster.length} atletas · {injuredCount} DM · {suspendedIds.length} susp ·{' '}
              {penduradosCount} pend{expiring.size > 0 ? ` · ${expiring.size} venc.` : ''}
            </Text>
          </View>
        </View>

        <View style={styles.hudRight}>
          <View style={styles.payroll}>
            <View style={styles.between}>
              <Text style={styles.budgetLabel}>FOLHA MENSAL</Text>
              <Text style={styles.budgetVal}>{reais(total)}</Text>
            </View>
            <View style={styles.track}>
              <View
                style={[
                  styles.used,
                  {
                    width: `${percentUsed}%`,
                    backgroundColor: total >= limit ? '#F59E0B' : theme.accent,
                  },
                ]}
              />
            </View>
            <Text style={styles.freeText}>{reais(limit - total)} livres</Text>
          </View>

          <View style={styles.hudDivider} />

          <View style={styles.cash}>
            <Text style={styles.budgetLabel}>CAIXA</Text>
            <Text style={[styles.budgetVal, { color: theme.money }]}>
              {formatMoneyBRL(budget)}
            </Text>
          </View>
        </View>
      </View>

      {/* Corpo do Elenco */}
      <View
        style={[
          styles.body,
          isCompact && styles.bodyCompact,
          {
            paddingRight: Math.max(insets.right, isCompact ? 10 : 14),
            paddingBottom: Math.max(insets.bottom, 8),
          },
        ]}
      >
        {/* Abas: Contratos | Desempenho (sem filtro por posição) */}
        <View style={styles.filterRow}>
          <View style={styles.tabGroup}>
            {[true, false].map((showContracts) => {
              const active = contracts === showContracts;
              return (
                <Pressable
                  key={String(showContracts)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    if (showContracts === contracts) return;
                    setExpandedId(null);
                    horizontal.current?.scrollTo({ x: 0, animated: false });
                    rows.current?.scrollToOffset({ offset: 0, animated: false });
                    setContracts(showContracts);
                    setSortKey(showContracts ? 'expires' : 'matches');
                    setSortDir(showContracts ? 'asc' : 'desc');
                  }}
                  style={[
                    styles.tab,
                    active && { backgroundColor: theme.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      active && { color: theme.accentInk, fontFamily: 'Outfit_800ExtraBold' },
                    ]}
                  >
                    {showContracts ? 'CONTRATOS' : 'DESEMPENHO'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {!contracts && (
            <Text style={styles.legend}>SG · Jogos sem sofrer gols</Text>
          )}
        </View>

        {/* Tabela Retrô-Moderna */}
        <View
          style={[
            styles.tablePanel,
            { backgroundColor: theme.panelBg, borderColor: theme.panelBorder },
          ]}
        >
          <ScrollView
            horizontal
            ref={horizontal}
            style={styles.list}
            contentContainerStyle={styles.tableScroll}
            showsHorizontalScrollIndicator={false}
          >
            <View style={[styles.table, { minWidth: tableWidth }]}>
              <View style={[styles.tableHead, { backgroundColor: theme.cardHdrBg }]}>
                {contracts && <View style={styles.colAct} />}
                <Pressable onPress={() => handleSortPress('pos')} style={styles.colPos}>
                  <Text style={[styles.th, sortKey === 'pos' && { color: theme.accent }]}>
                    {renderSortLabel('POS', 'pos')}
                  </Text>
                </Pressable>
                <Pressable onPress={() => handleSortPress('name')} style={styles.colName}>
                  <Text
                    style={[
                      styles.th,
                      { textAlign: 'left' },
                      sortKey === 'name' && { color: theme.accent },
                    ]}
                  >
                    {renderSortLabel('ATLETA', 'name')}
                  </Text>
                </Pressable>
                {contracts ? (
                  <>
                    <Pressable style={styles.colCond} onPress={() => handleSortPress('age')}>
                      <Text style={[styles.th, sortKey === 'age' && { color: theme.accent }]}>
                        {renderSortLabel('ID', 'age')}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.colCond} onPress={() => handleSortPress('ovr')}>
                      <Text style={[styles.th, sortKey === 'ovr' && { color: theme.accent }]}>
                        {renderSortLabel('OVR', 'ovr')}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.potential} onPress={() => handleSortPress('pot')}>
                      <Text style={[styles.th, sortKey === 'pot' && { color: theme.accent }]}>
                        {renderSortLabel('POT', 'pot')}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.colVal} onPress={() => handleSortPress('val')}>
                      <Text style={[styles.th, sortKey === 'val' && { color: theme.accent }]}>
                        {renderSortLabel('VALOR', 'val')}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.salary} onPress={() => handleSortPress('salary')}>
                      <Text style={[styles.th, sortKey === 'salary' && { color: theme.accent }]}>
                        {renderSortLabel('SALÁRIO', 'salary')}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.expiry} onPress={() => handleSortPress('expires')}>
                      <Text style={[styles.th, sortKey === 'expires' && { color: theme.accent }]}>
                        {renderSortLabel('VENCE', 'expires')}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.mood}
                      accessibilityLabel="Satisfação"
                      onPress={() => handleSortPress('happiness')}
                    >
                      <Text style={[styles.th, sortKey === 'happiness' && { color: theme.accent }]}>
                        {renderSortLabel('SAT.', 'happiness')}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={styles.mood}
                      accessibilityLabel="Interesse em ficar"
                      onPress={() => handleSortPress('interest')}
                    >
                      <Text style={[styles.th, sortKey === 'interest' && { color: theme.accent }]}>
                        {renderSortLabel('INT.', 'interest')}
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    {statsColumns.map(([key, label, description]) => (
                      <Pressable
                        key={key}
                        onPress={() => handleSortPress(key)}
                        style={styles.stat}
                        accessibilityLabel={description}
                      >
                        <Text style={[styles.th, sortKey === key && { color: theme.accent }]}>
                          {renderSortLabel(label, key)}
                        </Text>
                      </Pressable>
                    ))}
                    <Pressable
                      style={styles.stat}
                      onPress={() => handleSortPress('rating')}
                      accessibilityLabel="Nota média"
                    >
                      <Text style={[styles.th, sortKey === 'rating' && { color: theme.accent }]}>
                        {renderSortLabel('MÉD', 'rating')}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.stat} onPress={() => handleSortPress('cond')}>
                      <Text style={[styles.th, sortKey === 'cond' && { color: theme.accent }]}>
                        {renderSortLabel('FÍS', 'cond')}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.colOvr} onPress={() => handleSortPress('ovr')}>
                      <Text style={[styles.th, sortKey === 'ovr' && { color: theme.accent }]}>
                        {renderSortLabel('OVR', 'ovr')}
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>

              <View style={styles.list} ref={viewport} collapsable={false}>
                <FlatList
                  ref={rows}
                  data={sorted}
                  keyExtractor={playerKey}
                  initialNumToRender={8}
                  maxToRenderPerBatch={6}
                  updateCellsBatchingPeriod={24}
                  windowSize={5}
                  onScroll={(event) => {
                    scrollY.current = event.nativeEvent.contentOffset.y;
                  }}
                  scrollEventThrottle={32}
                  style={styles.list}
                  contentContainerStyle={styles.listContent}
                  showsVerticalScrollIndicator={false}
                  ListEmptyComponent={<Text style={styles.emptyTxt}>Elenco vazio.</Text>}
                  renderItem={({ item: p }) => {
                    const c = p.contract;
                    const isLoan = c && c.clubId !== team.id;
                    const expanded = contracts && expandedId === p.id;
                    const sale = listedSet.has(p.id);
                    const loan = loanListedIds.includes(p.id);
                    const pending = saleOffers.some(
                      (o) => o.playerId === p.id && !o.isLoan && o.decisionOn
                    );
                    const negotiatingNow = saleOffers.some(
                      (o) => o.playerId === p.id && !o.isLoan
                    );
                    return (
                      <View
                        ref={expanded ? expandedRow : undefined}
                        style={expanded && styles.expanded}
                        onLayout={expanded ? revealMenu : undefined}
                      >
                        <PlayerRow
                          p={p}
                          contracts={contracts}
                          expanded={expanded}
                          accentColor={theme.accent}
                          isLoan={!!isLoan}
                          negotiating={negotiatingNow}
                          sale={sale}
                          loan={loan}
                          isSusp={suspendedSet.has(p.id)}
                          injury={injuries[p.id]}
                          yellows={yellowCards[p.id] ?? 0}
                          expiring={expiring.has(p.id)}
                          stats={playerStats[p.id]}
                          cond={playerCondition[p.id] ?? 100}
                          onOpen={openPlayer}
                        />
                        {expanded && (
                          <View style={styles.expandedMenuWrap}>
                            {pending ? (
                              <Text style={styles.sub}>
                                Aguardando acordo contratual. Acompanhe em Mercado › Negociações.
                              </Text>
                            ) : isLoan || !c ? (
                              <Text style={styles.sub}>
                                Empréstimo em vigor. Acompanhe em Mercado › Empréstimos.
                              </Text>
                            ) : (
                              <ContractMenu
                                onSalePolicy={onSalePolicy}
                                player={p}
                                date={date}
                                budget={budget}
                                sale={sale}
                                loan={loan}
                                accentColor={theme.accent}
                                accentInk={theme.accentInk}
                                onRenew={() => setNegotiatingId(p.id)}
                                onListing={onListing}
                                onRelease={onRelease}
                              />
                            )}
                          </View>
                        )}
                      </View>
                    );
                  }}
                />
              </View>
            </View>
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

const playerKey = (player: RosterPlayer) => player.id;

function averageRating(stats?: PlayerSeasonStat) {
  return stats?.ratingCount ? (stats.ratingSum ?? 0) / stats.ratingCount : 0;
}

const PlayerRow = React.memo(function PlayerRow({
  p,
  contracts,
  expanded,
  accentColor,
  isLoan,
  negotiating,
  sale,
  loan,
  isSusp,
  injury,
  yellows,
  expiring,
  stats,
  cond,
  onOpen,
}: {
  p: RosterPlayer;
  contracts: boolean;
  expanded: boolean;
  accentColor: string;
  isLoan: boolean;
  negotiating: boolean;
  sale: boolean;
  loan: boolean;
  isSusp: boolean;
  injury?: PlayerInjuryInfo;
  yellows: number;
  expiring: boolean;
  stats?: PlayerSeasonStat;
  cond: number;
  onOpen: (id: string) => void;
}) {
  const c = p.contract;
  const pot = contracts ? getPotentialRange(p) : null;
  const potential = !pot
    ? null
    : pot.min === pot.max
    ? String(pot.max)
    : `${pot.min}–${pot.max}`;
  const delta = p.ovrDelta ?? 0;
  const avgR = averageRating(stats);

  return (
    <Pressable
      onPress={() => onOpen(p.id)}
      accessibilityRole="button"
      accessibilityState={contracts ? { expanded } : undefined}
      accessibilityLabel={
        p.name + (contracts ? ', opções de contrato' : ', ver ficha')
      }
      style={({ pressed }) => [
        styles.row,
        isSusp && styles.rowSuspended,
        !isSusp && injury && styles.rowInjured,
        expanded && {
          backgroundColor: '#171A24',
          borderLeftColor: accentColor,
          borderLeftWidth: 3,
          paddingLeft: 6,
        },
        pressed && styles.rowPressed,
      ]}
    >
      {contracts && (
        <View style={styles.colAct}>
          <View
            style={[
              styles.chevron,
              expanded && [styles.chevronOpen, { borderColor: accentColor }],
            ]}
          />
        </View>
      )}

      <View style={styles.colPos}>
        <Text
          style={[
            styles.posTxt,
            p.position === 'GOL' && styles.posGk,
          ]}
        >
          {p.position}
        </Text>
      </View>

      <View style={[styles.colName, styles.nameCol]}>
        <View style={styles.playerInfo}>
          <Text style={styles.nameTxt} numberOfLines={1}>
            {!contracts && p.number != null ? `#${p.number}  ` : ''}
            {p.name}
          </Text>
          {contracts && c && (
            <Text style={styles.role} numberOfLines={1}>
              {isLoan
                ? 'Emprestado'
                : negotiating
                ? 'Em negociação'
                : c.requestedMove
                ? 'Pediu para sair'
                : c.blocked
                ? 'Indisponível'
                : sale
                ? 'À venda'
                : loan
                ? 'Para empréstimo'
                : c.role}
            </Text>
          )}
        </View>
        {isSusp && <MiniRedCard />}
        {injury && <MiniMedicalCross />}
        {!isSusp && yellows === 2 && <MiniYellowCard />}
      </View>

      {contracts ? (
        <>
          <Text style={[styles.amountMuted, styles.colCond]}>{p.age}</Text>
          <Text style={[styles.ovrTxt, styles.colCond]}>{p.ovr}</Text>
          <Text style={[styles.amountMuted, styles.potential]} numberOfLines={1}>
            {potential}
          </Text>
          <Text
            style={[styles.amount, styles.colVal]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatMoneyBRL(computePlayerMarketValue(p))}
          </Text>
          <Text
            style={[styles.salaryTxt, styles.salary]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {c ? reais(c.monthly) : '—'}
          </Text>
          <View style={[styles.expiry, expiring && styles.expiryBadge]}>
            <Text
              style={[styles.amountMuted, expiring && styles.soon]}
              numberOfLines={1}
            >
              {c ? contractDate(c.expires) : '—'}
            </Text>
          </View>
          <View style={styles.mood}>
            {c && <ContractSignal kind="happiness" value={c.happiness} />}
          </View>
          <View style={styles.mood}>
            {c && <ContractSignal kind="interest" value={c.interest} />}
          </View>
        </>
      ) : (
        <>
          {statsColumns.map(([key]) => (
            <Text
              key={key}
              style={[
                styles.statTxt,
                styles.stat,
                key === 'goals' && (stats?.goals ?? 0) > 0 && styles.statStrong,
              ]}
            >
              {key === 'cleanSheets' && p.position !== 'GOL'
                ? '—'
                : stats?.[key] ?? 0}
            </Text>
          ))}
          <Text
            style={[
              styles.statTxt,
              styles.stat,
              avgR >= 7.2 && styles.statStrong,
            ]}
          >
            {avgR > 0 ? avgR.toFixed(1) : '—'}
          </Text>
          <Text
            style={[
              styles.statTxt,
              styles.stat,
              cond < 65 && styles.condLow,
            ]}
          >
            {Math.round(cond)}%
          </Text>
          <View style={[styles.colOvr, styles.ovrWrap]}>
            <Text style={styles.ovrTxt}>{p.ovr}</Text>
            {delta > 0 && <Text style={styles.deltaUp}>↑{delta}</Text>}
            {delta < 0 && <Text style={styles.deltaDown}>↓{Math.abs(delta)}</Text>}
          </View>
        </>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
  },
  renewalWrap: {
    flex: 1,
    paddingLeft: 14,
  },
  topHudBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 14,
    paddingBottom: 8,
    borderBottomWidth: 2,
    gap: 10,
  },
  hudLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  hudAccentBar: {
    width: 4,
    height: 22,
    borderRadius: 1,
  },
  identity: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
    letterSpacing: 0.8,
  },
  sub: {
    color: '#9CA3AF',
    fontFamily: 'Outfit_500Medium',
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  hudRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  payroll: {
    width: 170,
    gap: 2,
  },
  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  budgetLabel: {
    color: '#9CA3AF',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 0.9,
  },
  budgetVal: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 4,
    borderRadius: 1,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  used: {
    height: 4,
  },
  freeText: {
    color: '#6B7280',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9,
    fontVariant: ['tabular-nums'],
  },
  hudDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  cash: {
    alignItems: 'flex-end',
    gap: 1,
  },
  body: {
    flex: 1,
    paddingLeft: 12,
    paddingTop: 8,
    gap: 6,
    minHeight: 0,
  },
  bodyCompact: {
    paddingLeft: 8,
    paddingTop: 6,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  tabGroup: {
    flexDirection: 'row',
    backgroundColor: '#11141C',
    borderWidth: 1,
    borderColor: '#2B3142',
    borderRadius: 3,
    padding: 2,
    gap: 2,
  },
  tab: {
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 2,
  },
  tabText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
    letterSpacing: 0.7,
    color: '#9CA3AF',
  },
  legend: {
    color: '#6B7280',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
  },
  tablePanel: {
    flex: 1,
    borderRadius: 4,
    borderWidth: 1,
    overflow: 'hidden',
    minHeight: 0,
  },
  tableScroll: {
    flexGrow: 1,
  },
  table: {
    flexGrow: 1,
    flexBasis: 0,
  },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  th: {
    color: '#9CA3AF',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 10,
  },
  emptyTxt: {
    color: '#6B7280',
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    padding: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    minHeight: 40,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  rowPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  rowSuspended: {
    backgroundColor: 'rgba(230, 57, 70, 0.08)',
  },
  rowInjured: {
    backgroundColor: 'rgba(245, 158, 11, 0.07)',
  },
  expanded: {
    backgroundColor: '#171A24',
  },
  expandedMenuWrap: {
    paddingHorizontal: 10,
    paddingBottom: 8,
    backgroundColor: '#11141C',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  colAct: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevron: {
    width: 7,
    height: 7,
    borderRightWidth: 1.8,
    borderBottomWidth: 1.8,
    borderColor: '#6B7280',
    transform: [{ rotate: '-45deg' }],
  },
  chevronOpen: {
    transform: [{ translateY: -2 }, { rotate: '45deg' }],
  },
  colPos: {
    width: 32,
    alignItems: 'center',
  },
  posTxt: {
    color: '#9CA3AF',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  posGk: {
    color: '#FACC15',
  },
  colName: {
    flex: 1,
    minWidth: 0,
    paddingRight: 6,
  },
  nameCol: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  playerInfo: {
    flexShrink: 1,
  },
  nameTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
    flexShrink: 1,
  },
  role: {
    color: '#9CA3AF',
    fontSize: 9.5,
    fontFamily: 'Outfit_600SemiBold',
  },
  colCond: {
    width: 36,
    textAlign: 'center',
  },
  potential: {
    width: 44,
    textAlign: 'center',
  },
  colVal: {
    width: 66,
    textAlign: 'center',
  },
  salary: {
    width: 78,
    textAlign: 'center',
  },
  expiry: {
    width: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expiryBadge: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    borderRadius: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  mood: {
    width: 40,
    alignItems: 'center',
  },
  stat: {
    width: 40,
    textAlign: 'center',
  },
  colOvr: {
    width: 44,
    alignItems: 'center',
  },
  amount: {
    color: '#CBD5E1',
    fontSize: 11,
    fontFamily: 'Outfit_600SemiBold',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  amountMuted: {
    color: '#9CA3AF',
    fontSize: 11,
    fontFamily: 'Outfit_600SemiBold',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  salaryTxt: {
    color: '#F8FAFC',
    fontSize: 11.5,
    fontFamily: 'Outfit_800ExtraBold',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  soon: {
    color: '#F59E0B',
    fontFamily: 'Outfit_800ExtraBold',
  },
  statTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  statStrong: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
  },
  condLow: {
    color: '#F87171',
    fontFamily: 'Outfit_700Bold',
  },
  ovrWrap: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  ovrTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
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
  miniRedCard: {
    width: 7,
    height: 10,
    borderRadius: 1,
    backgroundColor: '#E63946',
    borderWidth: 0.8,
    borderColor: '#FFFFFF',
  },
  miniYellowCard: {
    width: 7,
    height: 10,
    borderRadius: 1,
    backgroundColor: '#FACC15',
    borderWidth: 0.8,
    borderColor: '#0E1017',
  },
  miniMedCross: {
    width: 10,
    height: 10,
    borderRadius: 1.5,
    backgroundColor: '#F59E0B',
    borderWidth: 0.8,
    borderColor: '#0E1017',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMedBarH: {
    position: 'absolute',
    width: 6,
    height: 1.8,
    backgroundColor: '#0E1017',
  },
  miniMedBarV: {
    position: 'absolute',
    width: 1.8,
    height: 6,
    backgroundColor: '#0E1017',
  },
});
