import { nationalCupName } from '../data/world';
import {eligible} from './loanLedger';
import { CLUBS, getTeamById, legacyCupRoster } from './divisions';
import { AI_CLUB_STYLES } from './matchBalance';
import { buildBestSquadFromRoster } from '../data/squadMock';
import { Team } from '../types/game';
import { MatchState } from '../types/match';
import { RosterPlayer } from './marketEngine';
import { createMatchTeamInput, simulateFullMatch } from './matchEngine';

export const CUP_SCHEDULE_AFTER_ROUND = {
  '1ª fase': 1, '2ª fase': 3, '3ª fase': 5, '4ª fase': 7,
  '5ª fase · ida': 10, '5ª fase · volta': 12,
  'Oitavas · ida': 15, 'Oitavas · volta': 18,
  'Quartas · ida': 21, 'Quartas · volta': 23,
  'Semifinal · ida': 26, 'Semifinal · volta': 29, Final: 32,
  Preliminar: 5, 'Segunda fase · ida': 10, 'Segunda fase · volta': 12,
  // Temporadas antigas com jogos únicos.
  Oitavas: 8, Quartas: 16, Semifinal: 24,
};
type Stage = keyof typeof CUP_SCHEDULE_AFTER_ROUND;
export type CupStage = Stage | 'Encerrada';
const knockout: Stage[] = ['Oitavas · ida','Oitavas · volta','Quartas · ida','Quartas · volta',
  'Semifinal · ida','Semifinal · volta','Final'];
const stages: Stage[] = ['Preliminar','Segunda fase · ida','Segunda fase · volta',...knockout];
const legacyStages: Stage[] = ['1ª fase','2ª fase','3ª fase','4ª fase','5ª fase · ida','5ª fase · volta',...knockout];
export function cupStages(cup: CupState): Stage[] {
  if (cup.stageOrder?.length) return cup.stageOrder;
  if (!cup.entries) return ['Oitavas','Quartas','Semifinal','Final'];
  return cup.entries.Preliminar ? stages : legacyStages;
}
export function getCupStageForRound(round: number, cup?: CupState) {
  return (cup ? cupStages(cup) : stages).find(s => CUP_SCHEDULE_AFTER_ROUND[s] === round) ?? null;
}
export function isFirstLeg(stage: string) { return stage.endsWith('· ida'); }
export function getUserCupMatch(cup: CupState, id: string) {
  return cup.matches.find(m => m.stage === cup.stage && !m.played && m.homeTeamId && m.awayTeamId &&
    (m.homeTeamId === id || m.awayTeamId === id));
}
export interface CupMatch {
  id: string;
  stage: Stage;
  homeTeamId: string;
  awayTeamId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
  // Placar da ida na perspectiva dos mandos da volta.
  carry?: { home: number; away: number };
  penalties?: { home: number; away: number };
  winnerId?: string;
}
export interface CupState {
  name: string;
  year: number;
  stage: CupStage;
  matches: CupMatch[];
  championId?: string;
  userEliminated: boolean;
  entries?: Partial<Record<Stage,string[]>>;
  stageOrder?: Stage[];
}
export const CUP_PRIZES: Record<Stage,number> = {
  '1ª fase':0.4,'2ª fase':0.8,'3ª fase':1.2,'4ª fase':1.6,
  '5ª fase · ida':0,'5ª fase · volta':2.5,
  'Oitavas · ida':0,'Oitavas · volta':4,
  'Quartas · ida':0,'Quartas · volta':8,
  'Semifinal · ida':0,'Semifinal · volta':15,
  Preliminar:1.6,'Segunda fase · ida':0,'Segunda fase · volta':2.5,
  Oitavas:4,Quartas:8,Semifinal:15,Final:40,
};

// RNC masculino de 2027, usado para separar os dois potes da fase de 32 clubes.
const ranking = new Map([
  'flamengo','palmeiras','corinthians','atletico-mg','vasco','fluminense','cruzeiro','bahia',
  'athletico-pr','sao-paulo','botafogo','gremio','internacional','santos','bragantino','fortaleza',
  'vitoria','juventude','mirassol','coritiba','atletico-go','ceara','goias','crb','chapecoense',
  'remo','sport','cuiaba','novorizontino','criciuma','operario-pr','vila-nova',
  'athletic-club','botafogo-sp',
  'nautico','sao-bernardo','maringa','ferroviaria','santa-cruz','inter-de-limeira',
].map((id,i) => [id,i]));
function shuffled(ids: string[]) {
  const a = [...ids];
  for (let i=a.length-1; i>0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a;
}

// Em saves antigos pode faltar um lado de um confronto. Reconstitui apenas
// as vagas vazias usando os inscritos e os classificados da fase anterior.
const checkedCups = new WeakSet<CupState>();
export function repairCup(cup: CupState): CupState {
  if (checkedCups.has(cup)) return cup;
  if (cup.matches.every(m => m.homeTeamId && m.awayTeamId)) {
    checkedCups.add(cup);
    return cup;
  }
  const matches = cup.matches.map(m=>({...m}));
  let previous: CupMatch[] = [];
  for (const stage of cupStages(cup)) {
    const games = matches.filter(m=>m.stage === stage);
    const assigned = new Set(games.flatMap(m=>[m.homeTeamId,m.awayTeamId]));
    const eligible = [...previous.map(m=>m.winnerId), ...cup.entries?.[stage] ?? []];
    const missing = [...new Set(eligible.filter((id): id is string => !!id && !assigned.has(id)))];
    for (const [i,game] of games.entries()) {
      if (game.homeTeamId && game.awayTeamId) continue;
      if (stage.endsWith('· volta')) {
        const first = previous.find(m=>m.homeTeamId===game.awayTeamId || m.awayTeamId===game.homeTeamId) ?? previous[i];
        if (first) {
          game.homeTeamId = first.awayTeamId;
          game.awayTeamId = first.homeTeamId;
        }
      } else {
        if (!game.homeTeamId) game.homeTeamId = missing.shift() ?? '';
        if (!game.awayTeamId) game.awayTeamId = missing.shift() ?? '';
      }
    }
    previous = games;
  }
  const fixed = {...cup,matches};
  checkedCups.add(fixed);
  return fixed;
}

function draw(stage: Stage, ids: string[]): CupMatch[] {
  const pool = shuffled([...new Set(ids.filter(Boolean))]);
  // Se um save incompleto deixar um número ímpar, registra uma folga explícita.
  if (pool.length % 2) {
    const bye = pool.pop()!;
    return [...draw(stage,pool),{id:'cup-'+stage+'-bye',stage,homeTeamId:bye,awayTeamId:'',played:false}];
  }
  const make = (a:string,b:string,i:number): CupMatch => {
    const [homeTeamId,awayTeamId] = Math.random()<0.5 ? [a,b] : [b,a];
    return {id:'cup-'+stage+'-'+i,stage,homeTeamId,awayTeamId,played:false};
  };
  if (stage === 'Segunda fase · ida' || stage === '5ª fase · ida') {
    const sorted = pool.sort((a,b) => (ranking.get(a) ?? Infinity) - (ranking.get(b) ?? Infinity));
    const half = Math.floor(sorted.length / 2);
    const bottom = shuffled(sorted.slice(half));
    return shuffled(sorted.slice(0,half)).map((a,i) => make(a,bottom[i],i));
  }
  return pool.slice(0, pool.length / 2).map((a,i) => make(a,pool[i+pool.length/2],i));
}

export function createEuropeanCup(leagueName: string, clubIds: string[], year: number): CupState {
  const pool = shuffled([...new Set(clubIds)]);
  const excess = Math.max(0, pool.length - 16);
  const prelimCount = excess * 2; // 20 clubes -> 8 jogam preliminar (4 vagas) + 12 nas oitavas; 18 clubes -> 4 jogam preliminar (2 vagas) + 14 nas oitavas
  const prelim = pool.slice(0, prelimCount);
  const byes = pool.slice(prelimCount);
  const stageOrder: Stage[] =
    leagueName === 'La Liga'
      ? ['Preliminar', 'Oitavas', 'Quartas', 'Semifinal · ida', 'Semifinal · volta', 'Final']
      : ['Preliminar', 'Oitavas', 'Quartas', 'Semifinal', 'Final'];
  const startStage: Stage = prelim.length >= 2 ? 'Preliminar' : 'Oitavas';
  return {
    name: nationalCupName(leagueName),
    year,
    stage: startStage,
    matches: draw(startStage, prelim.length >= 2 ? prelim : pool),
    userEliminated: false,
    stageOrder,
    entries: prelim.length >= 2 ? { Preliminar: prelim, Oitavas: byes } : { Oitavas: pool },
  };
}

export function createCup(top: Team[], _userTeamId: string, year: number, remaining: string[] = []): CupState {
  const first = top.map(t=>t.id);
  const lower = CLUBS.map(t=>t.id).filter(id=>!first.includes(id));
  // Na estreia usamos o RNC. Depois, as quatro melhores campanhas sem acesso.
  const ranked = lower.slice().sort((a,b)=>ranking.get(a)!-ranking.get(b)!);
  const byes = [...new Set([...remaining.filter(id=>lower.includes(id)),...ranked])].slice(0,4);
  const entries = {
    Preliminar:lower.filter(id=>!byes.includes(id)),
    'Segunda fase · ida':[...first,...byes],
  };
  return {name:'Copa do Brasil',year,stage:'Preliminar',entries,
    matches:draw('Preliminar',entries.Preliminar),userEliminated:false};
}

export function eligibleStage(cup:CupState,id:string,stage:Stage) {
  if (!cup.entries) return true;
  const sequence = cupStages(cup);
  const entry = sequence.findIndex(s => cup.entries?.[s]?.includes(id));
  return entry >= 0 && sequence.indexOf(stage) >= entry;
}

function simulatePenalties(): { home: number; away: number } {
  let h = 0;
  let a = 0;
  for (let i = 0; i < 5; i += 1) {
    if (Math.random() < 0.76) h += 1;
    if (Math.random() < 0.76) a += 1;
  }
  while (h === a) {
    const hs = Math.random() < 0.75 ? 1 : 0;
    const as = Math.random() < 0.75 ? 1 : 0;
    h += hs;
    a += as;
  }
  return { home: h, away: a };
}

/**
 * Simula a fase atual da Copa do Brasil (com disputa de pênaltis em caso de empate),
 * gera a próxima fase do mata-mata e retorna a premiação ganha pelo usuário (se avançar!).
 */
export function playCupStage(
  cup: CupState,
  allTeams: Team[],
  userTeamId: string,
  userPlayedMatchState?: MatchState,
  userPlayedPenalties?: { home: number; away: number },
  clubRosters?: Record<string, RosterPlayer[]>,
  playerCondition?: Record<string, number>,
  aiMorale: Record<string, number> = {}
): {
  nextCup: CupState;
  userPrize: number;
  userMatchSummary?: string;
  playedMatchStates: { matchState: MatchState; homeTeam: Team; awayTeam: Team }[];
  aiFinalStamina: Record<string, number>;
} {
  if (cup.stage === 'Encerrada') {
    return {
      nextCup: cup,
      userPrize: 0,
      playedMatchStates: [],
      aiFinalStamina: {},
    };
  }

  const currentStage = cup.stage;
  cup = repairCup(cup);
  const getTeam = (id: string) =>
    allTeams.find((t) => t.id === id) ?? getTeamById(id);

  const updatedMatches = cup.matches.map((m) => ({ ...m }));
  const stageMatches = updatedMatches.filter((m) => m.stage === currentStage);
  const winners: string[] = [];
  const playedMatchStates: {
    matchState: MatchState;
    homeTeam: Team;
    awayTeam: Team;
  }[] = [];
  const aiFinalStamina: Record<string, number> = {};
  let userPrize = 0;
  let userEliminated = cup.userEliminated;
  let userMatchSummary: string | undefined;

  for (const m of stageMatches) {
    // Sem adversário recuperável, a vaga fica com o único clube conhecido.
    if (!m.homeTeamId || !m.awayTeamId) {
      m.played = true;
      m.winnerId = m.homeTeamId || m.awayTeamId;
      if (m.winnerId && !isFirstLeg(currentStage)) winners.push(m.winnerId);
      continue;
    }
    const homeTeam = getTeam(m.homeTeamId);
    const awayTeam = getTeam(m.awayTeamId);
    const isUser =
      m.homeTeamId === userTeamId || m.awayTeamId === userTeamId;

    let homeGoals = 0;
    let awayGoals = 0;

    if (isUser && userPlayedMatchState) {
      homeGoals = userPlayedMatchState.score.home;
      awayGoals = userPlayedMatchState.score.away;
      playedMatchStates.push({
        matchState: userPlayedMatchState,
        homeTeam,
        awayTeam,
      });
    } else {
      const hRoster = eligible(clubRosters?.[homeTeam.id],awayTeam.id) ?? legacyCupRoster(homeTeam.id,cup.year);
      const aRoster = eligible(clubRosters?.[awayTeam.id],homeTeam.id) ?? legacyCupRoster(awayTeam.id,cup.year);
      const hSquad = hRoster
        ? buildBestSquadFromRoster(hRoster, playerCondition)
        : undefined;
      const aSquad = aRoster
        ? buildBestSquadFromRoster(aRoster, playerCondition)
        : undefined;
      const hIn = createMatchTeamInput(homeTeam, {
        ...hSquad, tacticalStyle: AI_CLUB_STYLES[homeTeam.id], morale: aiMorale[homeTeam.id],
      });
      const aIn = createMatchTeamInput(awayTeam, {
        ...aSquad, tacticalStyle: AI_CLUB_STYLES[awayTeam.id], morale: aiMorale[awayTeam.id],
      });
      const sim = simulateFullMatch(hIn, aIn);
      homeGoals = sim.score.home;
      awayGoals = sim.score.away;
      playedMatchStates.push({ matchState: sim, homeTeam, awayTeam });
      for (const p of [...hIn.starters, ...aIn.starters]) {
        const prev = playerCondition?.[p.id] ?? 100;
        aiFinalStamina[p.id] = Math.max(
          35,
          Math.round(prev - (p.isGoalkeeper ? 8 : 26 + Math.random() * 14))
        );
      }
    }

    m.played = true;
    m.homeGoals = homeGoals;
    m.awayGoals = awayGoals;

    const margin = homeGoals + (m.carry?.home ?? 0) - awayGoals - (m.carry?.away ?? 0);
    if (isFirstLeg(currentStage)) {
      if (isUser) userMatchSummary = homeTeam.shortName+' '+homeGoals+' × '+awayGoals+' '+awayTeam.shortName;
      continue;
    }
    if (margin > 0) {
      m.winnerId = m.homeTeamId;
    } else if (margin < 0) {
      m.winnerId = m.awayTeamId;
    } else {
      const pens =
        isUser && userPlayedPenalties
          ? {
              home: userPlayedPenalties.home,
              away: userPlayedPenalties.away,
            }
          : simulatePenalties();
      m.penalties = pens;
      m.winnerId = pens.home > pens.away ? m.homeTeamId : m.awayTeamId;
    }

    winners.push(m.winnerId);

    if (isUser) {
      const penTxt = m.penalties
        ? ` (${m.penalties.home}×${m.penalties.away} pên.)`
        : '';
      userMatchSummary = `${homeTeam.shortName} ${m.homeGoals} × ${m.awayGoals} ${awayTeam.shortName}${penTxt}`;
      if (m.winnerId === userTeamId) {
        userPrize = CUP_PRIZES[currentStage];
      } else {
        userEliminated = true;
      }
    }
  }

  const sequence = cupStages(cup);
  const nextStage = sequence.at(sequence.indexOf(currentStage)+1) ?? 'Encerrada';
  let championId = cup.championId;
  if (nextStage === 'Encerrada') championId = winners[0];
  else if (isFirstLeg(currentStage)) {
    for (const leg of stageMatches) updatedMatches.push({
      id:leg.id+'-volta', stage:nextStage, homeTeamId:leg.awayTeamId, awayTeamId:leg.homeTeamId,
      carry:leg.homeTeamId && leg.awayTeamId ? {home:leg.awayGoals!,away:leg.homeGoals!} : undefined,played:false,
    });
  } else {
    const extra = cup.entries?.[nextStage] ?? [];
    updatedMatches.push(...draw(nextStage,[...winners,...extra]));
  }
  return {
    nextCup: {
      ...cup,
      stage: nextStage,
      matches: updatedMatches,
      championId,
      userEliminated,
    },
    userPrize,
    userMatchSummary,
    playedMatchStates,
    aiFinalStamina,
  };
}
