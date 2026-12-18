import { checkExchange, completeExchange, credit, Exchange } from './exchanges';
import { wageAdjustment } from './loanLedger';
import {
  advanceCompetitions,
  deadline,
  settleRace,
  clearCompetition,
  rivalResponse,
  startCompetition,
} from './competition';
import { offeredInTrade,commitments, logProposal, payment } from './marketLedger';
import { context, negotiationProfile, respondPlayer, roles } from './playerTerms';
import { Contract, fitsPayroll, payroll, sign } from './contracts';
import { formatMoneyBRL, RosterPlayer } from './marketEngine';
import { buildTransferStory, limitNews, marketNews } from './news';
import type { NewsItem, SeasonState } from './seasonEngine';
import { addDaysIso } from './calendarDates';
import { getTeamById } from './divisions';
import { computeReleaseClause, evaluateBuyProposal, getTransferWindowStatus } from './transferMarketEngine';

export { negotiationProfile, respondPlayer, roles, payment };
// Valores de transferência e multa em milhões. Salários e luvas em reais.
export interface ClubTerms {
  mode: 'buy' | 'clause' | 'loan';
  fee: number;
  installments: 1 | 2 | 3;
  sellOn: number;
  buyOptionFee?: number;
  exchangeIds?: string[];
  exchanges?: Exchange[];
}
export interface PersonalTerms {
  salary: number;
  bonus: number;
  years: number;
  role: Contract['role'];
  clause: number;
}
export interface Talk {
  seller: string;
  until: string;
  stage: 'waiting' | 'club' | 'player' | 'confirm' | 'closed';
  pending?: ClubTerms;
  personal?: PersonalTerms;
  playerName?: string;
  unable?: boolean;
  message: string;
  club?: ClubTerms;
  clubCounter?: ClubTerms;
  counter?: PersonalTerms;
  patience: number;
}
export type Bid =
  | { stage: 'confirm' }
  | { stage: 'club'; terms: ClubTerms }
  | { stage: 'player'; terms: PersonalTerms };
const round = (n: number) => Math.round(n * 10) / 10;
const money = (n: number) => Math.round(n * 1e6) / 1e6;
export function currentTalk(s: SeasonState, p: RosterPlayer, seller: string) {
  const t = s.negotiations?.[p.id];
  return t && t.seller === seller && t.until >= s.currentDateIso ? t : undefined;
}
export function resale(p: RosterPlayer, fee: number) {
  const share = money((fee * (p.sellOn?.percent ?? 0)) / 100);
  return { share, net: money(fee - share) };
}

export function submitBid(s: SeasonState, id: string, seller: string, bid: Bid) {
  const p = (seller === 'free-agent' ? s.freeAgents : s.clubRosters[seller])?.find((q) => q.id === id);
  const candidate =
    p &&
    ((bid.stage === 'club' && bid.terms.mode !== 'loan') ||
      (seller === 'free-agent' && bid.stage === 'player'))
      ? startCompetition(s, p, seller)
      : s;
  const out = processBid(candidate, id, seller, bid);
  if (out.error || !p) return { ...out, season: s, lost: false };
  const next = out.done ? clearCompetition(out.season, id) : out.season;
  const talk = next.negotiations?.[id];
  const entry = {
    playerId: id,
    playerName: p.name,
    clubId: seller,
    action: bid.stage === 'club' ? 'Proposta ao clube' : bid.stage === 'player' ? 'Contrato' : 'Assinatura',
    club: bid.stage === 'club' ? (talk?.club ?? bid.terms) : undefined,
    personal: bid.stage === 'player' ? bid.terms : undefined,
    counter: talk?.counter,
    result: out.done
      ? 'Contratação concluída' +
        (s.negotiations?.[id]?.club?.exchanges?.length
          ? ' em troca por ' + s.negotiations[id].club!.exchanges!.map((x) => x.name).join(' e ')
          : '')
      : (talk?.message ?? ''),
  };
  const logged = logProposal(next, entry);
  const race = next.competitions?.[id];
  if (race && bid.stage === 'player' && talk?.stage === 'closed') {
    const final = settleRace(logged, id, race);
    if (!final.negotiations?.[id]) return { ...out, season: final, lost: true };
  }
  return { ...out, season: logged, lost: false };
}

function processBid(
  s: SeasonState,
  id: string,
  seller: string,
  bid: Bid,
): { season: SeasonState; error?: string; done?: boolean } {
  const fail = (error: string) => ({ season: s, error });
  const buyer = s.userTeamId;
  const funds = commitments(s, id);
  const free = seller === 'free-agent';
  const source = free ? s.freeAgents : (s.clubRosters[seller] ?? []);
  const p = source.find((q) => q.id === id);
  const roster = s.clubRosters[buyer];
  if(offeredInTrade(s,id))return fail('Atleta incluído em uma proposta de troca.');
  if (
    !p ||
    roster.some((q) => q.id === id) ||
    s.activeLoans.some((l) => l.playerId === id) ||
    (p.contract && p.contract.clubId !== seller)
  )
    return fail('Atleta indisponível.');
  if (!free && !getTransferWindowStatus(s.currentRound, s.year, s.currentDateIso, s.leagueName).isOpen)
    return fail('Janela fechada.');
  const info = negotiationProfile(s, p, seller);
  const talk = currentTalk(s, p, seller);
  const date = s.currentDateIso;
  const keep = (stage: Talk['stage'], message: string, patience: number, extra: Partial<Talk> = {}) => {
    const next: Talk = {
      stage,
      message,
      patience,
      seller,
      until: stage === 'closed' ? addDaysIso(date, 6) : (s.competitions?.[id]?.until ?? deadline(date, free, s.leagueName)),
      ...extra,
    };
    return { season: { ...s, negotiations: { ...s.negotiations, [id]: next } } };
  };
  if (talk?.stage === 'waiting') return fail('Aguarde a resposta por e-mail.');
  const report = s.scoutReports[id];
  if (!talk && (!report?.completed || (report.expiresOn && report.expiresOn <= date)))
    return fail('Solicite um relatório válido ao olheiro.');
  if (info.locked) return fail('O clube precisa manter 18 atletas e um goleiro.');
  if (talk?.stage === 'confirm' && bid.stage !== 'confirm') return fail('O acordo aguarda sua confirmação.');
  const clause = bid.stage === 'club' && bid.terms.mode === 'clause';
  if (talk?.stage === 'closed' && !(clause && !talk.club && !talk.unable))
    return fail('Negociação encerrada.');
  let club = free ? { mode: 'buy' as const, fee: 0, installments: 1 as const, sellOn: 0 } : talk?.club;
  let personal: PersonalTerms | undefined;
  const swap = club?.exchangeIds?.length
    ? checkExchange(s, p, seller, club.exchangeIds, club.fee, club.exchanges)
    : undefined;
  if (swap?.error) return fail(swap.error);
  if (bid.stage === 'club') {
    if (free || (talk && talk.stage !== 'club' && talk.stage !== 'closed'))
      return fail('Negocie o contrato diretamente com o jogador.');
    const t = bid.terms;
    const ids = t.exchangeIds ?? [];
    if (!Array.isArray(ids) || (ids.length && t.mode !== 'buy'))
      return fail('Jogadores só podem entrar em compras negociadas.');
    const loan = t.mode === 'loan';
    if (
      !Number.isFinite(t.fee) ||
      t.fee < 0 ||
      (!ids.length && !t.fee) ||
      ![1, 2, 3].includes(t.installments) ||
      !Number.isInteger(t.sellOn) ||
      t.sellOn < 0 ||
      t.sellOn > 30
    )
      return fail('Condições inválidas.');
    club = clause
      ? { mode: 'clause', fee: computeReleaseClause(p), sellOn: 0, installments: 1 }
      : loan
        ? {
            mode: 'loan',
            fee: t.fee,
            installments: 1,
            sellOn: 0,
            buyOptionFee: t.buyOptionFee ? round(info.value * 1.1) : undefined,
          }
        : { mode: 'buy', fee: t.fee, installments: t.installments, sellOn: t.sellOn };
    if (ids.length) {
      const swap = checkExchange(s, p, seller, ids, t.fee);
      if (swap.error) return fail(swap.error);
      club = {
        ...club,
        exchangeIds: [...ids],
        exchanges: swap.items,
        installments: t.fee ? t.installments : 1,
      };
    }
    if (payment(club).now > funds.available) return fail('Caixa insuficiente para a entrada.');
    if (!clause && info.clauseOnly) return fail('O clube só libera pela multa.');
    if (loan && !fitsPayroll(s, buyer, p)) return fail('O salário ultrapassa o limite mensal da folha.');
    const answer = clubReply(s, p, seller, club, talk?.patience ?? 100, info.interest, date);
    return { season: { ...s, negotiations: { ...s.negotiations, [id]: answer } } };
  } else if (bid.stage === 'player') {
    if (!club || (!free && talk?.stage !== 'player')) return fail('Negocie primeiro com o clube.');
    personal = bid.terms;
    if (
      ![personal.salary, personal.bonus, personal.clause].every(Number.isFinite) ||
      personal.salary <= 0 ||
      personal.bonus < 0 ||
      personal.clause <= 0 ||
      !roles.includes(personal.role) ||
      !Number.isInteger(personal.years) ||
      personal.years < 1 ||
      personal.years > 5
    )
      return fail('Contrato inválido.');
    const patience = talk?.patience ?? 100;
    const response = respondPlayer(info, personal, patience);
    const result = response.accepted ? (rivalResponse(s, p, personal, patience, info) ?? response) : response;
    if (!result.accepted)
      return keep(result.patience ? 'player' : 'closed', result.message, result.patience, {
        club,
        counter: result.counter,
      });
    if (money(payment(club).now + personal.bonus / 1e6) > funds.available)
      return fail('Caixa insuficiente para entrada e luvas.');
    if (
      payroll(roster) - (swap?.wages ?? 0) + personal.salary >
      s.wages.limits[buyer] - wageAdjustment(s, buyer) - funds.wages
    )
      return fail('O salário ultrapassa o limite mensal da folha.');
    return keep(
      'confirm',
      'O jogador aceitou os termos. Confira o acordo antes de assinar.',
      result.patience,
      { club, personal: { ...personal } },
    );
  }

  if (talk?.stage !== 'confirm' || !club || (!talk.personal && club.mode !== 'loan'))
    return fail('Acordo indisponível ou vencido.');
  personal = talk.personal;
  const { now, later } = payment(club);
  const cost = money(now + (personal?.bonus ?? 0) / 1e6);
  if (cost > funds.available) return fail('Caixa insuficiente para entrada e luvas.');
  const loan = club.mode === 'loan';
  let signed = p;
  if (personal) {
    const base = sign(p, buyer, roster, date, personal.years, personal.salary);
    signed = {
      ...base,
      sellOn: club.sellOn ? { clubId: seller, percent: club.sellOn } : undefined,
      contract: {
        ...base.contract!,
        monthly: personal.salary,
        role: personal.role,
        clause: personal.clause,
        bonus: personal.bonus,
        joinedRound: s.currentRound,
        joinedYear: s.year,
        matchesBeforeSigning: s.playerStats[p.id]?.matches ?? 0,
        interest: Math.max(50, info.interest),
      },
    };
  }
  if (
    swap
      ? payroll(roster) - swap.wages + signed.contract!.monthly >
        s.wages.limits[buyer] - wageAdjustment(s, buyer) - funds.wages
      : !fitsPayroll(s, buyer, signed)
  )
    return fail('O salário ultrapassa o limite mensal da folha.');
  const key = id + '-' + date;
  const name = free ? 'Sem clube' : getTeamById(seller).name;
  const remaining = source.filter((q) => q.id !== id);
  const negotiations = { ...s.negotiations };
  delete negotiations[id];
  const story = buildTransferStory({
    kind: free ? 'free_agent' : loan ? 'user_loan_in' : 'user_buy',
    buyerName: getTeamById(buyer).name,
    buyerId: buyer,
    sellerName: name,
    sellerId: free ? undefined : seller,
    playerName: p.name,
    position: p.position,
    age: p.age,
    ovr: p.ovr,
    fee: club.fee,
    installments: club.installments,
    contractYears: personal?.years,
    monthlySalary: signed.contract?.monthly,
    round: s.currentRound,
  });
  if (swap)
    story.body += ' ' + name + ' também recebe ' + swap.items.map((x) => x.name).join(' e ') + ' na troca.';
  const share = free || loan ? 0 : resale(p, club.fee).share;
  const refund = p.sellOn?.clubId === buyer ? share : 0;
  const next: SeasonState = {
    ...s,
    negotiations,
    budget: money(s.budget - cost + refund),
    wages:
      signed.contract && signed.contract.expires < s.wages.nextExpiry
        ? { ...s.wages, nextExpiry: signed.contract.expires }
        : s.wages,
    freeAgents: free ? remaining : s.freeAgents,
    clubRosters: {
      ...s.clubRosters,
      ...(free ? {} : { [seller]: remaining }),
      [buyer]: [...roster, signed].sort((a, b) => b.ovr - a.ovr),
    },
    aiBudgets: free
      ? s.aiBudgets
      : { ...s.aiBudgets, [seller]: money((s.aiBudgets[seller] ?? 0) + club.fee - share) },
    newsFeed: marketNews(s, story.title, story.body, 'historico', story),
    installments:
      club.installments === 1
        ? s.installments
        : [
            ...s.installments,
            {
              id: 'pay-' + key,
              type: 'pay',
              playerName: p.name,
              otherClubName: name,
              amountPerInstallment: later,
              remainingCount: club.installments - 1,
              nextDueRound: s.currentRound + 6,
            },
          ],
    activeLoans: !loan
      ? s.activeLoans
      : [
          ...s.activeLoans,
          {
            id: 'loan-' + key,
            playerId: id,
            playerName: p.name,
            fromClubId: seller,
            fromClubName: name,
            toClubId: buyer,
            buyOptionFee: club.buyOptionFee,
            seasonYear: s.year,
          },
        ],
    transfers: [
      {
        id: 'buy-' + key,
        round: s.currentRound,
        type: 'buy',
        playerId: id,
        buyerId: buyer,
        sellerId: free ? undefined : seller,
        playerName: p.name + (free ? ' (Livre)' : loan ? ' (Emp.)' : ''),
        position: p.position,
        ovr: p.ovr,
        otherClubName: name,
        fee: club.fee,
      },
      ...s.transfers,
    ],
  };
  if (share && !refund && p.sellOn)
    next.aiBudgets[p.sellOn.clubId] = money((next.aiBudgets[p.sellOn.clubId] ?? 0) + share);
  if (swap) completeExchange(next, seller, swap.items);
  return { season: next, done: true };
}

function reply(s: SeasonState, id: string, talk: Talk): Talk {
  const date = talk.until;
  const seller = talk.seller;
  const base = { seller, until: deadline(date, false, s.leagueName), patience: 100 };
  const unavailable = (message: string): Talk => ({ ...base, stage: 'closed', unable: true, message });
  const p = s.clubRosters[seller]?.find((q) => q.id === id);
  if (!p || (p.contract && p.contract.clubId !== seller) || s.activeLoans.some((l) => l.playerId === id))
    return unavailable('O atleta não está mais disponível neste clube.');
  const info = negotiationProfile(s, p, seller);
  // Apenas carreiras antigas podem ter uma proposta aguardando a virada do dia.
  const club = talk.pending;
  if (!club || info.locked) return unavailable('O clube não pode mais liberar o jogador.');
  if (!getTransferWindowStatus(s.currentRound, s.year, date, s.leagueName).isOpen) return unavailable('A janela fechou.');
  return clubReply(s, p, seller, club, talk.patience, info.interest, date);
}

function clubReply(
  s: SeasonState,
  p: RosterPlayer,
  seller: string,
  club: ClubTerms,
  previousPatience: number,
  interest: number,
  date: string,
): Talk {
  const base = { seller, until: deadline(date, false, s.leagueName), patience: 100 };
  const loan = club.mode === 'loan';
  const race = s.competitions?.[p.id];
  if (race) base.until = race.until;
  const competingFee = race ? Math.max(...race.bids.map((b) => b.fee)) : 0;
  if (loan && race)
    return {
      ...base,
      stage: 'club',
      patience: Math.min(previousPatience, 85),
      message: 'Há uma oferta de compra. O clube só aceita negociar em definitivo.',
    };
  const response = evaluateBuyProposal({
    ...context(s, p, seller),
    isLoan: loan,
    competingFee,
    payReleaseClause: club.mode === 'clause',
    offerAmount: money(club.fee + credit(club.exchanges)),
    installments: club.installments,
    sellOn: club.sellOn,
    buyOptionFee: club.buyOptionFee,
  });
  if (response.status !== 'accepted') {
    if (club.exchanges && response.counterAmount) {
      response.counterAmount = Math.max(0, round(response.counterAmount - credit(club.exchanges)));
      response.message =
        'O clube pede ' +
        formatMoneyBRL(response.counterAmount) +
        ' mais ' +
        club.exchanges.map((x) => x.name).join(' e ') +
        '.';
    }
    const patience = Math.max(0, previousPatience - (response.status === 'counter' ? 20 : 45));
    if (!patience)
      return {
        ...base,
        stage: 'closed',
        until: addDaysIso(date, 6),
        message: 'O clube encerrou as conversas. Ainda é possível pagar a multa.',
        patience: 0,
      };
    return {
      ...base,
      stage: 'club',
      message: (race ? 'Há concorrência pelo atleta. ' : '') + response.message,
      patience,
      clubCounter: response.counterAmount ? { ...club, fee: response.counterAmount } : undefined,
    };
  }

  if (loan && interest < 15) {
    return {
      ...base,
      stage: 'closed',
      unable: true,
      message: 'O clube aceitou, mas o atleta recusou o empréstimo.',
    };
  }
  return {
    ...base,
    stage: loan ? 'confirm' : 'player',
    club,
    message: loan
      ? 'Empréstimo aprovado. Confira o acordo.'
      : 'O clube aceitou a proposta de ' +
        formatMoneyBRL(club.fee) +
        (club.exchanges ? ' mais ' + club.exchanges.map((x) => x.name).join(' e ') : '') +
        '. Você pode negociar com o empresário.',
  };
}

// O calendário pode avançar por descanso, partida ou simulação. Cada envio produz um único e-mail.
export function deliverReplies(s: SeasonState): SeasonState {
  s = advanceCompetitions(s);
  if (!s.negotiations) return s;
  let negotiations = s.negotiations;
  const mail: NewsItem[] = [];
  for (const [id, t] of Object.entries(s.negotiations)) {
    const waiting = t.stage === 'waiting';
    const expired =
      t.until < s.currentDateIso ||
      (!waiting &&
        t.seller !== 'free-agent' &&
        !getTransferWindowStatus(s.currentRound, s.year, s.currentDateIso, s.leagueName).isOpen);
    if (!expired && (!waiting || t.until > s.currentDateIso)) continue;
    if (negotiations === s.negotiations) negotiations = { ...s.negotiations };
    if (!waiting) {
      if (t.stage !== 'closed') {
        const player = (t.seller === 'free-agent' ? s.freeAgents : s.clubRosters[t.seller])?.find(
          (p) => p.id === id,
        );
        s = logProposal(s, {
          playerId: id,
          playerName: player?.name ?? t.playerName ?? id,
          clubId: t.seller,
          action: 'Prazo encerrado',
          result: 'Negociação expirada.',
        });
      }
      delete negotiations[id];
      continue;
    }
    const answer = reply(s, id, t);
    negotiations[id] = answer;
    const name = getTeamById(t.seller).name;
    mail.push({
      id: 'reply-' + t.stage + '-' + id + '-' + t.until,
      round: s.currentRound,
      date: t.until,
      category: 'market',
      negotiationId: id,
      marketTab: 'propostas',
      source: 'Departamento de futebol',
      kicker: 'E-mail · ' + name,
      title: 'Proposta · ' + t.playerName + ' · ' + name,
      body: answer.message,
      clubIds: [t.seller],
    });
  }
  if (negotiations === s.negotiations) return s;
  return {
    ...s,
    negotiations,
    newsFeed: mail.length ? limitNews([...mail, ...s.newsFeed], s.incomingOffers) : s.newsFeed,
  };
}
