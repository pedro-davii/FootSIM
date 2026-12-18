import {LoanNegotiation,LoanCenter} from './LoanView';
import {wageAdjustment} from '../engine/loanLedger';
import { SaleView } from './SaleView';
import { MarketFunds } from './MarketFunds';
import { commitments } from '../engine/marketLedger';
import { abandon,competitionLabel,ProposalLog } from './ProposalLog';
import { MarketBrowser } from './MarketBrowser';
import { defaults,Filters,BrowseTab } from '../engine/marketSearch';
import { dismissScout,toggleInterest } from '../engine/scouting';
import { contractDate, payroll, reais } from '../engine/contracts';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  formatFacilityStars,
  formatMoneyBRL,
  RosterPlayer,
} from '../engine/marketEngine';
import { getTeamById, SeasonState } from '../engine/seasonEngine';
import {
  getTransferWindowStatus,
  IncomingOffer,
  isPlayerScouted,

  Scout,
  ScoutAssignment,
} from '../engine/transferMarketEngine';
import { Team } from '../types/game';
import { StarRating } from './Icons';
import { NegotiationView } from './NegotiationView';
import { proceeds } from '../engine/sales';
import { currentTalk } from '../engine/negotiations';
import { PlayerDetailModal, PlayerWithMeta } from './PlayerDetailModal';

interface MarketViewProps {
  initialTab?: MarketTab;
  initialPlayerId?:string;
  userTeam: Team;
  season: SeasonState;
  onUpdateMarket: (next:SeasonState)=>void;
  onStartScoutPlayer: (player: RosterPlayer, scoutId: string) => void;
  onHireScout: (scout: Scout) => void;
  onCreateAssignment: (
    scoutId: string,
    criteria: ScoutAssignment['criteria']
  ) => void;
  onRespondIncomingOffer: (
    offer: IncomingOffer,
    action: 'accept' | 'reject'
  ) => void;
}

type MarketTab = BrowseTab | 'emprestimos' | 'olheiros' | 'propostas' | 'historico';
type SectorFilter = 'TODOS' | 'GOL' | 'DEF' | 'MEI' | 'ATA';
export function MarketView({
  initialTab = 'buscar',
  initialPlayerId,
  userTeam,
  season,
  onUpdateMarket,
  onStartScoutPlayer,
  onHireScout,
  onCreateAssignment,
  onRespondIncomingOffer,
}: MarketViewProps) {
  const [loanFocus,setLoanFocus]=useState<string>();
  const [saleId,setSaleId]=useState(initialTab==='propostas'?initialPlayerId:undefined);
  const [history,setHistory]=useState(false);
  const [subTab, setSubTab] = useState<MarketTab>(()=>
    initialTab!=='relatorios' && initialPlayerId && season.freeAgents.some(p=>p.id===initialPlayerId) ? 'livres' : initialTab);
  const [observed] = useState(()=>{
    if (!initialPlayerId) return;
    for (const roster of Object.values(season.clubRosters)) {
      const player=roster.find(p=>p.id===initialPlayerId);
      if (player) return player;
    }
  });

  const [filters,setFilters]=useState<Record<BrowseTab,Filters>>(()=>({
    buscar:{...defaults,query:observed?.name??''},relatorios:defaults,livres:{...defaults,query:season.freeAgents.find(p=>p.id===initialPlayerId)?.name??''}
  }));

  // Modais
  const [selectedDetail, setSelectedDetail] = useState<PlayerWithMeta | null>(
    null
  );
  const [negotiating, setNegotiating] = useState<{
    player: RosterPlayer;
    clubId: string;
    clubName: string;
  } | null>(()=>{
    if(!initialPlayerId) return null;
    const seller=season.negotiations?.[initialPlayerId]?.seller??Object.keys(season.clubRosters).find(id=>season.clubRosters[id].some(q=>q.id===observed?.id))??'free-agent';
    if(seller===userTeam.id)return null;
    const player=(seller==='free-agent'?season.freeAgents:season.clubRosters[seller])?.find(q=>q.id===initialPlayerId);
    if(!player||(!season.scoutReports[player.id]?.completed&&!currentTalk(season,player,seller)))return null;
    return {player,clubId:seller,clubName:seller==='free-agent'?'Sem clube':getTeamById(seller).name};
  });

  // Modal de Pedido de Relatório para Olheiro
  const [assignmentScout, setAssignmentScout] = useState<Scout | null>(null);
  const [asgSector, setAsgSector] = useState<SectorFilter>('TODOS');
  const [asgMaxAge, setAsgMaxAge] = useState<number | undefined>(23);
  const [asgMinOvr, setAsgMinOvr] = useState<number | undefined>(75);
  const [asgMinPot, setAsgMinPot] = useState<number | undefined>(85);

  const windowStatus = useMemo(
    () =>
      getTransferWindowStatus(
        season.currentRound,
        season.year,
        season.currentDateIso,
        season.leagueName
      ),
    [season.currentRound, season.year, season.currentDateIso, season.leagueName]
  );

  // Quantos relatórios ativos cada olheiro está fazendo agora
  const scoutLoadMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const rep of Object.values(season.scoutReports)) {
      if (!rep.completed) {
        map[rep.scoutId] = (map[rep.scoutId] ?? 0) + 1;
      }
    }
    return map;
  }, [season.scoutReports]);

  const findFreeScout = (): Scout | undefined => {
    // Escolhe o melhor olheiro com vaga livre
    return [...season.hiredScouts]
      .sort((a, b) => b.level - a.level || (scoutLoadMap[a.id]??0)-(scoutLoadMap[b.id]??0))
      .find((s) => (scoutLoadMap[s.id] ?? 0) < s.maxConcurrent);
  };

  const handleRequestScout = (player: RosterPlayer) => {
    if (season.scoutReports[player.id]) return;
    const free = findFreeScout();
    if (!season.hiredScouts.length){
      Alert.alert('Sem olheiros','Contrate um profissional na aba Olheiros.');
      return;
    }
    if (!free) {
      Alert.alert(
        'Todos os olheiros ocupados',
        'Aguarde uma investigação terminar ou contrate mais olheiros na aba Olheiros.'
      );
      return;
    }
    onStartScoutPlayer(player, free.id);
  };

  const comparePool = useMemo<PlayerWithMeta[]>(() => {
    const pool: PlayerWithMeta[] = [];
    for (const [clubId, players] of Object.entries(season.clubRosters)) {
      const club = getTeamById(clubId);
      for (const p of players) {
        if (clubId === userTeam.id || isPlayerScouted(p, season.scoutReports)) {
          pool.push({ player: p, clubName: club.name });
        }
      }
    }
    return pool;
  }, [season.clubRosters, season.scoutReports, userTeam.id]);

  const fire=(sc:Scout,busy:number,missions:number)=>{
    Alert.alert('Demitir '+sc.name+'?',
      'Você cancelará '+busy+' observação(ões) e '+missions+' missão(ões). Os relatórios entregues continuam válidos. Não há reembolso.',
      [{text:'Voltar',style:'cancel'},{text:'Demitir',style:'destructive',onPress:()=>onUpdateMarket(dismissScout(season,sc.id))}]);
  };

  const findPlayerById = (
    playerId: string,
    clubId: string
  ): { player: RosterPlayer; clubName: string } | null => {
    if (clubId === 'free-agent') {
      const fa = season.freeAgents.find((p) => p.id === playerId);
      return fa ? { player: fa, clubName: 'Sem Clube' } : null;
    }
    const list = season.clubRosters[clubId] ?? [];
    const p = list.find((x) => x.id === playerId);
    if (!p || (p.contract && p.contract.clubId!==clubId)) return null;
    return { player: p, clubName: getTeamById(clubId).name };
  };

  const loan=season.incomingOffers.find(o=>o.id===saleId&&o.loanTerms);
  const loanPlayer=loan&&season.clubRosters[userTeam.id].find(p=>p.id===loan.playerId);
  if(loan&&loanPlayer)return <LoanNegotiation key={loan.id} season={season} offer={loan} selectOffer={setSaleId} from={userTeam.id} to={loan.fromClubId} player={loanPlayer} onUpdate={onUpdateMarket} onClose={()=>setSaleId(undefined)} reject={()=>onRespondIncomingOffer(loan,'reject')}/>;
  if(subTab==='emprestimos'&&loanFocus)return <LoanCenter season={season} focus={loanFocus} select={setLoanFocus} onUpdate={onUpdateMarket}/>;
  const sale=season.incomingOffers.find(o=>o.id===saleId&&!o.isLoan);
  const outgoing=sale&&season.clubRosters[userTeam.id].find(p=>p.id===sale.playerId);
  if(sale&&outgoing)return <SaleView key={sale.id} season={season} offer={sale} player={outgoing}
    onUpdate={onUpdateMarket} onSelect={setSaleId} onClose={()=>setSaleId(undefined)}/>;
  if(negotiating) return <NegotiationView key={negotiating.player.id} season={season}
    player={negotiating.player} seller={negotiating.clubId} clubName={negotiating.clubName}
    onUpdate={onUpdateMarket} onClose={()=>setNegotiating(null)} />;

  const activeTalks=subTab==='propostas'?Object.entries(season.negotiations??{}).flatMap(([id,t])=>{
    if(t.until<season.currentDateIso||t.stage==='closed') return [];
    const found=findPlayerById(id,t.seller);
    return found?[{...found,clubId:t.seller,stage:t.stage,until:t.until}]:[];
  }):[];
  const talkLabels={
    waiting:'Proposta · resposta em',confirm:'Confirmar até',
    player:'Contrato até',club:'Proposta ao clube até',closed:'Encerrada até',
  };
  const missionsInProgress=season.scoutAssignments.filter(a=>!a.completed);
  const funds=commitments(season);
  const pendingOffersCount = season.incomingOffers.length+Object.values(season.negotiations??{}).filter(t=>t.stage!=='closed'&&t.until>=season.currentDateIso).length;
  const watched=subTab==='propostas'?Object.entries(season.competitions??{}).flatMap(([id,r])=>{
    if(season.negotiations?.[id]||!season.interestIds.includes(id))return [];
    const target=findPlayerById(id,r.seller);
    return target?[{...target,clubId:r.seller}]:[];
  }):[];

  return (
    <View style={styles.root}>
      {/* Cabeçalho + Status da Janela */}
      <View style={styles.header}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>Mercado</Text>
            <View
              style={[
                styles.windowBadge,
                windowStatus.isOpen ? styles.windowOpen : styles.windowClosed,
              ]}
            >
              <Text
                style={[
                  styles.windowTxt,
                  windowStatus.isOpen
                    ? styles.windowTxtOpen
                    : styles.windowTxtClosed,
                ]}
              >
                {windowStatus.isOpen ? 'JANELA ABERTA' : 'JANELA FECHADA'} ·{' '}
                {windowStatus.nextWindowLabel}
              </Text>
            </View>
          </View>
        </View>

        <MarketFunds room={season.wages.limits[userTeam.id]-wageAdjustment(season)-payroll(season.clubRosters[userTeam.id])-funds.wages} available={funds.available} leagueName={season.leagueName} />
      </View>

      {/* Abas */}
      <View style={styles.tabSwitch}>
        {(
          [
            { id: 'buscar', label: 'Buscar' },
            { id:'relatorios',label:'Relatórios' },
            { id: 'olheiros', label:'Olheiros' },
            {
              id: 'propostas',
              label:
                pendingOffersCount > 0
                  ? `Negociações (${pendingOffersCount})`
                  : 'Negociações',
            },
            {id:'emprestimos',label:'Empréstimos'},
            { id: 'livres', label: `Livres (${season.freeAgents.length})` },
            { id: 'historico', label: 'Transferências' },
          ] as { id: MarketTab; label: string }[]
        ).map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setSubTab(t.id)}
            style={[styles.tabBtn, subTab === t.id && styles.tabBtnActive]}
          >
            <Text
              numberOfLines={1} adjustsFontSizeToFit style={[styles.tabTxt, subTab === t.id && styles.tabTxtActive]}
            >
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {(subTab==='buscar'||subTab==='relatorios'||subTab==='livres')&&
        <MarketBrowser key={subTab} season={season} tab={subTab} filters={filters[subTab]}
          change={f=>setFilters({...filters,[subTab]:f})} onStar={id=>onUpdateMarket(toggleInterest(season,id))}
          onScout={handleRequestScout} onOpen={setNegotiating} onDetail={setSelectedDetail}/>
      }

      {subTab==='emprestimos'&&<LoanCenter season={season} select={setLoanFocus} onUpdate={onUpdateMarket}/>}
      {subTab === 'olheiros' && (
        <View style={styles.twoCols}>
          <ScrollView
            style={styles.col}
            contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.sectionCard}>
              <Text style={styles.sectionKicker}>
                MEUS OLHEIROS ({season.hiredScouts.length})
              </Text>
              {!season.hiredScouts.length&&<Text style={styles.emptySmall}>Contrate um olheiro para iniciar as observações.</Text>}
              {season.hiredScouts.map((sc) => {
                const busy = scoutLoadMap[sc.id] ?? 0;
                const missions=season.scoutAssignments.filter(a=>a.scoutId===sc.id&&!a.completed).length;
                return (
                  <View key={sc.id} style={styles.scoutRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.nameTxt}>{sc.name}</Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <StarRating level={sc.level} size={12} color="#FACC15" />
                        <Text style={[styles.metaTxt,{flex:1}]}>
                          {formatFacilityStars(sc.level)}★ · {busy}/
                          {sc.maxConcurrent} em uso · {sc.daysToScout} dias · {missions} em busca
                        </Text>
                      </View>
                    </View>
                    <View style={{gap:5}}>
                    <Pressable
                      disabled={missions>=sc.maxConcurrent}
                      onPress={() => setAssignmentScout(sc)}
                      style={styles.scoutBtn}
                    >
                      <Text style={styles.scoutBtnTxt}>{missions>=sc.maxConcurrent?'Lotado':'Pedir relatório'}</Text>
                    </Pressable>
                    <Pressable onPress={()=>fire(sc,busy,missions)} style={{alignItems:'center',padding:6}}>
                      <Text style={[styles.scoutBtnTxt,{color:'#FDA4AF'}]}>Demitir</Text>
                    </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionKicker}>
                MISSÕES EM ANDAMENTO ({missionsInProgress.length})
              </Text>
              {!missionsInProgress.length&&<Text style={styles.emptySmall}>Peça um relatório para procurar jogadores por setor, idade, OVR e potencial.</Text>}
              {missionsInProgress.map(a=><View key={a.id} style={styles.asgBox}>
                <View style={styles.asgHead}>
                  <Text style={styles.asgTitle}>{a.scoutName} · {a.criteria.sector}</Text>
                  <Text style={styles.asgStatus}>{a.daysLeft} dia(s)</Text>
                </View>
                <Text style={styles.metaTxt}>Idade ≤ {a.criteria.maxAge??'—'} · OVR ≥ {a.criteria.minOvr??'—'} · POT ≥ {a.criteria.minPotential??'—'}</Text>
              </View>)}
              <Pressable style={styles.scoutBtn} onPress={()=>setSubTab('relatorios')}>
                <Text style={styles.scoutBtnTxt}>Ver relatórios e interesses</Text>
              </Pressable>
            </View>
          </ScrollView>

          {/* Direita: Contratar Novos Olheiros */}
          <ScrollView
            style={styles.col}
            contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.sectionCard}>
              <Text style={styles.sectionKicker}>
                CONTRATAR OLHEIROS ({season.availableScouts.length})
              </Text>
              <Text style={styles.emptySmall}>
                Olheiros de nível mais alto analisam mais jogadores em menos dias.
                Você pode contratar vários do mesmo nível.
              </Text>
              {season.availableScouts.map((sc) => {
                const canAfford = funds.available >= sc.hireCost;
                return (
                  <View key={sc.id} style={styles.scoutRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.nameTxt}>{sc.name}</Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <StarRating level={sc.level} size={12} color="#FACC15" />
                        <Text style={[styles.metaTxt,{flex:1}]}>
                          {sc.maxConcurrent} simult. · {sc.daysToScout} dias · até {sc.assignmentYield} nomes
                        </Text>
                      </View>
                    </View>
                    <Pressable
                      onPress={() => {
                        if (!canAfford) {
                          Alert.alert(
                            'Caixa insuficiente',
                            `Você precisa de ${formatMoneyBRL(sc.hireCost)} para contratar ${sc.name}.`
                          );
                          return;
                        }
                        onHireScout(sc);
                      }}
                      style={[
                        styles.buyBtn,
                        !canAfford && styles.buyBtnDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.buyBtnTxt,
                          !canAfford && { color: '#64748B' },
                        ]}
                      >
                        {formatMoneyBRL(sc.hireCost)}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}

      {/* ABA 3: PROPOSTAS RECEBIDAS + EMPRÉSTIMOS + PARCELAS */}
      {subTab === 'propostas' && (
        <View style={{flex:1,gap:8}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
            {[false,true].map(h=><Pressable key={String(h)} onPress={()=>setHistory(h)} style={{paddingVertical:8}}>
              <Text style={[styles.sectionKicker,{color:history===h?'#5CE1B8':'#94A3B8'}]}>{h?'HISTÓRICO DE PROPOSTAS':'EM ANDAMENTO'}</Text>
            </Pressable>)}
            <Text style={[styles.metaTxt,{flex:1,textAlign:'right'}]}>Reservado · {reais(funds.cash*1e6)} + {reais(funds.wages)}/mês</Text>
          </View>
          {history?<ProposalLog events={season.proposalHistory}/>:<ScrollView
          style={styles.list}
          contentContainerStyle={{ gap: 10, paddingBottom: 14 }}
          showsVerticalScrollIndicator={false}
        >
          {watched.length>0&&<View style={styles.sectionCard}>
            <Text style={styles.sectionKicker}>NA SUA LISTA DE INTERESSES</Text>
            {watched.map(t=><View key={t.player.id} style={styles.offerCard}>
              <View style={{flex:1}}>
                <Text style={styles.nameTxt}>{t.player.name} · {t.clubName}</Text>
                <Text style={styles.metaTxt}>{competitionLabel(season,t.player.id)}</Text>
              </View>
              {season.scoutReports[t.player.id]?.completed?
                <Pressable style={styles.buyBtn} onPress={()=>setNegotiating(t)}><Text style={styles.buyBtnTxt}>Negociar</Text></Pressable>:
                season.scoutReports[t.player.id]?<Text style={styles.metaTxt}>Em observação</Text>:
                <Pressable style={styles.scoutBtn} onPress={()=>handleRequestScout(t.player)}><Text style={styles.scoutBtnTxt}>Pedir relatório</Text></Pressable>}
            </View>)}
          </View>}
          {activeTalks.length>0&&<View style={styles.sectionCard}>
            <Text style={styles.sectionKicker}>EM NEGOCIAÇÃO ({activeTalks.length})</Text>
            {activeTalks.map(t=><View key={t.player.id} style={styles.offerCard}>
              <View style={{flex:1}}>
                <Text style={styles.nameTxt}>{t.player.name} · {t.clubName}</Text>
                <Text style={styles.metaTxt}>{talkLabels[t.stage]} {contractDate(t.until)}</Text>
                {!!season.competitions?.[t.player.id]&&<Text style={[styles.metaTxt,{color:'#FCD34D'}]}>{competitionLabel(season,t.player.id)}</Text>}
              </View>
              <Pressable style={{padding:10}} onPress={()=>abandon(season,t.player.id,onUpdateMarket)}><Text style={[styles.metaTxt,{color:'#FDA4AF'}]}>Desistir</Text></Pressable>
              <Pressable style={styles.buyBtn} onPress={()=>setNegotiating(t)}>
                <Text style={styles.buyBtnTxt}>Retomar</Text>
              </Pressable>
            </View>)}
          </View>}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionKicker}>
              PROPOSTAS RECEBIDAS PELOS SEUS ATLETAS ({season.incomingOffers.length})
            </Text>
            {season.incomingOffers.length === 0 ? (
              <Text style={styles.emptySmall}>
                Nenhuma proposta ativa no momento. Propostas chegam durante as
                janelas abertas (01 Jan–14 Mar e 14 Jul–14 Ago).
              </Text>
            ) : (
              season.incomingOffers.map((off) => (
                <View key={off.id} style={styles.offerCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.nameTxt}>
                      {off.playerName} ({off.playerPos} · OVR {off.playerOvr})
                    </Text>
                    <Text style={styles.metaTxt}>
                      {off.fromClubName} · {off.loanTerms ? 'Até '+off.loanTerms.end.split('-').reverse().join('/')+' · '+off.loanTerms.share+'% · '+off.loanTerms.role : off.isLoan ? 'Empréstimo até o fim da temporada · Salário integral pelo destino' : 'Compra'} · {' '}
                      <Text style={{ color: '#5CE1B8', fontWeight: 'bold' }}>
                        {formatMoneyBRL(off.amount)}
                      </Text>
                      {off.exchanges?.length?' + '+off.exchanges.map(x=>x.name).join(' e '):''}
                      {off.installments > 1
                        ? ` em ${off.installments}× parcelas`
                        : ' à vista'}
                    </Text>
                  </View>
                  {!off.isLoan && (() => {
                    const p=season.clubRosters[userTeam.id].find(q=>q.id===off.playerId);
                    return <View style={{flex:0.75}}>
                      <Text style={styles.metaTxt}>{off.decisionOn?(off.clause?'Multa acionada':'Acordo contratual')+' · '+contractDate(off.decisionOn):off.expiresOn?'Até '+contractDate(off.expiresOn):'Em aberto'}</Text>
                      {!!off.sellOn&&<Text style={styles.metaTxt}>Revenda {off.sellOn}%</Text>}
                      {p&&(p.sellOn||off.exchanges?.length)&&<Text style={styles.metaTxt}>Líquido {formatMoneyBRL(proceeds(p,off).net)}</Text>}
                    </View>;
                  })()}
                  {off.isLoan&&!off.loanTerms?<View style={styles.offerActions}>
                    <Pressable
                      onPress={() => onRespondIncomingOffer(off, 'accept')}
                      style={styles.buyBtn}
                    >
                      <Text style={styles.buyBtnTxt}>Aceitar</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => onRespondIncomingOffer(off, 'reject')}
                      style={styles.rejectBtn}
                    >
                      <Text style={styles.rejectBtnTxt}>Recusar</Text>
                    </Pressable>
                  </View>:<Pressable style={styles.buyBtn} onPress={()=>setSaleId(off.id)}>
                    <Text style={styles.buyBtnTxt}>{off.decisionOn?'Acompanhar':'Negociar'}</Text>
                  </Pressable>}
                </View>
              ))
            )}
          </View>

          {season.installments.length > 0 && (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionKicker}>
                PARCELAS PENDENTES ({season.installments.length})
              </Text>
              {season.installments.map((inst) => (
                <View key={inst.id} style={styles.offerCard}>
                  <Text style={styles.nameTxt} numberOfLines={1}>
                    {inst.type === 'pay' ? 'Pagar' : 'Receber'} ·{' '}
                    {inst.playerName}
                  </Text>
                  <Text
                    style={[
                      styles.metaTxt,
                      { color: inst.type === 'receive' ? '#4ADE80' : '#F87171' },
                    ]}
                  >
                    {inst.remainingCount}× de{' '}
                    {formatMoneyBRL(inst.amountPerInstallment)} (Próx: R
                    {inst.nextDueRound})
                  </Text>
                </View>
              ))}
            </View>
          )}
        </ScrollView>}
        </View>
      )}

      {/* ABA 5: HISTÓRICO */}
      {subTab === 'historico' && (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {season.transfers.length === 0 ? (
            <Text style={styles.empty}>
              Nenhuma transferência registrada ainda nesta temporada.
            </Text>
          ) : (
            season.transfers.map((tr) => (
              <View key={tr.id} style={styles.row}>
                <View
                  style={[
                    styles.typeBadge,
                    tr.type === 'buy' ? styles.typeBuy : styles.typeSell,
                  ]}
                >
                  <Text
                    style={[
                      styles.typeTxt,
                      tr.type === 'buy' ? styles.typeBuyTxt : styles.typeSellTxt,
                    ]}
                  >
                    {tr.exchangeFor?'TROCA':tr.id.startsWith('tr-ai-') ? 'LIGA' : tr.type === 'buy' ? 'COMPRA' : 'VENDA'}
                  </Text>
                </View>
                <View style={styles.infoCol}>
                  <Text style={styles.nameTxt} numberOfLines={1}>
                    {tr.playerName} ({tr.position} · OVR {tr.ovr})
                  </Text>
                  <Text style={styles.metaTxt}>
                    Rodada {tr.round} · {tr.otherClubName}
                    {tr.exchangeFor?' · Por '+tr.exchangeFor:tr.exchangeNames?.length?' · + '+tr.exchangeNames.join(' e '):''}
                    {tr.buyerId && (tr.id.startsWith('tr-ai-')||tr.id.startsWith('ai-swap-')) ? ' → ' + getTeamById(tr.buyerId).name : ''}
                  </Text>
                </View>
                <Text style={styles.feeTxt}>{tr.exchangeFor?'Troca':formatMoneyBRL(tr.fee)}</Text>
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Modal: Pedir Relatório ao Olheiro */}
      <Modal
        visible={Boolean(assignmentScout)}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => setAssignmentScout(null)}
      >
        <View style={styles.overlay}>
          <ScrollView style={{maxHeight:"100%",width:"100%",maxWidth:460}} contentContainerStyle={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>
                Pedir Relatório · {assignmentScout?.name}
              </Text>
              <Pressable onPress={() => setAssignmentScout(null)}>
                <Text style={styles.closeTxt}>Fechar</Text>
              </Pressable>
            </View>
            <Text style={styles.emptySmall}>
              Entrega até {assignmentScout?.assignmentYield} atletas em{' '}
              {assignmentScout?.daysToScout} dias. Todos os indicados cumprem os filtros.
            </Text>

            <Text style={styles.sectionKicker}>SETOR</Text>
            <View style={styles.filterWrap}>
              {(['TODOS', 'GOL', 'DEF', 'MEI', 'ATA'] as SectorFilter[]).map(
                (s) => (
                  <Pressable
                    key={s}
                    onPress={() => setAsgSector(s)}
                    style={[
                      styles.filterChip,
                      asgSector === s && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipTxt,
                        asgSector === s && styles.filterChipTxtActive,
                      ]}
                    >
                      {s}
                    </Text>
                  </Pressable>
                )
              )}
            </View>

            <Text style={styles.sectionKicker}>IDADE MÁXIMA</Text>
            <View style={styles.filterWrap}>
              {[20, 23, 27, undefined].map((v) => (
                <Pressable
                  key={String(v)}
                  onPress={() => setAsgMaxAge(v)}
                  style={[
                    styles.filterChip,
                    asgMaxAge === v && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipTxt,
                      asgMaxAge === v && styles.filterChipTxtActive,
                    ]}
                  >
                    {v ? `≤${v}a` : 'Qualquer'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.sectionKicker}>OVR MÍNIMO</Text>
            <View style={styles.filterWrap}>
              {[70, 75, 80, undefined].map((v) => (
                <Pressable
                  key={String(v)}
                  onPress={() => setAsgMinOvr(v)}
                  style={[
                    styles.filterChip,
                    asgMinOvr === v && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipTxt,
                      asgMinOvr === v && styles.filterChipTxtActive,
                    ]}
                  >
                    {v ? `${v}+` : 'Qualquer'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.sectionKicker}>POTENCIAL MÍNIMO</Text>
            <View style={styles.filterWrap}>
              {[80, 85, 88, undefined].map((v) => (
                <Pressable
                  key={String(v)}
                  onPress={() => setAsgMinPot(v)}
                  style={[
                    styles.filterChip,
                    asgMinPot === v && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipTxt,
                      asgMinPot === v && styles.filterChipTxtActive,
                    ]}
                  >
                    {v ? `${v}+` : 'Qualquer'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={() => {
                if (!assignmentScout) return;
                onCreateAssignment(assignmentScout.id, {
                  sector: asgSector,
                  maxAge: asgMaxAge,
                  minOvr: asgMinOvr,
                  minPotential: asgMinPot,
                });
                setAssignmentScout(null);
              }}
              style={styles.searchActionBtn}
            >
              <Text style={[styles.searchActionTxt, { textAlign: 'center' }]}>
                Enviar Olheiro em Missão
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal de Detalhes + Comparação */}
      <PlayerDetailModal
        visible={Boolean(selectedDetail)}
        target={selectedDetail}
        comparePool={comparePool}
        onClose={() => setSelectedDetail(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 8,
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
    flexWrap: 'wrap',
  },
  title: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 20,
  },
  windowBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  windowOpen: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
    borderColor: '#5CE1B8',
  },
  windowClosed: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderColor: 'rgba(248, 113, 113, 0.5)',
  },
  windowTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
  },
  windowTxtOpen: { color: '#5CE1B8' },
  windowTxtClosed: { color: '#FCA5A5' },
  tabSwitch: {
    flexDirection: 'row',
    backgroundColor: '#131F30',
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    gap: 3,
  },
  tabBtn: {
    flex: 1,
    justifyContent:"center",minHeight:32,
    alignItems: 'center',
    paddingVertical: 5,
    borderRadius: 6,
  },
  tabBtnActive: {
    backgroundColor: '#5CE1B8',
  },
  tabTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  tabTxtActive: {
    color: '#0A111B',
  },
  searchActionBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 7,
    paddingHorizontal: 14,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  searchActionTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  filterWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  filterChip: {
    backgroundColor: '#0C1524',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  filterChipActive: {
    borderColor: '#5CE1B8',
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
  },
  filterChipTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  filterChipTxtActive: {
    color: '#5CE1B8',
  },
  list: { flex: 1 },
  listContent: { gap: 5, paddingBottom: 14 },
  empty: {
    color: '#64748B',
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 20,
  },
  emptySmall: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10.5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#131F30',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  infoCol: { flex: 1, minWidth: 0 },
  nameTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
  metaTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 10,
  },
  feeTxt: {
    width: 62,
    textAlign: 'right',
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  buyBtn: {
    backgroundColor: '#6EE7B7',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  buyBtnDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  buyBtnTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  scoutBtn: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderWidth: 1,
    borderColor: '#38BDF8',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  scoutBtnTxt: {
    color: '#38BDF8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  rejectBtn: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  rejectBtnTxt: {
    color: '#FCA5A5',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  twoCols: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 0,
  },
  col: { flex: 1 },
  sectionCard: {
    backgroundColor: '#131F30',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    padding: 11,
    gap: 8,
  },
  sectionKicker: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.8,
  },
  scoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#0C1524',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  asgBox: {
    backgroundColor: '#0C1524',
    borderRadius: 8,
    padding: 9,
    gap: 5,
  },
  asgHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  asgTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  asgStatus: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  offerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#0C1524',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  offerActions: {
    flexDirection: 'row',
    gap: 5,
  },
  typeBadge: {
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  typeBuy: { backgroundColor: 'rgba(92, 225, 184, 0.16)' },
  typeSell: { backgroundColor: 'rgba(248, 113, 113, 0.16)' },
  typeTxt: { fontFamily: 'Outfit_800ExtraBold', fontSize: 9 },
  typeBuyTxt: { color: '#5CE1B8' },
  typeSellTxt: { color: '#F87171' },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#111C2D',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
    gap: 10,
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
  },
  closeTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
});
