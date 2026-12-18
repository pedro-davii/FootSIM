import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import {
  computeFormationLabel,
  FORMATION_SLOTS,
  FORMATIONS,
  getPositionForSlot,
  getSquadForClub,
  PitchSlot,
  Player,
  POSITION_ZONE_OPTIONS,
  TACTICAL_STYLES,
  TacticalStyle,
} from '../data/squadMock';
import { startingCaptain } from '../engine/matchBalance';
import { RosterPlayer } from '../engine/marketEngine';
import { getEffectiveOvrForPosition } from '../engine/positionFit';
import { createClubTheme } from '../theme/clubTheme';
import { Team } from '../types/game';
import { SetPieceTakers, TeamLineupConfig } from '../types/match';
import { SparklesIcon } from './Icons';
import { TeamJersey } from './TeamJersey';

export const PitchMarkings = React.memo(function PitchMarkings() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width: w, height: h } = size;
  const stripeW = w > 0 ? w / 8 : 0;
  const pad = 10;
  const innerW = Math.max(0, w - pad * 2);
  const innerH = Math.max(0, h - pad * 2);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.16;
  const boxW = w * 0.13;
  const boxH = innerH * 0.52;
  const smallW = w * 0.05;
  const smallH = innerH * 0.26;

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
            x={pad}
            y={pad}
            width={innerW}
            height={innerH}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.4}
          />
          <Line
            x1={cx}
            y1={pad}
            x2={cx}
            y2={Math.max(pad, h - pad)}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.4}
          />
          <Circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.4}
          />
          <Circle cx={cx} cy={cy} r={2.5} fill="rgba(255,255,255,0.34)" />
          <Rect
            x={pad}
            y={cy - boxH / 2}
            width={boxW}
            height={boxH}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.4}
          />
          <Rect
            x={pad}
            y={cy - smallH / 2}
            width={smallW}
            height={smallH}
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth={1.2}
          />
          <Rect
            x={w - pad - boxW}
            y={cy - boxH / 2}
            width={boxW}
            height={boxH}
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth={1.4}
          />
          <Rect
            x={w - pad - smallW}
            y={cy - smallH / 2}
            width={smallW}
            height={smallH}
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth={1.2}
          />
        </Svg>
      )}
    </View>
  );
});

function MiniRedCard() {
  return <View style={styles.miniRedCard} accessible accessibilityLabel="Suspenso" />;
}

function MiniMedicalCross() {
  return (
    <View style={styles.miniMedCross} accessible accessibilityLabel="Lesionado">
      <View style={styles.miniMedBarH} />
      <View style={styles.miniMedBarV} />
    </View>
  );
}

function MiniLoanLock() {
  return (
    <View style={styles.miniLoanBadge} accessible accessibilityLabel="Cláusula de empréstimo">
      <Text style={styles.miniLoanTxt}>E</Text>
    </View>
  );
}

interface TacticsViewProps {
  team: Team;
  opponentTeam?: Team;
  initialLineup?: TeamLineupConfig;
  fullRoster?: RosterPlayer[];
  restrictedIds?: string[];
  suspendedIds?: string[];
  injuredIds?: string[];
  playerCondition?: Record<string, number>;
  onOpenScout?: () => void;
  onLineupChange?: (lineup: TeamLineupConfig) => void;
  onConfirmTeam?: (lineup: TeamLineupConfig) => void;
  isMatchDay?: boolean;
}

interface SelectedSlot {
  group: 'starter' | 'bench' | 'unlisted';
  index: number;
}

const CARD_WIDTH = 66;
const CARD_HEIGHT = 50;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

interface DraggablePlayerMarkerProps {
  player: Player;
  team: Team;
  slot: PitchSlot;
  currentPos: string;
  unavailable?: string;
  isSuspended?: boolean;
  isInjured?: boolean;
  isRestricted?: boolean;
  booked?: boolean;
  compact?: boolean;
  condition: number;
  pitchSize: { width: number; height: number };
  isSelected: boolean;
  accentColor?: string;
  accentInk?: string;
  onTap: () => void;
  onMove: (nextSlot: PitchSlot) => void;
}

export const DraggablePlayerMarker = React.memo(function DraggablePlayerMarker({
  player,
  team,
  slot,
  currentPos,
  condition,
  unavailable,
  isSuspended,
  isInjured,
  isRestricted,
  booked,
  compact,
  pitchSize,
  isSelected,
  accentColor = '#22C55E',
  accentInk = '#042211',
  onTap,
  onMove,
}: DraggablePlayerMarkerProps) {
  const [isDragging, setIsDragging] = useState(false);

  const [drag] = useState(() => {
    let current = { slot, pitchSize, onTap, onMove };
    let start = slot;
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start = current.slot;
        setIsDragging(true);
      },
      onPanResponderMove: (_, gesture) => {
        if (Math.hypot(gesture.dx, gesture.dy) < 6) return;
        const { width, height } = current.pitchSize;
        if (width <= 0 || height <= 0) return;
        current.onMove({
          x: clamp(start.x + (gesture.dx * 100) / width, 7, 93),
          y: clamp(start.y + (gesture.dy * 100) / height, 11, 89),
        });
      },
      onPanResponderRelease: (_, gesture) => {
        setIsDragging(false);
        if (Math.hypot(gesture.dx, gesture.dy) < 6) current.onTap();
      },
      onPanResponderTerminate: () => setIsDragging(false),
    });
    return {
      responder,
      update(next: typeof current) {
        current = next;
      },
    };
  });

  React.useLayoutEffect(() => {
    drag.update({ slot, pitchSize, onTap, onMove });
  }, [drag, slot, pitchSize, onTap, onMove]);

  const left = (slot.x / 100) * pitchSize.width - CARD_WIDTH / 2;
  const top = clamp((slot.y / 100) * pitchSize.height - CARD_HEIGHT / 2, 0, Math.max(0, pitchSize.height - 56));
  const { effectiveOvr, delta, fit } = getEffectiveOvrForPosition(player, currentPos);
  const isOutOfPosition = fit.level !== 'natural';
  const isCriticalMismatch = fit.level === 'critical';
  const isSevereDrop = isCriticalMismatch || delta <= -12;

  const susp = Boolean(isSuspended || unavailable === 'SUSPENSO');
  const dm = Boolean(isInjured || unavailable === 'LESÃO');
  const loanBlocked = Boolean(isRestricted || unavailable === 'CLÁUSULA');
  const isUnavail = susp || dm || loanBlocked;

  const pillBorderColor = isDragging
    ? '#FFFFFF'
    : isSelected
    ? '#FFFFFF'
    : susp
    ? '#E63946'
    : dm || loanBlocked
    ? '#F59E0B'
    : isCriticalMismatch
    ? '#E63946'
    : isOutOfPosition
    ? '#F59E0B'
    : 'rgba(255, 255, 255, 0.22)';

  const pillBgColor = isSelected
    ? accentColor
    : susp
    ? 'rgba(42, 12, 18, 0.94)'
    : dm
    ? 'rgba(40, 26, 10, 0.94)'
    : 'rgba(14, 16, 23, 0.93)';

  return (
    <View
      accessible
      accessibilityLabel={[player.name, currentPos, susp ? 'Suspenso' : '', dm ? 'Lesionado' : ''].filter(Boolean).join(', ')}
      {...drag.responder.panHandlers}
      style={[
        styles.playerMarker,
        { left, top },
        compact && { transform: [{ scale: 0.82 }] },
        isDragging && styles.playerMarkerDragging,
      ]}
    >
      <View style={[styles.jerseyWrap, isUnavail && styles.jerseyUnavail]}>
        <TeamJersey
          team={team}
          number={player.number}
          isGoalkeeper={player.isGoalkeeper}
        />
        {booked && <View style={styles.bookedCard} />}
        {isUnavail ? (
          <View style={styles.statusIconsRow}>
            {susp && <MiniRedCard />}
            {dm && <MiniMedicalCross />}
            {loanBlocked && <MiniLoanLock />}
          </View>
        ) : isOutOfPosition ? (
          <View
            style={[
              styles.warnBadge,
              isCriticalMismatch && styles.warnBadgeCritical,
            ]}
          >
            <Text style={styles.warnBadgeText}>!</Text>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.playerPill,
          { backgroundColor: pillBgColor, borderColor: pillBorderColor },
        ]}
      >
        <Text
          style={[styles.playerName, isSelected && { color: accentInk }]}
          numberOfLines={1}
        >
          {player.name}
        </Text>
        <View style={styles.playerMetaRow}>
          <Text
            style={[
              styles.playerPos,
              player.isGoalkeeper && styles.playerPosGk,
              isOutOfPosition && styles.playerPosWarn,
              isCriticalMismatch && styles.playerPosCritical,
              isSelected && { color: accentInk },
            ]}
          >
            {currentPos}
          </Text>
          <Text style={[styles.playerSep, isSelected && { color: accentInk, opacity: 0.55 }]}>
            |
          </Text>
          <Text
            style={[
              styles.playerOvr,
              delta < 0 && styles.playerOvrWarn,
              isSevereDrop && styles.playerOvrCritical,
              isSelected && { color: accentInk },
            ]}
          >
            {effectiveOvr}
          </Text>
        </View>
        <View style={styles.pitchStamTrack}>
          <View
            style={[
              styles.pitchStamFill,
              {
                width: `${Math.max(10, Math.min(100, Math.round(condition)))}%`,
                backgroundColor:
                  condition >= 80
                    ? '#22C55E'
                    : condition >= 65
                    ? '#FACC15'
                    : '#E63946',
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
});

export function TacticsView({
  team,
  initialLineup,
  fullRoster = [],
  restrictedIds = [],
  suspendedIds = [],
  injuredIds = [],
  playerCondition = {},
  onLineupChange,
  onConfirmTeam,
  isMatchDay = true,
}: TacticsViewProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompact = width < 720;
  const theme = useMemo(() => createClubTheme(team), [team]);

  const [savedFeedback, setSavedFeedback] = useState(false);
  const [rightListTab, setRightListTab] = useState<'bench' | 'unlisted'>('bench');
  const [rolesModalOpen, setRolesModalOpen] = useState(false);
  const [setPieceTakers, setSetPieceTakers] = useState<SetPieceTakers>(
    () => initialLineup?.setPieceTakers ?? {}
  );

  const suspendedSet = useMemo(() => new Set(suspendedIds), [suspendedIds]);
  const injuredSet = useMemo(() => new Set(injuredIds), [injuredIds]);
  const restrictedSet = useMemo(() => new Set(restrictedIds), [restrictedIds]);

  const initialSquad = useMemo(() => getSquadForClub(team.id), [team.id]);
  const [starters, setStarters] = useState<Player[]>(
    () => initialLineup?.starters ?? initialSquad.starters
  );
  const captain = startingCaptain(starters, setPieceTakers.captainId);
  const [bench, setBench] = useState<Player[]>(
    () => initialLineup?.bench ?? initialSquad.bench
  );
  const [formationIndex, setFormationIndex] = useState(() => {
    if (!initialLineup) return 0;
    const idx = FORMATIONS.indexOf(initialLineup.formation);
    return idx >= 0 ? idx : 0;
  });
  const [positions, setPositions] = useState<PitchSlot[]>(
    () =>
      initialLineup?.slots
        ? initialLineup.slots.map((s) => ({ ...s }))
        : FORMATION_SLOTS[FORMATIONS[0]].map((s) => ({ ...s }))
  );
  const [roleOverrides, setRoleOverrides] = useState<(string | null)[]>(() => {
    if (!initialLineup?.effectivePositions || !initialLineup?.slots) {
      return Array(11).fill(null);
    }
    return initialLineup.slots.map((slot, idx) => {
      const savedPos = initialLineup.effectivePositions?.[idx];
      if (!savedPos) return null;
      const basePos = getPositionForSlot(slot.x, slot.y);
      return savedPos === basePos ? null : savedPos;
    });
  });
  const [styleIndex, setStyleIndex] = useState(() => {
    if (!initialLineup) return 0;
    const idx = TACTICAL_STYLES.indexOf(initialLineup.tacticalStyle);
    return idx >= 0 ? idx : 0;
  });
  const [selected, setSelected] = useState<SelectedSlot | null>(null);
  const [pitchSize, setPitchSize] = useState({ width: 0, height: 0 });

  const effectivePositions = useMemo(
    () =>
      positions.map((slot, idx) => roleOverrides[idx] ?? getPositionForSlot(slot.x, slot.y)),
    [positions, roleOverrides]
  );

  const liveFormationLabel = useMemo(
    () => computeFormationLabel(effectivePositions),
    [effectivePositions]
  );

  const tacticalStyle: TacticalStyle = TACTICAL_STYLES[styleIndex];

  const startersSummary = useMemo(() => {
    if (!starters.length) return { ovr: 0, fit: 100 };
    let ovrSum = 0;
    let fitSum = 0;
    for (let i = 0; i < starters.length; i += 1) {
      const p = starters[i];
      const pos = effectivePositions[i] ?? p.position;
      ovrSum += getEffectiveOvrForPosition(p, pos).effectiveOvr;
      fitSum += playerCondition[p.id] ?? 100;
    }
    return {
      ovr: Math.round(ovrSum / starters.length),
      fit: Math.round(fitSum / starters.length),
    };
  }, [starters, effectivePositions, playerCondition]);

  const currentLineup = useMemo<TeamLineupConfig>(
    () => ({
      formation: FORMATIONS[formationIndex],
      tacticalStyle,
      starters,
      bench,
      slots: positions,
      effectivePositions,
      setPieceTakers,
    }),
    [formationIndex, tacticalStyle, starters, bench, positions, effectivePositions, setPieceTakers]
  );

  const onLineupChangeRef = useRef(onLineupChange);
  React.useLayoutEffect(() => {
    onLineupChangeRef.current = onLineupChange;
  }, [onLineupChange]);
  const isFirstMountRef = useRef(true);

  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    onLineupChangeRef.current?.(currentLineup);
  }, [currentLineup]);

  const handlePitchLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setPitchSize((prev) =>
      Math.abs(prev.width - w) > 1 || Math.abs(prev.height - h) > 1
        ? { width: w, height: h }
        : prev
    );
  }, []);

  const handleMoveStarter = useCallback((index: number, nextSlot: PitchSlot) => {
    setPositions((prev) => {
      const updated = [...prev];
      updated[index] = nextSlot;
      return updated;
    });
    setRoleOverrides((prev) => {
      if (prev[index] === null) return prev;
      const updated = [...prev];
      updated[index] = null;
      return updated;
    });
  }, []);

  const handleSetStarterRole = useCallback(
    (index: number, role: string) => {
      const slot = positions[index] ?? { x: 50, y: 50 };
      const basePos = getPositionForSlot(slot.x, slot.y);
      setRoleOverrides((prev) => {
        const updated = [...prev];
        updated[index] = role === basePos ? null : role;
        return updated;
      });
    },
    [positions]
  );

  const selectedStarterIndex = selected?.group === 'starter' ? selected.index : null;
  const selectedStarter =
    selectedStarterIndex !== null ? starters[selectedStarterIndex] : null;
  const selectedStarterBasePos =
    selectedStarterIndex !== null
      ? getPositionForSlot(
          (positions[selectedStarterIndex] ?? { x: 50, y: 50 }).x,
          (positions[selectedStarterIndex] ?? { x: 50, y: 50 }).y
        )
      : null;
  const selectedStarterRoleOptions = selectedStarterBasePos
    ? POSITION_ZONE_OPTIONS[selectedStarterBasePos] ?? [selectedStarterBasePos]
    : [];
  const selectedStarterCurrentPos =
    selectedStarterIndex !== null ? effectivePositions[selectedStarterIndex] : null;

  const unlistedPlayers = useMemo<Player[]>(() => {
    const activeIds = new Set([
      ...starters.map((p) => p.id),
      ...bench.map((p) => p.id),
    ]);
    return fullRoster
      .filter((p) => !activeIds.has(p.id))
      .sort((a, b) => b.ovr - a.ovr)
      .map((p, idx) => ({
        id: p.id,
        number: p.number ?? 24 + idx,
        name: p.name,
        fullName: p.fullName,
        position: p.position,
        positions: p.positions,
        ovr: p.ovr,
        potential: p.potential,
        isGoalkeeper: p.isGoalkeeper,
        stats: p.stats,
      }));
  }, [fullRoster, starters, bench]);

  const handleSelectPlayer = useCallback(
    (group: 'starter' | 'bench' | 'unlisted', index: number) => {
      if (!selected) {
        setSelected({ group, index });
        return;
      }

      if (selected.group === group && selected.index === index) {
        setSelected(null);
        return;
      }

      const nextStarters = [...starters];
      const nextBench = [...bench];

      if (selected.group === 'starter' && group === 'starter') {
        const temp = nextStarters[selected.index];
        nextStarters[selected.index] = nextStarters[index];
        nextStarters[index] = temp;
      } else if (selected.group === 'starter' && group === 'bench') {
        const temp = nextStarters[selected.index];
        nextStarters[selected.index] = nextBench[index];
        nextBench[index] = temp;
      } else if (selected.group === 'bench' && group === 'starter') {
        const temp = nextBench[selected.index];
        nextBench[selected.index] = nextStarters[index];
        nextStarters[index] = temp;
      } else if (selected.group === 'starter' && group === 'unlisted') {
        const incoming = unlistedPlayers[index];
        if (incoming) nextStarters[selected.index] = incoming;
      } else if (selected.group === 'unlisted' && group === 'starter') {
        const incoming = unlistedPlayers[selected.index];
        if (incoming) nextStarters[index] = incoming;
      } else if (selected.group === 'bench' && group === 'unlisted') {
        const incoming = unlistedPlayers[index];
        if (incoming) nextBench[selected.index] = incoming;
      } else if (selected.group === 'unlisted' && group === 'bench') {
        const incoming = unlistedPlayers[selected.index];
        if (incoming) nextBench[index] = incoming;
      } else if (selected.group === 'bench' && group === 'bench') {
        const temp = nextBench[selected.index];
        nextBench[selected.index] = nextBench[index];
        nextBench[index] = temp;
      }

      setStarters(nextStarters);
      setBench(nextBench);
      setSelected(null);
    },
    [selected, starters, bench, unlistedPlayers]
  );

  const handleCycleFormation = () => {
    const nextIdx = (formationIndex + 1) % FORMATIONS.length;
    setFormationIndex(nextIdx);
    setPositions(FORMATION_SLOTS[FORMATIONS[nextIdx]].map((s) => ({ ...s })));
    setRoleOverrides(Array(11).fill(null));
  };

  const handleCycleStyle = () => {
    setStyleIndex((prev) => (prev + 1) % TACTICAL_STYLES.length);
  };

  const handleConfirm = () => {
    const barred = starters.filter((p) => restrictedSet.has(p.id));
    if (isMatchDay && barred.length) {
      Alert.alert(
        'Cláusula de empréstimo',
        barred.map((p) => p.name).join(', ') +
          ' não pode enfrentar o clube cedente. Altere a escalação.'
      );
      return;
    }
    const suspendedStarters = starters.filter((s) => suspendedSet.has(s.id));
    if (isMatchDay && suspendedStarters.length > 0) {
      const names = suspendedStarters.map((s) => s.name).join(', ');
      Alert.alert(
        'Jogador suspenso escalado',
        `${names} está(ão) suspenso(s) nesta rodada! Troque por um reserva antes de ir para a partida.`
      );
      return;
    }

    const injuredStarters = starters.filter((s) => injuredSet.has(s.id));
    if (isMatchDay && injuredStarters.length > 0) {
      const names = injuredStarters.map((s) => s.name).join(', ');
      Alert.alert(
        'Jogador lesionado no DM',
        `${names} está(ão) no Departamento Médico e não pode(m) jogar! Troque por um reserva antes da partida.`
      );
      return;
    }

    onLineupChange?.(currentLineup);
    if (!isMatchDay) {
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 1800);
    }
    if (onConfirmTeam) {
      onConfirmTeam(currentLineup);
      return;
    }
    Alert.alert(
      'Equipe confirmada',
      `${team.name} escalado no ${liveFormationLabel} (${tacticalStyle}).`
    );
  };

  const handleAutoPickBest11 = () => {
    const blocked = new Set([...suspendedIds, ...injuredIds, ...restrictedIds]);
    const pool = [...starters, ...bench, ...unlistedPlayers];
    const used = new Set<string>();
    const nextStarters: Player[] = [];

    for (let idx = 0; idx < 11; idx += 1) {
      const slotPos = effectivePositions[idx];
      let best: Player | null = null;
      let bestScore = -9999;

      for (const p of pool) {
        if (used.has(p.id)) continue;
        const isBlocked = blocked.has(p.id);
        const cond = playerCondition[p.id] ?? 100;
        const { effectiveOvr, fit } = getEffectiveOvrForPosition(p, slotPos);

        let score = effectiveOvr + (cond - 80) * 0.22;
        if (fit.level === 'natural') score += 8;
        if (fit.level === 'critical') score -= 90;
        if (isBlocked) score -= 500;

        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }

      if (best) {
        used.add(best.id);
        nextStarters.push(best);
      }
    }

    const nextBench = pool
      .filter((p) => !used.has(p.id))
      .sort((a, b) => {
        const aBlk = blocked.has(a.id) ? 1 : 0;
        const bBlk = blocked.has(b.id) ? 1 : 0;
        if (aBlk !== bBlk) return aBlk - bBlk;
        return b.ovr - a.ovr;
      })
      .slice(0, 7);
    setStarters(nextStarters);
    setBench(nextBench);
    setSelected(null);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      {/* Barra Superior (HUD) de Táticas */}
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
          <Text style={styles.title}>TÁTICAS</Text>

          <View style={styles.hudStatChip}>
            <Text style={styles.hudStatLbl}>OVR</Text>
            <Text style={styles.hudStatVal}>{startersSummary.ovr}</Text>
          </View>
          <View style={styles.hudStatChip}>
            <Text style={styles.hudStatLbl}>FÍS</Text>
            <Text style={[styles.hudStatVal, { color: '#4ADE80' }]}>
              {startersSummary.fit}%
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <Pressable
            onPress={() => setRolesModalOpen(true)}
            style={({ pressed }) => [
              styles.secondaryTopBtn,
              pressed && styles.confirmButtonPressed,
            ]}
          >
            <Text style={styles.secondaryTopTxt}>BATEDORES</Text>
          </Pressable>
          <Pressable
            onPress={handleAutoPickBest11}
            style={({ pressed }) => [
              styles.best11Btn,
              { backgroundColor: theme.accent },
              pressed && styles.confirmButtonPressed,
            ]}
          >
            <SparklesIcon size={11} color={theme.accentInk} />
            <Text style={[styles.best11Txt, { color: theme.accentInk }]}>
              MELHOR 11
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Corpo em 2 colunas sem scroll externo */}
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
        {/* Coluna Esquerda: Gramado + Rodapé Tático */}
        <View style={styles.pitchColumn}>
          <View
            style={[styles.pitchFrame, { borderColor: theme.panelBorder }]}
            onLayout={handlePitchLayout}
          >
            <PitchMarkings />
            <View pointerEvents="none" style={styles.pitchOverlay} />

            {pitchSize.width > 0 &&
              starters.map((player, index) => (
                <DraggablePlayerMarker
                  key={player.id}
                  player={player}
                  team={team}
                  slot={positions[index] ?? { x: 50, y: 50 }}
                  currentPos={effectivePositions[index] ?? player.position}
                  isSuspended={suspendedSet.has(player.id)}
                  isInjured={injuredSet.has(player.id)}
                  isRestricted={restrictedSet.has(player.id)}
                  condition={playerCondition[player.id] ?? 100}
                  pitchSize={pitchSize}
                  isSelected={
                    selected?.group === 'starter' && selected.index === index
                  }
                  accentColor={theme.accent}
                  accentInk={theme.accentInk}
                  onTap={() => handleSelectPlayer('starter', index)}
                  onMove={(nextSlot) => handleMoveStarter(index, nextSlot)}
                />
              ))}
          </View>

          {/* Rodapé: Barra de função ao selecionar titular OU Formação + Estilo */}
          {selectedStarter && selectedStarterIndex !== null ? (
            <View
              style={[
                styles.roleBar,
                { backgroundColor: theme.panelBg, borderColor: theme.accent },
              ]}
            >
              <View style={styles.roleBarLeft}>
                <Text style={styles.roleBarPlayer} numberOfLines={1}>
                  {selectedStarter.name}
                  {selectedStarterCurrentPos
                    ? (() => {
                        const eff = getEffectiveOvrForPosition(
                          selectedStarter,
                          selectedStarterCurrentPos
                        );
                        return eff.delta < 0
                          ? ` (${eff.effectiveOvr} ${eff.delta})`
                          : ` (${eff.effectiveOvr})`;
                      })()
                    : ''}
                </Text>
                <View style={styles.roleChips}>
                  {selectedStarterRoleOptions.map((role) => {
                    const isActive = role === selectedStarterCurrentPos;
                    return (
                      <Pressable
                        key={role}
                        onPress={() =>
                          handleSetStarterRole(selectedStarterIndex, role)
                        }
                        style={({ pressed }) => [
                          styles.roleChip,
                          isActive && {
                            backgroundColor: theme.accent,
                            borderColor: theme.accent,
                          },
                          pressed && styles.controlPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.roleChipText,
                            isActive && { color: theme.accentInk },
                          ]}
                        >
                          {role}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <Pressable
                onPress={() => setSelected(null)}
                style={styles.roleCloseBtn}
              >
                <Text style={styles.roleCloseText}>✕</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.tacticsFooter}>
              <Pressable
                onPress={handleCycleFormation}
                style={({ pressed }) => [
                  styles.tacticControl,
                  { backgroundColor: theme.panelBg, borderColor: theme.panelBorder },
                  pressed && styles.controlPressed,
                ]}
              >
                <Text style={styles.controlLabel}>FORMAÇÃO</Text>
                <Text style={styles.formationValue}>{liveFormationLabel} ↻</Text>
              </Pressable>

              <Pressable
                onPress={handleCycleStyle}
                style={({ pressed }) => [
                  styles.tacticControl,
                  { backgroundColor: theme.panelBg, borderColor: theme.panelBorder },
                  pressed && styles.controlPressed,
                ]}
              >
                <Text style={styles.controlLabel}>ESTILO</Text>
                <Text
                  style={[styles.styleValue, { color: theme.accent }]}
                  numberOfLines={1}
                >
                  {tacticalStyle.toUpperCase()}
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Coluna Direita: Card Banco/Fora + Botão Confirmar */}
        <View style={styles.benchColumn}>
          <View
            style={[
              styles.benchCard,
              { backgroundColor: theme.panelBg, borderColor: theme.panelBorder },
            ]}
          >
            <View style={[styles.benchTabRow, { backgroundColor: theme.cardHdrBg }]}>
              <Pressable
                onPress={() => setRightListTab('bench')}
                style={[
                  styles.benchTabBtn,
                  rightListTab === 'bench' && { borderBottomColor: theme.accent },
                ]}
              >
                <Text
                  style={[
                    styles.benchTabTxt,
                    rightListTab === 'bench' && styles.benchTabTxtActive,
                  ]}
                >
                  BANCO ({bench.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setRightListTab('unlisted')}
                style={[
                  styles.benchTabBtn,
                  rightListTab === 'unlisted' && { borderBottomColor: theme.accent },
                ]}
              >
                <Text
                  style={[
                    styles.benchTabTxt,
                    rightListTab === 'unlisted' && styles.benchTabTxtActive,
                  ]}
                >
                  FORA ({unlistedPlayers.length})
                </Text>
              </Pressable>
            </View>

            <View style={styles.benchHeader}>
              <Text style={[styles.bTh, styles.bColPos]}>POS</Text>
              <Text style={[styles.bTh, styles.bColName]}>ATLETA</Text>
              <Text style={[styles.bTh, styles.bColCond]}>FIS</Text>
              <Text style={[styles.bTh, styles.bColOvr]}>OVR</Text>
            </View>

            <ScrollView
              style={styles.benchList}
              showsVerticalScrollIndicator={false}
            >
              {(rightListTab === 'bench' ? bench : unlistedPlayers).map(
                (player, index) => {
                  const groupKey = rightListTab === 'bench' ? 'bench' : 'unlisted';
                  const isSelected =
                    selected?.group === groupKey && selected.index === index;
                  const cond = playerCondition[player.id] ?? 100;
                  const condColor =
                    cond >= 80 ? '#4ADE80' : cond >= 65 ? '#FACC15' : '#F87171';
                  const isSusp = suspendedSet.has(player.id);
                  const isDm = injuredSet.has(player.id);
                  const isLoan = restrictedSet.has(player.id);

                  return (
                    <Pressable
                      key={player.id}
                      onPress={() => handleSelectPlayer(groupKey, index)}
                      style={({ pressed }) => [
                        styles.benchRow,
                        isSelected && { backgroundColor: theme.accent },
                        pressed && styles.benchRowPressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.bPos,
                          styles.bColPos,
                          player.isGoalkeeper && styles.playerPosGk,
                          isSelected && { color: theme.accentInk },
                        ]}
                      >
                        {player.position}
                      </Text>
                      <View style={[styles.bColName, styles.benchNameCell]}>
                        <Text
                          style={[
                            styles.bName,
                            isSelected && { color: theme.accentInk, fontFamily: 'Outfit_800ExtraBold' },
                          ]}
                          numberOfLines={1}
                        >
                          {player.name}
                        </Text>
                        {isSusp && <MiniRedCard />}
                        {isDm && <MiniMedicalCross />}
                        {isLoan && <MiniLoanLock />}
                      </View>
                      <Text
                        style={[
                          styles.bCond,
                          styles.bColCond,
                          { color: isSelected ? theme.accentInk : condColor },
                        ]}
                      >
                        {Math.round(cond)}%
                      </Text>
                      <Text
                        style={[
                          styles.bOvr,
                          styles.bColOvr,
                          isSelected && { color: theme.accentInk },
                        ]}
                      >
                        {player.ovr}
                      </Text>
                    </Pressable>
                  );
                }
              )}
            </ScrollView>
          </View>

          <Pressable
            onPress={handleConfirm}
            style={({ pressed }) => [
              styles.confirmButton,
              { backgroundColor: theme.ctaPrimary },
              pressed && styles.confirmButtonPressed,
            ]}
          >
            <Text style={[styles.confirmButtonText, { color: theme.ctaPrimaryInk }]}>
              {isMatchDay
                ? 'CONFIRMAR E JOGAR'
                : savedFeedback
                ? 'ESCALAÇÃO SALVA'
                : 'SALVAR ESCALAÇÃO'}
            </Text>
            <Text style={[styles.confirmButtonArrow, { color: theme.ctaPrimaryInk }]}>
              {isMatchDay ? '→' : '✓'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Modal: Capitão e Batedores Oficiais */}
      <Modal
        visible={rolesModalOpen}
        transparent
        statusBarTranslucent
        navigationBarTranslucent
        animationType="fade"
        onRequestClose={() => setRolesModalOpen(false)}
      >
        <View style={styles.rolesOverlay}>
          <View
            style={[
              styles.rolesCard,
              { backgroundColor: theme.panelBg, borderColor: theme.panelBorder },
            ]}
          >
            <View style={[styles.rolesHead, { borderBottomColor: theme.panelRow }]}>
              <View style={styles.rolesHeadLeft}>
                <View style={[styles.hudAccentBar, { backgroundColor: theme.accent }]} />
                <Text style={styles.rolesTitle}>CAPITÃO & BATEDORES</Text>
              </View>
              <Pressable onPress={() => setRolesModalOpen(false)}>
                <Text style={styles.rolesClose}>FECHAR</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {(
                [
                  { key: 'captainId', label: 'CAPITÃO (+1% NOS ATRIBUTOS TÉCNICOS)' },
                  { key: 'penaltyTakerId', label: 'BATEDOR DE PÊNALTIS' },
                  { key: 'freeKickTakerId', label: 'BATEDOR DE FALTAS & ESCANTEIOS' },
                ] as { key: keyof SetPieceTakers; label: string }[]
              ).map(({ key, label }) => {
                const candidates =
                  key === 'captainId'
                    ? starters
                    : starters.filter((p) => !p.isGoalkeeper);
                return (
                  <View key={key} style={styles.roleGroup}>
                    <Text style={[styles.roleGroupLabel, { color: theme.accent }]}>
                      {label}
                    </Text>
                    {key === 'captainId' && captain !== setPieceTakers.captainId && (
                      <Text style={styles.rolePickAuto}>
                        Escolha automática · {starters.find((p) => p.id === captain)?.name}
                      </Text>
                    )}
                    <View style={styles.rolePickGrid}>
                      {candidates.map((p) => {
                        const active =
                          (key === 'captainId' ? captain : setPieceTakers[key]) === p.id;
                        return (
                          <Pressable
                            key={p.id}
                            onPress={() =>
                              setSetPieceTakers((prev) => ({
                                ...prev,
                                [key]: active ? undefined : p.id,
                              }))
                            }
                            style={[
                              styles.rolePickChip,
                              active && {
                                backgroundColor: theme.accent,
                                borderColor: theme.accent,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.rolePickTxt,
                                active && { color: theme.accentInk, fontFamily: 'Outfit_800ExtraBold' },
                              ]}
                              numberOfLines={1}
                            >
                              {p.name} ({p.position})
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const COLORS = {
  gkYellow: '#FACC15',
  text: '#F8FAFC',
  textMuted: '#9CA3AF',
  textDim: '#6B7280',
  rowBorder: 'rgba(255, 255, 255, 0.07)',
};

const styles = StyleSheet.create({
  container: {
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
  hudLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  hudAccentBar: {
    width: 4,
    height: 15,
    borderRadius: 1,
  },
  title: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
    letterSpacing: 0.8,
  },
  hudStatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1C202B',
    borderWidth: 1,
    borderColor: '#2B3142',
    borderRadius: 2,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  hudStatLbl: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    letterSpacing: 0.7,
  },
  hudStatVal: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  secondaryTopBtn: {
    backgroundColor: '#1C202B',
    borderWidth: 1,
    borderColor: '#2B3142',
    borderRadius: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  secondaryTopTxt: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.6,
  },
  best11Btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  best11Txt: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.6,
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    paddingLeft: 12,
    paddingTop: 8,
  },
  bodyCompact: {
    gap: 8,
    paddingLeft: 8,
    paddingTop: 6,
  },
  pitchColumn: {
    flex: 1.65,
    gap: 8,
    minHeight: 0,
  },
  pitchFrame: {
    flex: 1,
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  pitchOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(6, 16, 10, 0.16)',
  },
  playerMarker: {
    position: 'absolute',
    width: CARD_WIDTH,
    alignItems: 'center',
    zIndex: 1,
  },
  playerMarkerDragging: {
    zIndex: 20,
    transform: [{ scale: 1.08 }],
  },
  jerseyWrap: {
    position: 'relative',
  },
  jerseyUnavail: {
    opacity: 0.85,
  },
  bookedCard: {
    position: 'absolute',
    left: -3,
    top: 0,
    width: 6,
    height: 9,
    borderRadius: 1,
    backgroundColor: '#FACC15',
  },
  statusIconsRow: {
    position: 'absolute',
    top: -3,
    right: -5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  miniRedCard: {
    width: 7,
    height: 10,
    borderRadius: 1,
    backgroundColor: '#E63946',
    borderWidth: 0.8,
    borderColor: '#FFFFFF',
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
  miniLoanBadge: {
    width: 10,
    height: 10,
    borderRadius: 1.5,
    backgroundColor: '#38BDF8',
    borderWidth: 0.8,
    borderColor: '#0E1017',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniLoanTxt: {
    color: '#0E1017',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 7,
    lineHeight: 8,
  },
  warnBadge: {
    position: 'absolute',
    top: -3,
    right: -4,
    width: 11,
    height: 11,
    borderRadius: 2,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0.8,
    borderColor: '#0E1017',
  },
  warnBadgeCritical: {
    backgroundColor: '#E63946',
  },
  warnBadgeText: {
    color: '#0E1017',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8,
    lineHeight: 9,
  },
  playerPill: {
    borderRadius: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
    width: CARD_WIDTH,
    alignItems: 'center',
    marginTop: -2,
    borderWidth: 1,
  },
  playerName: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    lineHeight: 11,
  },
  playerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  playerPos: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 8,
  },
  playerPosGk: {
    color: COLORS.gkYellow,
  },
  playerPosWarn: {
    color: '#F59E0B',
  },
  playerPosCritical: {
    color: '#F87171',
  },
  playerSep: {
    color: COLORS.textDim,
    fontSize: 7.5,
  },
  playerOvr: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8.5,
    fontVariant: ['tabular-nums'],
  },
  playerOvrWarn: {
    color: '#F59E0B',
  },
  playerOvrCritical: {
    color: '#F87171',
  },
  pitchStamTrack: {
    width: '100%',
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    marginTop: 2,
    overflow: 'hidden',
  },
  pitchStamFill: {
    height: '100%',
  },
  tacticsFooter: {
    height: 40,
    flexDirection: 'row',
    gap: 8,
  },
  tacticControl: {
    flex: 1,
    borderRadius: 4,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  controlPressed: {
    opacity: 0.78,
  },
  controlLabel: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.8,
  },
  formationValue: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 14,
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  styleValue: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
    letterSpacing: 0.5,
    flexShrink: 1,
  },
  roleBar: {
    height: 40,
    borderRadius: 4,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  roleBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  roleBarPlayer: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
    maxWidth: 110,
  },
  roleChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  roleChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 3,
    backgroundColor: '#11141C',
    borderWidth: 1,
    borderColor: '#2B3142',
  },
  roleChipText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
  },
  roleCloseBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  roleCloseText: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11,
  },
  benchColumn: {
    flex: 1,
    gap: 8,
    minHeight: 0,
  },
  benchCard: {
    flex: 1,
    borderRadius: 4,
    borderWidth: 1,
    overflow: 'hidden',
  },
  benchTabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  benchTabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  benchTabTxt: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10,
    letterSpacing: 0.7,
  },
  benchTabTxtActive: {
    color: COLORS.text,
  },
  benchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.rowBorder,
  },
  bTh: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9,
    letterSpacing: 0.7,
  },
  benchList: {
    flex: 1,
  },
  benchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.rowBorder,
  },
  benchRowPressed: {
    opacity: 0.78,
  },
  bColPos: {
    width: 30,
  },
  bColName: {
    flex: 1,
  },
  benchNameCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingRight: 4,
  },
  bColCond: {
    width: 34,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  bColOvr: {
    width: 28,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  bPos: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  bName: {
    color: COLORS.text,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    flexShrink: 1,
  },
  bCond: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  bOvr: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 11.5,
  },
  confirmButton: {
    height: 40,
    borderRadius: 3,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  confirmButtonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.99 }],
  },
  confirmButtonText: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 12,
    letterSpacing: 0.7,
  },
  confirmButtonArrow: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15,
  },
  rolesOverlay: {
    flex: 1,
    backgroundColor: 'rgba(8, 10, 16, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  rolesCard: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '85%',
    borderRadius: 4,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  rolesHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  rolesHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rolesTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 13.5,
    letterSpacing: 0.8,
  },
  rolesClose: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
    letterSpacing: 0.7,
  },
  roleGroup: {
    marginBottom: 12,
    gap: 6,
  },
  roleGroupLabel: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.8,
  },
  rolePickAuto: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 10.5,
  },
  rolePickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  rolePickChip: {
    backgroundColor: '#11141C',
    borderWidth: 1,
    borderColor: '#2B3142',
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  rolePickTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
});
