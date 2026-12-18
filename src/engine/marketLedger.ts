import { futureCash } from './loanLedger';
import type { SeasonState } from './seasonEngine';
import type { ClubTerms, PersonalTerms } from './negotiations';
import type { IncomingOffer } from './transferMarketEngine';

export interface ProposalEvent {
  date: string;
  playerId: string;
  playerName: string;
  clubId: string;
  action: string;
  result: string;
  club?: ClubTerms;
  personal?: PersonalTerms;
  counter?: PersonalTerms;
}
export function logProposal(s: SeasonState, event: Omit<ProposalEvent, 'date'>): SeasonState {
  return {
    ...s,
    proposalHistory: [{ ...event, date: s.currentDateIso }, ...(s.proposalHistory ?? [])].slice(0, 200),
  };
}
export function logIncoming(s: SeasonState, o: IncomingOffer, result: string, amount = o.amount) {
  return logProposal(s, {
    playerId: o.playerId,
    playerName: o.playerName,
    clubId: o.fromClubId,
    action: amount === o.amount ? 'Recebida' : 'Contraoferta de venda',
    result,
    club: {
      mode: o.isLoan ? 'loan' : o.clause ? 'clause' : 'buy',
      fee: amount,
      exchanges: o.exchanges,
      installments: o.installments,
      sellOn: o.sellOn ?? 0,
      buyOptionFee: o.buyOptionFee,
    },
  });
}
export function incomingHistory(s: SeasonState, offers: IncomingOffer[], date: string) {
  if (offers === s.incomingOffers) return s.proposalHistory;
  let state = { ...s, currentDateIso: date };
  for (const o of s.incomingOffers)
    if (!offers.some((q) => q.id === o.id)) state = logIncoming(state, o, 'Proposta expirada');
  for (const o of offers)
    if (!s.incomingOffers.some((q) => q.id === o.id)) state = logIncoming(state, o, 'Proposta recebida');
  return state.proposalHistory;
}
export function payment(c: ClubTerms) {
  const later = Math.round((c.fee * 1e6) / c.installments) / 1e6;
  return { later, now: Math.round((c.fee - later * (c.installments - 1)) * 1e6) / 1e6 };
}
// Derivada dos acordos para nunca debitar duas vezes, inclusive ao carregar um save.
export function commitments(s: SeasonState, exceptId?: string) {
  let cash = futureCash(s, s.userTeamId),
    wages = 0;
  for (const [id, t] of Object.entries(s.negotiations ?? {})) {
    if (
      id === exceptId ||
      !t.club ||
      t.until < s.currentDateIso ||
      !(t.stage === 'player' || t.stage === 'confirm')
    )
      continue;
    const p = (t.seller === 'free-agent' ? s.freeAgents : s.clubRosters[t.seller])?.find((q) => q.id === id);
    if (!p) continue;
    cash += payment(t.club).now + (t.personal?.bonus ?? 0) / 1e6;
    wages += t.personal?.salary ?? (t.club.mode === 'loan' ? (p.contract?.monthly ?? 0) : 0);
  }
  return { cash: Math.round(cash * 1e6) / 1e6, wages, available: Math.round((s.budget - cash) * 1e6) / 1e6 };
}
export function withdraw(s: SeasonState, id: string) {
  const t = s.negotiations?.[id];
  if (!t || t.stage === 'closed') return s;
  const name = (t.seller === 'free-agent' ? s.freeAgents : s.clubRosters[t.seller])?.find(
    (q) => q.id === id,
  )?.name;
  const message = 'Você encerrou a negociação. A reserva foi liberada.';
  const next: SeasonState = {
    ...s,
    negotiations: {
      ...s.negotiations,
      [id]: {
        seller: t.seller,
        stage: 'closed',
        until: s.currentDateIso,
        unable: true,
        patience: 0,
        message,
      },
    },
  };
  return logProposal(next, {
    playerId: id,
    playerName: name ?? t.playerName ?? id,
    clubId: t.seller,
    action: 'Desistência',
    result: message,
  });
}

export function inExchange(s: SeasonState, id: string, except?: string) {
  return Object.entries(s.negotiations ?? {}).some(
    ([target, t]) =>
      target !== except &&
      t.until >= s.currentDateIso &&
      (t.stage === 'player' || t.stage === 'confirm') &&
      t.club?.exchangeIds?.includes(id),
  );
}

export function offeredInTrade(s: SeasonState, id: string) {
  return s.incomingOffers.some((o) => o.exchanges?.some((x) => x.id === id));
}
