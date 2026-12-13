import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  LayoutChangeEvent,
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
import { Team } from '../types/game';
import { TeamJersey } from './TeamJersey';

interface TacticsViewProps {
  team: Team;
  onConfirmTeam?: () => void;
}

interface SelectedSlot {
  group: 'starter' | 'bench';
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
  pitchSize: { width: number; height: number };
  isSelected: boolean;
  onTap: () => void;
  onMove: (nextSlot: PitchSlot) => void;
}

function DraggablePlayerMarker({
  player,
  team,
  slot,
  currentPos,
  pitchSize,
  isSelected,
  onTap,
  onMove,
}: DraggablePlayerMarkerProps) {
  const [isDragging, setIsDragging] = useState(false);
  const startSlotRef = useRef<PitchSlot>(slot);
  const slotRef = useRef<PitchSlot>(slot);
  const pitchSizeRef = useRef(pitchSize);
  const onTapRef = useRef(onTap);
  const onMoveRef = useRef(onMove);

  slotRef.current = slot;
  pitchSizeRef.current = pitchSize;
  onTapRef.current = onTap;
  onMoveRef.current = onMove;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startSlotRef.current = slotRef.current;
          setIsDragging(true);
        },
        onPanResponderMove: (_, gestureState) => {
          const { width, height } = pitchSizeRef.current;
          if (width <= 0 || height <= 0) return;

          const dxPct = (gestureState.dx / width) * 100;
          const dyPct = (gestureState.dy / height) * 100;

          onMoveRef.current({
            x: clamp(startSlotRef.current.x + dxPct, 7, 93),
            y: clamp(startSlotRef.current.y + dyPct, 11, 89),
          });
        },
        onPanResponderRelease: (_, gestureState) => {
          setIsDragging(false);
          const moved = Math.hypot(gestureState.dx, gestureState.dy);
          if (moved < 6) {
            onTapRef.current();
          }
        },
        onPanResponderTerminate: () => {
          setIsDragging(false);
        },
      }),
    []
  );

  const left = (slot.x / 100) * pitchSize.width - CARD_WIDTH / 2;
  const top = (slot.y / 100) * pitchSize.height - CARD_HEIGHT / 2;
  const naturalPositions = player.positions ?? [player.position];
  const isOutOfPosition = !naturalPositions.includes(currentPos);
  const isCriticalMismatch =
    isOutOfPosition && (player.position === 'GOL' || currentPos === 'GOL');

  return (
    <View
      {...panResponder.panHandlers}
      style={[
        styles.playerMarker,
        { left, top },
        isDragging && styles.playerMarkerDragging,
      ]}
    >
      <View style={styles.jerseyWrap}>
        <TeamJersey
          team={team}
          number={player.number}
          isGoalkeeper={player.isGoalkeeper}
        />
        {isOutOfPosition && (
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
          <Text style={styles.playerOvr}>{player.ovr}</Text>
        </View>
      </View>
    </View>
  );
}

export function TacticsView({ team, onConfirmTeam }: TacticsViewProps) {
  const initialSquad = useMemo(() => getSquadForClub(team.id), [team.id]);
  const [starters, setStarters] = useState<Player[]>(initialSquad.starters);
  const [bench, setBench] = useState<Player[]>(initialSquad.bench);
  const [formationIndex, setFormationIndex] = useState(0);
  const [positions, setPositions] = useState<PitchSlot[]>(
    () => FORMATION_SLOTS[FORMATIONS[0]].map((s) => ({ ...s }))
  );
  const [roleOverrides, setRoleOverrides] = useState<(string | null)[]>(
    () => Array(11).fill(null)
  );
  const [styleIndex, setStyleIndex] = useState(0);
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

  const handleSelectPlayer = (group: 'starter' | 'bench', index: number) => {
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
    } else {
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
    if (onConfirmTeam) {
      onConfirmTeam();
      return;
    }
    Alert.alert(
      'Equipe confirmada',
      `${team.name} escalado no ${liveFormationLabel} (${tacticalStyle}).`
    );
  };

  return (
    <View style={styles.container}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <Text style={styles.title}>Tática</Text>
        <Text style={styles.clubBadge}>{team.name.toUpperCase()}</Text>
      </View>

      {/* Corpo em 2 colunas: Campo à esquerda + Banco à direita */}
      <View style={styles.body}>
        {/* Coluna do Campo */}
        <View style={styles.pitchColumn}>
          <View style={styles.pitchFrame} onLayout={handlePitchLayout}>
            {/* Gramado e marcações em SVG */}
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

            {/* 11 Titulares arrastáveis */}
            {pitchSize.width > 0 &&
              starters.map((player, index) => (
                <DraggablePlayerMarker
                  key={player.id}
                  player={player}
                  team={team}
                  slot={positions[index] ?? { x: 50, y: 50 }}
                  currentPos={effectivePositions[index] ?? player.position}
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

        {/* Coluna do Banco de Reservas */}
        <View style={styles.benchColumn}>
          <Text style={styles.benchTitle}>Banco de reservas</Text>

          <View style={styles.benchHeader}>
            <Text style={[styles.bTh, styles.bColNum]}>Nº</Text>
            <Text style={[styles.bTh, styles.bColPos]}>POS</Text>
            <Text style={[styles.bTh, styles.bColName]}>ATLETA</Text>
            <Text style={[styles.bTh, styles.bColOvr]}>OVR</Text>
          </View>

          <ScrollView
            style={styles.benchList}
            showsVerticalScrollIndicator={false}
          >
            {bench.map((player, index) => {
              const isSelected =
                selected?.group === 'bench' && selected.index === index;

              return (
                <Pressable
                  key={player.id}
                  onPress={() => handleSelectPlayer('bench', index)}
                  style={({ pressed }) => [
                    styles.benchRow,
                    isSelected && styles.benchRowSelected,
                    pressed && styles.benchRowPressed,
                  ]}
                >
                  <Text style={[styles.bNum, styles.bColNum]}>
                    {player.number}
                  </Text>
                  <Text
                    style={[
                      styles.bPos,
                      styles.bColPos,
                      player.isGoalkeeper && styles.playerPosGk,
                    ]}
                  >
                    {player.position}
                  </Text>
                  <Text style={[styles.bName, styles.bColName]} numberOfLines={1}>
                    {player.name}
                  </Text>
                  <Text style={[styles.bOvr, styles.bColOvr]}>{player.ovr}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={handleConfirm}
            style={({ pressed }) => [
              styles.confirmButton,
              pressed && styles.confirmButtonPressed,
            ]}
          >
            <Text style={styles.confirmButtonText}>Confirmar equipe</Text>
            <Text style={styles.confirmButtonArrow}>→</Text>
          </Pressable>
        </View>
      </View>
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
});
