import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import {
  Animated,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { Agent2D, Ball2D, PlayMode } from '../engine/matchSim2D';
import { MatchState, MatchTeamInput, TeamKit, TeamSide } from '../types/match';

export interface MatchPitch2DHandle {
  /** Atualiza as posições dos 22 botões e da bola a 60fps SEM causar re-render do React */
  syncPositions: (agents: Agent2D[], ball: Ball2D) => void;
}

interface MatchPitch2DProps {
  home: MatchTeamInput;
  away: MatchTeamInput;
  agents: Agent2D[];
  ball: Ball2D;
  playMode: PlayMode;
  setPieceSide: TeamSide;
  offsideLineX: number | null;
  matchState: MatchState;
}

const VB_W = 1000;
const VB_H = 620;
const PAD_X = 34;
const PAD_Y = 24;
const PITCH_W = VB_W - PAD_X * 2;
const PITCH_H = VB_H - PAD_Y * 2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const KitButton = React.memo(function KitButton({
  number,
  name,
  isGoalkeeper,
  kit,
  side,
  size,
  animX,
  animY,
  hasBall,
  highlightColor,
}: {
  number: number;
  name: string;
  isGoalkeeper: boolean;
  kit: TeamKit;
  side: TeamSide;
  size: number;
  animX: Animated.Value;
  animY: Animated.Value;
  hasBall: boolean;
  highlightColor?: string;
}) {
  const gkColor = side === 'home' ? '#FACC15' : '#38BDF8';
  const radius = size / 2;
  const ringColor =
    highlightColor ?? (hasBall ? 'rgba(255,255,255,0.92)' : undefined);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.tokenWrap,
        {
          width: size,
          height: size,
          transform: [{ translateX: animX }, { translateY: animY }],
        },
      ]}
    >
      {ringColor && (
        <View
          style={[
            styles.tokenHalo,
            {
              width: size + 7,
              height: size + 7,
              borderRadius: (size + 7) / 2,
              borderColor: ringColor,
            },
          ]}
        />
      )}

      <View
        style={[
          styles.tokenCircle,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: isGoalkeeper ? gkColor : kit.primaryColor,
            borderColor: isGoalkeeper ? '#0A111B' : 'rgba(255,255,255,0.9)',
          },
        ]}
      >
        {!isGoalkeeper && kit.pattern === 'horizontal_stripes' && (
          <View style={styles.patternCol}>
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.secondaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.primaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.secondaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.primaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.secondaryColor }]}
            />
          </View>
        )}

        {!isGoalkeeper && kit.pattern === 'vertical_tricolor' && (
          <View style={styles.patternRow}>
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.primaryColor }]}
            />
            <View
              style={[styles.stripeThin, { backgroundColor: kit.accentColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.secondaryColor }]}
            />
            <View
              style={[styles.stripeThin, { backgroundColor: kit.accentColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.primaryColor }]}
            />
          </View>
        )}

        {!isGoalkeeper && kit.pattern === 'vertical_stripes' && (
          <View style={styles.patternRow}>
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.secondaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.primaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.secondaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.primaryColor }]}
            />
            <View
              style={[styles.stripeFlex, { backgroundColor: kit.secondaryColor }]}
            />
          </View>
        )}

        {!isGoalkeeper && kit.pattern === 'diagonal_sash' && (
          <View
            style={[styles.patternFill, { backgroundColor: kit.primaryColor }]}
          >
            <View
              style={[
                styles.diagonalSash,
                {
                  width: size * 1.6,
                  height: size * 0.28,
                  backgroundColor: kit.secondaryColor,
                },
              ]}
            />
          </View>
        )}

        <Text
          style={[
            styles.tokenNumber,
            {
              fontSize: Math.max(9, Math.round(size * 0.44)),
              color: isGoalkeeper ? '#0A111B' : kit.numberColor,
            },
            !isGoalkeeper && styles.tokenNumberShadow,
          ]}
        >
          {number}
        </Text>
      </View>

      {hasBall && (
        <View style={styles.carrierNamePill}>
          <Text style={styles.carrierNameText} numberOfLines={1}>
            {name}
          </Text>
        </View>
      )}
    </Animated.View>
  );
});

const StaticPitchBackground = React.memo(function StaticPitchBackground() {
  const stroke = 'rgba(255,255,255,0.72)';
  const cy = VB_H / 2;
  const rightEdge = PAD_X + PITCH_W;
  const bottomEdge = PAD_Y + PITCH_H;

  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      preserveAspectRatio="none"
      style={StyleSheet.absoluteFill}
    >
      <Rect x={0} y={0} width={VB_W} height={VB_H} fill="#0F3E22" />

      {Array.from({ length: 12 }).map((_, i) => (
        <Rect
          key={i}
          x={PAD_X + (PITCH_W / 12) * i}
          y={PAD_Y}
          width={PITCH_W / 12}
          height={PITCH_H}
          fill={i % 2 === 0 ? '#1E7340' : '#196637'}
        />
      ))}

      <Rect
        x={PAD_X}
        y={PAD_Y}
        width={PITCH_W}
        height={PITCH_H}
        fill="none"
        stroke={stroke}
        strokeWidth={2.8}
      />

      <Line
        x1={VB_W / 2}
        y1={PAD_Y}
        x2={VB_W / 2}
        y2={bottomEdge}
        stroke={stroke}
        strokeWidth={2.8}
      />
      <Circle
        cx={VB_W / 2}
        cy={cy}
        r={74}
        fill="none"
        stroke={stroke}
        strokeWidth={2.8}
      />
      <Circle cx={VB_W / 2} cy={cy} r={4.5} fill="rgba(255,255,255,0.9)" />

      {/* Arcos dos 4 escanteios */}
      <Path
        d={`M ${PAD_X} ${PAD_Y + 14} A 14 14 0 0 0 ${PAD_X + 14} ${PAD_Y}`}
        fill="none"
        stroke={stroke}
        strokeWidth={2.2}
      />
      <Path
        d={`M ${rightEdge - 14} ${PAD_Y} A 14 14 0 0 0 ${rightEdge} ${PAD_Y + 14}`}
        fill="none"
        stroke={stroke}
        strokeWidth={2.2}
      />
      <Path
        d={`M ${PAD_X + 14} ${bottomEdge} A 14 14 0 0 0 ${PAD_X} ${bottomEdge - 14}`}
        fill="none"
        stroke={stroke}
        strokeWidth={2.2}
      />
      <Path
        d={`M ${rightEdge} ${bottomEdge - 14} A 14 14 0 0 0 ${rightEdge - 14} ${bottomEdge}`}
        fill="none"
        stroke={stroke}
        strokeWidth={2.2}
      />

      {/* Grande área esquerda + meia-lua */}
      <Rect
        x={PAD_X}
        y={cy - 152}
        width={148}
        height={304}
        fill="none"
        stroke={stroke}
        strokeWidth={2.8}
      />
      <Path
        d={`M ${PAD_X + 148} ${cy - 54} A 68 68 0 0 1 ${PAD_X + 148} ${cy + 54}`}
        fill="none"
        stroke={stroke}
        strokeWidth={2.5}
      />
      <Rect
        x={PAD_X}
        y={cy - 70}
        width={52}
        height={140}
        fill="none"
        stroke={stroke}
        strokeWidth={2.6}
      />
      <Circle cx={PAD_X + 104} cy={cy} r={4} fill="rgba(255,255,255,0.9)" />
      <Rect
        x={PAD_X - 18}
        y={cy - 44}
        width={18}
        height={88}
        fill="rgba(255,255,255,0.12)"
        stroke="rgba(255,255,255,0.92)"
        strokeWidth={2.4}
      />

      {/* Grande área direita + meia-lua */}
      <Rect
        x={rightEdge - 148}
        y={cy - 152}
        width={148}
        height={304}
        fill="none"
        stroke={stroke}
        strokeWidth={2.8}
      />
      <Path
        d={`M ${rightEdge - 148} ${cy - 54} A 68 68 0 0 0 ${rightEdge - 148} ${cy + 54}`}
        fill="none"
        stroke={stroke}
        strokeWidth={2.5}
      />
      <Rect
        x={rightEdge - 52}
        y={cy - 70}
        width={52}
        height={140}
        fill="none"
        stroke={stroke}
        strokeWidth={2.6}
      />
      <Circle cx={rightEdge - 104} cy={cy} r={4} fill="rgba(255,255,255,0.9)" />
      <Rect
        x={rightEdge}
        y={cy - 44}
        width={18}
        height={88}
        fill="rgba(255,255,255,0.12)"
        stroke="rgba(255,255,255,0.92)"
        strokeWidth={2.4}
      />
    </Svg>
  );
});

export const MatchPitch2D = forwardRef<MatchPitch2DHandle, MatchPitch2DProps>(
  function MatchPitch2D(
    { home, away, agents, ball, playMode, setPieceSide, offsideLineX, matchState },
    ref
  ) {
    const [pitchLayout, setPitchLayout] = useState({ width: 0, height: 0 });
    const [animations] = useState(() => new Map<string, {
      x: Animated.Value; y: Animated.Value; lastX:number; lastY:number
    }>());
    const [ballAnim] = useState(() => ({
      x: new Animated.Value(0),
      y: new Animated.Value(0),
    }));
    const getAgentAnim = useCallback((key: string) => {
      let pair = animations.get(key);
      if (!pair) {
        pair = { x: new Animated.Value(0), y: new Animated.Value(0), lastX:-Infinity, lastY:-Infinity };
        animations.set(key, pair);
      }
      return pair;
    }, [animations]);

    const syncPositions = useCallback(
      (currentAgents: Agent2D[], currentBall: Ball2D) => {
        const { width, height } = pitchLayout;
        if (width <= 0 || height <= 0) return;

        const padXPx = (PAD_X / VB_W) * width;
        const padYPx = (PAD_Y / VB_H) * height;
        const fieldWPx = width - padXPx * 2;
        const fieldHPx = height - padYPx * 2;

        const tokenSize = clamp(
          Math.round(Math.min(fieldWPx, fieldHPx) * 0.088),
          19,
          29
        );
        const radius = tokenSize / 2;
        const ballSize = clamp(Math.round(tokenSize * 0.44), 9, 13);
        const ballRadius = ballSize / 2;

        for (let i = 0; i < currentAgents.length; i += 1) {
          const a = currentAgents[i];
          if (a.sentOff) continue;
          const pair = getAgentAnim(`${a.side}-${a.id}`);
          const pxX = padXPx + (clamp(a.x, 0, 100) / 100) * fieldWPx - radius;
          const pxY = padYPx + (clamp(a.y, 0, 100) / 100) * fieldHPx - radius;
          // Compara com a última posição desenhada para acumular deslocamentos pequenos.
          if(Math.abs(pxX-pair.lastX)>=0.12){ pair.lastX=pxX; pair.x.setValue(pxX); }
          if(Math.abs(pxY-pair.lastY)>=0.12){ pair.lastY=pxY; pair.y.setValue(pxY); }
        }

        const bx =
          padXPx + (clamp(currentBall.x, 0, 100) / 100) * fieldWPx - ballRadius;
        const by =
          padYPx + (clamp(currentBall.y, 0, 100) / 100) * fieldHPx - ballRadius;
        ballAnim.x.setValue(bx);
        ballAnim.y.setValue(by);
      },
      [pitchLayout, getAgentAnim, ballAnim]
    );

    useImperativeHandle(ref, () => ({ syncPositions }), [syncPositions]);

    // Sincroniza quando o layout muda ou ao trocar elenco/resetar
    useEffect(() => {
      syncPositions(agents, ball);
    }, [pitchLayout, agents, ball, syncPositions]);

    const handleLayout = (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      if (
        width > 0 &&
        height > 0 &&
        (width !== pitchLayout.width || height !== pitchLayout.height)
      ) {
        setPitchLayout({ width, height });
      }
    };

    const latestEvent =
      matchState.events.length > 0
        ? matchState.events[matchState.events.length - 1]
        : undefined;

    const padXPx = (PAD_X / VB_W) * pitchLayout.width;
    const padYPx = (PAD_Y / VB_H) * pitchLayout.height;
    const fieldWPx = pitchLayout.width - padXPx * 2;
    const fieldHPx = pitchLayout.height - padYPx * 2;
    const toPxX = (pctX: number) =>
      padXPx + (clamp(pctX, 0, 100) / 100) * fieldWPx;

    const tokenSize = clamp(
      Math.round(Math.min(fieldWPx, fieldHPx) * 0.088),
      19,
      29
    );
    const ballSize = clamp(Math.round(tokenSize * 0.44), 9, 13);

    const isRecentEvent =
      latestEvent &&
      Math.abs(latestEvent.minute - matchState.minute) <= 1 &&
      (latestEvent.type === 'goal' ||
        latestEvent.type === 'red_card' ||
        latestEvent.type === 'second_yellow' ||
        latestEvent.type === 'injury');

    const showGoalBanner =
      isRecentEvent &&
      latestEvent?.type === 'goal' &&
      playMode === 'goal_celebration';

    const setPieceLabel =
      playMode === 'penalty'
        ? `PÊNALTI · ${setPieceSide === 'home' ? home.team.shortName : away.team.shortName}`
        : playMode === 'corner'
        ? `ESCANTEIO · ${setPieceSide === 'home' ? home.team.shortName : away.team.shortName}`
        : playMode === 'free_kick'
        ? `FALTA · ${setPieceSide === 'home' ? home.team.shortName : away.team.shortName}`
        : playMode === 'throw_in'
        ? `LATERAL · ${setPieceSide === 'home' ? home.team.shortName : away.team.shortName}`
        : playMode === 'offside'
        ? 'IMPEDIMENTO'
        : null;

    return (
      <View style={styles.pitchWrap} onLayout={handleLayout}>
        <StaticPitchBackground />

        {pitchLayout.width > 0 && pitchLayout.height > 0 && (
          <>
            {playMode === 'offside' && offsideLineX !== null && (
              <View
                pointerEvents="none"
                style={[
                  styles.offsideLine,
                  {
                    left: toPxX(offsideLineX) - 1,
                    top: padYPx,
                    height: fieldHPx,
                  },
                ]}
              />
            )}

            {agents.map((agent) => {
              if (agent.sentOff) return null;
              const key = `${agent.side}-${agent.id}`;
              const anim = getAgentAnim(key);
              const kit = agent.side === 'home' ? home.kit : away.kit;
              let highlightColor: string | undefined;
              if (agent.injured) {
                highlightColor = '#FB923C';
              } else if (isRecentEvent && latestEvent?.playerId === agent.id) {
                highlightColor =
                  latestEvent.type === 'goal' ? '#5CE1B8' : '#F87171';
              }
              return (
                <KitButton
                  key={key}
                  number={agent.number}
                  name={agent.name}
                  isGoalkeeper={agent.isGoalkeeper}
                  kit={kit}
                  side={agent.side}
                  size={tokenSize}
                  animX={anim.x}
                  animY={anim.y}
                  hasBall={ball.ownerId === agent.id}
                  highlightColor={highlightColor}
                />
              );
            })}

            {/* Bola 2D animada via Animated.Value (60fps sem re-render!) */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.ball,
                {
                  width: ballSize,
                  height: ballSize,
                  borderRadius: ballSize / 2,
                  transform: [
                    { translateX: ballAnim.x },
                    { translateY: ballAnim.y },
                  ],
                },
              ]}
            >
              <View style={styles.ballDot} />
            </Animated.View>
          </>
        )}

        {setPieceLabel && !showGoalBanner && (
          <View
            style={[
              styles.setPieceBadge,
              playMode === 'offside' && styles.offsideBadge,
            ]}
            pointerEvents="none"
          >
            <Text
              style={[
                styles.setPieceBadgeText,
                playMode === 'offside' && styles.offsideBadgeText,
              ]}
            >
              {setPieceLabel}
            </Text>
          </View>
        )}

        {showGoalBanner && (
          <View style={styles.bannerOverlay} pointerEvents="none">
            <Text style={styles.bannerTitle}>
              {latestEvent?.goalType === 'olympic'
                ? 'GOL OLÍMPICO!!'
                : latestEvent?.goalType === 'free_kick'
                ? 'GOLAÇO DE FALTA!'
                : latestEvent?.goalType === 'penalty'
                ? 'GOL DE PÊNALTI!'
                : 'GOOOL!'}
            </Text>
            <Text style={styles.bannerSub} numberOfLines={1}>
              {latestEvent?.playerName}
              {latestEvent?.assistPlayerName
                ? ` · Assist.: ${latestEvent.assistPlayerName}`
                : ''}
            </Text>
          </View>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  pitchWrap: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#0F3E22',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  tokenWrap: {
    position: 'absolute',
    left: 0,
    top: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tokenHalo: {
    position: 'absolute',
    borderWidth: 2,
  },
  tokenCircle: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.6,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 2,
  },
  patternCol: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'column',
  },
  patternRow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  patternFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripeFlex: {
    flex: 1,
  },
  stripeThin: {
    flex: 0.35,
  },
  diagonalSash: {
    transform: [{ rotate: '-45deg' }],
  },
  tokenNumber: {
    fontFamily: 'Outfit_900Black',
    textAlign: 'center',
    includeFontPadding: false,
  },
  tokenNumberShadow: {
    textShadowColor: '#000000',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  carrierNamePill: {
    position: 'absolute',
    top: '100%',
    marginTop: 2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(10, 17, 27, 0.88)',
    minWidth: 44,
    alignItems: 'center',
  },
  carrierNameText: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_700Bold',
    fontSize: 8.5,
  },
  ball: {
    position: 'absolute',
    left: 0,
    top: 0,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.6,
    borderColor: '#0A111B',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 2,
  },
  ballDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#0A111B',
  },
  bannerOverlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '36%',
    backgroundColor: 'rgba(10, 17, 27, 0.92)',
    borderWidth: 1.5,
    borderColor: '#5CE1B8',
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 12,
    alignItems: 'center',
  },
  bannerTitle: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_900Black',
    fontSize: 19,
    letterSpacing: 1.1,
  },
  bannerSub: {
    color: '#F8FAFC',
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 11.5,
    marginTop: 2,
  },
  setPieceBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: 10,
    backgroundColor: 'rgba(10, 17, 27, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(92, 225, 184, 0.55)',
    paddingHorizontal: 11,
    paddingVertical: 3.5,
    borderRadius: 99,
  },
  setPieceBadgeText: {
    color: '#5CE1B8',
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 9.5,
    letterSpacing: 0.8,
  },
  offsideBadge: {
    borderColor: 'rgba(251, 146, 60, 0.85)',
  },
  offsideBadgeText: {
    color: '#FB923C',
  },
  offsideLine: {
    position: 'absolute',
    width: 2,
    borderStyle: 'dashed',
    borderLeftWidth: 2,
    borderColor: 'rgba(248, 113, 113, 0.92)',
  },
});
