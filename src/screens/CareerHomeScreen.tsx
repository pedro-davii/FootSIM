import { rounds, nationalCupName, seasonLabel } from '../data/world';
import {eligible,loanAdjustment,wageAdjustment} from '../engine/loanLedger';
import {LoanNegotiation} from '../components/LoanView';
import { commitments,logIncoming } from '../engine/marketLedger';
import { hireScout } from '../engine/scouting';
import { acceptOutgoingLoan, toggleListing, releasePlayer, fitsPayroll, sign, renew } from '../engine/contracts';
import { legacyCupRoster } from '../engine/divisions';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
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
  computeScoutedPotentialRange,
  IncomingOffer,

  Scout,
  ScoutAssignment,
} from '../engine/transferMarketEngine';
import {setSalePolicy} from '../engine/sales';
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
import { buildBoardStory, buildTransferStory, limitNews, markRead, marketNews, NewsDestination, priorityAlerts, PriorityAlert } from '../engine/news';
import { NewsView } from '../components/NewsModal';
import { OpponentScoutModal } from '../components/OpponentScoutModal';
import { SeasonSummaryView } from '../components/SeasonSummaryModal';
import * as Haptics from 'expo-haptics';
import { CardIcon, MedicalIcon, TrophyIcon } from '../components/Icons';
import { NavIcon, NavIconName } from '../components/NavIcons';
import { createClubTheme } from '../theme/clubTheme';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

function PitchBackdrop() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width: w, height: h } = size;
  const stripeCount = 8;
  const stripeW = w > 0 ? w / stripeCount : 0;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.28;

  return (
    <View
      pointerEvents="none"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (Math.abs(width - size.width) > 1 || Math.abs(height - size.height) > 1) {
          setSize({ width, height });
        }
      }}
      style={StyleSheet.absoluteFill}
    >
      {w > 0 && h > 0 && (
        <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
          <Rect x={0} y={0} width={w} height={h} fill="#166B3F" />
          {[0, 2, 4, 6].map((i) => (
            <Rect
              key={i}
              x={i * stripeW}
              y={0}
              width={stripeW}
              height={h}
              fill="#135D36"
            />
          ))}
          <Rect
            x={6}
            y={6}
            width={Math.max(0, w - 12)}
            height={Math.max(0, h - 12)}
            stroke="rgba(255,255,255,0.14)"
            strokeWidth={1.2}
            fill="none"
          />
          <Line
            x1={cx}
            y1={6}
            x2={cx}
            y2={Math.max(6, h - 6)}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth={1.4}
          />
          <Circle
            cx={cx}
            cy={cy}
            r={r}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth={1.4}
            fill="none"
          />
          <Circle cx={cx} cy={cy} r={2.5} fill="rgba(255,255,255,0.28)" />
        </Svg>
      )}
    </View>
  );
}

export const SaveStateContext = React.createContext<'Salvo'|'Salvando…'|'Não salvo'>('Salvo');

function SaveIndicator({retrySave}:{retrySave:()=>void}) {
  const saveState=React.useContext(SaveStateContext);
  return (
    <Pressable disabled={saveState!=='Não salvo'} onPress={retrySave} hitSlop={5}>
      <Text style={[styles.sidebarLeague,{color:saveState==='Não salvo'?'#FB7185':saveState==='Salvo'?'#5CE1B8':'#94A3B8'}]}>
        {saveState==='Não salvo'?'Tentar salvar':saveState}
      </Text>
    </Pressable>
  );
}

interface CareerHomeScreenProps {
  team: Team;
  career: StoredCareer;
  onCareerUpdated: (updated: StoredCareer) => void;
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
  onBackToMenu,retrySave,
}: CareerHomeScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<SidebarTab>('central');
  const [selectedNews,setSelectedNews] = useState<string>();
  const [marketPlayerId,setMarketPlayerId] = useState<string>();
  const [marketTab,setMarketTab] = useState<'buscar'|'propostas'|'olheiros'|'relatorios'|'historico'|'emprestimos'>('buscar');
  const [scoutModalOpen, setScoutModalOpen] = useState(false);
  const [pausedTarget,setPausedTarget] = useState<CalendarSimTarget|null>(null);
  const [simTarget, setSimTarget] = useState<CalendarSimTarget | null>(null);
  const [rightSlide, setRightSlide] = useState<0 | 1>(0);
  const [carouselWidth, setCarouselWidth] = useState(0);
  const carouselRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const standingsScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [standingsHeight, setStandingsHeight] = useState(0);
  const rightSlideRef = useRef<0 | 1>(0);
  const lastManualSlideRef = useRef(0);

  // Simulação contínua inline na Central
  const [centralSimOpen, setCentralSimOpen] = useState(false);
  const [centralSimRunning, setCentralSimRunning] = useState(false);
  const [centralSimTotal, setCentralSimTotal] = useState(0);
  const [centralSimDone, setCentralSimDone] = useState(0);
  const [centralSimPauseAlert, setCentralSimPauseAlert] = useState<PriorityAlert | null>(null);

  const [simProgressAnim] = useState(() => new Animated.Value(0));

  // Feedback visual suave ao avançar dia (+1 DIA ou SIMULAR)
  const [dayToast, setDayToast] = useState<{
    dateLabel: string;
    text: string;
    kind: 'info' | 'alert' | 'match';
    alert?: PriorityAlert;
  } | null>(null);
  const [dayToastAnim] = useState(() => new Animated.Value(0));
  const dayToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showDayFeedback = useCallback(
    (
      payload: { dateLabel: string; text: string; kind: 'info' | 'alert' | 'match'; alert?: PriorityAlert },
      persist = false
    ) => {
      if (dayToastTimerRef.current) clearTimeout(dayToastTimerRef.current);
      setDayToast(payload);
      dayToastAnim.stopAnimation();
      dayToastAnim.setValue(0);
      Animated.timing(dayToastAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      if (!persist) {
        dayToastTimerRef.current = setTimeout(() => {
          Animated.timing(dayToastAnim, {
            toValue: 0,
            duration: 260,
            easing: Easing.in(Easing.cubic),
            useNativeDriver: true,
          }).start(({ finished }) => {
            if (finished) setDayToast(null);
          });
        }, payload.alert ? 3200 : 2200);
      }
    },
    [dayToastAnim]
  );

  useEffect(() => {
    return () => {
      if (dayToastTimerRef.current) clearTimeout(dayToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!centralSimOpen) {
      simProgressAnim.setValue(0);
    }
  }, [centralSimOpen, simProgressAnim]);

  useEffect(() => {
    if (!centralSimOpen) return;
    const ratio = Math.min(1, centralSimDone / Math.max(1, centralSimTotal));
    Animated.timing(simProgressAnim, {
      toValue: ratio,
      duration: 420,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [centralSimDone, centralSimTotal, centralSimOpen, simProgressAnim]);

  const goToRightSlide = useCallback(
    (idx: 0 | 1, manual = false) => {
      rightSlideRef.current = idx;
      setRightSlide(idx);
      if (manual) lastManualSlideRef.current = Date.now();
      if (carouselWidth > 0) {
        carouselRef.current?.scrollTo({ x: idx * carouselWidth, animated: true });
      }
    },
    [carouselWidth]
  );

  useEffect(() => {
    if (activeTab !== 'central' || carouselWidth <= 0) return;
    const timer = setInterval(() => {
      if (Date.now() - lastManualSlideRef.current < 6500) return;
      const next: 0 | 1 = rightSlideRef.current === 0 ? 1 : 0;
      rightSlideRef.current = next;
      setRightSlide(next);
      carouselRef.current?.scrollTo({ x: next * carouselWidth, animated: true });
    }, 8000);
    return () => clearInterval(timer);
  }, [activeTab, carouselWidth]);

  const season = useMemo(() => ensureSeasonExtras(career.season), [career.season]);
  const userRoster = season.clubRosters[team.id];

  const syncedLineup = useMemo(
    () => resolveLineup(season, career.lineup, false),
    [season, career.lineup]
  );
  const matchDay = useMemo(
    () => activeTab === 'partida' ? prepareMatchDay(season) : season,
    [activeTab, season]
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
  const seasonRef = useRef(season);
  const syncedLineupRef = useRef(syncedLineup);
  React.useLayoutEffect(() => {
    careerRef.current = career;
    seasonRef.current = season;
    syncedLineupRef.current = syncedLineup;
  }, [career, season, syncedLineup]);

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

  const matchLineup = useMemo(
    () => activeTab === 'partida' ? resolveLineup(matchDay, syncedLineup,true,opponentTeam.id) : syncedLineup,
    [activeTab, matchDay, syncedLineup,opponentTeam.id]
  );
  const isUserHome = currentCupMatch
    ? currentCupMatch.homeTeamId === team.id
    : currentFixture?.homeTeamId === team.id;

  const matchStadium = currentCupMatch
    ? getTeamById(currentCupMatch.homeTeamId).stadium ?? 'Estádio'
    : currentFixture
    ? getTeamById(currentFixture.homeTeamId).stadium ?? 'Estádio'
    : team.stadium ?? 'Estádio';

  const upcomingSchedule = useMemo(
    () => activeTab === 'central' ? getInterleavedUpcomingSchedule(season, 10) : [],
    [activeTab, season]
  );

  const {playerStats,standings}=season;
  const topScorers = useMemo(() => activeTab === 'central' ? getTopScorers({playerStats,standings}, 4) : [], [activeTab,playerStats,standings]);

  const formSummary = useMemo(() => {
    const wins = season.userRecentForm.filter((m) => m.result === 'V').length;
    const draws = season.userRecentForm.filter((m) => m.result === 'E').length;
    const losses = season.userRecentForm.filter((m) => m.result === 'D').length;
    return { wins, draws, losses };
  }, [season.userRecentForm]);

  const theme = useMemo(() => createClubTheme(team), [team]);

  const userPosition = useMemo(() => {
    const idx = season.standings.findIndex((s) => s.clubId === team.id);
    return idx >= 0 ? idx + 1 : 0;
  }, [season.standings, team.id]);

  useEffect(() => {
    if (activeTab !== 'central' || userPosition <= 0 || standingsHeight <= 0) return;
    const rowHeight = 28;
    const targetY = Math.max(
      0,
      (userPosition - 1) * rowHeight - standingsHeight / 2 + rowHeight / 2
    );
    const id = setTimeout(() => {
      standingsScrollRef.current?.scrollTo({ y: targetY, animated: false });
    }, 40);
    return () => clearTimeout(id);
  }, [activeTab, userPosition, standingsHeight, rightSlide]);

  const opponentPosition = useMemo(() => {
    const idx = season.standings.findIndex((s) => s.clubId === opponentTeam.id);
    return idx >= 0 ? idx + 1 : 0;
  }, [season.standings, opponentTeam.id]);

  const userOvr = useMemo(() => {
    const list = syncedLineup.starters.length ? syncedLineup.starters : userRoster.slice(0, 11);
    if (!list.length) return 0;
    return Math.round(list.reduce((sum, p) => sum + p.ovr, 0) / list.length);
  }, [syncedLineup.starters, userRoster]);

  const opponentOvr = useMemo(() => {
    const roster = season.clubRosters[opponentTeam.id] ?? [];
    if (!roster.length) return 0;
    const top11 = [...roster].sort((a, b) => b.ovr - a.ovr).slice(0, 11);
    return Math.round(top11.reduce((sum, p) => sum + p.ovr, 0) / top11.length);
  }, [season.clubRosters, opponentTeam.id]);

  const availableBudget = useMemo(() => commitments(season).available, [season]);
  const moralePct = Math.round(season.teamMorale ?? 75);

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
          const cupTitle = season.cup.name || nationalCupName(season.leagueName);
          const prizeTxt = isFirstLeg(season.pendingCupStage) ? '\nClassificação decidida no jogo de volta.' :
            userPrize > 0
              ? `\nClassificado! Premiação: +${formatMoneyBRL(userPrize)}.`
              : `\nEliminado da ${cupTitle}.`;
          Alert.alert(`${cupTitle} · ${season.pendingCupStage}`, `${summary}${prizeTxt}`);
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

  const updateMarket = useCallback((next:SeasonState)=>{
    onCareerUpdated({...careerRef.current,season:next,lineup:syncedLineup});
  },[onCareerUpdated,syncedLineup]);

  const handleStartScoutPlayer = useCallback(
    (player: RosterPlayer, scoutId: string) => {
      const scout = season.hiredScouts.find((s) => s.id === scoutId);
      if (!scout) return;
      const range = computeScoutedPotentialRange(player);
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
              daysLeft: scout.daysToScout,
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
      const next=hireScout(season,scout.id);
      if(next===season) return;
      onCareerUpdated({...careerRef.current,season:next});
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
      if (season.scoutAssignments.filter(a=>!a.completed && a.scoutId===scoutId).length>=scout.maxConcurrent) {
        Alert.alert('Limite de missões atingido','Aguarde a conclusão de uma das buscas.');
        return;
      }
      const newAsg: ScoutAssignment = {
        id: `asg-${Date.now()}`,
        scoutId: scout.id,
        scoutName: scout.name,
        scoutLevel: scout.level,
        criteria,
        daysLeft: scout.daysToScout,
        completed: false,
        foundPlayers: [],
      };
      onCareerUpdated({
        ...careerRef.current,
        season: {
          ...season,
          scoutAssignments: [newAsg, ...season.scoutAssignments.filter(a=>!a.completed), ...season.scoutAssignments.filter(a=>a.completed).slice(0,12)],
        },
      });
      Alert.alert(
        'Missão enviada!',
        `${scout.name} entregará o relatório em ${scout.daysToScout} dias.`
      );
    },
    [onCareerUpdated, season]
  );

  const [listing,setListing]=useState<string>();
  const listingPlayer=listing&&userRoster.find(p=>p.id===listing);
  const handleListing = (id:string,loan:boolean) => {
    if(loan&&season.incomingOffers.some(o=>o.playerId===id&&!o.isLoan)){
      Alert.alert('Proposta de compra em aberto','Responda às propostas em Mercado › Negociações antes de listar para empréstimo.');
      return;
    }
    if(loan){
      if(season.loanListedIds?.includes(id))updateMarket({...season,loanListedIds:season.loanListedIds.filter(q=>q!==id),incomingOffers:season.incomingOffers.filter(o=>o.playerId!==id||!o.isLoan)});
      else setListing(id);
      return;
    }
    const next = toggleListing(season,id,loan);
    if (next===season) {
      Alert.alert('Empréstimo indisponível','Renove o contrato para além do fim desta temporada antes de emprestar o jogador.');
      return;
    }
    onCareerUpdated({...careerRef.current,season:next});
  };

  const handleRespondIncomingOffer = useCallback(
    (offer: IncomingOffer, action: 'accept' | 'reject') => {
      if(!offer.isLoan)return;
      if (action === 'reject') {
        onCareerUpdated({
          ...careerRef.current,
          season: {
            ...logIncoming(season,offer,'Recusada pelo seu clube'),
            incomingOffers: season.incomingOffers.filter(
              (o) => o.id !== offer.id
            ),
          },
        });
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
        onCareerUpdated({...careerRef.current,season:{...logIncoming(next,offer,"Empréstimo concluído"),newsFeed:marketNews(season,loanStory.title,loanStory.body,'propostas',loanStory)}});
        Alert.alert('Empréstimo concluído',offer.playerName+' jogará pelo '+offer.fromClubName+' até o fim da temporada.');
        return;
      }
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
      if (typeof cost !== 'number' || commitments(season).available < cost || curLvl >= 10) {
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
          budget: Math.round((season.budget - cost) * 1e6) / 1e6,
          clubFacilities: {
            ...season.clubFacilities,
            [team.id]: {
              ...userFacilities,
              [kind]: nextLvl,
            },
          },
          newsFeed: limitNews([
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
          ],season.incomingOffers),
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
    setCentralSimRunning(false);
    setCentralSimOpen(false);
    setCentralSimPauseAlert(null);
    const res = advanceOneDay(season);
    if (res.nextSeason === season) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onCareerUpdated({
      ...careerRef.current,
      season: res.nextSeason,
      lineup: syncedLineup,
    });

    const dateLabel = formatDateIsoShort(res.dateIso).toUpperCase();
    const newAlert = priorityAlerts(res.nextSeason, season)[0];

    if (res.reachedMatchDay || isMatchDay(res.nextSeason)) {
      showDayFeedback({ dateLabel, text: 'Chegou o Dia de Jogo!', kind: 'match' });
    } else if (newAlert) {
      showDayFeedback({ dateLabel, text: newAlert.title, kind: 'alert', alert: newAlert });
    } else if (res.dayNotes.length > 0) {
      showDayFeedback({ dateLabel, text: res.dayNotes[0], kind: 'info' });
    } else {
      showDayFeedback({
        dateLabel,
        text: 'Treino e recuperação do elenco',
        kind: 'info',
      });
    }
  }, [onCareerUpdated, season, syncedLineup, showDayFeedback]);

  const matchDayNow = isMatchDay(season);
  const daysUntilMatch = getDaysUntilNextMatch(season);
  const nextMatchDateIso = getNextMatchDateIso(season);

  const handleStartCentralSim = useCallback(
    (resume = false) => {
      if (isMatchDay(seasonRef.current)) return;
      const remaining = Math.max(1, getDaysUntilNextMatch(seasonRef.current));
      setCentralSimPauseAlert(null);
      setCentralSimOpen(true);
      if (!resume) {
        setCentralSimTotal(remaining);
        setCentralSimDone(0);
      }
      setCentralSimRunning(true);
    },
    []
  );

  const handlePauseCentralSim = useCallback(() => {
    setCentralSimRunning(false);
  }, []);

  const handleCloseCentralSim = useCallback(() => {
    setCentralSimRunning(false);
    setCentralSimOpen(false);
    setCentralSimPauseAlert(null);
    setDayToast(null);
  }, []);

  useEffect(() => {
    if (!centralSimRunning || activeTab !== 'central') return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      const cur = seasonRef.current;
      if (isMatchDay(cur)) {
        setCentralSimRunning(false);
        setCentralSimOpen(false);
        return;
      }

      const res = advanceOneDay(cur);

      if (res.nextSeason === cur) {
        setCentralSimRunning(false);
        setCentralSimOpen(false);
        return;
      }

      const dateLabel = formatDateIsoShort(res.dateIso).toUpperCase();
      const arrivals = priorityAlerts(res.nextSeason, cur);
      const prevNewsIds = new Set(cur.newsFeed.map((n) => n.id));
      const newContractMilestone = res.nextSeason.newsFeed.find(
        (n) =>
          !prevNewsIds.has(n.id) &&
          (n.id.startsWith('expiring-mid-') || n.id.startsWith('expiring-end-'))
      );
      const pauseAlert: PriorityAlert | null =
        arrivals[0] ??
        (newContractMilestone
          ? {
              kind: 'watch',
              id: newContractMilestone.id,
              newsId: newContractMilestone.id,
              title: newContractMilestone.title,
              detail: newContractMilestone.subtitle || newContractMilestone.body,
            }
          : null);

      const reachedMatch = res.reachedMatchDay || isMatchDay(res.nextSeason);

      // Pausa antes de propagar onCareerUpdated para impedir que o próximo tick seja agendado
      if (pauseAlert) {
        cancelled = true;
        setCentralSimRunning(false);
        setCentralSimPauseAlert(pauseAlert);
      } else if (reachedMatch) {
        cancelled = true;
        setCentralSimRunning(false);
        setCentralSimOpen(false);
      }

      onCareerUpdated({
        ...careerRef.current,
        season: res.nextSeason,
        lineup: syncedLineupRef.current,
      });

      setCentralSimDone((d) => d + 1);

      if (pauseAlert) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        showDayFeedback(
          { dateLabel, text: pauseAlert.title, kind: 'alert', alert: pauseAlert },
          true
        );
      } else if (reachedMatch) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showDayFeedback({ dateLabel, text: 'Chegou o Dia de Jogo!', kind: 'match' });
      } else if (res.dayNotes.length > 0) {
        showDayFeedback({ dateLabel, text: res.dayNotes[0], kind: 'info' });
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [centralSimRunning, activeTab, season, onCareerUpdated, showDayFeedback]);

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

  const restrictedIds=useMemo(()=>userRoster.filter(p=>p.restrictedClubs?.includes(opponentTeam.id)).map(p=>p.id),[userRoster,opponentTeam.id]);
  const hasLineupAlert = useMemo(() => {
    const blocked = new Set([
      ...restrictedIds,...season.userSuspendedIds,
      ...Object.keys(season.userInjuries),
    ]);
    return syncedLineup.starters.some((p) => blocked.has(p.id));
  }, [restrictedIds,season.userSuspendedIds, season.userInjuries, syncedLineup.starters]);

  const dmCount = Object.keys(season.userInjuries).length;

  const isCompact = width < 720;

  const unread = season.newsFeed.filter(n=>!n.read).length;
  const readNews = (id?:string) => {
    if (id) setSelectedNews(id);
    const newsFeed = markRead(season.newsFeed,id);
    if (newsFeed!==season.newsFeed) updateCareer({...careerRef.current,season:{...season,newsFeed}});
  };
  const handleSelectTab = (tab: SidebarTab) => {
    if (tab !== 'central' && centralSimRunning) {
      setCentralSimRunning(false);
    }
    if (tab !== 'calendario' && simTarget) {
      if (!hasReachedDateTarget(season, simTarget.targetDateIso)) setPausedTarget(simTarget);
      setSimTarget(null);
    }
    if (tab==='noticias' && activeTab!=='noticias') {
      const first=priorityAlerts(season).map(a=>season.newsFeed.find(n=>n.id===a.newsId && !n.read)).find(Boolean)
        ?? season.newsFeed.find(n=>!n.read) ?? season.newsFeed[0];
      if (first) readNews(first.id);
    }
    if (tab==='mercado') {setMarketTab('buscar');setMarketPlayerId(undefined);}
    if (tab === 'partida' && season.isFinished && !season.pendingCupStage) return;
    setActiveTab(tab);
  };
  const openNewsTarget = (tab:NewsDestination,playerId?:string)=>{
    setMarketPlayerId(playerId);
    if(tab==='emprestimos'){setMarketTab(tab);setActiveTab('mercado');return;}
    if (playerId) {
      setMarketTab(tab==='relatorios'?'relatorios':tab==='propostas'?'propostas':'buscar');
      setActiveTab('mercado');
      return;
    }
    if (tab==='propostas' || tab==='relatorios' || tab==='olheiros' || tab==='historico') {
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
    if (alert.kind==='offer') openNewsTarget('propostas',alert.id);
    else setActiveTab('noticias');
  };

  const resumeButton = pausedTarget && !hasReachedDateTarget(season,pausedTarget.targetDateIso) && (
    <Pressable accessibilityRole="button" style={styles.resumeCalendar}
      onPress={()=>handleSimulateUntilDate(pausedTarget)}>
      <Text style={styles.resumeLabel}>Retomar simulação até {formatDateIsoShort(pausedTarget.targetDateIso)}  →</Text>
    </Pressable>
  );

  return (
    <View style={[styles.root, { backgroundColor: theme.bg }]}>
      {/* Textura orgânica bem sutil no fundo escuro */}
      <Image
        source={TEXTURE_SOURCE}
        resizeMode="cover"
        pointerEvents="none"
        style={styles.bgTexture}
      />

      <View style={styles.layout}>
          {/* Barra lateral esquerda compacta (oculta durante a partida para liberar 100% da tela) */}
          {activeTab !== 'partida' && (
          <View
            style={[
              styles.sidebar,
              isCompact && styles.sidebarCompact,
              {
                width: (isCompact ? 76 : 86) + insets.left,
                paddingLeft: Math.max(insets.left, 8),
                paddingTop: Math.max(insets.top, 10),
                paddingBottom: Math.max(insets.bottom, 10),
                backgroundColor: theme.railBg,
                borderRightColor: theme.railBorder,
              },
            ]}
          >
            <View style={{ flex: 1, minHeight: 0 }}>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.navList}>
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
                  ] as { id: NavIconName; label: string }[]
                ).map((item) => {
                  const isActive = activeTab === item.id;
                  const countBadge =
                    item.id === 'elenco' && dmCount > 0
                      ? dmCount
                      : item.id === 'noticias' && unread > 0
                      ? unread
                      : item.id === 'mercado' && season.incomingOffers.length > 0
                      ? season.incomingOffers.length
                      : 0;
                  const showDot =
                    (item.id === 'tatica' && hasLineupAlert) ||
                    (item.id === 'base' && season.youthAcademy.length > 0) ||
                    (item.id === 'tabela' && Boolean(season.pendingCupStage));

                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => handleSelectTab(item.id)}
                      style={({ pressed }) => [
                        styles.navItem,
                        isActive && { backgroundColor: theme.accent },
                        pressed && styles.navItemPressed,
                      ]}
                    >
                      <NavIcon
                        name={item.id}
                        size={16}
                        color={isActive ? theme.accentInk : theme.railText}
                      />
                      <Text
                        style={[
                          styles.navText,
                          { color: isActive ? theme.accentInk : theme.railText },
                          isActive && styles.navTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                      {countBadge > 0 && (
                        <View style={styles.navCountBadge}>
                          <Text style={styles.navCountTxt}>{countBadge}</Text>
                        </View>
                      )}
                      {countBadge === 0 && showDot && (
                        <View
                          style={[
                            styles.navDot,
                            { backgroundColor: isActive ? theme.accentInk : theme.accent },
                          ]}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.sidebarFooter}>
              <SaveIndicator retrySave={retrySave} />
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
                  styles.exitBtn,
                  pressed && styles.navItemPressed,
                ]}
              >
                <Text style={styles.exitBtnTxt}>SAIR</Text>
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
            <View style={styles.centralShell}>
              <TacticsView
                team={team}
                opponentTeam={opponentTeam}
                initialLineup={syncedLineup}
                fullRoster={userRoster}
                restrictedIds={restrictedIds}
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
            <View style={styles.centralShell}>
              {listingPlayer?<LoanNegotiation season={season} listing player={listingPlayer} from={team.id} to={team.id} onUpdate={updateMarket} onClose={()=>setListing(undefined)}/>:<SquadView adjustment={loanAdjustment(season.activeLoans,team.id)}
                wages={{...season.wages,limits:{...season.wages.limits,[team.id]:season.wages.limits[team.id]-commitments(season).wages-wageAdjustment(season)+loanAdjustment(season.activeLoans,team.id)}}}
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
                budget={commitments(season).available}
                playerStats={season.playerStats}
                playerCondition={season.playerCondition}
                yellowCards={season.userYellowCards}
                suspendedIds={season.userSuspendedIds}
                injuries={season.userInjuries}
                transferListedIds={season.transferListedIds}
                loanListedIds={season.loanListedIds}
                saleOffers={season.incomingOffers}
                onSalePolicy={(id,mode,price)=>updateMarket(setSalePolicy(season,id,mode,price))}
                onListing={handleListing}
                onRelease={(id,share)=>{
                  const next=releasePlayer(season,id,share);
                  if (next===season) {
                    Alert.alert('Não foi possível rescindir','Confira o saldo e mantenha 18 jogadores próprios, incluindo um goleiro.');
                    return;
                  }
                  onCareerUpdated({...careerRef.current,season:next});
                }}
              />}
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
                onUpdateMarket={updateMarket}
                onStartScoutPlayer={handleStartScoutPlayer}
                onHireScout={handleHireScout}
                onCreateAssignment={handleCreateAssignment}
                onRespondIncomingOffer={handleRespondIncomingOffer}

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
                budget={commitments(season).available}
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
                budget={commitments(season).available}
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
                opponentRoster={eligible(matchDay.clubRosters[opponentTeam.id],team.id) ?? legacyCupRoster(opponentTeam.id, season.year)}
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
            <View style={styles.centralShell}>
              {/* Barra Superior (HUD) da Central */}
              <View
                style={[
                  styles.topHudBar,
                  {
                    backgroundColor: theme.hdrBg,
                    borderBottomColor: theme.accent,
                    paddingTop: Math.max(insets.top, 8),
                    paddingRight: Math.max(insets.right, isCompact ? 12 : 18),
                  },
                ]}
              >
                <View style={styles.hudClubLeft}>
                  <View style={styles.miniCrestWrap}>
                    <TeamCrest team={team} size={26} />
                  </View>
                  <View style={styles.hudClubMeta}>
                    <Text style={styles.clubTitle} numberOfLines={1}>
                      {team.name.toUpperCase()}
                    </Text>
                    <Text style={styles.dateLabel} numberOfLines={1}>
                      {formatDateIsoFull(season.currentDateIso).toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.hudRightStats}>
                  <View style={styles.hudStatBlock}>
                    <Text style={styles.hudStatLabel}>CAIXA</Text>
                    <Text style={[styles.hudStatValue, { color: theme.money }]} numberOfLines={1}>
                      {formatMoneyBRL(availableBudget)}
                    </Text>
                  </View>
                  <View style={styles.hudStatDivider} />
                  <View style={styles.hudStatBlock}>
                    <Text style={styles.hudStatLabel}>MORAL</Text>
                    <Text style={[styles.hudStatValue, { color: theme.accent }]}>
                      {moralePct}%
                    </Text>
                  </View>
                </View>
              </View>

              <View
                style={[
                  styles.centralBodyWrap,
                  isCompact && styles.centralBodyWrapCompact,
                  {
                    paddingRight: Math.max(insets.right, isCompact ? 10 : 14),
                    paddingBottom: Math.max(insets.bottom, 8),
                  },
                ]}
              >
                {resumeButton}

                <View style={[styles.centralBody, isCompact && styles.centralBodyCompact]}>
                {/* Coluna Esquerda: Próximo Jogo + Forma/Artilharia compacta */}
                <View style={styles.centralLeftCol}>

                  {/* Card Próximo Jogo (ocupa o espaço principal) */}
                  <View style={[styles.nextMatchCard, { backgroundColor: theme.heroShell, borderColor: theme.heroBorder }]}>
                    {season.isFinished ? (
                      <>
                        <View style={[styles.cardHeaderBar, { backgroundColor: theme.heroBar }]}>
                          <View style={styles.cardHeaderLeft}>
                            <View style={[styles.cardHeaderAccent, { backgroundColor: theme.accent }]} />
                            <Text style={styles.cardHeaderTitle}>
                              {seasonLabel(season.year, season.leagueName)} · {movementLabel(season)}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.finishedBody}>
                          <Text style={styles.matchHomeTeam} numberOfLines={1}>
                            Campeão: {season.standings[0]?.clubName}
                          </Text>
                          <Text style={styles.matchMeta}>
                            Sua posição final: {userPosition}º lugar ({season.standings.find((s) => s.clubId === team.id)?.points ?? 0} pts)
                          </Text>
                        </View>
                        <View style={[styles.actionBar, { backgroundColor: theme.heroBar }]}>
                          <Pressable
                            onPress={() => setActiveTab('resumo')}
                            style={({ pressed }) => [
                              styles.ctaButton,
                              { backgroundColor: theme.ctaPrimary },
                              pressed && styles.ctaButtonPressed,
                            ]}
                          >
                            <Text style={[styles.ctaButtonText, { color: theme.ctaPrimaryInk }]}>
                              RESUMO DA TEMPORADA {seasonLabel(season.year, season.leagueName)}
                            </Text>
                            <Text style={[styles.ctaButtonArrow, { color: theme.ctaPrimaryInk }]}>→</Text>
                          </Pressable>
                        </View>
                      </>
                    ) : (
                      <>
                        {/* Cabeçalho do Card de Confronto */}
                        <View style={[styles.cardHeaderBar, { backgroundColor: theme.heroBar }]}>
                          <View style={styles.cardHeaderLeft}>
                            <View style={[styles.cardHeaderAccent, { backgroundColor: theme.accent }]} />
                            {isCupMatchNext && <TrophyIcon size={12} color="#FACC15" />}
                            <Text style={styles.cardHeaderTitle} numberOfLines={1}>
                              {isCupMatchNext
                                ? `${(season.cup.name || nationalCupName(season.leagueName)).toUpperCase()} · ${season.pendingCupStage?.toUpperCase()}`
                                : season.currentRound > 38
                                ? 'PLAYOFF DE ACESSO · ' + (season.currentRound === 39 ? 'IDA' : 'VOLTA')
                                : `PRÓXIMO JOGO · RODADA ${season.currentRound}/${rounds(season.leagueName)}`}
                            </Text>
                          </View>
                          <View style={[styles.countdownPill, { backgroundColor: theme.accent }]}>
                            <Text style={[styles.countdownPillTxt, { color: theme.accentInk }]}>
                              {matchDayNow ? 'DIA DE JOGO' : `EM ${daysUntilMatch}D`}
                            </Text>
                          </View>
                        </View>

                        {/* Palco no Gramado sempre visível + barra/pop-up suave de simulação */}
                        <View style={styles.pitchStage}>
                          <PitchBackdrop />
                          <View style={styles.pitchOverlay} />

                          {centralSimOpen && !matchDayNow && (
                            <View style={styles.pitchSimProgressTrack}>
                              <Animated.View
                                style={[
                                  styles.simProgressFill,
                                  {
                                    backgroundColor: centralSimPauseAlert ? theme.accent : '#22C55E',
                                    width: simProgressAnim.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: ['0%', '100%'],
                                    }),
                                  },
                                ]}
                              />
                            </View>
                          )}

                          {(() => {
                            const homeT = isUserHome ? team : opponentTeam;
                            const awayT = isUserHome ? opponentTeam : team;
                            const homePos = isUserHome ? userPosition : opponentPosition;
                            const awayPos = isUserHome ? opponentPosition : userPosition;
                            const homeO = isUserHome ? userOvr : opponentOvr;
                            const awayO = isUserHome ? opponentOvr : userOvr;
                            return (
                              <>
                                <View style={styles.pitchTeamCol}>
                                  <View style={styles.heroCrestWrap}>
                                    <TeamCrest team={homeT} size={isCompact ? 38 : 44} />
                                  </View>
                                  <Text style={styles.heroTeamName} numberOfLines={1}>
                                    {homeT.name.toUpperCase()}
                                  </Text>
                                  <View style={styles.heroStatPill}>
                                    <Text style={styles.heroStatPillTxt}>
                                      CASA · {homePos > 0 ? `${homePos}º · ` : ''}OVR {homeO}
                                    </Text>
                                  </View>
                                </View>

                                <View style={styles.pitchCenterCol}>
                                  <View style={[styles.vsBadge, { backgroundColor: theme.accent }]}>
                                    <Text style={[styles.vsBadgeTxt, { color: theme.accentInk }]}>VS</Text>
                                  </View>
                                  <Pressable
                                    onPress={() => setScoutModalOpen(true)}
                                    style={({ pressed }) => [styles.scoutMiniBtn, pressed && styles.navItemPressed]}
                                  >
                                    <Text style={styles.scoutMiniTxt}>SCOUT</Text>
                                  </Pressable>
                                </View>

                                <View style={styles.pitchTeamCol}>
                                  <View style={styles.heroCrestWrap}>
                                    <TeamCrest team={awayT} size={isCompact ? 38 : 44} />
                                  </View>
                                  <Text style={styles.heroTeamName} numberOfLines={1}>
                                    {awayT.name.toUpperCase()}
                                  </Text>
                                  <View style={styles.heroStatPill}>
                                    <Text style={styles.heroStatPillTxt}>
                                      FORA · {awayPos > 0 ? `${awayPos}º · ` : ''}OVR {awayO}
                                    </Text>
                                  </View>
                                </View>
                              </>
                            );
                          })()}

                          {dayToast && (
                            <Animated.View
                              pointerEvents={dayToast.alert ? 'auto' : 'none'}
                              style={[
                                styles.dayToastBannerWrap,
                                {
                                  opacity: dayToastAnim,
                                  transform: [
                                    {
                                      translateY: dayToastAnim.interpolate({
                                        inputRange: [0, 1],
                                        outputRange: [8, 0],
                                      }),
                                    },
                                  ],
                                },
                              ]}
                            >
                              <Pressable
                                disabled={!dayToast.alert}
                                onPress={() => {
                                  if (!dayToast.alert) return;
                                  const target = dayToast.alert;
                                  handleCloseCentralSim();
                                  reviewAlert(target);
                                }}
                                style={({ pressed }) => [
                                  styles.dayToastBanner,
                                  {
                                    borderColor:
                                      dayToast.kind === 'match'
                                        ? '#22C55E'
                                        : dayToast.kind === 'alert'
                                        ? theme.accent
                                        : 'rgba(255,255,255,0.2)',
                                  },
                                  pressed && dayToast.alert && styles.navItemPressed,
                                ]}
                              >
                                <View
                                  style={[
                                    styles.dayToastChip,
                                    {
                                      backgroundColor:
                                        dayToast.kind === 'match' ? '#22C55E' : theme.accent,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.dayToastChipTxt,
                                      {
                                        color:
                                          dayToast.kind === 'match'
                                            ? '#042211'
                                            : theme.accentInk,
                                      },
                                    ]}
                                  >
                                    {dayToast.dateLabel}
                                  </Text>
                                </View>
                                <Text
                                  style={[
                                    styles.dayToastTxt,
                                    dayToast.kind === 'match' && { color: '#4ADE80' },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {dayToast.text}
                                </Text>
                                {dayToast.alert && (
                                  <Text style={[styles.dayToastAction, { color: theme.accent }]}>
                                    VER →
                                  </Text>
                                )}
                              </Pressable>
                            </Animated.View>
                          )}
                        </View>

                        {/* Faixa de Estádio + DM/Suspensos */}
                        <View style={[styles.matchMetaStrip, { backgroundColor: theme.heroBar }]}>
                          <Text style={styles.matchMetaStripTxt} numberOfLines={1}>
                            {isUserHome ? 'Casa' : 'Fora'} · {matchStadium}
                            {!matchDayNow && nextMatchDateIso ? ` · ${formatDateIsoShort(nextMatchDateIso)}` : ''}
                          </Text>
                          <View style={styles.matchHintsInline}>
                            {season.userSuspendedIds.length > 0 && (
                              <View style={styles.hintRow}>
                                <CardIcon size={11} color="#F87171" />
                                <Text style={styles.suspendedHint}>
                                  {season.userSuspendedIds.length} SUSP
                                </Text>
                              </View>
                            )}
                            {dmCount > 0 && (
                              <View style={styles.hintRow}>
                                <MedicalIcon size={11} color="#FB923C" />
                                <Text style={styles.dmHint}>{dmCount} DM</Text>
                              </View>
                            )}
                          </View>
                        </View>

                        {/* Barra de Ações: +1 Dia rápido OU Simular contínuo inline + Tática */}
                        <View style={[styles.actionBar, { backgroundColor: theme.heroBar }]}>
                          {matchDayNow ? (
                            <Pressable
                              onPress={() => handleSelectTab('tatica')}
                              style={({ pressed }) => [
                                styles.ctaButton,
                                { backgroundColor: theme.ctaPrimary },
                                pressed && styles.ctaButtonPressed,
                              ]}
                            >
                              <Text style={[styles.ctaButtonText, { color: theme.ctaPrimaryInk }]}>
                                DIA DE JOGO · PREPARAR EQUIPE
                              </Text>
                              <Text style={[styles.ctaButtonArrow, { color: theme.ctaPrimaryInk }]}>→</Text>
                            </Pressable>
                          ) : centralSimRunning ? (
                            <Pressable
                              onPress={handlePauseCentralSim}
                              style={({ pressed }) => [
                                styles.simPauseBtn,
                                pressed && styles.ctaButtonPressed,
                              ]}
                            >
                              <Text style={styles.simPauseBtnTxt}>PAUSAR SIMULAÇÃO</Text>
                            </Pressable>
                          ) : centralSimOpen ? (
                            <View style={styles.daySimBtnRow}>
                              {centralSimPauseAlert && (
                                <Pressable
                                  onPress={() => {
                                    const alertToOpen = centralSimPauseAlert;
                                    handleCloseCentralSim();
                                    reviewAlert(alertToOpen);
                                  }}
                                  style={({ pressed }) => [
                                    styles.daySkipBtn,
                                    { backgroundColor: theme.accent },
                                    pressed && styles.ctaButtonPressed,
                                  ]}
                                >
                                  <Text style={[styles.daySkipBtnTxt, { color: theme.accentInk }]}>
                                    VER AVISO →
                                  </Text>
                                </Pressable>
                              )}
                              <Pressable
                                onPress={() => handleStartCentralSim(true)}
                                style={({ pressed }) => [
                                  styles.dayStepBtn,
                                  { backgroundColor: theme.ctaPrimary },
                                  pressed && styles.ctaButtonPressed,
                                ]}
                              >
                                <Text style={[styles.dayStepBtnTxt, { color: theme.ctaPrimaryInk }]}>
                                  RETOMAR
                                </Text>
                              </Pressable>
                              <Pressable
                                onPress={handleCloseCentralSim}
                                style={({ pressed }) => [
                                  styles.dayPrepBtn,
                                  pressed && styles.ctaButtonPressed,
                                ]}
                              >
                                <Text style={styles.dayPrepBtnTxt}>FECHAR</Text>
                              </Pressable>
                            </View>
                          ) : (
                            <View style={styles.daySimBtnRow}>
                              <Pressable
                                onPress={handleAdvanceOneDay}
                                style={({ pressed }) => [
                                  styles.dayStepBtn,
                                  { backgroundColor: theme.ctaPrimary },
                                  pressed && styles.ctaButtonPressed,
                                ]}
                              >
                                <Text style={[styles.dayStepBtnTxt, { color: theme.ctaPrimaryInk }]}>
                                  +1 DIA
                                </Text>
                              </Pressable>

                              {daysUntilMatch > 1 && (
                                <Pressable
                                  onPress={() => handleStartCentralSim(false)}
                                  style={({ pressed }) => [
                                    styles.daySkipBtn,
                                    { backgroundColor: theme.ctaSec },
                                    pressed && styles.ctaButtonPressed,
                                  ]}
                                >
                                  <Text style={[styles.daySkipBtnTxt, { color: theme.ctaSecInk }]} numberOfLines={1}>
                                    SIMULAR ({daysUntilMatch}D)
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
                                <Text style={styles.dayPrepBtnTxt}>TÁTICA →</Text>
                              </Pressable>
                            </View>
                          )}
                        </View>
                      </>
                    )}
                  </View>

                  {/* Faixa Inferior Compacta: Forma Recente + Top 3 Artilheiros (sem scroll) */}
                  <View style={[styles.bottomStripCard, { backgroundColor: theme.panelBg, borderColor: theme.panelBorder }]}>
                    <View style={styles.bottomStripLeft}>
                      <View style={styles.miniStripHeader}>
                        <Text style={styles.miniStripTitle}>FORMA</Text>
                        <Text style={styles.formSummaryText}>
                          {formSummary.wins}V {formSummary.draws}E {formSummary.losses}D
                        </Text>
                      </View>
                      {season.userRecentForm.length === 0 ? (
                        <Text style={styles.emptyTiny}>Sem jogos ainda</Text>
                      ) : (
                        <View style={styles.formRow}>
                          {season.userRecentForm.map((item) => {
                            const badgeStyle =
                              item.result === 'V'
                                ? styles.formBadgeWin
                                : item.result === 'D'
                                ? styles.formBadgeLoss
                                : styles.formBadgeDraw;

                            return (
                              <View key={item.id} style={[styles.formBadge, badgeStyle]}>
                                <Text style={styles.formLetter}>{item.result}</Text>
                                <Text style={styles.formScore}>{item.score}</Text>
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>

                    <View style={styles.bottomStripDivider} />

                    <View style={styles.bottomStripRight}>
                      <View style={styles.miniStripHeader}>
                        <Text style={styles.miniStripTitle}>ARTILHARIA</Text>
                      </View>
                      {topScorers.length === 0 ? (
                        <Text style={styles.emptyTiny}>Sem gols ainda</Text>
                      ) : (
                        topScorers.slice(0, 3).map((p, i) => (
                          <View key={p.playerId} style={styles.scorerRow}>
                            <Text style={[styles.scorerPos, i === 0 && { color: theme.accent }]}>
                              {i + 1}.
                            </Text>
                            <Text style={[styles.scorerName, i === 0 && styles.scorerNameTop]} numberOfLines={1}>
                              {p.playerName}
                            </Text>
                            <Text style={[styles.scorerGoals, i === 0 && { color: theme.accent }]}>
                              {p.goals}G
                            </Text>
                          </View>
                        ))
                      )}
                    </View>
                  </View>
                </View>

                {/* Coluna Direita: Carrossel Classificação ↔ Calendário (arrastável + auto-alternância) */}
                <View style={styles.centralRightCol}>
                  <View style={[styles.panelCard, { backgroundColor: theme.panelBg, borderColor: theme.panelBorder }]}>
                    {/* Cabeçalho com abas clicáveis + indicadores de página */}
                    <View style={[styles.carouselHeader, { backgroundColor: theme.cardHdrBg }]}>
                      <View style={styles.carouselTabs}>
                        <Pressable
                          onPress={() => goToRightSlide(0, true)}
                          style={[
                            styles.carouselTabBtn,
                            rightSlide === 0 && { borderBottomColor: theme.accent },
                          ]}
                        >
                          <Text
                            style={[
                              styles.carouselTabTxt,
                              rightSlide === 0 && styles.carouselTabTxtActive,
                            ]}
                          >
                            CLASSIFICAÇÃO
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => goToRightSlide(1, true)}
                          style={[
                            styles.carouselTabBtn,
                            rightSlide === 1 && { borderBottomColor: theme.accent },
                          ]}
                        >
                          <Text
                            style={[
                              styles.carouselTabTxt,
                              rightSlide === 1 && styles.carouselTabTxtActive,
                            ]}
                          >
                            CALENDÁRIO
                          </Text>
                        </Pressable>
                      </View>

                      <View style={styles.carouselDots}>
                        <View
                          style={[
                            styles.carouselDot,
                            rightSlide === 0 && { backgroundColor: theme.accent, width: 14 },
                          ]}
                        />
                        <View
                          style={[
                            styles.carouselDot,
                            rightSlide === 1 && { backgroundColor: theme.accent, width: 14 },
                          ]}
                        />
                      </View>
                    </View>

                    {/* Páginas arrastáveis horizontalmente */}
                    <View
                      style={styles.carouselViewport}
                      onLayout={(e) => {
                        const w = e.nativeEvent.layout.width;
                        if (w > 0 && Math.abs(w - carouselWidth) > 1) {
                          setCarouselWidth(w);
                        }
                      }}
                    >
                      <ScrollView
                        ref={carouselRef}
                        horizontal
                        pagingEnabled
                        showsHorizontalScrollIndicator={false}
                        scrollEventThrottle={16}
                        onScrollBeginDrag={() => {
                          lastManualSlideRef.current = Date.now();
                        }}
                        onMomentumScrollEnd={(e) => {
                          if (carouselWidth <= 0) return;
                          const idx: 0 | 1 = Math.round(e.nativeEvent.contentOffset.x / carouselWidth) === 1 ? 1 : 0;
                          rightSlideRef.current = idx;
                          setRightSlide(idx);
                          lastManualSlideRef.current = Date.now();
                        }}
                      >
                        {/* Slide 0: Classificação */}
                        <View style={[styles.carouselPage, carouselWidth > 0 && { width: carouselWidth }]}>
                          <View style={styles.tableHeader}>
                            <Text style={[styles.th, styles.colPos]}>#</Text>
                            <Text style={[styles.th, styles.colClub]}>CLUBE</Text>
                            <Text style={[styles.th, styles.colNum]}>J</Text>
                            <Text style={[styles.th, styles.colNum]}>SG</Text>
                            <Text style={[styles.th, styles.colPts]}>PTS</Text>
                          </View>

                          <ScrollView
                            ref={standingsScrollRef}
                            style={styles.carouselListScroll}
                            nestedScrollEnabled
                            showsVerticalScrollIndicator={false}
                            onLayout={(e) => {
                              const h = e.nativeEvent.layout.height;
                              if (h > 0 && Math.abs(h - standingsHeight) > 1) {
                                setStandingsHeight(h);
                              }
                            }}
                          >
                            {season.standings.map((row, idx) => {
                              const pos = idx + 1;
                              const isUserClub = row.clubId === team.id;
                              const isG4 = pos <= (season.leagueName === 'Série B' ? 2 : 4);
                              const isZ4 = season.leagueName === 'Série A' && pos >= 17;
                              const rowTeam = getTeamById(row.clubId);
                              return (
                                <View
                                  key={row.clubId}
                                  style={[
                                    styles.tableRow,
                                    isUserClub && { backgroundColor: theme.rowHighlightBg },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.tdMuted,
                                      styles.colPos,
                                      !isUserClub && isG4 && styles.posG4,
                                      !isUserClub && isZ4 && styles.posZ4,
                                      !isUserClub && season.leagueName === 'Série B' && pos >= 3 && pos <= 6 && { color: '#FACC15' },
                                      isUserClub && { color: theme.rowHighlightText, fontFamily: 'Outfit_800ExtraBold' },
                                    ]}
                                  >
                                    {pos}
                                  </Text>
                                  <View style={[styles.clubCell, styles.colClub]}>
                                    <TeamCrest team={rowTeam} size={14} />
                                    <Text
                                      style={[
                                        styles.tdClub,
                                        isUserClub && { color: theme.rowHighlightText, fontFamily: 'Outfit_800ExtraBold' },
                                      ]}
                                      numberOfLines={1}
                                    >
                                      {row.clubName}
                                    </Text>
                                  </View>
                                  <Text
                                    style={[
                                      styles.tdMuted,
                                      styles.colNum,
                                      isUserClub && { color: theme.rowHighlightText, opacity: 0.85 },
                                    ]}
                                  >
                                    {row.played}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.tdMuted,
                                      styles.colNum,
                                      isUserClub && { color: theme.rowHighlightText, opacity: 0.9 },
                                    ]}
                                  >
                                    {row.gd > 0 ? `+${row.gd}` : row.gd}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.tdPts,
                                      styles.colPts,
                                      isUserClub && { color: theme.rowHighlightText, fontFamily: 'Outfit_800ExtraBold' },
                                    ]}
                                  >
                                    {row.points}
                                  </Text>
                                </View>
                              );
                            })}
                          </ScrollView>
                        </View>

                        {/* Slide 1: Calendário (sem scroll, preenchendo a altura exata) */}
                        <View style={[styles.carouselPage, carouselWidth > 0 && { width: carouselWidth }]}>
                          <View style={styles.calendarFillList}>
                            {upcomingSchedule.length === 0 ? (
                              <Text style={styles.emptySmall}>Última rodada da temporada.</Text>
                            ) : (
                              (() => {
                                const maxRows =
                                  standingsHeight > 0
                                    ? Math.max(4, Math.min(8, Math.floor((standingsHeight + 20) / 36)))
                                    : 6;
                                const visibleItems = upcomingSchedule.slice(0, maxRows);
                                return visibleItems.map((item, idx) => {
                                  const oppTeam = item.opponentId ? getTeamById(item.opponentId) : undefined;
                                  const isCup = Boolean(item.cupStage);
                                  return (
                                    <View
                                      key={item.id}
                                      style={[
                                        styles.upcomingRow,
                                        styles.upcomingRowFill,
                                        idx > 0 && styles.upcomingRowBorder,
                                        isCup && {
                                          backgroundColor: theme.panelSub,
                                          borderColor: theme.accent,
                                          borderWidth: 1,
                                          borderTopWidth: 1,
                                          borderRadius: 3,
                                          paddingHorizontal: 6,
                                          marginVertical: 1,
                                        },
                                      ]}
                                    >
                                      <View
                                        style={[
                                          styles.upcomingDateWrap,
                                          isCup && { backgroundColor: theme.accent, borderRadius: 2, paddingVertical: 1 },
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.upcomingDate,
                                            isCup && { color: theme.accentInk, fontFamily: 'Outfit_800ExtraBold', textAlign: 'center' },
                                          ]}
                                        >
                                          {isCup ? 'COPA' : item.dateLabel.toUpperCase()}
                                        </Text>
                                      </View>
                                      {oppTeam && (
                                        <View style={styles.miniRowCrest}>
                                          <TeamCrest team={oppTeam} size={15} />
                                        </View>
                                      )}
                                      <Text style={styles.upcomingOpponent} numberOfLines={1}>
                                        {item.opponentName}
                                      </Text>
                                      <Text style={styles.upcomingVenue}>{item.venue.toUpperCase()}</Text>
                                      <Text style={styles.upcomingTime} numberOfLines={1}>
                                        {item.label}
                                      </Text>
                                    </View>
                                  );
                                });
                              })()
                            )}
                          </View>
                        </View>
                      </ScrollView>
                    </View>
                  </View>
                </View>
                </View>
              </View>
            </View>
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
  bg: '#151821',
  sidebar: '#10131B',
  card: '#1C202B',
  cardHdr: '#11141C',
  border: '#2B3142',
  rowBorder: 'rgba(255, 255, 255, 0.07)',
  green: '#22C55E',
  danger: '#E63946',
  text: '#F8FAFC',
  textMuted: '#9CA3AF',
  textDim: '#6B7280',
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
    opacity: 0.025,
  },
  layout: {
    flex: 1,
    flexDirection: 'row',
  },
  sidebar: {
    width: 86,
    backgroundColor: COLORS.sidebar,
    borderRightWidth: 1,
    borderRightColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 6,
    paddingVertical: 10,
    justifyContent: 'space-between',
  },
  sidebarCompact: {
    width: 76,
    paddingHorizontal: 5,
  },
  navList: {
    gap: 4,
    paddingBottom: 8,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: 3,
    position: 'relative',
  },
  navItemPressed: {
    opacity: 0.78,
  },
  navText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginTop: 3,
  },
  navTextActive: {
    fontFamily: 'Outfit_800ExtraBold',
  },
  navDot: {
    position: 'absolute',
    top: 5,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: 1,
  },
  navCountBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    backgroundColor: COLORS.danger,
    borderRadius: 2,
    paddingHorizontal: 4,
    paddingVertical: 1,
    minWidth: 15,
    alignItems: 'center',
  },
  navCountTxt: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
  },
  sidebarFooter: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    gap: 6,
  },
  sidebarLeague: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  exitBtn: {
    width: '100%',
    paddingVertical: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
  },
  exitBtnTxt: {
    color: '#FDA4AF',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 1,
  },
  centralShell: {
    flex: 1,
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
  hudClubLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  miniCrestWrap: {
    marginRight: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudClubMeta: {
    flex: 1,
    minWidth: 0,
  },
  hudTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  clubTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  posBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 2,
  },
  posBadgeTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  dateLabel: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
    letterSpacing: 0.5,
    marginTop: 1,
  },
  hudRightStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hudStatBlock: {
    alignItems: 'flex-end',
  },
  hudStatLabel: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
    letterSpacing: 1,
  },
  hudStatValue: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  hudStatDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  newsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  newsBtnTxt: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.6,
  },
  newsCountPill: {
    backgroundColor: COLORS.danger,
    borderRadius: 2,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  newsCountTxt: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
  },
  main: {
    flex: 1,
  },
  mainContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    flexGrow: 1,
  },
  mainContentCompact: {
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  resumeCalendar: {
    paddingVertical: 8,
    alignItems: 'center',
    backgroundColor: '#143928',
    borderWidth: 1,
    borderColor: '#22C55E',
    borderRadius: 3,
    marginBottom: 8,
  },
  resumeLabel: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
    color: '#4ADE80',
    letterSpacing: 0.4,
  },
  centralBodyWrap: {
    flex: 1,
    gap: 6,
    paddingLeft: 12,
    paddingTop: 6,
    minHeight: 0,
  },
  centralBodyWrapCompact: {
    gap: 5,
    paddingLeft: 8,
    paddingTop: 5,
  },
  centralBody: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 0,
  },
  centralBodyCompact: {
    gap: 8,
  },
  centralLeftCol: {
    flex: 1.15,
    gap: 8,
    minHeight: 0,
  },
  centralRightCol: {
    flex: 1,
    minHeight: 0,
  },
  compactNoticesWrap: {
    marginBottom: -4,
  },
  bottomStripCard: {
    borderRadius: 4,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 8,
  },
  bottomStripLeft: {
    flex: 1.05,
    justifyContent: 'center',
  },
  bottomStripRight: {
    flex: 0.95,
    justifyContent: 'center',
  },
  bottomStripDivider: {
    width: 1,
    backgroundColor: COLORS.rowBorder,
  },
  miniStripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  miniStripTitle: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    letterSpacing: 0.8,
  },
  emptyTiny: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
  },
  carouselHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  carouselTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  carouselTabBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  carouselTabTxt: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.7,
  },
  carouselTabTxtActive: {
    color: COLORS.text,
  },
  carouselDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  carouselDot: {
    width: 6,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  carouselViewport: {
    flex: 1,
    minHeight: 0,
  },
  carouselPage: {
    flex: 1,
    padding: 8,
  },
  carouselListScroll: {
    flex: 1,
  },
  calendarFillList: {
    flex: 1,
  },
  upcomingRowFill: {
    flex: 1,
    paddingVertical: 0,
  },
  nextMatchCard: {
    flex: 1,
    borderRadius: 4,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  panelCard: {
    flex: 1,
    borderRadius: 4,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    gap: 8,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  cardHeaderAccent: {
    width: 4,
    height: 13,
    borderRadius: 1,
  },
  cardHeaderTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
    letterSpacing: 0.8,
    flexShrink: 1,
  },
  cardHeaderSub: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  countdownPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 2,
  },
  countdownPillTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
  pitchStage: {
    flex: 1,
    minHeight: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
    position: 'relative',
    overflow: 'hidden',
  },
  pitchOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(7, 16, 12, 0.24)',
  },
  pitchTeamCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  heroCrestWrap: {
    marginBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTeamName: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13.5,
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  heroStatPill: {
    marginTop: 5,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  heroStatPillTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    fontVariant: ['tabular-nums'],
  },
  pitchCenterCol: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 56,
    gap: 8,
  },
  vsBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 2,
  },
  vsBadgeTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    letterSpacing: 1.2,
  },
  scoutMiniBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  scoutMiniTxt: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
    letterSpacing: 0.8,
  },
  matchMetaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 8,
  },
  matchMetaStripTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
    flex: 1,
  },
  matchHintsInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  suspendedHint: {
    color: '#F87171',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.4,
  },
  dmHint: {
    color: '#FB923C',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.4,
  },
  actionBar: {
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  finishedBody: {
    padding: 14,
    gap: 4,
  },
  matchHomeTeam: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 18,
  },
  matchMeta: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
  },
  ctaButton: {
    borderRadius: 3,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaButtonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.99 }],
  },
  ctaButtonText: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    letterSpacing: 0.7,
  },
  ctaButtonArrow: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
  },
  daySimBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dayStepBtn: {
    flex: 0.9,
    borderRadius: 3,
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayStepBtnTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
    letterSpacing: 0.6,
  },
  daySkipBtn: {
    flex: 1.25,
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySkipBtnTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    letterSpacing: 0.5,
  },
  simPauseBtn: {
    borderRadius: 3,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2212',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  simPauseBtnTxt: {
    color: '#FBBF24',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
    letterSpacing: 0.8,
  },
  simLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 1,
  },
  pitchSimProgressTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    zIndex: 5,
  },
  simProgressFill: {
    height: '100%',
  },
  pitchSimLivePill: {
    position: 'absolute',
    top: 7,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(14, 16, 23, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.45)',
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    zIndex: 5,
  },
  pitchSimLiveTxt: {
    color: '#4ADE80',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
    letterSpacing: 0.8,
  },
  dayToastBannerWrap: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 6,
  },
  dayToastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(14, 16, 23, 0.94)',
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  dayToastAction: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
  dayToastChip: {
    borderRadius: 2,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  dayToastChipTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    fontVariant: ['tabular-nums'],
  },
  dayToastTxt: {
    flex: 1,
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  dayPrepBtn: {
    flex: 0.9,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 3,
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPrepBtnTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
    letterSpacing: 0.5,
  },
  panelBody: {
    padding: 8,
    flex: 1,
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.rowBorder,
    marginBottom: 3,
  },
  th: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.7,
  },
  standingsScroll: {
    maxHeight: 176,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.rowBorder,
  },
  colPos: {
    width: 20,
  },
  colClub: {
    flex: 1,
  },
  clubCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 4,
  },
  colNum: {
    width: 28,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  colPts: {
    width: 34,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  tdMuted: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
  },
  tdClub: {
    color: COLORS.text,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    flexShrink: 1,
  },
  tdPts: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
  },
  posG4: {
    color: '#22C55E',
    fontFamily: 'Outfit_800ExtraBold',
  },
  posZ4: {
    color: '#F87171',
    fontFamily: 'Outfit_800ExtraBold',
  },
  upcomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    gap: 6,
  },
  upcomingRowBorder: {
    borderTopWidth: 1,
    borderTopColor: COLORS.rowBorder,
  },
  upcomingDateWrap: {
    width: 48,
  },
  upcomingDate: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  miniRowCrest: {
    width: 16,
    alignItems: 'center',
  },
  upcomingOpponent: {
    color: COLORS.text,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
    flex: 1,
  },
  upcomingVenue: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    width: 34,
    textAlign: 'right',
  },
  upcomingTime: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
    width: 52,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  formSummaryText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
  formRow: {
    flexDirection: 'row',
    gap: 6,
  },
  formBadge: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formBadgeWin: {
    backgroundColor: '#16A34A',
  },
  formBadgeDraw: {
    backgroundColor: '#64748B',
  },
  formBadgeLoss: {
    backgroundColor: '#E63946',
  },
  formLetter: {
    color: '#FFFFFF',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    lineHeight: 14,
  },
  formScore: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  emptySmall: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
    paddingVertical: 8,
  },
  scorersSection: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.rowBorder,
    gap: 4,
  },
  scorersHeader: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  scorerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scorerPos: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    width: 16,
  },
  scorerName: {
    flex: 1,
    color: COLORS.text,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
  },
  scorerNameTop: {
    fontFamily: 'Outfit_800ExtraBold',
  },
  scorerGoals: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
});
