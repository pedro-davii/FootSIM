import {wageAdjustment,futureCash} from './loanLedger';
import { addDaysIso } from './calendarDates';
import { contractDate, payroll, sign, salaryAsk } from './contracts';
import { getTeamById } from './divisions';
import { formatMoneyBRL, RosterPlayer, TransferRecord } from './marketEngine';
import { offeredInTrade,logProposal } from './marketLedger';
import type { PersonalTerms } from './negotiations';
import { limitNews } from './news';
import { negotiationProfile, respondPlayer, roles } from './playerTerms';
import type { SeasonState } from './seasonEngine';
import { computeReleaseClause, getTransferWindowStatus, profile, recruitment, transferWindowCloseIso } from './transferMarketEngine';

export interface RivalBid {
  buyer: string;
  fee: number;
  terms: PersonalTerms;
  interest: number;
}
export interface Competition {
  seller: string;
  playerName: string;
  until: string;
  bids: RivalBid[];
}

function roll(key: string) {
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
const windowKey = (s: SeasonState) => s.year + (s.currentDateIso.slice(5, 7) < '07' ? '-1' : '-2');
const isOpen = (s: SeasonState) => getTransferWindowStatus(s.currentRound, s.year, s.currentDateIso, s.leagueName).isOpen;
export function deadline(date: string, free = false, leagueName?: string) {
  const until = addDaysIso(date, 3);
  const last = transferWindowCloseIso(date, leagueName);
  return free || until < last ? until : last;
}
const price = (n: number) => Math.round(n * 1e6) / 1e6;
const source = (s: SeasonState, seller: string) =>
  seller === 'free-agent' ? s.freeAgents : (s.clubRosters[seller] ?? []);
const name = (club: string) => getTeamById(club).name;

function fits(s: SeasonState, b: RivalBid, id: string) {
  const team = s.clubRosters[b.buyer];
  if (!team || team.length >= 36 || team.some((p) => p.id === id)) return false;
  let funds = (s.aiBudgets[b.buyer] ?? 0)-futureCash(s,b.buyer);
  let room = (s.wages.limits[b.buyer] ?? 0) - payroll(team)-wageAdjustment(s,b.buyer);
  for (const o of s.incomingOffers)
    if (o.fromClubId === b.buyer) {
      funds -= o.amount + (o.terms?.bonus ?? 0) / 1e6;
      room -= o.terms?.salary ?? 0;
    }
  for (const [pid, race] of Object.entries(s.competitions ?? {})) {
    if (pid === id) continue;
    const other = race.bids.find((q) => q.buyer === b.buyer);
    if (other) {
      funds -= other.fee + other.terms.bonus / 1e6;
      room -= other.terms.salary;
    }
  }
  return b.fee + b.terms.bonus / 1e6 <= funds && b.terms.salary <= room;
}

// O sorteio é estável por atleta e janela. Reabrir a tela não muda a concorrência.
export function findCompetition(s: SeasonState, p: RosterPlayer, seller: string): Competition | undefined {
  if(offeredInTrade(s,p.id))return;
  const key = windowKey(s) + '/' + p.id;
  const upside = p.age <= 23 && (p.potential ?? p.ovr) >= 80;
  const form = s.playerStats[p.id];
  const chance = Math.min(
    0.55,
    0.09 +
      Math.max(0, p.ovr - 68) * 0.022 +
      (upside ? 0.16 : 0) +
      Math.min(0.1, ((form?.goals ?? 0) + (form?.assists ?? 0)) * 0.015),
  );
  if (
    !isOpen(s) ||
    roll(key) > chance ||
    s.transfers.some((t) => t.playerId === p.id) ||
    s.activeLoans.some((l) => l.playerId === p.id)
  )
    return;
  if (seller !== 'free-agent' && (p.contract?.clubId !== seller || source(s, seller).length <= 18)) return;
  if (seller !== 'free-agent' && s.transfers.filter((t) => t.sellerId === seller).length >= 5) return;
  const candidates: RivalBid[] = [];
  for (const [buyer, roster] of Object.entries(s.clubRosters)) {
    if (
      buyer === seller ||
      buyer === s.userTeamId ||
      buyer === s.previousSeller?.[p.id] ||
      !s.aiBudgets[buyer]
    )
      continue;
    if (s.transfers.filter((t) => t.buyerId === buyer).length >= 5) continue;
    const need = recruitment(profile(roster), p, upside);
    if (need <= 0 || roll(key + buyer + 'need') > Math.min(0.9, 0.25 + need * 0.03)) continue;
    const info = negotiationProfile(s, p, seller, buyer);
    if (info.locked || info.interest < 35) continue;
    const fee = info.clauseOnly
      ? computeReleaseClause(p)
      : Math.min(
          computeReleaseClause(p),
          Math.round(info.price * (1.02 + roll(key + buyer) * 0.12) * 10) / 10,
        );
    if (fee > s.aiBudgets[buyer] * 0.75) continue;
    const terms = {
      ...info.terms,
      salary: Math.round((info.terms.salary * (1.03 + roll(key + buyer + 'pay') * 0.14)) / 1000) * 1000,
    };
    const bid = { buyer, fee, terms, interest: info.interest };
    if (respondPlayer(info, terms, 100).accepted && fits(s, bid, p.id)) candidates.push(bid);
  }
  if (!candidates.length) return;
  const bids = candidates
    .sort((a, b) => b.fee - a.fee || b.interest - a.interest)
    .slice(0, roll(key + 'two') < 0.28 ? 2 : 1);
  return { seller, playerName: p.name, bids, until: deadline(s.currentDateIso, false, s.leagueName) };
}

export function utility(p: RosterPlayer, terms: PersonalTerms, interest: number, personality: string) {
  const base = salaryAsk(p);
  return (
    interest * (personality === 'Ambicioso' ? 0.78 : 0.52) +
    roles.indexOf(terms.role) * (personality === 'Competitivo' ? 12 : 6) +
    ((terms.salary + terms.bonus / 24) / base) * (personality === 'Financeiro' ? 100 : 70) -
    Math.abs(terms.years - (p.age >= 32 ? 2 : 4)) * 2
  );
}
export function preferredRival(s: SeasonState, p: RosterPlayer) {
  const race = s.competitions?.[p.id];
  if (!race) return;
  const info = negotiationProfile(s, p, race.seller);
  return race.bids
    .filter((b) => fits(s, b, p.id))
    .map((b) => ({ ...b, score: utility(p, b.terms, b.interest, info.profile) }))
    .sort((a, b) => b.score - a.score)[0];
}
export function rivalResponse(
  s: SeasonState,
  p: RosterPlayer,
  offer: PersonalTerms,
  patience: number,
  info: ReturnType<typeof negotiationProfile>,
) {
  const rival = preferredRival(s, p);
  if (!rival || utility(p, offer, info.interest, info.profile) >= rival.score) return;
  const left = Math.max(0, patience - (info.profile === 'Impaciente' ? 45 : 30));
  const reason =
    roles.indexOf(rival.terms.role) > roles.indexOf(offer.role)
      ? 'mais espaço no time'
      : rival.interest > info.interest + 15
        ? 'um projeto esportivo mais atraente'
        : 'melhores condições financeiras';
  const counter = {
    ...offer,
    salary:
      Math.ceil(
        (offer.salary +
          ((rival.score - utility(p, offer, info.interest, info.profile) + 1) * salaryAsk(p)) /
            (info.profile === 'Financeiro' ? 100 : 70)) /
          1000,
      ) * 1000,
  };
  return {
    accepted: false,
    patience: left,
    counter: left ? counter : undefined,
    message: left
      ? 'O ' + name(rival.buyer) + ' oferece ' + reason + '. Melhore o contrato para superar a proposta.'
      : 'O atleta preferiu a proposta do ' + name(rival.buyer) + '.',
  };
}

function notice(s: SeasonState, id: string, title: string, body: string, ended = false): SeasonState {
  const item = {
    id: 'watch-' + s.currentDateIso + '-' + id + (ended ? '-end' : '-bid'),
    category: 'market' as const,
    date: s.currentDateIso,
    round: s.currentRound,
    title,
    body,
    source: 'Departamento de futebol',
    watchId: id,
    marketTab: ended ? ('historico' as const) : ('buscar' as const),
  };
  return { ...s, newsFeed: limitNews([item, ...s.newsFeed], s.incomingOffers) };
}
export function startCompetition(s: SeasonState, p: RosterPlayer, seller: string) {
  if (s.competitions?.[p.id]) return s;
  const race = findCompetition(s, p, seller);
  if (!race) return s;
  const talk = s.negotiations?.[p.id];
  if (talk && talk.stage !== 'closed' && talk.stage !== 'waiting' && talk.until < race.until)
    race.until = talk.until;
  const next = { ...s, competitions: { ...s.competitions, [p.id]: race } };
  return notice(
    next,
    p.id,
    'Disputa por ' + p.name,
    race.bids.map((b) => name(b.buyer)).join(' e ') +
      (race.bids.length === 1 ? ' apresentou proposta.' : ' apresentaram propostas.') +
      ' O empresário recebe ofertas até ' +
      contractDate(race.until) +
      '.',
  );
}
export function clearCompetition(s: SeasonState, id: string) {
  if (!s.competitions?.[id]) return s;
  const competitions = { ...s.competitions };
  delete competitions[id];
  return {
    ...s,
    competitions,
    newsFeed: s.newsFeed.map((n) => (n.watchId === id && !n.read ? { ...n, read: true } : n)),
  };
}
export function settleRace(s: SeasonState, id: string, r: Competition): SeasonState {
  const p = source(s, r.seller).find((q) => q.id === id);
  const rival = p && preferredRival(s, p);
  const next = clearCompetition(s, id);
  const free = r.seller === 'free-agent';
  if (
    !p ||
    !rival ||
    (!free && p.contract?.clubId !== r.seller) ||
    negotiationProfile(s, p, r.seller).locked ||
    s.activeLoans.some((l) => l.playerId === id)
  )
    return next;
  const { buyer, fee, terms } = rival;
  const share = free ? 0 : price((fee * (p.sellOn?.percent ?? 0)) / 100);
  const income = p.sellOn?.clubId === s.userTeamId ? share : 0;
  const signed = sign(
    { ...p, sellOn: undefined },
    buyer,
    s.clubRosters[buyer],
    s.currentDateIso,
    terms.years,
    terms.salary,
  );
  const player = {
    ...signed,
    contract: {
      ...signed.contract!,
      role: terms.role,
      monthly: terms.salary,
      bonus: terms.bonus,
      clause: terms.clause,
    },
  };
  const remaining = source(s, r.seller).filter((q) => q.id !== id);
  const tr: TransferRecord = {
    id: 'tr-ai-race-' + id + '-' + s.currentDateIso,
    playerId: id,
    playerName: p.name,
    buyerId: buyer,
    sellerId: free ? undefined : r.seller,
    standout: !free && p.ovr >= profile(source(s, r.seller)).starOvr,
    position: p.position,
    ovr: p.ovr,
    fee,
    otherClubName: free ? 'Livre' : name(r.seller),
    round: s.currentRound,
    type: 'buy',
  };
  const negotiations = { ...s.negotiations };
  delete negotiations[id];
  const result =
    name(buyer) +
    ' contratou ' +
    p.name +
    (free ? ' sem taxa de transferência.' : ' por ' + formatMoneyBRL(fee) + '.');
  const moved: SeasonState = {
    ...next,
    budget: price(s.budget + income),
    negotiations,
    wages:
      player.contract.expires < s.wages.nextExpiry
        ? { ...s.wages, nextExpiry: player.contract.expires }
        : s.wages,
    transfers: [tr, ...s.transfers],
    freeAgents: free ? remaining : s.freeAgents,
    clubRosters: {
      ...s.clubRosters,
      ...(free ? {} : { [r.seller]: remaining }),
      [buyer]: [...s.clubRosters[buyer], player].sort((a, b) => b.ovr - a.ovr),
    },
    aiBudgets: {
      ...s.aiBudgets,
      [buyer]: price(s.aiBudgets[buyer] - fee - terms.bonus / 1e6),
      ...(free ? {} : { [r.seller]: price(s.aiBudgets[r.seller] + fee - share) }),
    },
  };
  if (share && !income && p.sellOn)
    moved.aiBudgets[p.sellOn.clubId] = price((moved.aiBudgets[p.sellOn.clubId] ?? 0) + share);
  return notice(
    logProposal(moved, {
      playerId: id,
      playerName: p.name,
      clubId: buyer,
      action: 'Disputa encerrada',
      result,
    }),
    id,
    p.name + ' escolheu o ' + name(buyer),
    result + (income ? ' Seu clube recebeu ' + formatMoneyBRL(income) + ' de repasse.' : ''),
    true,
  );
}

export function advanceCompetitions(s: SeasonState): SeasonState {
  let next = s;
  const open = isOpen(s);
  for (const [id, r] of Object.entries(s.competitions ?? {})) {
    if (r.until < s.currentDateIso || !open) next = settleRace(next, id, r);
  }
  if (!open) return next;
  const targets = new Set([...(s.interestIds ?? []), ...Object.keys(s.negotiations ?? {})]);
  if (!targets.size) return next;
  // Uma verificação semanal por alvo, distribuída entre os dias do calendário.
  const day = Math.floor(Date.parse(s.currentDateIso) / 86400000) % 7;
  const due = new Set(
    [...targets].filter(
      (id) =>
        !next.competitions?.[id] &&
        Math.floor(roll(id + 'watch') * 7) === day &&
        (!next.negotiations?.[id] ||
          (next.negotiations[id].until >= s.currentDateIso &&
            ['club', 'player'].includes(next.negotiations[id].stage))),
    ),
  );
  if (!due.size) return next;
  for (const [seller, players] of [...Object.entries(s.clubRosters), ['free-agent', s.freeAgents] as const]) {
    if (seller === s.userTeamId) continue;
    for (const p of players)
      if (due.has(p.id)) {
        next = startCompetition(next, p, seller);
        due.delete(p.id);
      }
    if (!due.size) break;
  }
  return next;
}
