import store from './careerStore';
import { CareerSave } from '../types/game';
import { TeamLineupConfig } from '../types/match';
import { createSeason, SeasonState } from '../engine/seasonEngine';

const STORAGE_KEY = '@footsim/careers/v1';

export interface StoredCareer {
  save: CareerSave;
  season: SeasonState;
  lineup?: TeamLineupConfig;
  updatedAt: string;
}

function formatNowLabel(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `Hoje, ${hh}:${mm}`;
}

const PREFIX = '@footsim/careers/v2/';
const BACKUP = '@footsim/backups/v2/';
let queue = Promise.resolve();

function serial<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

function validate(value: StoredCareer, id?: string) {
  if (!value?.save?.id || (id && value.save.id !== id) ||
      !value.season?.userTeamId || value.season.userTeamId !== value.save.teamId ||
      !Array.isArray(value.season.fixtures) || !Array.isArray(value.season.standings) ||
      typeof value.updatedAt !== 'string') {
    throw new Error('Carreira inválida');
  }
  return value;
}

// Só remove a lista antiga depois de copiar todas as carreiras. Pode retomar após falha.
async function migrate() {
  const raw = await store.getItem(STORAGE_KEY);
  if (raw === null) return;
  const list = JSON.parse(raw);
  if (!Array.isArray(list)) throw new Error('Lista de carreiras inválida');
  for (const item of list) {
    const id = validate(item).save.id;
    if (await store.getItem(PREFIX + id) === null) {
      const data = JSON.stringify(item);
      await store.setItem(BACKUP + id, data);
      await store.setItem(PREFIX + id, data);
    }
  }
  await store.removeItem(STORAGE_KEY);
}

async function validatedCopy(id: string, raw: string) {
  try {
    validate(JSON.parse(raw), id);
    return raw;
  } catch {
    const backup = await store.getItem(BACKUP + id);
    if (!backup) throw new Error('Carreira sem cópia válida');
    validate(JSON.parse(backup), id);
    return backup;
  }
}

async function listCareers() {
  const keys = (await store.getAllKeys()).filter(k => k.startsWith(PREFIX));
  const careers: StoredCareer[] = [];
  for (const key of keys) {
    const raw = await store.getItem(key);
    if (raw === null) throw new Error('Carreira ausente');
    careers.push(JSON.parse(await validatedCopy(key.slice(PREFIX.length), raw)));
  }
  return careers.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function loadAllCareers() {
  return serial(async () => {
    await migrate();
    return listCareers();
  });
}

export function saveCareer(career: StoredCareer) {
  return serial(async () => {
    await migrate();
    const id = validate(career).save.id;
    const updated = {
      ...career,
      save: { ...career.save, lastPlayed: formatNowLabel() },
      updatedAt: new Date().toISOString(),
    };
    const data = JSON.stringify(updated);
    const previous = await store.getItem(PREFIX + id);
    const backup = previous === null ? data : await validatedCopy(id, previous);
    await store.setItem(BACKUP + id, backup);
    await store.setItem(PREFIX + id, data);
    return updated;
  });
}

export function deleteCareer(saveId: string) {
  return serial(async () => {
    await migrate();
    await store.removeItem(BACKUP + saveId);
    await store.removeItem(PREFIX + saveId);
    return listCareers();
  });
}

export function createNewStoredCareer(
  teamId: string,
  year = 2027
): StoredCareer {
  const id = `career-${teamId}-${Date.now()}`;
  const season = createSeason(teamId, year);
  return {
    save: {
      id,
      teamId,
      leagueName: season.leagueName,
      seasonYear: year,
      lastPlayed: formatNowLabel(),
    },
    season,
    updatedAt: new Date().toISOString(),
  };
}
