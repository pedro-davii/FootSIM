import { europeLeague } from '../data/world';
import { getTeamById } from './divisions';
import { computePlayerMarketValue, RosterPlayer } from './marketEngine';
import type { SeasonState } from './seasonEngine';
import { isPlayerPubliclyKnown, matchesSectorFilter, ScoutReport } from './transferMarketEngine';

export type BrowseTab = 'buscar' | 'relatorios' | 'livres';
export const defaults = {
  query: '',
  position: 'Todas',
  sector: 'Todos',
  division: 'Todas',
  status: 'Todos',
  sort: 'Padrão',
  minAge: '',
  maxAge: '',
  ovr: '',
  potential: '',
  salary: '',
  value: '',
  months: 'Qualquer',
  affordable: false,
  group: 'Válidos',
  mission: '',
};
export type Filters = typeof defaults;
export interface Target {
  player: RosterPlayer;
  clubId: string;
  clubName: string;
}
export interface Listing extends Target {
  division: string;
  text: string;
  report?: ScoutReport;
  known: boolean;
  fee: number;
  available: boolean;
}
const normalize = (v: string) =>
  v
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
export function marketIndex(
  rosters: SeasonState['clubRosters'],
  free: RosterPlayer[],
  top: string[],
  user: string,
  reports: SeasonState['scoutReports'],
  loans:SeasonState['activeLoans']=[],
) {
  const out: Listing[] = [];
  const borrowed=new Set(loans.map(l=>l.playerId));
  for (const [clubId, players] of [...Object.entries(rosters), ['free-agent', free] as const]) {
    if (clubId === user) continue;
    const agent = clubId === 'free-agent';
    const team = agent ? undefined : getTeamById(clubId);
    const clubName = team?.name ?? 'Sem clube';
    const division = agent ? 'Livres' : europeLeague(clubId) ?? (top.includes(clubId) ? 'Série A' : 'Série B');
    for (const player of players) {
      const report = reports[player.id];
      const known = !!report?.completed || isPlayerPubliclyKnown(player);
      out.push({
        player,
        clubId,
        clubName,
        division,
        report,
        known,
        available: (!player.contract || player.contract.clubId === clubId) && !borrowed.has(player.id),
        fee: agent ? 0 : known ? computePlayerMarketValue(player) : Infinity,
        text: normalize(
          [player.name, player.fullName, clubName, team?.shortName, player.nationality].join(' '),
        ),
      });
    }
  }
  return out;
}

export function filterMarket(
  rows: Listing[],
  tab: BrowseTab,
  f: Filters,
  stars: Set<string>,
  date: string,
  budget: number,
  mission?: Set<string>,
) {
  const words = normalize(f.query.trim()).split(/\s+/);
  const limit = f.value ? Number(f.value.replace(',', '.')) : Infinity;
  const monthLimit = f.months === 'Qualquer' ? 0 : parseInt(f.months, 10);
  const deadline = new Date(date);
  if (monthLimit) {
    const day = deadline.getUTCDate();
    deadline.setUTCMonth(deadline.getUTCMonth() + monthLimit + 1, 0);
    deadline.setUTCDate(Math.min(day, deadline.getUTCDate()));
  }
  const list = rows.filter(({ player: p, division, text, report: r, known, fee, available }) => {
    if (tab === 'livres' && division !== 'Livres') return false;
    if (tab === 'relatorios') {
      if (
        f.group === 'Interesses'
          ? !stars.has(p.id)
          : f.group === 'Em análise'
            ? !r || r.completed
            : !r?.completed
      )
        return false;
      if (mission && !mission.has(p.id)) return false;
    } else if (!available) return false;
    if (f.division !== 'Todas' && division !== f.division) return false;
    if (f.status === 'Observados' && !r?.completed) return false;
    if (f.status === 'Sem análise' && r) return false;
    if (f.status === 'Em análise' && (!r || r.completed)) return false;
    if (f.status === 'Interesses' && !stars.has(p.id)) return false;
    if (f.position !== 'Todas' && p.position !== f.position && !p.positions?.includes(f.position))
      return false;
    if (f.sector !== 'Todos' && !matchesSectorFilter(p.position, f.sector as 'GOL' | 'DEF' | 'MEI' | 'ATA'))
      return false;
    if ((f.minAge && p.age < +f.minAge) || (f.maxAge && p.age > +f.maxAge)) return false;
    if (f.ovr && (!known || p.ovr < +f.ovr)) return false;
    if (f.potential && (!r?.completed || r.estPotMax < +f.potential)) return false;
    if (f.salary && (!r?.completed || !p.contract || p.contract.monthly > +f.salary * 1000)) return false;
    if (monthLimit && (!r?.completed || !p.contract || Date.parse(p.contract.expires) > deadline.getTime()))
      return false;
    if (f.affordable && fee > budget) return false;
    if (f.value && (!Number.isFinite(limit) || fee > limit)) return false;
    return words.every((w) => text.includes(w));
  });
  return list.sort((a, b) => {
    const ovr = (b.known ? b.player.ovr : 0) - (a.known ? a.player.ovr : 0);
    const byName = () => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0);
    switch (f.sort) {
      case 'Nome':
        return byName();
      case 'Idade':
        return a.player.age - b.player.age || ovr;
      case 'Valor':
        return a.fee - b.fee || ovr;
      case 'OVR':
        return ovr || byName();
      case 'Potencial':
        return (
          (b.report?.completed ? b.report.estPotMax : 0) - (a.report?.completed ? a.report.estPotMax : 0) ||
          ovr
        );
      case 'Vencimento':
        return (a.report?.expiresOn ?? '9999').localeCompare(b.report?.expiresOn ?? '9999') || ovr;
      default:
        return (
          (tab === 'relatorios'
            ? (b.report?.completedOn ?? '').localeCompare(a.report?.completedOn ?? '')
            : 0) ||
          ovr ||
          byName()
        );
    }
  });
}
