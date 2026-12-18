import { buildBestSquadFromRoster } from '../data/squadMock';
import type { SeasonState, NewsItem } from './seasonEngine';
import type { LoanRecord, LoanTerms, IncomingOffer } from './transferMarketEngine';
import type { MatchState } from '../types/match';
import type { PersonalTerms } from './negotiations';
import { getTransferWindowStatus } from './transferMarketEngine';
import { payroll, sign, roleFor, contractDate } from './contracts';
import { computePlayerMarketValue as value, formatMoneyBRL as fmt, RosterPlayer } from './marketEngine';
import { limitNews } from './news';
import { negotiationProfile, roles, respondPlayer } from './playerTerms';
import { getTeamById } from './divisions';
import { offeredInTrade,inExchange, commitments, logProposal, logIncoming } from './marketLedger';
import { money, ending, parentLoan, forwarded, wage, wageAdjustment, futureCash } from './loanLedger';
import { addDaysIso } from './calendarDates';

const name = (id: string) => getTeamById(id).name;
const open = (s: SeasonState) => getTransferWindowStatus(s.currentRound, s.year, s.currentDateIso, s.leagueName).isOpen;
const tenth = (x: number) => Math.round(x * 10) / 10;
const rank = (r: LoanTerms['role']) => roles.indexOf(r);
export const targets = { Essencial: 75, Titular: 60, Rotação: 35, Reserva: 15, Promessa: 10 };
export const usage = (l: LoanRecord) => Math.round(((l.minutes ?? 0) * 100) / Math.max(1, l.available ?? 0));
export const expected = (l: LoanRecord) => targets[l.terms?.role ?? 'Reserva'];
const involved = (s: SeasonState, l: LoanRecord) => [l.fromClubId, l.toClubId].includes(s.userTeamId);
const free = (s: SeasonState, id: string) =>
  id === s.userTeamId
    ? commitments(s).available
    : (s.aiBudgets[id] ?? 0) -
      futureCash(s, id) -
      s.incomingOffers
        .filter((o) => o.fromClubId === id)
        .reduce((a, o) => a + o.amount + (o.terms?.bonus ?? 0) / 1e6, 0) -
      Object.values(s.competitions ?? {})
        .flatMap((r) => r.bids)
        .filter((b) => b.buyer === id)
        .reduce((n, b) => n + b.fee + b.terms.bonus / 1e6, 0);
const room = (s: SeasonState, id: string) =>
  s.wages.limits[id] -
  payroll(s.clubRosters[id]) -
  wageAdjustment(s, id) -
  (id === s.userTeamId
    ? commitments(s).wages
    : s.incomingOffers.filter((o) => o.fromClubId === id).reduce((n, o) => n + (o.terms?.salary ?? 0), 0) +
      Object.values(s.competitions ?? {})
        .flatMap((r) => r.bids)
        .filter((b) => b.buyer === id)
        .reduce((n, b) => n + b.terms.salary, 0));
function cash(s: SeasonState, id: string, n: number): SeasonState {
  if (!n) return s;
  return id === s.userTeamId
    ? { ...s, budget: money(s.budget + n) }
    : { ...s, aiBudgets: { ...s.aiBudgets, [id]: money((s.aiBudgets[id] ?? 0) + n) } };
}
function news(s: SeasonState, id: string, title: string, body: string, urgent = false): SeasonState {
  const n: NewsItem = {
    id: 'loan-' + s.currentDateIso + '-' + id + '-' + title,
    title,
    body,
    date: s.currentDateIso,
    category: 'market',
    marketTab: 'emprestimos',
    round: s.currentRound,
    watchId: urgent ? id : undefined,
  };
  return { ...s, newsFeed: limitNews([n, ...s.newsFeed.filter((q) => q.id !== n.id)], s.incomingOffers) };
}
export function loanDates(s: SeasonState, p: RosterPlayer, from: string) {
  if (
    p.contract?.clubId !== from ||
    offeredInTrade(s,p.id)|| (from === s.userTeamId && inExchange(s, p.id)) ||
    s.activeLoans.some((l) => l.playerId === p.id)
  )
    return [];
  const dates = [s.year + '-06-30', s.year + '-12-31', s.year + 1 + '-12-31'];
  return dates.filter(
    (d) =>
      d > s.currentDateIso &&
      d <= (p.contract?.expires ?? '') &&
      (d !== dates[0] || s.currentDateIso.slice(5, 7) <= '03'),
  );
}
export function loanPurpose(p: RosterPlayer) {
  if (p.age <= 23 && (p.potential ?? p.ovr) > p.ovr + 3) return 'Desenvolvimento';
  if ((p.contract?.monthly ?? 0) > 300000 || p.age >= 32) return 'Alívio salarial';
  if ((p.contract?.happiness ?? 80) < 55) return 'Recuperação';
  return p.age >= 27 ? 'Preparação para venda' : 'Falta de espaço';
}
export function defaultLoan(s: SeasonState, p: RosterPlayer, from: string): LoanTerms {
  const dates = loanDates(s, p, from);
  return {
    end: dates.includes(s.year + '-12-31') ? s.year + '-12-31' : (dates[0] ?? ''),
    fee: 0,
    share: 50,
    role: 'Rotação',
    kind: 'simple',
    price: tenth(value(p) * 1.15),
  };
}
export function loanSalary(s: SeasonState, p: RosterPlayer, from: string, share: number) {
  const parent = parentLoan(s, p.id, from);
  return Math.round(((parent?.paidByBorrower ?? p.contract?.monthly ?? 0) * share) / 100);
}
export function loanLimits(s: SeasonState, from: string, to: string, p: RosterPlayer) {
  const links = s.activeLoans;
  if (
    !p.contract ||
    from === to ||
    !s.clubRosters[from]?.some((q) => q.id === p.id) ||
    !s.clubRosters[to] ||
    s.clubRosters[to].some((q) => q.id === p.id)
  )
    return 'Jogador indisponível.';
  if (p.contract.clubId !== from || links.some((l) => l.playerId === p.id))
    return 'Um atleta emprestado só pode ser cedido novamente após a devolução.';
  if (
    links.filter((l) => l.toClubId === to).length >= 6 ||
    links.filter((l) => l.fromClubId === from).length >= 8
  )
    return 'Limite de empréstimos atingido.';
  if (links.filter((l) => l.fromClubId === from && l.toClubId === to).length >= 2)
    return 'Limite de dois empréstimos entre esses clubes.';
  if (s.clubRosters[to].length >= 36) return 'Elenco de destino cheio.';
  const remain = s.clubRosters[from].filter(
    (q) =>
      q.id !== p.id &&
      q.contract?.clubId === from &&
      !s.incomingOffers.some((o) => o.playerId === q.id && o.decisionOn),
  );
  if (remain.length < 18 || !remain.some((q) => q.isGoalkeeper))
    return 'O cedente precisa manter 18 atletas próprios e um goleiro.';
  if (!loanDates(s, p, from).length) return 'Contrato curto demais para esta cessão.';
  if (s.competitions?.[p.id] || s.incomingOffers.some((o) => o.playerId === p.id && !o.isLoan))
    return 'Há uma proposta de compra em aberto.';
}
export function loanInterest(s: SeasonState, p: RosterPlayer, from: string, to: string, t: LoanTerms) {
  const info = negotiationProfile(s, p, from, to);
  const perspective = roleFor(p, s.clubRosters[to]);
  const score =
    info.interest +
    (rank(t.role) - 2) * 9 +
    (rank(perspective) - 2) * 4 +
    ((s.clubFacilities[to]?.trainingCenter ?? 3) - 3) * 2 +
    (p.age <= 23 ? 14 : p.age >= 30 ? -5 : 0) -
    Math.max(0, rank(t.role) - rank(perspective) - 1) * 12;
  return { score, accept: score >= 32, info, perspective };
}
export function loanCheck(
  s: SeasonState,
  p: RosterPlayer,
  from: string,
  to: string,
  t: LoanTerms,
  personal?: PersonalTerms,
) {
  if (!open(s)) return 'Janela fechada.';
  if (s.negotiations?.[p.id]?.club && s.negotiations[p.id].stage !== 'closed')
    return 'Já existe uma negociação em andamento.';
  const issue = loanLimits(s, from, to, p);
  if (issue) return issue;
  if (!loanDates(s, p, from).includes(t.end)) return 'Prazo incompatível com o vínculo.';
  if (
    !Number.isFinite(t.fee) ||
    t.fee < 0 ||
    !Number.isInteger(t.share) ||
    t.share % 10 ||
    t.share < 0 ||
    t.share > 100 ||
    rank(t.role) < 0 ||
    !['simple', 'option', 'mandatory'].includes(t.kind)
  )
    return 'Condições inválidas.';
  if (t.kind !== 'simple' && (!Number.isFinite(t.price) || t.price <= 0 || parentLoan(s, p.id, from)))
    return 'A compra definitiva exige acordo direto com o dono do passe.';
  if (
    t.kind === 'mandatory' &&
    (!personal ||
      !Number.isFinite(personal.clause) ||
      !Number.isSafeInteger(personal.salary) ||
      personal.salary <= 0 ||
      !Number.isSafeInteger(personal.bonus) ||
      personal.bonus < 0 ||
      !Number.isInteger(personal.years) ||
      personal.years < 1 ||
      personal.years > 5 ||
      !roles.includes(personal.role) ||
      !(personal.clause > 0))
  )
    return 'A obrigação exige um contrato definitivo válido.';
  const cost = t.fee + (t.kind === 'mandatory' ? t.price + personal!.bonus / 1e6 : 0);
  if (money(cost) > money(free(s, to))) return 'Caixa insuficiente para a taxa e os compromissos futuros.';
  if (Math.max(loanSalary(s, p, from, t.share), t.kind === 'mandatory' ? personal!.salary : 0) > room(s, to))
    return 'O destino não tem espaço na folha.';
}
export function loanReply(s: SeasonState, p: RosterPlayer, from: string, to: string, t: LoanTerms) {
  const buying = to === s.userTeamId;
  const young = loanPurpose(p) === 'Desenvolvimento';
  const essential = ['Titular', 'Essencial'].includes(p.contract!.role);
  const base = value(p);
  const counter = { ...t };
  const long = t.end.startsWith(String(s.year + 1));
  if (buying) {
    const trust = s.loanTrust?.[from] ?? 0;
    const minShare = (young ? 30 : loanPurpose(p) === 'Alívio salarial' ? 80 : 50) + Math.min(20, trust * 10);
    const minFee =
      young && rank(t.role) >= 3 && !essential
        ? 0
        : tenth(base * ((essential ? 0.19 : 0.07) + (long ? 0.05 : 0)));
    counter.share = Math.max(minShare, t.share);
    counter.fee = Math.max(t.fee, minFee);
    if (young && rank(t.role) < 3) counter.role = 'Titular';
    if ((young || essential) && t.kind !== 'simple') counter.kind = 'simple';
    if (counter.kind !== 'simple') counter.price = Math.max(t.price, tenth(base * 1.12));
    if (essential && long) counter.end = defaultLoan(s, p, from).end;
  } else {
    const bestRole = roleFor(p, s.clubRosters[to]);
    const maxShare = Math.min(
      100,
      Math.floor((room(s, to) / Math.max(1, loanSalary(s, p, from, 100))) * 10) * 10,
    );
    counter.share = Math.max(0, Math.min(t.share, maxShare, rank(bestRole) >= 3 ? 100 : 60));
    counter.fee = Math.min(
      t.fee,
      tenth(base * (long ? 0.18 : 0.12)),
      Math.max(0, Math.floor(free(s, to) * 10) / 10),
    );
    if (rank(bestRole) < rank(t.role)) counter.role = bestRole;
    if (t.kind !== 'simple') counter.price = Math.min(t.price, tenth(base * 1.2));
    if (t.kind === 'mandatory' && (counter.price > free(s, to) * 0.6 || rank(bestRole) < 2))
      counter.kind = 'option';
  }
  const accepted = (Object.keys(counter) as (keyof LoanTerms)[]).every((k) => counter[k] === t[k]);
  return { accepted, counter };
}
function decorate(p: RosterPlayer, links: LoanRecord[]) {
  return {
    ...p,
    loanTraining: undefined,
    restrictedClubs: links.filter((l) => l.terms?.preventParent).map((l) => l.fromClubId),
  };
}
function move(s: SeasonState, p: RosterPlayer, from: string, to: string) {
  return {
    ...s,
    clubRosters: {
      ...s.clubRosters,
      [from]: s.clubRosters[from].filter((q) => q.id !== p.id),
      [to]: [...s.clubRosters[to], p].sort((a, b) => b.ovr - a.ovr),
    },
  };
}
export function closeLoanDeal(
  s: SeasonState,
  p: RosterPlayer,
  from: string,
  to: string,
  t: LoanTerms,
  personal?: PersonalTerms,
) {
  const issue = loanCheck(s, p, from, to, t, personal);
  if (issue) return { season: s, error: issue };
  const interest = loanInterest(s, p, from, to, t);
  if (!interest.accept) return { season: s, error: 'O atleta recusou a mudança. Reveja o papel proposto.' };
  if (t.kind === 'mandatory' && !respondPlayer(interest.info, personal!, 100).accepted)
    return { season: s, error: 'O atleta recusou o contrato definitivo.' };
  const l: LoanRecord = {
    id:
      'loan-' +
      s.currentDateIso +
      '-' +
      p.id +
      '-' +
      to +
      '-' +
      (s.loanHistory?.filter((l) => l.playerId === p.id && l.start === s.currentDateIso).length ?? 0),
    playerId: p.id,
    playerName: p.name,
    fromClubId: from,
    fromClubName: name(from),
    toClubId: to,
    seasonYear: s.year,
    terms: t,
    start: s.currentDateIso,
    startAge: p.age,
    startOvr: p.ovr,
    monthly: p.contract!.monthly,
    paidByBorrower: loanSalary(s, p, from, t.share),
    personal: t.kind === 'mandatory' ? personal : undefined,
    buyOptionFee: t.kind === 'option' ? t.price : undefined,
  };
  const activeLoans = [...s.activeLoans, l];
  const listings = { ...s.loanListings };
  delete listings[p.id];
  let next: SeasonState = move(
    {
      ...s,
      activeLoans,
      loanListings: listings,
      transferListedIds: s.transferListedIds.filter((id) => id !== p.id),
      loanListedIds: s.loanListedIds?.filter((id) => id !== p.id),
      incomingOffers: s.incomingOffers.filter((o) => o.playerId !== p.id),
    },
    decorate(
      p,
      activeLoans.filter((q) => q.playerId === p.id),
    ),
    from,
    to,
  );
  next = cash(cash(next, to, -t.fee), from, t.fee);
  if (involved(s, l)) {
    next = logProposal(next, {
      playerId: p.id,
      playerName: p.name,
      clubId: from === s.userTeamId ? to : from,
      action: 'Empréstimo',
      result:
        name(from) +
        ' → ' +
        name(to) +
        ' até ' +
        contractDate(t.end) +
        ' · ' +
        t.share +
        '% do salário · ' +
        t.role,
      club: { mode: 'loan', fee: t.fee, sellOn: 0, installments: 1, buyOptionFee: l.buyOptionFee },
    });
    next = news(
      next,
      l.id,
      p.name + ' chega ao ' + name(to),
      name(from) + ' cedeu o jogador até ' + contractDate(t.end) + ' por ' + fmt(t.fee) + '.',
    );
  }
  return { season: next };
}
function finishOne(s: SeasonState, l: LoanRecord, outcome: string, buy?: PersonalTerms) {
  const p = s.clubRosters[l.toClubId]?.find((q) => q.id === l.playerId);
  if (!p) return s;
  const activeLoans = s.activeLoans.filter((q) => q !== l);
  const history = [
    { ...l, outcome, closed: s.currentDateIso, finalOvr: p.ovr },
    ...(s.loanHistory ?? []),
  ].slice(0, 180);
  let next: SeasonState = {
    ...s,
    activeLoans,
    loanHistory: history,
    loanListedIds: s.loanListedIds?.filter((id) => id !== p.id),
    incomingOffers: s.incomingOffers.filter((o) => o.playerId !== p.id),
  };
  if (buy) {
    const fee = l.terms?.price ?? l.buyOptionFee!;
    const signed = sign(
      { ...p, restrictedClubs: undefined, loanTraining: undefined, sellOn: undefined },
      l.toClubId,
      s.clubRosters[l.toClubId],
      s.currentDateIso,
      buy.years,
      buy.salary,
    );
    signed.contract = {
      ...signed.contract!,
      role: buy.role,
      monthly: buy.salary,
      clause: buy.clause,
      bonus: buy.bonus,
      joinedYear: s.year,
      joinedRound: s.currentRound,
      matchesBeforeSigning: s.playerStats[p.id]?.matches ?? 0,
    };
    const share = money((fee * (p.sellOn?.percent ?? 0)) / 100);
    next = cash(cash(next, l.toClubId, -fee - buy.bonus / 1e6), l.fromClubId, fee - share);
    if (p.sellOn) next = cash(next, p.sellOn.clubId, share);
    next = {
      ...next,
      clubRosters: {
        ...s.clubRosters,
        [l.toClubId]: s.clubRosters[l.toClubId].map((q) => (q.id === p.id ? signed : q)),
      },
      wages: { ...s.wages, nextExpiry: [s.wages.nextExpiry, signed.contract.expires].sort()[0] },
      transfers: [
        {
          id: 'buy-' + l.id,
          playerId: p.id,
          playerName: p.name,
          round: s.currentRound,
          fee,
          sellerId: l.fromClubId,
          buyerId: l.toClubId,
          ovr: p.ovr,
          position: p.position,
          type: l.fromClubId === s.userTeamId ? 'sell' : 'buy',
          otherClubName: name(l.fromClubId === s.userTeamId ? l.toClubId : l.fromClubId),
        },
        ...s.transfers,
      ],
    };
  } else
    next = move(
      next,
      decorate(
        p,
        activeLoans.filter((q) => q.playerId === p.id),
      ),
      l.toClubId,
      l.fromClubId,
    );
  if (involved(s, l)) {
    next = logProposal(next, {
      playerId: p.id,
      playerName: p.name,
      clubId: l.fromClubId === s.userTeamId ? l.toClubId : l.fromClubId,
      action: 'Fim do empréstimo',
      result: outcome,
    });
    next = news(
      next,
      l.id,
      p.name + ' · ' + outcome,
      buy
        ? name(l.toClubId) + ' comprou o atleta por ' + fmt(l.terms?.price ?? l.buyOptionFee!) + '.'
        : 'O jogador voltou ao ' + name(l.fromClubId) + '.',
      true,
    );
  }
  return next;
}
function unwind(s: SeasonState, l: LoanRecord): SeasonState {
  const child = s.activeLoans.find((q) => q.playerId === l.playerId && q.fromClubId === l.toClubId);
  return child ? finishOne(unwind(s, child), child, 'Fim do reempréstimo') : s;
}
export function loanPurchase(s: SeasonState, id: string, t: PersonalTerms) {
  const l = s.activeLoans.find((q) => q.id === id);
  if (!l?.buyOptionFee || l.toClubId !== s.userTeamId || forwarded(s, l) || ending(l) < s.currentDateIso)
    return { season: s, error: 'Opção indisponível.' };
  const p = s.clubRosters[l.toClubId].find((q) => q.id === l.playerId)!;
  if (
    !p ||
    !Number.isSafeInteger(t.salary) ||
    t.salary <= 0 ||
    !Number.isSafeInteger(t.bonus) ||
    t.bonus < 0 ||
    !Number.isInteger(t.years) ||
    t.years < 1 ||
    t.years > 5 ||
    !roles.includes(t.role) ||
    !Number.isFinite(t.clause) ||
    t.clause <= 0
  )
    return { season: s, error: 'Contrato inválido.' };
  const info = negotiationProfile(s, p, l.fromClubId, l.toClubId);
  if (!respondPlayer(info, t, 100).accepted) return { season: s, error: 'O atleta recusou o contrato.' };
  if (
    free(s, l.toClubId) < l.buyOptionFee + t.bonus / 1e6 ||
    room(s, l.toClubId) + (l.paidByBorrower ?? p.contract!.monthly) < t.salary
  )
    return { season: s, error: 'Caixa ou folha insuficientes.' };
  return { season: finishOne(s, l, 'Opção exercida', t) };
}
export function returnTerms(s: SeasonState, l: LoanRecord) {
  const denied = !open(s) || l.terms?.kind === 'mandatory' || !involved(s, l);
  const breach =
    !!l.recall || ((l.available ?? 0) >= 540 && usage(l) + Math.min(15, expected(l) / 2) < expected(l));
  const owner = l.fromClubId === s.userTeamId;
  const freeReturn = owner ? breach : (l.games ?? 0) < 2 && l.terms?.role === 'Reserva';
  const refusers = owner ? usage(l) > 75 && !breach : !breach && l.terms?.share === 100 && l.terms.fee === 0;
  const cost = freeReturn ? 0 : money(Math.max(0.05, (l.terms?.fee ?? 0) * 0.35 + (l.monthly ?? 0) / 1e6));
  return {
    cost,
    reason: denied
      ? 'Exige janela aberta e vínculo sem obrigação.'
      : refusers
        ? 'O outro clube recusou a devolução.'
        : cost > free(s, s.userTeamId)
          ? 'Caixa insuficiente.'
          : '',
  };
}
export function earlyReturn(s: SeasonState, id: string, offer?: number) {
  const l = s.activeLoans.find((q) => q.id === id);
  if (!l) return s;
  const { cost: minimum, reason } = returnTerms(s, l);
  const cost = offer ?? minimum;
  if (reason || !Number.isFinite(cost) || cost < minimum || cost > free(s, s.userTeamId)) return s;
  const other = l.fromClubId === s.userTeamId ? l.toClubId : l.fromClubId;
  return finishOne(unwind(cash(cash(s, s.userTeamId, -cost), other, cost), l), l, 'Retorno antecipado');
}
export function settleLoans(s: SeasonState, through = s.currentDateIso) {
  let next = s;
  for (const l of [...s.activeLoans].reverse()) {
    if (ending(l) > through) continue;
    next = unwind(next, l);
    const p = next.clubRosters[l.toClubId]?.find((q) => q.id === l.playerId);
    if (!p) continue;
    let buy = l.terms?.kind === 'mandatory' ? l.personal : undefined;
    if (
      l.terms &&
      l.buyOptionFee &&
      l.toClubId !== s.userTeamId &&
      l.buyOptionFee <= value(p) * (usage(l) >= 55 ? 1.15 : 0.88)
    ) {
      const info = negotiationProfile(next, p, l.fromClubId, l.toClubId);
      const t = { ...info.terms, salary: Math.ceil(info.terms.salary * 1.1) };
      if (
        respondPlayer(info, t, 100).accepted &&
        room(next, l.toClubId) + wage(l) >= t.salary &&
        free(next, l.toClubId) >= l.buyOptionFee + t.bonus / 1e6
      )
        buy = t;
    }
    next = finishOne(
      next,
      l,
      buy ? (l.terms?.kind === 'mandatory' ? 'Obrigação cumprida' : 'Opção exercida') : 'Retorno',
      buy,
    );
  }
  return next;
}
export function trackLoans(
  s: SeasonState,
  loans: LoanRecord[],
  game: MatchState,
  home: string,
  away: string,
) {
  for (let i = 0; i < loans.length; i++) {
    const l = loans[i],
      id = l.playerId;
    if ((l.toClubId !== home && l.toClubId !== away) || forwarded(s, l)) continue;
    const side = l.toClubId === home ? 'home' : 'away';
    const p = s.clubRosters[l.toClubId]?.find((q) => q.id === id);
    if (
      !p ||
      p.restrictedClubs?.includes(side === 'home' ? away : home) ||
      (l.toClubId === s.userTeamId && (s.userInjuries[id] || s.userSuspendedIds.includes(id)))
    )
      continue;
    const played = game.participants?.[side]?.some((q) => q.id === id);
    let start = 0,
      end = 90,
      goals = 0,
      assists = 0,
      cards = 0;
    if (played)
      for (const e of game.events) {
        if (e.type === 'substitution' && e.playerId === id) start = Math.min(90, e.minute);
        if (
          e.outgoingId === id ||
          (e.playerId === id && ['red_card', 'second_yellow', 'injury'].includes(e.type))
        )
          end = Math.min(end, e.minute);
        if (e.type === 'goal') {
          if (e.playerId === id) goals++;
          if (e.assistPlayerId === id) assists++;
        }
        if (e.playerId === id && e.type.includes('card')) cards++;
      }
    const minutes = played ? Math.max(0, end - start) : 0;
    const rating = Math.min(
      10,
      6.3 +
        goals +
        assists * 0.6 -
        cards * 0.5 +
        (game.score[side] > game.score[side === 'home' ? 'away' : 'home'] ? 0.5 : 0),
    );
    loans[i] = {
      ...l,
      games: (l.games ?? 0) + (played ? 1 : 0),
      minutes: (l.minutes ?? 0) + minutes,
      available: (l.available ?? 0) + 90,
      goals: (l.goals ?? 0) + goals,
      assists: (l.assists ?? 0) + assists,
      ratingSum: (l.ratingSum ?? 0) + (played ? rating : 0),
      ratingCount: (l.ratingCount ?? 0) + (played ? 1 : 0),
    };
  }
}
function monitor(s: SeasonState) {
  let next = s;
  const month = s.currentDateIso.slice(0, 7);
  const report = month !== s.loanReportMonth && Number(month.slice(-2)) % 2 === 0;
  const lines: string[] = [];
  for (const l of s.activeLoans) {
    if (forwarded(s, l)) continue;
    const p = s.clubRosters[l.toClubId]?.find((q) => q.id === l.playerId);
    if (!p) continue;
    const missed = usage(l) + Math.min(15, expected(l) / 2) < expected(l);
    const warning = missed && (l.available ?? 0) >= 540 && !l.warned;
    const recall = missed && (l.available ?? 0) >= 900 && !l.recall && l.terms?.kind !== 'mandatory';
    const option =
      l.toClubId === s.userTeamId &&
      l.buyOptionFee &&
      !l.optionAlert &&
      (ending(l) <= addDaysIso(s.currentDateIso, 21) || (s.isFinished && ending(l) <= s.year + '-12-31'));
    if (warning || recall || option) {
      const updated = {
        ...l,
        warned: l.warned || warning,
        recall: l.recall || recall,
        optionAlert: !!(l.optionAlert || option),
      };
      next = { ...next, activeLoans: next.activeLoans.map((q) => (q.id === l.id ? updated : q)) };
      if (warning && p.contract)
        next = {
          ...next,
          clubRosters: {
            ...next.clubRosters,
            [l.toClubId]: next.clubRosters[l.toClubId].map((q) =>
              q.id === p.id
                ? {
                    ...p,
                    contract: {
                      ...p.contract!,
                      happiness: Math.max(0, p.contract!.happiness - 12),
                      interest: Math.max(0, p.contract!.interest - 8),
                    },
                  }
                : q,
            ),
          },
        };
      if (l.toClubId === s.userTeamId && warning)
        next = {
          ...next,
          loanTrust: { ...next.loanTrust, [l.fromClubId]: (next.loanTrust?.[l.fromClubId] ?? 0) + 1 },
        };
      if (involved(s, l))
        next = news(
          next,
          l.id,
          p.name +
            ' · ' +
            (option ? 'Opção de compra perto do fim' : recall ? 'Pedido de retorno' : 'Poucos minutos'),
          option
            ? 'A opção de ' + fmt(l.buyOptionFee!) + ' vence em ' + contractDate(ending(l)) + '.'
            : name(l.fromClubId) +
                ' esperava ' +
                expected(l) +
                '% dos minutos. O atleta disputou ' +
                usage(l) +
                '%.',
          !!option || recall,
        );
    }
    if (report && p.contract?.clubId === s.userTeamId)
      lines.push(
        p.name +
          ' · ' +
          name(l.toClubId) +
          ' · ' +
          (l.games ?? 0) +
          ' jogos · ' +
          usage(l) +
          '% dos minutos · OVR ' +
          p.ovr,
      );
  }
  if (report) {
    next = { ...next, loanReportMonth: month };
    if (lines.length) next = news(next, month, 'Acompanhamento dos empréstimos', lines.join('\n'));
  }
  return next;
}
export function listLoan(s: SeasonState, id: string, t?: LoanTerms) {
  const p = s.clubRosters[s.userTeamId].find((q) => q.id === id);
  if (
    !p ||
    s.incomingOffers.some((o) => o.playerId === id && !o.isLoan) ||
    !loanDates(s, p, s.userTeamId).length
  )
    return s;
  const listings = { ...s.loanListings };
  if (t) listings[id] = t;
  else delete listings[id];
  return {
    ...s,
    loanListings: listings,
    loanListedIds: [...(s.loanListedIds?.filter((q) => q !== id) ?? []), id],
    transferListedIds: s.transferListedIds.filter((q) => q !== id),
    incomingOffers: s.incomingOffers.filter((o) => o.playerId !== id),
    clubRosters: {
      ...s.clubRosters,
      [s.userTeamId]: s.clubRosters[s.userTeamId].map((q) =>
        q.id === id && q.contract
          ? { ...q, contract: { ...q.contract, blocked: false, askingPrice: undefined } }
          : q,
      ),
    },
  };
}
export function loanStep(s: SeasonState) {
  let next = s.activeLoans.length ? monitor(settleLoans(s)) : s;
  if (next.incomingOffers.some((o) => o.isLoan && o.expiresOn && o.expiresOn < s.currentDateIso))
    next = {
      ...next,
      incomingOffers: next.incomingOffers.filter(
        (o) => !o.isLoan || !o.expiresOn || o.expiresOn >= s.currentDateIso,
      ),
    };
  if (!open(next))
    return next.incomingOffers.some((o) => o.loanTerms)
      ? { ...next, incomingOffers: next.incomingOffers.filter((o) => !o.loanTerms) }
      : next;
  const day = Number(s.currentDateIso.slice(8));
  for (const l of next.activeLoans) {
    if (
      l.recall &&
      l.fromClubId !== s.userTeamId &&
      usage(l) + Math.min(15, expected(l) / 2) < expected(l) &&
      !forwarded(next, l) &&
      !next.incomingOffers.some((o) => o.playerId === l.playerId) &&
      next.activeLoans.includes(l)
    )
      next = finishOne(next, l, 'Retorno por falta de minutos');
  }
  if (![7, 14, 21, 28].includes(day)) return next;
  const user = s.userTeamId;
  const clubs = Object.keys(next.clubRosters);
  const counts = new Map<string, number>();
  const candidates: { from: string; p: RosterPlayer; score: number }[] = [];
  const moved = new Set(next.transfers.map((t) => t.playerId));
  for (const from of clubs) {
    const team = next.clubRosters[from];
    const listed = from === user;
    if (!listed && team.length < 22) continue;
    for (let i = 0; i < team.length; i++) {
      const p = team[i];
      if (!p.contract || next.negotiations?.[p.id] || next.competitions?.[p.id] || moved.has(p.id)) continue;
      if (
        listed
          ? !next.loanListedIds?.includes(p.id)
          : i < 11 || p.contract.clubId !== from || (p.age > 26 && i < 17) || p.ovr < 58
      )
        continue;
      if (!loanDates(next, p, from).length) continue;
      candidates.push({
        from,
        p,
        score: (listed ? 60 : 0) + (p.age <= 23 ? 6 : 0) + Math.random() * 24 + (p.potential ?? p.ovr) * 0.14,
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const maxDeals = 1 + Math.floor(Math.random() * 4);
  let deals = 0;
  for (const { from, p } of candidates.slice(0, 30)) {
    if (deals >= maxDeals && from !== user) break;
    const outbound = from === user;
    const config = outbound ? next.loanListings?.[p.id] : undefined;
    if (
      outbound &&
      (next.incomingOffers.filter((o) => o.playerId === p.id).length >= 3 ||
        next.incomingOffers.length >= 7 ||
        Math.random() < 0.22)
    )
      continue;
    let best = '',
      score = -Infinity;
    for (const to of clubs) {
      if (
        to === from ||
        to === user ||
        counts.has(to) ||
        next.incomingOffers.some((o) => o.fromClubId === to)
      )
        continue;
      const roster = next.clubRosters[to];
      if (roster.length >= 35 || next.activeLoans.filter((l) => l.toClubId === to).length >= 6) continue;
      const peers = roster.filter((q) => q.position === p.position);
      const gain = p.ovr - (peers[0]?.ovr ?? roster[10]?.ovr ?? 65);
      if (gain < -3 || (peers.length >= 3 && gain < 1)) continue;
      const candidate = gain * 1.4 - Math.max(0, peers.length - 1) * 3 + Math.random() * 10;
      if (candidate > score && !loanLimits(next, from, to, p)) {
        best = to;
        score = candidate;
      }
    }
    if (!best) continue;
    const to = best;
    const young = loanPurpose(p) === 'Desenvolvimento';
    const dates = loanDates(next, p, from);
    // A escalação real também considera posições secundárias e concorrência entre funções.
    const starting = buildBestSquadFromRoster([...next.clubRosters[to], p]).starters.some(
      (q) => q.id === p.id,
    );
    if (!starting && (p.isGoalkeeper || Math.random() < 0.85)) continue;
    const role = starting
      ? roleFor(p, next.clubRosters[to]) === 'Essencial'
        ? 'Essencial'
        : 'Titular'
      : 'Rotação';
    const r = Math.random();
    const kind = young && r < 0.8 ? 'simple' : r < 0.15 ? 'mandatory' : r < 0.72 ? 'option' : 'simple';
    const t: LoanTerms = {
      ...defaultLoan(next, p, from),
      role,
      kind,
      share: young ? 50 : 80,
      end:
        dates.length > 1 && Math.random() < 0.3
          ? dates[Math.floor(Math.random() * dates.length)]
          : defaultLoan(next, p, from).end,
      fee: young ? 0 : tenth(value(p) * 0.08),
      price: tenth(value(p) * 1.1),
    };
    if (config) {
      if (rank(role) < rank(config.role) || config.fee > value(p) * 0.25) continue;
      if (t.end > config.end) t.end = config.end;
      t.share = Math.max(t.share, config.share);
      t.fee = Math.max(t.fee, config.fee);
      t.kind = config.kind;
      t.price = config.price;
      t.preventParent = config.preventParent;
    }
    const info = loanInterest(next, p, from, to, t);
    const personal = { ...info.info.terms, salary: Math.ceil(info.info.terms.salary * 1.14) };
    if (!info.accept || loanCheck(next, p, from, to, t, personal)) continue;
    if (outbound) {
      const o: IncomingOffer = {
        id: 'inc-loan-' + p.id + '-' + to + '-' + s.currentDateIso,
        round: s.currentRound,
        playerId: p.id,
        playerName: p.name,
        playerOvr: p.ovr,
        playerPos: p.position,
        fromClubId: to,
        fromClubName: name(to),
        amount: t.fee,
        installments: 1,
        isLoan: true,
        loanTerms: t,
        expiresOn: addDaysIso(s.currentDateIso, 5),
      };
      next = logIncoming({ ...next, incomingOffers: [o, ...next.incomingOffers] }, o, 'Pedido de empréstimo');
      const n: NewsItem = {
        id: 'news-' + o.id,
        date: s.currentDateIso,
        round: s.currentRound,
        category: 'market',
        offerId: o.id,
        title: name(to) + ' pede ' + p.name + ' por empréstimo',
        body:
          'Proposta até ' +
          contractDate(t.end) +
          ' · ' +
          fmt(t.fee) +
          ' · ' +
          t.share +
          '% do salário · ' +
          t.role +
          '.',
      };
      next = { ...next, newsFeed: limitNews([n, ...next.newsFeed], next.incomingOffers) };
    } else {
      const res = closeLoanDeal(next, p, from, to, t, personal);
      if (res.error) continue;
      next = res.season;
    }
    counts.set(to, 1);
    deals++;
  }
  return next;
}

export function loanTraining(s: SeasonState, club: string, roster: RosterPlayer[]) {
  const active = s.activeLoans.filter((l) => l.toClubId === club && (l.available ?? 0) >= 360);
  if (!active.length) return roster;
  return roster.map((p) => {
    const l = active.find((q) => q.playerId === p.id);
    if (!l) return p;
    const form = (l.ratingSum ?? 0) / Math.max(1, l.ratingCount ?? 0);
    return {
      ...p,
      loanTraining: Math.min(
        1,
        0.6 +
          0.28 * Math.min(1, usage(l) / Math.max(35, expected(l))) +
          0.08 * Math.min(1, form / 7) +
          (0.04 * (s.playerCondition[p.id] ?? 100)) / 100,
      ),
    };
  });
}
