import { europeLeague } from '../data/world';
import { Contract, reais, roleFor, salaryAsk, suggestedYears } from './contracts';
import { computeInitialBudget, computePlayerMarketValue, RosterPlayer } from './marketEngine';
import { getDerbyName } from './news';
import type { SeasonState } from './seasonEngine';
import type { PersonalTerms } from './negotiations';
import { clubPrice } from './transferMarketEngine';
export const roles: Contract['role'][] = ['Reserva', 'Promessa', 'Rotação', 'Titular', 'Essencial'];
const personalities = ['Ambicioso', 'Leal', 'Financeiro', 'Competitivo', 'Paciente', 'Impaciente'] as const;
const round = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

export function context(s: SeasonState, p: RosterPlayer, seller: string) {
  const sellerRoster = s.clubRosters[seller] ?? [];
  // A IA disponibiliza reservas com pouca perspectiva de minutos.
  const surplus =
    p.contract?.role === 'Reserva' &&
    sellerRoster.filter((q) => q.position === p.position && q.ovr > p.ovr).length >= 2;
  return {
    player: p,
    sellerRoster,
    buyerId: s.userTeamId,
    sellerId: seller,
    date: s.currentDateIso,
    sellerBudget: s.aiBudgets[seller],
    listed: surplus || s.transferListedIds.includes(p.id),
  };
}

export function negotiationProfile(s: SeasonState, p: RosterPlayer, seller: string, buyer = s.userTeamId) {
  const free = seller === 'free-agent';

  const roster = s.clubRosters[buyer];
  const source = s.clubRosters[seller] ?? [];
  const seed = [...p.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0);
  const profile = personalities[seed % personalities.length];
  const role = roleFor(p, roster);
  const rival = !!getDerbyName(seller, buyer);
  const prestige = free
    ? 0
    : Math.max(-22, Math.min(22, (computeInitialBudget(roster) - computeInitialBudget(source)) * 0.25));
  const top = s.leagueName === 'Série A' ? s.standings : s.otherStandings;
  const isTop = (id: string) => !!europeLeague(id) || top.some((r) => r.clubId === id);
  const division = free || isTop(seller) === isTop(buyer) ? 0 : isTop(buyer) ? 12 : -12;
  const row = s.standings.find((r) => r.clubId === buyer) ?? s.otherStandings.find((r) => r.clubId === buyer);
  const form = row && row.played >= 4 ? (row.points / row.played - 1.35) * 6 : 0;
  const space = roles.indexOf(role) - 2;
  const attachment = free ? -10 : ((p.contract?.happiness ?? 70) + (p.contract?.interest ?? 70) - 140) * 0.22;
  const important = p.contract?.role === 'Essencial' || p.contract?.role === 'Titular';
  const downgrade =
    important && p.age < 32 && !free ? Math.min(26, Math.max(0, -prestige - 4) + (division < 0 ? 10 : 0)) : 0;
  const interest = clamp(
    58 +
      (prestige + division) * (profile === 'Ambicioso' ? 1.4 : 1) +
      form +
      space * (profile === 'Competitivo' || p.age <= 21 ? 9 : 5) -
      downgrade * (profile === 'Financeiro' ? 0.55 : 1) -
      attachment -
      (rival ? 15 : 0) -
      (profile === 'Leal' && !free ? 10 : 0),
  );
  const salary =
    Math.round(
      (salaryAsk(p) * (1 + Math.max(0, 70 - interest) / 170 + (profile === 'Financeiro' ? 0.16 : 0.04))) /
        1000,
    ) * 1000;
  const value = computePlayerMarketValue(p);
  const years = suggestedYears(p);
  const terms: PersonalTerms = {
    salary,
    years,
    role,
    bonus: salary * (free ? 3 : profile === 'Financeiro' ? 2 : 1),
    clause: round(value * (1.5 + 0.15 * years)),
  };
  const base = { ...context(s, p, seller), buyerId: buyer };
  const price = free ? 0 : clubPrice({ ...base, installments: 1, isLoan: false, offerAmount: 0 });
  const locked =
    !free &&
    (source.length <= 18 || (p.isGoalkeeper && !source.some((q) => q.id !== p.id && q.isGoalkeeper)));
  const clauseOnly =
    !free &&
    p.contract?.role === 'Essencial' &&
    p.contract.happiness > 65 &&
    (rival ||
      (source.filter((q) => q.position === p.position).length === 1 &&
        !s.transferListedIds.includes(p.id))) &&
    Date.parse(p.contract.expires) - Date.parse(s.currentDateIso) > 180 * 86400000;
  return { profile, interest, terms, price, value, locked, clauseOnly, rival, free, listed: base.listed };
}

export function respondPlayer(
  info: ReturnType<typeof negotiationProfile>,
  offer: PersonalTerms,
  patience: number,
) {
  const { profile, interest, terms: want } = info;
  const gap = roles.indexOf(offer.role) - roles.indexOf(want.role);
  const wage = offer.salary / want.salary;
  const score =
    interest -
    46 +
    (wage - 1) * (profile === 'Financeiro' ? 145 : 110) +
    Math.min(24, ((offer.bonus - want.bonus) / want.salary) * 4) +
    Math.min(12, gap * (profile === 'Competitivo' ? 18 : 11)) -
    Math.abs(offer.years - want.years) * 6 -
    Math.max(-6, (offer.clause / want.clause - 1) * 17);
  if (interest < 15)
    return { accepted: false, patience: 0, message: 'O jogador não quer se transferir para este clube.' };
  if (score >= 0 && wage >= 0.85 && gap >= -1 && offer.clause <= want.clause * 1.6) {
    return { accepted: true, patience, message: 'Contrato aceito.' };
  }
  const left = Math.max(
    0,
    patience - (profile === 'Impaciente' ? 45 : profile === 'Paciente' ? 20 : 30) - (wage < 0.65 ? 35 : 0),
  );
  const counter = {
    ...want,
    salary: Math.ceil((want.salary * (1 + Math.max(0, 47 - interest) / 100)) / 1000) * 1000,
  };
  return {
    accepted: false,
    patience: left,
    counter: left ? counter : undefined,
    message: left
      ? 'O empresário pede ' +
        reais(counter.salary) +
        '/mês, ' +
        counter.role.toLowerCase() +
        ' e ' +
        counter.years +
        ' ano(s).'
      : 'O jogador perdeu a paciência e encerrou a conversa.',
  };
}
