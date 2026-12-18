import type { LoanRecord } from './transferMarketEngine';
import type { SeasonState } from './seasonEngine';
import type { RosterPlayer } from './marketEngine';

export const money = (n: number) => Math.round(n * 1e6) / 1e6;
export const ending = (l: LoanRecord) => l.terms?.end ?? (l.seasonYear ?? 0) + '-12-31';
export const parentLoan = (s: SeasonState, id: string, club: string) =>
  s.activeLoans.find((l) => l.playerId === id && l.toClubId === club);
export const forwarded = (s: SeasonState, l: LoanRecord) =>
  s.activeLoans.some((q) => q.playerId === l.playerId && q.fromClubId === l.toClubId);
export const holder = (s: SeasonState, id: string) =>
  s.activeLoans.find((l) => l.playerId === id && !forwarded(s, l))?.toClubId;
export const wage = (l: LoanRecord) => l.paidByBorrower ?? l.monthly ?? 0;
export const reserve = (l: LoanRecord) =>
  l.terms?.kind === 'mandatory' ? money(l.terms.price + (l.personal?.bonus ?? 0) / 1e6) : 0;
export const futureCash = (s: SeasonState, id: string) =>
  money((s.activeLoans ?? []).reduce((v, l) => v + (l.toClubId === id ? reserve(l) : 0), 0));
// A folha normal soma 100% no clube atual. Cada cessão devolve a parcela retida ao cedente.
export function loanAdjustment(loans: LoanRecord[] | undefined, id: string, future = false) {
  let sum = 0;
  for (const l of loans ?? []) {
    if (l.monthly == null) continue;
    const retained = l.monthly - wage(l);
    if (l.fromClubId === id) sum += retained;
    if (l.toClubId === id) {
      sum -= retained;
      if (future && l.terms?.kind === 'mandatory') {
        const child = loans?.find((q) => q.playerId === l.playerId && q.fromClubId === id);
        const current = wage(l) - (child ? wage(child) : 0);
        sum += Math.max(0, (l.personal?.salary ?? 0) - current);
      }
    }
  }
  return sum;
}
export const wageAdjustment = (s: SeasonState, id = s.userTeamId) => loanAdjustment(s.activeLoans, id, true);
export function eligible(roster: RosterPlayer[] | undefined, opponent?: string) {
  return opponent && roster?.some((p) => p.restrictedClubs?.includes(opponent))
    ? roster.filter((p) => !p.restrictedClubs?.includes(opponent))
    : roster;
}
