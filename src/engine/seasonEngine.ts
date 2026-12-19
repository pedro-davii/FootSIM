import {finishTask, type SimulationTask} from './simulationTask';
import {
  europeanTeams,
  europeLeague,
  rounds,
  leagues,
  isEuropeanLeague,
  nationalCupName,
  seasonLabel,
  activeSeasonYearForDate,
} from '../data/world';
import {aiExchangePlanner} from './aiExchanges';
import {loanStep,settleLoans,trackLoans,loanTraining} from './loans';
import {eligible,futureCash,wageAdjustment} from './loanLedger';
import {advanceSales,saleInterest} from './sales';
import {deadline as saleDeadline} from './competition';
import { inExchange,incomingHistory } from './marketLedger';
import { expireReports, replenish, reportDates } from './scouting';
import { addDaysIso,parseDateIso,toDateIso } from './calendarDates';
import { deliverReplies } from './negotiations';
import { setupContracts, settleContracts, contractExpiryMilestoneNotice, Payroll } from './contracts';
import {
  buildBoardStory,
  buildClinchStory,
  buildCupPreviewStory,
  buildCupResultStory,
  buildDerbyPreviewStory,
  buildIncomingOfferStory,
  buildInjuryStory,
  buildMatchStory,
  buildRoundSpotlightStory,
  buildScoutAssignmentStory,
  buildScoutReportStory,
  buildStreakStory,
  buildSuspensionStory,
  buildTopScorerStory,
  buildTrainingStory,
  buildTransferStory,
  buildTransferWindowStory,
  getDerbyName,
  limitNews,
} from './news';
import { AI_CLUB_STYLES } from './matchBalance';
import { resolveLineup } from './lineup';
import { WORLD, LeagueData, leagueData, completedLeague, CLUBS, getTeamById, legacyCupRoster, nextTopFlight, playoffFixtures, SERIE_A_TEAMS, SERIE_B_TEAMS } from './divisions';
import { buildBestSquadFromRoster } from '../data/squadMock';
import { Team } from '../types/game';
import { MatchState, TeamLineupConfig } from '../types/match';
import { createMatchTeamInput, simulateFullMatch } from './matchEngine';
import {
  computeMatchRatings,
  createSim2DWorld,
  extractHomeFinalStamina,
  fastForwardSteps,
} from './matchSim2D';
import {
  FACILITY_UPGRADE_COSTS,
  academyReplacements,
  applyRoundTraining,
  ClubFacilities,
  computeInitialBudget,
  computePlayerMarketValue,
  computeInitialPotential,
  createInitialClubFacilities,
  createInitialClubRosters,
  generateYouthProspects,
  RosterPlayer,
  TrainingFocus,
  TrainingIntensity,
  TrainingLogEntry,
  TransferRecord,
} from './marketEngine';
import {
  annualBudgets,
  performanceScores,
  buildScout,
  scoutDuration,
  createInitialScouts,
  generateFreeAgents,
  getSeasonDateForRound,
  getTransferWindowStatus,
  IncomingOffer,
  InstallmentRecord,
  LoanRecord,
  maybeGenerateIncomingOffer,
  resolveScoutAssignment,
  Scout,
  ScoutAssignment,
  ScoutReport,
  simulateAiToAiTransfers,
} from './transferMarketEngine';
import {
  createCup, createEuropeanCup, repairCup, cupStages, eligibleStage, isFirstLeg,
  CUP_SCHEDULE_AFTER_ROUND,
  CupStage,
  CupState,
  getCupStageForRound,
  getUserCupMatch,
  playCupStage,
} from './cupEngine';

export { addDaysIso,parseDateIso,toDateIso, SERIE_A_TEAMS, SERIE_B_TEAMS, getTeamById };

export interface Fixture {
  id: string;
  round: number;
  homeTeamId: string;
  awayTeamId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
}

export interface StandingEntry {
  clubId: string;
  clubName: string;
  shortName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
  redCards?: number;
  yellowCards?: number;
  drawOrder?: number;
}

export interface PlayerSeasonStat {
  playerId: string;
  playerName: string;
  clubId: string;
  clubShort: string;
  goals: number;
  assists: number;
  matches?: number;
  yellowCards?: number;
  redCards?: number;
  cleanSheets?: number;
  ratingSum?: number;
  ratingCount?: number;
}

export interface SeasonHistoryEntry {
  payrollPaid?: number;
  leagueName?: string;
  movement?: string;
  year: number;
  leaguePos: number;
  leaguePoints: number;
  leagueChampion: string;
  leagueChampionId?: string;
  champions?:Record<string,string>;
  championYears?:Record<string,number>;
  otherLeagueName?: string;
  otherLeagueChampion?: string;
  otherLeagueChampionId?: string;
  cupCampaign: string;
  cupChampion?: string;
  cupChampionId?: string;
  trophies: string[];
  clubTopScorer?: string;
  leagueTopScorer?: string;
  leagueTopAssister?: string;
  objectiveMet?: boolean;
}

export interface RecentMatchEntry {
  id: string;
  round: number;
  opponentShort: string;
  result: 'V' | 'E' | 'D';
  score: string;
}

export interface PlayerInjuryInfo {
  roundsLeft: number;
  reason: string;
}

export interface SeasonObjective {
  label: string;
  targetMaxPos: number;
}

export interface NewsFact {
  label: string;
  value: string;
}

export interface NewsQuote {
  text: string;
  author: string;
}

export interface NewsItem {
  id: string;
  round: number;
  read?: boolean;
  offerId?: string;
  scoutPlayerId?: string;
  negotiationId?:string;
  watchId?:string;
  marketTab?: 'emprestimos' | 'historico' | 'propostas' | 'buscar';
  category: 'scouting' | 'suspension' | 'match' | 'injury' | 'training' | 'board' | 'cup' | 'contracts' | 'market';
  date?: string;
  kicker?: string;
  source?: string;
  subtitle?: string;
  clubIds?: string[];
  facts?: NewsFact[];
  quote?: NewsQuote;
  title: string;
  body: string;
}

export interface SeasonState {
  wages: Payroll;
  year: number;
  leagueName: string;
  userTeamId: string;
  /** Rodada atual (1..38) */
  currentRound: number;
  /** Data atual do calendário da carreira (YYYY-MM-DD) */
  currentDateIso: string;
  isFinished: boolean;
  parallel?:Record<string,LeagueData>;
  otherLeagueYear?: number;
  otherLastChampionId?: string;
  otherFixtures: Fixture[];
  otherStandings: StandingEntry[];
  fixtures: Fixture[];
  standings: StandingEntry[];
  playerStats: Record<string, PlayerSeasonStat>;
  /** Estatísticas separadas da Copa do Brasil (gols, assistências, SG, cartões) */
  cupPlayerStats: Record<string, PlayerSeasonStat>;
  userRecentForm: RecentMatchEntry[];
  /** Cartões amarelos acumulados de jogadores do usuário (3 = suspensão) */
  userYellowCards: Record<string, number>;
  /** Jogadores do usuário suspensos nesta rodada */
  userSuspendedIds: string[];
  /** Departamento Médico: jogadores lesionados e quantas rodadas faltam */
  userInjuries: Record<string, PlayerInjuryInfo>;
  /** Meta da diretoria para a temporada */
  seasonObjective: SeasonObjective;
  /** Confiança da diretoria (0..100) */
  boardConfidence: number;
  /** Moral do elenco (0..100) */
  teamMorale: number;
  aiMorale: Record<string, number>;
  /** Resultados da última rodada simulada */
  lastRoundResults: Fixture[];
  /** Orçamento em caixa do clube do usuário (R$ milhões) */
  budget: number;
  /** Elencos dinâmicos de todos os clubes (suporta compras, vendas e evolução!) */
  clubRosters: Record<string, RosterPlayer[]>;
  /** Foco de treino semanal */
  trainingFocus: TrainingFocus;
  /** Intensidade do treino semanal (Leve / Moderado / Intenso) */
  trainingIntensity: TrainingIntensity;
  /** Histórico recente de evoluções/declínios */
  trainingLogs: TrainingLogEntry[];
  /** Histórico de transferências */
  transfers: TransferRecord[];
  /** Copa do Brasil (mata-mata) */
  cup: CupState;
  /** Quando preenchido, o próximo jogo oficial do calendário é mata-mata da Copa do Brasil! */
  pendingCupStage: Exclude<CupStage, 'Encerrada'> | null;
  /** Condição física acumulada (0..100) de cada jogador do elenco do usuário */
  playerCondition: Record<string, number>;
  /** Dias restantes do calendário até a próxima partida. */
  nextRestDays: number;
  /** Feed de notícias da temporada (manchetes de rodadas, DM, treino, Copa) */
  newsFeed: NewsItem[];
  /** Promessas da Categoria de Base (Sub-20) prontas para promoção */
  youthAcademy: RosterPlayer[];
  /** Níveis de Centro de Treinamento e Academia de Base (1..5) de todos os 20 clubes */
  clubFacilities: Record<string, ClubFacilities>;
  /** Sala de Troféus e histórico de temporadas anteriores */
  careerHistory: SeasonHistoryEntry[];
  /** Jogadores sem contrato (livres no mercado) */
  freeAgents: RosterPlayer[];
  /** Olheiros contratados pelo clube */
  hiredScouts: Scout[];
  /** Olheiros disponíveis para contratação */
  availableScouts: Scout[];
  proposalHistory?:import('./marketLedger').ProposalEvent[];
  competitions?:Record<string,import('./competition').Competition>;
  negotiations?: Record<string,import('./negotiations').Talk>;
  /** Relatórios de olheiros por jogador (concluídos ou em andamento) */
  interestIds:string[];
  scoutReports: Record<string, ScoutReport>;
  /** Pedidos de busca (assignments) enviados aos olheiros */
  scoutAssignments: ScoutAssignment[];
  /** Propostas recebidas da IA por jogadores do usuário */
  incomingOffers: IncomingOffer[];
  /** Jogadores do usuário colocados na lista de transferíveis */
  transferListedIds: string[];
  loanListedIds?: string[];
  /** Empréstimos ativos (com opção de compra) */
  activeLoans: LoanRecord[];
  loanListings?:Record<string,import('./transferMarketEngine').LoanTerms>;
  loanHistory?: (LoanRecord & {closed:string;finalOvr:number;outcome:string})[];
  loanReportMonth?:string;
  loanTrust?:Record<string,number>;
  aiBudgets: Record<string, number>;
  previousForm?: Record<string, number>;
  previousSeller?: Record<string, string>;
  /** Parcelas pendentes de compras/vendas */
  installments: InstallmentRecord[];
}

/**
 * Gera calendário oficial de turno e returno (38 rodadas, 10 jogos por rodada)
 * usando Tabelas de Berger canônicas com deslocamento no returno (shift = 1).
 * Garantia matemática para TODOS os 20 clubes ao longo das 38 rodadas:
 * - Exatamente 19 jogos em casa e 19 fora
 * - NUNCA mais do que 2 jogos seguidos em casa ou 2 seguidos fora (máximo 2!)
 * - Média de apenas 2 quebras de alternância na temporada inteira
 */
function generateDoubleRoundRobin(clubIds: string[]): Fixture[] {
  const list = [...clubIds];
  // Embaralha a ordem inicial para cada nova carreira ter tabela própria
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }

  const n = list.length; // 20
  const half = n / 2; // 10
  const fixed = list[0];
  const ring = list.slice(1); // 19 clubes rotativos
  const firstHalfByRound: [string, string][][] = [];

  for (let r = 0; r < n - 1; r += 1) {
    const games: [string, string][] = [];
    // Jogo 0 envolve o clube fixo e alterna mando a cada rodada
    const opp0 = ring[0];
    games.push(r % 2 === 0 ? [fixed, opp0] : [opp0, fixed]);

    // Demais 9 jogos: paridade depende apenas do índice m (garante alternância C/F!)
    for (let m = 1; m < half; m += 1) {
      const a = ring[m];
      const b = ring[n - 1 - m];
      games.push(m % 2 === 1 ? [a, b] : [b, a]);
    }

    firstHalfByRound.push(games);
    // Rotaciona no sentido horário mantendo list[0] fixo
    ring.unshift(ring.pop()!);
  }

  const firstHalf: Fixture[] = [];
  for (let r = 0; r < firstHalfByRound.length; r += 1) {
    const roundNum = r + 1;
    firstHalfByRound[r].forEach(([homeTeamId, awayTeamId], m) => {
      firstHalf.push({
        id: `r${roundNum}-m${m + 1}`,
        round: roundNum,
        homeTeamId,
        awayTeamId,
        played: false,
      });
    });
  }

  // Returno (rodadas 20..38) invertendo mandos com deslocamento de 1 rodada
  // para eliminar qualquer sequência de 3 jogos seguidos em casa/fora na virada R19 -> R20
  const secondHalf: Fixture[] = [];
  for (let r = 0; r < firstHalfByRound.length; r += 1) {
    const roundNum = r + n;
    const srcRound = firstHalfByRound[(r + 1) % (n - 1)];
    srcRound.forEach(([homeTeamId, awayTeamId], m) => {
      secondHalf.push({
        id: `r${roundNum}-m${m + 1}`,
        round: roundNum,
        homeTeamId: awayTeamId,
        awayTeamId: homeTeamId,
        played: false,
      });
    });
  }

  return [...firstHalf, ...secondHalf];
}

export function sortStandings(rows: StandingEntry[], fixtures: Fixture[] = []): StandingEntry[] {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.won !== a.won) return b.won - a.won;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    if (a.played === 38 && rows.filter(t => t.points === a.points && t.won === a.won && t.gd === a.gd && t.gf === a.gf).length === 2) {
      const direct = fixtures.filter(f => f.round <= 38 && f.played &&
        [a.clubId,b.clubId].includes(f.homeTeamId) && [a.clubId,b.clubId].includes(f.awayTeamId));
      const diff = direct.reduce((sum,f) => sum + (f.homeGoals! - f.awayGoals!) * (f.homeTeamId === b.clubId ? 1 : -1), 0);
      if (diff) return diff;
    }
    if (a.played === 38) {
      const cards = (a.redCards ?? 0) - (b.redCards ?? 0) || (a.yellowCards ?? 0) - (b.yellowCards ?? 0);
      if (cards) return cards;
      if (a.drawOrder !== undefined && b.drawOrder !== undefined) return a.drawOrder - b.drawOrder;
    }
    return a.clubName.localeCompare(b.clubName);
  });
}

function computeSeasonObjective(roster: RosterPlayer[]): SeasonObjective {
  if (!roster || roster.length === 0) {
    return { label: 'Permanência na Série A (Top 16)', targetMaxPos: 16 };
  }
  const top11 = [...roster].sort((a, b) => b.ovr - a.ovr).slice(0, 11);
  const avg = top11.reduce((acc, p) => acc + p.ovr, 0) / top11.length;
  if (avg >= 78.0) return { label: 'Brigar pelo Título (Top 2)', targetMaxPos: 2 };
  if (avg >= 76.0) return { label: 'Vaga na Libertadores (G4)', targetMaxPos: 4 };
  if (avg >= 74.0) return { label: 'Primeira Metade (Top 10)', targetMaxPos: 10 };
  return { label: 'Permanência na Série A (Top 16)', targetMaxPos: 16 };
}

const INJURY_REASONS = [
  'Lesão muscular na coxa',
  'Entorse no tornozelo',
  'Estiramento na panturrilha',
  'Sobrecarga muscular',
  'Contusão no joelho',
];

function updateMedicalDept(
  prevInjuries: Record<string, PlayerInjuryInfo>,
  newInjuredIds: string[] = []
): Record<string, PlayerInjuryInfo> {
  const next: Record<string, PlayerInjuryInfo> = {};
  // Decrementa 1 rodada de quem já estava no DM
  for (const [id, info] of Object.entries(prevInjuries)) {
    if (info.roundsLeft > 1) {
      next[id] = { ...info, roundsLeft: info.roundsLeft - 1 };
    }
  }
  // Adiciona novos lesionados da partida (1 a 4 rodadas fora!)
  for (const id of newInjuredIds) {
    if (!next[id]) {
      const roundsLeft = 1 + Math.floor(Math.random() * 4);
      const reason =
        INJURY_REASONS[Math.floor(Math.random() * INJURY_REASONS.length)];
      next[id] = { roundsLeft, reason };
    }
  }
  return next;
}

function initialTable(ids: string[]): StandingEntry[] {
  return ids.map(getTeamById).map(t => ({
    drawOrder: Math.random(),
    clubId: t.id,
    clubName: t.name,
    shortName: t.shortName,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    gd: 0,
    points: 0,
  }));

}
function objectiveFor(roster: RosterPlayer[], league: string) {
  if (league === 'Série A') return computeSeasonObjective(roster);
  if(league!=='Série B'){
    const strength=roster.slice(0,11).reduce((a,p)=>a+p.ovr,0)/11;
    return strength>=84?{label:'Disputar o título',targetMaxPos:2}:strength>=80?{label:'Terminar no G4',targetMaxPos:4}:strength>=76?{label:'Metade superior',targetMaxPos:9}:{label:'Terminar entre os 15 primeiros',targetMaxPos:15};
  }
  const budget = computeInitialBudget(roster);
  return budget >= 45 ? { label: 'Disputar o acesso direto', targetMaxPos: 2 }
    : budget >= 25 ? { label: 'Chegar aos playoffs', targetMaxPos: 6 }
    : { label: 'Metade superior da Série B', targetMaxPos: 10 };
}

function leagueClubIds(name: string, second: string[]): string[] {
  if (name === 'Série B') return second;
  if (name === 'Série A') return CLUBS.map((t) => t.id).filter((id) => !second.includes(id));
  return europeanTeams.filter((t) => t.league === name).map((t) => t.id);
}

function clubStrength(clubId: string, rosters: SeasonState['clubRosters']): number {
  const list = rosters[clubId];
  if (!list || list.length === 0) return 72;
  const top = [...list].sort((a, b) => b.ovr - a.ovr).slice(0, 11);
  return top.reduce((sum, p) => sum + p.ovr, 0) / top.length;
}

function quickSimulateScore(homeOvr: number, awayOvr: number): { home: number; away: number } {
  const diff = (homeOvr - awayOvr + 2.2) / 14;
  const homeLambda = Math.max(0.35, Math.min(3.4, 1.32 + diff * 0.72));
  const awayLambda = Math.max(0.28, Math.min(3.1, 1.05 - diff * 0.62));
  const samplePoisson = (lambda: number) => {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k += 1;
      p *= Math.random();
    } while (p > L && k < 8);
    return k - 1;
  };
  return { home: samplePoisson(homeLambda), away: samplePoisson(awayLambda) };
}

function simulateLeagueThroughDate(
  league: LeagueData,
  leagueName: string,
  upToDateIso: string,
  rosters: SeasonState['clubRosters'],
  includeBoundary = true
): LeagueData {
  const leagueYear = league.year ?? activeSeasonYearForDate(upToDateIso, leagueName);
  // A tabela de jogos é cronológica. Calcula a data uma vez por rodada pendente.
  const due=new Set<number>();
  for(const f of league.fixtures){
    if(f.played||due.has(f.round))continue;
    const day=getRoundDateIso(f.round,leagueYear,leagueName);
    if(includeBoundary ? day>upToDateIso : day>=upToDateIso)break;
    due.add(f.round);
  }
  if (!due.size) {
    return league.year === leagueYear ? league : { ...league, year: leagueYear };
  }
  const rows = new Map(league.standings.map((r) => [r.clubId, { ...r }]));
  const strengths = new Map<string, number>();
  const getStr = (clubId: string) => {
    let v = strengths.get(clubId);
    if (v === undefined) {
      v = clubStrength(clubId, rosters);
      strengths.set(clubId, v);
    }
    return v;
  };
  const nextFixtures = league.fixtures.map((f) => {
    if (f.played || !due.has(f.round)) return f;
    const score = quickSimulateScore(getStr(f.homeTeamId), getStr(f.awayTeamId));
    if(f.round<=38)applyMatchToStandings(rows, f.homeTeamId, f.awayTeamId, score.home, score.away);
    return { ...f, played: true, homeGoals: score.home, awayGoals: score.away };
  });
  return {
    ...league,
    year: leagueYear,
    fixtures: nextFixtures,
    standings: sortStandings([...rows.values()], nextFixtures),
  };
}

function finishRemainingFixtures(
  league: LeagueData,
  rosters: SeasonState['clubRosters']
): LeagueData {
  if (!league.fixtures.some((f) => !f.played)) return league;
  const rows = new Map(league.standings.map((r) => [r.clubId, { ...r }]));
  const strengths = new Map<string, number>();
  const getStr = (clubId: string) => {
    let v = strengths.get(clubId);
    if (v === undefined) {
      v = clubStrength(clubId, rosters);
      strengths.set(clubId, v);
    }
    return v;
  };
  const nextFixtures = league.fixtures.map((f) => {
    if (f.played) return f;
    const score = quickSimulateScore(getStr(f.homeTeamId), getStr(f.awayTeamId));
    if(f.round<=38)applyMatchToStandings(rows, f.homeTeamId, f.awayTeamId, score.home, score.away);
    return { ...f, played: true, homeGoals: score.home, awayGoals: score.away };
  });
  return {
    ...league,
    fixtures: nextFixtures,
    standings: sortStandings([...rows.values()], nextFixtures),
  };
}

function freshLeagueData(ids: string[], year: number, lastChampionId?: string): LeagueData {
  return {
    year,
    lastChampionId,
    fixtures: generateDoubleRoundRobin(ids),
    standings: sortStandings(initialTable(ids)),
  };
}

function initialParallelYear(startDateIso: string, leagueName: string): number {
  const activeYear = activeSeasonYearForDate(startDateIso, leagueName);
  // Se a temporada atual dessa liga já teria começado antes do início da carreira,
  // aguarda a próxima abertura real (ex: Brasileirão começa em jan/2028 numa carreira europeia 2027/28;
  // Europa começa em ago/2027 numa carreira brasileira 2027) sem pré-simular rodadas aleatórias.
  return getRoundDateIso(1, activeYear, leagueName) < startDateIso ? activeYear + 1 : activeYear;
}

function buildParallelByDate(
  own: string,
  second: string[],
  startDateIso: string,
  rosters: SeasonState['clubRosters']
): Record<string, LeagueData> {
  const result: Record<string, LeagueData> = {};
  for (const name of leagues) {
    if (name === own || name === 'Série A' || (name === 'Série B' && own === 'Série A')) continue;
    const ids = leagueClubIds(name, second);
    // A abertura alemã acontece depois da primeira rodada inglesa e espanhola.
    const year=isEuropeanLeague(own)&&isEuropeanLeague(name)
      ?activeSeasonYearForDate(startDateIso,name):initialParallelYear(startDateIso,name);
    result[name]=simulateLeagueThroughDate(freshLeagueData(ids,year),name,startDateIso,rosters);
  }
  return result;
}

function syncParallelLeaguesToDate(s: SeasonState, upToDateIso: string): SeasonState {
  const userInEurope = isEuropeanLeague(s.leagueName);
  let nextParallel = s.parallel ?? {};
  let parallelChanged = false;
  let nextOtherFixtures = s.otherFixtures;
  let nextOtherStandings = s.otherStandings;
  let nextOtherYear = s.otherLeagueYear;
  let otherChanged = false;
  let otherChampion=s.otherLastChampionId;

  // 1. Quando o usuário joga na Europa, Série A (other*) e Série B (parallel['Série B'])
  //    seguem o calendário real brasileiro (jan -> dez), inclusive virando de ano em 01/01!
  if (userInEurope) {
    const brYear = s.otherLeagueYear ?? activeSeasonYearForDate(s.currentDateIso, 'Série A');
    const expectedBrYear = activeSeasonYearForDate(upToDateIso, 'Série A');
    let serieA: LeagueData = {
      year: brYear,
      fixtures: s.otherFixtures,
      standings: s.otherStandings,
    };
    let serieB: LeagueData | undefined = nextParallel['Série B'];

    const simA = simulateLeagueThroughDate(serieA, 'Série A', upToDateIso, s.clubRosters, true);
    if (simA !== serieA) {
      serieA = simA;
      otherChanged = true;
    }
    if (serieB) {
      let simB = simulateLeagueThroughDate(
        serieB.year ? serieB : { ...serieB, year:brYear },
        'Série B',
        upToDateIso,
        s.clubRosters,
        true
      );
      // Gera playoffs da Série B quando a 38ª rodada termina
      if (
        simB.standings[0]?.played === 38 &&
        !simB.fixtures.some((f) => f.round === 39)
      ) {
        const legs = playoffFixtures(simB.standings);
        simB = simulateLeagueThroughDate(
          { ...simB, fixtures: [...simB.fixtures, ...legs] },
          'Série B',
          upToDateIso,
          s.clubRosters,
          true
        );
      }
      if (simB !== serieB) {
        serieB = simB;
        parallelChanged = true;
      }
    }

    if (expectedBrYear > brYear) {
      serieA = finishRemainingFixtures(serieA, s.clubRosters);
      if (serieB) {
        serieB = finishRemainingFixtures(serieB, s.clubRosters);
        if (!serieB.fixtures.some((f) => f.round === 39)) {
          serieB = finishRemainingFixtures(
            { ...serieB, fixtures: [...serieB.fixtures, ...playoffFixtures(serieB.standings)] },
            s.clubRosters
          );
        }
      }
      otherChampion=serieA.standings[0]?.clubId;
      const nextAIds = nextTopFlight({
        ...s,
        isFinished:true,
        otherFixtures: serieA.fixtures,
        otherStandings: serieA.standings,
        parallel: serieB ? { ...nextParallel, 'Série B': serieB } : nextParallel,
      });
      const nextBIds = CLUBS.map((t) => t.id).filter((id) => !nextAIds.includes(id));
      serieA = simulateLeagueThroughDate(
        freshLeagueData(nextAIds, expectedBrYear, serieA.standings[0]?.clubId),
        'Série A',
        upToDateIso,
        s.clubRosters,
        true
      );
      if (serieB) {
        serieB = simulateLeagueThroughDate(
          freshLeagueData(nextBIds, expectedBrYear, serieB.standings[0]?.clubId),
          'Série B',
          upToDateIso,
          s.clubRosters,
          true
        );
        parallelChanged = true;
      }
      otherChanged = true;
    }

    if (otherChanged) {
      nextOtherFixtures = serieA.fixtures;
      nextOtherStandings = serieA.standings;
      nextOtherYear = serieA.year;
    }
    if (serieB && serieB !== nextParallel['Série B']) {
      nextParallel = { ...nextParallel, 'Série B': serieB };
      parallelChanged = true;
    }
  }

  // 2. Ligas europeias paralelas (PL, La Liga, Bundesliga) seguem calendário real ago -> mai
  //    e viram de temporada em 01/07 independentemente do calendário do usuário!
  for (const [name, data] of Object.entries(nextParallel)) {
    if (!isEuropeanLeague(name)) continue;
    const lYear = userInEurope && data.year===s.year+1 && !data.standings[0]?.played ? s.year : data.year ?? activeSeasonYearForDate(s.currentDateIso, name);
    const expectedYear = activeSeasonYearForDate(upToDateIso, name);
    let updated = simulateLeagueThroughDate(
      data.year===lYear ? data : { ...data, year:lYear },
      name,
      upToDateIso,
      s.clubRosters,
      true
    );
    if (expectedYear > lYear) {
      const finished = finishRemainingFixtures(updated, s.clubRosters);
      const ids = europeanTeams.filter((t) => t.league === name).map((t) => t.id);
      updated = simulateLeagueThroughDate(
        freshLeagueData(ids, expectedYear, finished.standings[0]?.clubId),
        name,
        upToDateIso,
        s.clubRosters,
        true
      );
    }
    if (updated !== data) {
      if (!parallelChanged) nextParallel = { ...nextParallel };
      nextParallel[name] = updated;
      parallelChanged = true;
    }
  }

  if (!parallelChanged && !otherChanged) return s;
  return {
    ...s,
    parallel: nextParallel,
    otherFixtures: nextOtherFixtures,
    otherStandings: nextOtherStandings,
    otherLeagueYear: nextOtherYear,
    otherLastChampionId:otherChampion,
  };
}

export function createSeason(userTeamId: string, year = 2027,
  first = SERIE_A_TEAMS.map(t => t.id), bestRemaining: string[] = []): SeasonState {
  const second = CLUBS.map(t => t.id).filter(id => !first.includes(id));
  const inA = first.includes(userTeamId);
  const europe=europeLeague(userTeamId);
  const leagueName=europe??(inA?'Série A':'Série B');
  const own=europe?europeanTeams.filter(t=>t.league===europe).map(t=>t.id):inA?first:second;
  const other = inA ? second : first;
  const fixtures = generateDoubleRoundRobin(own);
  const standings = initialTable(own);
  const clubRosters = createInitialClubRosters();
  const clubFacilities = createInitialClubFacilities(clubRosters);
  const userRoster = clubRosters[userTeamId] ?? [];
  const userFac = clubFacilities[userTeamId] ?? { trainingCenter: 2, youthAcademy: 2 };
  const budget = computeInitialBudget(userRoster);
  const cup = europe
    ? createEuropeanCup(europe, own, year)
    : createCup(first.map(getTeamById), userTeamId, year, bestRemaining);
  const seasonObjective = objectiveFor(userRoster, leagueName);
  const { hiredScouts, availableScouts } = createInitialScouts();
  const freeAgents = generateFreeAgents(year, 14);

  const startDateIso = addDaysIso(getRoundDateIso(1, year, leagueName), -4);
  const otherLeagueName = leagueName === 'Série A' ? 'Série B' : 'Série A';
  const otherLeagueYear = initialParallelYear(startDateIso, otherLeagueName);
  const otherData = freshLeagueData(other, otherLeagueYear);

  return {
    year,
    leagueName,
    parallel: buildParallelByDate(leagueName, second, startDateIso,clubRosters),
    otherLeagueYear: otherData.year,
    otherFixtures: otherData.fixtures,
    otherStandings: otherData.standings,
    userTeamId,
    currentRound: 1,
    currentDateIso: startDateIso,
    isFinished: false,
    fixtures,
    standings: sortStandings(standings),
    playerStats: {},
    cupPlayerStats: {},
    userRecentForm: [],
    userYellowCards: {},
    userSuspendedIds: [],
    userInjuries: {},
    seasonObjective,
    boardConfidence: 72,
    teamMorale: 70,
    aiMorale: initialAiMorale(userTeamId, 70),
    lastRoundResults: [],
    budget,
    ...setupContracts(clubRosters,startDateIso,true),
    aiBudgets: annualBudgets(clubRosters),
    trainingFocus: 'Equilibrado',
    trainingIntensity: 'Moderado',
    trainingLogs: [],
    transfers: [],
    cup,
    pendingCupStage: null,
    playerCondition: {},
    nextRestDays: 4,
    newsFeed: [
      {
        id: `news-init-${year}`, date:startDateIso,
        round: 1,
        category: 'board',
        ...buildBoardStory({
          kind: 'season_open',
          year,
          clubName: getTeamById(userTeamId).name,
          clubId: userTeamId,
          leagueName,
          objective: seasonObjective.label,
        }),
      },
    ],
    youthAcademy: generateYouthProspects(userTeamId, year, 4, userFac.youthAcademy),
    clubFacilities,
    careerHistory: [],
    freeAgents,
    hiredScouts,
    availableScouts,
    interestIds:[],
    scoutReports: {},
    scoutAssignments: [],
    incomingOffers: [],
    transferListedIds: [],
    loanListedIds: [],
    activeLoans: [],
    installments: [],
  };
}

/** Garante compatibilidade com saves antigos salvos antes das novas features */
export function ensureSeasonExtras(season: SeasonState): SeasonState {
  if (season.hiredScouts?.some(sc=>sc.daysToScout!==scoutDuration(sc.level)) || season.availableScouts?.some(sc=>sc.daysToScout!==scoutDuration(sc.level))) {
    const upgrade=(sc:Scout)=>buildScout(sc.id,sc.name,sc.level);
    const migrate=<T extends ScoutReport|ScoutAssignment>(job:T)=>({
      ...job,daysLeft:job.completed?0:job.daysLeft ?? job.roundsLeft ?? 1
    });
    season={...season,hiredScouts:season.hiredScouts?.map(upgrade),availableScouts:season.availableScouts?.map(upgrade),
      scoutReports:Object.fromEntries(Object.entries(season.scoutReports??{}).map(([id,job])=>[id,migrate(job)])),
      scoutAssignments:season.scoutAssignments?.map(migrate)};
  }
  if(!Array.isArray(season.interestIds) && season.availableScouts && season.hiredScouts) {
    season={...season,interestIds:[],availableScouts:replenish(season.hiredScouts,season.availableScouts)};
  }
  // Saves anteriores podem ter sondagens pendentes ou respondidas sem proposta.
  if (season.negotiations) {
    const talks=Object.entries(season.negotiations);
    const active=talks.filter(([,t])=>String(t.stage)!=='inquiry' &&
      !(t.stage==='club' && t.patience===100 && !t.clubCounter));
    if(active.length!==talks.length) season={...season,negotiations:Object.fromEntries(active)};
  }
  season=expireReports(season);
  if (season.wages && 'automatic' in season.wages) {
    const { limits, paid, months, nextExpiry } = season.wages;
    season = {...season, wages:{limits, paid, months, nextExpiry}};
  }
  if (season.cup) {
    const cup = repairCup(season.cup);
    if (cup !== season.cup) {
      const pendingCupStage = getUserCupMatch(cup,season.userTeamId) ? season.pendingCupStage : null;
      season = {...season, cup, pendingCupStage};
    }
  }
  if (season.cup?.entries?.['1ª fase'] && !season.cup.matches.some(m=>m.played)) {
    const top = season.leagueName === 'Série A' ? season.standings : season.otherStandings;
    season = {...season, cup:createCup(top.map(row=>getTeamById(row.clubId)),season.userTeamId,season.year),
      pendingCupStage:null};
  }
  if (
    season.parallel && season.wages && season.otherFixtures && season.otherStandings &&
    season.clubRosters &&
    typeof season.currentDateIso === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(season.currentDateIso) &&
    typeof season.budget === 'number' &&
    season.cup &&
    season.trainingFocus &&
    season.trainingIntensity &&
    season.playerCondition !== undefined &&
    typeof season.nextRestDays === 'number' &&
    season.userInjuries !== undefined &&
    Array.isArray(season.userSuspendedIds) &&
    season.userYellowCards !== undefined &&
    season.seasonObjective &&
    typeof season.boardConfidence === 'number' &&
    typeof season.teamMorale === 'number' &&
    season.aiMorale &&
    Array.isArray(season.newsFeed) &&
    Array.isArray(season.youthAcademy) &&
    season.clubFacilities &&
    Array.isArray(season.careerHistory) &&
    season.cupPlayerStats !== undefined &&
    Array.isArray(season.freeAgents) &&
    Array.isArray(season.hiredScouts) &&
    Array.isArray(season.availableScouts) &&
    season.scoutReports !== undefined &&
    Array.isArray(season.scoutAssignments) &&
    Array.isArray(season.incomingOffers) &&
    Array.isArray(season.transferListedIds) &&
    season.aiBudgets &&
    Array.isArray(season.activeLoans) &&
    Array.isArray(season.installments)
  ) {
    return season;
  }
  const clubRosters = { ...createInitialClubRosters(), ...season.clubRosters };
  const other = season.otherStandings ? {} : restoreSecondTier(season, clubRosters);
  const clubFacilities =
    { ...createInitialClubFacilities(clubRosters), ...season.clubFacilities };
  const userRoster = clubRosters[season.userTeamId] ?? [];
  const userFac = clubFacilities[season.userTeamId] ?? {
    trainingCenter: 2,
    youthAcademy: 2,
  };
  const initScouts = createInitialScouts();
  const fallbackDateIso = season.pendingCupStage
    ? getCupStageDateIso(season.pendingCupStage, season.year, season.leagueName)
    : getRoundDateIso(season.currentRound, season.year, season.leagueName);
  const currentDateIso = /^\d{4}-\d{2}-\d{2}$/.test(season.currentDateIso)
    ? season.currentDateIso : fallbackDateIso;
  const migrated = setupContracts(clubRosters,currentDateIso,true,undefined,season.activeLoans);
  return {
    ...season,
    currentDateIso,
    clubRosters:migrated.clubRosters,
    parallel:season.parallel??buildParallelByDate(season.leagueName,SERIE_B_TEAMS.map(t=>t.id),currentDateIso,migrated.clubRosters),
    wages:season.wages?{...season.wages,limits:{...migrated.wages.limits,...season.wages.limits},paid:{...migrated.wages.paid,...season.wages.paid},nextExpiry:[migrated.wages.nextExpiry,season.wages.nextExpiry].sort()[0]}:migrated.wages,
    ...other,
    aiBudgets: { ...annualBudgets(clubRosters), ...season.aiBudgets },
    budget:
      typeof season.budget === 'number'
        ? season.budget
        : computeInitialBudget(userRoster),
    trainingFocus: season.trainingFocus ?? 'Equilibrado',
    trainingIntensity: season.trainingIntensity ?? 'Moderado',
    trainingLogs: season.trainingLogs ?? [],
    transfers: season.transfers ?? [],
    cup: season.cup ?? createCup(SERIE_A_TEAMS, season.userTeamId, season.year),
    pendingCupStage: season.pendingCupStage ?? null,
    playerCondition: season.playerCondition ?? {},
    nextRestDays: typeof season.nextRestDays === 'number' ? season.nextRestDays : 6,
    userInjuries: season.userInjuries ?? {},
    userSuspendedIds: season.userSuspendedIds ?? [],
    userYellowCards: season.userYellowCards ?? {},
    seasonObjective:
      season.seasonObjective ?? computeSeasonObjective(userRoster),
    boardConfidence:
      typeof season.boardConfidence === 'number' ? season.boardConfidence : 72,
    aiMorale: season.aiMorale ?? initialAiMorale(season.userTeamId, 70),
    teamMorale: typeof season.teamMorale === 'number' ? season.teamMorale : 70,
    newsFeed: Array.isArray(season.newsFeed) ? season.newsFeed : [],
    youthAcademy: Array.isArray(season.youthAcademy)
      ? season.youthAcademy
      : generateYouthProspects(
          season.userTeamId,
          season.year,
          4,
          userFac.youthAcademy
        ),
    clubFacilities,
    careerHistory: Array.isArray(season.careerHistory)
      ? season.careerHistory
      : [],
    cupPlayerStats: season.cupPlayerStats ?? {},
    freeAgents: Array.isArray(season.freeAgents)
      ? season.freeAgents
      : generateFreeAgents(season.year, 14),
    hiredScouts: Array.isArray(season.hiredScouts)
      ? season.hiredScouts
      : initScouts.hiredScouts,
    availableScouts: Array.isArray(season.availableScouts)
      ? season.availableScouts
      : initScouts.availableScouts,
    interestIds:season.interestIds??[],
    scoutReports: season.scoutReports ?? {},
    scoutAssignments: Array.isArray(season.scoutAssignments)
      ? season.scoutAssignments
      : [],
    incomingOffers: Array.isArray(season.incomingOffers)
      ? season.incomingOffers
      : [],
    transferListedIds: Array.isArray(season.transferListedIds)
      ? season.transferListedIds
      : [],
    activeLoans: Array.isArray(season.activeLoans) ? season.activeLoans : [],
    installments: Array.isArray(season.installments) ? season.installments : [],
  };
}

// Uma noite por mudança de data, inclusive a primeira após o apito final.
function recoverOvernight(
  season: SeasonState,
  stamina?: Record<string, number>
) {
  const prior=season.playerCondition;
  if(!stamina && !Object.keys(prior).length)return prior;
  // A ausência de uma entrada representa 100. Evita copiar todos os recuperados a cada dia.
  const next:Record<string,number>={};
  for (const [clubId, roster] of Object.entries(season.clubRosters)) {
    const intensity = clubId === season.userTeamId ? season.trainingIntensity : 'Moderado';
    const base = intensity === 'Leve' ? 8 : intensity === 'Intenso' ? 5 : 6;
    for (const p of roster) {
      const current = stamina?.[p.id] ?? prior[p.id] ?? 100;
      if (current >= 100) continue;
      const age = p.age <= 22 ? 1 : p.age >= 36 ? -2 : p.age >= 32 ? -1 : 0;
      const fitness = Math.round(((p.stats?.fis ?? 13) - 13) / 4);
      const recovered=Math.max(35,Math.round(current+Math.max(3,base+age+fitness)));
      if(recovered<100)next[p.id]=recovered;
    }
  }
  return next;
}

function initialAiMorale(userId: string, value: number): Record<string, number> {
  return Object.fromEntries(WORLD.filter(t => t.id !== userId).map(t => [t.id, value]));
}

type MoraleResult = Pick<Fixture, 'homeTeamId' | 'awayTeamId' | 'homeGoals' | 'awayGoals'> & {
  winnerId?: string;
};

function moraleAfterMatches(s: SeasonState, results: MoraleResult[]) {
  const aiMorale = { ...s.aiMorale };
  let teamMorale = s.teamMorale;
  const update = (id: string, delta: number) => {
    const current = id === s.userTeamId ? teamMorale : aiMorale[id] ?? 70;
    const value = Math.max(15, Math.min(100, current + delta));
    if (id === s.userTeamId) teamMorale = value;
    else aiMorale[id] = value;
  };
  for (const { homeTeamId, awayTeamId, homeGoals, awayGoals, winnerId } of results) {
    if (winnerId) {
      // Mata-mata inclui classificações nos pênaltis.
      update(homeTeamId, winnerId === homeTeamId ? 8 : -7);
      update(awayTeamId, winnerId === awayTeamId ? 8 : -7);
    } else if (homeGoals !== undefined && awayGoals !== undefined) {
      update(homeTeamId, homeGoals > awayGoals ? 6 : homeGoals === awayGoals ? 1 : -7);
      update(awayTeamId, awayGoals > homeGoals ? 6 : homeGoals === awayGoals ? 1 : -7);
    }
  }
  return { teamMorale, aiMorale };
}

// Se o usuário já saiu da Copa, a IA joga na data da fase, com o descanso correto.
/**
 * Conta quantos aniversários de `birthDate` ("DD/MM/YYYY" ou "YYYY-MM-DD")
 * ocorreram no intervalo (fromIso, toIso].
 */
export function birthdaysBetween(
  birthDate: string | undefined,
  fromIso: string,
  toIso: string
): number {
  if (!birthDate || !fromIso || !toIso || toIso <= fromIso) return 0;
  let bMonth = 0;
  let bDay = 0;
  const br = birthDate.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) {
    bDay = Number(br[1]);
    bMonth = Number(br[2]);
  } else {
    const iso = birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!iso) return 0;
    bMonth = Number(iso[2]);
    bDay = Number(iso[3]);
  }
  if (!bMonth || !bDay) return 0;
  const startYear = Number(fromIso.slice(0, 4));
  const endYear = Number(toIso.slice(0, 4));
  let count = 0;
  for (let y = startYear; y <= endYear; y++) {
    const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const day = bMonth === 2 && bDay === 29 && !isLeap ? 28 : bDay;
    const anniv = `${y}-${String(bMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (anniv > fromIso && anniv <= toIso) count++;
  }
  return count;
}

// A lista muda ao transferir, contratar ou promover. Aumento de idade mantém as mesmas datas.
const birthdayIndex = new WeakMap<RosterPlayer[], Map<string,number[]>>();

function agePlayersBetween(list:RosterPlayer[],fromIso:string,toIso:string,days?:string[]):RosterPlayer[] {
  // Saltos maiores podem incluir mais de um aniversário do mesmo jogador.
  if (!days) {
    let updated = list;
    list.forEach((player,i)=>{
      const inc = birthdaysBetween(player.birthDate,fromIso,toIso);
      if (!inc) return;
      if (updated===list) updated=list.slice();
      updated[i]={...player,age:player.age+inc};
    });
    return updated;
  }
  let index = birthdayIndex.get(list);
  if (!index) {
    index=new Map();
    for (let i=0;i<list.length;i++) {
      const date=list[i].birthDate;
      if (!date) continue;
      const key=/^\d{2}\/\d{2}\/\d{4}$/.test(date) ? date.slice(3,5)+'-'+date.slice(0,2)
        : /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(5) : null;
      if (!key) continue;
      const group=index.get(key);
      if (group) group.push(i);
      else index.set(key,[i]);
    }
    birthdayIndex.set(list,index);
  }
  let updated=list;
  for(const day of days) {
    const indices=index.get(day);
    if (!indices) continue;
    if (updated===list) updated=list.slice();
    for(const i of indices) updated[i]={...list[i],age:list[i].age+1};
  }
  if (updated!==list) birthdayIndex.set(updated,index);
  return updated;
}

// A maioria dos dias não tem pedidos em andamento. O mapa muda ao iniciar uma observação.
const finishedReports=new WeakSet<SeasonState['scoutReports']>();
function advanceScouting(safeSeason:SeasonState,elapsed:number):SeasonState {
  safeSeason=expireReports(safeSeason);
  if(elapsed<=0 || (finishedReports.has(safeSeason.scoutReports) &&
    !safeSeason.scoutAssignments.some(job=>!job.completed))) return safeSeason;
  const {currentRound:round,clubRosters:nextClubRosters}=safeSeason;
  const newNews:NewsItem[]=[];
  // 1. Avança relatórios de olheiros individuais
  let nextScoutReports = safeSeason.scoutReports;
  const completedReports:ScoutReport[] = [];
  for (const [pid, rep] of Object.entries(safeSeason.scoutReports)) {
    if (!rep.completed) {
      if (nextScoutReports===safeSeason.scoutReports) nextScoutReports={...nextScoutReports};
      const rem = (rep.daysLeft ?? rep.roundsLeft ?? 1) - elapsed;
      if (rem <= 0) {
        nextScoutReports[pid] = { ...rep,...reportDates(safeSeason.currentDateIso), daysLeft: 0, completed: true };
        completedReports.push(nextScoutReports[pid]);
      } else {
        nextScoutReports[pid] = { ...rep, daysLeft: rem };
      }
    }
  }
  if (nextScoutReports===safeSeason.scoutReports) finishedReports.add(nextScoutReports);
  if (completedReports.length) {
    const wanted = new Set(completedReports.map(r=>r.playerId));
    const players = new Map<string,RosterPlayer>();
    for (const group of [...Object.values(nextClubRosters),safeSeason.freeAgents]) {
      for (const p of group) if (wanted.has(p.id)) players.set(p.id,p);
    }
    for (const report of completedReports) {
      const p=players.get(report.playerId);
      if(p) {
        report.knownOvr=p.ovr;
        report.knownValue=computePlayerMarketValue(p);
      }
      newNews.unshift({
        id:'report-'+safeSeason.year+'-'+round+'-'+report.playerId,
        round,category:'scouting',marketTab:'buscar',scoutPlayerId:report.playerId,
        ...buildScoutReportStory({
          playerName: p?.name,
          position: p?.position,
          age: p?.age,
          knownOvr: report.knownOvr,
          salary:p?.contract?.monthly,
          value:report.knownValue,
          expires:p?.contract?.expires,
          estPotMin: report.estPotMin,
          estPotMax: report.estPotMax,
          scoutName: report.scoutName,
          clubId: p?.contract?.clubId,
        }),
      });
    }
  }

  // 2. Avança pedidos de busca (ScoutAssignments)
  const nextAssignments: ScoutAssignment[] = [];
  for (const asg of safeSeason.scoutAssignments) {
    if (asg.completed) {
      nextAssignments.push(asg);
      continue;
    }
    const rem = (asg.daysLeft ?? asg.roundsLeft ?? 1) - elapsed;
    if (rem <= 0) {
      const resolved = resolveScoutAssignment(
        asg,
        nextClubRosters,
        safeSeason.freeAgents,
        safeSeason.userTeamId,
        nextScoutReports
      );
      nextAssignments.push({...resolved,expiresOn:reportDates(safeSeason.currentDateIso).expiresOn});
      // Também revela os jogadores encontrados no mapa de scoutReports!
      for (const found of resolved.foundPlayers) {
        const list =
          found.clubId === 'free-agent'
            ? safeSeason.freeAgents
            : nextClubRosters[found.clubId] ?? [];
        const pObj = list.find((x) => x.id === found.playerId);
        if (pObj) {

          if (nextScoutReports===safeSeason.scoutReports) nextScoutReports={...nextScoutReports};
          nextScoutReports[pObj.id] = {
            ...reportDates(safeSeason.currentDateIso),
            playerId: pObj.id,
            scoutId: resolved.scoutId,
            scoutName: resolved.scoutName,
            scoutLevel: resolved.scoutLevel,
            daysLeft: 0,
            completed: true,
            estPotMin: found.estPotMin,
            estPotMax: found.estPotMax,
            knownOvr: pObj.ovr,
            knownValue: computePlayerMarketValue(pObj),
          };
        }
      }
      newNews.unshift({
        id: `news-r${round}-asg-${asg.id}`,
        round,
        category: 'scouting',
        ...buildScoutAssignmentStory(resolved.scoutName, resolved.foundPlayers.length),
      });
    } else {
      nextAssignments.push({ ...asg, daysLeft: rem });
    }
  }


  if(nextScoutReports===safeSeason.scoutReports && !safeSeason.scoutAssignments.some(a=>!a.completed)) return safeSeason;
  return {...safeSeason,scoutReports:nextScoutReports,scoutAssignments:nextAssignments,
    newsFeed:newNews.length?limitNews([...newNews.map(n=>({...n,date:safeSeason.currentDateIso})),...safeSeason.newsFeed],safeSeason.incomingOffers):safeSeason.newsFeed};
}

function advanceCalendarDates(
  s: SeasonState,
  fromIso: string,
  toIso: string
): SeasonState {
  if (toIso <= fromIso) return s;
  s=syncParallelLeaguesToDate(loanStep(deliverReplies(advanceSales(advanceScouting(s,diffDaysIso(fromIso,toIso))))), toIso);
  let days:string[]|undefined;
  if (Date.parse(toIso)-Date.parse(fromIso)===86400000) {
    days=[toIso.slice(5)];
    if (days[0]==='02-28' && addDaysIso(toIso,1).endsWith('03-01')) days.push('02-29');
  }
  let nextRosters=s.clubRosters;
  for (const [cid, list] of Object.entries(s.clubRosters)) {
    const updated = agePlayersBetween(list, fromIso, toIso,days);
    if (updated===list) continue;
    if (nextRosters===s.clubRosters) nextRosters={...s.clubRosters};
    nextRosters[cid]=updated;
  }
  const nextFree = agePlayersBetween(s.freeAgents, fromIso, toIso,days);
  const nextYouth = agePlayersBetween(s.youthAcademy, fromIso, toIso,days);
  if (nextRosters===s.clubRosters && nextFree === s.freeAgents && nextYouth === s.youthAcademy) {
    return s;
  }
  return {
    ...s,
    clubRosters: nextRosters,
    freeAgents: nextFree,
    youthAcademy: nextYouth,
  };
}

function windowTransitionNews(
  prevIso: string,
  nextIso: string,
  round: number,
  existing: NewsItem[],
  leagueName?: string
): NewsItem | null {
  if (!prevIso || !nextIso || nextIso <= prevIso) return null;
  const prevWin = getTransferWindowStatus(round, Number(prevIso.slice(0, 4)), prevIso, leagueName);
  const nextWin = getTransferWindowStatus(round, Number(nextIso.slice(0, 4)), nextIso, leagueName);
  if (prevWin.isOpen === nextWin.isOpen) return null;
  const id = `news-win-${nextWin.isOpen ? 'open' : 'close'}-${nextIso.slice(0, 7)}`;
  if (existing.some((n) => n.id === id)) return null;
  return {
    id,
    round,
    date: nextIso,
    category: 'market',
    marketTab: 'buscar',
    ...buildTransferWindowStory({
      opened: nextWin.isOpen,
      windowLabel: nextWin.label,
      nextWindowLabel: nextWin.nextWindowLabel,
      dateIso: nextIso,
      leagueName,
    }),
  };
}

function restDay(s: SeasonState): SeasonState {
  return settleContracts(restWithoutPayroll(s));
}

function restWithoutPayroll(s: SeasonState): SeasonState {
  const date = addDaysIso(s.currentDateIso, 1);
  const stage = s.cup.stage;
  if (!getUserCupMatch(s.cup, s.userTeamId) && stage !== 'Encerrada' &&
      s.currentDateIso === getCupStageDateIso(stage, s.year, s.leagueName)) {
    const result = playCupStage(s.cup, WORLD, s.userTeamId, undefined,
      undefined, s.clubRosters, s.playerCondition, s.aiMorale);
    const stats = { ...s.cupPlayerStats };
    for (const id in stats) stats[id] = { ...stats[id] };
    const activeLoans=[...s.activeLoans];for (const game of result.playedMatchStates) {
      trackLoans(s,activeLoans,game.matchState,game.homeTeam.id,game.awayTeam.id);
      accumulateEventsStats(stats, game.matchState, game.homeTeam, game.awayTeam);
    }
    return advanceCalendarDates({ ...s, activeLoans,cup: result.nextCup, cupPlayerStats: stats, currentDateIso: date,
      ...moraleAfterMatches(s, result.nextCup.matches.filter(m => m.stage === stage && m.played)),
      playerCondition: recoverOvernight(s, result.aiFinalStamina) }, s.currentDateIso, date);
  }
  return advanceCalendarDates({ ...s, currentDateIso: date, playerCondition: recoverOvernight(s) }, s.currentDateIso, date);
}

export function prepareMatchDay(season: SeasonState): SeasonState {
  const date = getNextMatchDateIso(season);
  let current = season;
  while (date && current.currentDateIso < date) current = restDay(current);
  return current;
}

export { AI_CLUB_STYLES };

function createDynamicClubInput(team: Team, season: SeasonState,opponent:string) {
  const roster = eligible(season.clubRosters[team.id],opponent) ?? legacyCupRoster(team.id, season.year);
  return createMatchTeamInput(team, {
    ...(roster ? buildBestSquadFromRoster(roster, season.playerCondition) : {}),
    tacticalStyle: AI_CLUB_STYLES[team.id] ?? 'Equilibrado',
    morale: season.aiMorale?.[team.id] ?? 70,
  });
}

export interface CalendarScheduleItem {
  id: string;
  competition: string;
  label: string;
  dateLabel: string;
  /** Data exata no calendário (YYYY-MM-DD) */
  dateIso: string;
  round?: number;
  cupStage?: Exclude<CupStage, 'Encerrada'>;
  opponentId?: string;
  opponentName: string;
  stadium?: string;
  venue: 'Casa' | 'Fora';
  restDays: number;
  isNext?: boolean;
}

const MONTHS_SHORT_PT = [
  'JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN',
  'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ',
];
const MONTHS_FULL_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const DAYS_SHORT_PT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseDateIso(fromIso).getTime();
  const b = parseDateIso(toIso).getTime();
  return Math.round((b - a) / 86400000);
}

export function formatDateIsoFull(iso: string): string {
  const d = parseDateIso(iso);
  return `${DAYS_SHORT_PT[d.getDay()]} ${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT_PT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateIsoShort(iso: string): string {
  const d = parseDateIso(iso);
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT_PT[d.getMonth()]}`;
}

export function formatDateIsoVerbose(iso: string): string {
  const d = parseDateIso(iso);
  return `${DAYS_SHORT_PT[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} de ${MONTHS_FULL_PT[d.getMonth()]} de ${d.getFullYear()}`;
}

export function getMonthNamePt(monthIndex0: number): string {
  return MONTHS_FULL_PT[monthIndex0] ?? 'Janeiro';
}

function roundName(round: number) {
  return round > 38 ? 'Playoff · ' + (round === 39 ? 'ida' : 'volta') : 'Rodada ' + round;
}

export function getRoundDateIso(round: number, year: number, leagueName?: string): string {
  return toDateIso(getSeasonDateForRound(round, year, leagueName));
}

export function getCupStageDateIso(
  stage: Exclude<CupStage, 'Encerrada'>,
  year: number,
  leagueName?: string
): string {
  const afterRound = CUP_SCHEDULE_AFTER_ROUND[stage] ?? 8;
  return addDaysIso(getRoundDateIso(afterRound, year, leagueName), 4);
}

export function getNextSeasonStartIso(
  season: Pick<SeasonState, 'year' | 'leagueName'>
): string {
  return addDaysIso(getRoundDateIso(1, season.year + 1, season.leagueName), -4);
}

type MatchSchedule = Pick<SeasonState,'pendingCupStage'|'year'|'currentRound'|'isFinished'>&{leagueName?:string};

export function getNextMatchDateIso(season: MatchSchedule): string | null {
  if (season.pendingCupStage) {
    return getCupStageDateIso(season.pendingCupStage, season.year, season.leagueName);
  }
  if (season.isFinished) return null;
  return getRoundDateIso(season.currentRound, season.year, season.leagueName);
}

export function isMatchDay(season: SeasonState): boolean {
  const nextIso = getNextMatchDateIso(season);
  if (!nextIso) return false;
  return season.currentDateIso >= nextIso;
}

export function getDaysUntilNextMatch(season: SeasonState): number {
  const nextIso = getNextMatchDateIso(season);
  if (!nextIso) return 0;
  return Math.max(0, diffDaysIso(season.currentDateIso, nextIso));
}

export interface CalendarDayMatch {
  id: string;
  dateIso: string;
  competition: string;
  label: string;
  round?: number;
  cupStage?: Exclude<CupStage, 'Encerrada'>;
  opponentId?: string;
  opponentName: string;
  stadium: string;
  venue: 'Casa' | 'Fora';
  played: boolean;
  isNext: boolean;
  scoreLabel?: string;
  result?: 'V' | 'E' | 'D';
}

/**
 * Mapeia TODAS as datas (YYYY-MM-DD) da temporada em que o clube do usuário
 * tem compromisso oficial (jogos já disputados + futuros, Brasileirão e Copa do Brasil).
 */
export function getFullSeasonCalendarEvents(
  season: SeasonState
): Record<string, CalendarDayMatch> {
  return calendarEvents(ensureSeasonExtras(season));
}

export function calendarEvents(safe: MatchSchedule & Pick<SeasonState,'fixtures'|'cup'|'userTeamId'>) {
  const map: Record<string, CalendarDayMatch> = {};
  const nextMatchIso = getNextMatchDateIso(safe);
  const leagueComp = isEuropeanLeague(safe.leagueName) ? (safe.leagueName ?? 'Brasileirão') : 'Brasileirão';
  const cupComp = safe.cup.name || nationalCupName(safe.leagueName);

  // 1. Todas as rodadas da liga
  for (const f of safe.fixtures) {
    if (f.homeTeamId !== safe.userTeamId && f.awayTeamId !== safe.userTeamId) {
      continue;
    }
    const isHome = f.homeTeamId === safe.userTeamId;
    const opp = getTeamById(isHome ? f.awayTeamId : f.homeTeamId);
    const host = getTeamById(f.homeTeamId);
    const dateIso = getRoundDateIso(f.round, safe.year, safe.leagueName);
    let scoreLabel: string | undefined;
    let result: 'V' | 'E' | 'D' | undefined;
    if (f.played) {
      const myG = (isHome ? f.homeGoals : f.awayGoals) ?? 0;
      const oppG = (isHome ? f.awayGoals : f.homeGoals) ?? 0;
      scoreLabel = `${myG}×${oppG}`;
      result = myG > oppG ? 'V' : myG < oppG ? 'D' : 'E';
    }
    map[dateIso] = {
      id: f.id,
      dateIso,
      competition: leagueComp,
      label: roundName(f.round),
      round: f.round,
      opponentId: opp.id,
      opponentName: opp.name,
      stadium: host.stadium ?? 'Estádio',
      venue: isHome ? 'Casa' : 'Fora',
      played: f.played,
      isNext: !safe.pendingCupStage && !f.played && dateIso === nextMatchIso,
      scoreLabel,
      result,
    };
  }

  // 2. Jogos da Copa Nacional (passados + futuros enquanto não eliminado)
  const stages = cupStages(safe.cup);
  for (const stage of stages) {
    if (!eligibleStage(safe.cup, safe.userTeamId, stage)) continue;
    const dateIso = getCupStageDateIso(stage, safe.year, safe.leagueName);
    const cupMatch = safe.cup.matches.find(
      (m) =>
        m.stage === stage &&
        (m.homeTeamId === safe.userTeamId || m.awayTeamId === safe.userTeamId)
    );
    if (cupMatch && cupMatch.homeTeamId && cupMatch.awayTeamId) {
      const isHome = cupMatch.homeTeamId === safe.userTeamId;
      const opp = getTeamById(isHome ? cupMatch.awayTeamId : cupMatch.homeTeamId);
      const host = getTeamById(cupMatch.homeTeamId);
      let scoreLabel: string | undefined;
      let result: 'V' | 'E' | 'D' | undefined;
      if (cupMatch.played) {
        const myG = (isHome ? cupMatch.homeGoals : cupMatch.awayGoals) ?? 0;
        const oppG = (isHome ? cupMatch.awayGoals : cupMatch.homeGoals) ?? 0;
        const penTxt = cupMatch.penalties
          ? ` (${isHome ? cupMatch.penalties.home : cupMatch.penalties.away}-${
              isHome ? cupMatch.penalties.away : cupMatch.penalties.home
            }p)`
          : '';
        scoreLabel = `${myG}×${oppG}${penTxt}`;
        result =
          myG > oppG ? 'V' : myG < oppG ? 'D' : 'E';
      }
      map[dateIso] = {
        id: cupMatch.id,
        dateIso,
        competition: cupComp,
        label: stage,
        cupStage: stage,
        opponentId: opp.id,
        opponentName: opp.name,
        stadium: host.stadium ?? 'Estádio',
        venue: isHome ? 'Casa' : 'Fora',
        played: cupMatch.played,
        isNext:
          safe.pendingCupStage === stage && !cupMatch.played && dateIso === nextMatchIso,
        scoreLabel,
        result,
      };
    } else if (!safe.cup.userEliminated && safe.cup.stage !== 'Encerrada') {
      if (stages.indexOf(stage) > stages.indexOf(safe.cup.stage)) {
        map[dateIso] = {
          id: `cal-cup-tbd-${stage}`,
          dateIso,
          competition: cupComp,
          label: stage,
          cupStage: stage,
          opponentName: 'A definir',
          stadium: 'A definir',
          venue: 'Casa',
          played: false,
          isNext: false,
        };
      }
    }
  }

  return map;
}

/**
 * Retorna os próximos compromissos intercalando liga e copa nacional!
 */
export function getInterleavedUpcomingSchedule(
  season: SeasonState,
  limit = 5,
  includeCurrent = false
): CalendarScheduleItem[] {
  const safe = ensureSeasonExtras(season);
  const items: CalendarScheduleItem[] = [];
  const leagueComp = isEuropeanLeague(safe.leagueName) ? safe.leagueName : 'Brasileirão';
  const cupComp = safe.cup.name || nationalCupName(safe.leagueName);

  // Quando includeCurrent = true (tela de Calendário), inclui o próximo jogo oficial no topo
  if (includeCurrent && !safe.isFinished) {
    if (safe.pendingCupStage) {
      const cupMatch = getUserCupMatch(safe.cup, safe.userTeamId);
      const isHome = cupMatch ? cupMatch.homeTeamId === safe.userTeamId : true;
      const oppId = cupMatch
        ? isHome
          ? cupMatch.awayTeamId
          : cupMatch.homeTeamId
        : undefined;
      const opp = oppId ? getTeamById(oppId) : undefined;
      const hostTeam = cupMatch ? getTeamById(cupMatch.homeTeamId) : getTeamById(safe.userTeamId);
      const cupDateIso = getCupStageDateIso(safe.pendingCupStage, safe.year, safe.leagueName);
      items.push({
        id: `cal-cup-now-${safe.pendingCupStage}`,
        competition: cupComp,
        label: safe.pendingCupStage,
        dateLabel: formatDateIsoShort(cupDateIso),
        dateIso: cupDateIso,
        cupStage: safe.pendingCupStage,
        opponentId: oppId,
        opponentName: opp?.name ?? 'A definir',
        stadium: hostTeam.stadium ?? 'Estádio',
        venue: isHome ? 'Casa' : 'Fora',
        restDays: getDaysUntilNextMatch(safe),
        isNext: true,
      });
    } else {
      const curFix = getCurrentUserFixture(safe);
      if (curFix) {
        const isHome = curFix.homeTeamId === safe.userTeamId;
        const opp = getTeamById(isHome ? curFix.awayTeamId : curFix.homeTeamId);
        const hostTeam = getTeamById(curFix.homeTeamId);
        const rDateIso = getRoundDateIso(curFix.round, safe.year, safe.leagueName);
        items.push({
          id: curFix.id,
          competition: leagueComp,
          label: roundName(curFix.round),
          dateLabel: formatDateIsoShort(rDateIso),
          dateIso: rDateIso,
          round: curFix.round,
          opponentId: opp.id,
          opponentName: opp.name,
          stadium: hostTeam.stadium ?? 'Estádio',
          venue: isHome ? 'Casa' : 'Fora',
          restDays: getDaysUntilNextMatch(safe),
          isNext: true,
        });
      }
    }
  }

  const startRound = safe.pendingCupStage
    ? safe.currentRound
    : safe.currentRound + 1;

  for (let r = startRound; r <= (safe.currentRound > 38 ? 40 : rounds(safe.leagueName)) && items.length < limit; r += 1) {
    const fix = safe.fixtures.find(
      (f) =>
        f.round === r &&
        (f.homeTeamId === safe.userTeamId || f.awayTeamId === safe.userTeamId)
    );
    if (fix) {
      const isHome = fix.homeTeamId === safe.userTeamId;
      const opp = getTeamById(isHome ? fix.awayTeamId : fix.homeTeamId);
      const hostTeam = getTeamById(fix.homeTeamId);
      const previous = getCupStageForRound(r-1,safe.cup);
      const prevWasCup = previous && eligibleStage(safe.cup,safe.userTeamId,previous) && !safe.cup.userEliminated;
      const rDateIso = getRoundDateIso(r, safe.year, safe.leagueName);
      items.push({
        id: fix.id,
        competition: leagueComp,
        label: roundName(r),
        dateLabel: formatDateIsoShort(rDateIso),
        dateIso: rDateIso,
        round: r,
        opponentId: opp.id,
        opponentName: opp.name,
        stadium: hostTeam.stadium ?? 'Estádio',
        venue: isHome ? 'Casa' : 'Fora',
        restDays: prevWasCup ? 5 : 9,
      });
    }

    // Intercala fase da Copa Nacional
    const cupStageAfter = getCupStageForRound(r, safe.cup);
    if (
      cupStageAfter && eligibleStage(safe.cup, safe.userTeamId, cupStageAfter) &&
      !safe.cup.userEliminated &&
      items.length < limit &&
      safe.cup.stage !== 'Encerrada'
    ) {
      const cupMatch = safe.cup.matches.find(
        (m) =>
          m.stage === cupStageAfter &&
          (m.homeTeamId === safe.userTeamId || m.awayTeamId === safe.userTeamId)
      );
      const isHome = cupMatch ? cupMatch.homeTeamId === safe.userTeamId : true;
      const oppId = cupMatch
        ? isHome
          ? cupMatch.awayTeamId
          : cupMatch.homeTeamId
        : undefined;
      const oppName = oppId ? getTeamById(oppId).name : 'A definir';
      const hostTeam = cupMatch ? getTeamById(cupMatch.homeTeamId) : undefined;
      const cupDateIso = getCupStageDateIso(cupStageAfter, safe.year, safe.leagueName);
      items.push({
        id: `cal-cup-${cupStageAfter}`,
        competition: cupComp,
        label: cupStageAfter,
        dateLabel: formatDateIsoShort(cupDateIso),
        dateIso: cupDateIso,
        cupStage: cupStageAfter,
        opponentId: oppId,
        opponentName: oppName,
        stadium: hostTeam?.stadium ?? 'A definir',
        venue: isHome ? 'Casa' : 'Fora',
        restDays: 4,
      });
    }
  }

  return items;
}

export function getRoundDateLabel(round: number, year: number, leagueName?: string): string {
  const start = getSeasonDateForRound(round, year, leagueName);
  const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const days = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
  return `${days[start.getDay()]} ${String(start.getDate()).padStart(2, '0')} ${months[start.getMonth()]} ${start.getFullYear()}`;
}

export function getRoundShortDate(round: number, year: number, leagueName?: string): string {
  const start = getSeasonDateForRound(round, year, leagueName);
  const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  return `${String(start.getDate()).padStart(2, '0')} ${months[start.getMonth()]}`;
}

export function getCurrentUserFixture(season: SeasonState): Fixture | undefined {
  return season.fixtures.find(
    (f) =>
      f.round === season.currentRound &&
      (f.homeTeamId === season.userTeamId || f.awayTeamId === season.userTeamId)
  );
}

export function getUpcomingUserFixtures(
  season: SeasonState,
  limit = 4
): Fixture[] {
  return season.fixtures
    .filter(
      (f) =>
        f.round > season.currentRound &&
        (f.homeTeamId === season.userTeamId || f.awayTeamId === season.userTeamId)
    )
    .slice(0, limit);
}

function applyMatchToStandings(
  map: Map<string, StandingEntry>,
  homeId: string,
  awayId: string,
  homeGoals: number,
  awayGoals: number
): void {
  const h = map.get(homeId);
  const a = map.get(awayId);
  if (!h || !a) return;

  h.played += 1;
  a.played += 1;
  h.gf += homeGoals;
  h.ga += awayGoals;
  h.gd = h.gf - h.ga;

  a.gf += awayGoals;
  a.ga += homeGoals;
  a.gd = a.gf - a.ga;

  if (homeGoals > awayGoals) {
    h.won += 1;
    h.points += 3;
    a.lost += 1;
  } else if (awayGoals > homeGoals) {
    a.won += 1;
    a.points += 3;
    h.lost += 1;
  } else {
    h.drawn += 1;
    h.points += 1;
    a.drawn += 1;
    a.points += 1;
  }
}

function ensurePlayerStat(
  statsMap: Record<string, PlayerSeasonStat>,
  playerId: string,
  playerName: string,
  club: Team
): PlayerSeasonStat {
  if (!statsMap[playerId]) {
    statsMap[playerId] = {
      playerId,
      playerName,
      clubId: club.id,
      clubShort: club.shortName,
      goals: 0,
      assists: 0,
      matches: 0,
      yellowCards: 0,
      redCards: 0,
      cleanSheets: 0,
    };
  }
  statsMap[playerId].clubId = club.id;
  statsMap[playerId].clubShort = club.shortName;
  return statsMap[playerId];
}

type MatchRating = { playerId: string; playerName: string; rating: number };

function addRatings(stats: Record<string, PlayerSeasonStat>, ratings: MatchRating[]) {
  for (const r of ratings) {
    const st = stats[r.playerId];
    if (!st) continue;
    st.ratingSum = (st.ratingSum ?? 0) + r.rating;
    st.ratingCount = (st.ratingCount ?? 0) + 1;
  }
}

function accumulateEventsStats(
  statsMap: Record<string, PlayerSeasonStat>,
  matchState: MatchState,
  homeTeam: Team,
  awayTeam: Team
): void {
  for (const side of ['home', 'away'] as const) {
    const club = side === 'home' ? homeTeam : awayTeam;
    const conceded = side === 'home' ? matchState.score.away : matchState.score.home;
    const seen = new Set<string>();
    for (const p of matchState.participants?.[side] ?? []) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const st = ensurePlayerStat(statsMap, p.id, p.name, club);
      st.matches = (st.matches ?? 0) + 1;
      if (p.isGoalkeeper && conceded === 0) st.cleanSheets = (st.cleanSheets ?? 0) + 1;
    }
  }

  for (const ev of matchState.events) {
    const club = ev.side === 'home' ? homeTeam : awayTeam;

    if (ev.type === 'goal') {
      if (ev.playerId && ev.playerName) {
        const st = ensurePlayerStat(statsMap, ev.playerId, ev.playerName, club);
        st.goals += 1;
      }
      if (ev.assistPlayerId && ev.assistPlayerName) {
        const st = ensurePlayerStat(
          statsMap,
          ev.assistPlayerId,
          ev.assistPlayerName,
          club
        );
        st.assists += 1;
      }
    } else if (ev.type === 'yellow_card' && ev.playerId && ev.playerName) {
      const st = ensurePlayerStat(statsMap, ev.playerId, ev.playerName, club);
      st.yellowCards = (st.yellowCards ?? 0) + 1;
    } else if (
      (ev.type === 'red_card' || ev.type === 'second_yellow') &&
      ev.playerId &&
      ev.playerName
    ) {
      const st = ensurePlayerStat(statsMap, ev.playerId, ev.playerName, club);
      if (ev.type === 'second_yellow') st.yellowCards = (st.yellowCards ?? 0) + 1;
      st.redCards = (st.redCards ?? 0) + 1;
    }
  }
}

// Uma suspensão é cumprida no próximo compromisso oficial, inclusive na Copa.
function disciplineAfterMatch(season: SeasonState, state: MatchState, homeId: string) {
  const side = homeId === season.userTeamId ? 'home' : 'away';
  const userYellowCards = { ...season.userYellowCards };
  const suspended = new Set<string>();
  for (const ev of state.events) {
    if (ev.side !== side || !ev.playerId) continue;
    if (ev.type === 'red_card' || ev.type === 'second_yellow') {
      suspended.add(ev.playerId);
    } else if (ev.type === 'yellow_card') {
      const count = (userYellowCards[ev.playerId] ?? 0) + 1;
      userYellowCards[ev.playerId] = count % 3;
      if (count >= 3) suspended.add(ev.playerId);
    }
  }
  return { userYellowCards, userSuspendedIds: [...suspended] };
}

function availabilityNews(s:SeasonState, injuries:SeasonState['userInjuries'], hurt:string[]=[],
  suspended:string[]=[],date=s.currentDateIso):NewsItem[] {
  const notices:NewsItem[]=[];
  const roster=s.clubRosters[s.userTeamId]??[];
  const players=roster.filter(p=>hurt.includes(p.id)&&injuries[p.id]);
  const banned=roster.filter(p=>suspended.includes(p.id));
  const round=s.currentRound;
  if (players.length) notices.push({
    id:'dm-'+date+'-'+players[0].id,category:'injury',round,date,
    ...buildInjuryStory(
      players.map(p=>({name:p.name,position:p.position,reason:injuries[p.id].reason,roundsLeft:injuries[p.id].roundsLeft})),
      s.userTeamId
    ),
  });
  if (banned.length) notices.push({
    id:'susp-'+date+'-'+banned[0].id,category:'suspension',round,date,
    ...buildSuspensionStory(
      banned.map(p=>({name:p.name,position:p.position})),
      s.userTeamId
    ),
  });
  return notices;
}

/**
 * Conclui a rodada atual:
 * 1. Registra o placar e estatísticas da partida do usuário
 * 2. Simula os outros 9 jogos da rodada com os elencos reais do database.json
 * 3. Atualiza classificação, forma recente, artilharia, assistências e suspensões
 * 4. Avança para a próxima rodada (até a 38ª)
 */
export function completeCurrentRound(
  season: SeasonState,
  userMatchState: MatchState,
  finalStamina?: Record<string, number>,
  newInjuredIds?: string[],
  matchRatings?: MatchRating[]
): SeasonState {
  return finishTask(roundSteps(season,userMatchState,finalStamina,newInjuredIds,matchRatings));
}

function* roundSteps(
  season: SeasonState,
  userMatchState: MatchState,
  finalStamina?: Record<string, number>,
  newInjuredIds?: string[],
  matchRatings?: MatchRating[]
): SimulationTask<SeasonState> {
  season = ensureSeasonExtras(season);
  const round = season.currentRound;
  if (round > 38) return finishPlayoffLeg(season, userMatchState, finalStamina, newInjuredIds, matchRatings);
  const nextFixtures = season.fixtures.map(f => f.round === round ? { ...f } : f);
  const standingsMap = new Map<string, StandingEntry>(
    season.standings.map((s) => [s.clubId, { ...s }])
  );
  const maxRound=rounds(season.leagueName);
  const userInEurope = isEuropeanLeague(season.leagueName);
  const due:Fixture[]=[];
  const otherFixtures = userInEurope
    ? season.otherFixtures
    : season.otherFixtures.map((f) => {
        if (f.round !== round || f.played) return f;
        const game = { ...f };
        due.push(game);
        return game;
      });
  const parallel: Record<string, LeagueData> = season.parallel ?? {};
  if (!userInEurope) {
    for (const row of season.otherStandings) standingsMap.set(row.clubId, { ...row });
  }
  function countCards(f: Fixture, state: MatchState) {
    for (const side of ['home','away'] as const) {
      const row = standingsMap.get(side === 'home' ? f.homeTeamId : f.awayTeamId)!;
      row.redCards = (row.redCards ?? 0) + (state.stats?.[side]?.redCards ?? 0);
      row.yellowCards = (row.yellowCards ?? 0) + (state.stats?.[side]?.yellowCards ?? 0);
    }
  }
  const nextPlayerStats: Record<string, PlayerSeasonStat> = {};
  for (const [k, v] of Object.entries(season.playerStats)) {
    nextPlayerStats[k] = { ...v };
  }

  const roundResults: Fixture[] = [];
  let nextRecentForm = [...season.userRecentForm];
  let discipline: Partial<ReturnType<typeof disciplineAfterMatch>> = {};
  const safeBase = ensureSeasonExtras(season);
  const activeLoans=[...safeBase.activeLoans];
  const allPlayedStamina: Record<string, number> = { ...(finalStamina ?? {}) };

  for (const fix of [...nextFixtures.filter(f=>f.round===round&&!f.played),...due.sort((a,b)=>a.round-b.round)]) {

    yield;
    const homeTeam = getTeamById(fix.homeTeamId);
    const awayTeam = getTeamById(fix.awayTeamId);
    const isUserMatch =
      fix.homeTeamId === season.userTeamId ||
      fix.awayTeamId === season.userTeamId;

    if (isUserMatch) {
      const userIsHome = fix.homeTeamId === season.userTeamId;
      trackLoans(safeBase,activeLoans,userMatchState,homeTeam.id,awayTeam.id);
      countCards(fix, userMatchState);
      const homeGoals = userMatchState.score.home;
      const awayGoals = userMatchState.score.away;

      fix.played = true;
      fix.homeGoals = homeGoals;
      fix.awayGoals = awayGoals;

      applyMatchToStandings(
        standingsMap,
        fix.homeTeamId,
        fix.awayTeamId,
        homeGoals,
        awayGoals
      );

      accumulateEventsStats(
        nextPlayerStats,
        userMatchState,
        homeTeam,
        awayTeam
      );

      // Forma recente do usuário
      const userGoals = userIsHome ? homeGoals : awayGoals;
      const oppGoals = userIsHome ? awayGoals : homeGoals;
      const oppTeam = userIsHome ? awayTeam : homeTeam;
      const result: 'V' | 'E' | 'D' =
        userGoals > oppGoals ? 'V' : userGoals < oppGoals ? 'D' : 'E';
      nextRecentForm.push({
        id: `rf-${round}`,
        round,
        opponentShort: oppTeam.shortName,
        result,
        score: `${userGoals}-${oppGoals}`,
      });
      if (nextRecentForm.length > 5) {
        nextRecentForm = nextRecentForm.slice(-5);
      }

      // Acumula notas reais da partida (para Nota Média na tela de Elenco)
      const userTeamObj = getTeamById(season.userTeamId);
      if (matchRatings && matchRatings.length > 0) {
        addRatings(nextPlayerStats, matchRatings);
      } else if (finalStamina) {
        const userRosterNow = season.clubRosters[season.userTeamId] ?? [];
        const winBonus = result === 'V' ? 0.45 : result === 'D' ? -0.4 : 0.05;
        for (const pid of Object.keys(finalStamina)) {
          const p = userRosterNow.find((x) => x.id === pid);
          if (!p) continue;
          const st = ensurePlayerStat(nextPlayerStats, p.id, p.name, userTeamObj);
          const simRating = Math.max(
            4.8,
            Math.min(9.5, 6.5 + winBonus + (Math.random() - 0.45) * 1.1)
          );
          st.ratingSum = (st.ratingSum ?? 0) + Math.round(simRating * 10) / 10;
          st.ratingCount = (st.ratingCount ?? 0) + 1;
        }
      }

      discipline = disciplineAfterMatch(safeBase, userMatchState, homeTeam.id);
      roundResults.push({ ...fix });
    } else {
      // Simula os outros 9 jogos da rodada usando os elencos dinâmicos (season.clubRosters) + cansaço acumulado!
      const homeInput = createDynamicClubInput(homeTeam, safeBase,awayTeam.id);
      const awayInput = createDynamicClubInput(awayTeam, safeBase,homeTeam.id);
      const sim = simulateFullMatch(homeInput, awayInput);
      trackLoans(safeBase,activeLoans,sim,homeTeam.id,awayTeam.id);
      countCards(fix, sim);

      // Acumula cansaço real nos 22 titulares da IA que atuaram nesta rodada
      for (const p of [...homeInput.starters, ...awayInput.starters]) {
        const prev = safeBase.playerCondition[p.id] ?? 100;
        allPlayedStamina[p.id] = Math.max(
          35,
          Math.round(prev - (p.isGoalkeeper ? 8 : 25 + Math.random() * 14))
        );
      }

      fix.played = true;
      fix.homeGoals = sim.score.home;
      fix.awayGoals = sim.score.away;

      applyMatchToStandings(
        standingsMap,
        fix.homeTeamId,
        fix.awayTeamId,
        sim.score.home,
        sim.score.away
      );
      accumulateEventsStats(
        nextPlayerStats,
        sim,
        homeTeam,
        awayTeam
      );
      roundResults.push({ ...fix });
    }
  }

  const isFinished=round>=maxRound;
  const safeSeason = {...safeBase,activeLoans};
  const sortedStandings = sortStandings(season.standings.map(r => standingsMap.get(r.clubId)!), nextFixtures);
  const otherStandings = userInEurope
    ? season.otherStandings
    : sortStandings(season.otherStandings.map(r => standingsMap.get(r.clubId)!), otherFixtures);

  // Não há premiação por vitória de rodada no Brasileirão:
  // a premiação da liga vem apenas no encerramento (38ª rodada) conforme a posição final!
  let endSeasonPrize = 0;
  if (isFinished) {
    const finalPos =
      sortedStandings.findIndex((s) => s.clubId === season.userTeamId) + 1;
    if (finalPos >= 1 && finalPos <= 16) {
      endSeasonPrize = Math.max(14, 50 - (finalPos - 1) * 2.2) * (season.leagueName === 'Série B' ? 0.35 : 1);
    }
  }

  // Evolução/declínio de treino semanal no elenco do usuário (escala com o nível do CT!)
  const userRoster = safeSeason.clubRosters[season.userTeamId] ?? [];
  const userCtLevel =
    safeSeason.clubFacilities[season.userTeamId]?.trainingCenter ?? 2;
  const { nextRoster, logs } = applyRoundTraining(
    loanTraining(safeSeason,season.userTeamId,userRoster),
    safeSeason.trainingFocus,
    round,
    safeSeason.trainingIntensity,
    userCtLevel
  );

  const nextClubRosters: Record<string, RosterPlayer[]> = {
    ...safeSeason.clubRosters,
    [season.userTeamId]: nextRoster.map(p=>{
      if(!p.contract || (!safeSeason.userInjuries[p.id] && !safeSeason.userSuspendedIds.includes(p.id))) return p;
      return {...p,contract:{...p.contract,missedRounds:(p.contract.missedRounds??0)+1}};
    }),
  };
  // Outros clubes também evoluem/declinam normalmente (usando potencial fixo inicial + nível do CT de cada clube!)
  for (const [cid, otherRoster] of Object.entries(safeSeason.clubRosters)) {
    if (cid === season.userTeamId) continue;
    const otherCt = safeSeason.clubFacilities[cid]?.trainingCenter ?? 2;
    const { nextRoster: updatedOther } = applyRoundTraining(
      loanTraining(safeSeason,cid,otherRoster),
      'Equilibrado',
      round,
      'Moderado',
      otherCt
    );
    nextClubRosters[cid] = updatedOther;
  }
  const nextTrainingLogs = [...logs, ...safeSeason.trainingLogs].slice(0, 25);

  // Verifica se há fase da Copa do Brasil intercalada logo após esta rodada (R8, R16, R24, R32)
  const triggeredCupStage = getCupStageForRound(round, safeSeason.cup);
  const pendingCupStage = triggeredCupStage === safeSeason.cup.stage &&
    !safeSeason.cup.userEliminated && getUserCupMatch(safeSeason.cup, season.userTeamId)
    ? triggeredCupStage : null;
  const nextCondition = recoverOvernight(safeSeason, allPlayedStamina);

  // Departamento Médico (decrementa lesionados antigos + adiciona novos lesionados)
  const nextInjuries = updateMedicalDept(safeSeason.userInjuries, newInjuredIds);

  // Atualiza Confiança da Diretoria e Moral do Elenco conforme resultado e meta
  const lastResult = nextRecentForm[nextRecentForm.length - 1]?.result;
  const currentPos =
    sortedStandings.findIndex((s) => s.clubId === season.userTeamId) + 1;
  const onTarget = currentPos > 0 && currentPos <= safeSeason.seasonObjective.targetMaxPos;

  let confDelta = onTarget ? 1 : currentPos > safeSeason.seasonObjective.targetMaxPos + 4 ? -3 : -1;
  if (lastResult === 'V') confDelta += 4;
  else if (lastResult === 'D') confDelta -= 5;

  const nextConfidence = Math.max(10, Math.min(100, safeSeason.boardConfidence + confDelta));

  // Gera manchetes automáticas da rodada
  const newNews: NewsItem[] = [];
  const lastEntry = nextRecentForm[nextRecentForm.length - 1];
  if (lastEntry && lastEntry.round===round) {
    const table=sortedStandings[currentPos-1];
    const goals=userMatchState.events.filter(e=>e.type==='goal'&&e.playerName)
      .map(e=>e.playerName+(e.displayMinute?' '+e.displayMinute:''));
    const userFix = nextFixtures.find(f => f.round === round && (f.homeTeamId === season.userTeamId || f.awayTeamId === season.userTeamId));
    const userIsHome = userFix ? userFix.homeTeamId === season.userTeamId : true;
    const oppId = userFix ? (userIsHome ? userFix.awayTeamId : userFix.homeTeamId) : undefined;
    const oppTeam = oppId ? getTeamById(oppId) : undefined;
    const userGoals = userIsHome ? userMatchState.score.home : userMatchState.score.away;
    const oppGoals = userIsHome ? userMatchState.score.away : userMatchState.score.home;
    const userTeamName = getTeamById(season.userTeamId).name;
    newNews.push({
      id: `news-r${round}-res-${Date.now()}`,
      round,
      category: 'match',
      ...buildMatchStory({
        userTeamName,
        userTeamId: season.userTeamId,
        opponentName: oppTeam?.name ?? lastEntry.opponentShort,
        opponentShort: lastEntry.opponentShort,
        opponentId: oppId,
        isHome: userIsHome,
        result: lastEntry.result,
        score: lastEntry.score,
        userGoals,
        oppGoals,
        round,
        leagueName: safeSeason.leagueName,
        points: table?.points,
        position: currentPos,
        goalScorers: goals,
      }),
    });
  }

  // Giro da rodada: destaca o principal outro jogo da liga nesta rodada
  const posByClub = new Map(sortedStandings.map((s, idx) => [s.clubId, idx + 1]));
  const otherRoundGames = nextFixtures.filter(
    f => f.round === round && f.played && f.homeTeamId !== season.userTeamId && f.awayTeamId !== season.userTeamId
  );
  if (otherRoundGames.length > 0) {
    const scoreGame = (f: Fixture) => {
      const hg = f.homeGoals ?? 0;
      const ag = f.awayGoals ?? 0;
      const hp = posByClub.get(f.homeTeamId) ?? 10;
      const ap = posByClub.get(f.awayTeamId) ?? 10;
      const diff = Math.abs(hg - ag);
      return (diff >= 3 ? 25 : 0) + (hp <= 6 && ap <= 6 ? 20 : 0) + (hg + ag) * 2 + (hp <= 3 || ap <= 3 ? 6 : 0);
    };
    const best = otherRoundGames.reduce((top, cur) => (scoreGame(cur) > scoreGame(top) ? cur : top));
    newNews.push({
      id: `news-r${round}-spot-${best.homeTeamId}-${best.awayTeamId}`,
      round,
      category: 'match',
      ...buildRoundSpotlightStory({
        homeName: getTeamById(best.homeTeamId).name,
        homeId: best.homeTeamId,
        awayName: getTeamById(best.awayTeamId).name,
        awayId: best.awayTeamId,
        homeGoals: best.homeGoals ?? 0,
        awayGoals: best.awayGoals ?? 0,
        homePos: posByClub.get(best.homeTeamId) ?? 10,
        awayPos: posByClub.get(best.awayTeamId) ?? 10,
        round,
        leagueName: safeSeason.leagueName,
      }),
    });
  }

  // Sequência quente (3, 5, 7... vitórias) ou jejum preocupante (3, 5, 7... sem vencer)
  if (nextRecentForm.length >= 3) {
    let winStreak = 0;
    for (let i = nextRecentForm.length - 1; i >= 0 && nextRecentForm[i].result === 'V'; i--) winStreak++;
    let coldStreak = 0;
    for (let i = nextRecentForm.length - 1; i >= 0 && nextRecentForm[i].result !== 'V'; i--) coldStreak++;
    if (winStreak >= 3 && winStreak % 2 === 1) {
      newNews.push({
        id: `news-r${round}-hot-${winStreak}`,
        round,
        category: 'match',
        ...buildStreakStory({
          clubName: getTeamById(season.userTeamId).name,
          clubId: season.userTeamId,
          kind: 'hot',
          count: winStreak,
          position: currentPos,
          leagueName: safeSeason.leagueName,
          round,
        }),
      });
    } else if (coldStreak >= 3 && coldStreak % 2 === 1) {
      newNews.push({
        id: `news-r${round}-cold-${coldStreak}`,
        round,
        category: 'match',
        ...buildStreakStory({
          clubName: getTeamById(season.userTeamId).name,
          clubId: season.userTeamId,
          kind: 'cold',
          count: coldStreak,
          position: currentPos,
          leagueName: safeSeason.leagueName,
          round,
        }),
      });
    }
  }

  // Corrida pela artilharia a cada 4 rodadas
  if (round >= 4 && round % 4 === 0) {
    const leagueIds = new Set(sortedStandings.map(s => s.clubId));
    const scorers = Object.values(nextPlayerStats)
      .filter(p => leagueIds.has(p.clubId) && p.goals > 0)
      .sort((a, b) => b.goals - a.goals || (a.matches ?? 0) - (b.matches ?? 0));
    const leader = scorers[0];
    if (leader && leader.goals >= 3) {
      const second = scorers[1];
      newNews.push({
        id: `news-r${round}-scorer-${leader.playerId}`,
        round,
        category: 'match',
        ...buildTopScorerStory({
          playerName: leader.playerName,
          clubName: getTeamById(leader.clubId).name,
          clubId: leader.clubId,
          goals: leader.goals,
          matches: leader.matches ?? round,
          runnerUpName: second?.playerName,
          runnerUpGoals: second?.goals,
          leagueName: safeSeason.leagueName,
          round,
        }),
      });
    }
  }
  newNews.push(...availabilityNews(safeSeason,nextInjuries,newInjuredIds,discipline.userSuspendedIds));
  if (logs.length > 0) {
    const topLog = logs[0];
    newNews.push({
      id: `news-r${round}-tr-${Date.now()}`,
      round,
      category: 'training',
      ...buildTrainingStory(topLog.playerName, topLog.change, topLog.detail, season.userTeamId),
    });
  }
  if (pendingCupStage) {
    const upcomingCupMatch = getUserCupMatch(safeSeason.cup, season.userTeamId);
    const cupOppId = upcomingCupMatch
      ? (upcomingCupMatch.homeTeamId === season.userTeamId ? upcomingCupMatch.awayTeamId : upcomingCupMatch.homeTeamId)
      : undefined;
    newNews.push({
      id: `news-r${round}-cup-${Date.now()}`,
      round,
      category: 'cup',
      ...buildCupPreviewStory(
        pendingCupStage,
        isFirstLeg(pendingCupStage),
        season.userTeamId,
        cupOppId,
        cupOppId ? getTeamById(cupOppId).name : undefined,
        safeSeason.cup.name || nationalCupName(safeSeason.leagueName)
      ),
    });
  }

  // Definições matemáticas na reta final (título antecipado, acesso direto, rebaixamento)
  const remainingRounds = Math.max(0, maxRound - round);
  if (round >= 28 && remainingRounds > 0 && sortedStandings.length >= 20) {
    const maxGain = remainingRounds * 3;
    const leader = sortedStandings[0];
    const runnerUp = sortedStandings[1];
    if (leader && runnerUp && leader.points > runnerUp.points + maxGain) {
      const id = `news-clinch-title-${safeSeason.year}-${leader.clubId}`;
      if (!safeSeason.newsFeed.some((n) => n.id === id)) {
        newNews.push({
          id,
          round,
          category: 'match',
          ...buildClinchStory({
            kind: 'title',
            clubName: leader.clubName,
            clubId: leader.clubId,
            leagueName: safeSeason.leagueName,
            round,
            points: leader.points,
          }),
        });
      }
    }
    if (safeSeason.leagueName === 'Série B') {
      const third = sortedStandings[2];
      for (const top of sortedStandings.slice(0, 2)) {
        if (third && top.points > third.points + maxGain) {
          const id = `news-clinch-promo-${safeSeason.year}-${top.clubId}`;
          if (!safeSeason.newsFeed.some((n) => n.id === id)) {
            newNews.push({
              id,
              round,
              category: 'match',
              ...buildClinchStory({
                kind: 'promotion',
                clubName: top.clubName,
                clubId: top.clubId,
                leagueName: safeSeason.leagueName,
                round,
                points: top.points,
              }),
            });
          }
        }
      }
    } else if(season.leagueName==='Série A') {
      const safeClub = sortedStandings[15];
      for (const bottom of sortedStandings.slice(16, 20)) {
        if (safeClub && bottom.points + maxGain < safeClub.points) {
          const id = `news-clinch-releg-${safeSeason.year}-${bottom.clubId}`;
          if (!safeSeason.newsFeed.some((n) => n.id === id)) {
            newNews.push({
              id,
              round,
              category: 'match',
              ...buildClinchStory({
                kind: 'relegation',
                clubName: bottom.clubName,
                clubId: bottom.clubId,
                leagueName: safeSeason.leagueName,
                round,
                points: bottom.points,
              }),
            });
          }
        }
      }
    }
  }

  // Clima pré-jogo: clássico ou confronto direto no G4 na próxima rodada
  if (!isFinished && !pendingCupStage && round < maxRound) {
    const nextFix = nextFixtures.find(
      (f) => f.round === round + 1 && (f.homeTeamId === season.userTeamId || f.awayTeamId === season.userTeamId)
    );
    if (nextFix) {
      const derby = getDerbyName(nextFix.homeTeamId, nextFix.awayTeamId);
      const hp = posByClub.get(nextFix.homeTeamId) ?? 10;
      const ap = posByClub.get(nextFix.awayTeamId) ?? 10;
      const isTopDuel = round >= 6 && hp <= 4 && ap <= 4;
      if (derby || isTopDuel) {
        newNews.push({
          id: `news-r${round + 1}-prev-${nextFix.homeTeamId}-${nextFix.awayTeamId}`,
          round: round + 1,
          category: 'match',
          ...buildDerbyPreviewStory({
            derbyName: derby,
            homeName: getTeamById(nextFix.homeTeamId).name,
            homeId: nextFix.homeTeamId,
            awayName: getTeamById(nextFix.awayTeamId).name,
            awayId: nextFix.awayTeamId,
            homePos: hp,
            awayPos: ap,
            round: round + 1,
            leagueName: safeSeason.leagueName,
          }),
        });
      }
    }
  }

  // 3. Processa parcelas de compras/vendas vencidas nesta rodada
  const nextRoundNum = isFinished ? maxRound : round + 1;
  let installmentBudgetDelta = 0;
  const nextInstallments: InstallmentRecord[] = [];
  for (const inst of safeSeason.installments) {
    if (inst.nextDueRound <= nextRoundNum) {
      installmentBudgetDelta +=
        inst.type === 'receive'
          ? inst.amountPerInstallment
          : -inst.amountPerInstallment;
      const rem = inst.remainingCount - 1;
      if (rem > 0) {
        nextInstallments.push({
          ...inst,
          remainingCount: rem,
          nextDueRound: nextRoundNum + 6,
        });
      }
    } else {
      nextInstallments.push(inst);
    }
  }

  yield;
  // 4. Janela de transferências (por DATA real!): propostas da IA + mercado IA x IA
  const nextDateIso = addDaysIso(getRoundDateIso(round, safeSeason.year, safeSeason.leagueName), 1);
  const windowNext = getTransferWindowStatus(nextRoundNum, safeSeason.year, nextDateIso, safeSeason.leagueName);
  const borrowedIds = new Set(safeSeason.activeLoans.map(l => l.playerId));
  let nextIncomingOffers = safeSeason.incomingOffers.filter(o => !!o.loanTerms||!borrowedIds.has(o.playerId));
  let finalRosters = nextClubRosters;
  let nextTransfers = safeSeason.transfers;
  let aiBudgets = safeSeason.aiBudgets;

  if (windowNext.isOpen && !isFinished) {
    const form = performanceScores(nextPlayerStats);
    for (const [id, value] of Object.entries(safeSeason.previousForm ?? {})) {
      form[id] = Math.max(form[id] ?? 0, value * (round < 10 ? 0.9 : 0.4));
    }
    const held:Record<string,number>={};
    const available={...aiBudgets},wageLimits={...safeSeason.wages.limits};
    for(const id of Object.keys(available)){
      held[id]=futureCash(safeSeason,id);available[id]-=held[id];wageLimits[id]-=wageAdjustment(safeSeason,id);
    }
    for(const race of Object.values(safeSeason.competitions??{}))for(const bid of race.bids){
      const cost=bid.fee+bid.terms.bonus/1e6;
      held[bid.buyer]=(held[bid.buyer]??0)+cost;
      available[bid.buyer]-=cost;
      wageLimits[bid.buyer]-=bid.terms.salary;
    }
    const signedHere=new Set(safeSeason.transfers.filter(t=>t.buyerId===season.userTeamId).map(t=>t.playerId));
    const cooldown=addDaysIso(nextDateIso,-21);
    const recent=new Set((safeSeason.proposalHistory??[]).filter(e=>e.date>=cooldown&&e.action==='Recebida').map(e=>e.clubId+'/'+e.playerId));
    const exchange=aiExchangePlanner({...safeSeason,currentDateIso:nextDateIso});
    const generate = (rivalFor?:string)=>maybeGenerateIncomingOffer({
      exchange,
      rivalFor,date:nextDateIso,
      assess:(p,buyer)=>recent.has(buyer+'/'+p.id)||signedHere.has(p.id)?0:saleInterest(safeSeason,p,buyer).interest,
      wageLimits,
      form,
      round: nextRoundNum,
      userTeamId: season.userTeamId,
      userRoster: nextRoster.filter(p => !inExchange(safeSeason,p.id)&&!borrowedIds.has(p.id)&&!safeSeason.loanListedIds?.includes(p.id)),

      transferListedIds: safeSeason.transferListedIds,
      loanListedIds: [],
      allTeams: WORLD,
      existingOffers: nextIncomingOffers,
      clubRosters: finalRosters,
      budgets: available,
    });
    const first=generate();
    for(let i=0;i<2;i++){
      const newOffer=i===0?first:first&&!first.isLoan&&!first.clause&&Math.random()<.35?generate(first.playerId):null;
      if(!newOffer)break;
      if(!newOffer.isLoan)newOffer.expiresOn=saleDeadline(nextDateIso, false, safeSeason.leagueName);
      nextIncomingOffers = [newOffer, ...nextIncomingOffers];
      const interest=saleInterest(safeSeason,nextRoster.find(p=>p.id===newOffer.playerId)!,newOffer.fromClubId);
      newNews.unshift({
        offerId:newOffer.id,
        id: `news-r${round}-offer-${newOffer.id}`,
        round,
        category: 'market',
        ...buildIncomingOfferStory({
          fromClubName: newOffer.fromClubName,
          fromClubId: newOffer.fromClubId,
          userTeamId: season.userTeamId,
          playerName: newOffer.playerName,
          position: newOffer.playerPos,
          ovr: newOffer.playerOvr,
          amount: newOffer.amount,
          installments: newOffer.installments,
          isLoan: newOffer.isLoan,
          round,
        }),
      });
      if(!newOffer.isLoan){
        if(newOffer.exchanges?.length){
          const names=newOffer.exchanges.map(x=>x.name).join(' e ');
          newNews[0].title=newOffer.fromClubName+' oferece '+names+' e dinheiro por '+newOffer.playerName;
          newNews[0].body+=' A proposta também inclui '+names+'.';
        }
        if(newOffer.clause)newNews[0].title=newOffer.fromClubName+' aciona a multa de '+newOffer.playerName;
        newNews[0].body+='\n\nInteresse do atleta · '+interest.label+'. '+(newOffer.clause?'O jogador decide se aceita o contrato.':'');
      }
    }

    const aiMarket = simulateAiToAiTransfers({
      protectedIds:new Set([...Object.keys(safeSeason.competitions??{}),...Object.keys(safeSeason.negotiations??{})]),
      date: nextDateIso, wageLimits,exchange,matches:id=>nextPlayerStats[id]?.matches??0,
      form, history: safeSeason.transfers, previousSeller: safeSeason.previousSeller,
      pendingOffers: nextIncomingOffers,
      budgets: available,
      round: nextRoundNum,
      userTeamId: season.userTeamId,
      clubRosters: finalRosters,
      allTeams: WORLD,
    });
    for(const tr of aiMarket.newTransfers)if(tr.resaleIncome){
      installmentBudgetDelta+=tr.resaleIncome;
      newNews.push({id:'share-'+tr.id,round,category:'market',marketTab:'historico',title:'Repasse por '+tr.playerName,body:'O clube recebeu R$ '+tr.resaleIncome.toFixed(2).replace('.',',')+' milhões pela revenda.'});
    }
    aiBudgets = aiMarket.budgets;
    for(const [buyer,cash] of Object.entries(held))aiBudgets[buyer]=Math.round((aiBudgets[buyer]+cash)*1e6)/1e6;
    finalRosters = aiMarket.nextRosters;
    if (aiMarket.newTransfers.length > 0) {
      nextTransfers = [...aiMarket.newTransfers, ...nextTransfers];
      const topDeals = [...aiMarket.newTransfers]
        .filter(t => t.buyerId && t.sellerId&&!t.exchangeFor)
        .sort((a, b) => b.fee - a.fee)
        .filter((tr,index)=>index<2||safeSeason.interestIds.includes(tr.playerId!));
      for (const deal of topDeals) {
        const movedPlayer = finalRosters[deal.buyerId!]?.find(p => p.id === deal.playerId);
        newNews.push({
          id:'news-'+deal.id,round,category:'market',marketTab:'historico',
          watchId:safeSeason.interestIds.includes(deal.playerId!)?deal.playerId:undefined,
          ...buildTransferStory({
            kind: 'ai_transfer',
            playerName: deal.playerName,
            position: deal.position,
            age: movedPlayer?.age,
            ovr: deal.ovr,
            buyerName: getTeamById(deal.buyerId!).name,
            buyerId: deal.buyerId,
            sellerName: getTeamById(deal.sellerId!).name,
            sellerId: deal.sellerId,
            fee: deal.fee,
            round,
          }),
        });
        if(deal.exchangeNames?.length)newNews[newNews.length-1].body+=' O acordo também inclui '+deal.exchangeNames.join(' e ')+' em troca.';
      }
    }
  } else if (!windowNext.isOpen) {
    // Janela fechou: limpa ofertas pendentes antigas
    nextIncomingOffers = nextIncomingOffers.filter(o=>!!o.decisionOn);
  }

  const winNotice = windowTransitionNews(safeSeason.currentDateIso, nextDateIso, round, safeSeason.newsFeed, safeSeason.leagueName);
  if (winNotice) newNews.push(winNotice);
  const nextNewsFeed = limitNews([...newNews.map(n=>({...n,date:n.date ?? nextDateIso})), ...safeSeason.newsFeed], nextIncomingOffers);
  const upcomingMatchIso = pendingCupStage
    ? getCupStageDateIso(pendingCupStage, safeSeason.year, safeSeason.leagueName)
    : isFinished
    ? null
    : getRoundDateIso(nextRoundNum, safeSeason.year, safeSeason.leagueName);
  const computedRestDays = upcomingMatchIso
    ? Math.max(0, diffDaysIso(nextDateIso, upcomingMatchIso))
    : 0;

  const completed: SeasonState = advanceCalendarDates({
    ...safeSeason,
    parallel,otherFixtures, otherStandings,
    currentRound: nextRoundNum,
    currentDateIso: nextDateIso,
    isFinished,
    fixtures: nextFixtures,
    standings: sortedStandings,
    playerStats: nextPlayerStats,
    userRecentForm: nextRecentForm,
    ...discipline,
    userInjuries: nextInjuries,
    boardConfidence: nextConfidence,
    ...moraleAfterMatches(safeSeason, roundResults),
    lastRoundResults: nextFixtures.filter(f => f.round === round),
    budget:
      Math.round(
        (safeSeason.budget + endSeasonPrize + installmentBudgetDelta) * 1e6
      ) / 1e6,
    clubRosters: finalRosters,
    aiBudgets,
    transfers: nextTransfers,
    trainingLogs: nextTrainingLogs,
    pendingCupStage,
    playerCondition: nextCondition,
    nextRestDays: computedRestDays,
    newsFeed: nextNewsFeed,
    incomingOffers: nextIncomingOffers,
    proposalHistory:incomingHistory(safeSeason,nextIncomingOffers,nextDateIso),
    installments: nextInstallments,
  }, safeSeason.currentDateIso, nextDateIso);
  return settleContracts(isFinished && !userInEurope ? schedulePlayoffs(completed) : completed);
}

/**
 * Conclui uma partida da Copa do Brasil jogada pelo usuário no motor 2D,
 * aplicando premiação, pênaltis (se empate), DM, moral/confiança e fadiga acumulada.
 */
export function completePendingCupMatch(
  season: SeasonState,
  userMatchState: MatchState,
  finalStamina?: Record<string, number>,
  newInjuredIds?: string[],
  penalties?: { home: number; away: number },
  matchRatings: MatchRating[] = []
): { nextSeason: SeasonState; userPrize: number; summary?: string } {
  const safe = ensureSeasonExtras(season);
  const {
    nextCup,
    userPrize,
    userMatchSummary,
    playedMatchStates,
    aiFinalStamina,
  } = playCupStage(
    safe.cup,
    WORLD,
    safe.userTeamId,
    userMatchState,
    penalties,
    safe.clubRosters,
    safe.playerCondition,
    safe.aiMorale
  );

  const cupMatch = getUserCupMatch(safe.cup, safe.userTeamId);
  const nextCupStats: Record<string, PlayerSeasonStat> = {};
  for (const [k, v] of Object.entries(safe.cupPlayerStats)) {
    nextCupStats[k] = { ...v };
  }
  const activeLoans=[...safe.activeLoans];for (const pm of playedMatchStates) {
    trackLoans(safe,activeLoans,pm.matchState,pm.homeTeam.id,pm.awayTeam.id);
    accumulateEventsStats(
      nextCupStats,
      pm.matchState,
      pm.homeTeam,
      pm.awayTeam
    );
  }

  addRatings(nextCupStats, matchRatings);
  const combinedStamina: Record<string, number> = {
    ...aiFinalStamina,
    ...(finalStamina ?? {}),
  };
  const nextCondition = recoverOvernight(safe, combinedStamina);
  const nextInjuries = updateMedicalDept(safe.userInjuries, newInjuredIds);

  const firstLeg = isFirstLeg(safe.cup.stage);
  const advanced = userPrize > 0;
  const nextConfidence = Math.max(
    10,
    Math.min(100, safe.boardConfidence + (firstLeg ? 0 : advanced ? 7 : -6))
  );

  const discipline = cupMatch && disciplineAfterMatch(safe,userMatchState,cupMatch.homeTeamId);
  const cupOppId = cupMatch
    ? (cupMatch.homeTeamId === safe.userTeamId ? cupMatch.awayTeamId : cupMatch.homeTeamId)
    : undefined;
  const cupName = safe.cup.name || nationalCupName(safe.leagueName);
  const cupNews: NewsItem = {
    id: `news-cup-${safe.pendingCupStage}-${Date.now()}`,
    round: safe.currentRound,
    category: 'cup',date:safe.currentDateIso,
    ...buildCupResultStory({
      stage: safe.pendingCupStage ?? safe.cup.stage,
      firstLeg,
      advanced,
      summary: userMatchSummary || `Confronto encerrado na ${cupName}.`,
      prize: userPrize,
      userTeamId: safe.userTeamId,
      opponentId: cupOppId,
      cupName,
    }),
  };

  const playedCupDateIso = safe.pendingCupStage
    ? getCupStageDateIso(safe.pendingCupStage, safe.year, safe.leagueName)
    : safe.currentDateIso;
  const nextDateIso = addDaysIso(playedCupDateIso, 1);
  const nextLeagueDateIso = safe.isFinished
    ? null
    : getRoundDateIso(safe.currentRound, safe.year, safe.leagueName);
  const computedRestDays = nextLeagueDateIso
    ? Math.max(0, diffDaysIso(nextDateIso, nextLeagueDateIso))
    : 0;

  return {
    nextSeason: settleContracts(advanceCalendarDates({
      ...safe,activeLoans,
      ...discipline,
      currentDateIso: nextDateIso,
      cup: nextCup,
      cupPlayerStats: nextCupStats,
      pendingCupStage: null,
      budget: Math.round((safe.budget + userPrize) * 1e6) / 1e6,
      playerCondition: nextCondition,
      userInjuries: nextInjuries,
      boardConfidence: nextConfidence,
      ...moraleAfterMatches(safe, nextCup.matches.filter(m => m.stage === safe.cup.stage && m.played)),
      nextRestDays: computedRestDays,
      newsFeed: limitNews([cupNews, ...availabilityNews(safe,nextInjuries,newInjuredIds,discipline?.userSuspendedIds), ...safe.newsFeed], safe.incomingOffers),
    }, safe.currentDateIso, nextDateIso)),
    userPrize,
    summary: userMatchSummary,
  };
}

export interface SingleSimMatchSummary {
  id: string;
  competition: string;
  label: string;
  homeTeamId: string;
  awayTeamId: string;
  homeGoals: number;
  awayGoals: number;
  penaltiesTxt?: string;
  userResult: 'V' | 'E' | 'D';
}

/**
 * Simula EXATAMENTE 1 compromisso oficial (o próximo da agenda: Brasileirão ou Copa)
 * utilizando o MESMO motor 2D real (createSim2DWorld + fastForwardSim2D) para que
 * placares, stamina, notas médias e lesões sejam 100% fiéis à partida 2D!
 */
export function simulateSingleNextMatch(
  season: SeasonState,
  userLineup?: TeamLineupConfig
): { nextSeason: SeasonState; match: SingleSimMatchSummary } | null {
  return finishTask(matchSteps(season,userLineup));
}

function* matchSteps(
  season: SeasonState,
  userLineup?: TeamLineupConfig
): SimulationTask<{ nextSeason: SeasonState; match: SingleSimMatchSummary } | null> {
  const cur = prepareMatchDay(ensureSeasonExtras(season));
  if (cur.isFinished && !cur.pendingCupStage) return null;

  const userTeam = getTeamById(cur.userTeamId);

  if (cur.pendingCupStage) {
    const stage = cur.pendingCupStage;
    const cupMatch = getUserCupMatch(cur.cup, cur.userTeamId);
    if (!cupMatch) {
      return null;
    }
    const isHome = cupMatch.homeTeamId === cur.userTeamId;
    const userSide = isHome ? 'home' : 'away';
    const oppTeam = getTeamById(
      isHome ? cupMatch.awayTeamId : cupMatch.homeTeamId
    );
    const userInput = createMatchTeamInput(userTeam, resolveLineup(cur, userLineup,true,oppTeam.id));
    const oppInput = createDynamicClubInput(oppTeam, cur,userTeam.id);
    const world = createSim2DWorld(
      isHome ? userInput : oppInput,
      isHome ? oppInput : userInput,
      cur.playerCondition,
      cur.teamMorale,
      userSide
    );
    yield* fastForwardSteps(world);

    const finalStamina = extractHomeFinalStamina(world);
    const injuredIds = world.subs[userSide].injuredIds;
    const res = completePendingCupMatch(
      cur,
      world.state,
      finalStamina,
      injuredIds,
      undefined,
      computeMatchRatings(world).ratings
        .filter(r => r.side === userSide)
        .map(r => ({ playerId: r.playerId, playerName: r.name, rating: r.rating }))
    );
    const playedCup = res.nextSeason.cup.matches.find(
      (m) => m.id === cupMatch.id
    );
    const hg = world.state.score.home;
    const ag = world.state.score.away;
    const myG = isHome ? hg : ag;
    const opG = isHome ? ag : hg;
    const userResult = myG > opG ? 'V' : myG < opG ? 'D' : 'E';

    return {
      nextSeason: res.nextSeason,
      match: {
        id: `sim-cup-${stage}-${Date.now()}`,
        competition: cur.cup.name || nationalCupName(cur.leagueName),
        label: stage,
        homeTeamId: cupMatch.homeTeamId,
        awayTeamId: cupMatch.awayTeamId,
        homeGoals: hg,
        awayGoals: ag,
        penaltiesTxt: playedCup?.penalties
          ? `${playedCup.penalties.home}–${playedCup.penalties.away}p`
          : undefined,
        userResult,
      },
    };
  }

  // Próxima rodada do Brasileirão
  const curFix = getCurrentUserFixture(cur);
  if (!curFix) return null;
  const isHome = curFix.homeTeamId === cur.userTeamId;
  const userSide = isHome ? 'home' : 'away';
  const oppTeam = getTeamById(isHome ? curFix.awayTeamId : curFix.homeTeamId);
  const userInput = createMatchTeamInput(userTeam, resolveLineup(cur, userLineup,true,oppTeam.id));
  const oppInput = createDynamicClubInput(oppTeam, cur,userTeam.id);

  const world = createSim2DWorld(
    isHome ? userInput : oppInput,
    isHome ? oppInput : userInput,
    cur.playerCondition,
    cur.teamMorale,
    userSide
  );
  yield* fastForwardSteps(world);

  const finalStamina = extractHomeFinalStamina(world);
  const injuredIds = world.subs[userSide].injuredIds;
  const userRatings = computeMatchRatings(world)
    .ratings.filter((r) => r.side === userSide)
    .map((r) => ({
      playerId: r.playerId,
      playerName: r.name,
      rating: r.rating,
    }));

  const rNum = cur.currentRound;
  const nextSeason = yield* roundSteps(
    cur,
    world.state,
    finalStamina,
    injuredIds,
    userRatings
  );
  const hg = world.state.score.home;
  const ag = world.state.score.away;
  const myG = isHome ? hg : ag;
  const opG = isHome ? ag : hg;
  const userResult: 'V' | 'E' | 'D' =
    myG > opG ? 'V' : myG < opG ? 'D' : 'E';

  return {
    nextSeason,
    match: {
      id: `sim-r${rNum}-${Date.now()}`,
      competition: isEuropeanLeague(cur.leagueName) ? cur.leagueName : 'Brasileirão',
      label: roundName(rNum),
      homeTeamId: curFix.homeTeamId,
      awayTeamId: curFix.awayTeamId,
      homeGoals: hg,
      awayGoals: ag,
      userResult,
    },
  };
}

export interface AdvanceDayResult {
  nextSeason: SeasonState;
  dateIso: string;
  reachedMatchDay: boolean;
  dayNotes: string[];
}

/**
 * Avança o calendário da carreira em EXATAMENTE 1 dia:
 * - Recupera condição física diária de todos os elencos (ajustado pela intensidade do treino)
 * - Pequena chance diária de evolução de treino para jovens no CT
 * - Para automaticamente quando chega no Dia de Jogo!
 */
export function advanceOneDay(season: SeasonState): AdvanceDayResult {
  const safe = ensureSeasonExtras(season);
  const nextMatchIso = getNextMatchDateIso(safe);
  const nextSeasonStart = getNextSeasonStartIso(safe);
  const inOffseason = safe.isFinished && !safe.pendingCupStage;

  // Já é dia de jogo (ou chegou na data de início da próxima temporada): para
  if (
    (nextMatchIso && safe.currentDateIso >= nextMatchIso) ||
    (inOffseason && safe.currentDateIso >= nextSeasonStart)
  ) {
    return {
      nextSeason: safe,
      dateIso: safe.currentDateIso,
      reachedMatchDay: Boolean(nextMatchIso && safe.currentDateIso >= nextMatchIso),
      dayNotes: [],
    };
  }

  const rested = restDay(safe);
  const nextDateIso = rested.currentDateIso;
  const dayNotes: string[] = [];

  // 2. Micro-sessão diária de treino (chance proporcional a ~1/8 da semana para dar vida ao avanço diário)
  const userRoster = rested.clubRosters[safe.userTeamId] ?? [];
  let nextClubRosters = rested.clubRosters;
  let nextTrainingLogs = safe.trainingLogs;
  let nextNewsFeed = rested.newsFeed;
  const ctLevel = safe.clubFacilities[safe.userTeamId]?.trainingCenter ?? 5;

  if (Math.random() < 0.16 && userRoster.length > 0) {
    const trainRes = applyRoundTraining(
      loanTraining(rested,safe.userTeamId,userRoster),
      safe.trainingFocus,
      safe.currentRound,
      safe.trainingIntensity,
      ctLevel
    );
    // Limita a no máximo 1 destaque por dia para manter a progressão equilibrada
    if (trainRes.logs.length > 0) {
      const firstLog = trainRes.logs[0];
      const updatedRoster = userRoster.map((p) => {
        if (p.name !== firstLog.playerName) return p;
        const match = trainRes.nextRoster.find((x) => x.id === p.id);
        return match ?? p;
      });
      nextClubRosters = { ...rested.clubRosters, [safe.userTeamId]: updatedRoster };
      nextTrainingLogs = [
        { ...firstLog, id: `tr-day-${nextDateIso}-${firstLog.playerName}` },
        ...safe.trainingLogs,
      ].slice(0, 25);
      dayNotes.push(`${firstLog.playerName}: ${firstLog.detail}`);
      nextNewsFeed = limitNews([
        {
          id: `news-day-tr-${nextDateIso}-${firstLog.playerName}`,
          round: safe.currentRound,
          category: 'training' as const, date:nextDateIso,
          ...buildTrainingStory(firstLog.playerName, firstLog.change, firstLog.detail, safe.userTeamId),
        },
        ...rested.newsFeed,
      ], rested.incomingOffers);
    }
  }

  const winNotice = windowTransitionNews(safe.currentDateIso, nextDateIso, safe.currentRound, nextNewsFeed, safe.leagueName);
  if (winNotice) {
    nextNewsFeed = limitNews([winNotice, ...nextNewsFeed],rested.incomingOffers);
    dayNotes.push(winNotice.title);
  }

  const expiryNotice = contractExpiryMilestoneNotice(
    { ...rested, newsFeed: nextNewsFeed },
    nextDateIso,
    nextClubRosters[safe.userTeamId]
  );
  if (expiryNotice) {
    nextNewsFeed = limitNews([expiryNotice, ...nextNewsFeed], rested.incomingOffers);
    dayNotes.push(expiryNotice.title);
  }

  const daysLeft = nextMatchIso
    ? Math.max(0, diffDaysIso(nextDateIso, nextMatchIso))
    : inOffseason
    ? Math.max(0, diffDaysIso(nextDateIso, nextSeasonStart))
    : 0;
  const reachedMatchDay = Boolean(nextMatchIso && nextDateIso >= nextMatchIso);

  const incomingOffers=rested.incomingOffers.length &&
      !getTransferWindowStatus(rested.currentRound, rested.year, nextDateIso, rested.leagueName).isOpen
      ? [] : rested.incomingOffers;
  const nextSeason: SeasonState = {
    ...rested,
    incomingOffers,
    proposalHistory:incomingHistory(rested,incomingOffers,nextDateIso),
    clubRosters: nextClubRosters,
    trainingLogs: nextTrainingLogs,
    newsFeed: nextNewsFeed,
    nextRestDays: daysLeft,
  };

  return {
    nextSeason,
    dateIso: nextDateIso,
    reachedMatchDay,
    dayNotes,
  };
}

export function hasReachedDateTarget(
  season: SeasonState,
  targetDateIso: string
): boolean {
  if (season.isFinished && !season.pendingCupStage) {
    const nextSeasonStart = getNextSeasonStartIso(season);
    return season.currentDateIso >= targetDateIso || season.currentDateIso >= nextSeasonStart;
  }
  return season.currentDateIso >= targetDateIso;
}

export type CalendarSimStepResult =
  | {
      kind: 'day';
      nextSeason: SeasonState;
      dateIso: string;
      dayNotes: string[];
    }
  | {
      kind: 'match';
      nextSeason: SeasonState;
      dateIso: string;
      match: SingleSimMatchSummary;
    };

/**
 * Executa 1 passo da simulação por calendário rumo a `targetDateIso`:
 * - Em dias sem jogo, avança 1 dia (recuperação física + treino diário)
 * - Em dia de jogo ANTERIOR à data alvo, simula a partida no motor 2D e avança para o dia seguinte
 * - Para exatamente ao chegar na data alvo (se a data alvo for dia de jogo, para PRONTO para jogar!)
 */
export function simulateOneCalendarStep(
  season: SeasonState,
  targetDateIso: string,
  userLineup?: TeamLineupConfig
): CalendarSimStepResult | null {
  return finishTask(calendarSteps(season,targetDateIso,userLineup));
}

export function* calendarSteps(
  season: SeasonState,
  targetDateIso: string,
  userLineup?: TeamLineupConfig
): SimulationTask<CalendarSimStepResult | null> {
  const safe = ensureSeasonExtras(season);
  if (hasReachedDateTarget(safe, targetDateIso)) return null;

  if (isMatchDay(safe)) {
    const matchStep = yield* matchSteps(safe, userLineup);
    if (!matchStep) return null;
    return {
      kind: 'match',
      nextSeason: matchStep.nextSeason,
      dateIso: matchStep.nextSeason.currentDateIso,
      match: matchStep.match,
    };
  }

  const dayStep = advanceOneDay(safe);
  return {
    kind: 'day',
    nextSeason: dayStep.nextSeason,
    dateIso: dayStep.dateIso,
    dayNotes: dayStep.dayNotes,
  };
}

/**
 * Verifica se a temporada já atingiu o compromisso alvo escolhido no Calendário.
 */
export function hasReachedCalendarTarget(
  season: SeasonState,
  target: {
    competition: 'Brasileirão' | 'Copa do Brasil';
    round?: number;
    cupStage?: Exclude<CupStage, 'Encerrada'>;
  }
): boolean {
  if (season.isFinished && !season.pendingCupStage) return true;
  if (
    target.competition === 'Copa do Brasil' &&
    season.pendingCupStage &&
    season.pendingCupStage === target.cupStage
  ) {
    return true;
  }
  if (
    target.competition === 'Brasileirão' &&
    !season.pendingCupStage &&
    typeof target.round === 'number' &&
    season.currentRound >= target.round
  ) {
    return true;
  }
  return false;
}

/**
 * Simula automaticamente todas as partidas oficiais (Brasileirão e Copa do Brasil)
 * até chegar exatamente no compromisso escolhido no Calendário.
 */
export function simulateUntilTarget(
  season: SeasonState,
  target: {
    competition: 'Brasileirão' | 'Copa do Brasil';
    round?: number;
    cupStage?: Exclude<CupStage, 'Encerrada'>;
  },
  userLineup?: TeamLineupConfig
): {
  nextSeason: SeasonState;
  simulatedCount: number;
  summaryLines: string[];
} {
  let cur = ensureSeasonExtras(season);
  let simulatedCount = 0;
  const summaryLines: string[] = [];
  const MAX_STEPS = 55;

  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (cur.isFinished && !cur.pendingCupStage) break;

    // Verifica se já chegamos no alvo
    if (
      target.competition === 'Copa do Brasil' &&
      cur.pendingCupStage &&
      cur.pendingCupStage === target.cupStage
    ) {
      break;
    }
    if (
      target.competition === 'Brasileirão' &&
      !cur.pendingCupStage &&
      typeof target.round === 'number' &&
      cur.currentRound >= target.round
    ) {
      break;
    }

    const result = simulateSingleNextMatch(cur, userLineup);
    if (!result) break;
    cur = result.nextSeason;
    simulatedCount += 1;
    const m = result.match;
    summaryLines.push(
      m.label + ': ' + getTeamById(m.homeTeamId).shortName + ' ' +
      m.homeGoals + '×' + m.awayGoals + ' ' + getTeamById(m.awayTeamId).shortName
    );
  }

  return { nextSeason: cur, simulatedCount, summaryLines };
}

export function getTopScorers(
  season: Pick<SeasonState,'playerStats'|'standings'> & Partial<Pick<SeasonState,'cupPlayerStats'>>,
  limit = 6,
  competition: 'league' | 'cup' = 'league'
): PlayerSeasonStat[] {
  const source =
    competition === 'cup' ? season.cupPlayerStats ?? {} : season.playerStats;
  const clubs=competition==='cup'?null:new Set(season.standings.map(row=>row.clubId));
  return Object.values(source)
    .filter(p => !clubs || clubs.has(p.clubId))
    .filter((p) => p.goals > 0)
    .sort((a, b) => b.goals - a.goals || b.assists - a.assists)
    .slice(0, limit);
}

export function getTopAssists(
  season: SeasonState,
  limit = 6,
  competition: 'league' | 'cup' = 'league'
): PlayerSeasonStat[] {
  const source =
    competition === 'cup' ? season.cupPlayerStats ?? {} : season.playerStats;
  const clubs=competition==='cup'?null:new Set(season.standings.map(row=>row.clubId));
  return Object.values(source)
    .filter(p => !clubs || clubs.has(p.clubId))
    .filter((p) => p.assists > 0)
    .sort((a, b) => b.assists - a.assists || b.goals - a.goals)
    .slice(0, limit);
}

export function getTopCleanSheets(
  season: SeasonState,
  limit = 6,
  competition: 'league' | 'cup' = 'league'
): PlayerSeasonStat[] {
  const source =
    competition === 'cup' ? season.cupPlayerStats ?? {} : season.playerStats;
  const clubs=competition==='cup'?null:new Set(season.standings.map(row=>row.clubId));
  return Object.values(source)
    .filter(p => !clubs || clubs.has(p.clubId))
    .filter((p) => (p.cleanSheets ?? 0) > 0)
    .sort((a, b) => (b.cleanSheets ?? 0) - (a.cleanSheets ?? 0))
    .slice(0, limit);
}

export function getMostCarded(
  season: SeasonState,
  limit = 6,
  competition: 'league' | 'cup' = 'league'
): PlayerSeasonStat[] {
  const source =
    competition === 'cup' ? season.cupPlayerStats ?? {} : season.playerStats;
  const clubs=competition==='cup'?null:new Set(season.standings.map(row=>row.clubId));
  return Object.values(source)
    .filter(p => !clubs || clubs.has(p.clubId))
    .filter((p) => (p.yellowCards ?? 0) + (p.redCards ?? 0) > 0)
    .sort(
      (a, b) =>
        (b.redCards ?? 0) * 3 +
        (b.yellowCards ?? 0) -
        ((a.redCards ?? 0) * 3 + (a.yellowCards ?? 0))
    )
    .slice(0, limit);
}

/**
 * Inicia a próxima temporada preservando os elencos, caixa, histórico e aplicando:
 * - Envelhecimento (+1 ano para todos os jogadores dos 20 clubes)
 * - Potencial fixo desde a geração do atleta
 * - Aposentadoria de veteranos (37+)
 * - Nova fornada da Categoria de Base (Sub-20)
 * - Registro na Sala de Troféus / Histórico da Carreira
 */
export function startNextSeason(prevSeason: SeasonState): SeasonState {
  const isEu = isEuropeanLeague(prevSeason.leagueName);
  const loanSettleDate = isEu ? `${prevSeason.year + 1}-06-30` : `${prevSeason.year}-12-31`;
  const contractSettleDate = isEu ? `${prevSeason.year + 1}-07-01` : `${prevSeason.year + 1}-01-01`;
  const safe = settleContracts(settleLoans(ensureSeasonExtras(prevSeason), loanSettleDate), contractSettleDate);
  const nextYear = safe.year + 1;
  const userId = safe.userTeamId;

  const finalPos =
    safe.standings.findIndex((s) => s.clubId === userId) + 1 || 10;
  const userStanding = safe.standings.find((s) => s.clubId === userId);
  const completed=leagues.flatMap(name=>{
    const result=completedLeague(safe,name);
    return result?[{name,...result}]:[];
  });
  const otherWinner=completed.find(c=>c.name===(safe.leagueName==='Série A'?'Série B':'Série A'));
  const leagueChamp = safe.standings[0]?.clubName ?? '—';
  const wonLeague = safe.standings[0]?.clubId === userId;
  const wonCup = safe.cup.championId === userId;

  const sLabel = seasonLabel(safe.year, safe.leagueName);
  const trophies: string[] = [];
  if (wonLeague) trophies.push(`${isEu ? '' : 'Brasileirão '}${safe.leagueName} ${sLabel}`);
  if (wonCup) trophies.push(`${safe.cup.name || nationalCupName(safe.leagueName)} ${sLabel}`);

  const elimination = safe.cup.matches.find(m =>
    m.played && m.winnerId && m.winnerId !== userId &&
    (m.homeTeamId === userId || m.awayTeamId === userId)
  );
  const cupCampaign = !safe.cup.matches.some(m => [m.homeTeamId,m.awayTeamId].includes(userId)) ? 'Não participou' : wonCup
    ? 'Campeão'
    : elimination
    ? 'Eliminado (' + elimination.stage + ')'
    : safe.cup.userEliminated
    ? 'Eliminado'
    : safe.cup.stage;

  const clubTop = Object.values(safe.playerStats)
    .filter((s) => s.clubId === userId && s.goals > 0)
    .sort((a, b) => b.goals - a.goals)[0];
  const leagueScorer = getTopScorers(safe, 1, 'league')[0];
  const leagueAssister = getTopAssists(safe, 1, 'league')[0];

  const historyEntry: SeasonHistoryEntry = {
    payrollPaid:safe.wages.paid[userId],
    year: safe.year,
    leagueName: safe.leagueName,
    movement: movementLabel(safe),
    leaguePos: finalPos,
    leaguePoints: userStanding?.points ?? 0,
    leagueChampion: leagueChamp,
    leagueChampionId: safe.standings[0]?.clubId,
    champions:Object.fromEntries(completed.map(c=>[c.name,c.id])),
    championYears:Object.fromEntries(completed.map(c=>[c.name,c.year])),
    otherLeagueName: safe.leagueName === 'Série A' ? 'Série B' : 'Série A',
    otherLeagueChampion: otherWinner?getTeamById(otherWinner.id).name:undefined,
    otherLeagueChampionId: otherWinner?.id,
    cupCampaign,
    cupChampion: safe.cup.championId ? getTeamById(safe.cup.championId).name : undefined,
    cupChampionId: safe.cup.championId,
    trophies,
    clubTopScorer: clubTop
      ? `${clubTop.playerName} (${clubTop.goals}G)`
      : undefined,
    leagueTopScorer: leagueScorer
      ? `${leagueScorer.playerName} (${leagueScorer.goals}G)`
      : undefined,
    leagueTopAssister: leagueAssister
      ? `${leagueAssister.playerName} (${leagueAssister.assists}A)`
      : undefined,
    objectiveMet: finalPos <= safe.seasonObjective.targetMaxPos,
  };

  const nextRosters: Record<string, RosterPlayer[]> = {};
  const retiredUserNames: string[] = [];
  const promotedUserNames: string[] = [];

  // Parte do saldo positivo de transferências financia uma melhoria por ano, sem gastar o caixa duas vezes.
  const facilities = { ...safe.clubFacilities };
  const unspent = { ...safe.aiBudgets };
  for(const id of Object.keys(unspent))unspent[id]-=futureCash(safe,id);
  const revenue: Record<string, number> = {};
  for (const tr of safe.transfers) {
    if (tr.sellerId && tr.sellerId !== userId) {
      revenue[tr.sellerId] = (revenue[tr.sellerId] ?? 0) + tr.fee;
    }
    if (tr.buyerId && tr.buyerId !== userId) {
      revenue[tr.buyerId] = (revenue[tr.buyerId] ?? 0) - tr.fee;
    }
  }
  for (const [club, income] of Object.entries(revenue)) {
    const site = facilities[club];
    if (!site) continue;
    const kind = site.youthAcademy <= site.trainingCenter ? 'youthAcademy' : 'trainingCenter';
    const level = site[kind];
    const cost = FACILITY_UPGRADE_COSTS[level];
    // Em níveis altos, preservar mais receita para manter a estrutura já construída.
    const investmentShare = level <= 3 ? 0.25 : level === 4 ? 0.16 : 0.1;
    if (level >= 7 || !cost || income * investmentShare < cost || unspent[club] < cost) continue;
    unspent[club] -= cost;
    facilities[club] = { ...site, [kind]: level + 1 };
  }

  const ownedRosters = { ...safe.clubRosters };
  const nextStartIso = addDaysIso(getRoundDateIso(1, nextYear, safe.leagueName), -4);
  const effectiveStartIso = safe.currentDateIso > nextStartIso ? safe.currentDateIso : nextStartIso;
  for (const [clubId, players] of Object.entries(ownedRosters)) {
    const aged: RosterPlayer[] = [];
    for (const p of players) {
      // Envelhece conforme a data real de nascimento; fallback +1 apenas para saves sem birthDate.
      const birthdayDelta = p.birthDate
        ? birthdaysBetween(p.birthDate, safe.currentDateIso, effectiveStartIso)
        : 1;
      const nextAge = p.age + birthdayDelta;
      const retireProb =
        nextAge >= 40 ? 0.8 : nextAge >= 38 ? 0.45 : nextAge >= 37 ? 0.2 : 0;
      if (retireProb > 0 && (!p.contract||p.contract.clubId===clubId) && Math.random() < retireProb) {
        if (clubId === userId) retiredUserNames.push(`${p.name} (${p.age}a)`);
        continue;
      }

      // Declínio físico leve para veteranos >= 34
      let nextOvr = p.ovr;
      const nextStats = p.stats ? { ...p.stats } : undefined;
      if (nextAge >= 34 && nextOvr > 62) {
        const drop = nextAge >= 37 ? 2 : 1;
        nextOvr = Math.max(60, nextOvr - drop);
        if (nextStats) {
          nextStats.fis = Math.max(5, nextStats.fis - drop);
        }
      }

      aged.push({
        ...p,
        contract:p.contract?.missedRounds?{...p.contract,missedRounds:0}:p.contract,
        age: nextAge,
        ovr: nextOvr,
        potential: p.potential ?? computeInitialPotential(p),
        stats: nextStats,
        ovrDelta: 0,
      });
    }
    const promoted = academyReplacements(clubId, nextYear, aged,
      facilities[clubId]?.youthAcademy ?? 2, clubId === userId);
    if (clubId === userId) promotedUserNames.push(...promoted.map(p => p.name + ' (' + p.position + ')'));
    aged.push(...promoted);
    nextRosters[clubId] = aged.sort((a, b) => b.ovr - a.ovr);
  }

  const first = nextTopFlight(safe);
  const lower = leagueData(safe,'Série B').standings;
  const remaining = lower.map(r => r.clubId).filter(id => !first.includes(id));
  const freshBase = createSeason(userId, nextYear, first, remaining);
  const userRoster = nextRosters[userId] ?? freshBase.clubRosters[userId] ?? [];
  const nextObjective = objectiveFor(userRoster, freshBase.leagueName);
  const userAcademyLvl = safe.clubFacilities[userId]?.youthAcademy ?? 2;
  const nextYouth = generateYouthProspects(userId, nextYear, 4, userAcademyLvl);

  const news: NewsItem[] = [
    {
      id: `news-newseason-${nextYear}`,
      round: 1,
      category: 'board',
      ...buildBoardStory({
        kind: 'new_season',
        year: nextYear,
        clubName: getTeamById(userId).name,
        clubId: userId,
        leagueName: freshBase.leagueName,
        objective: nextObjective.label,
      }),
    },
  ];
  if (promotedUserNames.length) {
    news.push({
      id: 'news-depth-' + nextYear, round: 1, category: 'board',
      ...buildBoardStory({
        kind: 'youth_depth',
        names: promotedUserNames,
        clubId: userId,
      }),
    });
  }
  if (retiredUserNames.length > 0) {
    news.push({
      id: `news-retire-${nextYear}`,
      round: 1,
      category: 'board',
      ...buildBoardStory({
        kind: 'retirement',
        year: safe.year,
        names: retiredUserNames,
        clubId: userId,
      }),
    });
  }

  // Preserva ligas paralelas que estão no meio da própria temporada (ex: Brasil em agosto ou Europa em janeiro)
  // e sincroniza até o início da nova temporada do usuário!
  const preservedParallel: Record<string, LeagueData> = { ...(freshBase.parallel ?? {}) };
  if (safe.parallel) {
    for (const [name, data] of Object.entries(safe.parallel)) {
      if (name === freshBase.leagueName) continue;
      if (isEu || isEuropeanLeague(name)) {
        preservedParallel[name] = data;
      }
    }
  }
  const rolled = deliverReplies(advanceScouting({
    ...freshBase,
    currentDateIso: effectiveStartIso,
    parallel: preservedParallel,
    ...(isEu
      ? {
          otherLeagueYear: safe.otherLeagueYear,
          otherLastChampionId:safe.otherLastChampionId,
          otherFixtures: safe.otherFixtures,
          otherStandings: safe.otherStandings,
        }
      : {}),
    negotiations:safe.negotiations,
    proposalHistory:safe.proposalHistory,
    budget: safe.budget,
    ...setupContracts(nextRosters,effectiveStartIso,false,safe.wages,safe.activeLoans),
    aiBudgets: Object.fromEntries(Object.entries(annualBudgets(nextRosters, unspent)).map(([id,n])=>[id,n+futureCash(safe,id)])),
    previousForm: performanceScores(safe.playerStats),
    previousSeller: Object.fromEntries(safe.transfers.flatMap(tr =>
      tr.playerId && tr.sellerId ? [[tr.playerId, tr.sellerId]] : []
    )),
    seasonObjective: nextObjective,
    boardConfidence: 72,
    teamMorale: 72,
    aiMorale: initialAiMorale(userId, 72),
    trainingFocus: safe.trainingFocus,
    trainingIntensity: safe.trainingIntensity,
    youthAcademy: nextYouth,
    clubFacilities: facilities,
    careerHistory: [historyEntry, ...safe.careerHistory],
    freeAgents: [...safe.freeAgents.filter(p=>!p.id.startsWith('free-') && p.age<38)
      .map(p=>({...p,age:p.age+1})), ...generateFreeAgents(nextYear, 14)],
    hiredScouts: safe.hiredScouts,
    availableScouts: safe.availableScouts,
    interestIds:safe.interestIds,
    scoutReports: safe.scoutReports,
    scoutAssignments: safe.scoutAssignments.filter(a=>!a.completed),
    incomingOffers: [],
    transferListedIds: safe.transferListedIds.filter(id=>nextRosters[userId].some(p=>p.id===id)),
    loanListedIds: [],
    activeLoans:safe.activeLoans,loanHistory:safe.loanHistory,loanTrust:safe.loanTrust,
    installments: safe.installments.map((inst) => ({
      ...inst,
      nextDueRound: Math.max(2, inst.nextDueRound - rounds(safe.leagueName)),
    })),
    newsFeed: limitNews([...news.map(n=>({...n,date:effectiveStartIso})), ...safe.newsFeed], []),
  },Math.max(0, diffDaysIso(safe.currentDateIso,effectiveStartIso))));
  const next=syncParallelLeaguesToDate(rolled,effectiveStartIso);
  // A Alemanha pode terminar antes das outras ligas europeias.
  for(const [name,data] of Object.entries(next.parallel??{})){
    if(data.lastChampionId && data.year===nextYear && isEuropeanLeague(name)){
      historyEntry.champions![name]=data.lastChampionId;
      historyEntry.championYears![name]=nextYear-1;
    }
  }
  return next;
}

export function movementLabel(s: SeasonState) {
  if (!s.isFinished) return '';
  if(europeLeague(s.userTeamId))return s.leagueName;
  const next = nextTopFlight(s).includes(s.userTeamId) ? 'Série A' : 'Série B';
  if (s.leagueName === next) return 'Permanece na ' + next;
  return next === 'Série A' ? 'Acesso à Série A' : 'Rebaixado à Série B';
}

function finishPlayoffLeg(s: SeasonState, user: MatchState, stamina = {}, injuries: string[] = [], ratings: MatchRating[] = []) {
  const fixtures = s.fixtures.map(f => ({...f}));
  const legs = fixtures.filter(f => f.round === s.currentRound);
  const stats = Object.fromEntries(Object.entries(s.playerStats).map(([id,p]) => [id,{...p}]));
  const activeLoans=[...s.activeLoans];const played = { ...stamina } as Record<string,number>;
  for (const f of legs) {
    const home = getTeamById(f.homeTeamId), away = getTeamById(f.awayTeamId);
    const mine = [home.id,away.id].includes(s.userTeamId);
    const state = mine ? user : simulateFullMatch(createDynamicClubInput(home,s,away.id), createDynamicClubInput(away,s,home.id));
    trackLoans(s,activeLoans,state,home.id,away.id);
    Object.assign(f, {played:true, homeGoals:state.score.home, awayGoals:state.score.away});
    accumulateEventsStats(stats,state,home,away);
    if (!mine) for (const p of [...state.participants?.home ?? [], ...state.participants?.away ?? []]) {
      played[p.id] = Math.max(35,(s.playerCondition[p.id] ?? 100) - (p.isGoalkeeper ? 8 : 32));
    }
  }
  addRatings(stats,ratings);
  const done = s.currentRound === 40;
  const nextPlayoffDate = addDaysIso(getRoundDateIso(s.currentRound,s.year,s.leagueName),1);
  return settleContracts(advanceCalendarDates({ ...s,activeLoans, fixtures, playerStats:stats, lastRoundResults:legs, isFinished:done,
    currentRound:40, currentDateIso:nextPlayoffDate,
    nextRestDays:done ? 0 : 8, playerCondition:recoverOvernight(s,played),
    ...disciplineAfterMatch(s,user,getCurrentUserFixture(s)!.homeTeamId),
    userInjuries:updateMedicalDept(s.userInjuries,injuries), ...moraleAfterMatches(s,legs) }, s.currentDateIso, nextPlayoffDate));
}

function schedulePlayoffs(s: SeasonState): SeasonState {
  const own = s.leagueName === 'Série B';
  const lower=leagueData(s,'Série B');
  const legs = playoffFixtures(lower.standings);
  const playing = legs.some(f => [f.homeTeamId,f.awayTeamId].includes(s.userTeamId));
  if (!playing) {
    for (const f of legs) {
      const input = (id: string) => createDynamicClubInput(getTeamById(id),s,id===f.homeTeamId?f.awayTeamId:f.homeTeamId);
      const game = simulateFullMatch(input(f.homeTeamId),input(f.awayTeamId));const {score}=game;const activeLoans=[...s.activeLoans];trackLoans(s,activeLoans,game,f.homeTeamId,f.awayTeamId);s={...s,activeLoans};
      Object.assign(f,{played:true,homeGoals:score.home,awayGoals:score.away});
    }
  }
  return { ...s, ...(own ? {fixtures:[...s.fixtures,...legs]} : s.leagueName==='Série A'?{otherFixtures:[...s.otherFixtures,...legs]}:{parallel:{...s.parallel,'Série B':{...lower,fixtures:[...lower.fixtures,...legs]}}}),
    ...(playing ? {isFinished:false,currentRound:39,nextRestDays:8} : {}) };
}

// Saves anteriores mantêm a Série A já disputada. Só a divisão ausente é simulada.
function restoreSecondTier(s: SeasonState, rosters: SeasonState['clubRosters']) {
  const ids = SERIE_B_TEAMS.map(t => t.id);
  const otherFixtures = generateDoubleRoundRobin(ids);
  const rows = new Map(initialTable(ids).map(r => [r.clubId,r]));
  const input = (id: string) => createMatchTeamInput(getTeamById(id), buildBestSquadFromRoster(rosters[id]));
  for (const f of otherFixtures) {
    if (!s.isFinished && f.round >= s.currentRound) break;
    const {score} = simulateFullMatch(input(f.homeTeamId),input(f.awayTeamId));
    Object.assign(f,{played:true,homeGoals:score.home,awayGoals:score.away});
    applyMatchToStandings(rows,f.homeTeamId,f.awayTeamId,score.home,score.away);
  }
  const otherStandings = sortStandings([...rows.values()],otherFixtures);
  if (s.isFinished) {
    const restored = schedulePlayoffs({...s, otherStandings,otherFixtures,clubRosters:rosters});
    return {otherStandings,otherFixtures:restored.otherFixtures};
  }
  return {otherStandings,otherFixtures};
}
