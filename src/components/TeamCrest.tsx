import React from 'react';
import { Image, ImageSourcePropType } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { Team } from '../types/game';

interface TeamCrestProps {
  team: Team;
  size?: number;
}

const OFFICIAL_CRESTS: Record<string, ImageSourcePropType> = {
  flamengo: require('../../assets/crests/flamengo.png'),
  fluminense: require('../../assets/crests/fluminense.png'),
  botafogo: require('../../assets/crests/botafogo.png'),
  vasco: require('../../assets/crests/vasco.png'),
};

const SHIELD_PATH =
  'M 100 10 L 185 38 L 178 130 C 174 178 142 212 100 232 C 58 212 26 178 22 130 L 15 38 Z';

export function TeamCrest({ team, size = 380 }: TeamCrestProps) {
  const officialSource = OFFICIAL_CRESTS[team.id];

  if (officialSource) {
    return (
      <Image
        source={officialSource}
        style={{ width: size, height: size * 1.15 }}
        resizeMode="contain"
      />
    );
  }

  return (
    <Svg width={size} height={size * 1.2} viewBox="0 0 200 240">
      <Path
        d={SHIELD_PATH}
        fill={team.secondaryColor}
        stroke={team.accentColor}
        strokeWidth="12"
      />
      <SvgText
        x="100"
        y="138"
        fill={team.accentColor}
        fontSize="52"
        fontWeight="900"
        textAnchor="middle"
      >
        {team.shortName}
      </SvgText>
    </Svg>
  );
}
