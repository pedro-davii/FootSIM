import React from 'react';
import Svg, {
  ClipPath,
  Defs,
  G,
  Path,
  Polygon,
  Rect,
  Text as SvgText,
} from 'react-native-svg';
import { Team } from '../types/game';

interface TeamJerseyProps {
  team: Team;
  number: number;
  isGoalkeeper?: boolean;
}

const JERSEY_PATH =
  'M11 2 L14 6 L22 6 L25 2 L34 7 L30 14 L26 12 L26 28 L10 28 L10 12 L6 14 L2 7 Z';

export function TeamJersey({ team, number, isGoalkeeper }: TeamJerseyProps) {
  const clipId = `jersey-${team.id}-${number}-${isGoalkeeper ? 'gk' : 'out'}`;

  if (isGoalkeeper) {
    return (
      <Svg width={30} height={26} viewBox="0 0 36 30">
        <Path
          d={JERSEY_PATH}
          fill="#FACC15"
          stroke="#0A111B"
          strokeWidth="1.2"
        />
        <SvgText
          x="18"
          y="21"
          fill="#0A111B"
          fontSize="11.5"
          fontWeight="900"
          textAnchor="middle"
        >
          {number}
        </SvgText>
      </Svg>
    );
  }

  return (
    <Svg width={30} height={26} viewBox="0 0 36 30">
      <Defs>
        <ClipPath id={clipId}>
          <Path d={JERSEY_PATH} />
        </ClipPath>
      </Defs>

      <G clipPath={`url(#${clipId})`}>
        {team.id === 'flamengo' && (
          <>
            <Rect x="0" y="0" width="36" height="30" fill="#111111" />
            <Rect x="0" y="2" width="36" height="5" fill="#C8200A" />
            <Rect x="0" y="12" width="36" height="5" fill="#C8200A" />
            <Rect x="0" y="22" width="36" height="5" fill="#C8200A" />
          </>
        )}

        {team.id === 'fluminense' && (
          <>
            <Rect x="0" y="0" width="36" height="30" fill="#FFFFFF" />
            <Rect x="2" y="0" width="6" height="30" fill="#8C0E28" />
            <Rect x="10" y="0" width="6" height="30" fill="#005A2B" />
            <Rect x="18" y="0" width="6" height="30" fill="#8C0E28" />
            <Rect x="26" y="0" width="6" height="30" fill="#005A2B" />
          </>
        )}

        {team.id === 'botafogo' && (
          <>
            <Rect x="0" y="0" width="36" height="30" fill="#FFFFFF" />
            <Rect x="2" y="0" width="5.5" height="30" fill="#111111" />
            <Rect x="12" y="0" width="5.5" height="30" fill="#111111" />
            <Rect x="22" y="0" width="5.5" height="30" fill="#111111" />
            <Rect x="31" y="0" width="5" height="30" fill="#111111" />
          </>
        )}

        {team.id === 'vasco' && (
          <>
            <Rect x="0" y="0" width="36" height="30" fill="#111111" />
            <Polygon points="2,24 24,2 32,2 8,28 2,28" fill="#FFFFFF" />
          </>
        )}

        {team.id !== 'flamengo' &&
          team.id !== 'fluminense' &&
          team.id !== 'botafogo' &&
          team.id !== 'vasco' && (
            <Rect x="0" y="0" width="36" height="30" fill={team.primaryColor} />
          )}
      </G>

      <Path
        d={JERSEY_PATH}
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1"
      />

      {/* Número com contorno suave para leitura perfeita sobre listras */}
      <SvgText
        x="18"
        y="21"
        fill="#0A111B"
        stroke="#0A111B"
        strokeWidth="2.8"
        fontSize="11.5"
        fontWeight="900"
        textAnchor="middle"
      >
        {number}
      </SvgText>
      <SvgText
        x="18"
        y="21"
        fill="#FFFFFF"
        fontSize="11.5"
        fontWeight="900"
        textAnchor="middle"
      >
        {number}
      </SvgText>
    </Svg>
  );
}
