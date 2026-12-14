import { Player, PlayerStats } from '../data/squadMock';

export type PositionFitLevel =
  | 'natural'
  | 'adapted'
  | 'out_of_position'
  | 'critical';

export interface PositionFitResult {
  level: PositionFitLevel;
  /** Multiplicador aplicado ao OVR e atributos efetivos (1.0 = sem punição) */
  multiplier: number;
  /** Percentual de punição (0..65) */
  penaltyPct: number;
}

/**
 * Mapa de posições vizinhas / adaptáveis.
 * Ex.: lateral jogando de zagueiro ou ala, volante de zagueiro/meia, ponta de atacante, etc.
 */
const ADAPTED_NEIGHBORS: Record<string, string[]> = {
  ZAG: ['LE', 'LD', 'VOL'],
  LE: ['ZAG', 'LD', 'ME', 'PE', 'VOL'],
  LD: ['ZAG', 'LE', 'MD', 'PD', 'VOL'],
  VOL: ['ZAG', 'MC', 'LE', 'LD'],
  MC: ['VOL', 'MEI', 'ME', 'MD'],
  ME: ['LE', 'PE', 'MC', 'MEI', 'MD'],
  MD: ['LD', 'PD', 'MC', 'MEI', 'ME'],
  MEI: ['MC', 'ME', 'MD', 'PE', 'PD', 'ATA'],
  PE: ['ME', 'PD', 'ATA', 'MEI'],
  PD: ['MD', 'PE', 'ATA', 'MEI'],
  ATA: ['PE', 'PD', 'MEI'],
};

/**
 * Pesos de atributos (fin, pas, dri, fis, def) exigidos por cada posição de linha.
 * Usados para calcular quanto o jogador cai de OVR ao ser deslocado para outra função.
 */
const POSITION_ATTR_WEIGHTS: Record<string, PlayerStats> = {
  ZAG: { fin: 0.04, pas: 0.14, dri: 0.06, fis: 0.30, def: 0.46 },
  LE: { fin: 0.06, pas: 0.22, dri: 0.18, fis: 0.24, def: 0.30 },
  LD: { fin: 0.06, pas: 0.22, dri: 0.18, fis: 0.24, def: 0.30 },
  VOL: { fin: 0.05, pas: 0.24, dri: 0.11, fis: 0.24, def: 0.36 },
  MC: { fin: 0.10, pas: 0.34, dri: 0.22, fis: 0.18, def: 0.16 },
  ME: { fin: 0.14, pas: 0.28, dri: 0.28, fis: 0.18, def: 0.12 },
  MD: { fin: 0.14, pas: 0.28, dri: 0.28, fis: 0.18, def: 0.12 },
  MEI: { fin: 0.20, pas: 0.36, dri: 0.30, fis: 0.08, def: 0.06 },
  PE: { fin: 0.28, pas: 0.22, dri: 0.34, fis: 0.11, def: 0.05 },
  PD: { fin: 0.28, pas: 0.22, dri: 0.34, fis: 0.11, def: 0.05 },
  ATA: { fin: 0.44, pas: 0.12, dri: 0.22, fis: 0.18, def: 0.04 },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function weightedPositionScore(stats: PlayerStats, pos: string): number {
  const w = POSITION_ATTR_WEIGHTS[pos] ?? POSITION_ATTR_WEIGHTS.MC;
  return (
    stats.fin * w.fin +
    stats.pas * w.pas +
    stats.dri * w.dri +
    stats.fis * w.fis +
    stats.def * w.def
  );
}

/**
 * Avalia o quanto um jogador se adapta à posição em que foi escalado.
 * Quando `stats` é fornecido, a queda de OVR é proporcional aos atributos reais
 * do atleta para a nova posição comparados à sua posição de origem:
 * - natural (100%): posição primária ou secundária cadastrada
 * - adapted (~82% a 96%): posição vizinha; cai pouco se tiver atributos compatíveis
 * - out_of_position (~54% a 84%): setor distante; cai muito se faltar atributo-chave (ex: ATA com def 6 na ZAG)
 * - critical (~40% a 46%): goleiro na linha ou jogador de linha no gol
 */
export function getPositionFit(
  naturalPositions: string[],
  assignedPosition: string,
  isNaturalGoalkeeper = false,
  stats?: PlayerStats
): PositionFitResult {
  const assigned = assignedPosition.toUpperCase();
  const naturals = naturalPositions.map((p) => p.toUpperCase());
  const isGkRole = assigned === 'GOL';
  const naturallyGk = isNaturalGoalkeeper || naturals.includes('GOL');

  // Caso crítico: goleiro na linha ou jogador de linha no gol
  if (isGkRole !== naturallyGk) {
    let multiplier = 0.42;
    if (stats) {
      // Jogador de linha com bom físico/defesa no gol ou goleiro com bom passe/físico na linha sofre ligeiramente menos
      const aux = isGkRole
        ? (stats.def * 0.55 + stats.fis * 0.45) / 16
        : (stats.pas * 0.45 + stats.fis * 0.35 + stats.def * 0.2) / 16;
      multiplier = clamp(0.36 + aux * 0.1, 0.38, 0.48);
    }
    return {
      level: 'critical',
      multiplier,
      penaltyPct: Math.round((1 - multiplier) * 100),
    };
  }

  // Posição natural (primária ou secundária)
  if (naturals.includes(assigned)) {
    return { level: 'natural', multiplier: 1.0, penaltyPct: 0 };
  }

  // Posição vizinha / adaptável
  const isAdapted = naturals.some((nat) =>
    (ADAPTED_NEIGHBORS[nat] ?? []).includes(assigned)
  );

  if (!stats) {
    if (isAdapted) {
      return { level: 'adapted', multiplier: 0.92, penaltyPct: 8 };
    }
    return { level: 'out_of_position', multiplier: 0.75, penaltyPct: 25 };
  }

  // Usa o melhor score entre as posições naturais como referência de 100% do jogador
  const bestNaturalScore = Math.max(
    6,
    ...naturals.map((nat) => weightedPositionScore(stats, nat))
  );
  const targetScore = weightedPositionScore(stats, assigned);
  const attrRatio = targetScore / bestNaturalScore;

  if (isAdapted) {
    // Familiaridade leve (-4%) combinada com adequação real de atributos
    const multiplier = clamp(0.96 * clamp(attrRatio, 0.78, 1.0), 0.78, 0.96);
    return {
      level: 'adapted',
      multiplier,
      penaltyPct: Math.round((1 - multiplier) * 100),
    };
  }

  // Fora de posição: penalidade de desconhecimento tático (-12%) + peso forte dos atributos para a nova função
  const multiplier = clamp(0.88 * clamp(attrRatio, 0.54, 0.96), 0.52, 0.85);
  return {
    level: 'out_of_position',
    multiplier,
    penaltyPct: Math.round((1 - multiplier) * 100),
  };
}

/**
 * Calcula o OVR efetivo de um jogador atuando em uma posição específica no campinho.
 */
export function getEffectiveOvrForPosition(
  player: Pick<Player, 'ovr' | 'position' | 'positions' | 'isGoalkeeper' | 'stats'>,
  assignedPosition: string
): {
  effectiveOvr: number;
  delta: number;
  fit: PositionFitResult;
} {
  const naturalPositions =
    player.positions && player.positions.length > 0
      ? player.positions
      : [player.position];
  const isNaturalGk = Boolean(
    player.isGoalkeeper || naturalPositions.includes('GOL')
  );
  const fit = getPositionFit(
    naturalPositions,
    assignedPosition,
    isNaturalGk,
    player.stats
  );
  if (fit.level === 'natural') {
    return { effectiveOvr: player.ovr, delta: 0, fit };
  }
  const effectiveOvr = Math.max(
    30,
    Math.min(player.ovr - 1, Math.round(player.ovr * fit.multiplier))
  );
  return {
    effectiveOvr,
    delta: effectiveOvr - player.ovr,
    fit,
  };
}
