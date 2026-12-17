import { payroll, reais } from '../engine/contracts';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  computePlayerMarketValue,
  formatFacilityStars,
  formatMoneyBRL,
  RosterPlayer,
} from '../engine/marketEngine';
import { getTeamById, SeasonState } from '../engine/seasonEngine';
import {
  computeReleaseClause,
  getTransferWindowStatus,
  IncomingOffer,
  isPlayerPubliclyKnown,
  isPlayerScouted,
  LoanRecord,
  matchesSectorFilter,
  Scout,
  ScoutAssignment,
} from '../engine/transferMarketEngine';
import { Team } from '../types/game';
import { StarRating } from './Icons';
import { ClosedDealPayload, NegotiationModal } from './NegotiationModal';
import { PlayerDetailModal, PlayerWithMeta } from './PlayerDetailModal';

interface MarketViewProps {
  initialTab?: MarketTab;
  initialPlayerId?:string;
  userTeam: Team;
  season: SeasonState;
  onDealClosed: (deal: ClosedDealPayload) => boolean;
  onSignFreeAgent: (player: RosterPlayer) => void;
  onStartScoutPlayer: (player: RosterPlayer, scoutId: string) => void;
  onHireScout: (scout: Scout) => void;
  onCreateAssignment: (
    scoutId: string,
    criteria: ScoutAssignment['criteria']
  ) => void;
  onRespondIncomingOffer: (
    offer: IncomingOffer,
    action: 'accept' | 'counter' | 'reject'
  ) => void;
  onExerciseLoanOption: (loan: LoanRecord) => void;
}

type MarketTab = 'buscar' | 'olheiros' | 'propostas' | 'livres' | 'historico';
type SectorFilter = 'TODOS' | 'GOL' | 'DEF' | 'MEI' | 'ATA';
type AgeFilter = 'ANY' | 'U21' | 'U25' | '26P';
type ValueFilter = 'ANY' | '15M' | '35M' | 'BUDGET';

interface MarketListing {
  player: RosterPlayer;
  clubId: string;
  clubName: string;
  clubShort: string;
  fee: number;
  clause: number;
}

export function MarketView({
  initialTab = 'buscar',
  initialPlayerId,
  userTeam,
  season,
  onDealClosed,
  onSignFreeAgent,
  onStartScoutPlayer,
  onHireScout,
  onCreateAssignment,
  onRespondIncomingOffer,
  onExerciseLoanOption,
}: MarketViewProps) {
  const [subTab, setSubTab] = useState<MarketTab>(()=>
    initialPlayerId && season.freeAgents.some(p=>p.id===initialPlayerId) ? 'livres' : initialTab);
  const [observed] = useState(()=>{
    if (!initialPlayerId) return;
    for (const roster of Object.values(season.clubRosters)) {
      const player=roster.find(p=>p.id===initialPlayerId);
      if (player) return player;
    }
  });

  // Filtros de busca (lista só aparece após o jogador clicar em "Buscar"!)
  const [query, setQuery] = useState(observed?.name??'');
  const [sector, setSector] = useState<SectorFilter>('TODOS');
  const [ageFilter, setAgeFilter] = useState<AgeFilter>('ANY');
  const [valueFilter, setValueFilter] = useState<ValueFilter>('ANY');
  const [hasSearched, setHasSearched] = useState(!!observed);

  // Modais
  const [selectedDetail, setSelectedDetail] = useState<PlayerWithMeta | null>(
    null
  );
  const [negotiating, setNegotiating] = useState<{
    player: RosterPlayer;
    clubId: string;
    clubName: string;
  } | null>(null);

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
        season.currentDateIso
      ),
    [season.currentRound, season.year, season.currentDateIso]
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
      .sort((a, b) => b.level - a.level)
      .find((s) => (scoutLoadMap[s.id] ?? 0) < s.maxConcurrent);
  };

  const handleRequestScout = (player: RosterPlayer) => {
    if (season.scoutReports[player.id]) return;
    const free = findFreeScout();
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

  const listings = useMemo<MarketListing[]>(() => {
    if (!hasSearched) return [];
    const q = query.trim().toLowerCase();
    const out: MarketListing[] = [];

    for (const [clubId, players] of Object.entries(season.clubRosters)) {
      if (clubId === userTeam.id) continue;
      const club = getTeamById(clubId);
      for (const player of players) {
        if (player.contract && player.contract.clubId!==clubId) continue;
        if (!matchesSectorFilter(player.position, sector)) continue;
        if (ageFilter === 'U21' && player.age > 21) continue;
        if (ageFilter === 'U25' && player.age > 25) continue;
        if (ageFilter === '26P' && player.age < 26) continue;
        if (
          q.length > 0 &&
          !player.name.toLowerCase().includes(q) &&
          !club.name.toLowerCase().includes(q)
        ) {
          continue;
        }
        const fee = computePlayerMarketValue(player);
        const known = isPlayerScouted(player, season.scoutReports);
        if (valueFilter === '15M' && known && fee > 15) continue;
        if (valueFilter === '35M' && known && fee > 35) continue;
        if (valueFilter === 'BUDGET' && known && fee > season.budget) continue;

        out.push({
          player,
          clubId,
          clubName: club.name,
          clubShort: club.shortName,
          fee,
          clause: computeReleaseClause(player),
        });
      }
    }

    return out
      .sort((a, b) => {
        if (observed && query===observed.name && a.player.id!==b.player.id) {
          if (a.player.id===observed.id) return -1;
          if (b.player.id===observed.id) return 1;
        }
        const ak = isPlayerScouted(a.player, season.scoutReports) ? 1 : 0;
        const bk = isPlayerScouted(b.player, season.scoutReports) ? 1 : 0;
        if (ak !== bk) return bk - ak;
        return b.player.ovr - a.player.ovr;
      })
      .slice(0, 60);
  }, [
    hasSearched,observed,
    season.clubRosters,
    season.scoutReports,
    season.budget,
    userTeam.id,
    sector,
    ageFilter,
    valueFilter,
    query,
  ]);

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

  const pendingOffersCount = season.incomingOffers.length;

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

        <View style={styles.budgetPill}>
          <Text style={styles.budgetLabel}>FOLHA LIVRE / MÊS</Text>
          <Text style={styles.budgetVal}>{reais(season.wages.limits[userTeam.id]-payroll(season.clubRosters[userTeam.id]))}</Text>
        </View>
        <View style={styles.budgetPill}>
          <Text style={styles.budgetLabel}>CAIXA</Text>
          <Text style={styles.budgetVal}>{formatMoneyBRL(season.budget)}</Text>
        </View>
      </View>

      {/* Abas */}
      <View style={styles.tabSwitch}>
        {(
          [
            { id: 'buscar', label: 'Buscar' },
            { id: 'olheiros', label: `Olheiros (${season.hiredScouts.length})` },
            {
              id: 'propostas',
              label:
                pendingOffersCount > 0
                  ? `Propostas (${pendingOffersCount})`
                  : 'Propostas',
            },
            { id: 'livres', label: `Livres (${season.freeAgents.length})` },
            { id: 'historico', label: 'Histórico' },
          ] as { id: MarketTab; label: string }[]
        ).map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setSubTab(t.id)}
            style={[styles.tabBtn, subTab === t.id && styles.tabBtnActive]}
          >
            <Text
              style={[styles.tabTxt, subTab === t.id && styles.tabTxtActive]}
            >
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* ABA 1: BUSCAR (Formulário sob demanda — não exibe lista de cara!) */}
      {subTab === 'buscar' && (
        <View style={{ flex: 1, gap: 8, minHeight: 0 }}>
          <View style={styles.searchCard}>
            <View style={styles.searchTopRow}>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Nome do jogador ou clube..."
                placeholderTextColor="#64748B"
                style={styles.searchInput}
              />
              <Pressable
                onPress={() => setHasSearched(true)}
                style={styles.searchActionBtn}
              >
                <Text style={styles.searchActionTxt}>Buscar</Text>
              </Pressable>
            </View>

            <View style={styles.filterWrap}>
              {(['TODOS', 'GOL', 'DEF', 'MEI', 'ATA'] as SectorFilter[]).map(
                (s) => (
                  <Pressable
                    key={s}
                    onPress={() => setSector(s)}
                    style={[
                      styles.filterChip,
                      sector === s && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipTxt,
                        sector === s && styles.filterChipTxtActive,
                      ]}
                    >
                      {s}
                    </Text>
                  </Pressable>
                )
              )}

              {(
                [
                  { id: 'ANY', lbl: 'Qualquer id.' },
                  { id: 'U21', lbl: '≤21a' },
                  { id: 'U25', lbl: '≤25a' },
                  { id: '26P', lbl: '26+a' },
                ] as { id: AgeFilter; lbl: string }[]
              ).map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => setAgeFilter(a.id)}
                  style={[
                    styles.filterChip,
                    ageFilter === a.id && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipTxt,
                      ageFilter === a.id && styles.filterChipTxtActive,
                    ]}
                  >
                    {a.lbl}
                  </Text>
                </Pressable>
              ))}

              {(
                [
                  { id: 'ANY', lbl: 'Qualquer valor' },
                  { id: '15M', lbl: '≤15M' },
                  { id: '35M', lbl: '≤35M' },
                  { id: 'BUDGET', lbl: 'Cabe no caixa' },
                ] as { id: ValueFilter; lbl: string }[]
              ).map((v) => (
                <Pressable
                  key={v.id}
                  onPress={() => setValueFilter(v.id)}
                  style={[
                    styles.filterChip,
                    valueFilter === v.id && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipTxt,
                      valueFilter === v.id && styles.filterChipTxtActive,
                    ]}
                  >
                    {v.lbl}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {!hasSearched ? (
            <View style={styles.emptyPrompt}>
              <Text style={styles.emptyPromptTitle}>
                Pesquisa de Jogadores & Scouting
              </Text>
              <Text style={styles.emptyPromptSub}>
                Defina os filtros acima e toque em Buscar. Jogadores acima de 85
                OVR já são conhecidos; demais atletas precisam de relatório de um
                olheiro para revelar OVR, potencial e valor.
              </Text>
            </View>
          ) : (
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            >
              {listings.length === 0 ? (
                <Text style={styles.empty}>
                  Nenhum jogador encontrado para esses filtros.
                </Text>
              ) : (
                listings.map((item) => {
                  const rep = season.scoutReports[item.player.id];
                  const isKnown = isPlayerScouted(
                    item.player,
                    season.scoutReports
                  );
                  const isScouting = Boolean(rep && !rep.completed);
                  const famous = isPlayerPubliclyKnown(item.player);

                  return (
                    <View key={item.player.id} style={styles.row}>
                      <View style={styles.posBadge}>
                        <Text style={styles.posTxt}>{item.player.position}</Text>
                      </View>

                      <Pressable
                        onPress={() => {
                          if (!isKnown) {
                            Alert.alert(
                              'Jogador desconhecido',
                              'Envie um olheiro para observar este jogador e revelar seus atributos e potencial.'
                            );
                            return;
                          }
                          setSelectedDetail({
                            player: item.player,
                            clubName: item.clubName,
                          });
                        }}
                        style={styles.infoCol}
                      >
                        <Text style={styles.nameTxt} numberOfLines={1}>
                          {item.player.name}
                        </Text>
                        <Text style={styles.metaTxt} numberOfLines={1}>
                          {item.clubName} · {item.player.age} anos
                          {rep?.completed
                            ? ` · Pot. ${rep.estPotMin}–${rep.estPotMax}`
                            : famous
                            ? ' · Estrela conhecida'
                            : ' · Não observado'}
                        </Text>
                      </Pressable>

                      <View style={styles.ovrBox}>
                        <Text
                          style={[
                            styles.ovrTxt,
                            !isKnown && { color: '#64748B' },
                          ]}
                        >
                          {isKnown ? item.player.ovr : '??'}
                        </Text>
                      </View>

                      <Text style={styles.feeTxt}>
                        {isKnown ? formatMoneyBRL(item.fee) : '??'}
                      </Text>

                      {!isKnown ? (
                        <Pressable
                          disabled={isScouting}
                          onPress={() => handleRequestScout(item.player)}
                          style={[
                            styles.scoutBtn,
                            isScouting && styles.scoutBtnPending,
                          ]}
                        >
                          <Text style={styles.scoutBtnTxt}>
                            {isScouting ? `${rep.roundsLeft}r...` : 'Observar'}
                          </Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() =>
                            setNegotiating({
                              player: item.player,
                              clubId: item.clubId,
                              clubName: item.clubName,
                            })
                          }
                          style={styles.buyBtn}
                        >
                          <Text style={styles.buyBtnTxt}>Negociar</Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>
      )}

      {/* ABA 2: OLHEIROS (Contratar, Pedir Relatórios e Ver Descobertas) */}
      {subTab === 'olheiros' && (
        <View style={styles.twoCols}>
          {/* Esquerda: Meus Olheiros + Relatórios Entregues */}
          <ScrollView
            style={styles.col}
            contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.sectionCard}>
              <Text style={styles.sectionKicker}>
                MEUS OLHEIROS ({season.hiredScouts.length})
              </Text>
              {season.hiredScouts.map((sc) => {
                const busy = scoutLoadMap[sc.id] ?? 0;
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
                        <Text style={styles.metaTxt}>
                          {formatFacilityStars(sc.level)}★ · {busy}/
                          {sc.maxConcurrent} em uso · {sc.roundsToScout}r
                        </Text>
                      </View>
                    </View>
                    <Pressable
                      onPress={() => setAssignmentScout(sc)}
                      style={styles.scoutBtn}
                    >
                      <Text style={styles.scoutBtnTxt}>Pedir Relatório</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionKicker}>
                PEDIDOS DE RELATÓRIO ({season.scoutAssignments.length})
              </Text>
              {season.scoutAssignments.length === 0 ? (
                <Text style={styles.emptySmall}>
                  Peça um relatório a um olheiro acima para receber indicações
                  conforme OVR, idade e potencial.
                </Text>
              ) : (
                season.scoutAssignments.map((asg) => (
                  <View key={asg.id} style={styles.asgBox}>
                    <View style={styles.asgHead}>
                      <Text style={styles.asgTitle}>
                        {asg.scoutName} ({formatFacilityStars(asg.scoutLevel)}★)
                        · {asg.criteria.sector}
                      </Text>
                      <Text
                        style={[
                          styles.asgStatus,
                          asg.completed && { color: '#5CE1B8' },
                        ]}
                      >
                        {asg.completed
                          ? `${asg.foundPlayers.length} achado(s)`
                          : `${asg.roundsLeft}r...`}
                      </Text>
                    </View>
                    <Text style={styles.metaTxt}>
                      Filtros: Idade ≤{asg.criteria.maxAge ?? '∞'} · OVR ≥
                      {asg.criteria.minOvr ?? '—'} · Pot ≥
                      {asg.criteria.minPotential ?? '—'}
                    </Text>

                    {asg.completed &&
                      asg.foundPlayers.map((fp) => {
                        const found = findPlayerById(fp.playerId, fp.clubId);
                        if (!found) return null;
                        return (
                          <View key={fp.playerId} style={styles.foundRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.foundName} numberOfLines={1}>
                                {found.player.position} · {found.player.name} (
                                {found.player.age}a)
                              </Text>
                              <Text style={styles.metaTxt}>
                                {found.clubName} · OVR {found.player.ovr} · Pot.{' '}
                                {fp.estPotMin}–{fp.estPotMax}
                              </Text>
                            </View>
                            {fp.clubId === 'free-agent' ? (
                              <Pressable
                                onPress={() => onSignFreeAgent(found.player)}
                                style={styles.buyBtn}
                              >
                                <Text style={styles.buyBtnTxt}>Assinar</Text>
                              </Pressable>
                            ) : (
                              <Pressable
                                onPress={() =>
                                  setNegotiating({
                                    player: found.player,
                                    clubId: fp.clubId,
                                    clubName: found.clubName,
                                  })
                                }
                                style={styles.buyBtn}
                              >
                                <Text style={styles.buyBtnTxt}>Negociar</Text>
                              </Pressable>
                            )}
                          </View>
                        );
                      })}
                  </View>
                ))
              )}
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
                Olheiros melhores investigam mais jogadores ao mesmo tempo, mais
                rápido e com faixa de potencial muito mais precisa.
              </Text>
              {season.availableScouts.map((sc) => {
                const canAfford = season.budget >= sc.hireCost;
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
                        <Text style={styles.metaTxt}>
                          {sc.maxConcurrent} simult. · {sc.roundsToScout}r · ±
                          {sc.potentialSpread} pot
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
        <ScrollView
          style={styles.list}
          contentContainerStyle={{ gap: 10, paddingBottom: 14 }}
          showsVerticalScrollIndicator={false}
        >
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
                      {off.fromClubName} · {off.isLoan ? 'Empréstimo até o fim da temporada · Salário integral pelo destino' : 'Compra'} · {' '}
                      <Text style={{ color: '#5CE1B8', fontWeight: 'bold' }}>
                        {formatMoneyBRL(off.amount)}
                      </Text>
                      {off.installments > 1
                        ? ` em ${off.installments}× parcelas`
                        : ' à vista'}
                    </Text>
                  </View>
                  <View style={styles.offerActions}>
                    <Pressable
                      onPress={() => onRespondIncomingOffer(off, 'accept')}
                      style={styles.buyBtn}
                    >
                      <Text style={styles.buyBtnTxt}>Aceitar</Text>
                    </Pressable>
                    {!off.isLoan && !off.countered && (
                      <Pressable
                        onPress={() => onRespondIncomingOffer(off, 'counter')}
                        style={styles.scoutBtn}
                      >
                        <Text style={styles.scoutBtnTxt}>+15%</Text>
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => onRespondIncomingOffer(off, 'reject')}
                      style={styles.rejectBtn}
                    >
                      <Text style={styles.rejectBtnTxt}>Recusar</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>

          {season.activeLoans.length > 0 && (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionKicker}>
                EMPRÉSTIMOS ATIVOS ({season.activeLoans.length})
              </Text>
              {season.activeLoans.map((loan) => (
                <View key={loan.id} style={styles.offerCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.nameTxt}>{loan.playerName}</Text>
                    <Text style={styles.metaTxt}>
                      {loan.fromClubId===userTeam.id ? 'Emprestado ao '+getTeamById(loan.toClubId).name : 'Emprestado pelo '+loan.fromClubName}
                      {loan.buyOptionFee
                        ? ` · Opção de compra: ${formatMoneyBRL(loan.buyOptionFee)}`
                        : ' · Sem opção de compra'}
                    </Text>
                  </View>
                  {loan.toClubId===userTeam.id && loan.buyOptionFee && (
                    <Pressable
                      onPress={() => onExerciseLoanOption(loan)}
                      style={styles.buyBtn}
                    >
                      <Text style={styles.buyBtnTxt}>
                        Comprar ({formatMoneyBRL(loan.buyOptionFee)})
                      </Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}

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
        </ScrollView>
      )}

      {/* ABA 4: JOGADORES LIVRES (SEM CONTRATO) */}
      {subTab === 'livres' && (
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {season.freeAgents.length === 0 ? (
            <Text style={styles.empty}>
              Nenhum jogador livre disponível nesta temporada.
            </Text>
          ) : (
            (initialPlayerId ? [...season.freeAgents].sort((a,b)=>
              Number(b.id===initialPlayerId)-Number(a.id===initialPlayerId)) : season.freeAgents).map((fa) => {
              const rep = season.scoutReports[fa.id];
              const isKnown = isPlayerScouted(fa, season.scoutReports);
              const isScouting = Boolean(rep && !rep.completed);

              return (
                <View key={fa.id} style={styles.row}>
                  <View style={styles.posBadge}>
                    <Text style={styles.posTxt}>{fa.position}</Text>
                  </View>
                  <View style={styles.infoCol}>
                    <Text style={styles.nameTxt} numberOfLines={1}>
                      {fa.name}
                    </Text>
                    <Text style={styles.metaTxt}>
                      Sem clube · {fa.age} anos · {fa.nationality}
                      {rep?.completed
                        ? ` · Pot. ${rep.estPotMin}–${rep.estPotMax}`
                        : ''}
                    </Text>
                  </View>
                  <View style={styles.ovrBox}>
                    <Text
                      style={[
                        styles.ovrTxt,
                        !isKnown && { color: '#64748B' },
                      ]}
                    >
                      {isKnown ? fa.ovr : '??'}
                    </Text>
                  </View>
                  <Text style={[styles.feeTxt, { color: '#5CE1B8' }]}>
                    Grátis
                  </Text>
                  {!isKnown ? (
                    <Pressable
                      disabled={isScouting}
                      onPress={() => handleRequestScout(fa)}
                      style={[
                        styles.scoutBtn,
                        isScouting && styles.scoutBtnPending,
                      ]}
                    >
                      <Text style={styles.scoutBtnTxt}>
                        {isScouting ? `${rep.roundsLeft}r...` : 'Observar'}
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => onSignFreeAgent(fa)}
                      style={styles.buyBtn}
                    >
                      <Text style={styles.buyBtnTxt}>Assinar</Text>
                    </Pressable>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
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
                    {tr.id.startsWith('tr-ai-') ? 'LIGA' : tr.type === 'buy' ? 'COMPRA' : 'VENDA'}
                  </Text>
                </View>
                <View style={styles.infoCol}>
                  <Text style={styles.nameTxt} numberOfLines={1}>
                    {tr.playerName} ({tr.position} · OVR {tr.ovr})
                  </Text>
                  <Text style={styles.metaTxt}>
                    Rodada {tr.round} · {tr.otherClubName}
                    {tr.buyerId && tr.id.startsWith('tr-ai-') ? ' → ' + getTeamById(tr.buyerId).name : ''}
                  </Text>
                </View>
                <Text style={styles.feeTxt}>{formatMoneyBRL(tr.fee)}</Text>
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
          <View style={styles.modalCard}>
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
              {assignmentScout?.roundsToScout} rodada(s).
              {assignmentScout && assignmentScout.level <= 3
                ? ' (Olheiro ≤1.5★ pode incluir atletas com faixa imprecisa)'
                : ''}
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
          </View>
        </View>
      </Modal>

      {/* Modal de Negociação */}
      {negotiating && <NegotiationModal
        key={negotiating.player.id}
        buyerId={userTeam.id}
        visible={Boolean(negotiating)}
        player={negotiating?.player ?? null}
        fromClubId={negotiating?.clubId ?? ''}
        fromClubName={negotiating?.clubName ?? ''}
        sellerRoster={
          negotiating ? season.clubRosters[negotiating.clubId] ?? [] : []
        }
        budget={season.budget}
        windowOpen={windowStatus.isOpen}
        onDealClosed={onDealClosed}
        onClose={() => setNegotiating(null)}
      />}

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
  budgetPill: {
    backgroundColor: '#162436',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 4,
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
    fontSize: 13.5,
  },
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
  searchCard: {
    backgroundColor: '#131F30',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 10,
    gap: 8,
  },
  searchTopRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#0C1524',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: '#F8FAFC',
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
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
  emptyPrompt: {
    flex: 1,
    backgroundColor: '#131F30',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 6,
  },
  emptyPromptTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  emptyPromptSub: {
    color: '#94A3B8',
    fontFamily: 'Outfit_400Regular',
    fontSize: 11.5,
    textAlign: 'center',
    maxWidth: 420,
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
  posBadge: {
    width: 36,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 4,
    paddingVertical: 2,
  },
  posTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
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
  ovrBox: { width: 32, alignItems: 'center' },
  ovrTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13,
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
  scoutBtnPending: {
    opacity: 0.6,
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
  foundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: 6,
    marginTop: 4,
  },
  foundName: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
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
