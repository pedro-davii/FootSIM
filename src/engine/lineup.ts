import { getSquadForClub, FORMATION_SLOTS, Player } from '../data/squadMock';
import type { TeamLineupConfig } from '../types/match';
import type { SeasonState } from './seasonEngine';

// A tática preserva escolhas temporariamente indisponíveis. A partida usa só aptos.
export function resolveLineup(
  season: SeasonState,
  saved?: TeamLineupConfig,
  forMatch = true, opponent?:string
): TeamLineupConfig {
  const blocked = new Set(forMatch
    ? [...season.userSuspendedIds, ...Object.keys(season.userInjuries)]
    : []);
  const roster = season.clubRosters[season.userTeamId].filter(p => !blocked.has(p.id)&&!(forMatch&&opponent&&p.restrictedClubs?.includes(opponent)));
  const base = saved ?? {
    ...getSquadForClub(season.userTeamId),
    formation: '4-3-3' as const,
    slots: FORMATION_SLOTS['4-3-3'],
    tacticalStyle: 'Equilibrado' as const,
  };
  const available = new Map(roster.map(p => [p.id, p]));
  function take(p: Player): Player | undefined {
    const live = available.get(p.id);
    if (!live) return;
    available.delete(p.id);
    return { ...live, name: p.name, number: live.number ?? p.number };
  }
  const starters = Array.from({ length: 11 }, (_, i) => {
    const p = base.starters[i];
    return p && take(p);
  });
  // Reserva primeiro os titulares válidos para não deslocá-los ao preencher buracos.
  function replace(previous: Player | undefined, index: number) {
    const position = base.effectivePositions?.[index] ?? previous?.position;
    const gk = position === 'GOL' || (index === 0 && !position);
    const pool = [...available.values()];
    const best = pool.find(p => p.isGoalkeeper === gk && p.positions?.includes(position ?? ''))
      ?? pool.find(p => p.isGoalkeeper === gk) ?? pool[0];
    return best && take({ ...best, number: best.number ?? index + 1 });
  }
  const present = (p: Player | undefined): p is Player => !!p;
  const eleven = starters.map((p, i) => p ?? replace(base.starters[i], i)).filter(present);
  const bench = base.bench.map(take).filter(present);
  while (bench.length < 7 && available.size) {
    const reserveGk = bench.some(p => p.isGoalkeeper)
      ? undefined : [...available.values()].find(p => p.isGoalkeeper);
    const next = reserveGk
      ? take({ ...reserveGk, number: reserveGk.number ?? 12 })
      : replace(undefined, 11 + bench.length);
    if (!next) break;
    bench.push(next);
  }
  const setPieceTakers = { ...base.setPieceTakers };
  for (const key of Object.keys(setPieceTakers) as (keyof typeof setPieceTakers)[]) {
    if (!eleven.some(p => p.id === setPieceTakers[key])) delete setPieceTakers[key];
  }
  return { ...base, starters: eleven, bench, setPieceTakers };
}
