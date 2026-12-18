import {database as databaseJson,europeLeague} from '../data/world';
import { PlayerStats } from '../data/squadMock';

export interface RosterPlayer {
  loanTraining?:number;
  restrictedClubs?:string[];
  sellOn?: { clubId:string; percent:number };
  contract?: import('./contracts').Contract;
  id: string;
  name: string;
  fullName?: string;
  number?: number;
  age: number;
  birthDate?: string;
  nationality: string;
  position: string;
  positions: string[];
  isGoalkeeper: boolean;
  stats?: PlayerStats;
  ovr: number;
  /** Potencial oculto (nunca exibido diretamente; jogador vê apenas a faixa estimada!) */
  potential?: number;
  /** Variação de OVR acumulada nesta temporada (ex: +2, -1) */
  ovrDelta?: number;
}

export type TrainingFocus =
  | 'Equilibrado'
  | 'Finalização'
  | 'Passe & Posse'
  | 'Defesa'
  | 'Físico';

export const TRAINING_FOCUSES: TrainingFocus[] = [
  'Equilibrado',
  'Finalização',
  'Passe & Posse',
  'Defesa',
  'Físico',
];

export type TrainingIntensity = 'Leve' | 'Moderado' | 'Intenso';

export const TRAINING_INTENSITIES: TrainingIntensity[] = [
  'Leve',
  'Moderado',
  'Intenso',
];

export interface TransferRecord {
  exchangeFor?:string;exchangeNames?:string[];
  resaleIncome?:number;
  playerId?: string;
  buyerId?: string;
  sellerId?: string;
  standout?: boolean;
  id: string;
  round: number;
  type: 'buy' | 'sell';
  playerName: string;
  position: string;
  ovr: number;
  otherClubName: string;
  fee: number;
}

export interface TrainingLogEntry {
  id: string;
  round: number;
  playerName: string;
  change: '+1' | '-1';
  detail: string;
}

export interface ClubFacilities {
  /** Nível do Centro de Treinamento (1..10 -> 0.5★ a 5.0★) */
  trainingCenter: number;
  /** Nível da Academia de Base (1..10 -> 0.5★ a 5.0★) */
  youthAcademy: number;
}

export function formatFacilityStars(level: number): string {
  const clamped = Math.max(1, Math.min(10, Math.round(level)));
  return (clamped * 0.5).toFixed(1);
}

export const FACILITY_UPGRADE_COSTS: Record<number, number> = {
  1: 4,   // 0.5 -> 1.0
  2: 6,   // 1.0 -> 1.5
  3: 9,   // 1.5 -> 2.0
  4: 12,  // 2.0 -> 2.5
  5: 16,  // 2.5 -> 3.0
  6: 21,  // 3.0 -> 3.5
  7: 27,  // 3.5 -> 4.0
  8: 34,  // 4.0 -> 4.5
  9: 42,  // 4.5 -> 5.0
};

export const CT_LEVEL_INFO: Record<
  number,
  { name: string; mult: number; desc: string }
> = {
  1: { name: 'Amador', mult: 0.45, desc: 'Estrutura precária · evolução muito lenta (-55%).' },
  2: { name: 'Precário', mult: 0.58, desc: 'Campos simples · evolução bem lenta (-42%).' },
  3: { name: 'Simples', mult: 0.72, desc: 'Instalações modestas · evolução abaixo da média (-28%).' },
  4: { name: 'Básico', mult: 0.85, desc: 'Estrutura funcional · evolução moderada (-15%).' },
  5: { name: 'Mediano', mult: 0.98, desc: 'Padrão regular de primeira divisão.' },
  6: { name: 'Profissional', mult: 1.12, desc: 'Boa estrutura · evolução sólida (+12%).' },
  7: { name: 'Avançado', mult: 1.28, desc: 'Tecnologia esportiva moderna (+28%).' },
  8: { name: 'Elite', mult: 1.45, desc: 'Alto rendimento · evolução acelerada (+45%).' },
  9: { name: 'Excelência', mult: 1.65, desc: 'Centro de referência continental (+65%).' },
  10: { name: 'Classe Mundial', mult: 1.85, desc: 'Padrão máximo mundial · evolução máxima (+85%).' },
};

export const ACADEMY_LEVEL_INFO: Record<
  number,
  {
    name: string;
    ovrMin: number;
    ovrMax: number;
    potMin: number;
    potMax: number;
    desc: string;
  }
> = {
  1: { name: 'Amadora', ovrMin: 55, ovrMax: 61, potMin: 64, potMax: 73, desc: 'Captação mínima · jovens muito crus.' },
  2: { name: 'Precária', ovrMin: 56, ovrMax: 63, potMin: 65, potMax: 76, desc: 'Poucos olheiros · teto limitado.' },
  3: { name: 'Local', ovrMin: 57, ovrMax: 65, potMin: 66, potMax: 79, desc: 'Captação local · peças de reposição.' },
  4: { name: 'Regional', ovrMin: 58, ovrMax: 67, potMin: 67, potMax: 82, desc: 'Base regional · atletas úteis.' },
  5: { name: 'Estadual', ovrMin: 59, ovrMax: 69, potMin: 68, potMax: 84, desc: 'Boa presença estadual · promessas regulares.' },
  6: { name: 'Nacional', ovrMin: 60, ovrMax: 70, potMin: 69, potMax: 86, desc: 'Rede nacional · titulares em potencial.' },
  7: { name: 'Forte', ovrMin: 61, ovrMax: 71, potMin: 70, potMax: 88, desc: 'Formação sólida · maior alcance nacional.' },
  8: { name: 'Referência', ovrMin: 62, ovrMax: 72, potMin: 71, potMax: 90, desc: 'Base de ponta · talentos internacionais.' },
  9: { name: 'Elite', ovrMin: 63, ovrMax: 73, potMin: 72, potMax: 92, desc: 'Celeiro de estrelas · formação de alto nível.' },
  10: { name: 'Padrão Ouro', ovrMin: 64, ovrMax: 74, potMin: 73, potMax: 94, desc: 'Fábrica mundial · talentos geracionais.' },
};

/** Calcula níveis iniciais realistas (1..10) de CT e Academia conforme a força do clube */
export function computeInitialFacilities(roster: RosterPlayer[]): ClubFacilities {
  if (!roster || roster.length === 0) {
    return { trainingCenter: 4, youthAcademy: 4 };
  }
  const top11 = [...roster].sort((a, b) => b.ovr - a.ovr).slice(0, 11);
  const avg = top11.reduce((acc, p) => acc + p.ovr, 0) / top11.length;
  if (avg >= 78.5) return { trainingCenter: 8, youthAcademy: 8 };
  if (avg >= 76.5) return { trainingCenter: 7, youthAcademy: 7 };
  if (avg >= 75.0) return { trainingCenter: 6, youthAcademy: 6 };
  if (avg >= 73.5) return { trainingCenter: 5, youthAcademy: 5 };
  if (avg >= 71.8) return { trainingCenter: 4, youthAcademy: 4 };
  return { trainingCenter: 3, youthAcademy: 3 };
}

export function createInitialClubFacilities(
  clubRosters: Record<string, RosterPlayer[]>
): Record<string, ClubFacilities> {
  const out: Record<string, ClubFacilities> = {};
  for (const [clubId, roster] of Object.entries(clubRosters)) {
    out[clubId] = computeInitialFacilities(roster);
  }
  return out;
}

interface RawDbClub {
  id: string;
  name: string;
  players: RosterPlayer[];
}

const RAW_DB = databaseJson as unknown as {
  clubs: Record<string, RawDbClub>;
};

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Calcula um potencial inicial oculto realista conforme idade e OVR */
export function computeInitialPotential(player: {
  id: string;
  age: number;
  ovr: number;
}): number {
  const r = (hashStr(`${player.id}-pot`) % 100) / 100;
  let bonus = 0;
  if (player.age <= 19) bonus = Math.round(6 + r * 11);
  else if (player.age <= 21) bonus = Math.round(4 + r * 9);
  else if (player.age <= 23) bonus = Math.round(2 + r * 7);
  else if (player.age <= 26) bonus = Math.round(r * 4);
  else if (player.age <= 28) bonus = Math.round(r * 2);
  return Math.max(player.ovr, Math.min(96, player.ovr + bonus));
}

/**
 * Retorna a FAIXA ESTIMADA de potencial (estilo FM) — nunca revela o número exato!
 */
export function getPotentialRange(player: RosterPlayer): {
  min: number;
  max: number;
  label: string;
} {
  const pot = player.potential ?? computeInitialPotential(player);
  if (player.age >= 29 || pot <= player.ovr) {
    return { min: player.ovr, max: player.ovr, label: `${player.ovr} (No auge)` };
  }
  // Largura da faixa diminui conforme o jogador amadurece (mais incerteza em jovens!)
  const spread = player.age <= 20 ? 7 : player.age <= 23 ? 5 : 4;
  const bias = hashStr(`${player.id}-rng`) % (spread + 1);
  let min = Math.max(player.ovr, pot - bias);
  let max = Math.min(99, min + spread);
  if (max < pot) {
    max = Math.min(99, pot + 1);
    min = Math.max(player.ovr, max - spread);
  }
  return { min, max, label: `${min}–${max}` };
}

export function createInitialClubRosters(): Record<string, RosterPlayer[]> {
  const rosters: Record<string, RosterPlayer[]> = {};
  for (const [clubId, club] of Object.entries(RAW_DB.clubs)) {
    rosters[clubId] = club.players.map((p) => ({
      ...p,
      positions: [...p.positions],
      stats: p.stats ? { ...p.stats } : undefined,
      potential: p.potential ?? computeInitialPotential(p),
      ovrDelta: 0,
    }));
  }
  return rosters;
}

const YOUTH_FIRST_NAMES = [
  'Cauã', 'Enzo', 'Gabriel', 'Matheus', 'Lucas', 'Pedro', 'Rafael', 'Bruno',
  'Kaio', 'Vitor', 'Guilherme', 'Thiago', 'Diego', 'João', 'Vinícius', 'Henrique',
  'Bernardo', 'Arthur', 'Murilo', 'Felipe', 'Gustavo', 'Eduardo', 'Luan', 'Igor',
];
const YOUTH_LAST_NAMES = [
  'Silva', 'Santos', 'Oliveira', 'Souza', 'Pereira', 'Costa', 'Rodrigues', 'Almeida',
  'Nascimento', 'Lima', 'Araújo', 'Fernandes', 'Carvalho', 'Gomes', 'Martins', 'Rocha',
  'Ribeiro', 'Alves', 'Monteiro', 'Mendes', 'Barros', 'Freitas', 'Cardoso', 'Teixeira',
];

/** Gera promessas brasileiras da Categoria de Base (Sub-20) conforme o nível da Academia (1..10) */
export function generateYouthProspects(
  clubId: string,
  year: number,
  count = 4,
  academyLevel = 6
): RosterPlayer[] {
  const lvl = clamp(Math.round(academyLevel), 1, 10);
  const info = ACADEMY_LEVEL_INFO[lvl] ?? ACADEMY_LEVEL_INFO[6];
  const templates: { pos: string; positions: string[]; isGk: boolean }[] = [
    { pos: 'ATA', positions: ['ATA', 'PE'], isGk: false },
    { pos: 'MEI', positions: ['MEI', 'MC'], isGk: false },
    { pos: 'ZAG', positions: ['ZAG', 'VOL'], isGk: false },
    { pos: 'PE', positions: ['PE', 'PD'], isGk: false },
    { pos: 'MC', positions: ['MC', 'VOL'], isGk: false },
    { pos: 'LD', positions: ['LD', 'LE'], isGk: false },
    { pos: 'GOL', positions: ['GOL'], isGk: true },
  ];

  const league=europeLeague(clubId.replace(/-reposicao$/,''));
  const [country,firstNames,lastNames]=league==='La Liga'?['Espanha',['Pablo','Álvaro','Andrés','Hugo','Marcos','Jorge','Daniel','Sergio','Adrián','Carlos','Iván','Luis'],['Ruiz','García','Martín','Gómez','González','Vega','Pérez','León','Navarro','Alonso','Moreno','Castro','Ríos']]:
  league==='Premier League'?['Inglaterra',['Jack','George','Theo','Oscar','James','Ethan','Charlie','Harry','Oliver','Thomas','Lewis','Aaron'],['Green','Taylor','Hall','Scott','Wood','Clark','Wilson','Jones','Allen','Evans','Adams','Shaw','Lewis']]:
  league==='Bundesliga'?['Alemanha',['Paul','Leo','Jonas','Felix','Lukas','Max','Anton','Nico','Jakob','Tim','Jan','Lennart'],['Müller','Schmidt','Weber','Meyer','Hoffmann','Koch','Klein','Wolf','Fischer','Weiss','Schneider','Bauer','Roth']]:
  ['Brasil',YOUTH_FIRST_NAMES,YOUTH_LAST_NAMES];
  const prospects: RosterPlayer[] = [];
  for (let i = 0; i < count; i += 1) {
    const seed = hashStr(`${clubId}-${year}-youth-${i}`);
    const first = firstNames[seed % firstNames.length];
    const last = lastNames[(seed >> 4) % lastNames.length];
    const tpl = templates[(seed >> 2) % templates.length];
    const age = 17 + (seed % 3); // 17..19 anos
    const birthMonth = 1 + ((seed >> 6) % 12);
    const birthDay = 1 + ((seed >> 10) % 28);
    const birthDate = `${String(birthDay).padStart(2, '0')}/${String(birthMonth).padStart(2, '0')}/${year - age}`;
    const ovrSpan = Math.max(1, info.ovrMax - info.ovrMin + 1);
    const potSpan = Math.max(1, info.potMax - info.potMin + 1);
    const ovr = info.ovrMin + (seed % ovrSpan);
    // Duas amostras independentes concentram o potencial no meio da faixa.
    const roll = (salt: number) => {
      let x = Math.imul(seed ^ salt, 0x7feb352d);
      x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
      return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
    };
    // O teto da faixa é excepcional, mesmo em categorias de base fortes.
    const talent = (roll(173) + roll(937)) / 2;
    const rawPot = info.potMin + Math.floor(potSpan * talent ** 1.45);
    const potential = Math.max(ovr + 3, rawPot);

    prospects.push({
      id: `youth-${clubId}-${year}-${i}`,
      name: `${first} ${last}`,
      age,
      birthDate,
      nationality: country,
      position: tpl.pos,
      positions: tpl.positions,
      isGoalkeeper: tpl.isGk,
      ovr,
      potential,
      ovrDelta: 0,
    });
  }

  return prospects;
}

// Dois por posição, quatro zagueiros e opções extras pelo centro.
export const POSITION_DEPTH: Record<string, number> = {
  GOL: 2, ZAG: 4, LE: 2, LD: 2, VOL: 3, MC: 3, MEI: 2, PE: 2, PD: 2, ATA: 2,
};

export function academyReplacements(
  clubId: string, year: number, roster: RosterPlayer[], level: number, userClub: boolean
): RosterPlayer[] {
  const depth = { ...POSITION_DEPTH };
  for (const p of roster) depth[p.position] = (depth[p.position] ?? 0) - 1;
  const positions: string[] = [];
  if (userClub) {
    // O treinador escolhe as promoções normais. Só corrige elencos inviáveis.
    if (!roster.some(p => p.isGoalkeeper)) positions.push('GOL');
  } else {
    for (const [pos, count] of Object.entries(depth)) {
      if (count === POSITION_DEPTH[pos]) positions.push(pos);
    }
    if (depth.GOL >= 1) positions.push('GOL');
  }
  for (const pos of positions) depth[pos]--;
  const target = userClub ? 18 : 24;
  while (roster.length + positions.length < target) {
    const need = Object.keys(POSITION_DEPTH).sort((a, b) => depth[b] - depth[a])[0];
    positions.push(need);
    depth[need]--;
  }
  return generateYouthProspects(clubId + '-reposicao', year, positions.length, level)
    .map((p, i) => {
      const position = positions[i];
      return { ...p, position, positions: [position], isGoalkeeper: position === 'GOL' };
    });
}

/** Calcula orçamento inicial realista em R$ milhões conforme força do elenco */
export function computeInitialBudget(roster: RosterPlayer[]): number {
  if (!roster || roster.length === 0) return 40;
  const top11 = [...roster].sort((a, b) => b.ovr - a.ovr).slice(0, 11);
  const avg = top11.reduce((acc, p) => acc + p.ovr, 0) / top11.length;
  // Média ~70 -> R$ 18M; ~75 -> R$ 65M; ~80 -> R$ 113M
  const raw = 18 + Math.max(0, avg - 70) * 9.5;
  return Math.round(raw * 10) / 10;
}

/** Valor de mercado em R$ milhões baseado em OVR + Idade */
export function computePlayerMarketValue(player: RosterPlayer): number {
  const ovrFactor = Math.pow(Math.max(1, player.ovr - 62), 2.0) * 0.14;
  let ageFactor = 1.0;
  if (player.age <= 21) ageFactor = 1.38;
  else if (player.age <= 24) ageFactor = 1.2;
  else if (player.age <= 28) ageFactor = 1.0;
  else if (player.age <= 31) ageFactor = 0.72;
  else if (player.age <= 34) ageFactor = 0.44;
  else ageFactor = 0.24;

  const val = Math.max(1.0, ovrFactor * ageFactor);
  return Math.round(val * 10) / 10;
}

export function formatMoneyBRL(millions: number): string {
  return `R$ ${millions.toFixed(1).replace('.', ',')}M`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Aplica evolução/declínio realista de treino ao fim de uma rodada:
 * - Jovens (<= 23) têm boa chance de evoluir +1 no atributo do foco e OVR
 * - Veteranos (>= 34) têm chance gradual de declínio físico/OVR
 */
export function applyRoundTraining(
  roster: RosterPlayer[],
  focus: TrainingFocus,
  round: number,
  intensity: TrainingIntensity = 'Moderado',
  ctLevel = 6
): { nextRoster: RosterPlayer[]; logs: TrainingLogEntry[] } {
  const logs: TrainingLogEntry[] = [];
  const nextRoster = roster.map((p) => ({
    ...p,
    potential: p.potential ?? computeInitialPotential(p),
  }));

  const ctInfo = CT_LEVEL_INFO[clamp(Math.round(ctLevel), 1, 10)] ?? CT_LEVEL_INFO[6];
  const baseProb =
    intensity === 'Intenso' ? 0.135 : intensity === 'Leve' ? 0.055 : 0.085;

  for (const p of nextRoster) {
    const pot = p.potential ?? p.ovr;
    const headroom = pot - p.ovr;
    // Evolução respeita o potencial oculto e escala diretamente com o nível do CT (1..10)!
    const ageEligible = p.age <= 25;
    // Ganhos rápidos são mais comuns no início da formação. O potencial é um teto.
    const growth = p.ovrDelta ?? 0;
    const playerProb =
      baseProb * (p.loanTraining??1) *
      ctInfo.mult *
      (p.ovr >= 82 ? 0.55 : p.ovr >= 78 ? 0.8 : 1) *
      (growth >= 3 ? 0.15 : growth >= 2 ? 0.45 : 1) *
      (p.age <= 20 ? 0.85 : p.age <= 22 ? 0.6 : 0.32) *
      (headroom >= 8 ? 1.25 : headroom >= 4 ? 1.0 : 0.65);

    if (ageEligible && headroom > 0 && p.ovr < 96 && Math.random() < playerProb) {
      p.ovr = clamp(p.ovr + 1, 50, 99);
      p.ovrDelta = (p.ovrDelta ?? 0) + 1;
      logs.push({
        id: `tr-${round}-${p.id}`,
        round,
        playerName: p.name,
        change: '+1',
        detail: `Evolução (${focus}) · OVR ${p.ovr}`,
      });
    } else if (p.age >= 34 && p.ovr > 62 && Math.random() < 0.045) {
      // Declínio gradual de veteranos
      p.ovr = clamp(p.ovr - 1, 50, 99);
      p.ovrDelta = (p.ovrDelta ?? 0) - 1;
      logs.push({
        id: `tr-${round}-${p.id}`,
        round,
        playerName: p.name,
        change: '-1',
        detail: `Desgaste (idade ${p.age}) · OVR ${p.ovr}`,
      });
    }
  }

  nextRoster.sort((a, b) => b.ovr - a.ovr);
  return { nextRoster, logs };
}
