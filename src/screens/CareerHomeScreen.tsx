import { acceptOutgoingLoan, toggleListing, releasePlayer, fitsPayroll, sign, renew, reais, suggestedYears, salaryAsk } from '../engine/contracts';
import { legacyCupRoster } from '../engine/divisions';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Team } from '../types/game';
import { MatchState, TeamLineupConfig } from '../types/match';
import { resolveLineup } from '../engine/lineup';
import {
  advanceOneDay,
  AI_CLUB_STYLES,
  prepareMatchDay,
  completeCurrentRound,
  completePendingCupMatch,
  ensureSeasonExtras,
  formatDateIsoFull,
  formatDateIsoShort,
  getCurrentUserFixture,
  hasReachedDateTarget,
  getDaysUntilNextMatch,
  getInterleavedUpcomingSchedule,
  getNextMatchDateIso,
  getTeamById,
  getTopScorers,
  isMatchDay,
  SeasonState,
  startNextSeason, movementLabel,
} from '../engine/seasonEngine';
import {
  computePlayerMarketValue,
  FACILITY_UPGRADE_COSTS,
  formatFacilityStars,
  formatMoneyBRL,
  RosterPlayer,
  TrainingFocus,
  TrainingIntensity,
} from '../engine/marketEngine';
import {
  acceptsCounter,
  computeScoutedPotentialRange,
  IncomingOffer,
  LoanRecord,
  Scout,
  ScoutAssignment,
} from '../engine/transferMarketEngine';
import { ClosedDealPayload } from '../components/NegotiationModal';
import { getUserCupMatch, isFirstLeg } from '../engine/cupEngine';
import { StoredCareer } from '../storage/careerStorage';
import { TeamCrest } from '../components/TeamCrest';
import { TacticsView } from '../components/TacticsView';
import { MatchView } from '../components/MatchView';
import { SquadView } from '../components/SquadView';
import { MarketView } from '../components/MarketView';
import { LeagueView } from '../components/LeagueView';
import { TrainingView } from '../components/TrainingView';
import { CalendarView, CalendarSimTarget } from '../components/CalendarView';
import { BoardView } from '../components/BoardView';
import { YouthAcademyView } from '../components/YouthAcademyView';
import { TrophyRoomView } from '../components/TrophyRoomView';
import { PriorityNotices } from '../components/PriorityNotices';
import { buildBoardStory, buildTransferStory, markRead, marketNews, NewsDestination, priorityAlerts, PriorityAlert } from '../engine/news';
import { NewsView } from '../components/NewsModal';
import { OpponentScoutModal } from '../components/OpponentScoutModal';
import { SeasonSummaryView } from '../components/SeasonSummaryModal';
import { CardIcon, MedicalIcon, NewsIcon, TrophyIcon } from '../components/Icons';

interface CareerHomeScreenProps {
  team: Team;
  career: StoredCareer;
  onCareerUpdated: (updated: StoredCareer) => void;
  saveState: 'Salvo'|'Salvando…'|'Não salvo';
  retrySave: () => void;
  onBackToMenu: () => void;
}

type SidebarTab =
  | 'central'
  | 'noticias'
  | 'tatica'
  | 'elenco'
  | 'calendario'
  | 'treino'
  | 'base'
  | 'tabela'
  | 'diretoria'
  | 'trofeus'
  | 'mercado'
  | 'resumo'
  | 'partida';

const TEXTURE_SOURCE = require('../../assets/textures/bg-texture.jpg');

export function CareerHomeScreen({
  team,
  career,
  onCareerUpdated: updateCareer,
  onBackToMenu,saveState,retrySave,
}: CareerHomeScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<SidebarTab>('central');
  const [selectedNews,setSelectedNews] = useState<string>();
  const [marketPlayerId,setMarketPlayerId] = useState<string>();
  const [marketTab,setMarketTab] = useState<'buscar'|'propostas'|'olheiros'|'historico'>('buscar');
  const [scoutModalOpen, setScoutModalOpen] = useState(false);
  const [pausedTarget,setPausedTarget] = useState<CalendarSimTarget|null>(null);
  const [simTarget, setSimTarget] = useState<CalendarSimTarget | null>(null);

  const season = useMemo(() => ensureSeasonExtras(career.season), [career.season]);
  const save = career.save;
  const userRoster = season.clubRosters[team.id];

  const syncedLineup = useMemo(
    () => resolveLineup(season, career.lineup, false),
    [season, career.lineup]
  );
  const matchDay = useMemo(
    () => activeTab === 'partida' ? prepareMatchDay(season) : season,
    [activeTab, season]
  );
  const matchLineup = useMemo(
    () => resolveLineup(matchDay, syncedLineup),
    [matchDay, syncedLineup]
  );
  const onCareerUpdated = useCallback((updated: StoredCareer) => {
    const current = ensureSeasonExtras(updated.season);
    updateCareer({
      ...updated,
      season: current,
      lineup: resolveLineup(current, updated.lineup, false),
    });
  }, [updateCareer]);

  const careerRef = useRef(career);
  React.useLayoutEffect(() => { careerRef.current = career; }, [career]);

  const handleLineupChange = useCallback(
    (nextLineup: TeamLineupConfig) => {
      onCareerUpdated({
        ...careerRef.current,
        lineup: nextLineup,
      });
    },
    [onCareerUpdated]
  );

  const handleConfirmTactics = useCallback(
    (confirmed: TeamLineupConfig) => {
      onCareerUpdated({
        ...careerRef.current,
        lineup: confirmed,
      });
      if (isMatchDay(season) && (!season.isFinished || Boolean(season.pendingCupStage))) {
        setActiveTab('partida');
      }
    },
    [onCareerUpdated, season]
  );

  const isCupMatchNext = Boolean(season.pendingCupStage);
  const currentCupMatch = useMemo(
    () => (isCupMatchNext ? getUserCupMatch(season.cup, team.id) : undefined),
    [isCupMatchNext, season.cup, team.id]
  );
  const currentFixture = useMemo(() => getCurrentUserFixture(season), [season]);

  const opponentTeam = useMemo<Team>(() => {
    if (currentCupMatch) {
      const oppId =
        currentCupMatch.homeTeamId === team.id
          ? currentCupMatch.awayTeamId
          : currentCupMatch.homeTeamId;
      return getTeamById(oppId);
    }
    if (!currentFixture) return getTeamById(team.id);
    const oppId =
      currentFixture.homeTeamId === team.id
        ? currentFixture.awayTeamId
        : currentFixture.homeTeamId;
    return getTeamById(oppId);
  }, [currentCupMatch, currentFixture, team.id]);

  const isUserHome = currentCupMatch
    ? currentCupMatch.homeTeamId === team.id
    : currentFixture?.homeTeamId === team.id;

  const matchStadium = currentCupMatch
    ? getTeamById(currentCupMatch.homeTeamId).stadium ?? 'Estádio'
    : currentFixture
    ? getTeamById(currentFixture.homeTeamId).stadium ?? 'Estádio'
    : team.stadium ?? 'Estádio';

  const upcomingSchedule = useMemo(
    () => getInterleavedUpcomingSchedule(season, 5),
    [season]
  );

  const topScorers = useMemo(() => getTopScorers(season, 4), [season]);

  const formSummary = useMemo(() => {
    const wins = season.userRecentForm.filter((m) => m.result === 'V').length;
    const draws = season.userRecentForm.filter((m) => m.result === 'E').length;
    const losses = season.userRecentForm.filter((m) => m.result === 'D').length;
    return { wins, draws, losses };
  }, [season.userRecentForm]);

  const handleMatchFinished = useCallback(
    (
      finalState: MatchState,
      finalStamina: Record<string, number>,
      injuredIds: string[],
      penalties?: { home: number; away: number },
      userRatings?: { playerId: string; playerName: string; rating: number }[]
    ) => {
      if (season.pendingCupStage) {
        const { nextSeason, userPrize, summary } = completePendingCupMatch(
          matchDay,
          finalState,
          finalStamina,
          injuredIds,
          penalties,
          userRatings
        );
        onCareerUpdated({
          ...careerRef.current,
          season: nextSeason,
          lineup: syncedLineup,
        });
        setActiveTab('central');
        if (summary) {
          const prizeTxt = isFirstLeg(season.pendingCupStage) ? '\nClassificação decidida no jogo de volta.' :
            userPrize > 0
              ? `\nClassificado! Premiação: +${formatMoneyBRL(userPrize)}.`
              : '\nEliminado da Copa do Brasil.';
          Alert.alert(`Copa do Brasil · ${season.pendingCupStage}`, `${summary}${prizeTxt}`);
        }
        return;
      }

      const nextSeason = completeCurrentRound(
        matchDay,
        finalState,
        finalStamina,
        injuredIds,
        userRatings
      );
      onCareerUpdated({
        ...careerRef.current,
        season: nextSeason,
        lineup: syncedLineup,
      });
      setActiveTab('central');
    },
    [onCareerUpdated, season, matchDay, syncedLineup]
  );

  const handleStartNextSeason = useCallback(() => {
    const nextSeason = startNextSeason(season);
    onCareerUpdated({
      ...careerRef.current,
      save: {
        ...careerRef.current.save,
        seasonYear: nextSeason.year,
        leagueName: nextSeason.leagueName,
      },
      season: nextSeason,
      lineup: syncedLineup,
    });
    setActiveTab('central');
  }, [onCareerUpdated, season, syncedLineup]);

  const handleDealClosed = useCallback(
    (deal: ClosedDealPayload) => {
      const source = season.clubRosters[deal.fromClubId] ?? [];
      if (season.activeLoans.some(l=>l.playerId===deal.player.id) || !source.some(p => p.id === deal.player.id) || userRoster.some(p => p.id === deal.player.id)) {
        Alert.alert('O jogador já não está disponível neste clube.');
        return false;
      }
      const fromRoster = source.filter(
        (p) => p.id !== deal.player.id
      );
      if (fromRoster.length < 18 || !fromRoster.some(p => p.isGoalkeeper)) {
        Alert.alert('O clube precisa manter 18 jogadores e pelo menos um goleiro.');
        return false;
      }
      const signed = deal.isLoan ? deal.player : sign(deal.player,team.id,userRoster,season.currentDateIso,deal.years,deal.salary);
      if (!fitsPayroll(season,team.id,signed)) {
        Alert.alert('Limite da folha salarial atingido');
        return false;
      }
      const nextUserRoster = [...userRoster, signed].sort(
        (a, b) => b.ovr - a.ovr
      );

      const nextInstallments = [...season.installments];
      if (deal.installments > 1) {
        nextInstallments.push({
          id: `inst-pay-${deal.player.id}-${Date.now()}`,
          type: 'pay',
          playerName: deal.player.name,
          otherClubName: deal.fromClubName,
          amountPerInstallment: deal.upfrontAmount,
          remainingCount: deal.installments - 1,
          nextDueRound: season.currentRound + 6,
        });
      }

      const nextLoans = [...season.activeLoans];
      if (deal.isLoan) {
        nextLoans.push({
          id: `loan-${deal.player.id}-${Date.now()}`,
          playerId: deal.player.id,
          playerName: deal.player.name,
          fromClubId: deal.fromClubId,
          fromClubName: deal.fromClubName,
          toClubId: team.id,
          buyOptionFee: deal.buyOptionFee,
          seasonYear: season.year,
        });
      }

      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          budget: Math.round((season.budget - deal.upfrontAmount) * 10) / 10,
          clubRosters: {
            ...season.clubRosters,
            [deal.fromClubId]: fromRoster,
            [team.id]: nextUserRoster,
          },
          aiBudgets: {
            ...season.aiBudgets,
            [deal.fromClubId]: season.aiBudgets[deal.fromClubId] + deal.totalAmount,
          },
          newsFeed:(() => {
            const story = buildTransferStory({
              kind: deal.isLoan ? 'user_loan_in' : 'user_buy',
              playerName: deal.player.name,
              position: deal.player.position,
              age: deal.player.age,
              ovr: deal.player.ovr,
              buyerName: team.name,
              buyerId: team.id,
              sellerName: deal.fromClubName,
              sellerId: deal.fromClubId,
              fee: deal.totalAmount,
              installments: deal.installments,
              round: season.currentRound,
            });
            return marketNews(season, story.title, story.body, 'historico', story);
          })(),
          activeLoans: nextLoans,
          installments: nextInstallments,
          transfers: [
            {
              id: `tr-buy-${Date.now()}`,
              round: season.currentRound,
              type: 'buy' as const,
              playerId: deal.player.id, buyerId: team.id, sellerId: deal.fromClubId,
              playerName: deal.isLoan
                ? `${deal.player.name} (Emp.)`
                : deal.player.name,
              position: deal.player.position,
              ovr: deal.player.ovr,
              otherClubName: deal.fromClubName,
              fee: deal.totalAmount,
            },
            ...season.transfers,
          ],
        },
        lineup: syncedLineup,
      });
      return true;
    },
    [onCareerUpdated, season, syncedLineup, team.id, userRoster]
  );

  const handleSignFreeAgent = useCallback(
    (player: RosterPlayer) => {
      if (!season.freeAgents.some(p=>p.id===player.id) || userRoster.some(p=>p.id===player.id)) return;
      const signed=sign(player,team.id,userRoster,season.currentDateIso);
      if (!fitsPayroll(season,team.id,signed)) return Alert.alert('Limite da folha salarial atingido');
      Alert.alert('Contrato de ' + player.name,
        suggestedYears(player)+' ano(s) · '+reais(salaryAsk(player))+'/mês', [
        {text:'Cancelar',style:'cancel'},
        {text:'Contratar',onPress:()=>{
          const nextFree = season.freeAgents.filter((p) => p.id !== player.id);
          const nextUserRoster = [...userRoster, signed].sort(
            (a, b) => b.ovr - a.ovr
          );
          onCareerUpdated({
            ...careerRef.current,
            season: {
              ...season,
              newsFeed:(() => {
                const story = buildTransferStory({
                  kind: 'free_agent',
                  playerName: player.name,
                  position: player.position,
                  age: player.age,
                  ovr: player.ovr,
                  buyerName: team.name,
                  buyerId: team.id,
                  fee: 0,
                  contractYears: suggestedYears(player),
                  monthlySalary: signed.contract?.monthly,
                  round: season.currentRound,
                });
                return marketNews(season, story.title, story.body, 'historico', story);
              })(),
              freeAgents: nextFree,
              clubRosters: {
                ...season.clubRosters,
                [team.id]: nextUserRoster,
              },
              transfers: [
                {
                  id: `tr-free-${Date.now()}`,
                  round: season.currentRound,
                  type: 'buy' as const,
                  playerName: `${player.name} (Livre)`,
                  position: player.position,
                  ovr: player.ovr,
                  otherClubName: 'Sem Clube',
                  fee: 0,
                },
                ...season.transfers,
              ],
            },
            lineup: syncedLineup,
          });
          Alert.alert(
            'Contrato assinado!',
            `${player.name} assinou com o ${team.name} e já está disponível na aba Táticas.`
          );
        }},
      ]);
    },
    [onCareerUpdated, season, syncedLineup, team.id, team.name, userRoster]
  );

  const handleStartScoutPlayer = useCallback(
    (player: RosterPlayer, scoutId: string) => {
      const scout = season.hiredScouts.find((s) => s.id === scoutId);
      if (!scout) return;
      const range = computeScoutedPotentialRange(player, scout.level);
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          scoutReports: {
            ...season.scoutReports,
            [player.id]: {
              playerId: player.id,
              scoutId: scout.id,
              scoutName: scout.name,
              scoutLevel: scout.level,
              roundsLeft: scout.roundsToScout,
              completed: false,
              estPotMin: range.min,
              estPotMax: range.max,
              knownOvr: player.ovr,
              knownValue: computePlayerMarketValue(player),
            },
          },
        },
      });
    },
    [onCareerUpdated, season]
  );

  const handleHireScout = useCallback(
    (scout: Scout) => {
      if (season.budget < scout.hireCost) return;
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          budget: Math.round((season.budget - scout.hireCost) * 10) / 10,
          hiredScouts: [...season.hiredScouts, scout],
          availableScouts: season.availableScouts.filter(
            (s) => s.id !== scout.id
          ),
        },
      });
      Alert.alert(
        'Olheiro contratado!',
        `${scout.name} (${formatFacilityStars(scout.level)}★) agora integra sua equipe de scouting.`
      );
    },
    [onCareerUpdated, season]
  );

  const handleCreateAssignment = useCallback(
    (scoutId: string, criteria: ScoutAssignment['criteria']) => {
      const scout = season.hiredScouts.find((s) => s.id === scoutId);
      if (!scout) return;
      const newAsg: ScoutAssignment = {
        id: `asg-${Date.now()}`,
        scoutId: scout.id,
        scoutName: scout.name,
        scoutLevel: scout.level,
        criteria,
        roundsLeft: scout.roundsToScout,
        completed: false,
        foundPlayers: [],
      };
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          scoutAssignments: [newAsg, ...season.scoutAssignments].slice(0, 12),
        },
      });
      Alert.alert(
        'Missão enviada!',
        `${scout.name} entregará o relatório em ${scout.roundsToScout} rodada(s).`
      );
    },
    [onCareerUpdated, season]
  );

  const handleListing = (id:string,loan:boolean) => {
    const next = toggleListing(season,id,loan);
    if (next===season) {
      Alert.alert('Empréstimo indisponível','Renove o contrato para além do fim desta temporada antes de emprestar o jogador.');
      return;
    }
    onCareerUpdated({...careerRef.current,season:next});
  };

  const handleRespondIncomingOffer = useCallback(
    (offer: IncomingOffer, action: 'accept' | 'counter' | 'reject') => {
      if (action === 'reject') {
        onCareerUpdated({
          ...careerRef.current,
          season: {
            ...season,
            incomingOffers: season.incomingOffers.filter(
              (o) => o.id !== offer.id
            ),
          },
        });
        return;
      }

      if (action === 'counter') {
        if (offer.isLoan) return;
        const bumped = Math.round(offer.amount * 1.15 * 10) / 10;
        const player = userRoster.find(p => p.id === offer.playerId);
        if (player && acceptsCounter(season.clubRosters[offer.fromClubId], player, bumped,
          season.aiBudgets[offer.fromClubId])) {
          onCareerUpdated({
            ...careerRef.current,
            season: {
              ...season,
              incomingOffers: season.incomingOffers.map((o) =>
                o.id === offer.id
                  ? { ...o, amount: bumped, countered: true }
                  : o
              ),
            },
          });
          Alert.alert(
            'Contraproposta aceita!',
            `${offer.fromClubName} topou subir para ${formatMoneyBRL(bumped)}! Clique em Aceitar para concluir a venda.`
          );
        } else {
          onCareerUpdated({
            ...careerRef.current,
            season: {
              ...season,
              incomingOffers: season.incomingOffers.filter(
                (o) => o.id !== offer.id
              ),
            },
          });
          Alert.alert(
            'Negociação encerrada',
            `${offer.fromClubName} desistiu após a contraproposta de ${formatMoneyBRL(bumped)}.`
          );
        }
        return;
      }

      // action === 'accept'
      const playerObj = userRoster.find((p) => p.id === offer.playerId);
      if (!playerObj || season.activeLoans.some(l => l.playerId === offer.playerId)) return;
      if (season.aiBudgets[offer.fromClubId] < offer.amount) {
        Alert.alert('O comprador não tem mais orçamento para concluir o negócio.');
        return;
      }
      const owned = userRoster.filter(p => p.id !== offer.playerId &&
        !season.activeLoans.some(l => l.playerId === p.id));
      if (owned.length < 18 || !owned.some(p => p.isGoalkeeper)) {
        Alert.alert('Mantenha 18 jogadores próprios e pelo menos um goleiro.');
        return;
      }
      if (offer.isLoan) {
        const next = acceptOutgoingLoan(season,offer.id,team.name);
        if (next===season) return Alert.alert('Empréstimo indisponível','Confira o contrato e o espaço na folha do outro clube.');
        const loanStory = buildTransferStory({
          kind: 'user_loan_out',
          playerName: offer.playerName,
          position: offer.playerPos,
          age: playerObj.age,
          ovr: offer.playerOvr,
          buyerName: offer.fromClubName,
          buyerId: offer.fromClubId,
          sellerName: team.name,
          sellerId: team.id,
          fee: offer.amount,
          round: season.currentRound,
        });
        onCareerUpdated({...careerRef.current,season:{...next,newsFeed:marketNews(season,loanStory.title,loanStory.body,'propostas',loanStory)}});
        Alert.alert('Empréstimo concluído',offer.playerName+' jogará pelo '+offer.fromClubName+' até o fim da temporada.');
        return;
      }
      const upfront =
        Math.round((offer.amount / offer.installments) * 10) / 10;
      const nextUserRoster = userRoster.filter((p) => p.id !== offer.playerId);
      const signing = sign(playerObj,offer.fromClubId,season.clubRosters[offer.fromClubId],season.currentDateIso);
      if (!fitsPayroll(season,offer.fromClubId,signing)) return Alert.alert('O comprador atingiu o limite salarial.');
      const buyerRoster = [
        ...(season.clubRosters[offer.fromClubId] ?? []),
        signing,
      ].sort((a, b) => b.ovr - a.ovr);

      const nextInstallments = [...season.installments];
      if (offer.installments > 1) {
        nextInstallments.push({
          id: `inst-rec-${offer.playerId}-${Date.now()}`,
          type: 'receive',
          playerName: offer.playerName,
          otherClubName: offer.fromClubName,
          amountPerInstallment: upfront,
          remainingCount: offer.installments - 1,
          nextDueRound: season.currentRound + 6,
        });
      }

      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          aiBudgets: {
            ...season.aiBudgets,
            [offer.fromClubId]: season.aiBudgets[offer.fromClubId] - offer.amount,
          },
          newsFeed:(() => {
            const story = buildTransferStory({
              kind: 'user_sell',
              playerName: offer.playerName,
              position: offer.playerPos,
              age: playerObj.age,
              ovr: offer.playerOvr,
              buyerName: offer.fromClubName,
              buyerId: offer.fromClubId,
              sellerName: team.name,
              sellerId: team.id,
              fee: offer.amount,
              installments: offer.installments,
              round: season.currentRound,
            });
            return marketNews(season, story.title, story.body, 'historico', story);
          })(),
          budget: Math.round((season.budget + upfront) * 10) / 10,
          clubRosters: {
            ...season.clubRosters,
            [team.id]: nextUserRoster,
            [offer.fromClubId]: buyerRoster,
          },
          incomingOffers: season.incomingOffers.filter(
            (o) => o.id !== offer.id
          ),
          transferListedIds: season.transferListedIds.filter(
            (id) => id !== offer.playerId
          ),
          installments: nextInstallments,
          transfers: [
            {
              id: `tr-sell-${Date.now()}`,
              round: season.currentRound,
              type: 'sell' as const,
              playerId: offer.playerId, buyerId: offer.fromClubId, sellerId: team.id,
              playerName: offer.playerName,
              position: offer.playerPos,
              ovr: offer.playerOvr,
              otherClubName: offer.fromClubName,
              fee: offer.amount,
            },
            ...season.transfers,
          ],
        },
        lineup: syncedLineup,
      });
      Alert.alert(
        'Venda concluída!',
        `${offer.playerName} foi vendido para o ${offer.fromClubName} por ${formatMoneyBRL(offer.amount)}.`
      );
    },
    [onCareerUpdated, season, syncedLineup, team.id, team.name, userRoster]
  );

  const handleExerciseLoanOption = useCallback(
    (loan: LoanRecord) => {
      if (!season.activeLoans.some(l => l.id === loan.id) ||
          !userRoster.some(p => p.id === loan.playerId) ||
          loan.toClubId !== team.id || !loan.buyOptionFee) return;
      const signed=sign(userRoster.find(p=>p.id===loan.playerId)!,team.id,userRoster,season.currentDateIso);
      if (!fitsPayroll(season,team.id,signed)) return Alert.alert('Limite da folha salarial atingido');
      const fee = loan.buyOptionFee;
      if (fee > season.budget) {
        Alert.alert(
          'Caixa insuficiente',
          `Você precisa de ${formatMoneyBRL(fee)} para exercer a opção de compra.`
        );
        return;
      }
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          budget: Math.round((season.budget - fee) * 10) / 10,
          aiBudgets: {
            ...season.aiBudgets,
            [loan.fromClubId]: season.aiBudgets[loan.fromClubId] + fee,
          },
          clubRosters:{...season.clubRosters,[team.id]:userRoster.map(p=>p.id===loan.playerId?signed:p)},
          newsFeed:(() => {
            const loanPlayer = userRoster.find((p) => p.id === loan.playerId);
            const story = buildTransferStory({
              kind: 'loan_buyout',
              playerName: loan.playerName,
              position: loanPlayer?.position ?? 'MEI',
              age: loanPlayer?.age,
              ovr: loanPlayer?.ovr,
              buyerName: team.name,
              buyerId: team.id,
              sellerName: loan.fromClubName,
              sellerId: loan.fromClubId,
              fee,
              round: season.currentRound,
            });
            return marketNews(season, story.title, story.body, 'historico', story);
          })(),
          activeLoans: season.activeLoans.filter((l) => l.id !== loan.id),
          transfers: [
            {
              id: `tr-loanbuy-${Date.now()}`,
              round: season.currentRound,
              type: 'buy' as const,
              playerName: `${loan.playerName} (Def.)`,
              position:
                userRoster.find((p) => p.id === loan.playerId)?.position ??
                'MEI',
              ovr:
                userRoster.find((p) => p.id === loan.playerId)?.ovr ?? 78,
              otherClubName: loan.fromClubName,
              fee,
            },
            ...season.transfers,
          ],
        },
      });
      Alert.alert(
        'Compra definitiva!',
        `${loan.playerName} agora pertence em definitivo ao ${team.name}!`
      );
    },
    [onCareerUpdated, season, team.id, team.name, userRoster]
  );

  const handleChangeTrainingFocus = useCallback(
    (focus: TrainingFocus) => {
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          trainingFocus: focus,
        },
      });
    },
    [onCareerUpdated, season]
  );

  const handleChangeTrainingIntensity = useCallback(
    (intensity: TrainingIntensity) => {
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          trainingIntensity: intensity,
        },
      });
    },
    [onCareerUpdated, season]
  );

  const userFacilities = useMemo(() => season.clubFacilities[team.id] ?? {
    trainingCenter: 2,
    youthAcademy: 2,
  }, [season.clubFacilities, team.id]);

  const handleUpgradeFacility = useCallback(
    (kind: 'trainingCenter' | 'youthAcademy') => {
      const curLvl = userFacilities[kind];
      const cost = FACILITY_UPGRADE_COSTS[curLvl];
      if (typeof cost !== 'number' || season.budget < cost || curLvl >= 10) {
        return;
      }
      const nextLvl = curLvl + 1;
      const label =
        kind === 'trainingCenter'
          ? 'Centro de Treinamento'
          : 'Academia de Base';

      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          budget: Math.round((season.budget - cost) * 10) / 10,
          clubFacilities: {
            ...season.clubFacilities,
            [team.id]: {
              ...userFacilities,
              [kind]: nextLvl,
            },
          },
          newsFeed: [
            {
              id: `news-fac-${kind}-${Date.now()}`, date:season.currentDateIso,
              round: season.currentRound,
              category: 'board' as const,
              ...buildBoardStory({
                kind: 'facility',
                label,
                stars: formatFacilityStars(nextLvl),
                level: nextLvl,
                cost,
                clubId: team.id,
              }),
            },
            ...season.newsFeed,
          ].slice(0, 30),
        },
      });
      Alert.alert(
        'Obra concluída!',
        `${label} agora está em ${formatFacilityStars(nextLvl)} estrelas (Nv ${nextLvl}/10).`
      );
    },
    [onCareerUpdated, season, team.id, userFacilities]
  );

  const handlePromoteYouth = useCallback(
    (player: RosterPlayer) => {
      const signed=sign(player,team.id,userRoster,season.currentDateIso);
      if (!fitsPayroll(season,team.id,signed)) return Alert.alert('Limite da folha salarial atingido');
      const nextUserRoster = [...userRoster, signed].sort(
        (a, b) => b.ovr - a.ovr
      );
      const nextYouth = season.youthAcademy.filter((y) => y.id !== player.id);
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          youthAcademy: nextYouth,
          clubRosters: {
            ...season.clubRosters,
            [team.id]: nextUserRoster,
          },
        },
      });
      Alert.alert(
        'Promovido da Base!',
        `${player.name} (${player.position}, ${player.age} anos) agora faz parte do elenco profissional e pode ser relacionado na aba Tática.`
      );
    },
    [onCareerUpdated, season, team.id, userRoster]
  );

  const handleSimulateUntilDate = useCallback((target: CalendarSimTarget) => {
    setPausedTarget(null);
    setSimTarget(target);
    setActiveTab('calendario');
  }, []);

  const handleAdvanceOneDay = useCallback(() => {
    const res = advanceOneDay(season);
    if (res.nextSeason === season) return;
    onCareerUpdated({
      ...careerRef.current,
      season: res.nextSeason,
      lineup: syncedLineup,
    });
  }, [onCareerUpdated, season, syncedLineup]);

  const matchDayNow = isMatchDay(season);
  const daysUntilMatch = getDaysUntilNextMatch(season);
  const nextMatchDateIso = getNextMatchDateIso(season);

  const handleCalendarSimStep = useCallback(
    (nextSeason: SeasonState) => {
      onCareerUpdated({
        ...careerRef.current,
        season: nextSeason,
        lineup: syncedLineup,
      });
    },
    [onCareerUpdated, syncedLineup]
  );

  const hasLineupAlert = useMemo(() => {
    const blocked = new Set([
      ...season.userSuspendedIds,
      ...Object.keys(season.userInjuries),
    ]);
    return syncedLineup.starters.some((p) => blocked.has(p.id));
  }, [season.userSuspendedIds, season.userInjuries, syncedLineup.starters]);

  const dmCount = Object.keys(season.userInjuries).length;

  const isCompact = width < 720;

  const alerts = useMemo(()=>priorityAlerts(season),[season]);
  const unread = season.newsFeed.filter(n=>!n.read).length;
  const readNews = (id?:string) => {
    if (id) setSelectedNews(id);
    const newsFeed = markRead(season.newsFeed,id);
    if (newsFeed!==season.newsFeed) updateCareer({...careerRef.current,season:{...season,newsFeed}});
  };
  const handleSelectTab = (tab: SidebarTab) => {
    if (tab !== 'calendario' && simTarget) {
      if (!hasReachedDateTarget(season, simTarget.targetDateIso)) setPausedTarget(simTarget);
      setSimTarget(null);
    }
    if (tab==='noticias' && activeTab!=='noticias') {
      const first=alerts.map(a=>season.newsFeed.find(n=>n.id===a.newsId && !n.read)).find(Boolean)
        ?? season.newsFeed.find(n=>!n.read) ?? season.newsFeed[0];
      if (first) readNews(first.id);
    }
    if (tab==='mercado') {setMarketTab('buscar');setMarketPlayerId(undefined);}
    if (tab === 'partida' && season.isFinished && !season.pendingCupStage) return;
    setActiveTab(tab);
  };
  const openNewsTarget = (tab:NewsDestination,playerId?:string)=>{
    setMarketPlayerId(playerId);
    if (playerId) {
      setMarketTab('buscar');
      setActiveTab('mercado');
      return;
    }
    if (tab==='propostas' || tab==='olheiros' || tab==='historico') {
      setMarketTab(tab);
      setActiveTab('mercado');
    } else handleSelectTab(tab);
  };

  const reviewAlert = (alert:PriorityAlert) => {
    if (simTarget) {
      if (!hasReachedDateTarget(season,simTarget.targetDateIso)) setPausedTarget(simTarget);
      setSimTarget(null);
    }
    if (alert.newsId) readNews(alert.newsId);
    if (alert.kind==='offer') openNewsTarget('propostas');
    else setActiveTab('noticias');
  };

  const resumeButton = pausedTarget && !hasReachedDateTarget(season,pausedTarget.targetDateIso) && (
    <Pressable accessibilityRole="button" style={styles.resumeCalendar}
      onPress={()=>handleSimulateUntilDate(pausedTarget)}>
      <Text style={styles.resumeLabel}>Retomar simulação até {formatDateIsoShort(pausedTarget.targetDateIso)}  →</Text>
    </Pressable>
  );

  return (
    <View style={styles.root}>
      {/* Textura orgânica bem sutil no fundo escuro */}
      <Image
        source={TEXTURE_SOURCE}
        resizeMode="cover"
        pointerEvents="none"
        style={styles.bgTexture}
      />

      <View style={styles.layout}>
          {/* Barra lateral esquerda (oculta durante a partida para liberar 100% da tela) */}
          {activeTab !== 'partida' && (
          <View
            style={[
              styles.sidebar,
              isCompact && styles.sidebarCompact,
              {
                width: (isCompact ? 124 : 148) + insets.left,
                paddingLeft: Math.max(insets.left, 16),
                paddingTop: Math.max(insets.top, 16),
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={{ flex: 1, minHeight: 0 }}>
              <Text style={styles.brand}>FootSIM</Text>
              <View style={styles.sidebarDivider} />

              <ScrollView showsVerticalScrollIndicator={false}>
                {(
                  [
                    { id: 'central', label: 'Central' },
                    { id: 'mercado', label: 'Mercado' },
                    { id: 'tatica', label: 'Táticas' },
                    { id: 'elenco', label: 'Elenco' },
                    { id: 'noticias', label: 'Notícias' },
                    { id: 'calendario', label: 'Calendário' },
                    { id: 'treino', label: 'Treino' },
                    { id: 'base', label: 'Base' },
                    { id: 'tabela', label: 'Tabela' },
                    { id: 'diretoria', label: 'Diretoria' },
                    { id: 'trofeus', label: 'Troféus' },
                  ] as { id: SidebarTab; label: string }[]
                ).map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => handleSelectTab(item.id)}
                    style={({ pressed }) => [
                      styles.navItem,
                      activeTab === item.id && styles.navItemActive,
                      pressed && styles.navItemPressed,
                    ]}
                  >
                    {activeTab === item.id && (
                      <View style={styles.navActiveBar} />
                    )}
                    <Text
                      style={[
                        styles.navText,
                        activeTab === item.id && styles.navTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                    {item.id === 'tatica' && hasLineupAlert && (
                      <View style={[styles.navDot, { backgroundColor: '#F87171' }]} />
                    )}
                    {item.id === 'elenco' && dmCount > 0 && (
                      <View style={styles.navCountBadge}>
                        <Text style={styles.navCountTxt}>{dmCount}</Text>
                      </View>
                    )}
                    {item.id === 'base' && season.youthAcademy.length > 0 && (
                      <View style={[styles.navDot, { backgroundColor: '#FACC15' }]} />
                    )}
                    {item.id === 'tabela' && Boolean(season.pendingCupStage) && (
                      <View style={[styles.navDot, { backgroundColor: '#FACC15' }]} />
                    )}
                    {item.id === 'noticias' && unread > 0 && (
                      <View style={styles.navCountBadge}><Text style={styles.navCountTxt}>{unread}</Text></View>
                    )}
                    {item.id === 'mercado' && season.incomingOffers.length > 0 && (
                      <View style={styles.navCountBadge}>
                        <Text style={styles.navCountTxt}>
                          {season.incomingOffers.length}
                        </Text>
                      </View>
                    )}
                  </Pressable>
                ))}

                <View style={[styles.sidebarDivider, { marginTop: 8, marginBottom: 8 }]} />

                <Pressable
                  onPress={() =>
                    Alert.alert(
                      'Sair da carreira',
                      'Seu progresso é salvo automaticamente. Voltar ao menu principal?',
                      [
                        { text: 'Cancelar', style: 'cancel' },
                        { text: 'Sair', onPress: onBackToMenu },
                      ]
                    )
                  }
                  style={({ pressed }) => [
                    styles.navItem,
                    pressed && styles.navItemPressed,
                  ]}
                >
                  <Text style={[styles.navText, { color: '#F87171' }]}>Sair</Text>
                </Pressable>
              </ScrollView>
            </View>

            <View>
              <View style={styles.sidebarDivider} />
              <Text style={styles.sidebarLeague}>
                {save.leagueName.toUpperCase()}
              </Text>
              <Text style={styles.sidebarYear}>{save.seasonYear}</Text>
              <Pressable disabled={saveState!=='Não salvo'} onPress={retrySave} hitSlop={5}>
                <Text style={[styles.sidebarLeague,{color:saveState==='Não salvo'?'#FB7185':saveState==='Salvo'?'#5CE1B8':'#94A3B8'}]}>
                  {saveState==='Não salvo'?'Tentar salvar':saveState}
                </Text>
              </Pressable>
            </View>
          </View>
          )}

          {/* Conteúdo principal */}
          {activeTab === 'noticias' ? (
            <View style={[styles.main,styles.mainContent,isCompact && styles.mainContentCompact,{
              paddingRight:Math.max(insets.right,isCompact?16:24),
              paddingTop:Math.max(insets.top,14),paddingBottom:Math.max(insets.bottom,14),
            }]}>
              <NewsView news={season.newsFeed} pending={season.incomingOffers} selectedId={selectedNews}
                onSelect={readNews} onReadAll={()=>readNews()} onGo={openNewsTarget}/>
            </View>
          ) : activeTab === 'tatica' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <TacticsView
                team={team}
                opponentTeam={opponentTeam}
                initialLineup={syncedLineup}
                fullRoster={userRoster}
                suspendedIds={season.userSuspendedIds}
                injuredIds={Object.keys(season.userInjuries)}
                playerCondition={season.playerCondition}
                onOpenScout={() => setScoutModalOpen(true)}
                onLineupChange={handleLineupChange}
                onConfirmTeam={handleConfirmTactics}
                isMatchDay={matchDayNow && (!season.isFinished || Boolean(season.pendingCupStage))}
              />
            </View>
          ) : activeTab === 'elenco' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <SquadView
                wages={season.wages}
                date={season.currentDateIso}
                onRenew={(id,years,salary)=>{
                  const next=renew(season,id,years,salary);
                  if (next===season) return 'invalid';
                  const contract=next.clubRosters[team.id].find(p=>p.id===id)?.contract;
                  onCareerUpdated({...careerRef.current,season:next});
                  return contract?.talk?.response ?? 'accepted';
                }}
                team={team}
                roster={userRoster}
                budget={season.budget}
                playerStats={season.playerStats}
                playerCondition={season.playerCondition}
                yellowCards={season.userYellowCards}
                suspendedIds={season.userSuspendedIds}
                injuries={season.userInjuries}
                transferListedIds={season.transferListedIds}
                loanListedIds={season.loanListedIds}
                onListing={handleListing}
                onRelease={(id,share)=>{
                  const next=releasePlayer(season,id,share);
                  if (next===season) {
                    Alert.alert('Não foi possível rescindir','Confira o saldo e mantenha 18 jogadores próprios, incluindo um goleiro.');
                    return;
                  }
                  onCareerUpdated({...careerRef.current,season:next});
                }}
              />
            </View>
          ) : activeTab === 'mercado' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <MarketView initialTab={marketTab} initialPlayerId={marketPlayerId}
                userTeam={team}
                season={season}
                onDealClosed={handleDealClosed}
                onSignFreeAgent={handleSignFreeAgent}
                onStartScoutPlayer={handleStartScoutPlayer}
                onHireScout={handleHireScout}
                onCreateAssignment={handleCreateAssignment}
                onRespondIncomingOffer={handleRespondIncomingOffer}
                onExerciseLoanOption={handleExerciseLoanOption}
              />
            </View>
          ) : activeTab === 'tabela' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <LeagueView
                season={season}
                userTeamId={team.id}
                onGoToCupMatch={() => handleSelectTab('partida')}
              />
            </View>
          ) : activeTab === 'resumo' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <SeasonSummaryView
                team={team}
                season={season}
                onBack={() => setActiveTab('central')}
                onStartNextSeason={handleStartNextSeason}
              />
            </View>
          ) : activeTab === 'calendario' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              {resumeButton}
              <CalendarView
                team={team}
                season={season}
                userLineup={syncedLineup}
                simTarget={simTarget}
                onGoToMatch={() => handleSelectTab('tatica')}
                onAdvanceOneDay={handleAdvanceOneDay}
                onSimulateUntilDate={handleSimulateUntilDate}
                onSeasonStep={handleCalendarSimStep}
                onReviewAlert={reviewAlert}
                onStopSimulation={(keepTarget) => {
                  if (keepTarget && simTarget && !hasReachedDateTarget(season, simTarget.targetDateIso)) {
                    setPausedTarget(simTarget);
                  }
                  setSimTarget(null);
                }}
              />
            </View>
          ) : activeTab === 'treino' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <TrainingView
                roster={userRoster}
                trainingCenterLevel={userFacilities.trainingCenter}
                budget={season.budget}
                playerCondition={season.playerCondition}
                injuries={season.userInjuries}
                nextRestDays={season.nextRestDays}
                trainingFocus={season.trainingFocus}
                trainingIntensity={season.trainingIntensity}
                trainingLogs={season.trainingLogs}
                onChangeTrainingFocus={handleChangeTrainingFocus}
                onChangeTrainingIntensity={handleChangeTrainingIntensity}
                onUpgradeTrainingCenter={() =>
                  handleUpgradeFacility('trainingCenter')
                }
              />
            </View>
          ) : activeTab === 'base' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <YouthAcademyView
                team={team}
                year={season.year}
                academyLevel={userFacilities.youthAcademy}
                budget={season.budget}
                youthAcademy={season.youthAcademy}
                onPromoteYouth={handlePromoteYouth}
                onUpgradeAcademy={() => handleUpgradeFacility('youthAcademy')}
              />
            </View>
          ) : activeTab === 'diretoria' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <BoardView team={team} season={season} />
            </View>
          ) : activeTab === 'trofeus' ? (
            <View
              style={[
                styles.main,
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              <TrophyRoomView team={team} season={season} />
            </View>
          ) : activeTab === 'partida' ? (
            <View
              style={[
                styles.main,
                {
                  paddingLeft: Math.max(insets.left, 12),
                  paddingRight: Math.max(insets.right, 12),
                  paddingTop: Math.max(insets.top, 10),
                  paddingBottom: Math.max(insets.bottom, 10),
                },
              ]}
            >
              <MatchView
                key={season.pendingCupStage ?? season.currentRound}
                homeTeam={isUserHome ? team : opponentTeam}
                awayTeam={isUserHome ? opponentTeam : team}
                userSide={isUserHome ? 'home' : 'away'}
                stadium={matchStadium}
                round={season.currentRound}
                homeLineup={matchLineup}
                opponentRoster={matchDay.clubRosters[opponentTeam.id] ?? legacyCupRoster(opponentTeam.id, season.year)}
                initialStamina={matchDay.playerCondition}
                opponentStyle={AI_CLUB_STYLES[opponentTeam.id]}
                homeMorale={season.teamMorale}
                opponentMorale={season.aiMorale?.[opponentTeam.id]}
                isKnockout={isCupMatchNext}
                firstLeg={isFirstLeg(season.pendingCupStage ?? '')}
                carry={currentCupMatch?.carry}
                knockoutStageLabel={season.pendingCupStage ?? undefined}
                onExitMatch={() => setActiveTab('central')}
                onMatchFinished={handleMatchFinished}
              />
            </View>
          ) : (
            <ScrollView
              style={styles.main}
              contentContainerStyle={[
                styles.mainContent,
                isCompact && styles.mainContentCompact,
                {
                  paddingRight: Math.max(insets.right, isCompact ? 16 : 24),
                  paddingTop: Math.max(insets.top, 14),
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
              showsVerticalScrollIndicator={false}
            >
            {/* Cabeçalho */}
            <View style={styles.header}>
              <View style={styles.clubHeader}>
                <View style={styles.miniCrestWrap}>
                  <TeamCrest team={team} size={26} />
                </View>
                <Text style={styles.clubTitle} numberOfLines={1}>
                  {team.name}
                </Text>
              </View>
              <View style={styles.headerRightRow}>
                <Pressable
                  onPress={() => handleSelectTab('noticias')}
                  style={({ pressed }) => [
                    styles.newsBtn,
                    pressed && styles.navItemPressed,
                  ]}
                >
                  <NewsIcon size={14} color="#5CE1B8" />
                  <Text style={styles.newsBtnTxt}>
                    Notícias{unread ? ' ('+unread+')' : ''}
                  </Text>
                </Pressable>
                <Text style={styles.dateLabel}>
                  {formatDateIsoFull(season.currentDateIso)}
                </Text>
              </View>
            </View>

            <PriorityNotices compact alerts={alerts} onReview={reviewAlert}/>
            {resumeButton}

            {/* Linha superior: Próximo Jogo + Classificação real dos 20 clubes */}
            <View style={styles.topRow}>
              <View style={styles.leftColumn}>
                <View style={styles.nextMatchCard}>
                  {season.isFinished ? (
                    <>
                      <View>
                        <Text style={styles.cardKicker}>
                          {season.year} · {movementLabel(season)}
                        </Text>
                        <Text style={styles.matchHomeTeam} numberOfLines={1}>
                          Campeão: {season.standings[0]?.clubName}
                        </Text>
                        <Text style={styles.matchMeta}>
                          Sua posição final:{' '}
                          {season.standings.findIndex((s) => s.clubId === team.id) + 1}º
                          lugar ({season.standings.find((s) => s.clubId === team.id)?.points ?? 0} pts)
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => setActiveTab('resumo')}
                        style={({ pressed }) => [
                          styles.ctaButton,
                          pressed && styles.ctaButtonPressed,
                        ]}
                      >
                        <Text style={styles.ctaButtonText}>
                          Resumo da Temporada {season.year}
                        </Text>
                        <Text style={styles.ctaButtonArrow}>→</Text>
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <View>
                        <View style={styles.kickerRow}>
                          {isCupMatchNext && (
                            <TrophyIcon size={12} color="#FACC15" />
                          )}
                          <Text style={styles.cardKicker}>
                            {isCupMatchNext
                              ? `COPA DO BRASIL   /   ${season.pendingCupStage?.toUpperCase()} (MATA-MATA)`
                              : season.currentRound > 38 ? 'PLAYOFF DE ACESSO · ' + (season.currentRound === 39 ? 'IDA' : 'VOLTA') : `PRÓXIMO JOGO   /   RODADA ${season.currentRound} DE 38`}
                          </Text>
                        </View>

                        <Text style={styles.matchHomeTeam} numberOfLines={1}>
                          {team.name}
                        </Text>
                        <Text style={styles.matchAwayTeam} numberOfLines={1}>
                          × {opponentTeam.name}
                        </Text>

                        <Text style={styles.matchMeta}>
                          {isUserHome ? 'Casa' : 'Fora'} · {matchStadium} ·{' '}
                          {matchDayNow
                            ? 'DIA DE JOGO'
                            : `${nextMatchDateIso ? formatDateIsoShort(nextMatchDateIso) : ''} (em ${daysUntilMatch}d)`}
                        </Text>

                        {season.userSuspendedIds.length > 0 && (
                          <View style={styles.hintRow}>
                            <CardIcon size={12} color="#F87171" />
                            <Text style={styles.suspendedHint}>
                              {season.userSuspendedIds.length} jogador(es) suspenso(s) nesta rodada
                            </Text>
                          </View>
                        )}

                        {dmCount > 0 && (
                          <View style={styles.hintRow}>
                            <MedicalIcon size={12} color="#FB923C" />
                            <Text style={styles.dmHint}>
                              {dmCount} jogador(es) no DM
                            </Text>
                          </View>
                        )}
                      </View>

                      {matchDayNow ? (
                        <Pressable
                          onPress={() => handleSelectTab('tatica')}
                          style={({ pressed }) => [
                            styles.ctaButton,
                            pressed && styles.ctaButtonPressed,
                          ]}
                        >
                          <Text style={styles.ctaButtonText}>
                            Dia de Jogo · Preparar equipe
                          </Text>
                          <Text style={styles.ctaButtonArrow}>→</Text>
                        </Pressable>
                      ) : (
                        <View style={styles.daySimBtnRow}>
                          <Pressable
                            onPress={handleAdvanceOneDay}
                            style={({ pressed }) => [
                              styles.dayStepBtn,
                              pressed && styles.ctaButtonPressed,
                            ]}
                          >
                            <Text style={styles.dayStepBtnTxt}>+1 Dia</Text>
                          </Pressable>

                          {nextMatchDateIso && daysUntilMatch > 1 && (
                            <Pressable
                              onPress={() =>
                                handleSimulateUntilDate({
                                  targetDateIso: nextMatchDateIso,
                                  title: `Até Dia de Jogo (${formatDateIsoShort(nextMatchDateIso)})`,
                                })
                              }
                              style={({ pressed }) => [
                                styles.daySkipBtn,
                                pressed && styles.ctaButtonPressed,
                              ]}
                            >
                              <Text style={styles.daySkipBtnTxt}>
                                Até o jogo ({daysUntilMatch}d)
                              </Text>
                            </Pressable>
                          )}

                          <Pressable
                            onPress={() => handleSelectTab('tatica')}
                            style={({ pressed }) => [
                              styles.dayPrepBtn,
                              pressed && styles.ctaButtonPressed,
                            ]}
                          >
                            <Text style={styles.dayPrepBtnTxt}>Tática →</Text>
                          </Pressable>
                        </View>
                      )}
                    </>
                  )}
                </View>
              </View>

              <View style={styles.rightColumn}>
                <View style={styles.standingsSection}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Classificação</Text>
                    <Text style={styles.seriesBadge}>{season.leagueName.toUpperCase()} · {season.year}</Text>
                  </View>

                  <View style={styles.tableHeader}>
                    <Text style={[styles.th, styles.colPos]}>#</Text>
                    <Text style={[styles.th, styles.colClub]}>CLUBE</Text>
                    <Text style={[styles.th, styles.colNum]}>J</Text>
                    <Text style={[styles.th, styles.colNum]}>SG</Text>
                    <Text style={[styles.th, styles.colPts]}>PTS</Text>
                  </View>

                  <ScrollView
                    style={styles.standingsScroll}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                  >
                    {season.standings.map((row, idx) => {
                      const pos = idx + 1;
                      const isUserClub = row.clubId === team.id;
                      const isG4 = pos <= (season.leagueName === 'Série B' ? 2 : 4);
                      const isZ4 = season.leagueName === 'Série A' && pos >= 17;
                      return (
                        <View
                          key={row.clubId}
                          style={[
                            styles.tableRow,
                            isUserClub && styles.tableRowHighlight,
                          ]}
                        >
                          {isUserClub && <View style={styles.rowHighlightBar} />}
                          <Text
                            style={[
                              styles.tdMuted,
                              styles.colPos,
                              isG4 && styles.posG4,
                              isZ4 && styles.posZ4,
                              season.leagueName === 'Série B' && pos >= 3 && pos <= 6 && { color:'#FACC15' },
                              isUserClub && styles.tdHighlight,
                            ]}
                          >
                            {pos}
                          </Text>
                          <Text
                            style={[
                              styles.tdClub,
                              styles.colClub,
                              isUserClub && styles.tdClubHighlight,
                            ]}
                            numberOfLines={1}
                          >
                            {row.clubName}
                          </Text>
                          <Text style={[styles.tdMuted, styles.colNum]}>
                            {row.played}
                          </Text>
                          <Text style={[styles.tdMuted, styles.colNum]}>
                            {row.gd > 0 ? `+${row.gd}` : row.gd}
                          </Text>
                          <Text
                            style={[
                              styles.tdPts,
                              styles.colPts,
                              isUserClub && styles.tdPtsHighlight,
                            ]}
                          >
                            {row.points}
                          </Text>
                        </View>
                      );
                    })}
                  </ScrollView>
                </View>
              </View>
            </View>

            <View style={styles.sectionDivider} />

            {/* Linha inferior: Próximos jogos + Forma recente + Artilharia */}
            <View style={styles.bottomRow}>
              <View style={styles.leftColumn}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Calendário</Text>
                  <Text style={styles.formSummaryText}>
                    Liga & Copa
                  </Text>
                </View>

                {upcomingSchedule.length === 0 ? (
                  <Text style={styles.emptySmall}>Última rodada da temporada.</Text>
                ) : (
                  upcomingSchedule.map((item, idx) => (
                    <View
                      key={item.id}
                      style={[
                        styles.upcomingRow,
                        idx > 0 && styles.upcomingRowBorder,
                      ]}
                    >
                      <Text
                        style={[
                          styles.upcomingDate,
                          item.competition === 'Copa do Brasil' && {
                            color: '#FACC15',
                          },
                        ]}
                      >
                        {item.competition === 'Copa do Brasil'
                          ? 'COPA'
                          : item.dateLabel}
                      </Text>
                      <Text style={styles.upcomingOpponent} numberOfLines={1}>
                        {item.opponentName}
                      </Text>
                      <Text style={styles.upcomingVenue}>{item.venue}</Text>
                      <Text style={styles.upcomingTime}>
                        {item.label} · {item.restDays}d
                      </Text>
                    </View>
                  ))
                )}
              </View>

              <View style={styles.rightColumn}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Forma recente</Text>
                  <Text style={styles.formSummaryText}>
                    {formSummary.wins}V   {formSummary.draws}E   {formSummary.losses}D
                  </Text>
                </View>

                {season.userRecentForm.length === 0 ? (
                  <Text style={styles.emptySmall}>
                    Jogue a 1ª rodada para registrar sua forma.
                  </Text>
                ) : (
                  <View style={styles.formRow}>
                    {season.userRecentForm.map((item) => {
                      const badgeStyle =
                        item.result === 'V'
                          ? styles.formBadgeWin
                          : item.result === 'D'
                          ? styles.formBadgeLoss
                          : styles.formBadgeDraw;
                      const letterStyle =
                        item.result === 'V'
                          ? styles.formLetterWin
                          : item.result === 'D'
                          ? styles.formLetterLoss
                          : styles.formLetterDraw;

                      return (
                        <View key={item.id} style={styles.formItem}>
                          <View style={[styles.formBadge, badgeStyle]}>
                            <Text style={[styles.formLetter, letterStyle]}>
                              {item.result}
                            </Text>
                          </View>
                          <Text style={styles.formScore}>{item.score}</Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {topScorers.length > 0 && (
                  <View style={styles.scorersSection}>
                    <Text style={styles.scorersHeader}>Artilharia</Text>
                    {topScorers.map((p, i) => (
                      <View key={p.playerId} style={styles.scorerRow}>
                        <Text style={styles.scorerPos}>{i + 1}.</Text>
                        <Text style={styles.scorerName} numberOfLines={1}>
                          {p.playerName} ({p.clubShort})
                        </Text>
                        <Text style={styles.scorerGoals}>{p.goals} G</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
            </ScrollView>
          )}
        </View>

      <OpponentScoutModal
        visible={scoutModalOpen}
        userTeam={team}
        opponentTeam={opponentTeam}
        userStarters={syncedLineup.starters}
        season={season}
        onClose={() => setScoutModalOpen(false)}
      />
    </View>
  );
}

const COLORS = {
  bg: '#0E1726',
  sidebar: '#0A111B',
  card: '#162436',
  border: 'rgba(255, 255, 255, 0.08)',
  mint: '#5CE1B8',
  mintButton: '#6EE7B7',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  textDim: '#64748B',
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  bgTexture: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: 0.04,
  },
  safeArea: {
    flex: 1,
  },
  layout: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 148,
    backgroundColor: COLORS.sidebar,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 18,
    justifyContent: 'space-between',
  },
  sidebarCompact: {
    width: 124,
    paddingHorizontal: 12,
  },
  brand: {
    color: COLORS.text,
    fontFamily: 'Outfit_500Medium',
    fontSize: 19,
    letterSpacing: 0.4,
    marginBottom: 14,
  },
  sidebarDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginBottom: 14,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginBottom: 4,
    position: 'relative',
  },
  navItemActive: {
    backgroundColor: COLORS.card,
  },
  navItemPressed: {
    opacity: 0.75,
  },
  navActiveBar: {
    position: 'absolute',
    left: 0,
    top: 7,
    bottom: 7,
    width: 3,
    borderRadius: 2,
    backgroundColor: COLORS.mint,
  },
  navText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
  },
  navTextActive: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  sidebarLeague: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.2,
  },
  sidebarYear: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    marginTop: 2,
  },
  main: {
    flex: 1,
  },
  mainContent: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    flexGrow: 1,
  },
  mainContentCompact: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  clubHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  miniCrestWrap: {
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clubTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 26,
    letterSpacing: -0.4,
  },
  dateLabel: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    letterSpacing: 1.1,
  },
  topRow: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'stretch',
  },
  bottomRow: {
    flexDirection: 'row',
    gap: 20,
    alignItems: 'flex-start',
  },
  leftColumn: {
    flex: 1.02,
  },
  rightColumn: {
    flex: 1,
  },
  nextMatchCard: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardKicker: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  matchHomeTeam: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 24,
    lineHeight: 28,
  },
  matchAwayTeam: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_500Medium',
    fontSize: 17,
    marginTop: 2,
  },
  matchMeta: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    marginTop: 10,
    marginBottom: 14,
  },
  ctaButton: {
    backgroundColor: COLORS.mintButton,
    borderRadius: 8,
    paddingVertical: 11,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  ctaButtonText: {
    color: '#06201A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  ctaButtonArrow: {
    color: '#06201A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
  },
  daySimBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  dayStepBtn: {
    backgroundColor: COLORS.mintButton,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayStepBtnTxt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12.5,
  },
  daySkipBtn: {
    flex: 1,
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.4)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySkipBtnTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  dayPrepBtn: {
    backgroundColor: '#1B2D45',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPrepBtnTxt: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
  },
  sectionBlock: {
    marginTop: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
  },
  sectionArrow: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 16,
  },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  upcomingRowBorder: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  upcomingDate: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    width: 52,
  },
  upcomingOpponent: {
    color: COLORS.text,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
    flex: 1,
  },
  upcomingVenue: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    width: 44,
    textAlign: 'right',
    marginRight: 12,
  },
  upcomingTime: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    width: 44,
    textAlign: 'right',
  },
  standingsSection: {
    flex: 1,
  },
  seriesBadge: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.2,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 4,
  },
  th: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 0.8,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 6,
    position: 'relative',
  },
  tableRowHighlight: {
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
  },
  rowHighlightBar: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    width: 3,
    borderRadius: 2,
    backgroundColor: COLORS.mint,
  },
  colPos: {
    width: 22,
  },
  colClub: {
    flex: 1,
  },
  colNum: {
    width: 34,
    textAlign: 'right',
  },
  colPts: {
    width: 38,
    textAlign: 'right',
  },
  tdMuted: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
  },
  tdHighlight: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  tdClub: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_500Medium',
    fontSize: 13,
  },
  tdClubHighlight: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  tdPts: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  tdPtsHighlight: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
  },
  sectionDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 10,
  },
  formSection: {},
  formSummaryText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    letterSpacing: 0.8,
  },
  formRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  formItem: {
    flex: 1,
    alignItems: 'center',
  },
  formBadge: {
    width: '100%',
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formBadgeWin: {
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
  },
  formBadgeDraw: {
    backgroundColor: 'rgba(148, 163, 184, 0.18)',
  },
  formBadgeLoss: {
    backgroundColor: 'rgba(248, 113, 113, 0.18)',
  },
  formLetter: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  formLetterWin: {
    color: COLORS.mint,
  },
  formLetterDraw: {
    color: '#CBD5E1',
  },
  formLetterLoss: {
    color: '#F87171',
  },
  formScore: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    marginTop: 5,
  },
  standingsScroll: {
    maxHeight: 162,
  },
  posG4: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  posZ4: {
    color: '#F87171',
    fontFamily: 'Outfit_700Bold',
  },
  suspendedHint: {
    color: '#F87171',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    marginTop: 4,
    marginBottom: 4,
  },
  dmHint: {
    color: '#FB923C',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    marginBottom: 6,
  },
  emptySmall: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_400Regular',
    fontSize: 12,
    paddingVertical: 8,
  },
  scorersSection: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 4,
  },
  scorersHeader: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  scorerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scorerPos: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
    width: 16,
  },
  scorerName: {
    flex: 1,
    color: COLORS.text,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
  },
  scorerGoals: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  navDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginLeft: 'auto',
  },
  navCountBadge: {
    marginLeft: 'auto',
    backgroundColor: 'rgba(251, 146, 60, 0.22)',
    borderRadius: 99,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  navCountTxt: {
    color: '#FB923C',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  resumeCalendar:{paddingVertical:9,alignItems:'center',backgroundColor:'#143934',borderRadius:7,marginBottom:8},
  resumeLabel:{fontFamily:'Outfit_700Bold',fontSize:12,color:'#5CE1B8'},
  newsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(92, 225, 184, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  newsBtnTxt: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  kickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
});
