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
  View,
} from 'react-native';
import {
  computePlayerMarketValue,
  formatMoneyBRL,
  getPotentialRange,
  RosterPlayer,
} from '../engine/marketEngine';
import { PlayerInjuryInfo, PlayerSeasonStat } from '../engine/seasonEngine';
import { Team } from '../types/game';
import { CardIcon, MedicalIcon, SuspensionIcon } from './Icons';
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
  onSalePolicy:(id:string,mode:'list'|'block'|'normal',price?:number)=>void;
  comparePool?: PlayerWithMeta[];
  adjustment?:number;
  loanListedIds?: string[];
  onListing: (id:string,loan:boolean)=>void;
  onRelease: (id:string,share:SettlementShare)=>void;
}

const statsColumns = [
  ['matches', 'Jogos', 'Jogos'],
  ['goals', 'Gols', 'Gols'],
  ['assists', 'Assist.', 'Assistências'],
  ['yellowCards', 'CA', 'Cartões amarelos'],
  ['redCards', 'CV', 'Cartões vermelhos'],
  ['cleanSheets', 'SG', 'Jogos sem sofrer gols'],
] as const;
type StatKey = typeof statsColumns[number][0];
type SortKey =
  | 'pos'
  | StatKey
  | 'name'
  | 'age'
  | 'pot'
  | 'cond'
  | 'rating'
  | 'ovr'
  | 'salary' | 'expires' | 'happiness' | 'interest'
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

export function SquadView({
  wages,date,onRenew,
  team,
  roster,
  budget,
  playerStats,
  playerCondition,
  yellowCards,
  suspendedIds,
  injuries,
  transferListedIds = [],saleOffers,onSalePolicy,
  comparePool,
  adjustment=0,loanListedIds = [],
  onListing,
  onRelease,
}: SquadViewProps) {
  const [contracts, setContracts] = useState(true);
  const tableWidth = contracts ? 598 : 538;
  const total = useMemo(() => payroll(roster)+adjustment, [roster,adjustment]);
  const limit = wages.limits[team.id];
  const percentUsed = Math.min(100, 100*total/Math.max(limit,1));
  const deadline = Date.parse(date) + 60 * 86400000;
  const expiring = useMemo(() => new Set(roster.filter(p =>
    p.contract?.clubId === team.id && Date.parse(p.contract.expires) <= deadline
  ).map(p => p.id)), [roster, team.id, deadline]);
  const [sortKey, setSortKey] = useState<SortKey>('expires');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [negotiatingId,setNegotiatingId] = useState<string | null>(null);
  const [expandedId,setExpandedId] = useState<string|null>(null);
  const horizontal = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const rows = React.useRef<FlatList<RosterPlayer>>(null);
  const viewport = React.useRef<React.ComponentRef<typeof View>>(null);
  const scrollY = React.useRef(0);
  const expandedRow = React.useRef<React.ComponentRef<typeof View>>(null);

  const revealMenu = React.useCallback(() => {
    const row = expandedRow.current;
    if (!row || !viewport.current) return;
    viewport.current.measureInWindow((_x,top,_w,visibleHeight)=>{
      if (!visibleHeight || row!==expandedRow.current) return;
      row.measureInWindow((_left,y,_width,height)=>{
        if (!height || row!==expandedRow.current) return;
        const start = y-top;
        const end = start+height-visibleHeight;
        if (start<0 || end>0) {
          const delta = start<0 ? start : Math.min(start,end);
          rows.current?.scrollToOffset({offset:Math.max(0,scrollY.current+delta),animated:true});
        }
      });
    });
  }, []);
  const [selectedId,setSelectedId] = useState<string | null>(null);
  const selectedPlayer = roster.find(p=>p.id===selectedId);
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

  const openPlayer = React.useCallback((id:string) => {
    if (contracts) setExpandedId(current=>current===id ? null : id);
    else setSelectedId(id);
  }, [contracts]);

  const handleSortPress = (key: SortKey) => {
    setExpandedId(null);
    rows.current?.scrollToOffset({offset:0,animated:false});
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'pos' || key === 'expires' ? 'asc' : 'desc');
    }
  };

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...roster].sort((a, b) => {
      switch (sortKey) {
        case 'expires':
          return (a.contract?.expires ?? '').localeCompare(b.contract?.expires ?? '') * dir || b.ovr - a.ovr;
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
            const keeperOrder = Number(b.position === 'GOL') - Number(a.position === 'GOL');
            if (keeperOrder) return keeperOrder;
          }
          return ((playerStats[a.id]?.[sortKey] ?? 0) - (playerStats[b.id]?.[sortKey] ?? 0)) * dir;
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
          return (averageRating(playerStats[a.id]) - averageRating(playerStats[b.id])) * dir;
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

  if (selectedPlayer) return (
    <PlayerDetailModal key={selectedPlayer.id} visible
      profile={{team, status:injuries[selectedPlayer.id] ? 'Lesionado' : suspendedSet.has(selectedPlayer.id) ? 'Suspenso' : 'Apto',date}}
      target={{player:selectedPlayer,clubName:team.name,condition:playerCondition[selectedPlayer.id] ?? 100,
        stats:playerStats[selectedPlayer.id]}}
      comparePool={localComparePool} onClose={()=>setSelectedId(null)}/>
  );

  const negotiating=roster.find(p=>p.id===negotiatingId);
  if (negotiating?.contract?.clubId===team.id) {
    return <RenewalView key={negotiating.id} player={negotiating} club={team.id}
      roster={roster} date={date} room={limit-total} onRenew={onRenew}
      onBack={()=>setNegotiatingId(null)}/>;
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.identity}>
          <Text style={styles.title} numberOfLines={1}>Elenco · {team.name}</Text>
          <Text style={styles.sub} numberOfLines={1}>{roster.length} atletas · {injuredCount} DM · {suspendedIds.length} susp. · {penduradosCount} pend.</Text>
        </View>
        <View style={styles.payroll}>
          <View style={styles.between}>
            <Text style={styles.budgetLabel}>Folha mensal</Text>
            <Text style={styles.budgetVal}>{reais(total)}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.used, {width: `${percentUsed}%`},
              total >= limit && styles.full]} />
          </View>
          <Text style={styles.sub}>{reais(limit-total)} livres</Text>
        </View>
        <View style={styles.cash}>
          <Text style={styles.budgetLabel}>Caixa</Text>
          <Text style={styles.budgetVal}>{formatMoneyBRL(budget)}</Text>
        </View>
      </View>

      <View style={styles.filterRow}>
        {[true,false].map(showContracts => (
          <Pressable key={String(showContracts)} accessibilityRole="tab"
            accessibilityState={{selected:contracts===showContracts}}
            onPress={() => {
              if (showContracts===contracts) return;
              setExpandedId(null);
              horizontal.current?.scrollTo({x:0,animated:false});
              rows.current?.scrollToOffset({offset:0,animated:false});
              setContracts(showContracts);
              setSortKey(showContracts?'expires':'matches');
              setSortDir(showContracts?'asc':'desc');
            }} style={[styles.tab,contracts===showContracts && styles.tabActive]}>
            <Text style={[styles.tabText,contracts===showContracts && styles.filterTxtActive]}>
              {showContracts?'Contratos':'Desempenho'}
            </Text>
          </Pressable>
        ))}
        {!contracts && <Text style={styles.legend}>SG · Jogos sem sofrer gols</Text>}
      </View>

      <ScrollView horizontal ref={horizontal} style={styles.list} contentContainerStyle={styles.tableScroll}>
        <View style={[styles.table,{minWidth:tableWidth}]}>
          <View style={styles.tableHead}>
            {contracts && <View style={styles.colAct}/>}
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
            {contracts ? <>
              <Pressable style={styles.colCond} onPress={()=>handleSortPress('age')}>
                <Text style={[styles.th,sortKey==='age' && styles.thActive]}>{renderSortLabel('Idade','age')}</Text>
              </Pressable>
              <Pressable style={styles.colCond} onPress={()=>handleSortPress('ovr')}>
                <Text style={[styles.th,sortKey==='ovr' && styles.thActive]}>{renderSortLabel('OVR','ovr')}</Text>
              </Pressable>
              <Pressable style={styles.potential} onPress={()=>handleSortPress('pot')}>
                <Text style={[styles.th,sortKey==='pot' && styles.thActive]}>{renderSortLabel('POT','pot')}</Text>
              </Pressable>
              <Pressable style={styles.colVal} onPress={()=>handleSortPress('val')}>
                <Text style={[styles.th,sortKey==='val' && styles.thActive]}>{renderSortLabel('Valor','val')}</Text>
              </Pressable>
              <Pressable style={styles.salary} onPress={()=>handleSortPress('salary')}>
                <Text style={[styles.th,sortKey==='salary' && styles.thActive]}>{renderSortLabel('Salário','salary')}</Text>
              </Pressable>
              <Pressable style={styles.expiry} onPress={()=>handleSortPress('expires')}>
                <Text style={[styles.th,sortKey==='expires' && styles.thActive]}>{renderSortLabel('Vence','expires')}</Text>
              </Pressable>
              <Pressable style={styles.mood} accessibilityLabel="Satisfação" onPress={()=>handleSortPress('happiness')}>
                <Text style={[styles.th,sortKey==='happiness' && styles.thActive]}>{renderSortLabel('Satisf.','happiness')}</Text>
              </Pressable>
              <Pressable style={styles.mood} accessibilityLabel="Interesse em ficar" onPress={()=>handleSortPress('interest')}>
                <Text style={[styles.th,sortKey==='interest' && styles.thActive]}>{renderSortLabel('Int.','interest')}</Text>
              </Pressable>
            </> : <>
              {statsColumns.map(([key,label,description])=>(
                <Pressable key={key} onPress={()=>handleSortPress(key)} style={styles.stat}
                  accessibilityLabel={description}>
                  <Text style={[styles.th,sortKey===key && styles.thActive]}>{renderSortLabel(label,key)}</Text>
                </Pressable>
              ))}
              <Pressable style={styles.stat} onPress={()=>handleSortPress('rating')} accessibilityLabel="Nota média">
                <Text style={[styles.th,sortKey==='rating' && styles.thActive]}>{renderSortLabel('Média','rating')}</Text>
              </Pressable>
              <Pressable style={styles.stat} onPress={()=>handleSortPress('cond')}>
                <Text style={[styles.th,sortKey==='cond' && styles.thActive]}>{renderSortLabel('Cond.','cond')}</Text>
              </Pressable>
              <Pressable style={styles.colOvr} onPress={()=>handleSortPress('ovr')}>
                <Text style={[styles.th,sortKey==='ovr' && styles.thActive]}>{renderSortLabel('OVR','ovr')}</Text>
              </Pressable>
            </>}
          </View>

          <View style={styles.list} ref={viewport} collapsable={false}>
            <FlatList
              ref={rows}
              data={sorted}
              keyExtractor={playerKey}
              initialNumToRender={6}
              maxToRenderPerBatch={4}
              updateCellsBatchingPeriod={24}
              windowSize={3}
              onScroll={event=>{scrollY.current=event.nativeEvent.contentOffset.y;}}
              scrollEventThrottle={32}
              style={styles.list}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={<Text style={styles.sub}>Elenco vazio.</Text>}
              renderItem={({item:p}) => {
                const c = p.contract;
                const isLoan = c && c.clubId !== team.id;
                const expanded = contracts && expandedId===p.id;
                const sale = listedSet.has(p.id);
                const loan = loanListedIds.includes(p.id);
                const pending=saleOffers.some(o=>o.playerId===p.id&&!o.isLoan&&o.decisionOn);
                const negotiating=saleOffers.some(o=>o.playerId===p.id&&!o.isLoan);
                return (
                  <View ref={expanded ? expandedRow : undefined} style={expanded && styles.expanded}
                    onLayout={expanded ? revealMenu : undefined}>
                    <PlayerRow p={p} contracts={contracts} expanded={expanded}
                      isLoan={!!isLoan} negotiating={negotiating} sale={sale} loan={loan} isSusp={suspendedSet.has(p.id)}
                      injury={injuries[p.id]} yellows={yellowCards[p.id] ?? 0}
                      expiring={expiring.has(p.id)} stats={playerStats[p.id]}
                      cond={playerCondition[p.id] ?? 100} onOpen={openPlayer}/>
                    {expanded && (
                      <View>
                        {pending?<Text style={styles.sub}>Aguardando acordo contratual. Acompanhe em Mercado › Negociações.</Text>:isLoan || !c ? <Text style={styles.sub}>Empréstimo em vigor. Acompanhe em Mercado › Empréstimos.</Text> :
                          <ContractMenu onSalePolicy={onSalePolicy} player={p} date={date} budget={budget} sale={sale} loan={loan}
                            onRenew={()=>setNegotiatingId(p.id)} onListing={onListing} onRelease={onRelease}/>}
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
  );
}

const playerKey = (player:RosterPlayer) => player.id;

function averageRating(stats?:PlayerSeasonStat) {
  return stats?.ratingCount ? (stats.ratingSum ?? 0) / stats.ratingCount : 0;
}

// Ao alternar o menu, somente as linhas que mudaram precisam redesenhar os indicadores.
const PlayerRow = React.memo(function PlayerRow({
  p,contracts,expanded,isLoan,negotiating,sale,loan,isSusp,injury,yellows,expiring,stats,cond,onOpen,
}: {
  p:RosterPlayer;
  contracts:boolean;
  expanded:boolean;
  isLoan:boolean; negotiating:boolean;
  sale:boolean;
  loan:boolean;
  isSusp:boolean;
  injury?:PlayerInjuryInfo;
  yellows:number;
  expiring:boolean;
  stats?:PlayerSeasonStat;
  cond:number;
  onOpen:(id:string)=>void;
}) {
  const c=p.contract;
  const pot=contracts ? getPotentialRange(p) : null;
  const potential=!pot ? null : pot.min===pot.max ? String(pot.max) : pot.min+'–'+pot.max;
  const delta=p.ovrDelta ?? 0;
  return (
    <Pressable onPress={()=>onOpen(p.id)} accessibilityRole="button"
      accessibilityState={contracts ? {expanded} : undefined}
      accessibilityLabel={p.name+(contracts ? ', opções de contrato' : ', ver ficha')}
      style={[
        styles.row,
        isSusp && styles.rowSuspended,
        !isSusp && injury && styles.rowInjured,
        expanded && styles.highlight,
      ]}
    >
      {contracts && (
        <View style={styles.colAct}>
          <View style={[styles.chevron,expanded && styles.chevronOpen]} />
        </View>
      )}
      <View style={styles.colPos}>
        <View style={styles.posBadge}>
          <Text style={styles.posTxt}>{p.position}</Text>
        </View>
      </View>

      <View style={[styles.colName, styles.nameCol]}>
        <View style={styles.playerInfo}>
          <Text style={styles.nameTxt} numberOfLines={1}>{!contracts && p.number != null ? '#'+p.number+'  ' : ''}{p.name}</Text>
          {contracts && c && <Text style={styles.role} numberOfLines={1}>
            {isLoan ? 'Emprestado' : negotiating?'Em negociação':c.requestedMove?'Pediu para sair':c.blocked?'Indisponível':sale ? 'À venda' : loan ? 'Para empréstimo' : c.role}
          </Text>}
        </View>
        {injury && (
          <View style={styles.dmInline}>
            <MedicalIcon size={11} color="#FB923C" />
            <Text style={styles.dmTag}>DM {injury.roundsLeft}r</Text>
          </View>
        )}
        {isSusp && <SuspensionIcon />}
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
      </View>

      {contracts ? <>
        <Text style={[styles.amount,styles.colCond]}>{p.age}</Text>
        <Text style={[styles.ovrTxt,styles.colCond]}>{p.ovr}</Text>
        <Text style={[styles.amount,styles.potential,styles.soon]} numberOfLines={1}>{potential}</Text>
        <Text style={[styles.amount,styles.colVal]} numberOfLines={1} adjustsFontSizeToFit>
          {formatMoneyBRL(computePlayerMarketValue(p))}
        </Text>
        <Text style={[styles.amount,styles.salary]} numberOfLines={1} adjustsFontSizeToFit>{c ? reais(c.monthly) : '—'}</Text>
        <Text style={[styles.amount,styles.expiry,expiring && styles.soon]}>
          {c ? contractDate(c.expires) : '—'}
        </Text>
        <View style={styles.mood}>{c && <ContractSignal kind="happiness" value={c.happiness}/>}</View>
        <View style={styles.mood}>{c && <ContractSignal kind="interest" value={c.interest}/>}</View>
      </> : <>
        {statsColumns.map(([key])=>(
          <Text key={key} style={[styles.amount,styles.stat,
            key==='yellowCards' && styles.soon, key==='redCards' && styles.red]}>
            {key==='cleanSheets' && p.position!=='GOL' ? '—' : stats?.[key] ?? 0}
          </Text>
        ))}
        {(() => {
          const avgR = averageRating(stats);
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
              style={[styles.tdAttr, styles.stat, { color: rColor }]}
            >
              {avgR > 0 ? avgR.toFixed(1) : '—'}
            </Text>
          );
        })()}

        {(() => {
          const condColor =
            cond >= 82 ? '#5CE1B8' : cond >= 65 ? '#FACC15' : '#F87171';
          return (
            <Text
              style={[
                styles.tdAttr,
                styles.stat,
                { color: condColor },
              ]}
            >
              {cond}%
            </Text>
          );
        })()}
        <View style={[styles.colOvr, styles.ovrWrap]}>
          <Text style={styles.ovrTxt}>{p.ovr}</Text>
          {delta > 0 && <Text style={styles.deltaUp}>↑{delta}</Text>}
          {delta < 0 && <Text style={styles.deltaDown}>↓{Math.abs(delta)}</Text>}
        </View>

      </>}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 4,
    minHeight: 0,
  },
  identity: {flex:1, minWidth:0},
  header: {
    gap:12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 17,
  },
  sub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  payroll: {width:'38%', maxWidth:260, gap:3, paddingVertical:2},
  track: {height:4, borderRadius:2, overflow:'hidden', backgroundColor:'#2B405A'},
  used: {height:4, backgroundColor:'#5CE1B8'},
  full: {backgroundColor:'#FACC15'},
  cash: {alignItems:'flex-end', gap:2},
  budgetLabel: {color:'#BDD0E5',fontFamily:'Outfit_600SemiBold',fontSize:10},
  budgetVal: {color:'#F8FAFC',fontFamily:'Outfit_800ExtraBold',fontSize:12},
  between: {flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  filterRow: {flexDirection:'row',gap:4,alignItems:'center',flexWrap:'wrap'},
  legend: {marginLeft:'auto',color:'#94A3B8',fontSize:10},
  stat: {width:42,textAlign:'center'},
  red: {color:'#F87171'},
  tab: {paddingVertical:7,paddingHorizontal:5,borderBottomWidth:2,borderBottomColor:'transparent'},
  tabActive: {borderBottomColor:'#5CE1B8'},
  tabText: {fontFamily:'Outfit_700Bold',fontSize:13,color:'#94A3B8'},
  salary: {width:76},
  expiry: {width:70},
  potential: {width:42},
  mood: {width:40,alignItems:'center'},
  amount: {color:'#E2E8F0',fontSize:11,fontFamily:'Outfit_600SemiBold',textAlign:'center',fontVariant:['tabular-nums']},
  soon: {color:'#FACC15'},
  playerInfo: {flexShrink:1},
  role: {color:'#94A3B8',fontSize:10,fontFamily:'Outfit_600SemiBold'},
  filterTxtActive: {
    color: '#5CE1B8',
  },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  th: {
    color: '#9CB0C9',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    textAlign: 'center',
  },
  thActive: {
    color: '#5CE1B8',
  },
  tableScroll: {flexGrow:1},
  table: {flexGrow:1,flexBasis:0},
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
    minHeight: 40,
    paddingVertical: 4,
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
  colPos: { width: 34, alignItems: 'center' },
  colName: { flex: 1, minWidth: 0, paddingRight: 6 },
  colCond: { width: 36, textAlign: 'center' },
  colOvr: { width: 40, alignItems: 'center' },
  colVal: { width: 65, textAlign: 'center' },
  colAct: {width:22,alignItems:'center',justifyContent:'center'},
  chevron: {width:9,height:9,borderRightWidth:2,borderBottomWidth:2,borderColor:'#91B4CA',
    transform:[{rotate:'-45deg'}]},
  chevronOpen: {borderColor:'#5CE1B8',transform:[{translateY:-2},{rotate:'45deg'}]},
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
    alignSelf: 'stretch',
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
  expanded:{backgroundColor:'#142438',borderRadius:9,overflow:'hidden'},
  highlight:{backgroundColor:'#1B3246',borderRadius:0,borderColor:'transparent',borderLeftColor:'#5CE1B8',borderLeftWidth:3,paddingLeft:6},
});
