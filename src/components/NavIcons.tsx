import React from 'react';
import Svg, { Path } from 'react-native-svg';

export type NavIconName =
  | 'central'
  | 'mercado'
  | 'tatica'
  | 'elenco'
  | 'noticias'
  | 'calendario'
  | 'treino'
  | 'base'
  | 'tabela'
  | 'diretoria'
  | 'trofeus';

interface NavIconProps {
  name: NavIconName;
  size?: number;
  color?: string;
}

const PATHS: Record<NavIconName, string> = {
  central: 'M12 3L2 11h3v10h5v-6h4v6h5V11h3L12 3z',
  mercado: 'M16 3l5 4-5 4V8H4V6h12V3zM8 21l-5-4 5-4v3h12v2H8v3z',
  tatica:
    'M3 4h18v16H3V4zm8 2v4.1A2.5 2.5 0 0 0 9.5 12c0 1.1.7 2 1.5 2.4V18h2v-3.6c.8-.4 1.5-1.3 1.5-2.4s-.7-2-1.5-2.4V6h-2z',
  elenco:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7 1a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.3 3.1-6 7-6s7 2.7 7 6v1H2v-1zm15.5-4.8c2.6.5 4.5 2.4 4.5 4.8v1h-4v-1c0-1.9-.6-3.5-1.6-4.8h1.1z',
  noticias:
    'M2 5h20v14H2V5zm2 2v.4l8 5.2 8-5.2V7H4zm16 10V9.8l-8 5.2-8-5.2V17h16z',
  calendario: 'M7 2h2v2h6V2h2v2h4v18H3V4h4V2zm12 8H5v10h14V10z',
  treino: 'M13 2L4 14h6l-1 8 11-13h-7l0-7z',
  base: 'M12 2l3.1 6.3L22 9.3l-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1L12 2z',
  tabela: 'M4 5h16v3H4V5zm0 5.5h16v3H4v-3zM4 16h16v3H4v-3z',
  diretoria: 'M12 2L3 6v6c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V6l-9-4z',
  trofeus:
    'M6 3h12v5a6 6 0 0 1-5 5.9V17h4v3H7v-3h4v-3.1A6 6 0 0 1 6 8V3zM2 5h3v4H4a2 2 0 0 1-2-2V5zm17 0h3v2a2 2 0 0 1-2 2h-1V5z',
};

export function NavIcon({ name, size = 16, color = '#9CA3AF' }: NavIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[name]} fill={color} />
    </Svg>
  );
}
