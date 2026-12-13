import { buildBestSquadFromRoster } from '../data/squadMock';
import { Team } from '../types/game';
import { MatchState } from '../types/match';
import { RosterPlayer } from './marketEngine';
import { createMatchTeamInput, simulateFullMatch } from './matchEngine';

export type CupStage = 'Oitavas' | 'Quartas' | 'Semifinal' | 'Final' | 'Encerrada';

/** Rodada do Brasileirão após a qual cada fase da Copa do Brasil é disputada */
export const CUP_SCHEDULE_AFTER_ROUND: Record<
  Exclude<CupStage, 'Encerrada'>,
  number
> = {
  Oitavas: 8,
  Quartas: 16,
  Semifinal: 24,
  Final: 32,
};

export function getCupStageForRound(
  completedRound: number
): Exclude<CupStage, 'Encerrada'> | null {
  for (const [stage, round] of Object.entries(CUP_SCHEDULE_AFTER_ROUND)) {
    if (round === completedRound) {
      return stage as Exclude<CupStage, 'Encerrada'>;
    }
  }
  return null;
}

export function getUserCupMatch(
  cup: CupState,
  userTeamId: string
): CupMatch | undefined {
  if (cup.stage === 'Encerrada') return undefined;
  return cup.matches.find(
    (m) =>
      m.stage === cup.stage &&
      !m.played &&
      (m.homeTeamId === userTeamId || m.awayTeamId === userTeamId)
  );
}

export interface CupMatch {
  id: string;
  stage: Exclude<CupStage, 'Encerrada'>;
  homeTeamId: string;
  awayTeamId: string;
  played: boolean;
  homeGoals?: number;
  awayGoals?: number;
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
}

export const CUP_PRIZES: Record<Exclude<CupStage, 'Encerrada'>, number> = {
  Oitavas: 4.0,
  Quartas: 8.0,
  Semifinal: 15.0,
  Final: 40.0,
};

const NEXT_STAGE: Record<Exclude<CupStage, 'Encerrada'>, CupStage> = {
  Oitavas: 'Quartas',
  Quartas: 'Semifinal',
  Semifinal: 'Final',
  Final: 'Encerrada',
};

/**
 * Cria a chave da Copa do Brasil com 16 clubes da Série A (garantindo o clube do usuário).
 */
export function createCup(
  allTeams: Team[],
  userTeamId: string,
  year: number
): CupState {
  const others = allTeams
    .filter((t) => t.id !== userTeamId)
    .map((t) => t.id);

  for (let i = others.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = others[i];
    others[i] = others[j];
    others[j] = tmp;
  }

  const participants = [userTeamId, ...others.slice(0, 15)];
  // Embaralha todos os 16 para gerar confrontos aleatórios
  for (let i = participants.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = participants[i];
    participants[i] = participants[j];
    participants[j] = tmp;
  }

  const matches: CupMatch[] = [];
  for (let i = 0; i < 8; i += 1) {
    matches.push({
      id: `cup-oitavas-${i + 1}`,
      stage: 'Oitavas',
      homeTeamId: participants[i * 2],
      awayTeamId: participants[i * 2 + 1],
      played: false,
    });
  }

  return {
    name: 'Copa do Brasil',
    year,
    stage: 'Oitavas',
    matches,
    userEliminated: false,
  };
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
  playerCondition?: Record<string, number>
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
  const getTeam = (id: string) =>
    allTeams.find((t) => t.id === id) ?? allTeams[0];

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
      const hRoster = clubRosters?.[homeTeam.id];
      const aRoster = clubRosters?.[awayTeam.id];
      const hSquad = hRoster
        ? buildBestSquadFromRoster(hRoster, playerCondition)
        : undefined;
      const aSquad = aRoster
        ? buildBestSquadFromRoster(aRoster, playerCondition)
        : undefined;
      const hIn = createMatchTeamInput(homeTeam, hSquad);
      const aIn = createMatchTeamInput(awayTeam, aSquad);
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

    if (homeGoals > awayGoals) {
      m.winnerId = m.homeTeamId;
    } else if (awayGoals > homeGoals) {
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

  const nextStage = NEXT_STAGE[currentStage];
  let championId = cup.championId;

  if (nextStage === 'Encerrada') {
    championId = winners[0];
  } else {
    for (let i = 0; i < winners.length; i += 2) {
      updatedMatches.push({
        id: `cup-${nextStage.toLowerCase()}-${i / 2 + 1}`,
        stage: nextStage,
        homeTeamId: winners[i],
        awayTeamId: winners[i + 1],
        played: false,
      });
    }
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
