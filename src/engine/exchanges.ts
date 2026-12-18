import type { SeasonState } from './seasonEngine';
import type { PersonalTerms } from './negotiations';
import { computePlayerMarketValue, RosterPlayer } from './marketEngine';
import { payroll, sign } from './contracts';
import { negotiationProfile, respondPlayer } from './playerTerms';
import { futureCash, wageAdjustment, money } from './loanLedger';
import { inExchange } from './marketLedger';

export type Exchange = { id: string; name: string; credit: number; terms: PersonalTerms };
export function exchangeEligible(s: SeasonState, q: RosterPlayer, except?: string) {
  return (
    q.contract?.clubId === s.userTeamId &&
    q.contract.expires >= s.currentDateIso &&
    !q.contract.blocked &&
    !s.activeLoans.some((l) => l.playerId === q.id) &&
    !s.incomingOffers.some((o) => o.playerId === q.id) &&
    !inExchange(s, q.id, except)
  );
}
export function exchangeValue(s: SeasonState, target: RosterPlayer, seller: string, q: RosterPlayer) {
  const peers = s.clubRosters[seller].filter((r) => r.id !== target.id && r.position === q.position);
  const ahead = peers.filter((r) => r.ovr >= q.ovr).length;
  const useful = peers.length === 0 || ahead === 0;
  const factor = (useful ? 0.93 : ahead === 1 ? 0.79 : 0.58) + (q.age <= 23 ? 0.05 : q.age >= 32 ? -0.13 : 0);
  return Math.round(computePlayerMarketValue(q) * factor * 10) / 10;
}
export const credit = (items?: Exchange[]) => money((items ?? []).reduce((v, x) => v + x.credit, 0));
export function checkExchange(
  s: SeasonState,
  target: RosterPlayer,
  seller: string,
  ids: string[],
  cash: number,
  saved?: Exchange[],
) {
  const buyer = s.userTeamId;
  const own = s.clubRosters[buyer];
  const roster = s.clubRosters[seller];
  const items: Exchange[] = [];
  const fail = (error: string) => ({ error, items, wages: 0 });
  if (!roster || seller === buyer || ids.length > 2 || new Set(ids).size !== ids.length)
    return fail('Escolha até dois jogadores diferentes.');
  const remaining = own.filter(
    (q) =>
      q.contract?.clubId === buyer &&
      !ids.includes(q.id) &&
      !s.incomingOffers.some((o) => o.playerId === q.id && o.decisionOn),
  );
  if (remaining.length + 1 < 18 || (!target.isGoalkeeper && !remaining.some((q) => q.isGoalkeeper)))
    return fail('Mantenha 18 atletas próprios e um goleiro após a troca.');
  if (roster.length - 1 + ids.length > 36) return fail('O clube de destino ficaria com o elenco cheio.');
  let wages = 0;
  const destination = roster.filter((q) => q.id !== target.id);
  for (const id of ids) {
    const q = own.find((r) => r.id === id);
    if (!q || !exchangeEligible(s, q, target.id)) return fail('Um dos jogadores da troca está indisponível.');
    const prior = saved?.find((x) => x.id === id);
    const profile = negotiationProfile(s, q, buyer, seller);
    const terms = prior?.terms ?? {
      ...profile.terms,
      salary: Math.max(q.contract!.monthly, Math.ceil(profile.terms.salary * 1.1)),
    };
    const amount = prior?.credit ?? exchangeValue(s, target, seller, q);
    if (
      !prior &&
      destination.filter((r) => r.position === q.position && r.ovr >= q.ovr + 3).length >=
        (q.isGoalkeeper ? 1 : 3)
    )
      return fail('O clube já tem opções melhores na posição de ' + q.name + '.');
    if (!prior && !respondPlayer(profile, terms, 100).accepted)
      return fail(q.name + ' recusou a mudança. Escolha outro jogador.');
    items.push({ id, name: q.name, credit: amount, terms });
    destination.push(q);
    wages += q.contract!.monthly;
  }
  let used = payroll(roster) - (target.contract?.monthly ?? 0) + wageAdjustment(s, seller);
  let available =
    (s.aiBudgets[seller] ?? 0) - futureCash(s, seller) + cash * (1 - (target.sellOn?.percent ?? 0) / 100);
  for (const race of Object.values(s.competitions ?? {}))
    for (const b of race.bids)
      if (b.buyer === seller) {
        used += b.terms.salary;
        available -= b.fee + b.terms.bonus / 1e6;
      }
  for (const o of s.incomingOffers)
    if (o.fromClubId === seller) {
      used += o.terms?.salary ?? 0;
      available -= o.amount + (o.terms?.bonus ?? 0) / 1e6;
    }
  for (const x of items) {
    used += x.terms.salary;
    available -= x.terms.bonus / 1e6;
  }
  if (used > s.wages.limits[seller]) return fail('O outro clube não tem espaço na folha para a troca.');
  if (available < 0) return fail('O outro clube precisa de mais dinheiro para cobrir as luvas.');
  return { items, wages, error: undefined };
}
// Só efetiva as saídas depois de validar e assinar a compra principal.
export function completeExchange(s: SeasonState, seller: string, items: Exchange[]) {
  const buyer = s.userTeamId;
  const ids = new Set(items.map((x) => x.id));
  const roster = s.clubRosters[buyer];
  const to = [...s.clubRosters[seller]];
  const listings = { ...s.loanListings };
  for (const x of items) {
    const q = roster.find((r) => r.id === x.id)!;
    const t = x.terms;
    const signed = sign({ ...q, sellOn: undefined }, seller, to, s.currentDateIso, t.years, t.salary);
    signed.contract = {
      ...signed.contract!,
      monthly: t.salary,
      role: t.role,
      clause: t.clause,
      bonus: t.bonus,
      joinedRound: s.currentRound,
      joinedYear: s.year,
      matchesBeforeSigning: s.playerStats[q.id]?.matches ?? 0,
    };
    to.push(signed);
    if (signed.contract.expires < s.wages.nextExpiry)
      s.wages = { ...s.wages, nextExpiry: signed.contract.expires };
    s.aiBudgets[seller] = money(s.aiBudgets[seller] - t.bonus / 1e6);
    delete listings[x.id];
    s.transfers.splice(1, 0, {
      id: 'exchange-' + x.id + '-' + s.currentDateIso,
      playerId: x.id,
      playerName: x.name + ' (troca)',
      position: q.position,
      ovr: q.ovr,
      round: s.currentRound,
      type: 'sell',
      fee: 0,
      buyerId: seller,
      sellerId: buyer,
      otherClubName: s.transfers[0].otherClubName,
    });
  }
  s.clubRosters[buyer] = roster.filter((q) => !ids.has(q.id));
  s.clubRosters[seller] = to.sort((a, b) => b.ovr - a.ovr);
  s.loanListings = listings;
  s.transferListedIds = s.transferListedIds.filter((id) => !ids.has(id));
  s.loanListedIds = s.loanListedIds?.filter((id) => !ids.has(id));
}
