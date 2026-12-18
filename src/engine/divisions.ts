import {europeanTeams, rounds} from '../data/world';
import first from '../data/teams.json';
import second from '../data/serieB.json';
import type { Team } from '../types/game';
import type { Fixture, StandingEntry, SeasonState } from './seasonEngine';
import { academyReplacements } from './marketEngine';

export const SERIE_A_TEAMS = first as Team[];
export const SERIE_B_TEAMS = second as Team[];
export const CLUBS = [...SERIE_A_TEAMS, ...SERIE_B_TEAMS];
export const WORLD=[...CLUBS,...europeanTeams];
export type LeagueData={fixtures:Fixture[];standings:StandingEntry[];year?:number;lastChampionId?:string};
export function leagueData(s:SeasonState,name:string):LeagueData{
 if(name===s.leagueName)return {standings:s.standings,fixtures:s.fixtures,year:s.year};
 if(name===(s.leagueName==='Série A'?'Série B':'Série A'))return {standings:s.otherStandings,fixtures:s.otherFixtures,year:s.otherLeagueYear??s.year,lastChampionId:s.otherLastChampionId};
 return s.parallel?.[name]??{fixtures:[],standings:[]};
}
// A temporada do usuário pode acabar enquanto outra liga ainda está em andamento.
export function completedLeague(s:SeasonState,name:string) {
  const data=leagueData(s,name);
  const year=data.year??s.year;
  const winner=data.standings[0];
  if(winner && data.standings.every(r=>r.played>=rounds(name))) {
    return {id:winner.clubId,year,points:winner.points};
  }
  if(data.lastChampionId)return {id:data.lastChampionId,year:year-1};
}
const registry = new Map(WORLD.map(t => [t.id,t]));
const undecided: Team = {
  id: '', name: 'A definir', shortName: '—', crestStyle: 'generic',
  primaryColor: '#234968', secondaryColor: '#F2F5FF', accentColor: '#4DBFAA',
};

export function getTeamById(id: string | undefined | null): Team {
  if (typeof id !== 'string' || !id) return undecided;
  const team = registry.get(id);
  // Somente uma Copa já disputada no formato antigo pode referenciar estes IDs.
  if (!team && id.startsWith('copa-')) {
    const name = id.slice(5).replaceAll('-', ' ').replace(/\b[a-z]/g,c=>c.toUpperCase());
    return {id,name,shortName:name.slice(0,3).toUpperCase(),crestStyle:'generic',
      primaryColor:'#234968',secondaryColor:'#F2F5FF',accentColor:'#4DBFAA'};
  }
  if (!team) throw Error('Clube desconhecido: ' + id);
  return team;
}

export function legacyCupRoster(id: string, year: number) {
  if (typeof id !== 'string' || !id.startsWith('copa-')) return undefined;
  const phase = 2;
  return academyReplacements(id, year, [], 2 + phase, false).map((p,i) => ({
    ...p, number: i + 1, age: p.age + 4 + i % 9, ovr: Math.min(p.potential ?? 70, p.ovr + phase),
  }));
}

export function playoffFixtures(table: StandingEntry[]): Fixture[] {
  return [39,40].flatMap(round => [2,3].map((i,j) => {
    const higher = table[i].clubId, lower = table[7-i].clubId;
    return { id: 'acesso-' + round + '-' + j, round, played: false,
      homeTeamId: round === 39 ? lower : higher, awayTeamId: round === 39 ? higher : lower };
  }));
}

export function promoted(table: StandingEntry[], games: Fixture[]) {
  const ids = table.slice(0,2).map(r => r.clubId);
  for (const back of games.filter(f => f.round === 40 && f.played)) {
    const firstLeg = games.find(f => f.round === 39 && f.played && f.homeTeamId === back.awayTeamId);
    if (!firstLeg) continue;
    // Empate no agregado favorece o mandante da volta (melhor campanha).
    ids.push(back.homeGoals! + firstLeg.awayGoals! >= back.awayGoals! + firstLeg.homeGoals!
      ? back.homeTeamId : back.awayTeamId);
  }
  return ids;
}

export function nextTopFlight(season: SeasonState) {
  const top=leagueData(season,'Série A').standings;
  const lower=leagueData(season,'Série B');
  const up=promoted(lower.standings,lower.fixtures);
  if (!season.isFinished || up.length !== 4) return top.map(t => t.clubId);
  return [...top.slice(0,16).map(t => t.clubId), ...up];
}
