import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
import { Team } from '../types/game';
import { SetPieceTakers, TeamLineupConfig } from '../types/match';
import { TeamJersey } from './TeamJersey';
import { SparklesIcon, SuspensionIcon } from './Icons';

export function PitchMarkings() {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 600 340"
      preserveAspectRatio="none"
      style={StyleSheet.absoluteFill}
    >
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <Rect
          key={i}
          x={i * 75}
          y={0}
          width={75}
          height={340}
          fill={i % 2 === 0 ? '#142636' : '#172C3E'}
        />
      ))}

      <Rect
        x="14"
        y="14"
        width="572"
        height="312"
        fill="none"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.5"
      />
      <Line
        x1="300"
        y1="14"
        x2="300"
        y2="326"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.5"
      />
      <Circle
        cx="300"
        cy="170"
        r="48"
        fill="none"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.5"
      />
      <Rect
        x="14"
        y="88"
        width="82"
        height="164"
        fill="none"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.5"
      />
      <Rect
        x="504"
        y="88"
        width="82"
        height="164"
        fill="none"
        stroke="rgba(255,255,255,0.16)"
        strokeWidth="1.5"
      />
    </Svg>
  );
}

interface TacticsViewProps {
  team: Team;
  opponentTeam?: Team;
  initialLineup?: TeamLineupConfig;
  fullRoster?: RosterPlayer[];
  restrictedIds?:string[];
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
  booked?: boolean;
  compact?: boolean;
  condition: number;
  pitchSize: { width: number; height: number };
  isSelected: boolean;
  onTap: () => void;
  onMove: (nextSlot: PitchSlot) => void;
}

export function DraggablePlayerMarker({
  player,
  team,
  slot,
  currentPos,
  condition,
  unavailable,
  booked,
  compact,
  pitchSize,
  isSelected,
  onTap,
  onMove,
}: DraggablePlayerMarkerProps) {
  const [isDragging, setIsDragging] = useState(false);
  // Mantém o mesmo gesto ativo durante os renders causados pelo arraste.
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
          x: clamp(start.x + gesture.dx * 100 / width, 7, 93),
          y: clamp(start.y + gesture.dy * 100 / height, 11, 89),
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
      update(next: typeof current) { current = next; },
    };
  });
  React.useLayoutEffect(() => {
    drag.update({ slot, pitchSize, onTap, onMove });
  }, [drag, slot, pitchSize, onTap, onMove]);

  const left = (slot.x / 100) * pitchSize.width - CARD_WIDTH / 2;
  const top = clamp((slot.y / 100) * pitchSize.height - CARD_HEIGHT / 2, 0, pitchSize.height - 60);
  const { effectiveOvr, delta, fit } = getEffectiveOvrForPosition(
    player,
    currentPos
  );
  const isOutOfPosition = fit.level !== 'natural';
  const isCriticalMismatch = fit.level === 'critical';
  const isSevereDrop = isCriticalMismatch || delta <= -12;

  return (
    <View
      accessible
      accessibilityLabel={[player.name, currentPos, unavailable].filter(Boolean).join(', ')}
      {...drag.responder.panHandlers}
      style={[
        styles.playerMarker,
        { left, top },
        compact && { transform: [{ scale: 0.82 }] },
        isDragging && styles.playerMarkerDragging,
      ]}
    >
      <View style={styles.jerseyWrap}>
        <TeamJersey
          team={team}
          number={player.number}
          isGoalkeeper={player.isGoalkeeper}
        />
        {booked && <View style={{ position: 'absolute', left: -4, top: 0, width: 8, height: 12, backgroundColor: '#FFDA39' }} />}
        {unavailable === 'SUSPENSO' ? (
          <View style={styles.suspensionCard}>
            <SuspensionIcon />
          </View>
        ) : unavailable ? (
          <View style={styles.blocked}>
            <Text style={styles.blockedText}>{unavailable==="CLÁUSULA"?"EMP":"DM"}</Text>
          </View>
        ) : isOutOfPosition && (
          <View
            style={[
              styles.warnBadge,
              isCriticalMismatch && styles.warnBadgeCritical,
            ]}
          >
            <Text style={styles.warnBadgeText}>!</Text>
          </View>
        )}
      </View>
      <View
        style={[
          styles.playerPill,
          isOutOfPosition && styles.playerPillWarn,
          isCriticalMismatch && styles.playerPillCritical,
          isSelected && styles.playerPillSelected,
          isDragging && styles.playerPillDragging,
        ]}
      >
        <Text style={styles.playerName} numberOfLines={1}>
          {player.name}
        </Text>
        <View style={styles.playerMetaRow}>
          <Text
            style={[
              styles.playerPos,
              player.isGoalkeeper && styles.playerPosGk,
              isOutOfPosition && styles.playerPosWarn,
              isCriticalMismatch && styles.playerPosCritical,
            ]}
          >
            {currentPos}
          </Text>
          <Text style={styles.playerSep}>|</Text>
          <Text
            style={[
              styles.playerOvr,
              delta < 0 && styles.playerOvrWarn,
              isSevereDrop && styles.playerOvrCritical,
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
                    ? '#5CE1B8'
                    : condition >= 65
                    ? '#FACC15'
                    : '#F87171',
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
}


export function TacticsView({
  team,
  opponentTeam,
  initialLineup,
  fullRoster = [],
  restrictedIds=[],suspendedIds = [],
  injuredIds = [],
  playerCondition = {},
  onOpenScout,
  onLineupChange,
  onConfirmTeam,
  isMatchDay = true,
}: TacticsViewProps) {
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [rightListTab, setRightListTab] = useState<'bench' | 'unlisted'>(
    'bench'
  );
  const [rolesModalOpen, setRolesModalOpen] = useState(false);
  const [setPieceTakers, setSetPieceTakers] = useState<SetPieceTakers>(
    () => initialLineup?.setPieceTakers ?? {}
  );
  const suspendedSet = useMemo(() => new Set(suspendedIds), [suspendedIds]);
  const injuredSet = useMemo(() => new Set(injuredIds), [injuredIds]);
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
    [
      formationIndex,
      tacticalStyle,
      starters,
      bench,
      positions,
      effectivePositions,
      setPieceTakers,
    ]
  );

  const onLineupChangeRef = useRef(onLineupChange);
  React.useLayoutEffect(() => { onLineupChangeRef.current = onLineupChange; }, [onLineupChange]);
  const isFirstMountRef = useRef(true);

  // Mantém a escalação sincronizada com a carreira sem causar loop de re-render
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    onLineupChangeRef.current?.(currentLineup);
  }, [currentLineup]);

  const handlePitchLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== pitchSize.width || height !== pitchSize.height) {
      setPitchSize({ width, height });
    }
  };

  const handleMoveStarter = (index: number, nextSlot: PitchSlot) => {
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
  };

  const handleSetStarterRole = (index: number, role: string) => {
    const slot = positions[index] ?? { x: 50, y: 50 };
    const basePos = getPositionForSlot(slot.x, slot.y);
    setRoleOverrides((prev) => {
      const updated = [...prev];
      updated[index] = role === basePos ? null : role;
      return updated;
    });
  };

  const selectedStarterIndex =
    selected?.group === 'starter' ? selected.index : null;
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
    selectedStarterIndex !== null
      ? effectivePositions[selectedStarterIndex]
      : null;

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

  const handleSelectPlayer = (
    group: 'starter' | 'bench' | 'unlisted',
    index: number
  ) => {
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
  };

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
    const barred=starters.filter(p=>restrictedIds.includes(p.id));
    if(isMatchDay&&barred.length){
      Alert.alert('Cláusula de empréstimo',barred.map(p=>p.name).join(', ')+' não pode enfrentar o clube cedente. Altere a escalação.');
      return;
    }
    const suspendedSet = new Set(suspendedIds);
    const suspendedStarters = starters.filter((s) => suspendedSet.has(s.id));
    if (isMatchDay && suspendedStarters.length > 0) {
      const names = suspendedStarters.map((s) => s.name).join(', ');
      Alert.alert(
        'Jogador suspenso escalado',
        `${names} está(ão) suspenso(s) nesta rodada! Troque por um reserva antes de ir para a partida.`
      );
      return;
    }

    const injuredSet = new Set(injuredIds);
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
    const blocked = new Set([...suspendedIds, ...injuredIds,...restrictedIds]);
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
    <View style={styles.container}>
      {/* Cabeçalho limpo */}
      <View style={styles.header}>
        <Text style={styles.title}>Tática</Text>

        <View style={styles.headerRight}>
          {opponentTeam && onOpenScout && (
            <Pressable
              onPress={onOpenScout}
              style={({ pressed }) => [
                styles.secondaryTopBtn,
                pressed && styles.confirmButtonPressed,
              ]}
            >
              <Text style={styles.secondaryTopTxt}>Rival</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => setRolesModalOpen(true)}
            style={({ pressed }) => [
              styles.secondaryTopBtn,
              pressed && styles.confirmButtonPressed,
            ]}
          >
            <Text style={styles.secondaryTopTxt}>Batedores</Text>
          </Pressable>
          <Pressable
            onPress={handleAutoPickBest11}
            style={({ pressed }) => [
              styles.best11Btn,
              pressed && styles.confirmButtonPressed,
            ]}
          >
            <SparklesIcon size={12} color="#06201A" />
            <Text style={styles.best11Txt}>Melhor 11</Text>
          </Pressable>
          <Text style={styles.clubBadge}>{team.name.toUpperCase()}</Text>
        </View>
      </View>

      {/* Corpo em 2 colunas: Campo à esquerda + Banco à direita */}
      <View style={styles.body}>
        {/* Coluna do Campo */}
        <View style={styles.pitchColumn}>
          <View style={styles.pitchFrame} onLayout={handlePitchLayout}>
            {/* Gramado e marcações em SVG */}
            <PitchMarkings />

            {/* 11 Titulares arrastáveis */}
            {pitchSize.width > 0 &&
              starters.map((player, index) => (
                <DraggablePlayerMarker
                  key={player.id}
                  player={player}
                  team={team}
                  slot={positions[index] ?? { x: 50, y: 50 }}
                  currentPos={effectivePositions[index] ?? player.position}
                  unavailable={suspendedSet.has(player.id) ? 'SUSPENSO' : injuredSet.has(player.id) ? 'LESÃO' : restrictedIds.includes(player.id)?'CLÁUSULA':undefined}
                  condition={playerCondition[player.id] ?? 100}
                  pitchSize={pitchSize}
                  isSelected={
                    selected?.group === 'starter' && selected.index === index
                  }
                  onTap={() => handleSelectPlayer('starter', index)}
                  onMove={(nextSlot) => handleMoveStarter(index, nextSlot)}
                />
              ))}
          </View>

          {/* Rodapé tático: Barra rápida de função ao selecionar titular OU Formação + Estilo */}
          {selectedStarter && selectedStarterIndex !== null ? (
            <View style={styles.roleBar}>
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
                          isActive && styles.roleChipActive,
                          pressed && styles.controlPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.roleChipText,
                            isActive && styles.roleChipTextActive,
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
                  pressed && styles.controlPressed,
                ]}
              >
                <Text style={styles.controlLabel}>FORMAÇÃO</Text>
                <Text style={styles.formationValue}>{liveFormationLabel}</Text>
              </Pressable>

              <Pressable
                onPress={handleCycleStyle}
                style={({ pressed }) => [
                  styles.tacticControl,
                  pressed && styles.controlPressed,
                ]}
              >
                <Text style={styles.controlLabel}>ESTILO</Text>
                <Text style={styles.styleValue}>{tacticalStyle}</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Coluna do Banco de Reservas + Não Relacionados */}
        <View style={styles.benchColumn}>
          <View style={styles.benchTabRow}>
            <Pressable
              onPress={() => setRightListTab('bench')}
              style={[
                styles.benchTabBtn,
                rightListTab === 'bench' && styles.benchTabBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.benchTabTxt,
                  rightListTab === 'bench' && styles.benchTabTxtActive,
                ]}
              >
                Banco ({bench.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setRightListTab('unlisted')}
              style={[
                styles.benchTabBtn,
                rightListTab === 'unlisted' && styles.benchTabBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.benchTabTxt,
                  rightListTab === 'unlisted' && styles.benchTabTxtActive,
                ]}
              >
                Fora ({unlistedPlayers.length})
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
                  cond >= 80 ? '#5CE1B8' : cond >= 65 ? '#FACC15' : '#F87171';
                const isSusp = suspendedSet.has(player.id);
                const isDm = injuredSet.has(player.id);

                return (
                  <Pressable
                    key={player.id}
                    onPress={() => handleSelectPlayer(groupKey, index)}
                    style={({ pressed }) => [
                      styles.benchRow,
                      isSelected && styles.benchRowSelected,
                      pressed && styles.benchRowPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.bPos,
                        styles.bColPos,
                        player.isGoalkeeper && styles.playerPosGk,
                      ]}
                    >
                      {player.position}
                    </Text>
                    <View style={[styles.bColName, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                      <Text style={[styles.bName, { flexShrink: 1 }]} numberOfLines={1}>
                        {player.name}
                      </Text>
                      {isDm && <Text style={styles.miniDmTag}>DM</Text>}
                      {!isDm && isSusp && <SuspensionIcon />}
                      {!isDm&&!isSusp&&restrictedIds.includes(player.id)&&<Text style={styles.miniDmTag}>EMP</Text>}
                    </View>
                    <Text
                      style={[
                        styles.bCond,
                        styles.bColCond,
                        { color: condColor },
                      ]}
                    >
                      {cond}%
                    </Text>
                    <Text style={[styles.bOvr, styles.bColOvr]}>{player.ovr}</Text>
                  </Pressable>
                );
              }
            )}
          </ScrollView>

          <Pressable
            onPress={handleConfirm}
            style={({ pressed }) => [
              styles.confirmButton,
              pressed && styles.confirmButtonPressed,
            ]}
          >
            <Text style={styles.confirmButtonText}>
              {isMatchDay
                ? 'Confirmar e jogar'
                : savedFeedback
                ? 'Escalação salva'
                : 'Salvar escalação'}
            </Text>
            <Text style={styles.confirmButtonArrow}>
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
          <View style={styles.rolesCard}>
            <View style={styles.rolesHead}>
              <Text style={styles.rolesTitle}>Capitão & Batedores Oficiais</Text>
              <Pressable onPress={() => setRolesModalOpen(false)}>
                <Text style={styles.rolesClose}>Fechar</Text>
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {(
                [
                  { key: 'captainId', label: 'CAPITÃO (+1% nos atributos técnicos)' },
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
                    <Text style={styles.roleGroupLabel}>{label}</Text>
                    {key === 'captainId' && captain !== setPieceTakers.captainId && (
                      <Text style={styles.rolePickTxt}>Escolha automática · {starters.find(p => p.id === captain)?.name}</Text>
                    )}
                    <View style={styles.rolePickGrid}>
                      {candidates.map((p) => {
                        const active = (key === 'captainId' ? captain : setPieceTakers[key]) === p.id;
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
                              active && styles.rolePickChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.rolePickTxt,
                                active && styles.rolePickTxtActive,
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
  mint: '#5CE1B8',
  mintButton: '#6EE7B7',
  gkYellow: '#FACC15',
  text: '#F8FAFC',
  textMuted: '#94A3B8',
  textDim: '#64748B',
  border: 'rgba(255, 255, 255, 0.08)',
  pillBg: 'rgba(10, 17, 27, 0.92)',
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  title: {
    color: COLORS.text,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 24,
    letterSpacing: -0.4,
  },
  clubBadge: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 12,
    letterSpacing: 1.3,
  },
  body: {
    flex: 1,
    flexDirection: 'row',
    gap: 18,
  },
  pitchColumn: {
    flex: 1.65,
    justifyContent: 'space-between',
  },
  pitchFrame: {
    flex: 1,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    position: 'relative',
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
  suspensionCard: {
    position: 'absolute', top: -2, right: -4, transform: [{ rotate: '10deg' }],
  },
  blocked: {
    position: 'absolute', bottom: 0, right: -5, paddingHorizontal: 3, borderRadius: 3,
    backgroundColor: '#A33D08', borderWidth: 1, borderColor: '#FFD9CF',
  },
  blockedText: { color: '#FFF', fontSize: 8, lineHeight: 10, fontWeight: '900', textAlign: 'center' },
  warnBadge: {
    position: 'absolute',
    top: -3,
    right: -6,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#0A111B',
  },
  warnBadgeCritical: {
    backgroundColor: '#EF4444',
  },
  warnBadgeText: {
    color: '#0A111B',
    fontFamily: 'Outfit_900Black',
    fontSize: 9,
    lineHeight: 11,
  },
  playerPill: {
    backgroundColor: COLORS.pillBg,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
    width: CARD_WIDTH,
    alignItems: 'center',
    marginTop: -2,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  playerPillWarn: {
    borderColor: '#F59E0B',
  },
  playerPillCritical: {
    borderColor: '#EF4444',
  },
  playerPillSelected: {
    borderColor: COLORS.mint,
    backgroundColor: 'rgba(20, 48, 56, 0.96)',
  },
  playerPillDragging: {
    borderColor: '#FFFFFF',
  },
  playerName: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
    lineHeight: 12,
  },
  playerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  playerPos: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 8.5,
  },
  playerPosGk: {
    color: COLORS.gkYellow,
  },
  playerPosWarn: {
    color: '#F59E0B',
  },
  playerPosCritical: {
    color: '#EF4444',
  },
  playerSep: {
    color: COLORS.textDim,
    fontSize: 8,
  },
  playerOvr: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 9,
  },
  playerOvrWarn: {
    color: '#F59E0B',
  },
  playerOvrCritical: {
    color: '#EF4444',
  },
  tacticsFooter: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: 6,
  },
  tacticControl: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  controlPressed: {
    opacity: 0.7,
  },
  controlLabel: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
    letterSpacing: 1.1,
  },
  formationValue: {
    color: COLORS.mint,
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 18,
    letterSpacing: 0.5,
  },
  styleValue: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 14,
  },
  roleBar: {
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginTop: 6,
  },
  roleBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  roleBarPlayer: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
    maxWidth: 96,
  },
  roleChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  roleChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  roleChipActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.2)',
    borderColor: COLORS.mint,
  },
  roleChipText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 11.5,
  },
  roleChipTextActive: {
    color: COLORS.mint,
  },
  roleCloseBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  roleCloseText: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
  },
  benchColumn: {
    flex: 1,
    justifyContent: 'space-between',
  },
  benchTitle: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 15,
    marginBottom: 6,
  },
  benchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 5,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  bTh: {
    color: COLORS.textDim,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 9.5,
    letterSpacing: 0.8,
  },
  benchList: {
    flex: 1,
    marginVertical: 4,
  },
  benchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    borderRadius: 4,
  },
  benchRowSelected: {
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
  },
  benchRowPressed: {
    opacity: 0.75,
  },
  bColNum: {
    width: 24,
  },
  bColPos: {
    width: 34,
  },
  bColName: {
    flex: 1,
  },
  bColOvr: {
    width: 30,
    textAlign: 'right',
  },
  bNum: {
    color: COLORS.textMuted,
    fontFamily: 'Outfit_500Medium',
    fontSize: 11.5,
  },
  bPos: {
    color: COLORS.mint,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11,
  },
  bName: {
    color: COLORS.text,
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12.5,
  },
  bOvr: {
    color: COLORS.text,
    fontFamily: 'Outfit_700Bold',
    fontSize: 12.5,
  },
  confirmButton: {
    backgroundColor: COLORS.mintButton,
    borderRadius: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  confirmButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  confirmButtonText: {
    color: '#06201A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 13.5,
  },
  confirmButtonArrow: {
    color: '#06201A',
    fontFamily: 'Outfit_700Bold',
    fontSize: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  best11Btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#6EE7B7',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  best11Txt: {
    color: '#06201A',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 10.5,
  },
  preMatchStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  preMatchVs: {
    color: '#64748B',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10,
  },
  preMatchOpp: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  preMatchSep: {
    color: '#475569',
    fontSize: 10,
  },
  preMatchStat: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 9.5,
  },
  statAdv: {
    color: '#5CE1B8',
  },
  statDis: {
    color: '#F87171',
  },
  pitchStamTrack: {
    width: '100%',
    height: 3,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    marginTop: 2,
    overflow: 'hidden',
  },
  pitchStamFill: {
    height: '100%',
    borderRadius: 99,
  },
  benchTabRow: {
    flexDirection: 'row',
    gap: 5,
    marginBottom: 8,
  },
  benchTabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  benchTabBtnActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.16)',
    borderColor: '#5CE1B8',
  },
  benchTabTxt: {
    color: '#94A3B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  benchTabTxtActive: {
    color: '#5CE1B8',
  },
  bColCond: {
    width: 34,
    textAlign: 'right',
  },
  bCond: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
  },
  miniDmTag: {
    color: '#FB923C',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 8,
  },
  secondaryTopBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  secondaryTopTxt: {
    color: '#E2E8F0',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10.5,
  },
  rolesOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 11, 19, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  rolesCard: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '85%',
    backgroundColor: '#111C2D',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 16,
    gap: 10,
  },
  rolesHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rolesTitle: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 15.5,
  },
  rolesClose: {
    color: '#94A3B8',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 12,
  },
  roleGroup: {
    marginBottom: 12,
    gap: 6,
  },
  roleGroupLabel: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_700Bold',
    fontSize: 10,
    letterSpacing: 0.8,
  },
  rolePickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  rolePickChip: {
    backgroundColor: '#0C1524',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  rolePickChipActive: {
    backgroundColor: 'rgba(92, 225, 184, 0.18)',
    borderColor: '#5CE1B8',
  },
  rolePickTxt: {
    color: '#CBD5E1',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 10.5,
  },
  rolePickTxtActive: {
    color: '#5CE1B8',
  },
});
