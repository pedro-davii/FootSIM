import AsyncStorage from '@react-native-async-storage/async-storage';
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

export async function loadAllCareers(): Promise<StoredCareer[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredCareer[];
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export async function saveCareer(career: StoredCareer): Promise<StoredCareer[]> {
  const existing = await loadAllCareers();
  const updated: StoredCareer = {
    ...career,
    save: {
      ...career.save,
      lastPlayed: formatNowLabel(),
    },
    updatedAt: new Date().toISOString(),
  };

  const idx = existing.findIndex((c) => c.save.id === updated.save.id);
  const next =
    idx >= 0
      ? existing.map((c, i) => (i === idx ? updated : c))
      : [updated, ...existing];

  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function deleteCareer(saveId: string): Promise<StoredCareer[]> {
  const existing = await loadAllCareers();
  const next = existing.filter((c) => c.save.id !== saveId);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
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
      leagueName: 'Série A',
      seasonYear: year,
      lastPlayed: formatNowLabel(),
    },
    season,
    updatedAt: new Date().toISOString(),
  };
}
