import React from 'react';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
}

export function TrophyIcon({ size = 16, color = '#FACC15' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MedicalIcon({ size = 15, color = '#FB923C' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="4"
        stroke={color}
        strokeWidth="2"
      />
      <Path
        d="M12 8v8M8 12h8"
        stroke={color}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function SuspensionIcon() {
  return (
    <Svg width={10} height={14} viewBox="0 0 10 14" accessible accessibilityLabel="Suspenso">
      <Rect x={0.5} y={0.5} width={9} height={13} rx={1.5} fill="#EF233C" stroke="#FFF1F2" />
    </Svg>
  );
}

export function CardIcon({
  size = 14,
  color = '#FACC15',
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="6"
        y="3"
        width="12"
        height="18"
        rx="2"
        fill={color}
      />
    </Svg>
  );
}

export function BallIcon({ size = 14, color = '#F8FAFC' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth="1.9" />
      <Path
        d="M12 7.5 15.8 10.3 14.3 14.8H9.7L8.2 10.3 12 7.5Z"
        fill={color}
      />
      <Line x1="12" y1="2.5" x2="12" y2="7.5" stroke={color} strokeWidth="1.5" />
      <Line x1="15.8" y1="10.3" x2="21" y2="9" stroke={color} strokeWidth="1.5" />
      <Line x1="8.2" y1="10.3" x2="3" y2="9" stroke={color} strokeWidth="1.5" />
    </Svg>
  );
}

export function BoltIcon({ size = 16, color = '#5CE1B8' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M13 2 4.5 13.5H12L11 22l8.5-11.5H12L13 2Z"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function TargetIcon({ size = 16, color = '#F87171' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth="2" />
      <Circle cx="12" cy="12" r="5" stroke={color} strokeWidth="2" />
      <Circle cx="12" cy="12" r="1.8" fill={color} />
    </Svg>
  );
}

export function PassIcon({ size = 16, color = '#38BDF8' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="5" cy="18" r="2.5" stroke={color} strokeWidth="2" />
      <Circle cx="19" cy="6" r="2.5" stroke={color} strokeWidth="2" />
      <Path
        d="M7.5 16.5C11 14 13 10 16.5 7.5"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <Path
        d="M13 6h3.5v3.5"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ShieldIcon({ size = 16, color = '#A78BFA' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ScaleIcon({ size = 16, color = '#5CE1B8' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1="12" y1="4" x2="12" y2="20" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <Line x1="5" y1="8" x2="19" y2="8" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <Path d="M5 8 2.5 14h5L5 8ZM19 8l-2.5 6h5L19 8Z" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
      <Line x1="8" y1="20" x2="16" y2="20" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </Svg>
  );
}

export function MoneyIcon({ size = 15, color = '#5CE1B8' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="2.5" y="6" width="19" height="12" rx="2.5" stroke={color} strokeWidth="2" />
      <Circle cx="12" cy="12" r="3" stroke={color} strokeWidth="2" />
    </Svg>
  );
}

export function NewsIcon({ size = 16, color = '#CBD5E1' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="4" width="18" height="16" rx="2.5" stroke={color} strokeWidth="2" />
      <Line x1="7" y1="9" x2="17" y2="9" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <Line x1="7" y1="13" x2="13" y2="13" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <Line x1="7" y1="16.5" x2="15" y2="16.5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    </Svg>
  );
}

export function CompareIcon({ size = 15, color = '#5CE1B8' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7 16 3 12l4-4M3 12h11M17 8l4 4-4 4M21 12H10"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function SparklesIcon({ size = 14, color = '#06201A' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3Z"
        fill={color}
      />
    </Svg>
  );
}

/**
 * Renderiza 5 estrelas vetoriais para níveis de 1 a 10 (0.5★ até 5.0★).
 * Usa paths diretos (sem ClipPath) para 100% de compatibilidade no Android.
 */
export function StarRating({
  level,
  size = 15,
  color = '#FACC15',
  emptyColor = 'rgba(255, 255, 255, 0.16)',
}: {
  level: number;
  size?: number;
  color?: string;
  emptyColor?: string;
}) {
  const clamped = Math.max(1, Math.min(10, Math.round(level)));
  const FULL_STAR =
    'M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.1l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9L12 2.2Z';
  const LEFT_HALF_STAR =
    'M12 2.2v14.9l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9L12 2.2Z';

  return (
    <Svg width={size * 5 + 12} height={size} viewBox="0 0 132 24" fill="none">
      {[0, 1, 2, 3, 4].map((i) => {
        const starFullAt = (i + 1) * 2;
        const starHalfAt = i * 2 + 1;
        const x = i * 27;
        const isFull = clamped >= starFullAt;
        const isHalf = !isFull && clamped >= starHalfAt;
        return (
          <React.Fragment key={i}>
            <Path
              d={FULL_STAR}
              transform={`translate(${x}, 0)`}
              fill={isFull ? color : emptyColor}
            />
            {isHalf && (
              <Path
                d={LEFT_HALF_STAR}
                transform={`translate(${x}, 0)`}
                fill={color}
              />
            )}
          </React.Fragment>
        );
      })}
    </Svg>
  );
}
