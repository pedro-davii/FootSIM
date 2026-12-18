import { isEuropeanLeague } from '../data/world';
import { getDerbyName } from './news';
import { payroll, salaryAsk, sign, signPart } from './contracts';
import { Team } from '../types/game';
import {
  createInitialClubRosters,
  computeInitialBudget,
  getPotentialRange,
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
  /** Dias que leva para concluir uma investigação */
  daysToScout: number;
  /** Quantos jogadores entrega em um pedido de relatório */
  assignmentYield: number;
  /** Custo de contratação em R$ milhões */
  hireCost: number;
}

export interface ScoutReport {
  completedOn?:string;
  expiresOn?:string;
  playerId: string;
  scoutId: string;
  scoutName: string;
  scoutLevel: number;
  daysLeft: number;
  roundsLeft?: number; // saves anteriores ao calendário diário
  completed: boolean;
  /** Faixa de potencial vista por este olheiro (sempre contém o potencial real) */
  estPotMin: number;
  estPotMax: number;
  /** OVR revelado ao concluir */
  knownOvr: number;
  knownValue: number;
}

export interface ScoutAssignment {
  expiresOn?:string;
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
  daysLeft: number;
  roundsLeft?: number; // saves anteriores ao calendário diário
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
  exchanges?:import('./exchanges').Exchange[];
 loanTerms?:LoanTerms;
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
  sellOn?:number;
  ceiling?:number;
  patience?:number;
  answer?:string;
  clause?:boolean;
  expiresOn?:string;
  decisionOn?:string;
  terms?:import('./negotiations').PersonalTerms;
  approach?:'urgente'|'econômico'|'investidor'|'regular';
  alternatives?:number;
}

export interface LoanTerms{
 end:string; fee:number; share:number; role:import('./contracts').Contract['role'];
 kind:'simple'|'option'|'mandatory'; price:number; preventParent?:boolean;
}
export interface LoanRecord {
 terms?:LoanTerms; personal?:import('./negotiations').PersonalTerms;
 start?:string; startOvr?:number; startAge?:number; monthly?:number; paidByBorrower?:number;
 games?:number; available?:number; minutes?:number; goals?:number; assists?:number; ratingSum?:number; ratingCount?:number;
 warned?:boolean; recall?:boolean; optionAlert?:boolean;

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
 * Mapeia a rodada para uma data real no calendário da liga:
 * - Brasil (Série A / B): R1 = 10 Jan -> R38 = 06 Dez (ano civil YYYY)
 * - Premier League / La Liga (38 rodadas): R1 = 15 Ago YYYY -> R38 = 23 Mai (YYYY+1)
 * - Bundesliga (34 rodadas): R1 = 22 Ago YYYY -> R17 = 19 Dez (Winterpause) -> R18 = 10 Jan -> R34 = 16 Mai (YYYY+1)
 */
export function getSeasonDateForRound(
  round: number,
  year: number,
  leagueName?: string
): Date {
  if (leagueName === 'Bundesliga') {
    const clamped = Math.max(1, round);
    if (clamped <= 17) {
      const start = new Date(year, 7, 22, 12, 0, 0); // 22 Ago
      start.setDate(start.getDate() + Math.round(((clamped - 1) * 119) / 16));
      return start;
    }
    const resume = new Date(year + 1, 0, 10, 12, 0, 0); // 10 Jan após Winterpause
    resume.setDate(resume.getDate() + Math.round(((clamped - 18) * 126) / 16));
    return resume;
  }
  if (isEuropeanLeague(leagueName)) {
    const start = new Date(year, 7, 15, 12, 0, 0); // 15 Ago
    const offsetDays = Math.round((Math.max(0, round - 1) * 281) / 37);
    start.setDate(start.getDate() + offsetDays);
    return start;
  }
  const start = new Date(year, 0, 10, 12, 0, 0); // 10 de Janeiro
  const offsetDays = Math.max(0, round - 1) * 9;
  start.setDate(start.getDate() + offsetDays);
  return start;
}

/**
 * Janelas oficiais por DATA real:
 * - Brasil (CBF): 03 Jan – 03 Mar e 10 Jul – 02 Set
 * - Europa (PL / La Liga / Bundesliga): 01 Jan – 31 Jan e 15 Jun – 31 Ago
 */
export function getTransferWindowStatusForDate(
  d: Date,
  leagueName?: string
): TransferWindowStatus {
  const year = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const md = m * 100 + day;

  if (isEuropeanLeague(leagueName)) {
    if (md >= 101 && md <= 131) {
      return {
        isOpen: true,
        label: 'Janela de Inverno (01 Jan – 31 Jan)',
        nextWindowLabel: 'Fecha em 31 Jan',
        dateObj: d,
      };
    }
    if (md >= 615 && md <= 831) {
      return {
        isOpen: true,
        label: 'Janela de Verão (15 Jun – 31 Ago)',
        nextWindowLabel: 'Fecha em 31 Ago',
        dateObj: d,
      };
    }
    const nextLabel =
      md < 615 ? 'Reabre em 15 Jun' : `Reabre em 01 Jan ${year + 1}`;
    return {
      isOpen: false,
      label: 'Janela Fechada',
      nextWindowLabel: nextLabel,
      dateObj: d,
    };
  }

  if (md >= 103 && md <= 303) {
    return {
      isOpen: true,
      label: 'Janela Aberta (03 Jan – 03 Mar)',
      nextWindowLabel: 'Fecha em 03 Mar',
      dateObj: d,
    };
  }
  if (md >= 710 && md <= 902) {
    return {
      isOpen: true,
      label: 'Janela Aberta (10 Jul – 02 Set)',
      nextWindowLabel: 'Fecha em 02 Set',
      dateObj: d,
    };
  }
  const nextLabel =
    md < 103
      ? 'Reabre em 03 Jan'
      : md < 710
      ? 'Reabre em 10 Jul'
      : `Reabre em 03 Jan ${year + 1}`;
  return {
    isOpen: false,
    label: 'Janela Fechada',
    nextWindowLabel: nextLabel,
    dateObj: d,
  };
}

export function transferWindowCloseIso(dateIso: string, leagueName?: string): string {
  const year = dateIso.slice(0, 4);
  const md = Number(dateIso.slice(5, 7)) * 100 + Number(dateIso.slice(8, 10));
  if (isEuropeanLeague(leagueName)) {
    return md < 600 ? `${year}-01-31` : `${year}-08-31`;
  }
  return md < 700 ? `${year}-03-03` : `${year}-09-02`;
}

export function getTransferWindowStatus(
  round: number,
  year: number,
  currentDateIso?: string,
  leagueName?: string
): TransferWindowStatus {
  let d: Date;
  if (currentDateIso && /^\d{4}-\d{2}-\d{2}$/.test(currentDateIso)) {
    const [y, mo, da] = currentDateIso.split('-').map(Number);
    d = new Date(y, mo - 1, da, 12, 0, 0);
  } else {
    d = getSeasonDateForRound(round, year, leagueName);
  }
  return getTransferWindowStatusForDate(d, leagueName);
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

/** A faixa depende da idade, como na ficha. O filtro sempre usa o potencial real. */
export function computeScoutedPotentialRange(player:RosterPlayer) {
  const {min,max}=getPotentialRange(player);
  return {min,max:Math.max(max,player.potential??computeInitialPotential(player))};
}

export const scoutDuration=(level:number)=>17-Math.max(1,Math.min(10,Math.round(level)));

export function buildScout(id: string, name: string, level: number): Scout {
  const lvl = Math.max(1, Math.min(10, Math.round(level)));
  const maxConcurrent = 6 + 2 * lvl;
  const daysToScout = scoutDuration(lvl);
  const assignmentYield = 6 + 2 * lvl;
  const hireCost = Math.round((1.5 + lvl * lvl * 0.28) * 10) / 10;
  return {
    id,
    name,
    level: lvl,
    maxConcurrent,
    daysToScout,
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
  availableScouts.push(buildScout('scout-m-9','Luís Rocha',3));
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

export function resolveScoutAssignment(
  assignment: ScoutAssignment,
  clubRosters: Record<string, RosterPlayer[]>,
  freeAgents: RosterPlayer[],
  userTeamId: string,
  reports:Record<string,ScoutReport>={}
): ScoutAssignment {
  const candidates: {
    player: RosterPlayer;
    clubId: string;
    estMin: number;
    estMax: number;
    score: number;
  }[] = [];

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

    const realPot = p.potential ?? computeInitialPotential(p);

    if (realPot < (assignment.criteria.minPotential ?? 0)) return;

    const range = computeScoutedPotentialRange(p);
    candidates.push({
      player: p,
      clubId,
      estMin: Math.max(range.min, assignment.criteria.minPotential ?? 0),
      estMax: range.max,
      score: p.ovr + realPot * 0.6 + Math.random() * 8 - (reports[p.id]?12:0),
    });
  };

  for (const [cid, players] of Object.entries(clubRosters)) {
    if (cid === userTeamId) continue;
    for (const p of players) if (!p.contract || p.contract.clubId===cid) consider(p, cid);
  }
  for (const fa of freeAgents) consider(fa, 'free-agent');

  const yieldCount = buildScout(assignment.scoutId,assignment.scoutName,assignment.scoutLevel).assignmentYield;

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
    daysLeft: 0,
    completed: true,
    foundPlayers: picked,
  };
}

/**
 * Avalia proposta do usuário por um jogador de outro clube.
 * Considera valor de mercado, idade, potencial, importância no clube, parcelamento e empréstimo!
 */
export interface ClubProposal {
  player: RosterPlayer;
  sellerRoster: RosterPlayer[];
  buyerId?: string;
  sellerId?: string;
  offerAmount: number;
  installments: 1 | 2 | 3;
  isLoan: boolean;
  buyOptionFee?: number;
  payReleaseClause?: boolean;
  sellOn?:number;
  date?:string;
  competingFee?:number;
  sellerBudget?:number;
  listed?:boolean;
}

export function clubPrice(params:ClubProposal) {
  const {player,sellerRoster,installments}=params;
  const marketVal=computePlayerMarketValue(player);
  const clause=computeReleaseClause(player);
  const depth=depthAt(sellerRoster,player.position);
  const isKeyPlayer=[...sellerRoster].sort((a,b)=>b.ovr-a.ovr).slice(0,5).some(p=>p.id===player.id);
  const isHighPotYouth=player.age<=22 && (player.potential ?? computeInitialPotential(player))>=84;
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

  if (params.date) {
    const c=player.contract;
    const days=c?(Date.parse(c.expires)-Date.parse(params.date))/86400000:999;
    askingMult -= days<=180 ? .36 : days<=365 ? .16 : 0;
    if (c && c.happiness<55) askingMult-=.15;
    if (c?.role==='Essencial') askingMult+=.1;
    if (params.listed) askingMult-=.22;
    if ((params.sellerBudget ?? Infinity)<marketVal*.3) askingMult-=.09;
    if (params.buyerId && params.sellerId && getDerbyName(params.buyerId,params.sellerId)) askingMult+=.28;
  }
  askingMult -= Math.min(30,Math.max(0,params.sellOn??0)) * (player.age<=23?.008:player.age<=29?.005:.001);
  askingMult = Math.max(.42,askingMult);
  return Math.min(
    clause,
    Math.round(marketVal * askingMult * 10) / 10
  );

}

export function evaluateBuyProposal(params: ClubProposal): {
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
  if (sellerRoster.length <= 18 || (player.isGoalkeeper && !sellerRoster.some(p=>p.isGoalkeeper && p.id!==player.id))) {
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

  const askingPrice = Math.max(clubPrice(params), Math.min(clause,params.competingFee??0));

  if (offerAmount >= askingPrice * 0.96) {
    return {
      status: 'accepted',
      message: `O clube aceita liberar ${player.name} por ${formatMoneyBRL(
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

export function profile(roster: RosterPlayer[]) {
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
export function recruitment(team: ReturnType<typeof profile>, player: RosterPlayer, risingStar = false) {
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
  exchange?:import('./aiExchanges').ExchangePlanner;
  date?:string;
  rivalFor?:string;
  assess?:(target:RosterPlayer,buyer:string)=>number;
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

  if (userRoster.length <= 18 || existingOffers.length >= 7) return null;

  const listedSet = new Set(transferListedIds);
  const loans = new Set(params.loanListedIds);
  const hasListed = listedSet.size + loans.size > 0 || userRoster.some(p=>p.contract?.requestedMove);
  const prob = hasListed ? 0.82 : 0.52;
  if (Math.random() > prob) return null;

  const counts=(id:string)=>existingOffers.filter(o=>o.playerId===id).length;
  const date=params.date;
  const urgent=date && ['03','08'].includes(date.slice(5,7)) && +date.slice(8)>=10;
  const seller = profile(userRoster);
  const pool = userRoster.filter(p => (!params.rivalFor||params.rivalFor===p.id)&&counts(p.id)<(loans.has(p.id)?1:3) &&
    (!p.contract || p.contract.clubId===userTeamId) &&
    (!p.isGoalkeeper || seller.positions.GOL.length > 1));
  if (pool.length === 0) return null;

  let choice: { buyer: Team; target: RosterPlayer; amount: number; score: number; ceiling:number; approach:IncomingOffer["approach"]; clause:boolean } | undefined;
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
      const c=target.contract;
      const listed = isLoan || listedSet.has(target.id)||!!c?.requestedMove;
      const value = computePlayerMarketValue(target);
      const budget=params.budgets[buyer.id]??0;
      const rivalry=!!getDerbyName(buyer.id,userTeamId);
      const desperate=urgent||interest>=24;
      const wealthy=budget>=3*value;
      const approach:IncomingOffer['approach']=desperate?'urgente':!wealthy?'econômico':target.age<24?'investidor':'regular';
      const form=params.form?.[target.id]??0;
      const short=c&&date&&Date.parse(c.expires)-Date.parse(date)<180*86400000;
      const leverage=(short?.16:0)+(c&&c.happiness<50?.06:0)+(listed?.09:0);
      const premium=(desperate?.13:0)+(wealthy?.06:0)+(rivalry?.09:0)+Math.min(.12,form*.012);
      const ceiling=Math.min(budget,Math.round(value*(1.04+Math.min(.25,interest*.012)+premium-leverage)*10)/10);
      if(!isLoan&&c?.askingPrice&&c.askingPrice>ceiling*1.12)continue;
      const initial=value*((standout?1.04:.94)+Math.min(.12,interest/160)+premium*.55-leverage);
      const proposed=Math.min(ceiling,Math.round(Math.max(initial,(c?.askingPrice??0)*.85)*10)/10);
      const clause=!!(!isLoan&&c&&ceiling>=c.clause&&(c.blocked||desperate||c.clause<=value*1.05||proposed>=c.clause));
      if(c?.blocked&&!clause)continue;
      const amount=isLoan?Math.max(.1,Math.round(value*1.4)/10):clause?c!.clause:proposed;
      if(amount<=0||amount>budget||(!isLoan&&!clause&&amount<value*.56))continue;
      const willing=isLoan?50:params.assess?.(target,buyer.id)??50;
      if(willing<25)continue;
      const score=interest+(willing-50)*.32+(listed?18:0)+(standout?10:0)+form+Math.random()*12-counts(target.id)*6;
      if(!choice||score>choice.score)choice={buyer,target,amount,score,ceiling,approach,clause};
    }
  }
  if (!choice) return null;
  const { buyer, target } = choice;
  let amount=choice.amount;
  const exchanges=params.exchange&&!choice.clause&&!loans.has(target.id)&&Math.random()<(choice.approach==='econômico'?.55:.35)
    ?params.exchange({buyer:buyer.id,seller:userTeamId,target,price:amount,rosters:params.clubRosters,pending:existingOffers})?.items:undefined;
  if(exchanges)amount=Math.round((amount-exchanges.reduce((sum,x)=>sum+x.credit,0))*10)/10;
  const installments: 1 | 2 | 3 =
    Math.random() < 0.55 ? 1 : Math.random() < 0.7 ? 2 : 3;

  return {
    id: `inc-${round}-${buyer.id}-${target.id}-${Date.now()}`,
    round,
    playerId: target.id,
    playerName: target.name,
    playerPos: target.position,
    playerOvr: target.ovr,
    fromClubId: buyer.id,
    fromClubName: buyer.name,
    amount,exchanges,
    isLoan: loans.has(target.id),
    clause:choice.clause,ceiling:choice.ceiling,approach:choice.approach,patience:100,
    sellOn:!choice.clause&&!loans.has(target.id)&&target.age<=23&&Math.random()<.3?5:0,
    installments: loans.has(target.id)||choice.clause ? 1 : choice.approach==='econômico'?3:installments,
  };
}

/** Rodada de mercado entre os clubes da IA. Compras e vendas acumulam nas duas janelas. */
export function simulateAiToAiTransfers(params: {
  exchange?:import('./aiExchanges').ExchangePlanner;
  matches?:(playerId:string)=>number;
  date?: string;
  wageLimits?: Record<string,number>;
  budgets: Record<string, number>;
  protectedIds?:Set<string>;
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
  const moved = new Set<string>(params.protectedIds);
  for(const o of params.pendingOffers)for(const x of o.exchanges??[])moved.add(x.id);
  const purchases: Record<string, number> = {};
  const sales: Record<string, number> = {};
  const starsSold = new Set<string>();
  const reserved: Record<string, number> = {};
  for (const o of params.pendingOffers) reserved[o.fromClubId] = (reserved[o.fromClubId] ?? 0) + o.amount+(o.terms?.bonus??0)/1e6;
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
    if((purchases[buyer.id]??0)>=5)continue;
    const pending=params.pendingOffers.find(o=>o.fromClubId===buyer.id&&o.decisionOn);
    if(pending&&nextRosters[buyer.id].length>=35)continue;
    const wageRoom = (params.wageLimits?.[buyer.id] ?? Infinity) - payroll(nextRosters[buyer.id])-(pending?.terms?.salary??0);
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
    const { seller, player, standout } = best;
    let fee=best.fee;
    const date=params.date??'2027-01-06';
    const sellerRoom=(params.wageLimits?.[seller.id]??Infinity)-payroll(nextRosters[seller.id])-params.pendingOffers.filter(o=>o.fromClubId===seller.id).reduce((v,o)=>v+(o.terms?.salary??0),0);
    const plan=params.exchange&&Math.random()<.35&&fee<computeReleaseClause(player)
      ?params.exchange({buyer:buyer.id,seller:seller.id,target:player,price:fee,rosters:nextRosters,pending:params.pendingOffers,unavailable:moved,sellerRoom,maxPlayers:Math.min(2,5-(sales[buyer.id]??0),5-(purchases[seller.id]??0))}):undefined;
    const cash=plan?Math.round((fee-plan.items.reduce((v,x)=>v+x.credit,0))*10)/10:fee;
    const signing=plan?.items.reduce((v,x)=>v+x.terms.bonus,0)??0;
    const released=plan?.items.reduce((v,x)=>v+(nextRosters[buyer.id].find(q=>q.id===x.id)?.contract?.monthly??0),0)??0;
    const swap=plan?.main&&plan.main.salary<=wageRoom+released&&cash+plan.main.bonus/1e6<=funds&&
       budgets[seller.id]-(reserved[seller.id]??0)+cash*(1-(player.sellOn?.percent??0)/100)>=signing/1e6?plan:undefined;
    if(swap){
      fee=cash;
      budgets[buyer.id]-=swap.main!.bonus/1e6;
      budgets[seller.id]-=signing/1e6;
      for(const x of swap.items){
        const q=nextRosters[buyer.id].find(r=>r.id===x.id)!;
        nextRosters[buyer.id]=nextRosters[buyer.id].filter(r=>r.id!==q.id);
        const received=signPart(q,seller.id,nextRosters[seller.id],date,round,x.terms,params.matches?.(q.id)??0);
        nextRosters[seller.id]=[...nextRosters[seller.id],received].sort((a,b)=>b.ovr-a.ovr);
        const reverse:TransferRecord={id:'ai-swap-'+date+'-'+q.id,round,type:'buy',playerId:q.id,playerName:q.name,position:q.position,ovr:q.ovr,buyerId:seller.id,sellerId:buyer.id,otherClubName:buyer.name,fee:0,exchangeFor:player.name};
        newTransfers.push(reverse);register(reverse);
      }
    }
    budgets[buyer.id] = Math.round((budgets[buyer.id] - fee) * 1e6) / 1e6;
    const share=Math.round(fee*(player.sellOn?.percent??0)*10000)/1e6;
    budgets[seller.id] = Math.round((budgets[seller.id] + fee-share) * 1e6) / 1e6;
    if(player.sellOn&&player.sellOn.clubId!==userTeamId)budgets[player.sellOn.clubId]=(budgets[player.sellOn.clubId]??0)+share;
    nextRosters[seller.id] = nextRosters[seller.id].filter(p => p.id !== player.id);
    const signed = swap?signPart(player,buyer.id,nextRosters[buyer.id],date,round,swap.main!,params.matches?.(player.id)??0):sign({...player,sellOn:undefined},buyer.id,nextRosters[buyer.id],params.date ?? '2027-01-06');
    nextRosters[buyer.id] = [...nextRosters[buyer.id], signed].sort((a,b) => b.ovr - a.ovr);
    profiles.set(buyer.id, profile(nextRosters[buyer.id]));
    profiles.set(seller.id, profile(nextRosters[seller.id]));

    newTransfers.push({
      id: `tr-ai-${round}-${player.id}-${Date.now()}-${i}`,
      round,
      type: 'buy',
      playerName: player.name,
      exchangeNames:swap?.items.map(x=>x.name),playerId: player.id, buyerId: buyer.id, sellerId: seller.id, standout, resaleIncome:player.sellOn?.clubId===userTeamId?share:undefined,
      position: player.position,
      ovr: player.ovr,
      otherClubName: seller.name,
      fee,
    });
    register(newTransfers[newTransfers.length - 1]);
  }

  return { nextRosters, newTransfers, budgets };
}
