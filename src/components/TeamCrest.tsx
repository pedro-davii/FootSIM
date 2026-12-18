import {europeCrests} from '../data/europeCrests';
import React from 'react';
import { Image, ImageSourcePropType } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { Team } from '../types/game';

interface TeamCrestProps {
  team: Team;
  size?: number;
}

const OFFICIAL_CRESTS: Record<string, ImageSourcePropType> = {
  ...europeCrests,
  'internacional': require('../../assets/crests/internacional.png'),
  'chapecoense': require('../../assets/crests/chapecoense.png'),
  'remo': require('../../assets/crests/remo.png'),
  'sport': require('../../assets/crests/sport.png'),
  'ceara': require('../../assets/crests/ceara.png'),
  'goias': require('../../assets/crests/goias.png'),
  'atletico-go': require('../../assets/crests/atletico-go.png'),
  'criciuma': require('../../assets/crests/criciuma.png'),
  'cuiaba': require('../../assets/crests/cuiaba.png'),
  'crb': require('../../assets/crests/crb.png'),
  'operario-pr': require('../../assets/crests/operario-pr.png'),
  'botafogo-sp': require('../../assets/crests/botafogo-sp.png'),
  'nautico': require('../../assets/crests/nautico.png'),
  'athletic-club': require('../../assets/crests/athletic-club.png'),
  'sao-bernardo': require('../../assets/crests/sao-bernardo.png'),
  'maringa': require('../../assets/crests/maringa.png'),
  'ferroviaria': require('../../assets/crests/ferroviaria.png'),
  'santa-cruz': require('../../assets/crests/santa-cruz.png'),
  'inter-de-limeira': require('../../assets/crests/inter-de-limeira.png'),
  flamengo: require('../../assets/crests/flamengo.png'),
  fluminense: require('../../assets/crests/fluminense.png'),
  botafogo: require('../../assets/crests/botafogo.png'),
  vasco: require('../../assets/crests/vasco.png'),
  palmeiras: require('../../assets/crests/palmeiras.png'),
  corinthians: require('../../assets/crests/corinthians.png'),
  'sao-paulo': require('../../assets/crests/sao-paulo.png'),
  santos: require('../../assets/crests/santos.png'),
  cruzeiro: require('../../assets/crests/cruzeiro.png'),
  'atletico-mg': require('../../assets/crests/atletico-mg.png'),
  gremio: require('../../assets/crests/gremio.png'),
  bahia: require('../../assets/crests/bahia.png'),
  vitoria: require('../../assets/crests/vitoria.png'),
  fortaleza: require('../../assets/crests/fortaleza.png'),
  'athletico-pr': require('../../assets/crests/athletico-pr.png'),
  coritiba: require('../../assets/crests/coritiba.png'),
  bragantino: require('../../assets/crests/bragantino.png'),
  juventude: require('../../assets/crests/juventude.png'),
  mirassol: require('../../assets/crests/mirassol.png'),
  novorizontino: require('../../assets/crests/novorizontino.png'),
  'vila-nova': require('../../assets/crests/vila-nova.png'),
};

const SHIELD_PATH =
  'M100 10 L182 34 L175 126 C171 174 139 205 100 220 C61 205 29 174 25 126 L18 34 Z';

export function TeamCrest({ team, size = 380 }: TeamCrestProps) {
  const official = OFFICIAL_CRESTS[team.id] ?? OFFICIAL_CRESTS[team.crestStyle];

  if (official) {
    return (
      <Image
        source={official}
        style={{ width: size, height: size * 1.15 }}
        resizeMode="contain"
      />
    );
  }

  return (
    <Svg width={size} height={size * 1.15} viewBox="0 0 200 230">
      <Path
        d={SHIELD_PATH}
        fill={team.primaryColor}
        stroke="#FFFFFF"
        strokeWidth="7"
      />
      <SvgText
        x="100"
        y="128"
        fill="#FFFFFF"
        fontSize="48"
        fontWeight="900"
        textAnchor="middle"
      >
        {team.shortName}
      </SvgText>
    </Svg>
  );
}
