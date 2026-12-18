import {database as databaseJson} from './world';

export type FormationKey =
  | '4-3-3'
  | '4-4-2'
  | '4-2-3-1'
  | '3-5-2'
  | '3-4-3'
  | '4-1-4-1'
  | '5-3-2';

export type TacticalStyle =
  | 'Pressão alta'
  | 'Posse de bola'
  | 'Contra-ataque'
  | 'Equilibrado';

export interface PlayerStats {
  fin: number;
  pas: number;
  dri: number;
  fis: number;
  def: number;
}

export interface Player {
  id: string;
  number: number;
  name: string;
  fullName?: string;
  position: string;
  positions?: string[];
  ovr: number;
  potential?: number;
  isGoalkeeper?: boolean;
  stats?: PlayerStats;
}

export interface PitchSlot {
  /** Posição horizontal em % (0 = esquerda/gol próprio, 100 = direita/ataque) */
  x: number;
  /** Posição vertical em % (0 = topo, 100 = base) */
  y: number;
}

export function getPositionForSlot(x: number, y: number): string {
  if (x < 18) return 'GOL';

  if (x < 36) {
    if (y < 26) return 'LE';
    if (y > 74) return 'LD';
    return 'ZAG';
  }

  if (x < 52) {
    if (y < 26) return 'ME';
    if (y > 74) return 'MD';
    return 'VOL';
  }

  if (x < 72) {
    if (y < 26) return 'ME';
    if (y > 74) return 'MD';
    if (x >= 63 && y >= 34 && y <= 66) return 'MEI';
    return 'MC';
  }

  if (y < 30) return 'PE';
  if (y > 70) return 'PD';
  return 'ATA';
}

export const POSITION_ZONE_OPTIONS: Record<string, string[]> = {
  GOL: ['GOL'],
  ZAG: ['ZAG', 'VOL'],
  LE: ['LE', 'ME', 'ZAG'],
  LD: ['LD', 'MD', 'ZAG'],
  VOL: ['VOL', 'MC', 'ZAG'],
  MC: ['MC', 'VOL', 'MEI'],
  ME: ['ME', 'PE', 'LE'],
  MD: ['MD', 'PD', 'LD'],
  MEI: ['MEI', 'MC', 'ATA'],
  PE: ['PE', 'ME', 'ATA'],
  PD: ['PD', 'MD', 'ATA'],
  ATA: ['ATA', 'MEI', 'PE', 'PD'],
};

export function computeFormationLabel(effectivePositions: string[]): string {
  const outfield = effectivePositions.filter((p) => p !== 'GOL');
  const def = outfield.filter((p) => p === 'ZAG' || p === 'LE' || p === 'LD').length;
  const dm = outfield.filter((p) => p === 'VOL').length;
  const cm = outfield.filter((p) => p === 'MC').length;
  const am = outfield.filter((p) => p === 'MEI' || p === 'ME' || p === 'MD').length;
  const att = outfield.filter((p) => p === 'ATA' || p === 'PE' || p === 'PD').length;

  // Se houver duas linhas claras no meio (ex: 4-2-3-1 ou 4-1-4-1)
  if (dm > 0 && am > 0 && cm === 0 && att > 0) {
    return `${def}-${dm}-${am}-${att}`;
  }
  if (dm > 0 && cm + am >= 3 && att === 1 && dm <= 2) {
    return `${def}-${dm}-${cm + am}-${att}`;
  }

  const mid = dm + cm + am;
  return `${def}-${mid}-${att}`;
}

export const TACTICAL_STYLES: TacticalStyle[] = [
  'Pressão alta',
  'Posse de bola',
  'Contra-ataque',
  'Equilibrado',
];

export const FORMATIONS: FormationKey[] = [
  '4-3-3',
  '4-4-2',
  '4-2-3-1',
  '3-5-2',
  '3-4-3',
  '4-1-4-1',
  '5-3-2',
];

export const FORMATION_SLOTS: Record<FormationKey, PitchSlot[]> = {
  '4-3-3': [
    { x: 10, y: 50 },
    { x: 28, y: 15 },
    { x: 25, y: 38 },
    { x: 25, y: 63 },
    { x: 28, y: 85 },
    { x: 46, y: 50 },
    { x: 60, y: 26 },
    { x: 60, y: 74 },
    { x: 80, y: 20 },
    { x: 89, y: 50 },
    { x: 80, y: 80 },
  ],
  '4-4-2': [
    { x: 10, y: 50 },
    { x: 27, y: 15 },
    { x: 24, y: 38 },
    { x: 24, y: 63 },
    { x: 27, y: 85 },
    { x: 52, y: 17 },
    { x: 48, y: 40 },
    { x: 48, y: 62 },
    { x: 52, y: 84 },
    { x: 82, y: 34 },
    { x: 82, y: 66 },
  ],
  '4-2-3-1': [
    { x: 10, y: 50 },
    { x: 27, y: 15 },
    { x: 24, y: 38 },
    { x: 24, y: 63 },
    { x: 27, y: 85 },
    { x: 45, y: 36 },
    { x: 45, y: 64 },
    { x: 66, y: 19 },
    { x: 67, y: 50 },
    { x: 66, y: 81 },
    { x: 87, y: 50 },
  ],
  '3-5-2': [
    { x: 10, y: 50 },
    { x: 25, y: 24 },
    { x: 22, y: 50 },
    { x: 25, y: 76 },
    { x: 48, y: 14 },
    { x: 45, y: 38 },
    { x: 45, y: 62 },
    { x: 63, y: 50 },
    { x: 48, y: 86 },
    { x: 83, y: 34 },
    { x: 83, y: 66 },
  ],
  '3-4-3': [
    { x: 10, y: 50 },
    { x: 25, y: 24 },
    { x: 22, y: 50 },
    { x: 25, y: 76 },
    { x: 51, y: 16 },
    { x: 48, y: 39 },
    { x: 48, y: 61 },
    { x: 51, y: 84 },
    { x: 80, y: 20 },
    { x: 88, y: 50 },
    { x: 80, y: 80 },
  ],
  '4-1-4-1': [
    { x: 10, y: 50 },
    { x: 27, y: 15 },
    { x: 24, y: 38 },
    { x: 24, y: 63 },
    { x: 27, y: 85 },
    { x: 42, y: 50 },
    { x: 61, y: 16 },
    { x: 59, y: 39 },
    { x: 59, y: 61 },
    { x: 61, y: 84 },
    { x: 87, y: 50 },
  ],
  '5-3-2': [
    { x: 10, y: 50 },
    { x: 31, y: 13 },
    { x: 24, y: 32 },
    { x: 21, y: 50 },
    { x: 24, y: 68 },
    { x: 31, y: 87 },
    { x: 53, y: 27 },
    { x: 50, y: 50 },
    { x: 53, y: 73 },
    { x: 83, y: 35 },
    { x: 83, y: 65 },
  ],
};

export const INITIAL_STARTERS: Player[] = [
  { id: 'p1', number: 1, name: 'Caio Luz', position: 'GOL', ovr: 84, isGoalkeeper: true },
  { id: 'p6', number: 6, name: 'I. Alves', position: 'LE', ovr: 81 },
  { id: 'p4', number: 4, name: 'N. Dias', position: 'ZAG', ovr: 82 },
  { id: 'p3', number: 3, name: 'B. Lima', position: 'ZAG', ovr: 83 },
  { id: 'p2', number: 2, name: 'D. Prado', position: 'LD', ovr: 80 },
  { id: 'p5', number: 5, name: 'T. Nunes', position: 'VOL', ovr: 85 },
  { id: 'p10', number: 10, name: 'B. Reis', position: 'MC', ovr: 88 },
  { id: 'p8', number: 8, name: 'E. Costa', position: 'MC', ovr: 84 },
  { id: 'p11', number: 11, name: 'V. Cruz', position: 'PE', ovr: 86 },
  { id: 'p9', number: 9, name: 'R. Serra', position: 'ATA', ovr: 87 },
  { id: 'p7', number: 7, name: 'L. Melo', position: 'PD', ovr: 83 },
];

export const INITIAL_BENCH: Player[] = [
  { id: 'b12', number: 12, name: 'L. Rocha', position: 'GOL', ovr: 77, isGoalkeeper: true },
  { id: 'b13', number: 13, name: 'R. Maia', position: 'ZAG', ovr: 79 },
  { id: 'b16', number: 16, name: 'W. Silva', position: 'LE', ovr: 76 },
  { id: 'b15', number: 15, name: 'D. Pires', position: 'VOL', ovr: 81 },
  { id: 'b18', number: 18, name: 'F. Leal', position: 'MC', ovr: 78 },
  { id: 'b17', number: 17, name: 'A. Freire', position: 'PD', ovr: 80 },
  { id: 'b19', number: 19, name: 'G. Luz', position: 'ATA', ovr: 82 },
];

interface DbPlayer {
  id: string;
  name: string;
  fullName?: string;
  number?: number;
  age?: number;
  birthDate?: string;
  nationality?: string;
  position: string;
  positions: string[];
  isGoalkeeper: boolean;
  ovr: number;
  potential?: number;
  stats?: PlayerStats;
}

interface DbClub {
  id: string;
  name: string;
  players: DbPlayer[];
}

const DATABASE = databaseJson as unknown as {
  clubs: Record<string, DbClub>;
};

const DEFAULT_433_NEEDS = [
  ['GOL'],
  ['LE'],
  ['ZAG'],
  ['ZAG'],
  ['LD'],
  ['VOL', 'MC'],
  ['MC', 'MEI', 'VOL'],
  ['MEI', 'MC'],
  ['PE', 'ME', 'ATA'],
  ['ATA', 'PE', 'PD'],
  ['PD', 'MD', 'MEI'],
];

const DEFAULT_SHIRT_NUMBERS = [1, 6, 4, 3, 2, 5, 8, 10, 11, 9, 7];

function shortenName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1 || fullName.length <= 11) return fullName;
  const last = parts[parts.length - 1];
  if (last.length >= 9) return last;
  return `${parts[0][0]}. ${last}`;
}

export function getSquadForClub(clubId: string): {
  starters: Player[];
  bench: Player[];
} {
  const club = DATABASE.clubs[clubId];
  if (!club || club.players.length < 11) {
    return {
      starters: INITIAL_STARTERS,
      bench: INITIAL_BENCH,
    };
  }

  const pool = [...club.players].sort((a, b) => b.ovr - a.ovr);
  const usedIds = new Set<string>();
  const starters: Player[] = [];

  DEFAULT_433_NEEDS.forEach((wantedPositions, slotIdx) => {
    let picked =
      pool.find(
        (p) => !usedIds.has(p.id) && p.position === wantedPositions[0]
      ) ??
      pool.find(
        (p) =>
          !usedIds.has(p.id) &&
          wantedPositions.some((wp) => p.positions.includes(wp))
      ) ??
      pool.find((p) => !usedIds.has(p.id) && !p.isGoalkeeper) ??
      pool.find((p) => !usedIds.has(p.id));

    if (picked) {
      usedIds.add(picked.id);
      starters.push({
        id: picked.id,
        number: picked.number ?? DEFAULT_SHIRT_NUMBERS[slotIdx] ?? slotIdx + 1,
        name: shortenName(picked.name),
        fullName: picked.fullName,
        position: picked.position,
        positions: picked.positions,
        ovr: picked.ovr,
        potential: picked.potential,
        isGoalkeeper: picked.isGoalkeeper,
        stats: picked.stats,
      });
    }
  });

  const remaining = pool.filter((p) => !usedIds.has(p.id));
  const reserveGk = remaining.find((p) => p.isGoalkeeper);
  const benchRaw: DbPlayer[] = [];
  if (reserveGk) benchRaw.push(reserveGk);
  for (const p of remaining) {
    if (benchRaw.length >= 7) break;
    if (p.id !== reserveGk?.id) benchRaw.push(p);
  }

  const bench: Player[] = benchRaw.map((p, idx) => ({
    id: p.id,
    number: p.number ?? 12 + idx,
    name: shortenName(p.name),
    fullName: p.fullName,
    position: p.position,
    positions: p.positions,
    ovr: p.ovr,
    potential: p.potential,
    isGoalkeeper: p.isGoalkeeper,
    stats: p.stats,
  }));

  return { starters, bench };
}

/**
 * Monta o melhor 11 disponível + 7 reservas a partir do elenco dinâmico do clube
 * (`season.clubRosters[clubId]`), levando em conta OVR, posição natural e condição física!
 */
export function buildBestSquadFromRoster(
  roster: {
    id: string;
    name: string;
    fullName?: string;
    number?: number;
    position: string;
    positions: string[];
    ovr: number;
    potential?: number;
    isGoalkeeper: boolean;
    stats?: PlayerStats;
  }[],
  conditionMap?: Record<string, number>
): { starters: Player[]; bench: Player[] } {
  const effectiveScore = (p: { id: string; ovr: number }) => {
    const cond = conditionMap?.[p.id] ?? 100;
    return p.ovr + (cond - 80) * 0.28;
  };

  // Calcula uma vez por atleta, antes de ordenar e testar as onze posições.
  const ranked = roster.map(player=>({player,score:effectiveScore(player)}))
    .sort((a,b)=>b.score-a.score);
  const pool = ranked.map(entry=>entry.player);
  const usedIds = new Set<string>();
  const starters: Player[] = [];

  DEFAULT_433_NEEDS.forEach((wantedPositions, slotIdx) => {
    const isGkSlot = wantedPositions[0] === 'GOL';
    let best: (typeof pool)[number] | undefined;
    let bestVal = -9999;

    for (const {player:p,score} of ranked) {
      if (usedIds.has(p.id)) continue;
      let sc = score;
      if (p.position === wantedPositions[0]) sc += 14;
      else if (wantedPositions.some((wp) => p.positions.includes(wp))) sc += 10;
      if ((isGkSlot && !p.isGoalkeeper) || (!isGkSlot && p.isGoalkeeper)) {
        sc -= 90;
      }
      if (sc > bestVal) {
        bestVal = sc;
        best = p;
      }
    }

    if (best) {
      usedIds.add(best.id);
      starters.push({
        id: best.id,
        number: best.number ?? DEFAULT_SHIRT_NUMBERS[slotIdx] ?? slotIdx + 1,
        name: shortenName(best.name),
        fullName: best.fullName,
        position: best.position,
        positions: best.positions,
        ovr: best.ovr,
        potential: best.potential,
        isGoalkeeper: best.isGoalkeeper,
        stats: best.stats,
      });
    }
  });

  const remaining = pool.filter((p) => !usedIds.has(p.id));
  const reserveGk = remaining.find((p) => p.isGoalkeeper);
  const benchRaw: (typeof pool)[number][] = [];
  if (reserveGk) benchRaw.push(reserveGk);
  for (const p of remaining) {
    if (benchRaw.length >= 7) break;
    if (p.id !== reserveGk?.id) benchRaw.push(p);
  }

  const bench: Player[] = benchRaw.map((p, idx) => ({
    id: p.id,
    number: p.number ?? 12 + idx,
    name: shortenName(p.name),
    fullName: p.fullName,
    position: p.position,
    positions: p.positions,
    ovr: p.ovr,
    potential: p.potential,
    isGoalkeeper: p.isGoalkeeper,
    stats: p.stats,
  }));

  return { starters, bench };
}
