import { Team } from '../types/game';

export interface StandingRow {
  position: number;
  clubId?: string;
  clubName: string;
  played: number;
  goalDiff: number;
  points: number;
}

export interface UpcomingMatch {
  id: string;
  dateLabel: string;
  opponent: string;
  venue: 'Casa' | 'Fora';
  time: string;
}

export interface RecentMatch {
  id: string;
  result: 'V' | 'E' | 'D';
  score: string;
}

export interface CareerDashboardData {
  currentDateLabel: string;
  round: number;
  nextMatch: {
    opponent: string;
    dateTimeLabel: string;
    stadium: string;
  };
  standings: StandingRow[];
  upcomingMatches: UpcomingMatch[];
  recentForm: RecentMatch[];
}

const STADIUMS: Record<string, string> = {
  flamengo: 'Maracanã',
  fluminense: 'Maracanã',
  botafogo: 'Nilton Santos',
  vasco: 'São Januário',
};

const RIVALS: Record<string, string> = {
  flamengo: 'Botafogo',
  fluminense: 'Vasco da Gama',
  botafogo: 'Flamengo',
  vasco: 'Fluminense',
};

export function getCareerDashboardData(team: Team, seasonYear: number): CareerDashboardData {
  const rival = RIVALS[team.id] ?? 'Botafogo';
  const stadium = STADIUMS[team.id] ?? 'Maracanã';

  const standings: StandingRow[] = [
    { position: 1, clubName: 'Palmeiras', played: 11, goalDiff: 12, points: 26 },
    { position: 2, clubName: 'Cruzeiro', played: 11, goalDiff: 9, points: 24 },
    {
      position: 3,
      clubId: team.id,
      clubName: team.name,
      played: 11,
      goalDiff: 8,
      points: 22,
    },
    { position: 4, clubName: rival, played: 11, goalDiff: 6, points: 20 },
    { position: 5, clubName: 'Bahia', played: 11, goalDiff: 4, points: 18 },
  ];

  return {
    currentDateLabel: `SÁB 19 JUN ${seasonYear}`,
    round: 12,
    nextMatch: {
      opponent: rival,
      dateTimeLabel: 'Hoje, 19h30',
      stadium,
    },
    standings,
    upcomingMatches: [
      { id: 'u1', dateLabel: '23 JUN', opponent: 'Cruzeiro', venue: 'Fora', time: '21h00' },
      { id: 'u2', dateLabel: '27 JUN', opponent: 'Grêmio', venue: 'Casa', time: '16h00' },
    ],
    recentForm: [
      { id: 'r1', result: 'V', score: '2–0' },
      { id: 'r2', result: 'E', score: '1–1' },
      { id: 'r3', result: 'V', score: '3–1' },
      { id: 'r4', result: 'D', score: '0–1' },
      { id: 'r5', result: 'V', score: '2–1' },
    ],
  };
}
