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
import {
  FORMATION_SLOTS,
  FORMATIONS,
  getSquadForClub,
  Player,
  TACTICAL_STYLES,
} from '../data/squadMock';
import {
  advanceOneDay,
  completeCurrentRound,
  completePendingCupMatch,
  ensureSeasonExtras,
  formatDateIsoFull,
  formatDateIsoShort,
  getCurrentUserFixture,
  getDaysUntilNextMatch,
  getInterleavedUpcomingSchedule,
  getNextMatchDateIso,
  getTeamById,
  getTopScorers,
  isMatchDay,
  SeasonState,
  startNextSeason,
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
  computeScoutedPotentialRange,
  IncomingOffer,
  LoanRecord,
  Scout,
  ScoutAssignment,
} from '../engine/transferMarketEngine';
import { ClosedDealPayload } from '../components/NegotiationModal';
import { getUserCupMatch } from '../engine/cupEngine';
import { StoredCareer } from '../storage/careerStorage';
import { TeamCrest } from '../components/TeamCrest';
import { TacticsView } from '../components/TacticsView';
import { MatchView } from '../components/MatchView';
import { SquadView } from '../components/SquadView';
import { MarketView } from '../components/MarketView';
import { LeagueView } from '../components/LeagueView';
import { TrainingView } from '../components/TrainingView';
import { CalendarView } from '../components/CalendarView';
import { BoardView } from '../components/BoardView';
import { YouthAcademyView } from '../components/YouthAcademyView';
import { TrophyRoomView } from '../components/TrophyRoomView';
import { NewsModal } from '../components/NewsModal';
import { OpponentScoutModal } from '../components/OpponentScoutModal';
import { CalendarSimModal, CalendarSimTarget } from '../components/CalendarSimModal';
import { CardIcon, MedicalIcon, NewsIcon, TrophyIcon } from '../components/Icons';

interface CareerHomeScreenProps {
  team: Team;
  career: StoredCareer;
  onCareerUpdated: (updated: StoredCareer) => void;
  onBackToMenu: () => void;
}

type SidebarTab =
  | 'central'
  | 'tatica'
  | 'elenco'
  | 'calendario'
  | 'treino'
  | 'base'
  | 'tabela'
  | 'diretoria'
  | 'trofeus'
  | 'mercado'
  | 'partida';

const TEXTURE_SOURCE = require('../../assets/textures/bg-texture.jpg');

export function CareerHomeScreen({
  team,
  career,
  onCareerUpdated,
  onBackToMenu,
}: CareerHomeScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<SidebarTab>('central');
  const [newsModalOpen, setNewsModalOpen] = useState(false);
  const [scoutModalOpen, setScoutModalOpen] = useState(false);
  const [simTarget, setSimTarget] = useState<CalendarSimTarget | null>(null);

  const season = useMemo(() => ensureSeasonExtras(career.season), [career.season]);
  const save = career.save;
  const userRoster = season.clubRosters[team.id] ?? [];

  // Escalação sincronizada entre a tela de Tática (preparação), a Partida e o AsyncStorage
  const [teamLineup, setTeamLineup] = useState<TeamLineupConfig>(() => {
    if (career.lineup) return career.lineup;
    const squad = getSquadForClub(team.id);
    return {
      formation: FORMATIONS[0],
      tacticalStyle: 'Equilibrado',
      starters: squad.starters,
      bench: squad.bench,
      slots: FORMATION_SLOTS[FORMATIONS[0]].map((s) => ({ ...s })),
    };
  });

  // Garante que evoluções/declínios de OVR e atributos no elenco reflitam imediatamente na Tática e Partida
  const syncedLineup = useMemo<TeamLineupConfig>(() => {
    const rosterMap = new Map(userRoster.map((p) => [p.id, p]));
    const syncPlayer = (p: Player): Player => {
      const live = rosterMap.get(p.id);
      if (!live) return p;
      return {
        ...p,
        ovr: live.ovr,
        stats: live.stats,
        positions: live.positions,
      };
    };
    return {
      ...teamLineup,
      starters: teamLineup.starters.map(syncPlayer),
      bench: teamLineup.bench.map(syncPlayer),
    };
  }, [teamLineup, userRoster]);

  const careerRef = useRef(career);
  careerRef.current = career;

  const handleLineupChange = useCallback(
    (nextLineup: TeamLineupConfig) => {
      setTeamLineup(nextLineup);
      onCareerUpdated({
        ...careerRef.current,
        lineup: nextLineup,
      });
    },
    [onCareerUpdated]
  );

  const handleConfirmTactics = useCallback(
    (confirmed: TeamLineupConfig) => {
      setTeamLineup(confirmed);
      onCareerUpdated({
        ...careerRef.current,
        lineup: confirmed,
      });
      setActiveTab('partida');
    },
    [onCareerUpdated]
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
          season,
          finalState,
          finalStamina,
          injuredIds,
          penalties
        );
        onCareerUpdated({
          ...careerRef.current,
          season: nextSeason,
          lineup: teamLineup,
        });
        setActiveTab('central');
        if (summary) {
          const prizeTxt =
            userPrize > 0
              ? `\nClassificado! Premiação: +${formatMoneyBRL(userPrize)}.`
              : '\nEliminado da Copa do Brasil.';
          Alert.alert(`Copa do Brasil · ${season.pendingCupStage}`, `${summary}${prizeTxt}`);
        }
        return;
      }

      const nextSeason = completeCurrentRound(
        season,
        finalState,
        finalStamina,
        injuredIds,
        userRatings
      );
      onCareerUpdated({
        ...careerRef.current,
        season: nextSeason,
        lineup: teamLineup,
      });
      setActiveTab('central');
    },
    [onCareerUpdated, season, teamLineup]
  );

  const handleStartNextSeason = useCallback(() => {
    const nextSeason = startNextSeason(season);
    onCareerUpdated({
      ...careerRef.current,
      save: {
        ...careerRef.current.save,
        seasonYear: nextSeason.year,
      },
      season: nextSeason,
      lineup: teamLineup,
    });
    Alert.alert(
      `Temporada ${nextSeason.year}`,
      'Elencos envelhecidos (+1 ano), nova fornada da base Sub-20 disponível e histórico atualizado!'
    );
  }, [onCareerUpdated, season, teamLineup]);

  const handleDealClosed = useCallback(
    (deal: ClosedDealPayload) => {
      const fromRoster = (season.clubRosters[deal.fromClubId] ?? []).filter(
        (p) => p.id !== deal.player.id
      );
      const nextUserRoster = [...userRoster, { ...deal.player }].sort(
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
          activeLoans: nextLoans,
          installments: nextInstallments,
          transfers: [
            {
              id: `tr-buy-${Date.now()}`,
              round: season.currentRound,
              type: 'buy' as const,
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
    },
    [onCareerUpdated, season, syncedLineup, team.id, userRoster]
  );

  const handleSignFreeAgent = useCallback(
    (player: RosterPlayer) => {
      const nextFree = season.freeAgents.filter((p) => p.id !== player.id);
      const nextUserRoster = [...userRoster, { ...player }].sort(
        (a, b) => b.ovr - a.ovr
      );
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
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
        'Reforço sem custos!',
        `${player.name} assinou com o ${team.name} e já está disponível na aba Táticas.`
      );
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

  const handleToggleTransferList = useCallback(
    (playerId: string) => {
      const exists = season.transferListedIds.includes(playerId);
      const next = exists
        ? season.transferListedIds.filter((id) => id !== playerId)
        : [...season.transferListedIds, playerId];
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          transferListedIds: next,
        },
      });
    },
    [onCareerUpdated, season]
  );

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
        const bumped = Math.round(offer.amount * 1.15 * 10) / 10;
        if (Math.random() < 0.62) {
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
      if (!playerObj) return;
      const upfront =
        Math.round((offer.amount / offer.installments) * 10) / 10;
      const nextUserRoster = userRoster.filter((p) => p.id !== offer.playerId);
      const buyerRoster = [
        ...(season.clubRosters[offer.fromClubId] ?? []),
        playerObj,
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
    [onCareerUpdated, season, syncedLineup, team.id, userRoster]
  );

  const handleExerciseLoanOption = useCallback(
    (loan: LoanRecord) => {
      const fee = loan.buyOptionFee ?? 0;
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
    [onCareerUpdated, season, team.name, userRoster]
  );

  const handleSellPlayer = useCallback(
    (player: RosterPlayer, fee: number) => {
      const nextUserRoster = userRoster.filter((p) => p.id !== player.id);

      // Se o jogador vendido estava entre titulares ou banco, substitui por outro do elenco
      const usedIds = new Set([
        ...teamLineup.starters.map((p) => p.id),
        ...teamLineup.bench.map((p) => p.id),
      ]);
      usedIds.delete(player.id);
      const replacementRaw = nextUserRoster.find((p) => !usedIds.has(p.id));
      const replacement: Player | null = replacementRaw
        ? {
            id: replacementRaw.id,
            number: 25,
            name: replacementRaw.name,
            position: replacementRaw.position,
            positions: replacementRaw.positions,
            ovr: replacementRaw.ovr,
            isGoalkeeper: replacementRaw.isGoalkeeper,
            stats: replacementRaw.stats,
          }
        : null;

      let nextStarters = teamLineup.starters;
      let nextBench = teamLineup.bench.filter((p) => p.id !== player.id);

      const starterIdx = nextStarters.findIndex((p) => p.id === player.id);
      if (starterIdx >= 0) {
        const promoted = nextBench[0] ?? replacement;
        if (promoted) {
          nextStarters = nextStarters.map((p, i) =>
            i === starterIdx ? promoted : p
          );
          nextBench = nextBench.filter((p) => p.id !== promoted.id);
        }
      }
      if (replacement && !nextStarters.some((p) => p.id === replacement.id) && !nextBench.some((p) => p.id === replacement.id)) {
        nextBench = [...nextBench, replacement].slice(0, 7);
      }

      const nextLineup: TeamLineupConfig = {
        ...teamLineup,
        starters: nextStarters,
        bench: nextBench,
      };
      setTeamLineup(nextLineup);

      const nextSeason = {
        ...season,
        budget: Math.round((season.budget + fee) * 10) / 10,
        clubRosters: {
          ...season.clubRosters,
          [team.id]: nextUserRoster,
        },
        transfers: [
          {
            id: `tr-sell-${Date.now()}`,
            round: season.currentRound,
            type: 'sell' as const,
            playerName: player.name,
            position: player.position,
            ovr: player.ovr,
            otherClubName: 'Exterior / Série A',
            fee,
          },
          ...season.transfers,
        ],
      };

      onCareerUpdated({
        ...careerRef.current,
        season: nextSeason,
        lineup: nextLineup,
      });
    },
    [onCareerUpdated, season, team.id, teamLineup, userRoster]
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

  const userFacilities = season.clubFacilities[team.id] ?? {
    trainingCenter: 2,
    youthAcademy: 2,
  };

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
              id: `news-fac-${kind}-${Date.now()}`,
              round: season.currentRound,
              category: 'board' as const,
              title: `${label} expandido para ${formatFacilityStars(nextLvl)}★!`,
              body: `O clube investiu ${formatMoneyBRL(cost)} na modernização das instalações.`,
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
      const nextUserRoster = [...userRoster, { ...player }].sort(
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
    setSimTarget(target);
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
    return teamLineup.starters.some((p) => blocked.has(p.id));
  }, [season.userSuspendedIds, season.userInjuries, teamLineup.starters]);

  const dmCount = Object.keys(season.userInjuries).length;

  const isCompact = width < 720;

  const handleSelectTab = (tab: SidebarTab) => {
    if (tab === 'partida' && season.isFinished && !season.pendingCupStage) return;
    setActiveTab(tab);
  };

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
                    { id: 'tatica', label: 'Táticas' },
                    { id: 'elenco', label: 'Elenco' },
                    { id: 'calendario', label: 'Calendário' },
                    { id: 'treino', label: 'Treino' },
                    { id: 'base', label: 'Base' },
                    { id: 'tabela', label: 'Tabela' },
                    { id: 'diretoria', label: 'Diretoria' },
                    { id: 'trofeus', label: 'Troféus' },
                    { id: 'mercado', label: 'Mercado' },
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
            </View>
          </View>
          )}

          {/* Conteúdo principal */}
          {activeTab === 'tatica' ? (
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
                team={team}
                roster={userRoster}
                budget={season.budget}
                playerStats={season.playerStats}
                playerCondition={season.playerCondition}
                yellowCards={season.userYellowCards}
                suspendedIds={season.userSuspendedIds}
                injuries={season.userInjuries}
                transferListedIds={season.transferListedIds}
                onToggleTransferList={handleToggleTransferList}
                onSellPlayer={handleSellPlayer}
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
              <MarketView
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
              <CalendarView
                team={team}
                season={season}
                onGoToMatch={() => handleSelectTab('tatica')}
                onAdvanceOneDay={handleAdvanceOneDay}
                onSimulateUntilDate={handleSimulateUntilDate}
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
                homeTeam={isUserHome ? team : opponentTeam}
                awayTeam={isUserHome ? opponentTeam : team}
                userSide={isUserHome ? 'home' : 'away'}
                stadium={matchStadium}
                round={season.currentRound}
                homeLineup={syncedLineup}
                opponentRoster={season.clubRosters[opponentTeam.id]}
                initialStamina={season.playerCondition}
                homeMorale={season.teamMorale}
                isKnockout={isCupMatchNext}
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
                  onPress={() => setNewsModalOpen(true)}
                  style={({ pressed }) => [
                    styles.newsBtn,
                    pressed && styles.navItemPressed,
                  ]}
                >
                  <NewsIcon size={14} color="#5CE1B8" />
                  <Text style={styles.newsBtnTxt}>
                    Notícias ({season.newsFeed.length})
                  </Text>
                </Pressable>
                <Text style={styles.dateLabel}>
                  {formatDateIsoFull(season.currentDateIso)}
                </Text>
              </View>
            </View>

            {/* Linha superior: Próximo Jogo + Classificação real dos 20 clubes */}
            <View style={styles.topRow}>
              <View style={styles.leftColumn}>
                <View style={styles.nextMatchCard}>
                  {season.isFinished ? (
                    <>
                      <View>
                        <Text style={styles.cardKicker}>
                          TEMPORADA {season.year} ENCERRADA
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
                        onPress={handleStartNextSeason}
                        style={({ pressed }) => [
                          styles.ctaButton,
                          pressed && styles.ctaButtonPressed,
                        ]}
                      >
                        <Text style={styles.ctaButtonText}>
                          Iniciar Temporada {season.year + 1}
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
                              : `PRÓXIMO JOGO   /   RODADA ${season.currentRound} DE 38`}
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
                    <Text style={styles.seriesBadge}>SÉRIE A · {season.year}</Text>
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
                      const isG4 = pos <= 4;
                      const isZ4 = pos >= 17;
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

      <NewsModal
        visible={newsModalOpen}
        news={season.newsFeed}
        onClose={() => setNewsModalOpen(false)}
      />

      <OpponentScoutModal
        visible={scoutModalOpen}
        userTeam={team}
        opponentTeam={opponentTeam}
        userStarters={syncedLineup.starters}
        season={season}
        onClose={() => setScoutModalOpen(false)}
      />

      <CalendarSimModal
        visible={Boolean(simTarget)}
        target={simTarget}
        season={season}
        userLineup={syncedLineup}
        onSeasonStep={handleCalendarSimStep}
        onGoToMatch={() => handleSelectTab('tatica')}
        onClose={() => setSimTarget(null)}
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
