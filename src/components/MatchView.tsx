import {runResponsive} from '../engine/simulationTask';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  Vibration,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { computeFormationLabel, buildBestSquadFromRoster } from '../data/squadMock';
import { RosterPlayer } from '../engine/marketEngine';
import { createMatchTeamInput } from '../engine/matchEngine';
import {
  Agent2D,
  applySubstitutions2D,
  computeMatchRatings,
  createSim2DWorld,
  dismissInjuryWithoutSub,
  extractHomeFinalStamina,
  fastForwardSteps,
  getInitialMentalityForStyle,
  LIVE_MENTALITIES,
  LiveMentality,
  setHomeMentality2D,
  startSecondHalf2D,
  stepSim2D,
} from '../engine/matchSim2D';
import { Team } from '../types/game';
import { GoalType, MatchEvent, MatchState, TeamLineupConfig } from '../types/match';
import { TeamCrest } from './TeamCrest';
import { MatchPitch2D, MatchPitch2DHandle } from './MatchPitch2D';
import { MatchSubModal } from './MatchSubModal';
import { MatchPostGameModal } from './MatchPostGameModal';
import { PenaltyShootoutModal } from './PenaltyShootoutModal';
import { BallIcon } from './Icons';

interface MatchViewProps {
  homeTeam: Team;
  awayTeam: Team;
  userSide?: 'home' | 'away';
  stadium?: string;
  round?: number;
  homeLineup?: TeamLineupConfig;
  opponentStyle?: TeamLineupConfig['tacticalStyle'];
  opponentRoster?: RosterPlayer[];
  initialStamina?: Record<string, number>;
  homeMorale?: number;
  opponentMorale?: number;
  isKnockout?: boolean;
  firstLeg?: boolean;
  carry?: {home:number;away:number};
  knockoutStageLabel?: string;
  onExitMatch?: () => void;
  onMatchFinished?: (
    finalState: MatchState,
    finalStamina: Record<string, number>,
    injuredIds: string[],
    penalties?: { home: number; away: number },
    userRatings?: { playerId: string; playerName: string; rating: number }[]
  ) => void;
}

type SimSpeed = 1 | 2 | 4 | 8;
type CenterView = '2d' | 'stats';

function getGoalTag(goalType?: GoalType): string {
  switch (goalType) {
    case 'penalty':
      return ' (P)';
    case 'free_kick':
      return ' (Falta)';
    case 'olympic':
      return ' (Olímpico)';
    default:
      return '';
  }
}

function getEventBadge(event: MatchEvent): {
  label: string;
  bg: string;
  color: string;
} {
  switch (event.type) {
    case 'goal':
      if (event.goalType === 'olympic') {
        return { label: 'OLÍMPICO', bg: 'rgba(250, 204, 21, 0.22)', color: '#FDE047' };
      }
      if (event.goalType === 'free_kick') {
        return { label: 'GOL FALTA', bg: 'rgba(92, 225, 184, 0.22)', color: '#5CE1B8' };
      }
      if (event.goalType === 'penalty') {
        return { label: 'PÊNALTI', bg: 'rgba(92, 225, 184, 0.22)', color: '#5CE1B8' };
      }
      return { label: 'GOL', bg: 'rgba(92, 225, 184, 0.22)', color: '#5CE1B8' };
    case 'yellow_card':
      return { label: 'AMARELO', bg: 'rgba(250, 204, 21, 0.18)', color: '#FACC15' };
    case 'second_yellow':
      return { label: '2º AMAR.', bg: 'rgba(248, 113, 113, 0.22)', color: '#F87171' };
    case 'red_card':
      return { label: 'VERMELHO', bg: 'rgba(248, 113, 113, 0.24)', color: '#F87171' };
    case 'injury':
      return { label: 'LESÃO', bg: 'rgba(251, 146, 60, 0.22)', color: '#FB923C' };
    case 'substitution':
      return { label: 'SUBST.', bg: 'rgba(92, 225, 184, 0.16)', color: '#5CE1B8' };
    case 'shot_saved':
      return { label: 'DEFESA', bg: 'rgba(56, 189, 248, 0.16)', color: '#38BDF8' };
    case 'penalty_missed':
      return { label: 'PÊNALTI X', bg: 'rgba(251, 146, 60, 0.2)', color: '#FB923C' };
    case 'offside':
      return { label: 'IMPED.', bg: 'rgba(251, 146, 60, 0.2)', color: '#FB923C' };
    case 'shot_off_target':
      return { label: 'CHUTE', bg: 'rgba(148, 163, 184, 0.12)', color: '#94A3B8' };
    case 'tactical_change':
      return { label: 'TÁTICA', bg: 'rgba(56, 189, 248, 0.16)', color: '#38BDF8' };
    case 'foul':
      return { label: 'FALTA', bg: 'rgba(148, 163, 184, 0.12)', color: '#94A3B8' };
    case 'kickoff':
    case 'half_time':
    case 'second_half_start':
    case 'full_time':
      return { label: 'APITO', bg: 'rgba(255, 255, 255, 0.1)', color: '#E2E8F0' };
    default:
      return { label: 'LANCE', bg: 'rgba(148, 163, 184, 0.12)', color: '#94A3B8' };
  }
}

function getSafeClubColor(team: Team, fallback: string): string {
  const hex = team.primaryColor.toUpperCase();
  if (hex === '#000000' || hex === '#111111') {
    return team.accentColor && team.accentColor.toUpperCase() !== '#000000'
      ? team.accentColor
      : fallback;
  }
  return team.primaryColor;
}

interface LineupPanelProps {
  team: Team;
  accentColor: string;
  formation: string;
  agents: Agent2D[];
  ballOwnerId: string | null;
  goalsByPlayer: Record<string, number>;
  align: 'left' | 'right';
  panelWidth: number;
}

// O motor altera os agentes em tempo real. Só passamos valores visíveis para a linha.
const LivePlayer=React.memo(function LivePlayer({
  name,number,goals,isRight,hasBall,injured,sentOff,yellowCards,stamina,staminaColor
}:Pick<Agent2D,'name'|'number'|'injured'|'sentOff'|'yellowCards'|'stamina'> & {
  goals:number;isRight:boolean;hasBall:boolean;staminaColor:string;
}){
  return (
    <View
      style={[
        styles.lineupRowWrap,
        hasBall && styles.lineupRowActive,
        sentOff && styles.lineupRowOut,
      ]}
    >
      <View
        style={[styles.lineupRow, isRight && styles.lineupRowRight]}
      >
        <Text style={styles.lineupNum}>{number}</Text>
        <Text
          style={[
            styles.lineupName,
            isRight && styles.textRight,
            hasBall && styles.lineupNameActive,
            sentOff && styles.lineupNameOut,
          ]}
          numberOfLines={1}
        >
          {name}
        </Text>

        <View style={styles.lineupIcons}>
          {goals > 0 && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
              <BallIcon size={10} color="#5CE1B8" />
              {goals > 1 && (
                <Text style={styles.goalIcon}>{goals}</Text>
              )}
            </View>
          )}
          {yellowCards === 1 && !sentOff && (
            <View style={styles.miniYellow} />
          )}
          {sentOff && <View style={styles.miniRed} />}
          {injured && !sentOff && (
            <Text style={styles.injuryIcon}>+</Text>
          )}
        </View>
      </View>
      {!sentOff && (
        <View style={styles.staminaTrack}>
          <View
            style={[
              styles.staminaFill,
              {
                width: `${stamina}%`,
                backgroundColor: staminaColor,
              },
            ]}
          />
        </View>
      )}
    </View>
  );
});

function LineupPanel({
  team,
  accentColor,
  formation,
  agents,
  ballOwnerId,
  goalsByPlayer,
  align,
  panelWidth,
}: LineupPanelProps) {
  const isRight = align === 'right';
  return (
    <View style={[styles.lineupCard, { width: panelWidth }]}>
      <View
        style={[
          styles.lineupHeader,
          { borderBottomColor: accentColor },
          isRight && styles.lineupHeaderRight,
        ]}
      >
        <Text style={styles.lineupClub} numberOfLines={1}>
          {team.shortName}
        </Text>
        <Text style={styles.lineupForm}>{formation}</Text>
      </View>

      <ScrollView
        style={styles.lineupScroll}
        contentContainerStyle={styles.lineupList}
        showsVerticalScrollIndicator={false}
      >
        {agents.map(a=>(
          <LivePlayer key={a.id} name={a.name} number={a.number} goals={goalsByPlayer[a.id]??0}
            isRight={isRight} hasBall={ballOwnerId===a.id} injured={a.injured} sentOff={a.sentOff}
            yellowCards={a.yellowCards} stamina={Math.round(a.stamina)}
            staminaColor={a.stamina>=60?'#5CE1B8':a.stamina>=38?'#FACC15':'#F87171'} />
        ))}
      </ScrollView>
    </View>
  );
}

export function MatchView({
  homeTeam,
  awayTeam,
  userSide = 'home',
  round = 1,
  homeLineup,
  opponentRoster,
  opponentStyle,
  initialStamina,
  homeMorale = 70,
  opponentMorale = 70,
  isKnockout = false,
  firstLeg = false, carry,
  knockoutStageLabel = 'Mata-Mata',
  onExitMatch,
  onMatchFinished,
}: MatchViewProps) {
  const { width } = useWindowDimensions();
  const lineupWidth = width < 760 ? 116 : 144;
  const userTeam = userSide === 'home' ? homeTeam : awayTeam;

  const oppDynamicSquad = useMemo(
    () =>
      ({
        ...(opponentRoster ? buildBestSquadFromRoster(opponentRoster, initialStamina) : {}),
        tacticalStyle: opponentStyle,
        morale: opponentMorale,
      }),
    [opponentRoster, initialStamina, opponentStyle, opponentMorale]
  );

  const homeInput = useMemo(
    () =>
      userSide === 'home'
        ? createMatchTeamInput(homeTeam, {
            formation: homeLineup?.formation,
            tacticalStyle: homeLineup?.tacticalStyle,
            starters: homeLineup?.starters,
            bench: homeLineup?.bench,
            slots: homeLineup?.slots,
            effectivePositions: homeLineup?.effectivePositions,
            setPieceTakers: homeLineup?.setPieceTakers,
          })
        : createMatchTeamInput(homeTeam, oppDynamicSquad),
    [homeTeam, homeLineup, userSide, oppDynamicSquad]
  );

  const awayInput = useMemo(
    () =>
      userSide === 'away'
        ? createMatchTeamInput(awayTeam, {
            formation: homeLineup?.formation,
            tacticalStyle: homeLineup?.tacticalStyle,
            starters: homeLineup?.starters,
            bench: homeLineup?.bench,
            slots: homeLineup?.slots,
            effectivePositions: homeLineup?.effectivePositions,
            setPieceTakers: homeLineup?.setPieceTakers,
          })
        : createMatchTeamInput(awayTeam, oppDynamicSquad),
    [awayTeam, homeLineup, userSide, oppDynamicSquad]
  );

  const [world, setWorld] = useState(() =>
    createSim2DWorld(homeInput, awayInput, initialStamina, homeMorale, userSide)
  );
  const pitchRef = useRef<MatchPitch2DHandle | null>(null);
  const [, setFrameTick] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<SimSpeed>(2);
  const initialMentality = useMemo(
    () => getInitialMentalityForStyle(homeLineup?.tacticalStyle),
    [homeLineup?.tacticalStyle]
  );
  const [mentality, setMentality] = useState<LiveMentality>(initialMentality);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [centerView, setCenterView] = useState<CenterView>('2d');
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [shootoutOpen, setShootoutOpen] = useState(false);
  const [shootoutResult, setShootoutResult] = useState<{
    home: number;
    away: number;
  } | null>(null);
  const [postGameOpen, setPostGameOpen] = useState(false);
  const [resumeAfterSub, setResumeAfterSub] = useState(false);

  // A simulação é criada uma vez por partida. Só os controles mudam durante o loop.
  const needsPenalties = React.useCallback((score: MatchState['score']) => isKnockout && !firstLeg &&
    score.home + (carry?.home ?? 0) === score.away + (carry?.away ?? 0), [isKnockout,firstLeg,carry]);
  const simulating=useRef(false);
  const controls = useRef({ speed, hapticsEnabled, needsPenalties, shootoutResult });
  React.useLayoutEffect(() => {
    controls.current = { speed, hapticsEnabled, needsPenalties, shootoutResult };
  }, [speed, hapticsEnabled, needsPenalties, shootoutResult]);

  // Loop contínuo ~60fps: move os 22 botões e a bola via Animated.Value (ZERO re-render do React!)
  // e só re-renderiza a UI quando muda minuto, evento, modo, portador da bola ou a cada 350ms.
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    let lastTime = Date.now();
    let lastUiSync = lastTime;

    const w0 = world;
    let lastClock = w0.state.clockLabel;
    let lastEventsLen = w0.state.events.length;
    let lastPlayMode = w0.playMode;
    let lastOwnerId = w0.ball.ownerId;

    const loop = () => {
      if(simulating.current)return;
      const now = Date.now();
      const rawDt = Math.min(0.035, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const steps = controls.current.speed;
      let shouldStop = false;

      for (let i = 0; i < steps; i += 1) {
        stepSim2D(world, rawDt);

        if (world.pendingInterruption) {
          shouldStop = true;
          setIsPlaying(false);
          setResumeAfterSub(true);
          setSubModalOpen(true);
          break;
        }

        if (
          world.state.phase === 'half_time' ||
          world.state.phase === 'full_time'
        ) {
          shouldStop = true;
          setIsPlaying(false);
          if (world.state.phase === 'full_time') {
            if (
              controls.current.needsPenalties(world.state.score) &&
              !controls.current.shootoutResult
            ) {
              setShootoutOpen(true);
            } else {
              setPostGameOpen(true);
            }
          }
          break;
        }
      }

      // Atualiza posições 2D diretamente nos Animated.Values (liso 60fps!)
      pitchRef.current?.syncPositions(world.agents, world.ball);

      // Só re-renderiza o React quando realmente mudou alguma informação de UI
      const uiChanged =
        shouldStop ||
        world.state.events.length !== lastEventsLen ||
        world.playMode !== lastPlayMode ||
        (now - lastUiSync >= 85 &&
          (world.state.clockLabel !== lastClock || world.ball.ownerId !== lastOwnerId)) ||
        now - lastUiSync >= 350;

      if (uiChanged) {
        // Vibração tátil (dispara Vibration + expo-haptics juntos para garantir funcionamento no Android/iOS)
        if (controls.current.hapticsEnabled && world.state.events.length > lastEventsLen) {
          const newEvs = world.state.events.slice(lastEventsLen);
          for (const ev of newEvs) {
            if (ev.type === 'goal') {
              Vibration.vibrate([0, 110, 60, 140]);
              Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Success
              ).catch(() => {});
              break;
            }
            if (
              ev.type === 'red_card' ||
              ev.type === 'second_yellow' ||
              ev.type === 'penalty_missed'
            ) {
              Vibration.vibrate(140);
              Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Warning
              ).catch(() => {});
              break;
            }
            if (ev.type === 'full_time') {
              Vibration.vibrate(100);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
              break;
            }
          }
        }
        lastClock = world.state.clockLabel;
        lastEventsLen = world.state.events.length;
        lastPlayMode = world.playMode;
        lastOwnerId = world.ball.ownerId;
        lastUiSync = now;
        setFrameTick((t) => t + 1);
      }

      if (!shouldStop) {
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, world]);

  const matchState = world.state;
  const userSubTracker = world.subs[userSide];
  const subsLeft = Math.max(0, userSubTracker.max - userSubTracker.used);

  const latestEvent =
    matchState.events.length > 0
      ? matchState.events[matchState.events.length - 1]
      : undefined;

  const liveFormation = computeFormationLabel(world.agents
    .filter(a => a.side === userSide && !a.sentOff && !a.injured)
    .map(a => a.position));
  const homeAgents = world.agents.filter((a) => a.side === 'home');
  const awayAgents = world.agents.filter((a) => a.side === 'away');

  const eventCount = matchState.events.length;
  const { goalsByPlayer, homeGoals, awayGoals } = useMemo(() => {
    const byPlayer: Record<string, number> = {};
    const goals = { home: [] as MatchEvent[], away: [] as MatchEvent[] };
    for (let i = 0; i < eventCount; i++) {
      const event = matchState.events[i];
      if (event.type !== 'goal') continue;
      if (event.playerId) byPlayer[event.playerId] = (byPlayer[event.playerId] ?? 0) + 1;
      if (event.side) goals[event.side].push(event);
    }
    return { goalsByPlayer: byPlayer, homeGoals: goals.home, awayGoals: goals.away };
  }, [matchState.events, eventCount]);

  const handleTogglePlay = () => {
    const w = world;
    if (w.state.phase === 'full_time') {
      if (onMatchFinished) {
        if (
          needsPenalties(w.state.score) &&
          !shootoutResult
        ) {
          setShootoutOpen(true);
        } else {
          setPostGameOpen(true);
        }
      } else {
        setShootoutResult(null);
        setMentality(initialMentality);
        setWorld(createSim2DWorld(homeInput, awayInput, initialStamina, homeMorale, userSide));
        setFrameTick((t) => t + 1);
        setIsPlaying(true);
      }
      return;
    }
    if (w.state.phase === 'half_time') {
      startSecondHalf2D(w);
      setFrameTick((t) => t + 1);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  };

  const handleCycleMentality = () => {
    const idx = LIVE_MENTALITIES.indexOf(mentality);
    const next = LIVE_MENTALITIES[(idx + 1) % LIVE_MENTALITIES.length];
    setMentality(next);
    setHomeMentality2D(world, next);
  };

  const handleOpenSubs = () => {
    if (matchState.phase === 'full_time') return;
    setResumeAfterSub(isPlaying);
    setIsPlaying(false);
    setSubModalOpen(true);
  };

  const closePlan = () => {
    setSubModalOpen(false);
    if (resumeAfterSub && !world.pendingInterruption &&
        world.state.phase !== 'half_time' && world.state.phase !== 'full_time') {
      setIsPlaying(true);
    }
  };

  const handleDismissSubModal = () => {
    const w = world;
    if (w.pendingInterruption?.type === 'injury') {
      dismissInjuryWithoutSub(w, userSide, w.pendingInterruption.playerId);
    } else if (w.pendingInterruption) {
      applySubstitutions2D(w, userSide, []);
    }
    closePlan();
  };

  const [finishing,setFinishing]=useState(false);
  useEffect(()=>()=>{simulating.current=false;},[]);
  const handleSimulateEnd = async () => {
    if(simulating.current)return;
    simulating.current=true;
    setFinishing(true);
    setIsPlaying(false);
    setSubModalOpen(false);
    await runResponsive(fastForwardSteps(world),()=>!simulating.current);
    if(!simulating.current)return;
    simulating.current=false;
    setFinishing(false);
    setFrameTick((t) => t + 1);
    const w = world;
    if (
      needsPenalties(w.state.score) &&
      !shootoutResult
    ) {
      setShootoutOpen(true);
    } else {
      setPostGameOpen(true);
    }
  };

  const handleReset = () => {
    setIsPlaying(false);
    setSubModalOpen(false);
    setShootoutOpen(false);
    setShootoutResult(null);
    setPostGameOpen(false);
    setMentality(initialMentality);
    setWorld(createSim2DWorld(homeInput, awayInput, initialStamina, homeMorale, userSide));
    setFrameTick((t) => t + 1);
  };

  const playLabel =
    matchState.phase === 'pre_match'
      ? '▶ Iniciar'
      : matchState.phase === 'half_time'
      ? '▶ 2º Tempo'
      : matchState.phase === 'full_time'
      ? onMatchFinished
        ? 'Resumo / Avançar'
        : '↻ Revanche'
      : isPlaying
      ? '❚❚ Pausar'
      : '▶ Continuar';

  const progressPct = Math.min(100, (matchState.minute / 90) * 100);
  const homeBarColor = getSafeClubColor(homeTeam, '#5CE1B8');
  const awayBarColor = getSafeClubColor(awayTeam, '#94A3B8');

  const statRows: {
    label: string;
    home: number | string;
    away: number | string;
    homeRatio: number;
  }[] = centerView==='2d'?[]:[
    {
      label: 'Posse de bola',
      home: `${matchState.stats.home.possessionPct}%`,
      away: `${matchState.stats.away.possessionPct}%`,
      homeRatio: matchState.stats.home.possessionPct / 100,
    },
    {
      label: 'Chutes',
      home: matchState.stats.home.shots,
      away: matchState.stats.away.shots,
      homeRatio:
        matchState.stats.home.shots + matchState.stats.away.shots > 0
          ? matchState.stats.home.shots /
            (matchState.stats.home.shots + matchState.stats.away.shots)
          : 0.5,
    },
    {
      label: 'Chutes no gol',
      home: matchState.stats.home.shotsOnTarget,
      away: matchState.stats.away.shotsOnTarget,
      homeRatio:
        matchState.stats.home.shotsOnTarget +
          matchState.stats.away.shotsOnTarget >
        0
          ? matchState.stats.home.shotsOnTarget /
            (matchState.stats.home.shotsOnTarget +
              matchState.stats.away.shotsOnTarget)
          : 0.5,
    },
    {
      label: 'Faltas',
      home: matchState.stats.home.fouls,
      away: matchState.stats.away.fouls,
      homeRatio:
        matchState.stats.home.fouls + matchState.stats.away.fouls > 0
          ? matchState.stats.home.fouls /
            (matchState.stats.home.fouls + matchState.stats.away.fouls)
          : 0.5,
    },
    {
      label: 'Impedimentos',
      home: matchState.stats.home.offsides,
      away: matchState.stats.away.offsides,
      homeRatio:
        matchState.stats.home.offsides + matchState.stats.away.offsides > 0
          ? matchState.stats.home.offsides /
            (matchState.stats.home.offsides + matchState.stats.away.offsides)
          : 0.5,
    },
    {
      label: 'Cartões amarelos',
      home: matchState.stats.home.yellowCards,
      away: matchState.stats.away.yellowCards,
      homeRatio:
        matchState.stats.home.yellowCards + matchState.stats.away.yellowCards > 0
          ? matchState.stats.home.yellowCards /
            (matchState.stats.home.yellowCards +
              matchState.stats.away.yellowCards)
          : 0.5,
    },
    {
      label: 'Cartões vermelhos',
      home: matchState.stats.home.redCards,
      away: matchState.stats.away.redCards,
      homeRatio:
        matchState.stats.home.redCards + matchState.stats.away.redCards > 0
          ? matchState.stats.home.redCards /
            (matchState.stats.home.redCards + matchState.stats.away.redCards)
          : 0.5,
    },
  ];

  const latestBadge = latestEvent ? getEventBadge(latestEvent) : null;

  return (
    <View pointerEvents={finishing?'none':'auto'} style={styles.root}>
      {/* TOPO: Botão Voltar + Broadcast Scorebug centralizado */}
      <View style={styles.topRow}>
        {onExitMatch && (
          <Pressable
            onPress={() => {
              setIsPlaying(false);
              onExitMatch();
            }}
            style={({ pressed }) => [styles.exitBtn, pressed && styles.pressed]}
          >
            <Text style={styles.exitBtnText}>← Sair</Text>
          </Pressable>
        )}

        <View style={styles.scorebug}>
          <View style={[styles.clubAccentBar, { backgroundColor: homeBarColor }]} />

          <View style={styles.scorebugInner}>
            <View style={styles.teamSide}>
              <TeamCrest team={homeTeam} size={22} />
              <Text style={styles.teamName} numberOfLines={1}>
                {homeTeam.name}
              </Text>
              {matchState.stats.home.redCards > 0 && (
                <View style={styles.redMiniCard} />
              )}
            </View>

            <View style={styles.centerBox}>
              {isKnockout && (
                <Text style={styles.cupBadgeTop}>
                  {knockoutStageLabel.toUpperCase()}{carry ? ' · Agregado ' + (carry.home + matchState.score.home) + '–' + (carry.away + matchState.score.away) : ''}
                </Text>
              )}
              <View style={styles.scoreBox}>
                <Text style={styles.scoreNum}>{matchState.score.home}</Text>
                <Text style={styles.scoreDash}>–</Text>
                <Text style={styles.scoreNum}>{matchState.score.away}</Text>
              </View>
              <View
                style={[
                  styles.clockPill,
                  isPlaying && styles.clockPillLive,
                  matchState.phase === 'half_time' && styles.clockPillHalf,
                ]}
              >
                {isPlaying && <View style={styles.liveDot} />}
                <Text
                  style={[
                    styles.clockText,
                    isPlaying && styles.clockTextLive,
                    matchState.phase === 'half_time' && styles.clockTextHalf,
                  ]}
                >
                  {matchState.clockLabel}
                </Text>
              </View>
            </View>

            <View style={[styles.teamSide, styles.teamSideRight]}>
              {matchState.stats.away.redCards > 0 && (
                <View style={styles.redMiniCard} />
              )}
              <Text style={[styles.teamName, styles.textRight]} numberOfLines={1}>
                {awayTeam.name}
              </Text>
              <TeamCrest team={awayTeam} size={22} />
            </View>
          </View>

          <View style={[styles.clubAccentBar, { backgroundColor: awayBarColor }]} />

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
            <View style={styles.halfMark} />
          </View>
        </View>
      </View>

      {/* MEIO: Escalação Mandante | Campo 2D Centralizado (ou Stats) | Escalação Visitante */}
      <View style={styles.arenaRow}>
        <LineupPanel
          team={homeTeam}
          accentColor={homeBarColor}
          formation={userSide === 'home' ? liveFormation : homeInput.formation}
          agents={homeAgents}
          ballOwnerId={world.ball.ownerId}
          goalsByPlayer={goalsByPlayer}
          align="left"
          panelWidth={lineupWidth}
        />

        <View style={styles.centerStage}>
          {centerView === '2d' ? (
            <MatchPitch2D
              ref={pitchRef}
              home={homeInput}
              away={awayInput}
              agents={world.agents}
              ball={world.ball}
              playMode={world.playMode}
              setPieceSide={world.setPieceSide}
              offsideLineX={world.offsideLineX}
              matchState={matchState}
            />
          ) : (
            <ScrollView
              style={styles.statsCard}
              contentContainerStyle={styles.statsPad}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.panelHeader}>
                <Text style={styles.panelTitle}>Estatísticas da Partida</Text>
                <Text style={styles.panelSub}>
                  {homeTeam.shortName} × {awayTeam.shortName}
                </Text>
              </View>

              {statRows.map((row) => (
                <View key={row.label} style={styles.statRow}>
                  <View style={styles.statValRow}>
                    <Text style={styles.statNumL}>{row.home}</Text>
                    <Text style={styles.statLbl}>{row.label}</Text>
                    <Text style={styles.statNumR}>{row.away}</Text>
                  </View>
                  <View style={styles.statTrack}>
                    <View
                      style={[
                        styles.statFillH,
                        {
                          width: `${Math.round(row.homeRatio * 100)}%`,
                          backgroundColor: homeBarColor,
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.statFillA,
                        {
                          width: `${100 - Math.round(row.homeRatio * 100)}%`,
                          backgroundColor: awayBarColor,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}

              {(homeGoals.length > 0 || awayGoals.length > 0) && (
                <View style={styles.goalsBox}>
                  <Text style={styles.goalsTitle}>Gols & Assistências</Text>
                  <View style={styles.goalsCols}>
                    <View style={styles.goalsCol}>
                      {homeGoals.map((g) => (
                        <Text key={g.id} style={styles.goalLine}>
                          ⚽ {g.playerName} {g.displayMinute}
                          {getGoalTag(g.goalType)}
                          {g.assistPlayerName ? ` (${g.assistPlayerName})` : ''}
                        </Text>
                      ))}
                    </View>
                    <View style={styles.goalsCol}>
                      {awayGoals.map((g) => (
                        <Text
                          key={g.id}
                          style={[styles.goalLine, styles.textRight]}
                        >
                          ⚽ {g.playerName} {g.displayMinute}
                          {getGoalTag(g.goalType)}
                          {g.assistPlayerName ? ` (${g.assistPlayerName})` : ''}
                        </Text>
                      ))}
                    </View>
                  </View>
                </View>
              )}
            </ScrollView>
          )}
        </View>

        <LineupPanel
          team={awayTeam}
          accentColor={awayBarColor}
          formation={userSide === 'away' ? liveFormation : awayInput.formation}
          agents={awayAgents}
          ballOwnerId={world.ball.ownerId}
          goalsByPlayer={goalsByPlayer}
          align="right"
          panelWidth={lineupWidth}
        />
      </View>

      {/* BASE: Dock de Controles + Narração ao vivo */}
      <View style={styles.dock}>
        <View style={styles.dockGroup}>
          <Pressable
            onPress={handleTogglePlay}
            style={({ pressed }) => [
              styles.playBtn,
              isPlaying && styles.playBtnPause,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.playBtnText}>{playLabel}</Text>
          </Pressable>

          <View style={styles.segmented}>
            {([1, 2, 4, 8] as SimSpeed[]).map((s) => (
              <Pressable
                key={s}
                onPress={() => setSpeed(s)}
                style={[styles.segBtn, speed === s && styles.segBtnActive]}
              >
                <Text
                  style={[styles.segText, speed === s && styles.segTextActive]}
                >
                  {s}x
                </Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={handleOpenSubs}
            disabled={matchState.phase === 'full_time'}
            style={({ pressed }) => [
              styles.subBtn,
              matchState.phase === 'full_time' && styles.disabledBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.subBtnText}>Tática e subs ({subsLeft})</Text>
          </Pressable>

          <Pressable
            onPress={handleCycleMentality}
            disabled={matchState.phase === 'full_time'}
            style={({ pressed }) => [
              styles.mentalityBtn,
              mentality === 'Retranca' && styles.mentalityDef,
              mentality === 'Pressão Alta' && styles.mentalityPress,
              mentality === 'Tudo ou Nada' && styles.mentalityAllOut,
              matchState.phase === 'full_time' && styles.disabledBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.mentalityTxt}>{mentality}</Text>
          </Pressable>
        </View>

        {/* Narração ao vivo integrada */}
        <View style={styles.tickerWrap}>
          {latestEvent && latestBadge ? (
            <>
              <Text style={styles.tickerMin}>{latestEvent.displayMinute}</Text>
              <View
                style={[
                  styles.tickerBadge,
                  { backgroundColor: latestBadge.bg },
                ]}
              >
                <Text
                  style={[
                    styles.tickerBadgeTxt,
                    { color: latestBadge.color },
                  ]}
                >
                  {latestBadge.label}
                </Text>
              </View>
              <Text style={styles.tickerTxt} numberOfLines={1}>
                {latestEvent.text}
              </Text>
            </>
          ) : (
            <Text style={styles.tickerIdle} numberOfLines={1}>
              {homeTeam.name} ({homeInput.formation}) × {awayTeam.name} — toque em
              Iniciar
            </Text>
          )}
        </View>

        <View style={styles.dockGroup}>
          <View style={styles.segmented}>
            <Pressable
              onPress={() => setCenterView('2d')}
              style={[
                styles.segBtn,
                centerView === '2d' && styles.segBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.segText,
                  centerView === '2d' && styles.segTextActive,
                ]}
              >
                Campo
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setCenterView('stats')}
              style={[
                styles.segBtn,
                centerView === 'stats' && styles.segBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.segText,
                  centerView === 'stats' && styles.segTextActive,
                ]}
              >
                Stats
              </Text>
            </Pressable>
          </View>

          {matchState.phase !== 'full_time' && (
            <Pressable
              onPress={handleSimulateEnd}
              style={({ pressed }) => [styles.miniBtn, pressed && styles.pressed]}
            >
              <Text style={styles.miniBtnText}>{finishing?'…':'Fim'}</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              const next = !hapticsEnabled;
              setHapticsEnabled(next);
              if (next) {
                Vibration.vibrate(45);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              }
            }}
            style={({ pressed }) => [
              styles.miniBtn,
              hapticsEnabled && { borderColor: '#5CE1B8' },
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.miniBtnText,
                hapticsEnabled && { color: '#5CE1B8' },
              ]}
            >
              {hapticsEnabled ? 'Vib' : 'Mudo'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleReset}
            style={({ pressed }) => [styles.miniBtn, pressed && styles.pressed]}
          >
            <Text style={styles.miniBtnText}>↻</Text>
          </Pressable>
        </View>
      </View>

      {subModalOpen && (
        <MatchSubModal world={world} team={userTeam}
          onConfirm={closePlan} onDismiss={handleDismissSubModal} />
      )}

      {/* Modal de Disputa de Pênaltis (Copa do Brasil em caso de empate) */}
      {shootoutOpen && <PenaltyShootoutModal
        visible={shootoutOpen}
        homeTeam={homeTeam}
        awayTeam={awayTeam}
        agents={world.agents}
        stageLabel={knockoutStageLabel}
        preferredPenaltyTakerId={homeLineup?.setPieceTakers?.penaltyTakerId}
        onComplete={(pens) => {
          setShootoutResult(pens);
          setShootoutOpen(false);
          setPostGameOpen(true);
        }}
      />}

      {/* Modal Pós-Jogo (Notas 0-10 + Craque da Partida + Avançar Rodada) */}
      {postGameOpen && (() => {
        const { ratings, motm } = computeMatchRatings(world);
        return (
          <MatchPostGameModal
            visible={postGameOpen}
            homeTeam={homeTeam}
            awayTeam={awayTeam}
            matchState={matchState}
            ratings={ratings}
            motm={motm}
            round={round}
            competitionLabel={
              isKnockout
                ? `COPA DO BRASIL · ${knockoutStageLabel.toUpperCase()}`
                : round > 38 ? 'PLAYOFF DE ACESSO · ' + (round === 39 ? 'IDA' : 'VOLTA') : undefined
            }
            onCloseInspect={() => setPostGameOpen(false)}
            onFinishRound={() => {
              setPostGameOpen(false);
              if (onMatchFinished) {
                const userRatings = ratings
                  .filter((r) => r.side === userSide)
                  .map((r) => ({
                    playerId: r.playerId,
                    playerName: r.name,
                    rating: r.rating,
                  }));
                onMatchFinished(
                  matchState,
                  extractHomeFinalStamina(world),
                  world.subs[userSide].injuredIds,
                  shootoutResult ?? undefined,
                  userRatings
                );
              } else {
                onExitMatch?.();
              }
            }}
          />
        );
      })()}
    </View>
  );
}

const COLORS = {
  surface: '#111C2D',
  surfaceAlt: '#0B1320',
  border: 'rgba(255, 255, 255, 0.09)',
  mint: '#5CE1B8',
  mintSolid: '#6EE7B7',
  text: '#F8FAFC',
  muted: '#94A3B8',
  dim: '#64748B',
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 7,
    minHeight: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  exitBtn: {
    backgroundColor: COLORS.surface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  exitBtnText: {
    color: COLORS.muted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 11,
  },
  scorebug: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    flexDirection: 'row',
    position: 'relative',
  },
  clubAccentBar: {
    width: 4,
  },
  scorebugInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    paddingBottom: 8,
    gap: 10,
  },
  teamSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  teamSideRight: {
    justifyContent: 'flex-end',
  },
  teamName: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 13.5,
    flexShrink: 1,
  },
  textRight: {
    textAlign: 'right',
  },
  redMiniCard: {
    width: 7,
    height: 10,
    borderRadius: 1.5,
    backgroundColor: '#EF4444',
  },
  centerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  scoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 7,
    paddingHorizontal: 11,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  scoreNum: {
    color: COLORS.text,
    fontFamily: 'Outfit_900Black',
    fontSize: 19,
    lineHeight: 23,
  },
  scoreDash: {
    color: COLORS.dim,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
  },
  clockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    minWidth: 46,
    justifyContent: 'center',
  },
  clockPillLive: {
    backgroundColor: 'rgba(92, 225, 184, 0.18)',
  },
  clockPillHalf: {
    backgroundColor: 'rgba(250, 204, 21, 0.18)',
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COLORS.mint,
  },
  clockText: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  clockTextLive: {
    color: COLORS.mint,
  },
  clockTextHalf: {
    color: '#FACC15',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.mint,
  },
  halfMark: {
    position: 'absolute',
    left: '50%',
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  arenaRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 0,
  },
  lineupCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    minHeight: 0,
  },
  lineupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: COLORS.surfaceAlt,
    borderBottomWidth: 2,
  },
  lineupHeaderRight: {
    flexDirection: 'row-reverse',
  },
  lineupClub: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
    letterSpacing: 0.6,
  },
  lineupForm: {
    color: COLORS.dim,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
  },
  lineupScroll: {
    flex: 1,
  },
  lineupList: {
    padding: 4,
    gap: 2,
  },
  lineupRowWrap: {
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 5,
    gap: 2,
  },
  lineupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  staminaTrack: {
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  staminaFill: {
    height: '100%',
  },
  lineupRowRight: {
    flexDirection: 'row-reverse',
  },
  lineupRowActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
  },
  lineupRowOut: {
    opacity: 0.42,
  },
  lineupNum: {
    color: COLORS.dim,
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    width: 16,
    textAlign: 'center',
  },
  lineupName: {
    flex: 1,
    color: '#CBD5E1',
    fontFamily: 'Outfit_500Medium',
    fontSize: 10,
  },
  lineupNameActive: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  lineupNameOut: {
    textDecorationLine: 'line-through',
  },
  lineupIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  goalIcon: {
    fontSize: 8.5,
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  miniYellow: {
    width: 5,
    height: 7,
    borderRadius: 1,
    backgroundColor: '#FACC15',
  },
  miniRed: {
    width: 5,
    height: 7,
    borderRadius: 1,
    backgroundColor: '#EF4444',
  },
  injuryIcon: {
    color: '#FB923C',
    fontFamily: 'Outfit_900Black',
    fontSize: 10,
  },
  centerStage: {
    flex: 1,
    minHeight: 0,
  },
  statsCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statsPad: {
    padding: 14,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  panelTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  panelSub: {
    color: COLORS.dim,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
  },
  statRow: {
    marginBottom: 10,
  },
  statValRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  statNumL: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
    width: 42,
  },
  statNumR: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
    width: 42,
    textAlign: 'right',
  },
  statLbl: {
    color: COLORS.muted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
    textAlign: 'center',
    flex: 1,
  },
  statTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  statFillH: {
    height: '100%',
  },
  statFillA: {
    height: '100%',
    opacity: 0.85,
  },
  goalsBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  goalsTitle: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
    marginBottom: 6,
  },
  goalsCols: {
    flexDirection: 'row',
    gap: 10,
  },
  goalsCol: {
    flex: 1,
    gap: 3,
  },
  goalLine: {
    color: COLORS.text,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11,
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 7,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  dockGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  playBtn: {
    backgroundColor: COLORS.mintSolid,
    paddingHorizontal: 11,
    paddingVertical: 5.5,
    borderRadius: 7,
  },
  playBtnPause: {
    backgroundColor: '#FACC15',
  },
  playBtnText: {
    color: '#0A111B',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  subBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5.5,
    borderRadius: 7,
    backgroundColor: 'rgba(92, 225, 184, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.35)',
  },
  subBtnText: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 7,
    padding: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 5,
  },
  segBtnActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.18)',
  },
  segText: {
    color: COLORS.muted,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
  },
  segTextActive: {
    color: COLORS.mint,
    fontFamily: 'Outfit_700Bold',
  },
  tickerWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    minWidth: 0,
  },
  tickerMin: {
    color: COLORS.mint,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  tickerBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  tickerBadgeTxt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8,
  },
  tickerTxt: {
    flex: 1,
    color: COLORS.text,
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
  },
  tickerIdle: {
    flex: 1,
    color: COLORS.muted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
  },
  miniBtn: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  miniBtnText: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  pressed: {
    opacity: 0.78,
  },
  mentalityBtn: {
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  mentalityDef: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderColor: '#38BDF8',
  },
  mentalityPress: {
    backgroundColor: 'rgba(250, 204, 21, 0.16)',
    borderColor: '#FACC15',
  },
  mentalityAllOut: {
    backgroundColor: 'rgba(248, 113, 113, 0.18)',
    borderColor: '#F87171',
  },
  mentalityTxt: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  cupBadgeTop: {
    color: '#FACC15',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
    letterSpacing: 0.8,
    marginBottom: 1,
  },
});
