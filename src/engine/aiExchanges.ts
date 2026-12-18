import type { SeasonState } from './seasonEngine';
import type { IncomingOffer } from './transferMarketEngine';
import type { PersonalTerms } from './negotiations';
import { Exchange, credit, exchangeValue } from './exchanges';
import { RosterPlayer, POSITION_DEPTH } from './marketEngine';
import { payroll } from './contracts';
import { commitments, offeredInTrade } from './marketLedger';
import { wageAdjustment, money } from './loanLedger';
import { negotiationProfile, respondPlayer } from './playerTerms';

type Request = {
  buyer: string;
  seller: string;
  target: RosterPlayer;
  price: number;
  rosters: SeasonState['clubRosters'];
  pending: IncomingOffer[];
  unavailable?: Set<string>;
  sellerRoom?: number;
  maxPlayers?: number;
};
export type ExchangePlanner = (request: Request) => { items: Exchange[]; main?: PersonalTerms } | undefined;
export const bonuses = (items?: Exchange[]) =>
  money((items ?? []).reduce((v, x) => v + x.terms.bonus, 0) / 1e6);
export const salaries = (items?: Exchange[]) => (items ?? []).reduce((v, x) => v + x.terms.salary, 0);
export const released = (roster: RosterPlayer[], items?: Exchange[]) =>
  (items ?? []).reduce((v, x) => v + (roster.find((q) => q.id === x.id)?.contract?.monthly ?? 0), 0);

function agreed(s: SeasonState, p: RosterPlayer, from: string, to: string) {
  const info = negotiationProfile(s, p, from, to);
  const terms = {
    ...info.terms,
    salary: Math.max(p.contract?.monthly ?? 0, Math.ceil(info.terms.salary * 1.12)),
  };
  return respondPlayer(info, terms, 100).accepted ? terms : undefined;
}
// Só avalia o elenco após o comprador escolher o alvo. Evita simular contratos para cada par de jogadores.
export function aiExchangePlanner(season: SeasonState): ExchangePlanner {
  const moved = new Set(season.transfers.map((t) => t.playerId));
  return ({ buyer, seller, target, price, rosters, pending, unavailable, sellerRoom, maxPlayers = 2 }) => {
    const s = { ...season, clubRosters: rosters, incomingOffers: pending };
    const user = seller === s.userTeamId;
    const source = rosters[buyer],
      dest = rosters[seller];
    if (!target.contract || price < 1 || source.length < 19 || !maxPlayers) return;
    const main = user ? undefined : agreed(s, target, seller, buyer);
    if (!user && !main) return;
    const owned = source.filter((q) => q.contract?.clubId === buyer);
    const limit = Math.min(maxPlayers, owned.length - 17, 37 - dest.length, Math.random() < 0.22 ? 2 : 1);
    if (limit < 1) return;
    const room =
      (sellerRoom ??
        s.wages.limits[seller] - payroll(dest) - wageAdjustment(s, seller) - commitments(s).wages) +
      target.contract.monthly;
    const candidates: { q: RosterPlayer; value: number; score: number }[] = [];
    const cutoff = source.slice().sort((a, b) => b.ovr - a.ovr)[6]?.ovr ?? 100;
    for (const q of owned) {
      if (
        q.ovr >= cutoff ||
        q.contract!.blocked ||
        q.contract!.expires < s.currentDateIso ||
        moved.has(q.id) ||
        unavailable?.has(q.id) ||
        s.negotiations?.[q.id] ||
        s.competitions?.[q.id] ||
        offeredInTrade(s, q.id) ||
        s.activeLoans.some((l) => l.playerId === q.id) ||
        s.previousSeller?.[q.id] === seller
      )
        continue;
      const same = q.position === target.position;
      const cover = owned.filter((r) => r.id !== q.id && r.position === q.position);
      if (
        cover.length + Number(same) < (q.isGoalkeeper || q.position === 'ZAG' ? 2 : 1) ||
        (!same && !cover.some((r) => r.ovr >= q.ovr))
      )
        continue;
      const peers = dest.filter((r) => r.id !== target.id && r.position === q.position);
      const depth = POSITION_DEPTH[q.position] ?? 2;
      const ahead = peers.filter((r) => r.ovr >= q.ovr).length;
      const youth = q.age <= 23 && (q.potential ?? q.ovr) >= q.ovr + 4;
      if (
        ahead >= depth ||
        (!same && peers.length >= depth && ahead > 0 && !youth) ||
        q.ovr < target.ovr - (youth ? 9 : 6)
      )
        continue;
      const value = exchangeValue(s, target, seller, q);
      if (value < price * 0.12 || value > price * 0.85) continue;
      candidates.push({
        q,
        value,
        score:
          (same ? 5 : 0) + (depth - ahead) * 2 + (youth ? 2 : 0) + q.ovr - target.ovr + Math.random() * 3,
      });
    }
    const items: Exchange[] = [];
    const positions = new Set<string>();
    for (const { q, value } of candidates.sort((a, b) => b.score - a.score)) {
      if (positions.has(q.position) || credit(items) + value > price * 0.85) continue;
      const terms = agreed(s, q, buyer, seller);
      if (!terms || salaries(items) + terms.salary > room) continue;
      items.push({ id: q.id, name: q.name, credit: value, terms });
      positions.add(q.position);
      if (items.length >= limit) break;
    }
    if (items.length) return { items, main };
  };
}

export function returnIssue(
  s: SeasonState,
  p: RosterPlayer,
  o: IncomingOffer,
  entry: number,
): string | undefined {
  const items = o.exchanges ?? [];
  if (!items.length) return;
  const roster = s.clubRosters[s.userTeamId],
    from = s.clubRosters[o.fromClubId];
  if (
    o.clause ||
    o.isLoan ||
    !from ||
    items.length > 2 ||
    new Set(items.map((x) => x.id)).size !== items.length
  )
    return 'A proposta de troca não é válida.';
  if (roster.length - 1 + items.length > 36) return 'Seu elenco não tem vagas suficientes para a troca.';
  const funds = commitments(s);
  if (
    salaries(items) >
    s.wages.limits[s.userTeamId] -
      wageAdjustment(s) -
      payroll(roster) +
      (p.contract?.monthly ?? 0) -
      funds.wages
  )
    return 'A troca ultrapassaria o limite da sua folha salarial.';
  if (money(funds.available + entry) < 0) return 'Seu clube não tem caixa para pagar as luvas.';
  const retained = from.filter(
    (q) => q.contract?.clubId === o.fromClubId && !items.some((x) => x.id === q.id),
  );
  if (retained.length < 17 || (!p.isGoalkeeper && !retained.some((q) => q.isGoalkeeper)))
    return 'O comprador precisa manter 18 atletas próprios e um goleiro.';
  for (const x of items) {
    const q = from.find((r) => r.id === x.id);
    if (
      q?.contract?.clubId !== o.fromClubId ||
      q.contract.expires < s.currentDateIso ||
      q.contract.blocked ||
      roster.some((r) => r.id === x.id) ||
      s.activeLoans.some((l) => l.playerId === x.id) ||
      s.competitions?.[x.id] ||
      s.negotiations?.[x.id]
    )
      return x.name + ' não está mais disponível para a troca.';
    if (!respondPlayer(negotiationProfile(s, q, o.fromClubId, s.userTeamId), x.terms, 100).accepted)
      return x.name + ' recusou o contrato com seu clube.';
  }
}
