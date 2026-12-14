import { Team } from '../types/game';
import {
  computeInitialPotential,
  computePlayerMarketValue,
  formatMoneyBRL,
  RosterPlayer,
  TransferRecord,
} from './marketEngine';

export interface Scout {
  id: string;
  name: string;
  /** Nível de 1 a 10 (0.5★ até 5.0★) */
  level: number;
  /** Quantos jogadores pode investigar simultaneamente */
  maxConcurrent: number;
  /** Rodadas que leva para concluir uma investigação */
  roundsToScout: number;
  /** Largura da faixa de potencial estimada */
  potentialSpread: number;
  /** Quantos jogadores entrega em um pedido de relatório */
  assignmentYield: number;
  /** Custo de contratação em R$ milhões */
  hireCost: number;
}

export interface ScoutReport {
  playerId: string;
  scoutId: string;
  scoutName: string;
  scoutLevel: number;
  roundsLeft: number;
  completed: boolean;
  /** Faixa de potencial vista por este olheiro (mais precisa quanto maior o nível!) */
  estPotMin: number;
  estPotMax: number;
  /** OVR revelado ao concluir */
  knownOvr: number;
  knownValue: number;
}

export interface ScoutAssignment {
  id: string;
  scoutId: string;
  scoutName: string;
  scoutLevel: number;
  criteria: {
    sector: 'TODOS' | 'GOL' | 'DEF' | 'MEI' | 'ATA';
    maxAge?: number;
    minOvr?: number;
    minPotential?: number;
  };
  roundsLeft: number;
  completed: boolean;
  /** Jogadores encontrados pelo olheiro (IDs + clube) */
  foundPlayers: {
    playerId: string;
    clubId: string;
    estPotMin: number;
    estPotMax: number;
  }[];
}

export interface IncomingOffer {
  id: string;
  round: number;
  playerId: string;
  playerName: string;
  playerPos: string;
  playerOvr: number;
  fromClubId: string;
  fromClubName: string;
  amount: number;
  installments: 1 | 2 | 3;
  isLoan?: boolean;
  buyOptionFee?: number;
  countered?: boolean;
}

export interface LoanRecord {
  id: string;
  playerId: string;
  playerName: string;
  fromClubId: string;
  fromClubName: string;
  toClubId: string;
  buyOptionFee?: number;
  seasonYear: number;
}

export interface InstallmentRecord {
  id: string;
  type: 'pay' | 'receive';
  playerName: string;
  otherClubName: string;
  amountPerInstallment: number;
  remainingCount: number;
  nextDueRound: number;
}

export interface TransferWindowStatus {
  isOpen: boolean;
  label: string;
  nextWindowLabel: string;
  dateObj: Date;
}

/**
 * Mapeia a rodada (1..38) para uma data real no calendário anual:
 * R1 = 10 JAN -> R38 = 06 DEZ (~9 dias por rodada).
 * Assim as janelas reais (01 JAN–14 MAR e 14 JUL–14 AGO) funcionam por DATA!
 */
export function getSeasonDateForRound(round: number, year: number): Date {
  const start = new Date(year, 0, 10); // 10 de Janeiro
  const offsetDays = Math.max(0, round - 1) * 9;
  start.setDate(start.getDate() + offsetDays);
  return start;
}

/**
 * Janelas oficiais por DATA:
 * - 1ª Janela: 01 de Janeiro até 14 de Março
 * - 2ª Janela: 14 de Julho até 14 de Agosto
 */
export function getTransferWindowStatusForDate(d: Date): TransferWindowStatus {
  const year = d.getFullYear();
  const m = d.getMonth() + 1; // 1..12
  const day = d.getDate();
  const md = m * 100 + day; // ex: 314 = 14 MAR, 714 = 14 JUL, 814 = 14 AGO

  if (md >= 101 && md <= 314) {
    return {
      isOpen: true,
      label: 'Janela Aberta (01 Jan – 14 Mar)',
      nextWindowLabel: 'Fecha em 14 Mar',
      dateObj: d,
    };
  }
  if (md >= 714 && md <= 814) {
    return {
      isOpen: true,
      label: 'Janela Aberta (14 Jul – 14 Ago)',
      nextWindowLabel: 'Fecha em 14 Ago',
      dateObj: d,
    };
  }
  const nextLabel =
    md < 714 ? 'Reabre em 14 Jul' : `Reabre em 01 Jan ${year + 1}`;
  return {
    isOpen: false,
    label: 'Janela Fechada',
    nextWindowLabel: nextLabel,
    dateObj: d,
  };
}

export function getTransferWindowStatus(
  round: number,
  year: number,
  currentDateIso?: string
): TransferWindowStatus {
  let d: Date;
  if (currentDateIso && /^\d{4}-\d{2}-\d{2}$/.test(currentDateIso)) {
    const [y, mo, da] = currentDateIso.split('-').map(Number);
    d = new Date(y, mo - 1, da, 12, 0, 0);
  } else {
    d = getSeasonDateForRound(round, year);
  }
  return getTransferWindowStatusForDate(d);
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Cláusula de rescisão determinística (1.7x a 2.4x o valor de mercado) */
export function computeReleaseClause(player: RosterPlayer): number {
  const baseVal = computePlayerMarketValue(player);
  const mult = 1.7 + ((hashStr(`${player.id}-rc`) % 70) / 100);
  return Math.round(baseVal * mult * 10) / 10;
}

/** Jogadores > 85 são estrelas famosas e têm OVR/valor visíveis logo de cara */
export function isPlayerPubliclyKnown(player: RosterPlayer): boolean {
  return player.ovr > 85;
}

export function isPlayerScouted(
  player: RosterPlayer,
  scoutReports: Record<string, ScoutReport>
): boolean {
  if (isPlayerPubliclyKnown(player)) return true;
  return Boolean(scoutReports[player.id]?.completed);
}

/** Calcula a faixa de potencial que um olheiro de nível `scoutLevel` (1..10) enxerga */
export function computeScoutedPotentialRange(
  player: RosterPlayer,
  scoutLevel: number
): { min: number; max: number } {
  const realPot = player.potential ?? computeInitialPotential(player);
  const lvl = Math.max(1, Math.min(10, Math.round(scoutLevel)));
  // Olheiro 0.5★ (lvl 1) -> faixa larga de 11 pts; 5.0★ (lvl 10) -> faixa justa de 2 pts!
  const spread = Math.max(2, 12 - lvl);
  const bias = hashStr(`${player.id}-sc-${lvl}`) % (spread + 1);
  let min = Math.max(player.ovr, realPot - bias);
  let max = Math.min(99, min + spread);
  if (max < realPot) {
    max = Math.min(99, realPot + 1);
    min = Math.max(player.ovr, max - spread);
  }
  return { min, max };
}

function buildScout(id: string, name: string, level: number): Scout {
  const lvl = Math.max(1, Math.min(10, Math.round(level)));
  const maxConcurrent =
    lvl <= 2 ? 1 : lvl <= 4 ? 2 : lvl <= 6 ? 3 : lvl <= 8 ? 4 : 5;
  const roundsToScout = lvl <= 3 ? 3 : lvl <= 7 ? 2 : 1;
  const potentialSpread = Math.max(2, 12 - lvl);
  const assignmentYield = lvl <= 2 ? 2 : lvl <= 5 ? 3 : lvl <= 8 ? 5 : 6;
  const hireCost = Math.round((1.5 + lvl * lvl * 0.28) * 10) / 10;
  return {
    id,
    name,
    level: lvl,
    maxConcurrent,
    roundsToScout,
    potentialSpread,
    assignmentYield,
    hireCost,
  };
}

export function createInitialScouts(): {
  hiredScouts: Scout[];
  availableScouts: Scout[];
} {
  const hiredScouts: Scout[] = [
    buildScout('scout-init-1', 'Roberto Mendes', 3), // 1.5★ inicial
  ];
  const availableScouts: Scout[] = [
    buildScout('scout-m-1', 'Carlos Alberto', 2),    // 1.0★
    buildScout('scout-m-2', 'Fábio Teixeira', 4),    // 2.0★
    buildScout('scout-m-3', 'Marcelo Andrade', 5),   // 2.5★
    buildScout('scout-m-4', 'Rodrigo Sampaio', 6),   // 3.0★
    buildScout('scout-m-5', 'Gustavo Nogueira', 7),  // 3.5★
    buildScout('scout-m-6', 'Eduardo Vasconcelos', 8), // 4.0★
    buildScout('scout-m-7', 'Sérgio Bittencourt', 9),  // 4.5★
    buildScout('scout-m-8', 'Henrique Zanetti', 10),   // 5.0★
  ];
  return { hiredScouts, availableScouts };
}

const FREE_AGENT_FIRST = [
  'Diego', 'Lucas', 'Matías', 'Sebastián', 'Renato', 'Danilo', 'Leandro', 'Fábio',
  'Alan', 'Ezequiel', 'Nicolás', 'Willian', 'Douglas', 'Júnior', 'Rodrigo', 'Paulo',
];
const FREE_AGENT_LAST = [
  'Costa', 'Moura', 'Fernández', 'Sosa', 'Ribeiro', 'Teixeira', 'Gómez', 'Silva',
  'Pereyra', 'Mendes', 'Almeida', 'Cardozo', 'Lopes', 'Duarte', 'Pacheco', 'Nunes',
];

/** Gera lista de jogadores sem contrato (livres no mercado) */
export function generateFreeAgents(year: number, count = 14): RosterPlayer[] {
  const templates: { pos: string; positions: string[]; isGk: boolean }[] = [
    { pos: 'ATA', positions: ['ATA', 'PE'], isGk: false },
    { pos: 'MEI', positions: ['MEI', 'MC'], isGk: false },
    { pos: 'ZAG', positions: ['ZAG'], isGk: false },
    { pos: 'VOL', positions: ['VOL', 'MC'], isGk: false },
    { pos: 'LD', positions: ['LD', 'LE'], isGk: false },
    { pos: 'PE', positions: ['PE', 'PD'], isGk: false },
    { pos: 'GOL', positions: ['GOL'], isGk: true },
  ];

  const list: RosterPlayer[] = [];
  for (let i = 0; i < count; i += 1) {
    const seed = hashStr(`free-agent-${year}-${i}`);
    const first = FREE_AGENT_FIRST[seed % FREE_AGENT_FIRST.length];
    const last = FREE_AGENT_LAST[(seed >> 3) % FREE_AGENT_LAST.length];
    const tpl = templates[i % templates.length];
    const age = 20 + (seed % 14); // 20..33
    const ovr = 72 + (seed % 11); // 72..82
    const potential = Math.min(90, ovr + (age <= 23 ? 5 + (seed % 6) : 1));
    const baseStat = Math.max(9, Math.round((ovr - 45) * 0.46));

    list.push({
      id: `free-${year}-${i}`,
      name: `${first} ${last}`,
      age,
      nationality: i % 3 === 0 ? 'Argentina' : 'Brasil',
      position: tpl.pos,
      positions: tpl.positions,
      isGoalkeeper: tpl.isGk,
      ovr,
      potential,
      ovrDelta: 0,
      stats: {
        fin: Math.min(19, Math.max(7, baseStat + (tpl.pos === 'ATA' ? 3 : 0))),
        pas: Math.min(19, Math.max(7, baseStat + (tpl.pos === 'MEI' ? 3 : 0))),
        dri: Math.min(19, Math.max(7, baseStat + (tpl.pos === 'PE' ? 3 : 0))),
        fis: Math.min(19, Math.max(8, baseStat + 1)),
        def: Math.min(19, Math.max(7, baseStat + (tpl.pos === 'ZAG' || tpl.isGk ? 3 : -1))),
      },
    });
  }
  return list.sort((a, b) => b.ovr - a.ovr);
}

export function matchesSectorFilter(
  pos: string,
  sector: 'TODOS' | 'GOL' | 'DEF' | 'MEI' | 'ATA'
): boolean {
  if (sector === 'TODOS') return true;
  if (sector === 'GOL') return pos === 'GOL';
  if (sector === 'DEF') return pos === 'ZAG' || pos === 'LE' || pos === 'LD';
  if (sector === 'MEI')
    return pos === 'VOL' || pos === 'MC' || pos === 'MEI' || pos === 'ME' || pos === 'MD';
  return pos === 'ATA' || pos === 'PE' || pos === 'PD';
}

/**
 * Executa um pedido de relatório (ScoutAssignment):
 * - Olheiros <= 1.5★ (level <= 3): entregam jogadores cuja FAIXA SUPERIOR (estPotMax)
 *   atinja o potencial pedido, MESMO que o potencial real seja menor!
 * - Olheiros >= 2.0★ (level >= 4): usam avaliação muito mais fiel ao potencial real.
 */
export function resolveScoutAssignment(
  assignment: ScoutAssignment,
  clubRosters: Record<string, RosterPlayer[]>,
  freeAgents: RosterPlayer[],
  userTeamId: string
): ScoutAssignment {
  const candidates: {
    player: RosterPlayer;
    clubId: string;
    estMin: number;
    estMax: number;
    score: number;
  }[] = [];

  const isLowLevelScout = assignment.scoutLevel <= 3; // <= 1.5★

  const consider = (p: RosterPlayer, clubId: string) => {
    if (!matchesSectorFilter(p.position, assignment.criteria.sector)) return;
    if (
      typeof assignment.criteria.maxAge === 'number' &&
      p.age > assignment.criteria.maxAge
    ) {
      return;
    }
    if (
      typeof assignment.criteria.minOvr === 'number' &&
      p.ovr < assignment.criteria.minOvr
    ) {
      return;
    }

    const range = computeScoutedPotentialRange(p, assignment.scoutLevel);
    const realPot = p.potential ?? computeInitialPotential(p);

    if (typeof assignment.criteria.minPotential === 'number') {
      const reqPot = assignment.criteria.minPotential;
      if (isLowLevelScout) {
        // Regra especial: olheiro <= 1.5★ entrega se o teto da faixa estimada bater reqPot,
        // mesmo que o potencial real do jogador seja menor!
        if (range.max < reqPot) return;
      } else {
        // Olheiro >= 2.0★ só entrega quem realmente chega perto ou bate o pedido
        const tolerance = assignment.scoutLevel >= 7 ? 0 : 2;
        if (realPot < reqPot - tolerance) return;
      }
    }

    candidates.push({
      player: p,
      clubId,
      estMin: range.min,
      estMax: range.max,
      score: p.ovr + range.max * 0.6 + Math.random() * 8,
    });
  };

  for (const [cid, players] of Object.entries(clubRosters)) {
    if (cid === userTeamId) continue;
    for (const p of players) consider(p, cid);
  }
  for (const fa of freeAgents) consider(fa, 'free-agent');

  const yieldCount =
    assignment.scoutLevel <= 2
      ? 2
      : assignment.scoutLevel <= 5
      ? 3
      : assignment.scoutLevel <= 8
      ? 5
      : 6;

  const picked = candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, yieldCount)
    .map((c) => ({
      playerId: c.player.id,
      clubId: c.clubId,
      estPotMin: c.estMin,
      estPotMax: c.estMax,
    }));

  return {
    ...assignment,
    roundsLeft: 0,
    completed: true,
    foundPlayers: picked,
  };
}

/**
 * Avalia proposta do usuário por um jogador de outro clube.
 * Considera valor de mercado, idade, potencial, importância no clube, parcelamento e empréstimo!
 */
export function evaluateBuyProposal(params: {
  player: RosterPlayer;
  sellerRoster: RosterPlayer[];
  offerAmount: number;
  installments: 1 | 2 | 3;
  isLoan: boolean;
  buyOptionFee?: number;
  payReleaseClause?: boolean;
}): {
  status: 'accepted' | 'counter' | 'rejected';
  counterAmount?: number;
  message: string;
} {
  const {
    player,
    sellerRoster,
    offerAmount,
    installments,
    isLoan,
    buyOptionFee,
    payReleaseClause,
  } = params;

  const marketVal = computePlayerMarketValue(player);
  const clause = computeReleaseClause(player);

  if (payReleaseClause && offerAmount >= clause) {
    return {
      status: 'accepted',
      message: `Cláusula de rescisão (${formatMoneyBRL(clause)}) acionada! O clube é obrigado a liberar ${player.name}.`,
    };
  }

  // Verifica se o jogador é peça-chave (top 5 do elenco vendedor)
  const sorted = [...sellerRoster].sort((a, b) => b.ovr - a.ovr);
  const rank = sorted.findIndex((p) => p.id === player.id);
  const isKeyPlayer = rank >= 0 && rank < 5;
  const pot = player.potential ?? computeInitialPotential(player);
  const isHighPotYouth = player.age <= 22 && pot >= 84;

  if (isLoan) {
    if (isKeyPlayer) {
      return {
        status: 'rejected',
        message: `O clube recusou emprestar ${player.name} por ser peça-chave dos titulares.`,
      };
    }
    const minLoanFee = Math.round(marketVal * 0.14 * 10) / 10;
    const minOption = Math.round(marketVal * 1.05 * 10) / 10;
    if (
      offerAmount >= minLoanFee &&
      (!buyOptionFee || buyOptionFee >= minOption * 0.92)
    ) {
      return {
        status: 'accepted',
        message: `Empréstimo aceito! ${player.name} chega por 1 temporada${
          buyOptionFee
            ? ` com opção de compra fixada em ${formatMoneyBRL(buyOptionFee)}.`
            : '.'
        }`,
      };
    }
    return {
      status: 'counter',
      counterAmount: Math.max(minLoanFee, Math.round(marketVal * 0.18 * 10) / 10),
      message: `O clube pede pelo menos ${formatMoneyBRL(
        Math.max(minLoanFee, Math.round(marketVal * 0.18 * 10) / 10)
      )} de taxa pelo empréstimo.`,
    };
  }

  // Valor mínimo aceito pelo clube vendedor
  let askingMult = 1.04;
  if (isKeyPlayer) askingMult += 0.18;
  if (isHighPotYouth) askingMult += 0.14;
  if (installments === 2) askingMult += 0.06;
  if (installments === 3) askingMult += 0.12;

  const askingPrice = Math.min(
    clause,
    Math.round(marketVal * askingMult * 10) / 10
  );

  if (offerAmount >= askingPrice * 0.96) {
    return {
      status: 'accepted',
      message: `Proposta aceita! ${player.name} assina por ${formatMoneyBRL(
        offerAmount
      )}${installments > 1 ? ` em ${installments}× parcelas` : ' à vista'}.`,
    };
  }

  if (offerAmount >= askingPrice * 0.72) {
    return {
      status: 'counter',
      counterAmount: askingPrice,
      message: `O clube fez uma contraproposta de ${formatMoneyBRL(
        askingPrice
      )} por ${player.name}.`,
    };
  }

  return {
    status: 'rejected',
    message: `Proposta muito abaixo do esperado. O clube recusou liberar ${player.name} por ${formatMoneyBRL(
      offerAmount
    )}.`,
  };
}

/** Gera 0..1 proposta da IA por um jogador do usuário durante a janela aberta */
export function maybeGenerateIncomingOffer(params: {
  round: number;
  userTeamId: string;
  userRoster: RosterPlayer[];
  transferListedIds: string[];
  allTeams: Team[];
  existingOffers: IncomingOffer[];
}): IncomingOffer | null {
  const {
    round,
    userTeamId,
    userRoster,
    transferListedIds,
    allTeams,
    existingOffers,
  } = params;

  if (userRoster.length <= 18 || existingOffers.length >= 4) return null;

  const listedSet = new Set(transferListedIds);
  const hasListed = listedSet.size > 0;
  const prob = hasListed ? 0.52 : 0.28;
  if (Math.random() > prob) return null;

  const existingPids = new Set(existingOffers.map((o) => o.playerId));
  const pool = userRoster.filter((p) => !existingPids.has(p.id));
  if (pool.length === 0) return null;

  // Prioriza quem está na lista de transferíveis ou destaques
  const listedPool = pool.filter((p) => listedSet.has(p.id));
  const target =
    listedPool.length > 0 && Math.random() < 0.72
      ? listedPool[Math.floor(Math.random() * listedPool.length)]
      : pool[Math.floor(Math.random() * Math.min(12, pool.length))];

  const otherClubs = allTeams.filter((t) => t.id !== userTeamId);
  const buyer = otherClubs[Math.floor(Math.random() * otherClubs.length)];
  const val = computePlayerMarketValue(target);
  const mult = 0.88 + Math.random() * 0.28; // 0.88x a 1.16x
  const amount = Math.max(1.2, Math.round(val * mult * 10) / 10);
  const installments: 1 | 2 | 3 =
    Math.random() < 0.55 ? 1 : Math.random() < 0.7 ? 2 : 3;

  return {
    id: `inc-${round}-${target.id}-${Date.now()}`,
    round,
    playerId: target.id,
    playerName: target.name,
    playerPos: target.position,
    playerOvr: target.ovr,
    fromClubId: buyer.id,
    fromClubName: buyer.name,
    amount,
    installments,
  };
}

/** Simula 1–2 transferências reais entre os outros 19 clubes da IA durante a janela */
export function simulateAiToAiTransfers(params: {
  round: number;
  userTeamId: string;
  clubRosters: Record<string, RosterPlayer[]>;
  allTeams: Team[];
}): {
  nextRosters: Record<string, RosterPlayer[]>;
  newTransfers: TransferRecord[];
} {
  const { round, userTeamId, clubRosters, allTeams } = params;
  const nextRosters: Record<string, RosterPlayer[]> = {};
  for (const [k, v] of Object.entries(clubRosters)) {
    nextRosters[k] = [...v];
  }
  const newTransfers: TransferRecord[] = [];

  const aiClubs = allTeams.filter((t) => t.id !== userTeamId);
  const attempts = Math.random() < 0.65 ? 1 : 2;

  for (let i = 0; i < attempts; i += 1) {
    if (Math.random() > 0.55) continue;
    const seller = aiClubs[Math.floor(Math.random() * aiClubs.length)];
    const buyer = aiClubs[Math.floor(Math.random() * aiClubs.length)];
    if (!seller || !buyer || seller.id === buyer.id) continue;

    const sRoster = nextRosters[seller.id] ?? [];
    const bRoster = nextRosters[buyer.id] ?? [];
    if (sRoster.length <= 20 || bRoster.length >= 36) continue;

    // Escolhe um jogador do meio do elenco (evita desmontar todo o top 3)
    const idx = 3 + Math.floor(Math.random() * Math.max(1, sRoster.length - 5));
    const player = sRoster[idx];
    if (!player) continue;

    nextRosters[seller.id] = sRoster.filter((p) => p.id !== player.id);
    nextRosters[buyer.id] = [...bRoster, player].sort((a, b) => b.ovr - a.ovr);

    const fee = computePlayerMarketValue(player);
    newTransfers.push({
      id: `tr-ai-${round}-${player.id}-${Date.now()}-${i}`,
      round,
      type: 'buy',
      playerName: `${player.name} (${buyer.shortName})`,
      position: player.position,
      ovr: player.ovr,
      otherClubName: seller.name,
      fee,
    });
  }

  return { nextRosters, newTransfers };
}
