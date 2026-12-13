export type PositionFitLevel =
  | 'natural'
  | 'adapted'
  | 'out_of_position'
  | 'critical';

export interface PositionFitResult {
  level: PositionFitLevel;
  /** Multiplicador aplicado aos atributos efetivos (1.0 = sem punição) */
  multiplier: number;
  /** Percentual de punição (0, 8, 25 ou 58) */
  penaltyPct: number;
}

/**
 * Mapa de posições vizinhas / adaptáveis (punição leve de -8%).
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
 * Avalia o quanto um jogador se adapta à posição em que foi escalado:
 * - natural (100%): joga na posição de origem ou secundária cadastrada
 * - adapted (92% / -8%): posição vizinha (ex: lateral como zagueiro)
 * - out_of_position (75% / -25%): setor distante (ex: atacante como zagueiro)
 * - critical (42% / -58%): goleiro na linha ou jogador de linha no gol
 */
export function getPositionFit(
  naturalPositions: string[],
  assignedPosition: string,
  isNaturalGoalkeeper = false
): PositionFitResult {
  const assigned = assignedPosition.toUpperCase();
  const naturals = naturalPositions.map((p) => p.toUpperCase());
  const isGkRole = assigned === 'GOL';
  const naturallyGk = isNaturalGoalkeeper || naturals.includes('GOL');

  // Caso crítico: goleiro na linha ou jogador de linha no gol
  if (isGkRole !== naturallyGk) {
    return { level: 'critical', multiplier: 0.42, penaltyPct: 58 };
  }

  // Posição natural (primária ou secundária)
  if (naturals.includes(assigned)) {
    return { level: 'natural', multiplier: 1.0, penaltyPct: 0 };
  }

  // Posição vizinha / adaptável
  const isAdapted = naturals.some((nat) =>
    (ADAPTED_NEIGHBORS[nat] ?? []).includes(assigned)
  );
  if (isAdapted) {
    return { level: 'adapted', multiplier: 0.92, penaltyPct: 8 };
  }

  // Jogador de linha fora do setor (ex: ATA na ZAG, ZAG no ATA)
  return { level: 'out_of_position', multiplier: 0.75, penaltyPct: 25 };
}
