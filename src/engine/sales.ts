import { credit } from './exchanges';
import { bonuses, released, returnIssue } from './aiExchanges';
import { wageAdjustment, futureCash } from './loanLedger';
import type { SeasonState, NewsItem } from './seasonEngine';
import type { IncomingOffer } from './transferMarketEngine';
import { getTransferWindowStatus, computeReleaseClause } from './transferMarketEngine';
import { computePlayerMarketValue, formatMoneyBRL, RosterPlayer } from './marketEngine';
import { addDaysIso } from './calendarDates';
import { payroll, signPart, sign, contractDate } from './contracts';
import { deadline, utility } from './competition';
import { negotiationProfile, respondPlayer } from './playerTerms';
import { logIncoming, logProposal, payment } from './marketLedger';
import { limitNews, buildTransferStory } from './news';
import { getTeamById } from './divisions';

export type SaleTerms = { keep?: string[]; amount: number; installments: 1 | 2 | 3; sellOn: number };
export type SaleAction = 'accept' | 'reject' | 'block' | SaleTerms;
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const tenth = (n: number) => Math.round(n * 10) / 10;
const player = (s: SeasonState, id: string) => s.clubRosters[s.userTeamId].find((q) => q.id === id);
const open = (s: SeasonState) => getTransferWindowStatus(s.currentRound, s.year, s.currentDateIso, s.leagueName).isOpen;
const valid = (s: SeasonState, p: RosterPlayer) =>
  p.contract?.clubId === s.userTeamId &&
  p.contract.expires >= s.currentDateIso &&
  !s.activeLoans.some((l) => l.playerId === p.id);
const locked = (s: SeasonState, id: string) =>
  s.incomingOffers.some((o) => o.playerId === id && !!o.decisionOn);
function noise(key: string) {
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
function replace(s: SeasonState, p: RosterPlayer) {
  const id = s.userTeamId;
  return {
    ...s,
    clubRosters: { ...s.clubRosters, [id]: s.clubRosters[id].map((q) => (q.id === p.id ? p : q)) },
  };
}
function change(s: SeasonState, o: IncomingOffer) {
  return { ...s, incomingOffers: s.incomingOffers.map((a) => (a.id === o.id ? o : a)) };
}
function remove(s: SeasonState, o: IncomingOffer, result: string) {
  return logIncoming({ ...s, incomingOffers: s.incomingOffers.filter((q) => q.id !== o.id) }, o, result);
}
function notice(
  s: SeasonState,
  o: IncomingOffer,
  title: string,
  body: string,
  sold = false,
  story?: Partial<NewsItem>,
) {
  const n: NewsItem = {
    ...story,
    id: 'sale-' + o.id + '-' + s.currentDateIso + '-' + title,
    category: 'market',
    round: s.currentRound,
    date: s.currentDateIso,
    watchId: o.playerId,
    marketTab: sold ? 'historico' : 'propostas',
    title,
    body,
  };
  return { ...s, newsFeed: limitNews([n, ...s.newsFeed], s.incomingOffers) };
}
export function saleInterest(s: SeasonState, p: RosterPlayer, buyer: string) {
  const info = negotiationProfile(s, p, s.userTeamId, buyer);
  const interest = Math.min(100, info.interest + (p.contract?.requestedMove ? 16 : 0));
  const level = interest >= 78 ? 4 : interest >= 60 ? 3 : interest >= 40 ? 2 : interest >= 20 ? 1 : 0;
  return {
    ...info,
    interest,
    level,
    label: ['Sem interesse', 'Pouco interessado', 'Indeciso', 'Interessado', 'Muito interessado'][level],
  };
}
export function proceeds(p: RosterPlayer, o: Pick<IncomingOffer, 'amount' | 'installments' | 'exchanges'>) {
  const share = round((o.amount * (p.sellOn?.percent ?? 0)) / 100),
    net = round(o.amount - share);
  const parts = payment({ mode: 'buy', fee: net, installments: o.installments, sellOn: 0 });
  const bonus = bonuses(o.exchanges);
  return { share, net: round(net - bonus), now: round(parts.now - bonus), later: parts.later, bonus };
}
export function setSalePolicy(s: SeasonState, id: string, mode: 'block' | 'normal' | 'list', price?: number) {
  const p = player(s, id);
  if (
    !p ||
    !valid(s, p) ||
    locked(s, id) ||
    (price !== undefined && (!Number.isFinite(price) || price < 0.1))
  )
    return s;
  const listed = s.transferListedIds.filter((q) => q !== id);
  if (mode === 'list') listed.push(id);
  let next: SeasonState = replace(
    { ...s, transferListedIds: listed, loanListedIds: s.loanListedIds?.filter((q) => q !== id) },
    {
      ...p,
      contract: {
        ...p.contract!,
        blocked: mode === 'block',
        askingPrice: mode === 'list' && price ? tenth(price) : undefined,
      },
    },
  );
  const rejected = s.incomingOffers.filter(
    (o) => o.playerId === id && (o.isLoan || mode === 'block') && !o.clause,
  );
  for (const o of rejected) next = remove(next, o, 'Retirada pelo seu clube');
  const best = rejected
    .filter((o) => !o.isLoan)
    .sort((a, b) => saleInterest(s, p, b.fromClubId).interest - saleInterest(s, p, a.fromClubId).interest)[0];
  if (best) next = frustration(next, player(next, id)!, best);
  return next;
}
function frustration(s: SeasonState, p: RosterPlayer, o: IncomingOffer) {
  const c = p.contract!,
    info = saleInterest(s, p, o.fromClubId);
  if (
    info.interest < 60 ||
    o.amount + credit(o.exchanges) < computePlayerMarketValue(p) * 0.88 ||
    c.requestedMove ||
    s.incomingOffers.some((q) => q.playerId === p.id && q.decisionOn)
  )
    return s;
  const repeated = !!c.upsetUntil && c.upsetUntil >= s.currentDateIso;
  const pressure =
    info.interest +
    (info.profile === 'Ambicioso' ? 12 : info.profile === 'Leal' ? -20 : 0) +
    (repeated ? 15 : 0) +
    (65 - c.happiness) * 0.35;
  if (pressure < 70 || noise(o.id + 'reaction') > Math.min(0.95, (pressure - 50) / 50)) return s;
  const request = pressure >= 95 || repeated;
  const loss = request ? 24 : 12;
  const next = replace(s, {
    ...p,
    contract: {
      ...c,
      happiness: Math.max(0, c.happiness - loss),
      interest: Math.max(0, c.interest - loss),
      requestedMove: request,
      upsetUntil: addDaysIso(s.currentDateIso, 30),
    },
  });
  return notice(
    next,
    o,
    p.name + (request ? ' pede para sair' : ' se frustra com a recusa'),
    p.name +
      ' queria negociar com o ' +
      o.fromClubName +
      (request ? ' e pediu uma transferência.' : ' e ficou insatisfeito com a decisão.'),
  );
}
function capacity(s: SeasonState, o: IncomingOffer) {
  const id = o.fromClubId,
    team = s.clubRosters[id] ?? [];
  let cash = (s.aiBudgets[id] ?? 0) - futureCash(s, id),
    room = (s.wages.limits[id] ?? 0) - payroll(team) - wageAdjustment(s, id);
  for (const r of Object.values(s.competitions ?? {}))
    for (const b of r.bids)
      if (b.buyer === id) {
        cash -= b.fee + b.terms.bonus / 1e6;
        room -= b.terms.salary;
      }
  for (const q of s.incomingOffers)
    if (q.id !== o.id && q.fromClubId === id) {
      cash -= q.amount + (q.terms?.bonus ?? 0) / 1e6;
      room -= q.terms?.salary ?? 0;
    }
  room += released(team, o.exchanges);
  return { cash: round(cash), room, team };
}
function canLeave(s: SeasonState, id: string, o: IncomingOffer) {
  const owned = s.clubRosters[s.userTeamId].filter(
    (q) => q.id !== id && !s.activeLoans.some((l) => l.playerId === q.id) && !locked(s, q.id),
  );
  return (
    owned.length + (o.exchanges?.length ?? 0) >= 18 &&
    (owned.some((q) => q.isGoalkeeper) ||
      !!s.clubRosters[o.fromClubId]?.some((q) => q.isGoalkeeper && o.exchanges?.some((x) => x.id === q.id)))
  );
}
const alternatives = (team: RosterPlayer[], p: RosterPlayer) =>
  team.filter((q) => q.position === p.position && q.ovr >= p.ovr).length;
function begin(s: SeasonState, p: RosterPlayer, o: IncomingOffer): SeasonState {
  const { team, cash, room } = capacity(s, o),
    info = saleInterest(s, p, o.fromClubId);
  const want = info.terms;
  const salary = Math.min(
    room,
    Math.round(
      (want.salary * (0.91 + noise(o.id + 'salary') * 0.24 + (o.approach === 'urgente' ? 0.09 : 0))) / 1000,
    ) * 1000,
  );
  const terms = {
    ...want,
    salary,
    bonus: Math.min(Math.max(0, Math.round((cash - o.amount) * 1e6)), want.bonus),
  };
  const issue = returnIssue(s, p, o, proceeds(p, o).now);
  if (
    !canLeave(s, p.id, o) ||
    issue ||
    cash < o.amount ||
    salary <= 0 ||
    team.length - (o.exchanges?.length ?? 0) >= 36 ||
    team.some((q) => q.id === p.id)
  ) {
    const reason = issue ?? 'Sem espaço no elenco ou no orçamento para concluir a operação.';
    return notice(remove(s, o, reason), o, 'Negociação encerrada por ' + p.name, reason);
  }
  const earlier = s.incomingOffers.find((q) => q.playerId === p.id && q.decisionOn)?.decisionOn;
  const due = addDaysIso(s.currentDateIso, 1 + Math.floor(noise(o.id + 'days') * 3));
  const decisionOn = earlier ?? [deadline(s.currentDateIso, false, s.leagueName), due, p.contract!.expires].sort()[0];
  const updated = {
    ...o,
    terms,
    decisionOn,
    alternatives: alternatives(team, p),
    answer: 'Aguardando acordo contratual até ' + contractDate(decisionOn) + '.',
  };
  return logIncoming(change(s, updated), updated, updated.answer);
}
export function respondSale(s: SeasonState, offerId: string, action: SaleAction): SeasonState {
  let o = s.incomingOffers.find((q) => q.id === offerId);
  if (!o || o.isLoan || o.decisionOn || !open(s) || (o.expiresOn && o.expiresOn < s.currentDateIso)) return s;
  const p = player(s, o.playerId);
  if (!p || !valid(s, p)) return s;
  const clause = computeReleaseClause(p);
  const forced = o.clause || o.amount >= clause;
  if (forced || action === 'accept') {
    const next = begin(
      s,
      p,
      forced ? { ...o, exchanges: undefined, amount: clause, clause: true, installments: 1, sellOn: 0 } : o,
    );
    return decideAfterResponse(next, p.id);
  }
  if (action === 'block' || action === 'reject') {
    if (action === 'block' && locked(s, p.id)) return s;
    return action === 'block'
      ? setSalePolicy(s, p.id, 'block')
      : decideAfterResponse(frustration(remove(s, o, 'Recusada pelo seu clube'), p, o), p.id);
  }
  if (
    !Number.isFinite(action.amount) ||
    action.amount < 0.1 ||
    ![1, 2, 3].includes(action.installments) ||
    !Number.isInteger(action.sellOn) ||
    action.sellOn < 0 ||
    action.sellOn > 30
  )
    return s;
  if (action.keep && o.exchanges) {
    const remaining = o.exchanges.filter((x) => action.keep!.includes(x.id));
    o = { ...o, exchanges: remaining.length ? remaining : undefined };
  }
  const trade = credit(o.exchanges);
  const { cash } = capacity(s, o);
  const rival = s.incomingOffers.some((q) => q.playerId === p.id && q.id !== o.id && !q.isLoan);
  const limit = Math.min(
    cash,
    clause,
    (o.ceiling ?? Math.max(o.amount + trade, computePlayerMarketValue(p) * 1.13)) * (rival ? 1.07 : 1) -
      trade,
  );
  const weight = (n: number, r: number) =>
    1 +
    r * (p.age <= 23 ? 0.008 : p.age < 30 ? 0.005 : 0.002) -
    (n - 1) * (o.approach === 'econômico' ? 0.04 : 0.018);
  const asking = action.amount * weight(action.installments, action.sellOn);
  const max = Math.max(Math.min(cash, o.amount) * weight(o.installments, o.sellOn ?? 0), limit);
  const accepted = asking <= max + 0.00001 && action.amount <= cash && action.amount < clause;
  const patience = Math.max(
    0,
    (o.patience ?? 100) - (asking > max * 1.5 ? 60 : o.approach === 'urgente' ? 20 : 30),
  );
  const agreed: IncomingOffer = {
    ...o,
    amount: action.amount,
    installments: action.installments,
    sellOn: action.sellOn,
    countered: true,
  };
  const state = logProposal(s, {
    playerId: p.id,
    playerName: p.name,
    clubId: o.fromClubId,
    action: 'Contraoferta de venda',
    club: {
      mode: 'buy',
      exchanges: o.exchanges,
      fee: action.amount,
      installments: action.installments,
      sellOn: action.sellOn,
    },
    result: accepted
      ? 'Aceita pelo comprador'
      : patience
        ? 'Comprador fez outra oferta'
        : 'Comprador desistiu',
  });
  if (accepted) return decideAfterResponse(begin(state, p, agreed), p.id);
  if (!patience)
    return notice(
      remove(state, o, 'Comprador desistiu'),
      o,
      o.fromClubName + ' deixa a negociação',
      'O clube desistiu de contratar ' + p.name + ' após as contrapropostas.',
    );
  if (action.amount >= clause && limit >= clause) {
    return respondSale(
      change(state, { ...o, amount: clause, installments: 1, sellOn: 0, clause: true }),
      o.id,
      'accept',
    );
  }
  const installments = o.approach === 'econômico' ? 3 : action.installments;
  const sellOn = Math.min(action.sellOn, p.age < 24 ? 15 : 10);
  const amount = Math.min(
    clause,
    cash,
    tenth(
      Math.min(
        max / weight(installments, sellOn),
        o.amount + Math.max(0.1, (action.amount - o.amount) * 0.45),
      ),
    ),
  );
  const reply = {
    ...o,
    amount,
    installments,
    sellOn,
    patience,
    countered: true,
    answer:
      installments !== action.installments
        ? 'O comprador precisa parcelar o pagamento.'
        : sellOn < action.sellOn
          ? 'O comprador pede uma fatia menor da próxima venda.'
          : rival
            ? 'A concorrência levou o clube a rever sua oferta.'
            : 'O clube apresentou uma contraproposta.',
  };
  const next = logIncoming(change(state, reply), reply, reply.answer);
  return amount >= clause ? respondSale(next, o.id, 'accept') : next;
}
function complete(s: SeasonState, p: RosterPlayer, o: IncomingOffer) {
  const buyer = o.fromClubId,
    user = s.userTeamId,
    t = o.terms!,
    team = s.clubRosters[buyer];
  const { share, net, now, later } = proceeds(p, o);
  const incoming = o.exchanges ?? [];
  const keep = team.filter((q) => !incoming.some((x) => x.id === q.id));
  const destination = s.clubRosters[user].filter((q) => q.id !== p.id);
  const arrivals = incoming.map((x) => {
    const q = team.find((r) => r.id === x.id)!;
    return signPart(
      q,
      user,
      destination,
      s.currentDateIso,
      s.currentRound,
      x.terms,
      s.playerStats[x.id]?.matches ?? 0,
    );
  });
  const signed = sign(
    { ...p, sellOn: o.sellOn ? { clubId: user, percent: o.sellOn } : undefined },
    buyer,
    keep,
    s.currentDateIso,
    t.years,
    t.salary,
  );
  signed.contract = {
    ...signed.contract!,
    monthly: t.salary,
    role: t.role,
    bonus: t.bonus,
    clause: t.clause,
    joinedYear: s.year,
    joinedRound: s.currentRound,
    matchesBeforeSigning: s.playerStats[p.id]?.matches ?? 0,
  };
  const budgets = { ...s.aiBudgets, [buyer]: round(s.aiBudgets[buyer] - o.amount - t.bonus / 1e6) };
  if (p.sellOn) budgets[p.sellOn.clubId] = round((budgets[p.sellOn.clubId] ?? 0) + share);
  let next: SeasonState = {
    ...s,
    budget: round(s.budget + now),
    aiBudgets: budgets,
    wages: {
      ...s.wages,
      nextExpiry: [
        s.wages.nextExpiry,
        signed.contract.expires,
        ...arrivals.map((q) => q.contract!.expires),
      ].sort()[0],
    },
    clubRosters: {
      ...s.clubRosters,
      [user]: [...destination, ...arrivals].sort((a, b) => b.ovr - a.ovr),
      [buyer]: [...keep, signed].sort((a, b) => b.ovr - a.ovr),
    },
    incomingOffers: s.incomingOffers.filter((q) => q.playerId !== p.id),
    transferListedIds: s.transferListedIds.filter((id) => id !== p.id),
    loanListedIds: s.loanListedIds?.filter((id) => id !== p.id),
    installments:
      o.installments === 1
        ? s.installments
        : [
            ...s.installments,
            {
              id: 'sale-' + o.id,
              type: 'receive',
              playerName: p.name,
              otherClubName: o.fromClubName,
              amountPerInstallment: later,
              remainingCount: o.installments - 1,
              nextDueRound: s.currentRound + 6,
            },
          ],
    transfers: [
      {
        id: 'tr-sale-' + o.id,
        type: 'sell',
        round: s.currentRound,
        playerId: p.id,
        buyerId: buyer,
        sellerId: user,
        playerName: p.name,
        position: p.position,
        ovr: p.ovr,
        otherClubName: o.fromClubName,
        fee: o.amount,
        exchangeNames: o.exchanges?.map((x) => x.name),
      },
      ...arrivals.map((q) => ({
        id: 'swap-' + o.id + '-' + q.id,
        round: s.currentRound,
        type: 'buy' as const,
        playerId: q.id,
        playerName: q.name,
        buyerId: user,
        sellerId: buyer,
        otherClubName: o.fromClubName,
        ovr: q.ovr,
        position: q.position,
        fee: 0,
        exchangeFor: p.name,
      })),
      ...s.transfers,
    ],
  };
  for (const q of s.incomingOffers)
    if (q.playerId === p.id && q.id !== o.id) next = logIncoming(next, q, 'Jogador escolheu outro clube');
  const story = buildTransferStory({
    kind: 'user_sell',
    playerName: p.name,
    position: p.position,
    age: p.age,
    ovr: p.ovr,
    buyerName: o.fromClubName,
    buyerId: buyer,
    sellerName: getTeamById(user).name,
    sellerId: user,
    fee: o.amount,
    installments: o.installments,
    round: s.currentRound,
  });
  return notice(
    logIncoming(next, o, 'Venda concluída'),
    o,
    story.title,
    story.body +
      (incoming.length ? ' Chegam em troca ' + incoming.map((x) => x.name).join(' e ') + '.' : '') +
      ' Receita líquida de ' +
      formatMoneyBRL(net) +
      '.',
    true,
    story,
  );
}
// No último dia, permite autorizar as demais propostas antes de o jogador escolher.
function decideAfterResponse(s: SeasonState, id: string) {
  return s.incomingOffers.some((o) => o.playerId === id && !o.decisionOn) ? s : resolveDue(s, id);
}
function resolveDue(s: SeasonState, only?: string) {
  let next = s;
  const ids = new Set(
    s.incomingOffers
      .filter((o) => (!only || o.playerId === only) && o.decisionOn && o.decisionOn <= s.currentDateIso)
      .map((o) => o.playerId),
  );
  for (const id of ids) {
    const p = player(next, id);
    let winner: IncomingOffer | undefined,
      best = -Infinity;
    for (const o of next.incomingOffers.filter(
      (q) => q.playerId === id && q.decisionOn && q.decisionOn <= s.currentDateIso,
    )) {
      const { team, cash, room } = capacity(next, o),
        terms = o.terms;
      const issue = p && returnIssue(next, p, o, proceeds(p, o).now);
      let reason = issue ?? 'O comprador não pôde concluir a contratação.';
      if (
        p &&
        terms &&
        valid(next, p) &&
        canLeave(next, id, o) &&
        !issue &&
        team.length - (o.exchanges?.length ?? 0) < 36 &&
        !team.some((q) => q.id === id) &&
        cash >= round(o.amount + terms.bonus / 1e6) &&
        room >= terms.salary
      ) {
        const info = saleInterest(next, p, o.fromClubId);
        if (alternatives(team, p) > (o.alternatives ?? Infinity))
          reason = 'O clube encontrou outra opção para a posição.';
        else if (!respondPlayer(info, terms, 100).accepted)
          reason = o.playerName + ' recusou as condições oferecidas pelo ' + o.fromClubName + '.';
        else {
          const score = utility(p, terms, info.interest, info.profile);
          if (score > best) {
            winner = o;
            best = score;
          }
          continue;
        }
      }
      next = notice(remove(next, o, reason), o, o.fromClubName + ' não fecha com ' + o.playerName, reason);
    }
    if (p && winner) next = complete(next, p, winner);
  }
  return next;
}
export function advanceSales(s: SeasonState) {
  if (!s.incomingOffers.length) return s;
  let next = resolveDue(s);
  for (const o of next.incomingOffers) {
    if (o.isLoan || o.decisionOn || !next.incomingOffers.some((q) => q.id === o.id)) continue;
    const p = player(next, o.playerId);
    if (!p || !valid(next, p) || !open(next) || (o.expiresOn && o.expiresOn < s.currentDateIso)) {
      next = remove(next, o, 'Proposta expirada');
      continue;
    }
    if (o.clause || o.amount >= computeReleaseClause(p)) next = respondSale(next, o.id, 'accept');
  }
  return next;
}
