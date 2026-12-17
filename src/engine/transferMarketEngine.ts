import { payroll, salaryAsk, sign } from './contracts';
import { Team } from '../types/game';
import {
  createInitialClubRosters,
  computeInitialBudget,
  POSITION_DEPTH,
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
  if (player.contract) return player.contract.clause;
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
    const birthMonth = 1 + ((seed >> 5) % 12);
    const birthDay = 1 + ((seed >> 9) % 28);
    const birthDate = `${String(birthDay).padStart(2, '0')}/${String(birthMonth).padStart(2, '0')}/${year - age}`;
    const ovr = 72 + (seed % 11); // 72..82
    const potential = Math.min(90, ovr + (age <= 23 ? 5 + (seed % 6) : 1));
    const baseStat = Math.max(9, Math.round((ovr - 45) * 0.46));

    list.push({
      id: `free-${year}-${i}`,
      name: `${first} ${last}`,
      age,
      birthDate,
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
  buyerId?: string;
  sellerId?: string;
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

  const depth = depthAt(sellerRoster, player.position);
  if (sellerRoster.length <= 18 || (player.isGoalkeeper && depth <= -1)) {
    return { status: 'rejected', message: 'O clube precisa manter 18 atletas e um goleiro.' };
  }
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
    if (depth <= 0) {
      return { status: 'rejected', message: 'O clube não tem reposição suficiente nessa posição para emprestar o atleta.' };
    }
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
  if (depth < 0) askingMult += 0.24;
  if (depth > 0 && !isKeyPlayer) askingMult -= 0.10;
  if (player.age >= 32 && depth > 0) askingMult -= 0.08;
  if (isKeyPlayer) askingMult += 0.18;
  // Um salto de patamar facilita o acordo, mas a revelação ainda rende um prêmio.
  if (params.buyerId && params.sellerId && stepUp(params.buyerId, params.sellerId)) {
    askingMult -= isKeyPlayer ? 0.12 : 0.05;
  }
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

// A força inicial representa a estrutura financeira. O elenco atual também pesa.
const baseFunds: Record<string, number> = {};
for (const [id, roster] of Object.entries(createInitialClubRosters())) {
  baseFunds[id] = computeInitialBudget(roster);
}

function stepUp(buyer: string, seller: string) {
  return (baseFunds[buyer] ?? 0) - (baseFunds[seller] ?? 0) >= 30;
}

export function annualBudgets(rosters: Record<string, RosterPlayer[]>, previous?: Record<string, number>) {
  const budgets: Record<string, number> = {};
  for (const [club, roster] of Object.entries(rosters)) {
    const current = computeInitialBudget(roster);
    const base = baseFunds[club] ?? current;
    // A valorização do elenco não se converte integralmente em receita recorrente.
    const retained = Math.min(25, base * 0.2, (previous?.[club] ?? 0) * 0.25);
    budgets[club] = Math.round((base * 0.85 + current * 0.15 + retained) * 10) / 10;
  }
  return budgets;
}

type SeasonNumbers = Record<string, {
  matches?: number;
  goals: number;
  assists: number;
  cleanSheets?: number;
}>;

export function performanceScores(stats: SeasonNumbers) {
  const scores: Record<string, number> = {};
  for (const [id, st] of Object.entries(stats)) {
    const games = st.matches ?? 0;
    const production = st.goals + st.assists + (st.cleanSheets ?? 0);
    scores[id] = Math.min(4, games / 6) + Math.min(7, production * 0.55);
  }
  return scores;
}

function profile(roster: RosterPlayer[]) {
  const sorted = [...roster].sort((a,b) => b.ovr - a.ovr);
  const positions: Record<string, RosterPlayer[]> = {};
  for (const p of sorted) (positions[p.position] ??= []).push(p);
  return { size: roster.length, positions, starOvr: sorted[2]?.ovr ?? 99,
    firstTeam: sorted[10]?.ovr ?? 68, keyOvr: sorted[4]?.ovr ?? 99 };
}

function depthAt(roster: RosterPlayer[], position: string) {
  return roster.filter(p => p.position === position).length - (POSITION_DEPTH[position] ?? 2);
}

// Um reforço precisa cobrir uma carência, melhorar o time ou oferecer sucessão.
function recruitment(team: ReturnType<typeof profile>, player: RosterPlayer, risingStar = false) {
  const options = team.positions[player.position] ?? [];
  const depth = options.length - (POSITION_DEPTH[player.position] ?? 2);
  const best = options[0];
  const reference = player.position === 'ZAG' ? options[1] ?? best : best;
  const gain = player.ovr - (reference?.ovr ?? team.firstTeam);
  const upside = player.age <= 23 ? Math.max(0, (player.potential ?? player.ovr) - player.ovr) : 0;
  const successor = best && best.age >= 30 && player.age <= 25 && gain + upside >= -2;
  const rotation = depth < 0 && gain >= -9;
  const upgrade = gain >= 1 || (!best && player.ovr >= team.firstTeam - 7);
  const prospect = risingStar && gain >= -5 && player.ovr >= team.firstTeam - 3;
  if (team.size >= 36 || depth >= 2 || (!rotation && !upgrade && !successor && !prospect)) return -Infinity;
  if (depth > 0 && gain < 2 && !successor) return -Infinity;
  return 7 + Math.min(14, gain * 1.7) - depth * 7 + Math.min(6, upside)
    + (successor ? 9 : 0) + (prospect ? 10 : 0) - Math.max(0, player.age - 30) * 2;
}

export function acceptsCounter(roster: RosterPlayer[], player: RosterPlayer, amount: number, budget: number) {
  const interest = recruitment(profile(roster), player, player.ovr >= 75);
  const ceiling = computePlayerMarketValue(player) * (1 + Math.min(0.28, interest * 0.012));
  return interest > 0 && amount <= budget && amount <= ceiling;
}

/** Gera 0..1 proposta da IA por um jogador do usuário durante a janela aberta */
export function maybeGenerateIncomingOffer(params: {
  wageLimits?: Record<string, number>;
  round: number;
  userTeamId: string;
  userRoster: RosterPlayer[];
  transferListedIds: string[];
  loanListedIds?: string[];
  allTeams: Team[];
  existingOffers: IncomingOffer[];
  form?: Record<string, number>;
  clubRosters: Record<string, RosterPlayer[]>;
  budgets: Record<string, number>;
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
  const loans = new Set(params.loanListedIds);
  const hasListed = listedSet.size + loans.size > 0;
  const prob = hasListed ? 0.82 : 0.52;
  if (Math.random() > prob) return null;

  const existingPids = new Set(existingOffers.map((o) => o.playerId));
  const seller = profile(userRoster);
  const pool = userRoster.filter(p => !existingPids.has(p.id) &&
    (!p.isGoalkeeper || seller.positions.GOL.length > 1));
  if (pool.length === 0) return null;

  let choice: { buyer: Team; target: RosterPlayer; amount: number; score: number } | undefined;
  for (const buyer of allTeams) {
    if (buyer.id === userTeamId || existingOffers.some(o => o.fromClubId === buyer.id)) continue;
    const roster = params.clubRosters[buyer.id];
    if (!roster) continue;
    const buying = profile(roster);
    const wageRoom = (params.wageLimits?.[buyer.id] ?? Infinity)-payroll(roster);
    for (const target of pool) {
      const isLoan = loans.has(target.id);
      const salary = isLoan ? target.contract?.monthly ?? salaryAsk(target) : salaryAsk(target);
      if (salary > wageRoom) continue;
      const standout = target.ovr >= Math.max(75, seller.starOvr) && stepUp(buyer.id, userTeamId);
      const interest = recruitment(buying, target, standout);
      if (interest <= 0) continue;
      const listed = isLoan || listedSet.has(target.id);
      const value = computePlayerMarketValue(target);
      const amount = isLoan ? Math.max(0.1, Math.round(value * 1.4) / 10)
        : Math.round(value * ((listed ? 0.88 : standout ? 1.04 : 0.97) + Math.min(0.14, interest / 160)) * 10) / 10;
      if (amount > params.budgets[buyer.id]) continue;
      const score = interest + (listed ? 18 : 0) + (standout ? 10 : 0)
        + (params.form?.[target.id] ?? 0) + Math.random() * 10;
      if (!choice || score > choice.score) choice = { buyer, target, amount, score };
    }
  }
  if (!choice) return null;
  const { buyer, target, amount } = choice;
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
    isLoan: loans.has(target.id),
    installments: loans.has(target.id) ? 1 : installments,
  };
}

/** Rodada de mercado entre os clubes da IA. Compras e vendas acumulam nas duas janelas. */
export function simulateAiToAiTransfers(params: {
  date?: string;
  wageLimits?: Record<string,number>;
  budgets: Record<string, number>;
  pendingOffers: IncomingOffer[];
  history?: TransferRecord[];
  previousSeller?: Record<string, string>;
  form?: Record<string, number>;
  round: number;
  userTeamId: string;
  clubRosters: Record<string, RosterPlayer[]>;
  allTeams: Team[];
}): {
  nextRosters: Record<string, RosterPlayer[]>;
  newTransfers: TransferRecord[];
  budgets: Record<string, number>;
} {
  const { round, userTeamId, clubRosters, allTeams } = params;
  const nextRosters = { ...clubRosters };
  const budgets = { ...params.budgets };
  const newTransfers: TransferRecord[] = [];
  const aiClubs = allTeams.filter(t => t.id !== userTeamId);
  const profiles = new Map(aiClubs.map(t => [t.id, profile(nextRosters[t.id])]));
  const moved = new Set<string>();
  const purchases: Record<string, number> = {};
  const sales: Record<string, number> = {};
  const starsSold = new Set<string>();
  const reserved: Record<string, number> = {};
  for (const o of params.pendingOffers) reserved[o.fromClubId] = (reserved[o.fromClubId] ?? 0) + o.amount;
  function register(tr: TransferRecord) {
    if (tr.playerId) moved.add(tr.playerId);
    if (tr.buyerId) purchases[tr.buyerId] = (purchases[tr.buyerId] ?? 0) + 1;
    if (tr.sellerId) {
      sales[tr.sellerId] = (sales[tr.sellerId] ?? 0) + 1;
      // As duas janelas ocorrem em semestres diferentes.
      if (tr.standout && (tr.round <= 19) === (round <= 19)) starsSold.add(tr.sellerId);
    }
  }
  for (const tr of params.history ?? []) register(tr);

  const buyers = aiClubs.filter(t => (purchases[t.id] ?? 0) < 5);
  const attempts = 5 + Math.floor(Math.random() * 4);
  for (let i = 0; i < attempts && buyers.length; i++) {
    const [buyer] = buyers.splice(Math.floor(Math.random() * buyers.length), 1);
    const wageRoom = (params.wageLimits?.[buyer.id] ?? Infinity) - payroll(nextRosters[buyer.id]);
    const funds = budgets[buyer.id] - (reserved[buyer.id] ?? 0);
    const buying = profiles.get(buyer.id)!;
    // Reserva para salários e reposições: uma venda excepcional não banca sozinha um contrato caro.
    const base = baseFunds[buyer.id] ?? funds;
    const dealBudget = Math.min(funds, 0.48 * base + 0.12 * funds + 0.45 * Math.max(0, base - 60));
    if (funds < 1 || buying.size >= 36) continue;
    let best: { seller: Team; player: RosterPlayer; fee: number; score: number; standout: boolean } | undefined;
    for (const seller of aiClubs) {
      const selling = profiles.get(seller.id)!;
      if (seller.id === buyer.id || selling.size <= 21 || (sales[seller.id] ?? 0) >= 5) continue;
      const jump = stepUp(buyer.id, seller.id);
      const reverse = stepUp(seller.id, buyer.id);
      for (const player of nextRosters[seller.id]) {
        if (player.contract && player.contract.clubId !== seller.id) continue;
        if (moved.has(player.id) || params.previousSeller?.[player.id] === buyer.id) continue;
        const group = selling.positions[player.position];
        const depth = group.length - (POSITION_DEPTH[player.position] ?? 2);
        if (group.length <= (player.isGoalkeeper || player.position === 'ZAG' ? 2 : 1)) continue;
        const standout = player.ovr >= selling.starOvr;
        const key = player.ovr >= selling.keyOvr;
        const coveted = standout && jump && player.ovr >= 75 && player.age <= 30;
        if (standout && starsSold.has(seller.id)) continue;
        if (key && !jump && (depth < 0 || reverse || (depth === 0 && player.age < 29))) continue;
        if (depth < 0 && !coveted) continue;
        const interest = recruitment(buying, player, coveted);
        if (interest <= 0) continue;
        if (salaryAsk(player)>wageRoom) continue;
        const form = params.form?.[player.id] ?? 0;
        const reserve = group[0] !== player && !key;
        const price = 1 + (key ? 0.18 : 0) + (depth < 0 ? 0.12 : 0)
          + (player.age <= 23 ? 0.08 : 0) + form * 0.009
          - (reserve && depth > 0 ? 0.15 : 0) - (player.age >= 31 ? 0.09 : 0);
        const fee = Math.min(computeReleaseClause(player), Math.round(computePlayerMarketValue(player) * price * 10) / 10);
        if (fee > dealBudget || (reverse && !reserve && player.age < 30)) continue;
        const replacing = (sales[buyer.id] ?? 0) > (purchases[buyer.id] ?? 0);
        const score = interest + form + (coveted ? 14 : 0) + (reverse && reserve ? 5 : 0)
          + (replacing && player.ovr >= buying.firstTeam ? 6 : 0)
          - 8 * fee / funds - (key && !jump ? 12 : 0) + Math.random() * 12;
        if (score > 6 && (!best || score > best.score)) best = { seller, player, fee, score, standout };
      }
    }
    if (!best) continue;
    const { seller, player, fee, standout } = best;
    budgets[buyer.id] = Math.round((budgets[buyer.id] - fee) * 10) / 10;
    budgets[seller.id] = Math.round((budgets[seller.id] + fee) * 10) / 10;
    nextRosters[seller.id] = nextRosters[seller.id].filter(p => p.id !== player.id);
    const signed = sign(player,buyer.id,nextRosters[buyer.id],params.date ?? '2027-01-06');
    nextRosters[buyer.id] = [...nextRosters[buyer.id], signed].sort((a,b) => b.ovr - a.ovr);
    profiles.set(buyer.id, profile(nextRosters[buyer.id]));
    profiles.set(seller.id, profile(nextRosters[seller.id]));

    newTransfers.push({
      id: `tr-ai-${round}-${player.id}-${Date.now()}-${i}`,
      round,
      type: 'buy',
      playerName: player.name,
      playerId: player.id, buyerId: buyer.id, sellerId: seller.id, standout,
      position: player.position,
      ovr: player.ovr,
      otherClubName: seller.name,
      fee,
    });
    register(newTransfers[newTransfers.length - 1]);
  }

  return { nextRosters, newTransfers, budgets };
}
