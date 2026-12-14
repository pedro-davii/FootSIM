import teamsData from '../data/teams.json';
import { buildBestSquadFromRoster } from '../data/squadMock';
import { Team } from '../types/game';
import { MatchState, TeamLineupConfig } from '../types/match';
import { createMatchTeamInput, simulateFullMatch } from './matchEngine';
import {
  computeMatchRatings,
  createSim2DWorld,
  extractHomeFinalStamina,
  fastForwardSim2D,
} from './matchSim2D';
import {
  applyRoundTraining,
  ClubFacilities,
  computeInitialBudget,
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
  createCup,
  CUP_SCHEDULE_AFTER_ROUND,
  CupStage,
  CupState,
  getCupStageForRound,
  getUserCupMatch,
  playCupStage,
} from './cupEngine';

export const SERIE_A_TEAMS: Team[] = teamsData as Team[];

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
  year: number;
  leaguePos: number;
  leaguePoints: number;
  leagueChampion: string;
  cupCampaign: string;
  trophies: string[];
  clubTopScorer?: string;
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

export interface NewsItem {
  id: string;
  round: number;
  category: 'match' | 'injury' | 'training' | 'board' | 'cup';
  title: string;
  body: string;
}

export interface SeasonState {
  year: number;
  leagueName: string;
  userTeamId: string;
  /** Rodada atual (1..38) */
  currentRound: number;
  /** Data atual do calendário da carreira (YYYY-MM-DD) */
  currentDateIso: string;
  isFinished: boolean;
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
  /** Resultados da última rodada simulada */
  lastRoundResults: Fixture[];
  /** Orçamento em caixa do clube do usuário (R$ milhões) */
  budget: number;
  /** Elencos dinâmicos de todos os 20 clubes (suporta compras, vendas e evolução!) */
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
  /** Dias de descanso até o próximo jogo (3d em semana de Copa, 6d em semana cheia) */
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
  /** Relatórios de olheiros por jogador (concluídos ou em andamento) */
  scoutReports: Record<string, ScoutReport>;
  /** Pedidos de busca (assignments) enviados aos olheiros */
  scoutAssignments: ScoutAssignment[];
  /** Propostas recebidas da IA por jogadores do usuário */
  incomingOffers: IncomingOffer[];
  /** Jogadores do usuário colocados na lista de transferíveis */
  transferListedIds: string[];
  /** Empréstimos ativos (com opção de compra) */
  activeLoans: LoanRecord[];
  /** Parcelas pendentes de compras/vendas */
  installments: InstallmentRecord[];
}

export function getTeamById(id: string): Team {
  return SERIE_A_TEAMS.find((t) => t.id === id) ?? SERIE_A_TEAMS[0];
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

export function sortStandings(rows: StandingEntry[]): StandingEntry[] {
  return [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.won !== a.won) return b.won - a.won;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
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

export function createSeason(userTeamId: string, year = 2027): SeasonState {
  const clubIds = SERIE_A_TEAMS.map((t) => t.id);
  const fixtures = generateDoubleRoundRobin(clubIds);
  const standings: StandingEntry[] = SERIE_A_TEAMS.map((t) => ({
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

  const clubRosters = createInitialClubRosters();
  const clubFacilities = createInitialClubFacilities(clubRosters);
  const userRoster = clubRosters[userTeamId] ?? [];
  const userFac = clubFacilities[userTeamId] ?? { trainingCenter: 2, youthAcademy: 2 };
  const budget = computeInitialBudget(userRoster);
  const cup = createCup(SERIE_A_TEAMS, userTeamId, year);
  const seasonObjective = computeSeasonObjective(userRoster);
  const { hiredScouts, availableScouts } = createInitialScouts();
  const freeAgents = generateFreeAgents(year, 14);

  const startDateIso = addDaysIso(getRoundDateIso(1, year), -4);

  return {
    year,
    leagueName: 'Série A',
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
    lastRoundResults: [],
    budget,
    clubRosters,
    trainingFocus: 'Equilibrado',
    trainingIntensity: 'Moderado',
    trainingLogs: [],
    transfers: [],
    cup,
    pendingCupStage: null,
    playerCondition: {},
    nextRestDays: 6,
    newsFeed: [
      {
        id: `news-init-${year}`,
        round: 1,
        category: 'board',
        title: `Temporada ${year} aberta!`,
        body: `Diretoria definiu a meta do ano: ${seasonObjective.label}.`,
      },
    ],
    youthAcademy: generateYouthProspects(userTeamId, year, 4, userFac.youthAcademy),
    clubFacilities,
    careerHistory: [],
    freeAgents,
    hiredScouts,
    availableScouts,
    scoutReports: {},
    scoutAssignments: [],
    incomingOffers: [],
    transferListedIds: [],
    activeLoans: [],
    installments: [],
  };
}

/** Garante compatibilidade com saves antigos salvos antes das novas features */
export function ensureSeasonExtras(season: SeasonState): SeasonState {
  if (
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
    season.seasonObjective &&
    typeof season.boardConfidence === 'number' &&
    typeof season.teamMorale === 'number' &&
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
    Array.isArray(season.activeLoans) &&
    Array.isArray(season.installments)
  ) {
    return season;
  }
  const clubRosters = season.clubRosters ?? createInitialClubRosters();
  const clubFacilities =
    season.clubFacilities ?? createInitialClubFacilities(clubRosters);
  const userRoster = clubRosters[season.userTeamId] ?? [];
  const userFac = clubFacilities[season.userTeamId] ?? {
    trainingCenter: 2,
    youthAcademy: 2,
  };
  const initScouts = createInitialScouts();
  const fallbackDateIso = season.pendingCupStage
    ? getCupStageDateIso(season.pendingCupStage, season.year)
    : getRoundDateIso(season.currentRound, season.year);
  return {
    ...season,
    currentDateIso:
      typeof season.currentDateIso === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(season.currentDateIso)
        ? season.currentDateIso
        : fallbackDateIso,
    clubRosters,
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
    seasonObjective:
      season.seasonObjective ?? computeSeasonObjective(userRoster),
    boardConfidence:
      typeof season.boardConfidence === 'number' ? season.boardConfidence : 72,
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

function applyPostMatchRecovery(
  roster: RosterPlayer[],
  prevCondition: Record<string, number>,
  finalStamina: Record<string, number> | undefined,
  restDays: number,
  intensity: TrainingIntensity = 'Moderado'
): Record<string, number> {
  const next: Record<string, number> = {};
  const isTightWeek = restDays <= 3;
  const intensityBonus =
    intensity === 'Leve' ? 7 : intensity === 'Intenso' ? -6 : 0;

  for (const p of roster) {
    const played = finalStamina && typeof finalStamina[p.id] === 'number';
    const baseAfterMatch = played
      ? finalStamina![p.id]
      : prevCondition[p.id] ?? 100;

    // Recuperação baseada em dias de descanso + OVR/físico + idade + intensidade do treino
    const effectiveFis = p.stats?.fis ?? Math.max(8, Math.min(18, (p.ovr - 45) * 0.46));
    const fisBonus = (effectiveFis - 12) * 1.4;
    const agePenalty = p.age >= 33 ? (p.age - 32) * 2.5 : p.age <= 22 ? -3 : 0;
    const baseRecovery = played
      ? isTightWeek
        ? 26
        : 48
      : isTightWeek
      ? 40
      : 60;

    const recovered = Math.round(
      Math.max(
        35,
        Math.min(
          100,
          baseAfterMatch + baseRecovery + fisBonus - agePenalty + intensityBonus
        )
      )
    );
    next[p.id] = recovered;
  }
  return next;
}

function applyPostMatchRecoveryAllClubs(
  clubRosters: Record<string, RosterPlayer[]>,
  prevCondition: Record<string, number>,
  allPlayedStamina: Record<string, number>,
  restDays: number,
  userTeamId: string,
  userIntensity: TrainingIntensity = 'Moderado'
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [clubId, roster] of Object.entries(clubRosters)) {
    const intensity = clubId === userTeamId ? userIntensity : 'Moderado';
    const clubCond = applyPostMatchRecovery(
      roster,
      prevCondition,
      allPlayedStamina,
      restDays,
      intensity
    );
    Object.assign(next, clubCond);
  }
  return next;
}

const AI_CLUB_STYLES: Record<string, 'Pressão alta' | 'Posse de bola' | 'Contra-ataque' | 'Equilibrado'> = {
  flamengo: 'Posse de bola',
  palmeiras: 'Pressão alta',
  cruzeiro: 'Posse de bola',
  fluminense: 'Posse de bola',
  bahia: 'Posse de bola',
  'sao-paulo': 'Equilibrado',
  'atletico-mg': 'Pressão alta',
  bragantino: 'Pressão alta',
  'athletico-pr': 'Pressão alta',
  vasco: 'Equilibrado',
  santos: 'Posse de bola',
  corinthians: 'Equilibrado',
  gremio: 'Equilibrado',
  fortaleza: 'Contra-ataque',
  coritiba: 'Contra-ataque',
  vitoria: 'Contra-ataque',
  mirassol: 'Contra-ataque',
  juventude: 'Contra-ataque',
  novorizontino: 'Contra-ataque',
  'vila-nova': 'Contra-ataque',
};

function createDynamicClubInput(
  team: Team,
  clubRosters: Record<string, RosterPlayer[]>,
  playerCondition: Record<string, number>
) {
  const tacticalStyle = AI_CLUB_STYLES[team.id] ?? 'Equilibrado';
  const roster = clubRosters[team.id];
  if (roster && roster.length >= 11) {
    const best = buildBestSquadFromRoster(roster, playerCondition);
    return createMatchTeamInput(team, { ...best, tacticalStyle });
  }
  return createMatchTeamInput(team, { tacticalStyle });
}

export interface CalendarScheduleItem {
  id: string;
  competition: 'Brasileirão' | 'Copa do Brasil';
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

export function toDateIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function addDaysIso(iso: string, days: number): string {
  const d = parseDateIso(iso);
  d.setDate(d.getDate() + days);
  return toDateIso(d);
}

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

export function getRoundDateIso(round: number, year: number): string {
  return toDateIso(getSeasonDateForRound(round, year));
}

export function getCupStageDateIso(
  stage: Exclude<CupStage, 'Encerrada'>,
  year: number
): string {
  const afterRound = CUP_SCHEDULE_AFTER_ROUND[stage] ?? 8;
  return addDaysIso(getRoundDateIso(afterRound, year), 4);
}

export function getNextMatchDateIso(season: SeasonState): string | null {
  if (season.pendingCupStage) {
    return getCupStageDateIso(season.pendingCupStage, season.year);
  }
  if (season.isFinished) return null;
  return getRoundDateIso(season.currentRound, season.year);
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
  competition: 'Brasileirão' | 'Copa do Brasil';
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
  const safe = ensureSeasonExtras(season);
  const map: Record<string, CalendarDayMatch> = {};
  const nextMatchIso = getNextMatchDateIso(safe);

  // 1. Todas as 38 rodadas do Brasileirão
  for (const f of safe.fixtures) {
    if (f.homeTeamId !== safe.userTeamId && f.awayTeamId !== safe.userTeamId) {
      continue;
    }
    const isHome = f.homeTeamId === safe.userTeamId;
    const opp = getTeamById(isHome ? f.awayTeamId : f.homeTeamId);
    const host = getTeamById(f.homeTeamId);
    const dateIso = getRoundDateIso(f.round, safe.year);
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
      competition: 'Brasileirão',
      label: `Rodada ${f.round}`,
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

  // 2. Jogos da Copa do Brasil (passados + futuros enquanto não eliminado)
  const stages: Exclude<CupStage, 'Encerrada'>[] = [
    'Oitavas',
    'Quartas',
    'Semifinal',
    'Final',
  ];
  for (const stage of stages) {
    const dateIso = getCupStageDateIso(stage, safe.year);
    const cupMatch = safe.cup.matches.find(
      (m) =>
        m.stage === stage &&
        (m.homeTeamId === safe.userTeamId || m.awayTeamId === safe.userTeamId)
    );
    if (cupMatch) {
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
          cupMatch.winnerId === safe.userTeamId
            ? 'V'
            : myG === oppG
            ? 'E'
            : 'D';
      }
      map[dateIso] = {
        id: cupMatch.id,
        dateIso,
        competition: 'Copa do Brasil',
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
      const stageOrder: Record<Exclude<CupStage, 'Encerrada'>, number> = {
        Oitavas: 1,
        Quartas: 2,
        Semifinal: 3,
        Final: 4,
      };
      const curOrder =
        stageOrder[safe.cup.stage as Exclude<CupStage, 'Encerrada'>] ?? 5;
      if (stageOrder[stage] > curOrder) {
        map[dateIso] = {
          id: `cal-cup-tbd-${stage}`,
          dateIso,
          competition: 'Copa do Brasil',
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
 * Retorna os próximos compromissos intercalando Brasileirão e Copa do Brasil!
 */
export function getInterleavedUpcomingSchedule(
  season: SeasonState,
  limit = 5,
  includeCurrent = false
): CalendarScheduleItem[] {
  const safe = ensureSeasonExtras(season);
  const items: CalendarScheduleItem[] = [];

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
      const cupDateIso = getCupStageDateIso(safe.pendingCupStage, safe.year);
      items.push({
        id: `cal-cup-now-${safe.pendingCupStage}`,
        competition: 'Copa do Brasil',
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
        const rDateIso = getRoundDateIso(curFix.round, safe.year);
        items.push({
          id: curFix.id,
          competition: 'Brasileirão',
          label: `Rodada ${curFix.round}`,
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

  for (let r = startRound; r <= 38 && items.length < limit; r += 1) {
    const fix = safe.fixtures.find(
      (f) =>
        f.round === r &&
        (f.homeTeamId === safe.userTeamId || f.awayTeamId === safe.userTeamId)
    );
    if (fix) {
      const isHome = fix.homeTeamId === safe.userTeamId;
      const opp = getTeamById(isHome ? fix.awayTeamId : fix.homeTeamId);
      const hostTeam = getTeamById(fix.homeTeamId);
      const prevWasCup =
        getCupStageForRound(r - 1) !== null && !safe.cup.userEliminated;
      const rDateIso = getRoundDateIso(r, safe.year);
      items.push({
        id: fix.id,
        competition: 'Brasileirão',
        label: `R${r}`,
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

    // Intercala fase da Copa do Brasil após rodadas 8, 16, 24 e 32
    const cupStageAfter = getCupStageForRound(r);
    if (
      cupStageAfter &&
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
      const cupDateIso = getCupStageDateIso(cupStageAfter, safe.year);
      items.push({
        id: `cal-cup-${cupStageAfter}`,
        competition: 'Copa do Brasil',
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

export function getRoundDateLabel(round: number, year: number): string {
  const start = getSeasonDateForRound(round, year);
  const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const days = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
  return `${days[start.getDay()]} ${String(start.getDate()).padStart(2, '0')} ${months[start.getMonth()]} ${year}`;
}

export function getRoundShortDate(round: number, year: number): string {
  const start = getSeasonDateForRound(round, year);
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
  return statsMap[playerId];
}

function accumulateEventsStats(
  statsMap: Record<string, PlayerSeasonStat>,
  matchState: MatchState,
  homeTeam: Team,
  awayTeam: Team,
  rosters?: Record<string, RosterPlayer[]>
): void {
  const touchedInMatch = new Set<string>();

  for (const ev of matchState.events) {
    const club = ev.side === 'home' ? homeTeam : awayTeam;

    if (ev.type === 'goal') {
      if (ev.playerId && ev.playerName) {
        const st = ensurePlayerStat(statsMap, ev.playerId, ev.playerName, club);
        st.goals += 1;
        touchedInMatch.add(ev.playerId);
      }
      if (ev.assistPlayerId && ev.assistPlayerName) {
        const st = ensurePlayerStat(
          statsMap,
          ev.assistPlayerId,
          ev.assistPlayerName,
          club
        );
        st.assists += 1;
        touchedInMatch.add(ev.assistPlayerId);
      }
    } else if (ev.type === 'yellow_card' && ev.playerId && ev.playerName) {
      const st = ensurePlayerStat(statsMap, ev.playerId, ev.playerName, club);
      st.yellowCards = (st.yellowCards ?? 0) + 1;
      touchedInMatch.add(ev.playerId);
    } else if (
      (ev.type === 'red_card' || ev.type === 'second_yellow') &&
      ev.playerId &&
      ev.playerName
    ) {
      const st = ensurePlayerStat(statsMap, ev.playerId, ev.playerName, club);
      st.redCards = (st.redCards ?? 0) + 1;
      touchedInMatch.add(ev.playerId);
    }
  }

  for (const pid of touchedInMatch) {
    if (statsMap[pid]) {
      statsMap[pid].matches = (statsMap[pid].matches ?? 0) + 1;
    }
  }

  // Clean sheet (jogo sem sofrer gol) para o goleiro principal de cada equipe
  if (rosters) {
    if (matchState.score.away === 0) {
      const homeGk = (rosters[homeTeam.id] ?? []).find((p) => p.isGoalkeeper);
      if (homeGk) {
        const st = ensurePlayerStat(statsMap, homeGk.id, homeGk.name, homeTeam);
        st.cleanSheets = (st.cleanSheets ?? 0) + 1;
        st.matches = (st.matches ?? 0) + 1;
      }
    }
    if (matchState.score.home === 0) {
      const awayGk = (rosters[awayTeam.id] ?? []).find((p) => p.isGoalkeeper);
      if (awayGk) {
        const st = ensurePlayerStat(statsMap, awayGk.id, awayGk.name, awayTeam);
        st.cleanSheets = (st.cleanSheets ?? 0) + 1;
        st.matches = (st.matches ?? 0) + 1;
      }
    }
  }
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
  matchRatings?: { playerId: string; playerName: string; rating: number }[]
): SeasonState {
  const round = season.currentRound;
  const nextFixtures = season.fixtures.map((f) => ({ ...f }));
  const standingsMap = new Map<string, StandingEntry>(
    season.standings.map((s) => [s.clubId, { ...s }])
  );
  const nextPlayerStats: Record<string, PlayerSeasonStat> = {};
  for (const [k, v] of Object.entries(season.playerStats)) {
    nextPlayerStats[k] = { ...v };
  }

  const roundResults: Fixture[] = [];
  let nextRecentForm = [...season.userRecentForm];
  const nextYellows = { ...season.userYellowCards };
  const nextSuspended = new Set<string>();
  const safeBase = ensureSeasonExtras(season);
  const allPlayedStamina: Record<string, number> = { ...(finalStamina ?? {}) };

  for (const fix of nextFixtures) {
    if (fix.round !== round || fix.played) continue;

    const homeTeam = getTeamById(fix.homeTeamId);
    const awayTeam = getTeamById(fix.awayTeamId);
    const isUserMatch =
      fix.homeTeamId === season.userTeamId ||
      fix.awayTeamId === season.userTeamId;

    if (isUserMatch) {
      const userIsHome = fix.homeTeamId === season.userTeamId;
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
        awayTeam,
        season.clubRosters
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
        for (const r of matchRatings) {
          const st = ensurePlayerStat(
            nextPlayerStats,
            r.playerId,
            r.playerName,
            userTeamObj
          );
          st.ratingSum = (st.ratingSum ?? 0) + r.rating;
          st.ratingCount = (st.ratingCount ?? 0) + 1;
        }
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

      // Suspensões do usuário (cartão vermelho ou 3º amarelo!)
      const userSideKey = userIsHome ? 'home' : 'away';
      for (const ev of userMatchState.events) {
        if (ev.side !== userSideKey || !ev.playerId) continue;
        if (ev.type === 'red_card' || ev.type === 'second_yellow') {
          nextSuspended.add(ev.playerId);
        } else if (ev.type === 'yellow_card') {
          const count = (nextYellows[ev.playerId] ?? 0) + 1;
          if (count >= 3) {
            nextYellows[ev.playerId] = 0;
            nextSuspended.add(ev.playerId);
          } else {
            nextYellows[ev.playerId] = count;
          }
        }
      }

      roundResults.push({ ...fix });
    } else {
      // Simula os outros 9 jogos da rodada usando os elencos dinâmicos (season.clubRosters) + cansaço acumulado!
      const homeInput = createDynamicClubInput(
        homeTeam,
        safeBase.clubRosters,
        safeBase.playerCondition
      );
      const awayInput = createDynamicClubInput(
        awayTeam,
        safeBase.clubRosters,
        safeBase.playerCondition
      );
      const sim = simulateFullMatch(homeInput, awayInput);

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
        awayTeam,
        safeBase.clubRosters
      );
      roundResults.push({ ...fix });
    }
  }

  const isFinished = round >= 38;
  const safeSeason = ensureSeasonExtras(season);
  const sortedStandings = sortStandings(Array.from(standingsMap.values()));

  // Não há premiação por vitória de rodada no Brasileirão:
  // a premiação da liga vem apenas no encerramento (38ª rodada) conforme a posição final!
  let endSeasonPrize = 0;
  if (isFinished) {
    const finalPos =
      sortedStandings.findIndex((s) => s.clubId === season.userTeamId) + 1;
    if (finalPos >= 1 && finalPos <= 16) {
      endSeasonPrize = Math.max(14, 50 - (finalPos - 1) * 2.2);
    }
  }

  // Evolução/declínio de treino semanal no elenco do usuário (escala com o nível do CT!)
  const userRoster = safeSeason.clubRosters[season.userTeamId] ?? [];
  const userCtLevel =
    safeSeason.clubFacilities[season.userTeamId]?.trainingCenter ?? 2;
  const { nextRoster, logs } = applyRoundTraining(
    userRoster,
    safeSeason.trainingFocus,
    round,
    safeSeason.trainingIntensity,
    userCtLevel
  );

  // Potencial dinâmico: atletas que jogaram e brilharam (gol/assistência) podem subir potencial oculto
  if (finalStamina) {
    for (const p of nextRoster) {
      if (typeof finalStamina[p.id] === 'number') {
        const st = nextPlayerStats[p.id];
        const contributed =
          st && (st.goals > 0 || st.assists > 0 || (st.cleanSheets ?? 0) > 0);
        if (p.age <= 25 && contributed && Math.random() < 0.18) {
          const curPot = p.potential ?? computeInitialPotential(p);
          p.potential = Math.min(97, curPot + 1);
        }
      }
    }
  }
  const nextClubRosters: Record<string, RosterPlayer[]> = {
    ...safeSeason.clubRosters,
    [season.userTeamId]: nextRoster,
  };
  // Outros clubes também evoluem/declinam normalmente (usando potencial fixo inicial + nível do CT de cada clube!)
  for (const [cid, otherRoster] of Object.entries(safeSeason.clubRosters)) {
    if (cid === season.userTeamId) continue;
    const otherCt = safeSeason.clubFacilities[cid]?.trainingCenter ?? 2;
    const { nextRoster: updatedOther } = applyRoundTraining(
      otherRoster,
      'Equilibrado',
      round,
      'Moderado',
      otherCt
    );
    nextClubRosters[cid] = updatedOther;
  }
  const nextTrainingLogs = [...logs, ...safeSeason.trainingLogs].slice(0, 25);

  // Verifica se há fase da Copa do Brasil intercalada logo após esta rodada (R8, R16, R24, R32)
  const triggeredCupStage = getCupStageForRound(round);
  let nextCup = safeSeason.cup;
  const nextCupStats: Record<string, PlayerSeasonStat> = {};
  for (const [k, v] of Object.entries(safeSeason.cupPlayerStats)) {
    nextCupStats[k] = { ...v };
  }
  let pendingCupStage: Exclude<CupStage, 'Encerrada'> | null = null;
  let nextRestDays = 6;

  if (triggeredCupStage && nextCup.stage === triggeredCupStage) {
    const userMatch = getUserCupMatch(nextCup, season.userTeamId);
    if (userMatch && !nextCup.userEliminated) {
      // Intercala o jogo real do usuário na Copa do Brasil no meio de semana (apenas 3 dias de descanso!)
      pendingCupStage = triggeredCupStage;
      nextRestDays = 3;
    } else {
      // Usuário já eliminado: simula a fase da Copa em background
      const simCup = playCupStage(
        nextCup,
        SERIE_A_TEAMS,
        season.userTeamId,
        undefined,
        undefined,
        nextClubRosters,
        safeSeason.playerCondition
      );
      nextCup = simCup.nextCup;
      Object.assign(allPlayedStamina, simCup.aiFinalStamina);
      for (const pm of simCup.playedMatchStates) {
        accumulateEventsStats(
          nextCupStats,
          pm.matchState,
          pm.homeTeam,
          pm.awayTeam,
          nextClubRosters
        );
      }
    }
  }

  // Aplica fadiga acumulada + recuperação para TODOS os 20 clubes conforme dias de descanso!
  const nextCondition = applyPostMatchRecoveryAllClubs(
    nextClubRosters,
    safeSeason.playerCondition,
    allPlayedStamina,
    nextRestDays,
    season.userTeamId,
    safeSeason.trainingIntensity
  );

  // Departamento Médico (decrementa lesionados antigos + adiciona novos lesionados)
  const nextInjuries = updateMedicalDept(safeSeason.userInjuries, newInjuredIds);

  // Atualiza Confiança da Diretoria e Moral do Elenco conforme resultado e meta
  const lastResult = nextRecentForm[nextRecentForm.length - 1]?.result;
  const currentPos =
    sortedStandings.findIndex((s) => s.clubId === season.userTeamId) + 1;
  const onTarget = currentPos > 0 && currentPos <= safeSeason.seasonObjective.targetMaxPos;

  let confDelta = onTarget ? 1 : currentPos > safeSeason.seasonObjective.targetMaxPos + 4 ? -3 : -1;
  let moraleDelta = 0;
  if (lastResult === 'V') {
    confDelta += 4;
    moraleDelta += 6;
  } else if (lastResult === 'D') {
    confDelta -= 5;
    moraleDelta -= 7;
  } else if (lastResult === 'E') {
    moraleDelta += 1;
  }

  const nextConfidence = Math.max(10, Math.min(100, safeSeason.boardConfidence + confDelta));
  const nextMorale = Math.max(15, Math.min(100, safeSeason.teamMorale + moraleDelta));

  // Gera manchetes automáticas da rodada
  const newNews: NewsItem[] = [];
  const lastEntry = nextRecentForm[nextRecentForm.length - 1];
  if (lastEntry) {
    const verb =
      lastEntry.result === 'V'
        ? 'vence'
        : lastEntry.result === 'D'
        ? 'perde para'
        : 'empata com';
    const userTeamName = getTeamById(season.userTeamId).shortName;
    newNews.push({
      id: `news-r${round}-res-${Date.now()}`,
      round,
      category: 'match',
      title: `${userTeamName} ${verb} ${lastEntry.opponentShort} (${lastEntry.score})`,
      body: `Após a Rodada ${round}, o clube ocupa a ${currentPos}ª posição na Série A.`,
    });
  }
  if (newInjuredIds && newInjuredIds.length > 0) {
    const names = newInjuredIds
      .map((id) => nextRoster.find((p) => p.id === id)?.name)
      .filter(Boolean)
      .join(', ');
    if (names) {
      newNews.push({
        id: `news-r${round}-dm-${Date.now()}`,
        round,
        category: 'injury',
        title: `Departamento Médico acionado`,
        body: `${names} sofreu lesão na Rodada ${round} e vai desfalcar a equipe.`,
      });
    }
  }
  if (logs.length > 0) {
    const topLog = logs[0];
    newNews.push({
      id: `news-r${round}-tr-${Date.now()}`,
      round,
      category: 'training',
      title: `${topLog.playerName} em destaque nos treinos`,
      body: `${topLog.detail} (Foco: ${safeSeason.trainingFocus}).`,
    });
  }
  if (pendingCupStage) {
    newNews.push({
      id: `news-r${round}-cup-${Date.now()}`,
      round,
      category: 'cup',
      title: `Semana de Copa do Brasil: ${pendingCupStage}!`,
      body: `Mata-mata em jogo único no meio de semana (apenas 3 dias de descanso).`,
    });
  }

  // 1. Avança relatórios de olheiros individuais
  const nextScoutReports: Record<string, ScoutReport> = {};
  let completedReportsCount = 0;
  for (const [pid, rep] of Object.entries(safeSeason.scoutReports)) {
    if (rep.completed) {
      nextScoutReports[pid] = rep;
    } else {
      const rem = rep.roundsLeft - 1;
      if (rem <= 0) {
        nextScoutReports[pid] = { ...rep, roundsLeft: 0, completed: true };
        completedReportsCount += 1;
      } else {
        nextScoutReports[pid] = { ...rep, roundsLeft: rem };
      }
    }
  }
  if (completedReportsCount > 0) {
    newNews.push({
      id: `news-r${round}-scout-${Date.now()}`,
      round,
      category: 'board',
      title: `${completedReportsCount} relatório(s) de olheiro pronto(s)!`,
      body: `Confira OVR e faixa de potencial revelados na aba Mercado.`,
    });
  }

  // 2. Avança pedidos de busca (ScoutAssignments)
  const nextAssignments: ScoutAssignment[] = [];
  for (const asg of safeSeason.scoutAssignments) {
    if (asg.completed) {
      nextAssignments.push(asg);
      continue;
    }
    const rem = asg.roundsLeft - 1;
    if (rem <= 0) {
      const resolved = resolveScoutAssignment(
        asg,
        nextClubRosters,
        safeSeason.freeAgents,
        season.userTeamId
      );
      nextAssignments.push(resolved);
      // Também revela os jogadores encontrados no mapa de scoutReports!
      for (const found of resolved.foundPlayers) {
        const list =
          found.clubId === 'free-agent'
            ? safeSeason.freeAgents
            : nextClubRosters[found.clubId] ?? [];
        const pObj = list.find((x) => x.id === found.playerId);
        if (pObj) {
          nextScoutReports[pObj.id] = {
            playerId: pObj.id,
            scoutId: resolved.scoutId,
            scoutName: resolved.scoutName,
            scoutLevel: resolved.scoutLevel,
            roundsLeft: 0,
            completed: true,
            estPotMin: found.estPotMin,
            estPotMax: found.estPotMax,
            knownOvr: pObj.ovr,
            knownValue: Math.round(
              Math.max(1.2, Math.pow(Math.max(1, pObj.ovr - 70), 1.95) * 0.22) *
                10
            ) / 10,
          };
        }
      }
      newNews.push({
        id: `news-r${round}-asg-${asg.id}`,
        round,
        category: 'board',
        title: `Olheiro ${resolved.scoutName} entregou relatório`,
        body: `${resolved.foundPlayers.length} atleta(s) encontrado(s) para o pedido (${resolved.criteria.sector}).`,
      });
    } else {
      nextAssignments.push({ ...asg, roundsLeft: rem });
    }
  }

  // 3. Processa parcelas de compras/vendas vencidas nesta rodada
  const nextRoundNum = isFinished ? 38 : round + 1;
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

  // 4. Janela de transferências (por DATA real!): propostas da IA + mercado IA x IA
  const windowNext = getTransferWindowStatus(nextRoundNum, safeSeason.year);
  let nextIncomingOffers = [...safeSeason.incomingOffers];
  let finalRosters = nextClubRosters;
  let nextTransfers = [...safeSeason.transfers];

  if (windowNext.isOpen && !isFinished) {
    const newOffer = maybeGenerateIncomingOffer({
      round: nextRoundNum,
      userTeamId: season.userTeamId,
      userRoster: nextRoster,
      transferListedIds: safeSeason.transferListedIds,
      allTeams: SERIE_A_TEAMS,
      existingOffers: nextIncomingOffers,
    });
    if (newOffer) {
      nextIncomingOffers = [newOffer, ...nextIncomingOffers];
      newNews.push({
        id: `news-r${round}-offer-${newOffer.id}`,
        round,
        category: 'board',
        title: `Proposta recebida por ${newOffer.playerName}!`,
        body: `${newOffer.fromClubName} ofereceu R$ ${newOffer.amount.toFixed(1).replace('.', ',')}M. Responda na aba Mercado.`,
      });
    }

    const aiMarket = simulateAiToAiTransfers({
      round: nextRoundNum,
      userTeamId: season.userTeamId,
      clubRosters: finalRosters,
      allTeams: SERIE_A_TEAMS,
    });
    finalRosters = aiMarket.nextRosters;
    if (aiMarket.newTransfers.length > 0) {
      nextTransfers = [...aiMarket.newTransfers, ...nextTransfers].slice(0, 60);
    }
  } else if (!windowNext.isOpen) {
    // Janela fechou: limpa ofertas pendentes antigas
    nextIncomingOffers = [];
  }

  const nextNewsFeed = [...newNews, ...safeSeason.newsFeed].slice(0, 30);
  const completedDateIso = getRoundDateIso(round, safeSeason.year);
  const nextDateIso = addDaysIso(completedDateIso, 1);
  const upcomingMatchIso = pendingCupStage
    ? getCupStageDateIso(pendingCupStage, safeSeason.year)
    : isFinished
    ? null
    : getRoundDateIso(nextRoundNum, safeSeason.year);
  const computedRestDays = upcomingMatchIso
    ? Math.max(0, diffDaysIso(nextDateIso, upcomingMatchIso))
    : 0;

  return {
    ...safeSeason,
    currentRound: nextRoundNum,
    currentDateIso: nextDateIso,
    isFinished,
    fixtures: nextFixtures,
    standings: sortedStandings,
    playerStats: nextPlayerStats,
    cupPlayerStats: nextCupStats,
    userRecentForm: nextRecentForm,
    userYellowCards: nextYellows,
    userSuspendedIds: Array.from(nextSuspended),
    userInjuries: nextInjuries,
    boardConfidence: nextConfidence,
    teamMorale: nextMorale,
    lastRoundResults: roundResults,
    budget:
      Math.round(
        (safeSeason.budget + endSeasonPrize + installmentBudgetDelta) * 10
      ) / 10,
    clubRosters: finalRosters,
    transfers: nextTransfers,
    trainingLogs: nextTrainingLogs,
    cup: nextCup,
    pendingCupStage,
    playerCondition: nextCondition,
    nextRestDays: computedRestDays,
    newsFeed: nextNewsFeed,
    scoutReports: nextScoutReports,
    scoutAssignments: nextAssignments.slice(0, 12),
    incomingOffers: nextIncomingOffers,
    installments: nextInstallments,
  };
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
  penalties?: { home: number; away: number }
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
    SERIE_A_TEAMS,
    safe.userTeamId,
    userMatchState,
    penalties,
    safe.clubRosters,
    safe.playerCondition
  );

  const nextCupStats: Record<string, PlayerSeasonStat> = {};
  for (const [k, v] of Object.entries(safe.cupPlayerStats)) {
    nextCupStats[k] = { ...v };
  }
  for (const pm of playedMatchStates) {
    accumulateEventsStats(
      nextCupStats,
      pm.matchState,
      pm.homeTeam,
      pm.awayTeam,
      safe.clubRosters
    );
  }

  const combinedStamina: Record<string, number> = {
    ...aiFinalStamina,
    ...(finalStamina ?? {}),
  };
  const nextCondition = applyPostMatchRecoveryAllClubs(
    safe.clubRosters,
    safe.playerCondition,
    combinedStamina,
    3,
    safe.userTeamId,
    safe.trainingIntensity
  );
  const nextInjuries = updateMedicalDept(safe.userInjuries, newInjuredIds);

  const advanced = userPrize > 0;
  const nextConfidence = Math.max(
    10,
    Math.min(100, safe.boardConfidence + (advanced ? 7 : -6))
  );
  const nextMorale = Math.max(
    15,
    Math.min(100, safe.teamMorale + (advanced ? 8 : -7))
  );

  const cupNews: NewsItem = {
    id: `news-cup-${safe.pendingCupStage}-${Date.now()}`,
    round: safe.currentRound,
    category: 'cup',
    title: advanced
      ? `Classificado na Copa do Brasil (${safe.pendingCupStage})!`
      : `Eliminado na Copa do Brasil (${safe.pendingCupStage})`,
    body: userMatchSummary || 'Confronto encerrado na Copa do Brasil.',
  };

  const playedCupDateIso = safe.pendingCupStage
    ? getCupStageDateIso(safe.pendingCupStage, safe.year)
    : safe.currentDateIso;
  const nextDateIso = addDaysIso(playedCupDateIso, 1);
  const nextLeagueDateIso = safe.isFinished
    ? null
    : getRoundDateIso(safe.currentRound, safe.year);
  const computedRestDays = nextLeagueDateIso
    ? Math.max(0, diffDaysIso(nextDateIso, nextLeagueDateIso))
    : 0;

  return {
    nextSeason: {
      ...safe,
      currentDateIso: nextDateIso,
      cup: nextCup,
      cupPlayerStats: nextCupStats,
      pendingCupStage: null,
      budget: Math.round((safe.budget + userPrize) * 10) / 10,
      playerCondition: nextCondition,
      userInjuries: nextInjuries,
      boardConfidence: nextConfidence,
      teamMorale: nextMorale,
      nextRestDays: computedRestDays,
      newsFeed: [cupNews, ...safe.newsFeed].slice(0, 30),
    },
    userPrize,
    summary: userMatchSummary,
  };
}

export interface SingleSimMatchSummary {
  id: string;
  competition: 'Brasileirão' | 'Copa do Brasil';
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
  const cur = ensureSeasonExtras(season);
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
    const userInput = createMatchTeamInput(userTeam, userLineup);
    const oppInput = createDynamicClubInput(
      oppTeam,
      cur.clubRosters,
      cur.playerCondition
    );
    const world = createSim2DWorld(
      isHome ? userInput : oppInput,
      isHome ? oppInput : userInput,
      cur.playerCondition,
      cur.teamMorale,
      userSide
    );
    fastForwardSim2D(world);

    const finalStamina = extractHomeFinalStamina(world);
    const injuredIds = world.subs[userSide].injuredIds;
    const res = completePendingCupMatch(
      cur,
      world.state,
      finalStamina,
      injuredIds
    );
    const playedCup = res.nextSeason.cup.matches.find(
      (m) => m.id === cupMatch.id
    );
    const hg = world.state.score.home;
    const ag = world.state.score.away;
    const myG = isHome ? hg : ag;
    const opG = isHome ? ag : hg;
    const userResult: 'V' | 'E' | 'D' =
      playedCup?.winnerId === cur.userTeamId
        ? 'V'
        : myG === opG
        ? 'D'
        : myG > opG
        ? 'V'
        : 'D';

    return {
      nextSeason: res.nextSeason,
      match: {
        id: `sim-cup-${stage}-${Date.now()}`,
        competition: 'Copa do Brasil',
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
  const userInput = createMatchTeamInput(userTeam, userLineup);
  const oppInput = createDynamicClubInput(
    oppTeam,
    cur.clubRosters,
    cur.playerCondition
  );

  const world = createSim2DWorld(
    isHome ? userInput : oppInput,
    isHome ? oppInput : userInput,
    cur.playerCondition,
    cur.teamMorale,
    userSide
  );
  fastForwardSim2D(world);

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
  const nextSeason = completeCurrentRound(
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
      competition: 'Brasileirão',
      label: `Rodada ${rNum}`,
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

  // Já é dia de jogo (ou temporada encerrada): não pula a partida
  if ((nextMatchIso && safe.currentDateIso >= nextMatchIso) || (safe.isFinished && !safe.pendingCupStage)) {
    return {
      nextSeason: safe,
      dateIso: safe.currentDateIso,
      reachedMatchDay: Boolean(nextMatchIso && safe.currentDateIso >= nextMatchIso),
      dayNotes: [],
    };
  }

  const nextDateIso = addDaysIso(safe.currentDateIso, 1);
  const dayNotes: string[] = [];

  // 1. Recuperação física diária em todos os clubes
  const dailyBaseRec =
    safe.trainingIntensity === 'Leve'
      ? 6
      : safe.trainingIntensity === 'Intenso'
      ? 3
      : 4.5;
  const nextCondition: Record<string, number> = { ...safe.playerCondition };
  for (const [clubId, roster] of Object.entries(safe.clubRosters)) {
    const rec = clubId === safe.userTeamId ? dailyBaseRec : 4.5;
    for (const p of roster) {
      const cur = nextCondition[p.id] ?? 100;
      if (cur < 100) {
        const ageMod = p.age >= 33 ? -1 : p.age <= 22 ? 1 : 0;
        nextCondition[p.id] = Math.min(100, Math.round(cur + Math.max(1, rec + ageMod)));
      }
    }
  }

  // 2. Micro-sessão diária de treino (chance proporcional a ~1/8 da semana para dar vida ao avanço diário)
  const userRoster = safe.clubRosters[safe.userTeamId] ?? [];
  const nextClubRosters = { ...safe.clubRosters };
  let nextTrainingLogs = safe.trainingLogs;
  let nextNewsFeed = safe.newsFeed;
  const ctLevel = safe.clubFacilities[safe.userTeamId]?.trainingCenter ?? 5;

  if (Math.random() < 0.16 && userRoster.length > 0) {
    const trainRes = applyRoundTraining(
      userRoster,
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
      nextClubRosters[safe.userTeamId] = updatedRoster;
      nextTrainingLogs = [
        { ...firstLog, id: `tr-day-${nextDateIso}-${firstLog.playerName}` },
        ...safe.trainingLogs,
      ].slice(0, 25);
      dayNotes.push(`${firstLog.playerName}: ${firstLog.detail}`);
      nextNewsFeed = [
        {
          id: `news-day-tr-${nextDateIso}-${firstLog.playerName}`,
          round: safe.currentRound,
          category: 'training' as const,
          title: `Destaque no treino (${formatDateIsoShort(nextDateIso)})`,
          body: `${firstLog.playerName} (${firstLog.change}) — ${firstLog.detail}.`,
        },
        ...safe.newsFeed,
      ].slice(0, 30);
    }
  }

  const daysLeft = nextMatchIso
    ? Math.max(0, diffDaysIso(nextDateIso, nextMatchIso))
    : 0;
  const reachedMatchDay = Boolean(nextMatchIso && nextDateIso >= nextMatchIso);

  const nextSeason: SeasonState = {
    ...safe,
    currentDateIso: nextDateIso,
    playerCondition: nextCondition,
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
  if (season.isFinished && !season.pendingCupStage) return true;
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
  const safe = ensureSeasonExtras(season);
  if (hasReachedDateTarget(safe, targetDateIso)) return null;

  if (isMatchDay(safe)) {
    const matchStep = simulateSingleNextMatch(safe, userLineup);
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
  const MAX_STEPS = 45;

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

    const userTeam = getTeamById(cur.userTeamId);
    const userRoster = cur.clubRosters[cur.userTeamId] ?? [];

    if (cur.pendingCupStage) {
      const stage = cur.pendingCupStage;
      const cupMatch = getUserCupMatch(cur.cup, cur.userTeamId);
      if (!cupMatch) {
        cur = { ...cur, pendingCupStage: null };
        continue;
      }
      const isHome = cupMatch.homeTeamId === cur.userTeamId;
      const oppTeam = getTeamById(
        isHome ? cupMatch.awayTeamId : cupMatch.homeTeamId
      );
      const userInput = createMatchTeamInput(userTeam, userLineup);
      const oppInput = createMatchTeamInput(oppTeam);
      const simState = simulateFullMatch(
        isHome ? userInput : oppInput,
        isHome ? oppInput : userInput
      );

      // Estamina aproximada dos titulares após simulação rápida
      const finalStamina: Record<string, number> = {};
      for (const p of userInput.starters) {
        const prev = cur.playerCondition[p.id] ?? 100;
        finalStamina[p.id] = Math.max(
          35,
          Math.round(prev - (p.isGoalkeeper ? 8 : 26 + Math.random() * 14))
        );
      }
      const injuredIds: string[] = [];
      if (Math.random() < 0.14 && userInput.starters.length > 0) {
        const outfield = userInput.starters.filter((p) => !p.isGoalkeeper);
        const unlucky = outfield[Math.floor(Math.random() * outfield.length)];
        if (unlucky) injuredIds.push(unlucky.id);
      }

      const res = completePendingCupMatch(
        cur,
        simState,
        finalStamina,
        injuredIds
      );
      cur = res.nextSeason;
      simulatedCount += 1;
      summaryLines.push(`Copa (${stage}): ${res.summary || `${simState.score.home}×${simState.score.away}`}`);
      continue;
    }

    // Simula rodada atual do Brasileirão
    const curFix = getCurrentUserFixture(cur);
    if (!curFix) break;
    const isHome = curFix.homeTeamId === cur.userTeamId;
    const oppTeam = getTeamById(isHome ? curFix.awayTeamId : curFix.homeTeamId);
    const userInput = createMatchTeamInput(userTeam, userLineup);
    const oppInput = createDynamicClubInput(
      oppTeam,
      cur.clubRosters,
      cur.playerCondition
    );
    const simState = simulateFullMatch(userInput, oppInput);

    const finalStamina: Record<string, number> = {};
    for (const p of userInput.starters) {
      const prev = cur.playerCondition[p.id] ?? 100;
      finalStamina[p.id] = Math.max(
        35,
        Math.round(prev - (p.isGoalkeeper ? 8 : 24 + Math.random() * 15))
      );
    }
    const injuredIds: string[] = [];
    if (Math.random() < 0.12 && userRoster.length > 0) {
      const outfield = userInput.starters.filter((p) => !p.isGoalkeeper);
      const unlucky = outfield[Math.floor(Math.random() * outfield.length)];
      if (unlucky) injuredIds.push(unlucky.id);
    }

    const rNum = cur.currentRound;
    cur = completeCurrentRound(cur, simState, finalStamina, injuredIds);
    simulatedCount += 1;
    summaryLines.push(
      `R${rNum}: ${userTeam.shortName} ${simState.score.home}×${simState.score.away} ${oppTeam.shortName}`
    );
  }

  return { nextSeason: cur, simulatedCount, summaryLines };
}

export function getTopScorers(
  season: SeasonState,
  limit = 6,
  competition: 'league' | 'cup' = 'league'
): PlayerSeasonStat[] {
  const source =
    competition === 'cup' ? season.cupPlayerStats ?? {} : season.playerStats;
  return Object.values(source)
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
  return Object.values(source)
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
  return Object.values(source)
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
  return Object.values(source)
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
 * - Potencial dinâmico anual (sobe para quem jogou bem/fez G/A, cai se encostado)
 * - Aposentadoria de veteranos (37+)
 * - Nova fornada da Categoria de Base (Sub-20)
 * - Registro na Sala de Troféus / Histórico da Carreira
 */
export function startNextSeason(prevSeason: SeasonState): SeasonState {
  const safe = ensureSeasonExtras(prevSeason);
  const nextYear = safe.year + 1;
  const userId = safe.userTeamId;

  const finalPos =
    safe.standings.findIndex((s) => s.clubId === userId) + 1 || 10;
  const userStanding = safe.standings.find((s) => s.clubId === userId);
  const leagueChamp = safe.standings[0]?.clubName ?? '—';
  const wonLeague = safe.standings[0]?.clubId === userId;
  const wonCup = safe.cup.championId === userId;

  const trophies: string[] = [];
  if (wonLeague) trophies.push(`Brasileirão ${safe.year}`);
  if (wonCup) trophies.push(`Copa do Brasil ${safe.year}`);

  const cupCampaign = wonCup
    ? 'Campeão'
    : safe.cup.userEliminated
    ? `Eliminado (${safe.cup.stage})`
    : safe.cup.stage;

  const clubTop = Object.values(safe.playerStats)
    .filter((s) => s.clubId === userId && s.goals > 0)
    .sort((a, b) => b.goals - a.goals)[0];

  const historyEntry: SeasonHistoryEntry = {
    year: safe.year,
    leaguePos: finalPos,
    leaguePoints: userStanding?.points ?? 0,
    leagueChampion: leagueChamp,
    cupCampaign,
    trophies,
    clubTopScorer: clubTop
      ? `${clubTop.playerName} (${clubTop.goals}G)`
      : undefined,
  };

  const nextRosters: Record<string, RosterPlayer[]> = {};
  const retiredUserNames: string[] = [];

  for (const [clubId, players] of Object.entries(safe.clubRosters)) {
    const aged: RosterPlayer[] = [];
    for (const p of players) {
      const nextAge = p.age + 1;
      const retireProb =
        nextAge >= 40 ? 0.8 : nextAge >= 38 ? 0.45 : nextAge >= 37 ? 0.2 : 0;
      const canRetire = aged.length + (players.length - aged.length) > 18;
      if (retireProb > 0 && canRetire && Math.random() < retireProb) {
        if (clubId === userId) retiredUserNames.push(`${p.name} (${p.age}a)`);
        continue;
      }

      const st = safe.playerStats[p.id];
      const ga = (st?.goals ?? 0) + (st?.assists ?? 0);
      const cs = st?.cleanSheets ?? 0;
      const matches = st?.matches ?? 0;
      let nextPot = p.potential ?? computeInitialPotential(p);

      // Potencial dinâmico anual APENAS para jogadores do seu clube!
      // Atletas de outros clubes mantêm seu potencial inicial fixo até chegarem ao seu time.
      if (clubId === userId && nextAge <= 25) {
        if (ga >= 10 || cs >= 10) nextPot = Math.min(97, nextPot + 2);
        else if (ga >= 5 || matches >= 15) nextPot = Math.min(97, nextPot + 1);
        else if (matches <= 2 && nextAge >= 21) nextPot = Math.max(p.ovr, nextPot - 1);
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
        age: nextAge,
        ovr: nextOvr,
        potential: Math.max(nextOvr, nextPot),
        stats: nextStats,
        ovrDelta: 0,
      });
    }
    nextRosters[clubId] = aged.sort((a, b) => b.ovr - a.ovr);
  }

  const freshBase = createSeason(userId, nextYear);
  const userRoster = nextRosters[userId] ?? freshBase.clubRosters[userId] ?? [];
  const nextObjective = computeSeasonObjective(userRoster);
  const userAcademyLvl = safe.clubFacilities[userId]?.youthAcademy ?? 2;
  const nextYouth = generateYouthProspects(userId, nextYear, 4, userAcademyLvl);

  const news: NewsItem[] = [
    {
      id: `news-newseason-${nextYear}`,
      round: 1,
      category: 'board',
      title: `Temporada ${nextYear} iniciada!`,
      body: `Nova meta da diretoria: ${nextObjective.label}. 4 novos jovens subiram para a base Sub-20.`,
    },
  ];
  if (retiredUserNames.length > 0) {
    news.push({
      id: `news-retire-${nextYear}`,
      round: 1,
      category: 'board',
      title: `Aposentadoria no elenco`,
      body: `Penduraram as chuteiras ao fim de ${safe.year}: ${retiredUserNames.join(', ')}.`,
    });
  }

  // Devolve jogadores emprestados (que não tiveram a opção de compra exercida) ao clube de origem
  for (const loan of safe.activeLoans) {
    const curList = nextRosters[loan.toClubId] ?? [];
    const borrowed = curList.find((p) => p.id === loan.playerId);
    if (borrowed) {
      nextRosters[loan.toClubId] = curList.filter((p) => p.id !== loan.playerId);
      const originList = nextRosters[loan.fromClubId] ?? [];
      if (!originList.some((p) => p.id === borrowed.id)) {
        nextRosters[loan.fromClubId] = [...originList, borrowed].sort(
          (a, b) => b.ovr - a.ovr
        );
      }
    }
  }

  return {
    ...freshBase,
    budget: safe.budget,
    clubRosters: nextRosters,
    seasonObjective: nextObjective,
    boardConfidence: 72,
    teamMorale: 72,
    trainingFocus: safe.trainingFocus,
    trainingIntensity: safe.trainingIntensity,
    youthAcademy: nextYouth,
    clubFacilities: safe.clubFacilities,
    careerHistory: [historyEntry, ...safe.careerHistory],
    freeAgents: generateFreeAgents(nextYear, 14),
    hiredScouts: safe.hiredScouts,
    availableScouts: safe.availableScouts,
    scoutReports: safe.scoutReports,
    scoutAssignments: [],
    incomingOffers: [],
    transferListedIds: [],
    activeLoans: [],
    installments: safe.installments.map((inst) => ({
      ...inst,
      nextDueRound: Math.max(2, inst.nextDueRound - 38),
    })),
    newsFeed: [...news, ...safe.newsFeed].slice(0, 30),
  };
}
