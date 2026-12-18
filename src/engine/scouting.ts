import { commitments } from './marketLedger';
import { renewalExpiry } from './contracts';
import type { SeasonState } from './seasonEngine';
import { buildScout, Scout, ScoutReport } from './transferMarketEngine';

// Sempre há um candidato por nível, com identidade independente dos já contratados.
export function replenish(hired: Scout[], available: Scout[]) {
  const pool = [...available];
  const all = [...pool, ...hired];
  const names = [
    'Augusto',
    'Paulo',
    'Ricardo',
    'Antônio',
    'André',
    'Júlio',
    'Vinícius',
    'Fernando',
    'Miguel',
    'Bruno',
    'Daniel',
  ];
  const surnames = [
    'Ramos',
    'Matos',
    'Souza',
    'Pires',
    'Silva',
    'Neves',
    'Barros',
    'Reis',
    'Lima',
    'Alves',
    'Costa',
    'Freitas',
  ];
  for (let level = 2; level <= 10; level++) {
    if (pool.some((sc) => sc.level === level)) continue;
    let i = all.length;
    while (all.some((sc) => sc.id === 'scout-next-' + i)) i++;
    const name = names[i % names.length] + ' ' + surnames[Math.floor(i / names.length) % surnames.length];
    const sc = buildScout('scout-next-' + i, name, level);
    pool.push(sc);
    all.push(sc);
  }
  return pool.sort((a, b) => a.level - b.level);
}

export function hireScout(s: SeasonState, id: string): SeasonState {
  const scout = s.availableScouts.find((sc) => sc.id === id);
  if (!scout || commitments(s).available < scout.hireCost || s.hiredScouts.some((sc) => sc.id === id)) return s;
  const hiredScouts = [...s.hiredScouts, scout];
  return {
    ...s,
    hiredScouts,
    budget: Math.round((s.budget - scout.hireCost) * 1e6) / 1e6,
    availableScouts: replenish(
      hiredScouts,
      s.availableScouts.filter((sc) => sc.id !== id),
    ),
  };
}

export function dismissScout(s: SeasonState, id: string): SeasonState {
  const sc = s.hiredScouts.find((q) => q.id === id);
  if (!sc) return s;
  const hiredScouts = s.hiredScouts.filter((q) => q.id !== id);
  return {
    ...s,
    hiredScouts,
    availableScouts: replenish(hiredScouts, [...s.availableScouts, sc]),
    scoutReports: Object.fromEntries(
      Object.entries(s.scoutReports).filter(([, r]) => r.completed || r.scoutId !== id),
    ),
    scoutAssignments: s.scoutAssignments.filter((a) => a.completed || a.scoutId !== id),
  };
}

export function toggleInterest(s: SeasonState, id: string): SeasonState {
  const ids = s.interestIds ?? [];
  return { ...s, interestIds: ids.includes(id) ? ids.filter((pid) => pid !== id) : [id, ...ids] };
}

export const reportDates = (date: string) => ({ completedOn: date, expiresOn: renewalExpiry(date, 1) });

// Evita percorrer todos os laudos em cada dia sem vencimentos.
const nextExpiry = new WeakMap<Record<string, ScoutReport>, string>();
export function expireReports(s: SeasonState): SeasonState {
  let reports = s.scoutReports;
  const date = s.currentDateIso;
  if (!reports || !date) return s;
  if ((nextExpiry.get(reports) ?? '') <= date) {
    let earliest = '9999-12-31';
    for (const [id, r] of Object.entries(reports)) {
      if (!r.completed) continue;
      if (!r.expiresOn) {
        if (reports === s.scoutReports) reports = { ...reports };
        const delivered = s.newsFeed?.find((n) => n.scoutPlayerId === id)?.date ?? date;
        reports[id] = { ...r, ...reportDates(delivered) };
      }
      const expiry = reports[id].expiresOn!;
      if (expiry <= date) {
        if (reports === s.scoutReports) reports = { ...reports };
        delete reports[id];
      } else if (expiry < earliest) earliest = expiry;
    }
    nextExpiry.set(reports, earliest);
  }
  const old = s.scoutAssignments;
  const assignments = old?.some((a) => a.completed && a.expiresOn && a.expiresOn <= date)
    ? old.filter((a) => !a.completed || !a.expiresOn || a.expiresOn > date)
    : old;
  return reports === s.scoutReports && old === assignments
    ? s
    : { ...s, scoutReports: reports, scoutAssignments: assignments };
}
