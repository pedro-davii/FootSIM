import {finishTask, type SimulationTask} from './simulationTask';
import { getTacticalMatchupEdge, technicalMultiplier } from './matchBalance';
import { FORMATION_SLOTS, getPositionForSlot, PitchSlot, POSITION_ZONE_OPTIONS, Player, TacticalStyle } from '../data/squadMock';
import { getEffectiveOvrForPosition, getPositionFit, PositionFitLevel } from './positionFit';
import {
  GoalType,
  MatchEvent,
  MatchInterruption,
  MatchState,
  MatchTeamInput,
  PitchPoint,
  TeamSide,
} from '../types/match';

export { getTacticalMatchupEdge };

export type PlayMode =
  | 'kickoff'
  | 'open_play'
  | 'free_kick'
  | 'penalty'
  | 'corner'
  | 'throw_in'
  | 'offside'
  | 'goal_celebration'
  | 'half_time'
  | 'full_time';

export interface Agent2D {
  id: string;
  number: number;
  name: string;
  side: TeamSide;
  position: string;
  /** True quando o jogador está ocupando a função de goleiro em campo */
  isGoalkeeper: boolean;
  /** Posições naturais de origem do jogador */
  naturalPositions: string[];
  isNaturalGoalkeeper: boolean;
  fitLevel: PositionFitLevel;
  fitMultiplier: number;
  teamMultiplier: number;
  baseOvr: number;
  baseFin: number;
  basePas: number;
  baseDri: number;
  baseFis: number;
  baseDef: number;
  ovr: number;
  fin: number;
  pas: number;
  dri: number;
  fis: number;
  def: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseX: number;
  baseY: number;
  sentOff: boolean;
  injured: boolean;
  /** Energia/stamina atual (0..100) — cai ao longo dos 90 minutos */
  stamina: number;
  yellowCards: number;
  decisionTimer: number;
  /** Tempo sem poder tocar na bola (evita bate-rebate/ping-pong após passe ou desarme) */
  touchCooldown: number;
  /** Proteção breve após dominar/desarmar para evitar troca instantânea de posse */
  protectTimer: number;
  /** Breve desequilíbrio após perder uma dividida (fica mais lento por ~0.5s) */
  stumbleTimer: number;
  /** Último companheiro que tocou a bola para ele (evita tabelinha infinita sem sentido) */
  receivedFromId: string | null;
  runBiasX: number;
  runBiasY: number;
  runBiasTimer: number;
}

export interface Ball2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  curveY: number;
  ownerId: string | null;
  passTargetId: string | null;
  lastTeam: TeamSide;
  lastTouchId: string | null;
  lastTouchTeam: TeamSide | null;
  prevTouchId: string | null;
  prevTouchTeam: TeamSide | null;
  isShot: boolean;
  isCross: boolean;
  /** Tempo restante de bola no ar (tiro de meta/chutão/virada) — não pode ser interceptada no chão enquanto > 0 */
  aerialTimer: number;
  /** Qualidade real da finalização (xG 0.08..0.92: distância + ângulo + pressão + cara a cara) */
  shotQuality: number;
  shotGoalType: GoalType;
  shotCountedOnTarget: boolean;
  /** Garante que o goleiro teste a defesa apenas 1 vez por chute (não em vários frames seguidos) */
  shotSaveChecked: boolean;
  /** IDs de companheiros em posição irregular no instante exato em que o passe/chute saiu */
  offsidePlayerIds: string[];
  /** Coordenada X da linha de impedimento no momento do passe */
  offsideLineAtPass: number | null;
}

export interface TeamSubTracker {
  used: number;
  max: number;
  windowsUsed: number;
  maxWindows: number;
  bench: Player[];
  subbedOutIds: string[];
  injuredIds: string[];
}

export type LiveMentality =
  | 'Retranca'
  | 'Equilibrado'
  | 'Pressão Alta'
  | 'Tudo ou Nada';

export const LIVE_MENTALITIES: LiveMentality[] = [
  'Retranca',
  'Equilibrado',
  'Pressão Alta',
  'Tudo ou Nada',
];

export function getInitialMentalityForStyle(
  style?: TacticalStyle
): LiveMentality {
  if (style === 'Pressão alta') return 'Pressão Alta';
  return 'Equilibrado';
}

export interface Sim2DWorld {
  home: MatchTeamInput;
  away: MatchTeamInput;
  userSide: TeamSide;
  homeMentality: LiveMentality;
  /** Estilo tático ativo em campo. */
  liveStyle: {
    home: TacticalStyle;
    away: TacticalStyle;
  };
  nextReviewMinute: number;
  initialCondition: Record<string, number>;
  aiLastSubMin: {
    home: number;
    away: number;
  };
  /** Quando true (Simular Fim / Calendário), o auxiliar também faz substituições de cansaço no time do usuário */
  autoSubUser: boolean;
  /** O calendário delega a tática. Simular o restante preserva o comando manual. */
  autoTactics: boolean;
  agents: Agent2D[];
  substituted: Agent2D[];
  ball: Ball2D;
  playMode: PlayMode;
  setPieceSide: TeamSide;
  setPieceSpot: PitchPoint;
  setPieceTimer: number;
  /** Linha de impedimento visível no campo 2D quando um impedimento é marcado */
  offsideLineX: number | null;
  /** Regras oficiais de substituição (5 trocas em 3 paradas + intervalo grátis) */
  subs: {
    home: TeamSubTracker;
    away: TeamSubTracker;
  };
  /** Interrupção obrigatória para o usuário (expulsão ou lesão no seu time) */
  pendingInterruption: MatchInterruption | null;
  /** Watchdog anti-bate-rebate: monitora se a bola está presa numa zona pequena */
  stuckAnchor: PitchPoint;
  stuckTimer: number;
  /** Estado de transição rápida pós-roubada de bola (contra-ataque / gegenpress) */
  transitionSide: TeamSide | null;
  transitionTimer: number;
  matchClockMin: number;
  secondsPerMatchMin: number;
  state: MatchState;
  eventSeq: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 0.0001) return dist(px, py, ax, ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return dist(px, py, ax + abx * t, ay + aby * t);
}

function getStat(p: Player, key: 'fin' | 'pas' | 'dri' | 'fis' | 'def'): number {
  // Modelo OVR-only unificado: deriva atributos por OVR + posição mesmo em saves antigos com stats legados
  const base = clamp(12.8 + (p.ovr - 75) * 0.16, 7.5, 16.5);
  const pos = p.position;
  if (key === 'fin') {
    if (pos === 'ATA') return clamp(base + 2.2, 6, 19);
    if (pos === 'PE' || pos === 'PD') return clamp(base + 1.5, 6, 19);
    if (pos === 'MEI') return clamp(base + 1.0, 6, 19);
    if (pos === 'VOL' || pos === 'LE' || pos === 'LD') return clamp(base - 2.0, 5, 16);
    if (pos === 'ZAG' || pos === 'GOL') return clamp(base - 3.5, 4, 15);
  }
  if (key === 'pas') {
    if (pos === 'MEI' || pos === 'MC') return clamp(base + 1.6, 6, 19);
    if (pos === 'VOL' || pos === 'ME' || pos === 'MD') return clamp(base + 1.0, 6, 19);
    if (pos === 'ZAG') return clamp(base - 1.0, 6, 17);
  }
  if (key === 'dri') {
    if (pos === 'PE' || pos === 'PD' || pos === 'MEI') return clamp(base + 1.5, 6, 19);
    if (pos === 'ATA' || pos === 'ME' || pos === 'MD') return clamp(base + 0.8, 6, 19);
    if (pos === 'ZAG') return clamp(base - 1.4, 6, 16);
  }
  if (key === 'fis') {
    if (pos === 'ZAG' || pos === 'VOL' || pos === 'ATA') return clamp(base + 1.0, 7, 19);
  }
  if (key === 'def') {
    if (pos === 'ZAG') return clamp(base + 2.6, 7, 19.5);
    if (pos === 'VOL' || pos === 'LE' || pos === 'LD') return clamp(base + 2.0, 7, 19);
    if (pos === 'MC') return clamp(base + 0.4, 6, 18);
    if (pos === 'MEI' || pos === 'ME' || pos === 'MD') return clamp(base - 1.8, 5, 16);
    if (pos === 'ATA' || pos === 'PE' || pos === 'PD') return clamp(base - 3.6, 4, 14);
  }
  return base;
}

function formatClock(minute: number, addedTime: number): string {
  return addedTime > 0 ? `${minute}+${addedTime}'` : `${minute}'`;
}

function isDefenderRole(pos: string): boolean {
  return pos === 'ZAG' || pos === 'LE' || pos === 'LD';
}

function isCenterBackRole(pos: string): boolean {
  return pos === 'ZAG';
}

function isFullbackRole(pos: string): boolean {
  return pos === 'LE' || pos === 'LD';
}

function isMidfielderRole(pos: string): boolean {
  return pos === 'VOL' || pos === 'MC' || pos === 'MEI' || pos === 'ME' || pos === 'MD';
}

function isWingerRole(pos: string): boolean {
  return pos === 'PE' || pos === 'PD' || pos === 'ME' || pos === 'MD';
}

function isForwardRole(pos: string): boolean {
  return pos === 'ATA' || pos === 'PE' || pos === 'PD';
}

function applyPositionFitToAgent(agent: Agent2D): void {
  const fit = getPositionFit(
    agent.naturalPositions,
    agent.position,
    agent.isNaturalGoalkeeper,
    {
      fin: agent.baseFin,
      pas: agent.basePas,
      dri: agent.baseDri,
      fis: agent.baseFis,
      def: agent.baseDef,
    }
  );
  agent.fitLevel = fit.level;
  agent.fitMultiplier = fit.multiplier;
  agent.ovr =
    fit.level === 'natural'
      ? agent.baseOvr
      : Math.max(30, Math.min(agent.baseOvr - 1, Math.round(agent.baseOvr * fit.multiplier)));
  agent.fin = agent.baseFin * fit.multiplier * agent.teamMultiplier;
  agent.pas = agent.basePas * fit.multiplier * agent.teamMultiplier;
  agent.dri = agent.baseDri * fit.multiplier * agent.teamMultiplier;
  agent.fis = agent.baseFis * fit.multiplier;
  agent.def = agent.baseDef * fit.multiplier * agent.teamMultiplier;
}

function createAgentsForSide(
  input: MatchTeamInput,
  side: TeamSide,
  initialStamina: Record<string, number> | undefined,
  teamMultiplier: number
): Agent2D[] {
  const slots = input.slots ?? FORMATION_SLOTS[input.formation];
  return input.starters.map((p, idx) => {
    const raw = slots[idx] ?? { x: 50, y: 50 };
    const baseX = side === 'home' ? raw.x : 100 - raw.x;
    const baseY = side === 'home' ? raw.y : 100 - raw.y;
    const effectivePos = input.effectivePositions?.[idx] ?? p.position;
    const isGkRole = effectivePos === 'GOL';
    const naturalPositions =
      p.positions && p.positions.length > 0 ? p.positions : [p.position];
    const isNaturalGk = Boolean(p.isGoalkeeper || naturalPositions.includes('GOL'));
    const startX = side === 'home' ? Math.min(baseX, 47) : Math.max(baseX, 53);

    const baseFin = getStat(p, 'fin');
    const basePas = getStat(p, 'pas');
    const baseDri = getStat(p, 'dri');
    const baseFis = getStat(p, 'fis');
    const baseDef = getStat(p, 'def');
    const startingStamina = clamp(initialStamina?.[p.id] ?? 100, 35, 100);

    const agent: Agent2D = {
      id: p.id,
      number: p.number,
      name: p.name,
      side,
      position: effectivePos,
      isGoalkeeper: isGkRole,
      naturalPositions,
      isNaturalGoalkeeper: isNaturalGk,
      fitLevel: 'natural',
      teamMultiplier,
      fitMultiplier: 1.0,
      baseOvr: p.ovr,
      baseFin,
      basePas,
      baseDri,
      baseFis,
      baseDef,
      ovr: p.ovr,
      fin: baseFin,
      pas: basePas,
      dri: baseDri,
      fis: baseFis,
      def: baseDef,
      x: startX,
      y: baseY,
      vx: 0,
      vy: 0,
      baseX,
      baseY,
      sentOff: false,
      injured: false,
      stamina: startingStamina,
      yellowCards: 0,
      decisionTimer: 0.3 + Math.random() * 0.3,
      touchCooldown: 0,
      protectTimer: 0,
      stumbleTimer: 0,
      receivedFromId: null,
      runBiasX: (Math.random() - 0.5) * 6,
      runBiasY: (Math.random() - 0.5) * 8,
      runBiasTimer: 1.5 + Math.random() * 2.5,
    };
    applyPositionFitToAgent(agent);
    return agent;
  });
}


export interface LiveSlot extends PitchSlot {
  player: Player;
  position: string;
  stamina: number;
}

function activeUserAgents(world: Sim2DWorld) {
  const injuredId = world.pendingInterruption?.type === 'injury'
    ? world.pendingInterruption.playerId : undefined;
  return world.agents.filter(a => a.side === world.userSide && !a.sentOff &&
    (!a.injured || a.id === injuredId));
}

// O editor sempre ataca para a direita, mesmo como visitante.
function orient(value: number, side: TeamSide) {
  return side === 'home' ? value : 100 - value;
}

export function liveSlots(world: Sim2DWorld): LiveSlot[] {
  return activeUserAgents(world).map(a => ({
    player: {
      id: a.id, name: a.name, number: a.number, ovr: a.baseOvr,
      position: a.naturalPositions[0], positions: [...a.naturalPositions],
      isGoalkeeper: a.isNaturalGoalkeeper,
    },
    stamina: a.stamina, position: a.position,
    x: orient(a.baseX, a.side), y: orient(a.baseY, a.side),
  }));
}

export function applyLiveSlots(world: Sim2DWorld, slots: LiveSlot[]) {
  const active = activeUserAgents(world);
  if (slots.length !== active.length || world.state.phase === 'full_time') return false;
  if (slots.filter(s => s.position === 'GOL').length !== active.filter(a => a.isGoalkeeper).length) return false;
  for (const [index, a] of active.entries()) {
    const { player, x, y, position } = slots[index];
    if (player.id !== a.id) return false;
    // Também permite permutar funções personalizadas da escalação original.
    if (active.some(p => x === orient(p.baseX, p.side) && y === orient(p.baseY, p.side) && position === p.position)) continue;
    if (!(x >= 7 && x <= 93 && y >= 0 && y <= 100)) return false;
    if (!POSITION_ZONE_OPTIONS[getPositionForSlot(x, y)]?.includes(position)) return false;
  }
  active.forEach((a, i) => {
    const slot = slots[i];
    a.baseX = orient(slot.x, a.side);
    a.baseY = orient(slot.y, a.side);
    if (slot.position !== a.position) {
      a.position = slot.position;
      a.isGoalkeeper = slot.position === 'GOL';
      applyPositionFitToAgent(a);
    }
  });
  return true;
}

export function createSim2DWorld(
  home: MatchTeamInput,
  away: MatchTeamInput,
  allInitialStamina?: Record<string, number>,
  userMorale?: number,
  userSide: TeamSide = 'home'
): Sim2DWorld {
  // A vantagem de mando independe do clube controlado.
  const userInput = userSide === 'home' ? home : away;
  const homeBoost = technicalMultiplier(home, userSide === 'home' ? userMorale : undefined);
  const awayBoost = technicalMultiplier(away, userSide === 'away' ? userMorale : undefined);
  const homeAgents = createAgentsForSide(home, 'home', allInitialStamina, 1.026 * homeBoost);
  const awayAgents = createAgentsForSide(away, 'away', allInitialStamina, awayBoost);

  const agents = [...homeAgents, ...awayAgents];

  const state: MatchState = {
    phase: 'pre_match',
    minute: 0,
    addedTime: 0,
    clockLabel: "0'",
    firstHalfAddedTime: 2,
    secondHalfAddedTime: 3,
    score: { home: 0, away: 0 },
    stats: {
      home: {
        possessionTicks: 0,
        possessionPct: 50,
        shots: 0,
        shotsOnTarget: 0,
        fouls: 0,
        offsides: 0,
        yellowCards: 0,
        redCards: 0,
      },
      away: {
        possessionTicks: 0,
        possessionPct: 50,
        shots: 0,
        shotsOnTarget: 0,
        fouls: 0,
        offsides: 0,
        yellowCards: 0,
        redCards: 0,
      },
    },
    ballPosition: { x: 50, y: 50 },
    possessionSide: 'home',
    yellowCardsByPlayer: {},
    sentOffPlayerIds: [],
    participants: { home: [...homeAgents], away: [...awayAgents] },
    events: [],
  };

  return {
    home,
    away,
    userSide,
    homeMentality: getInitialMentalityForStyle(userInput.tacticalStyle),
    liveStyle: {
      home: home.tacticalStyle,
      away: away.tacticalStyle,
    },
    nextReviewMinute: 54,
    initialCondition: allInitialStamina ?? {},
    aiLastSubMin: {
      home: 50,
      away: 50,
    },
    autoSubUser: false,
    autoTactics: false,
    substituted: [],
    agents,
    ball: {
      x: 50,
      y: 50,
      vx: 0,
      vy: 0,
      curveY: 0,
      ownerId: null,
      passTargetId: null,
      lastTeam: 'home',
      lastTouchId: null,
      lastTouchTeam: null,
      prevTouchId: null,
      prevTouchTeam: null,
      isShot: false,
      isCross: false,
      aerialTimer: 0,
      shotQuality: 0.45,
      shotGoalType: 'open_play',
      shotCountedOnTarget: false,
      shotSaveChecked: false,
      offsidePlayerIds: [],
      offsideLineAtPass: null,
    },
    playMode: 'kickoff',
    setPieceSide: 'home',
    setPieceSpot: { x: 50, y: 50 },
    setPieceTimer: 0.5,
    offsideLineX: null,
    subs: {
      home: {
        used: 0,
        max: 5,
        windowsUsed: 0,
        maxWindows: 3,
        bench: [...home.bench],
        subbedOutIds: [],
        injuredIds: [],
      },
      away: {
        used: 0,
        max: 5,
        windowsUsed: 0,
        maxWindows: 3,
        bench: [...away.bench],
        subbedOutIds: [],
        injuredIds: [],
      },
    },
    pendingInterruption: null,
    stuckAnchor: { x: 50, y: 50 },
    stuckTimer: 0,
    transitionSide: null,
    transitionTimer: 0,
    matchClockMin: 0,
    secondsPerMatchMin: 1.25,
    state,
    eventSeq: 1,
  };
}

function pushEvent(
  world: Sim2DWorld,
  partial: Omit<MatchEvent, 'id' | 'minute' | 'addedTime' | 'displayMinute' | 'half'>
): void {
  world.eventSeq += 1;
  const { minute, addedTime, phase } = world.state;
  const half: 1 | 2 = phase === 'second_half' || phase === 'full_time' ? 2 : 1;
  world.state.events.push({
    id: `ev-${world.eventSeq}`,
    minute: Math.max(1, minute),
    addedTime: addedTime > 0 ? addedTime : undefined,
    displayMinute:
      partial.type === 'half_time'
        ? 'INT'
        : partial.type === 'full_time'
        ? 'FIM'
        : formatClock(Math.max(1, minute), addedTime),
    half,
    ...partial,
  });
}

function getTeamInput(world: Sim2DWorld, side: TeamSide): MatchTeamInput {
  return side === 'home' ? world.home : world.away;
}

function getLiveTeamStyle(world: Sim2DWorld, side: TeamSide): TacticalStyle {
  return side === 'home' ? world.liveStyle.home : world.liveStyle.away;
}

/**
 * Pedra-Papel-Tesoura tático sutil entre estilos:
 * - Contra-ataque leva vantagem leve sobre Pressão alta (explora as costas)
 * - Posse de bola leva vantagem leve sobre Contra-ataque (quebra bloco baixo com paciência)
 * - Pressão alta leva vantagem leve sobre Posse de bola (sufoca saída curta)
 * - Equilibrado é sempre neutro (0)
 */
function getCounterStyleFor(oppStyle: TacticalStyle): TacticalStyle {
  if (oppStyle === 'Pressão alta') return 'Contra-ataque';
  if (oppStyle === 'Contra-ataque') return 'Posse de bola';
  if (oppStyle === 'Posse de bola') return 'Pressão alta';
  return 'Equilibrado';
}

export function setHomeMentality2D(
  world: Sim2DWorld,
  mentality: LiveMentality
): void {
  world.homeMentality = mentality;
}

export interface TacticalProfile {
  lineHeight: number;
  pressIntensity: number;
  /** Altura do campo (0..100 no sentido de ataque do adversário) a partir de onde o time pressiona */
  pressTriggerX: number;
  /** Quantos jogadores saltam para pressionar o portador da bola */
  numPressers: 1 | 2 | 3;
  passShortBias: number;
  directRunBias: number;
  /** 0 = vertical/direto, 1 = paciente/posse */
  possessionPatience: number;
  /** Ajuste na distância aceita para finalizar */
  shotRangeBonus: number;
  /** Multiplicador de disposição para chutar */
  shotEagerness: number;
  /** 0..1: quão agressivamente laterais sobem ao ataque */
  fullbackOverlap: number;
  /** Agressividade nos desarmes (afeta duelos e faltas fora da área) */
  tackleAggression: number;
  /** Explosão em contra-ataques nos 3.5s após recuperar a bola */
  counterBurst: number;
  /** Multiplicador de gasto de stamina */
  staminaFactor: number;
  /** Ritmo de decisão/circulação de bola */
  tempoFactor: number;
}

function getEffectiveMentality(world: Sim2DWorld, side: TeamSide): LiveMentality {
  if (!world.autoTactics && side === world.userSide) return world.homeMentality;
  // IA adversária adapta postura conforme o placar (administra vantagem larga ou busca empate no fim!)
  const min = world.state.minute;
  const myScore = side === 'home' ? world.state.score.home : world.state.score.away;
  const oppScore = side === 'home' ? world.state.score.away : world.state.score.home;
  if (myScore - oppScore >= 3) {
    return 'Retranca';
  }
  if (min >= 78 && myScore < oppScore) {
    return min >= 85 && oppScore - myScore === 1 ? 'Tudo ou Nada' : 'Pressão Alta';
  }
  if (min >= 80 && myScore > oppScore && myScore - oppScore === 1) {
    return 'Retranca';
  }
  return 'Equilibrado';
}

// Os perfis dependem só do estilo e da mentalidade, nunca da partida.
const profiles = new Map<TacticalStyle, Map<LiveMentality, TacticalProfile>>();
function getTacticalMods(style: TacticalStyle, mentality: LiveMentality): TacticalProfile {
  let variants = profiles.get(style);
  if (!variants) {
    variants = new Map();
    profiles.set(style, variants);
  }
  const existing = variants.get(mentality);
  if (existing) return existing;
  const profile = buildTacticalMods(style, mentality);
  variants.set(mentality, profile);
  return profile;
}

function buildTacticalMods(
  style: TacticalStyle,
  mentality: LiveMentality = 'Equilibrado'
): TacticalProfile {
  let base: TacticalProfile;
  switch (style) {
    case 'Pressão alta':
      base = {
        lineHeight: 10,
        pressIntensity: 1.06,
        pressTriggerX: 80,
        numPressers: 2,
        passShortBias: 0,
        directRunBias: 3,
        possessionPatience: 0.46,
        shotRangeBonus: 1,
        shotEagerness: 1.04,
        fullbackOverlap: 0.72,
        tackleAggression: 1.06,
        counterBurst: 1.04,
        staminaFactor: 1.22,
        tempoFactor: 1.03,
      };
      break;
    case 'Posse de bola':
      base = {
        lineHeight: 6,
        pressIntensity: 1.0,
        pressTriggerX: 70,
        numPressers: 2,
        passShortBias: 10,
        directRunBias: -4,
        possessionPatience: 0.85,
        shotRangeBonus: -3,
        shotEagerness: 0.88,
        fullbackOverlap: 0.82,
        tackleAggression: 0.94,
        counterBurst: 1.0,
        staminaFactor: 1.02,
        tempoFactor: 1.04,
      };
      break;
    case 'Contra-ataque':
      base = {
        lineHeight: -9,
        pressIntensity: 0.95,
        pressTriggerX: 54,
        numPressers: 2,
        passShortBias: -7,
        directRunBias: 9,
        possessionPatience: 0.25,
        shotRangeBonus: 2,
        shotEagerness: 1.05,
        fullbackOverlap: 0.36,
        tackleAggression: 1.0,
        counterBurst: 1.12,
        staminaFactor: 0.92,
        tempoFactor: 1.02,
      };
      break;
    case 'Equilibrado':
    default:
      base = {
        lineHeight: 0,
        pressIntensity: 1.0,
        pressTriggerX: 66,
        numPressers: 2,
        passShortBias: 0,
        directRunBias: 0,
        possessionPatience: 0.55,
        shotRangeBonus: 0,
        shotEagerness: 1.0,
        fullbackOverlap: 0.58,
        tackleAggression: 1.0,
        counterBurst: 1.02,
        staminaFactor: 1.0,
        tempoFactor: 1.0,
      };
      break;
  }

  if (mentality === 'Retranca') {
    return {
      ...base,
      lineHeight: base.lineHeight - 11,
      pressIntensity: clamp(base.pressIntensity * 0.94, 0.85, 1.02),
      pressTriggerX: Math.min(base.pressTriggerX, 46),
      numPressers: 2,
      passShortBias: base.passShortBias - 3,
      directRunBias: base.directRunBias + 5,
      possessionPatience: Math.min(base.possessionPatience, 0.3),
      shotEagerness: base.shotEagerness * 0.94,
      fullbackOverlap: base.fullbackOverlap * 0.3,
      tackleAggression: base.tackleAggression * 0.96,
      counterBurst: Math.min(1.22, base.counterBurst + 0.06),
      staminaFactor: base.staminaFactor * 0.88,
      tempoFactor: base.tempoFactor * 0.96,
    };
  }
  if (mentality === 'Pressão Alta') {
    // Se o estilo base já é 'Pressão alta', evita empilhar em dobro!
    if (style === 'Pressão alta') {
      return base;
    }
    return {
      ...base,
      lineHeight: base.lineHeight + 6,
      pressIntensity: clamp(base.pressIntensity * 1.06, 1.04, 1.14),
      pressTriggerX: Math.max(base.pressTriggerX, 82),
      numPressers: 3,
      directRunBias: base.directRunBias + 3,
      shotRangeBonus: base.shotRangeBonus + 2,
      shotEagerness: base.shotEagerness * 1.08,
      fullbackOverlap: Math.min(1, base.fullbackOverlap + 0.16),
      tackleAggression: clamp(base.tackleAggression * 1.06, 1.0, 1.16),
      staminaFactor: base.staminaFactor * 1.15,
      tempoFactor: base.tempoFactor * 1.08,
    };
  }
  if (mentality === 'Equilibrado' && style === 'Pressão alta') {
    // Se o usuário reduziu a postura ao vivo de 'Pressão Alta' para 'Equilibrado', recua a pressão!
    return {
      ...base,
      lineHeight: 2,
      pressIntensity: 1.0,
      pressTriggerX: 68,
      staminaFactor: 1.02,
    };
  }
  if (mentality === 'Tudo ou Nada') {
    return {
      ...base,
      lineHeight: base.lineHeight + 12,
      pressIntensity: clamp(base.pressIntensity * 1.09, 1.06, 1.18),
      pressTriggerX: 88,
      numPressers: 3,
      passShortBias: base.passShortBias - 4,
      directRunBias: base.directRunBias + 8,
      possessionPatience: Math.min(base.possessionPatience, 0.25),
      shotRangeBonus: base.shotRangeBonus + 5,
      shotEagerness: base.shotEagerness * 1.2,
      fullbackOverlap: 1.0,
      tackleAggression: clamp(base.tackleAggression * 1.1, 1.04, 1.2),
      counterBurst: Math.min(1.22, base.counterBurst + 0.06),
      staminaFactor: base.staminaFactor * 1.28,
      tempoFactor: base.tempoFactor * 1.14,
    };
  }
  return base;
}

interface FormationShapeMetrics {
  defenders: number;
  midfielders: number;
  attackers: number;
  /** 0 = sólido (>=3 def), 1 = vulnerável (2 def), 2 = colapso (<=1 def) */
  defenseExposure: 0 | 1 | 2;
  /** True quando há menos de 2 meias (sem ligação defesa-ataque) */
  midfieldVoid: boolean;
  /** Excesso de atacantes (>= 5) gerando congestionamento na frente */
  attackCrowding: number;
}

function defenseExposureFor(defenders:number):0|1|2 {
  return defenders<=1 ? 2 : defenders===2 ? 1 : 0;
}

function getFormationShapeMetrics(
  world: Sim2DWorld,
  side: TeamSide
): FormationShapeMetrics {
  let defenders = 0;
  let midfielders = 0;
  let attackers = 0;

  for (const a of world.agents) {
    if (a.side !== side || a.sentOff || a.isGoalkeeper) continue;
    const attBaseX = side === 'home' ? a.baseX : 100 - a.baseX;
    if (isDefenderRole(a.position) || attBaseX < 36) defenders += 1;
    else if (isMidfielderRole(a.position) || attBaseX < 72) midfielders += 1;
    else attackers += 1;
  }

  const defenseExposure = defenseExposureFor(defenders);
  const midfieldVoid = midfielders < 2;
  const attackCrowding = Math.max(0, attackers - 4);

  return {
    defenders,
    midfielders,
    attackers,
    defenseExposure,
    midfieldVoid,
    attackCrowding,
  };
}

function getAgentById(world: Sim2DWorld, id: string | null): Agent2D | undefined {
  if (!id) return undefined;
  return world.agents.find((a) => a.id === id);
}

function recordTouch(world: Sim2DWorld, agent: Agent2D): void {
  const b = world.ball;
  if (b.lastTouchId !== agent.id) {
    if (b.lastTouchTeam === agent.side) {
      b.prevTouchId = b.lastTouchId;
      b.prevTouchTeam = b.lastTouchTeam;
      agent.receivedFromId = b.lastTouchId;
    } else {
      if (b.lastTouchTeam !== null && world.playMode === 'open_play') {
        world.transitionSide = agent.side;
        world.transitionTimer = 3.6;
      }
      b.prevTouchId = null;
      b.prevTouchTeam = null;
      agent.receivedFromId = null;
    }
    b.lastTouchId = agent.id;
    b.lastTouchTeam = agent.side;
  }
  b.lastTeam = agent.side;
  world.state.possessionSide = agent.side;
}

function setupKickoff(world: Sim2DWorld, side: TeamSide, delay = 0.7): void {
  world.playMode = 'kickoff';
  world.setPieceSide = side;
  world.setPieceSpot = { x: 50, y: 50 };
  world.setPieceTimer = delay;
  world.stuckTimer = 0;
  world.stuckAnchor = { x: 50, y: 50 };
  world.ball.x = 50;
  world.ball.y = 50;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.curveY = 0;
  world.ball.ownerId = null;
  world.ball.passTargetId = null;
  world.ball.isShot = false;
  world.ball.isCross = false;
  world.ball.aerialTimer = 0;
  world.ball.shotCountedOnTarget = false;
  world.ball.shotSaveChecked = false;
  world.ball.offsidePlayerIds = [];
  world.ball.offsideLineAtPass = null;
  world.offsideLineX = null;
  world.ball.lastTeam = side;

  for (const a of world.agents) {
    if (a.sentOff) continue;
    a.vx = 0;
    a.vy = 0;
    a.touchCooldown = 0;
    a.protectTimer = 0;
    a.stumbleTimer = 0;
    a.receivedFromId = null;
    a.x = a.side === 'home' ? Math.min(a.baseX, 47) : Math.max(a.baseX, 53);
    a.y = a.baseY;
  }
}

function pickSpecialist(
  world: Sim2DWorld,
  side: TeamSide,
  mode: 'penalty' | 'free_kick' | 'corner' | 'throw_in' | 'offside'
): Agent2D {
  const pool = world.agents.filter(
    (a) => a.side === side && !a.sentOff && !a.isGoalkeeper
  );
  if (pool.length === 0) return world.agents.find((a) => a.side === side)!;

  // Respeita batedores oficiais escolhidos na Tática se estiverem em campo!
  const takers = getTeamInput(world, side).setPieceTakers;
  if (mode === 'penalty' && takers?.penaltyTakerId) {
    const chosen = pool.find((a) => a.id === takers.penaltyTakerId);
    if (chosen) return chosen;
  }
  if ((mode === 'free_kick' || mode === 'corner') && takers?.freeKickTakerId) {
    const chosen = pool.find((a) => a.id === takers.freeKickTakerId);
    if (chosen) return chosen;
  }

  if (mode === 'offside') {
    // No tiro livre indireto por impedimento, o defensor/volante mais próximo cobra (nunca teletransporta o atacante!)
    return [...pool].sort((a, b) => {
      const da =
        dist(a.x, a.y, world.setPieceSpot.x, world.setPieceSpot.y) -
        (isDefenderRole(a.position) ? 10 : a.position === 'VOL' ? 5 : 0);
      const db =
        dist(b.x, b.y, world.setPieceSpot.x, world.setPieceSpot.y) -
        (isDefenderRole(b.position) ? 10 : b.position === 'VOL' ? 5 : 0);
      return da - db;
    })[0];
  }

  if (mode === 'throw_in') {
    // Jogador de linha mais próximo da cobrança lateral (preferindo laterais)
    return [...pool].sort((a, b) => {
      const da = dist(a.x, a.y, world.setPieceSpot.x, world.setPieceSpot.y) - (isFullbackRole(a.position) ? 8 : 0);
      const db = dist(b.x, b.y, world.setPieceSpot.x, world.setPieceSpot.y) - (isFullbackRole(b.position) ? 8 : 0);
      return da - db;
    })[0];
  }
  return [...pool].sort((a, b) => {
    if (mode === 'penalty') return b.fin * 1.4 + b.ovr - (a.fin * 1.4 + a.ovr);
    if (mode === 'free_kick') return b.fin + b.pas - (a.fin + a.pas);
    return b.pas * 1.5 + b.fin * 0.4 - (a.pas * 1.5 + a.fin * 0.4);
  })[0];
}

/**
 * Calcula a linha oficial de impedimento (Lei 11 FIFA):
 * - Nunca no próprio campo (meio-campo = 50)
 * - Nunca atrás da linha da bola
 * - Alinhada com o penúltimo defensor adversário (normalmente último jogador de linha)
 */
function computeOffsideLine(
  world: Sim2DWorld,
  attackingSide: TeamSide,
  ballX: number
): number {
  const sign = attackingSide === 'home' ? 1 : -1;
  let first = -Infinity;
  let second = -Infinity;
  for (const a of world.agents) {
    if (a.side === attackingSide || a.sentOff) continue;
    const x = sign * a.x;
    if (x > first) {
      second = first;
      first = x;
    } else if (x > second) second = x;
  }
  if (second === -Infinity) return sign === 1 ? 95 : 5;
  return sign * Math.max(50 * sign, second, ballX * sign);
}

function isPlayerOffside(
  agentX: number,
  attackingSide: TeamSide,
  offsideLine: number
): boolean {
  // Tolerância visual de 1.2u para "mesma linha" no campo 2D (evita marcações invisíveis a olho nu)
  return attackingSide === 'home'
    ? agentX > offsideLine + 1.2
    : agentX < offsideLine - 1.2;
}

function triggerOffside(world: Sim2DWorld, offender: Agent2D): void {
  const attSide = offender.side;
  const defSide: TeamSide = attSide === 'home' ? 'away' : 'home';
  const attTeam = getTeamInput(world, attSide).team;
  const lineX =
    world.ball.offsideLineAtPass ?? computeOffsideLine(world, attSide, offender.x);

  world.state.stats[attSide].offsides += 1;
  pushEvent(world, {
    type: 'offside',
    side: attSide,
    playerId: offender.id,
    playerName: offender.name,
    text: `IMPEDIMENTO! Bandeirinha ergue a bandeira para ${offender.name} (${attTeam.shortName}).`,
    pitchPosition: { x: offender.x, y: offender.y },
    isKeyEvent: true,
  });

  world.ball.ownerId = null;
  world.ball.passTargetId = null;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.curveY = 0;
  world.ball.isShot = false;
  world.ball.isCross = false;
  world.ball.offsidePlayerIds = [];
  world.ball.offsideLineAtPass = null;
  world.stuckTimer = 0;

  world.playMode = 'offside';
  world.setPieceSide = defSide;
  world.setPieceSpot = {
    x: clamp(offender.x, 10, 90),
    y: clamp(offender.y, 10, 90),
  };
  world.ball.x = world.setPieceSpot.x;
  world.ball.y = world.setPieceSpot.y;
  world.offsideLineX = lineX;
  world.setPieceTimer = 1.25;
}

function kickBallTo(
  world: Sim2DWorld,
  from: Agent2D,
  targetX: number,
  targetY: number,
  speed: number,
  options?: {
    passTargetId?: string | null;
    isShot?: boolean;
    isCross?: boolean;
    aerialDuration?: number;
    shotQuality?: number;
    goalType?: GoalType;
    curveY?: number;
    /** False para tiro de meta, lateral, escanteio e kickoff (sem impedimento pela regra!) */
    checkOffside?: boolean;
  }
): void {
  const b = world.ball;
  const dx = targetX - b.x;
  const dy = targetY - b.y;
  const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  b.vx = (dx / d) * speed;
  b.vy = (dy / d) * speed;
  b.curveY = options?.curveY ?? 0;
  b.ownerId = null;
  b.passTargetId = options?.passTargetId ?? null;
  b.isShot = Boolean(options?.isShot);
  b.isCross = Boolean(options?.isCross);
  b.aerialTimer = options?.aerialDuration ?? 0;
  b.shotQuality = options?.shotQuality ?? 0.45;
  b.shotGoalType = options?.goalType ?? 'open_play';
  b.shotCountedOnTarget = false;
  b.shotSaveChecked = false;

  // Registra quais companheiros estavam impedidos no instante EXATO do passe/chute
  const shouldCheckOffside = options?.checkOffside !== false && !from.isGoalkeeper;
  if (shouldCheckOffside) {
    const lineX = computeOffsideLine(world, from.side, b.x);
    b.offsideLineAtPass = lineX;
    b.offsidePlayerIds = world.agents
      .filter(
        (m) =>
          m.side === from.side &&
          !m.sentOff &&
          m.id !== from.id &&
          isPlayerOffside(m.x, from.side, lineX)
      )
      .map((m) => m.id);
  } else {
    b.offsidePlayerIds = [];
    b.offsideLineAtPass = null;
  }

  from.touchCooldown = options?.isShot ? 0.65 : 0.55;
  from.protectTimer = 0;
}

/** Alívio / virada de jogo longa quando a bola fica presa em zona congestionada (anti-bate-rebate) */
function clearOrSwitchPlay(world: Sim2DWorld, owner: Agent2D): void {
  const side = owner.side;
  const attDir = side === 'home' ? 1 : -1;
  // Mira no lado oposto do campo à frente
  const targetY = owner.y < 50 ? 74 + Math.random() * 14 : 12 + Math.random() * 14;
  const targetX = clamp(owner.x + attDir * (24 + Math.random() * 14), 14, 86);
  const mates = world.agents.filter(
    (a) => a.side === side && !a.sentOff && !a.isGoalkeeper && a.id !== owner.id
  );
  const closestMate = [...mates].sort(
    (a, c) => dist(a.x, a.y, targetX, targetY) - dist(c.x, c.y, targetX, targetY)
  )[0];
  kickBallTo(
    world,
    owner,
    closestMate ? closestMate.x : targetX,
    closestMate ? closestMate.y : targetY,
    52,
    {
      passTargetId: closestMate?.id ?? null,
      aerialDuration: 0.42,
    }
  );
  world.stuckTimer = 0;
}

function executeSetPiece(world: Sim2DWorld): void {
  const side = world.setPieceSide;
  const attXDir = side === 'home' ? 1 : -1;
  const goalX = side === 'home' ? 100 : 0;
  const b = world.ball;
  world.stuckTimer = 0;
  world.offsideLineX = null;

  if (world.playMode === 'kickoff') {
    const kicker =
      world.agents.find(
        (a) => a.side === side && !a.sentOff && !a.isGoalkeeper && a.position === 'ATA'
      ) ?? world.agents.find((a) => a.side === side && !a.sentOff && !a.isGoalkeeper);
    const receiver = world.agents.find(
      (a) =>
        a.side === side &&
        !a.sentOff &&
        !a.isGoalkeeper &&
        a.id !== kicker?.id &&
        (a.position === 'MC' || a.position === 'VOL' || a.position === 'MEI')
    );

    if (kicker && receiver) {
      kicker.x = 50 - attXDir * 1.2;
      kicker.y = 50;
      recordTouch(world, kicker);
      kickBallTo(world, kicker, receiver.x, receiver.y, 36, {
        passTargetId: receiver.id,
        checkOffside: false,
      });
    }
    world.playMode = 'open_play';
    return;
  }

  if (world.playMode === 'throw_in') {
    const taker = pickSpecialist(world, side, 'throw_in');
    taker.x = clamp(b.x, 4, 96);
    taker.y = b.y < 50 ? 2 : 98;
    recordTouch(world, taker);

    const mates = world.agents.filter(
      (a) => a.side === side && !a.sentOff && !a.isGoalkeeper && a.id !== taker.id
    );
    const opps = world.agents.filter((a) => a.side !== side && !a.sentOff);
    const best = [...mates]
      .filter((m) => dist(taker.x, taker.y, m.x, m.y) < 32)
      .sort((m1, m2) => {
        const s1 = Math.min(...opps.map((o) => dist(m1.x, m1.y, o.x, o.y)));
        const s2 = Math.min(...opps.map((o) => dist(m2.x, m2.y, o.x, o.y)));
        return s2 - s1;
      })[0] ?? mates[0];

    if (best) {
      kickBallTo(world, taker, best.x, clamp(best.y, 12, 88), 32, {
        passTargetId: best.id,
        checkOffside: false,
      });
    }
    world.playMode = 'open_play';
    return;
  }

  if (world.playMode === 'offside') {
    // Tiro livre indireto para a defesa após impedimento (cobrado pelo defensor mais próximo!)
    const taker = pickSpecialist(world, side, 'offside');
    taker.x = clamp(b.x - attXDir * 1.6, 4, 96);
    taker.y = clamp(b.y, 6, 94);
    recordTouch(world, taker);
    const mates = world.agents.filter(
      (a) => a.side === side && !a.sentOff && !a.isGoalkeeper && a.id !== taker.id
    );
    const opps = world.agents.filter((a) => a.side !== side && !a.sentOff);
    const best = [...mates].sort((m1, m2) => {
      const d1 = Math.min(...opps.map((o) => dist(m1.x, m1.y, o.x, o.y)));
      const d2 = Math.min(...opps.map((o) => dist(m2.x, m2.y, o.x, o.y)));
      return d2 - d1;
    })[0];
    if (best) {
      kickBallTo(world, taker, best.x, best.y, 40, {
        passTargetId: best.id,
        checkOffside: false,
      });
    }
    world.playMode = 'open_play';
    return;
  }

  if (world.playMode === 'penalty') {
    const taker = pickSpecialist(world, side, 'penalty');
    taker.x = b.x - attXDir * 1.8;
    taker.y = 50;
    recordTouch(world, taker);

    world.state.stats[side].shots += 1;
    const missChance = clamp(0.08 - (taker.fin - 12) * 0.005, 0.035, 0.09);
    const missRoll = Math.random();
    const pickTopCorner = Math.random() < 0.5;
    const finalY =
      missRoll < missChance
        ? pickTopCorner
          ? 39
          : 61
        : pickTopCorner
        ? 42.8 + Math.random() * 3.8
        : 53.4 + Math.random() * 3.8;
    kickBallTo(world, taker, goalX, finalY, 68, {
      isShot: true,
      goalType: 'penalty',
      checkOffside: false,
    });
    world.playMode = 'open_play';
    return;
  }

  if (world.playMode === 'free_kick') {
    const taker = pickSpecialist(world, side, 'free_kick');
    taker.x = clamp(b.x - attXDir * 1.6, 4, 96);
    taker.y = clamp(b.y, 6, 94);
    recordTouch(world, taker);

    const distToGoal = dist(b.x, b.y, goalX, 50);
    if (distToGoal < 33) {
      world.state.stats[side].shots += 1;
      const spread = clamp(15 - taker.fin * 0.45, 5, 12);
      const targetY = 50 + (Math.random() - 0.5) * spread;
      kickBallTo(world, taker, goalX, targetY, 56, {
        isShot: true,
        goalType: 'free_kick',
        shotQuality: clamp(0.32 - distToGoal * 0.0055, 0.14, 0.28),
        curveY: (50 - b.y) * 0.25,
      });
    } else {
      const mates = world.agents.filter(
        (a) => a.side === side && !a.sentOff && !a.isGoalkeeper && a.id !== taker.id
      );
      const opps = world.agents.filter((a) => a.side !== side && !a.sentOff);
      const best = [...mates].sort((m1, m2) => {
        const d1 = Math.min(...opps.map((o) => dist(m1.x, m1.y, o.x, o.y)));
        const d2 = Math.min(...opps.map((o) => dist(m2.x, m2.y, o.x, o.y)));
        return d2 - d1;
      })[0];
      if (best) {
        kickBallTo(world, taker, best.x, best.y, 42, { passTargetId: best.id });
      }
    }
    world.playMode = 'open_play';
    return;
  }

  if (world.playMode === 'corner') {
    const taker = pickSpecialist(world, side, 'corner');
    taker.x = b.x;
    taker.y = b.y;
    recordTouch(world, taker);

    if (Math.random() < 0.012) {
      world.state.stats[side].shots += 1;
      kickBallTo(world, taker, goalX, 50, 46, {
        isShot: true,
        goalType: 'olympic',
        curveY: b.y < 50 ? 6.5 : -6.5,
      });
    } else {
      const headers = world.agents.filter(
        (a) =>
          a.side === side &&
          !a.sentOff &&
          !a.isGoalkeeper &&
          a.id !== taker.id &&
          (a.position === 'ATA' || a.position === 'ZAG' || a.position === 'PE' || a.position === 'PD')
      );
      const target =
        headers[Math.floor(Math.random() * headers.length)] ??
        world.agents.find((a) => a.side === side && a.id !== taker.id && !a.sentOff);
      const boxX = target ? target.x : side === 'home' ? 90 : 10;
      const boxY = target ? target.y : 44 + Math.random() * 12;
      kickBallTo(world, taker, boxX, boxY, 45, {
        passTargetId: target?.id ?? null,
        isCross: true,
        checkOffside: false,
      });
    }
    world.playMode = 'open_play';
  }
}

function triggerFoul(
  world: Sim2DWorld,
  fouler: Agent2D,
  victim: Agent2D
): void {
  const defSide = fouler.side;
  const attSide = victim.side;
  const defTeam = getTeamInput(world, defSide).team;
  world.state.stats[defSide].fouls += 1;

  const isInsideBox =
    (attSide === 'home' && victim.x > 84 && victim.y > 26 && victim.y < 74) ||
    (attSide === 'away' && victim.x < 16 && victim.y > 26 && victim.y < 74);

  const roll = Math.random();
  const redChance = isInsideBox ? 0.02 : 0.006;
  const yellowChance = isInsideBox ? 0.32 : 0.15;

  if (roll < redChance) {
    fouler.sentOff = true;
    world.state.stats[defSide].redCards += 1;
    world.state.sentOffPlayerIds.push(fouler.id);
    pushEvent(world, {
      type: 'red_card',
      side: defSide,
      playerId: fouler.id,
      playerName: fouler.name,
      text: `CARTÃO VERMELHO DIRETO! ${fouler.name} (${defTeam.shortName}) faz falta duríssima e está expulso!`,
      pitchPosition: { x: victim.x, y: victim.y },
      isKeyEvent: true,
    });
    if (!world.autoSubUser && defSide === world.userSide) {
      world.pendingInterruption = {
        type: 'red_card',
        side: defSide,
        playerId: fouler.id,
        playerName: fouler.name,
      };
    }
  } else if (roll < redChance + yellowChance) {
    fouler.yellowCards += 1;
    world.state.yellowCardsByPlayer[fouler.id] = fouler.yellowCards;
    world.state.stats[defSide].yellowCards += 1;
    if (fouler.yellowCards >= 2) {
      fouler.sentOff = true;
      world.state.stats[defSide].redCards += 1;
      world.state.sentOffPlayerIds.push(fouler.id);
      pushEvent(world, {
        type: 'second_yellow',
        side: defSide,
        playerId: fouler.id,
        playerName: fouler.name,
        text: `SEGUNDO AMARELO E EXPULSÃO! ${fouler.name} (${defTeam.shortName}) deixa o time com um a menos!`,
        pitchPosition: { x: victim.x, y: victim.y },
        isKeyEvent: true,
      });
      if (!world.autoSubUser && defSide === world.userSide) {
        world.pendingInterruption = {
          type: 'red_card',
          side: defSide,
          playerId: fouler.id,
          playerName: fouler.name,
        };
      }
    } else {
      pushEvent(world, {
        type: 'yellow_card',
        side: defSide,
        playerId: fouler.id,
        playerName: fouler.name,
        text: isInsideBox
          ? `PÊNALTI E AMARELO! ${fouler.name} (${defTeam.shortName}) derruba ${victim.name} dentro da área!`
          : `Cartão amarelo para ${fouler.name} (${defTeam.shortName}) após falta em ${victim.name}.`,
        pitchPosition: { x: victim.x, y: victim.y },
        isKeyEvent: true,
      });
    }
  } else {
    pushEvent(world, {
      type: 'foul',
      side: defSide,
      playerId: fouler.id,
      playerName: fouler.name,
      text: isInsideBox
        ? `PÊNALTI! ${fouler.name} (${defTeam.shortName}) comete falta em ${victim.name} dentro da área!`
        : `Falta de ${fouler.name} (${defTeam.shortName}) em ${victim.name}.`,
      pitchPosition: { x: victim.x, y: victim.y },
      isKeyEvent: isInsideBox,
    });
  }

  // Chance realista de lesão na falta (~3.2%) se o jogador não for o goleiro
  if (!victim.isGoalkeeper && !victim.injured && Math.random() < 0.032) {
    triggerInjury(world, victim);
  }

  world.ball.ownerId = null;
  world.ball.passTargetId = null;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.curveY = 0;
  world.ball.isShot = false;
  world.ball.isCross = false;
  world.setPieceSide = attSide;
  world.stuckTimer = 0;

  if (isInsideBox) {
    world.playMode = 'penalty';
    const penX = attSide === 'home' ? 88.5 : 11.5;
    world.setPieceSpot = { x: penX, y: 50 };
    world.ball.x = penX;
    world.ball.y = 50;
    world.setPieceTimer = 1.4;
  } else {
    world.playMode = 'free_kick';
    world.setPieceSpot = { x: clamp(victim.x, 8, 92), y: clamp(victim.y, 8, 92) };
    world.ball.x = world.setPieceSpot.x;
    world.ball.y = world.setPieceSpot.y;
    const goalX = attSide === 'home' ? 100 : 0;
    const dangerous = dist(world.setPieceSpot.x, world.setPieceSpot.y, goalX, 50) < 33;
    world.setPieceTimer = dangerous ? 1.1 : 0.75;
  }
}

function ownerMakeDecision(world: Sim2DWorld, owner: Agent2D): void {
  const b = world.ball;
  const side = owner.side;
  const attDir = side === 'home' ? 1 : -1;
  const goalX = side === 'home' ? 100 : 0;
  const attProgress = side === 'home' ? owner.x : 100 - owner.x;
  const distToGoal = dist(owner.x, owner.y, goalX, 50);
  const oppSide: TeamSide = side === 'home' ? 'away' : 'home';
  const myStyle = getLiveTeamStyle(world, side);
  const oppStyle = getLiveTeamStyle(world, oppSide);
  const matchupEdge = getTacticalMatchupEdge(myStyle, oppStyle);
  const styleMods = getTacticalMods(myStyle, getEffectiveMentality(world, side));
  const inCounterTransition =
    world.transitionSide === side && world.transitionTimer > 0;

  const opponents = world.agents.filter((a) => a.side !== side && !a.sentOff);
  const teammates = world.agents.filter(
    (a) => a.side === side && !a.sentOff && a.id !== owner.id
  );
  const oppGk = opponents.find((o) => o.isGoalkeeper);
  const myShape = getFormationShapeMetrics(world, side);
  const oppShape = getFormationShapeMetrics(world, side === 'home' ? 'away' : 'home');

  // 0. GOLEIRO: analisa linha de passe limpa + espaço do receptor; se pressionado, dá chutão alto por cima da marcação!
  if (owner.isGoalkeeper) {
    const scoredShort: { mate: Agent2D; score: number }[] = [];
    for (const m of teammates) {
      const d = dist(owner.x, owner.y, m.x, m.y);
      if (d < 9 || d > 44) continue;

      let minLaneClearance = 99;
      let minOppSpace = 99;
      for (const o of opponents) {
        if (o.isGoalkeeper) continue;
        const lane = pointToSegmentDist(o.x, o.y, owner.x, owner.y, m.x, m.y);
        if (lane < minLaneClearance) minLaneClearance = lane;
        const sp = dist(m.x, m.y, o.x, o.y);
        if (sp < minOppSpace) minOppSpace = sp;
      }

      // Nunca entrega no pé do atacante: exige linha limpa (>= 4.6u) e receptor livre (>= 6.8u)!
      if (minLaneClearance < 4.6 || minOppSpace < 6.8) continue;

      // Prefere saída pelas laterais/zagueiros abertos (menos risco de contra-ataque central)
      const wideSafety = Math.abs(m.y - 50) * 0.22;
      const score = minLaneClearance * 2.2 + minOppSpace * 1.6 + wideSafety - d * 0.12;
      scoredShort.push({ mate: m, score });
    }
    scoredShort.sort((a, c) => c.score - a.score);

    const shortPlayChance = clamp(0.45 + styleMods.possessionPatience * 0.48, 0.32, 0.92);
    if (scoredShort.length > 0 && Math.random() < shortPlayChance) {
      const pick = scoredShort[0].mate;
      const d = dist(owner.x, owner.y, pick.x, pick.y);
      kickBallTo(world, owner, pick.x, pick.y, clamp(34 + d * 0.45, 36, 48), {
        passTargetId: pick.id,
        checkOffside: false,
      });
    } else {
      // Ligação direta / reposição alta por cima da primeira linha de marcação!
      const longCandidates = teammates
        .filter((m) => dist(owner.x, owner.y, m.x, m.y) > 28)
        .map((m) => {
          const minOpp = Math.min(
            99,
            ...opponents.filter((o) => !o.isGoalkeeper).map((o) => dist(m.x, m.y, o.x, o.y))
          );
          const forwardBonus = side === 'home' ? m.x * 0.18 : (100 - m.x) * 0.18;
          return { mate: m, score: minOpp * 2.0 + forwardBonus + (Math.random() - 0.5) * 4 };
        })
        .sort((a, c) => c.score - a.score);

      const target = longCandidates[0]?.mate ?? teammates[0];
      if (target) {
        const d = dist(owner.x, owner.y, target.x, target.y);
        const kickSpeed = clamp(48 + d * 0.28, 52, 66);
        // Bola sobe pelo ar nos primeiros ~58% do trajeto para passar por cima dos atacantes adversários!
        const flightTime = clamp((d / kickSpeed) * 0.58, 0.28, 0.72);
        kickBallTo(
          world,
          owner,
          clamp(target.x + (Math.random() - 0.5) * 4, 12, 88),
          clamp(target.y + (Math.random() - 0.5) * 5, 10, 90),
          kickSpeed,
          {
            passTargetId: target.id,
            aerialDuration: flightTime,
            checkOffside: false,
          }
        );
      }
    }
    return;
  }

  const nearbyOpps = opponents.filter(
    (o) => !o.isGoalkeeper && dist(owner.x, owner.y, o.x, o.y) < 10
  );
  const nearestOppDist = Math.min(
    99,
    ...opponents.map((o) => dist(owner.x, owner.y, o.x, o.y))
  );
  const underHeavyPressure = nearestOppDist < 6.5;

  // Sob pressão forte no próprio terço defensivo (especialmente contra Pressão Alta!),
  // defensores dão chutão/ligação direta por cima da marcação em vez de perder a bola na boca do gol!
  if (
    underHeavyPressure &&
    attProgress < 30 &&
    (isDefenderRole(owner.position) || owner.position === 'VOL' || styleMods.possessionPatience < 0.35) &&
    Math.random() < (styleMods.possessionPatience < 0.35 ? 0.72 : 0.46)
  ) {
    clearOrSwitchPlay(world, owner);
    return;
  }

  // 1. CHUTE AO GOL (inclui lógica dedicada de CARA A CARA com o goleiro!)
  const maxShootDist = clamp(32 + styleMods.shotRangeBonus, 25, 39);
  const minShootProg = clamp(69 - styleMods.shotRangeBonus * 0.8, 62, 74);
  const goodAngle = distToGoal < 19 ? Math.abs(owner.y - 50) < 33 : Math.abs(owner.y - 50) < 28;
  const inShootRange = attProgress > minShootProg && distToGoal < maxShootDist && goodAngle;

  // Detecta situação clara de CARA A CARA (nenhum defensor de linha entre o portador e o gol)
  const defendersAheadOfBall = opponents.filter(
    (o) =>
      !o.isGoalkeeper &&
      (side === 'home' ? o.x > owner.x - 1.5 : o.x < owner.x + 1.5) &&
      pointToSegmentDist(o.x, o.y, owner.x, owner.y, goalX, 50) < 8.5
  );
  const isOneOnOne =
    attProgress > 66 &&
    distToGoal < 34 &&
    Math.abs(owner.y - 50) < 30 &&
    defendersAheadOfBall.length === 0;

  // Se saiu CARA A CARA com o goleiro:
  // - Longe da área (> 19u) e sem marcador colado: avança conduzindo em direção ao gol (NÃO toca pra trás!)
  // - Perto/dentro da área (<= 19u) ou com marcador chegando: FINALIZA (~97%)!
  if (isOneOnOne && distToGoal > 19 && nearestOppDist > 5.5) {
    return;
  }

  if (inShootRange || (isOneOnOne && distToGoal <= 21)) {
    const blockers = opponents.filter(
      (o) =>
        !o.isGoalkeeper &&
        pointToSegmentDist(o.x, o.y, owner.x, owner.y, goalX, 50) < 2.2 &&
        dist(owner.x, owner.y, o.x, o.y) < distToGoal
    );
    let shootChance: number;
    if (isOneOnOne) {
      // Cara a cara na área ou pressionado: finaliza quase sempre!
      shootChance = 0.97;
    } else if (distToGoal < 16 && blockers.length === 0) {
      shootChance = 0.94;
    } else {
      const baseShootChance =
        distToGoal < 16 ? 0.86 : blockers.length === 0 ? 0.64 : 0.22;
      shootChance = clamp(baseShootChance * styleMods.shotEagerness, 0.14, 0.94);
    }

    // Evita forçar um chute bloqueado se há um companheiro livre na área.
    if (!isOneOnOne && blockers.length && distToGoal > 13) {
      const line = computeOffsideLine(world, side, b.x);
      const betterOption = teammates.some(m =>
        !m.isGoalkeeper && !isPlayerOffside(m.x, side, line) &&
        dist(m.x, m.y, goalX, 50) < Math.min(17, distToGoal - 3) &&
        opponents.every(o => o.isGoalkeeper ||
          pointToSegmentDist(o.x, o.y, owner.x, owner.y, m.x, m.y) > 3.2)
      );
      if (betterOption) shootChance *= 0.4;
    }
    if (Math.random() < shootChance) {
      world.state.stats[side].shots += 1;
      // Qualidade real do chute (xG): distância + ângulo + pressão defensiva + cara a cara!
      const distScore = clamp(1 - (distToGoal - 8) / 26, 0.08, 1.0);
      const angleScore = clamp(1 - Math.abs(owner.y - 50) / 36, 0.25, 1.0);
      const shotPressure =
        blockers.length * 0.15 +
        (nearestOppDist < 4.2 ? 0.14 : nearestOppDist < 6.5 ? 0.06 : 0);
      const shotQuality = clamp(
        distScore * 0.64 +
          angleScore * 0.36 +
          (isOneOnOne ? 0.14 : 0) +
          matchupEdge * 0.05 -
          shotPressure,
        0.08,
        0.92
      );

      // Spread relativo ao duelo entre o finalizador e a defesa + distância/pressão (chute de longe erra mais!)
      const oppDefenders = opponents.filter((o) => !o.isGoalkeeper);
      const oppAvgDefOvr =
        oppDefenders.length > 0
          ? oppDefenders.reduce((s, o) => s + o.ovr, 0) / oppDefenders.length
          : owner.ovr;
      const duelEdge = owner.ovr - oppAvgDefOvr;
      const crowdingPenalty = myShape.attackCrowding * 4.5;
      const oppExposureBonus = oppShape.defenseExposure * 4.5;
      const oneOnOneBonus = isOneOnOne ? 2.4 : 0;
      const patienceBonus = styleMods.possessionPatience > 0.72 && distToGoal < 20 ? 1.8 : 0;
      const distSpread = clamp((distToGoal - 12) * 0.36, -1.5, 8.5);
      const pressureSpread = nearestOppDist < 4.5 ? 3.5 : 0;
      const spread = clamp(
        22.5 +
          distSpread +
          pressureSpread -
          duelEdge * 0.29 +
          crowdingPenalty -
          oppExposureBonus -
          oneOnOneBonus -
          patienceBonus,
        9.5,
        39
      );
      // No mano a mano, mira o canto oposto ao posicionamento do goleiro
      const cornerBias =
        (distToGoal < 19 || isOneOnOne) && oppGk ? (oppGk.y >= 50 ? -2.6 : 2.6) : 0;
      const targetY = 50 + cornerBias + (Math.random() - 0.5) * spread;
      const shotSpeed = 54 + owner.fin * 0.78;
      kickBallTo(world, owner, goalX, targetY, shotSpeed, {
        isShot: true,
        goalType: 'open_play',
        shotQuality,
      });
      return;
    }
  }

  // 2. CRUZAMENTO DAS PONTAS perto da linha de fundo
  const isWideAttack = attProgress > 75 && (owner.y < 24 || owner.y > 76);
  if (isWideAttack) {
    const matesInBox = teammates.filter((m) => {
      const mProg = side === 'home' ? m.x : 100 - m.x;
      return !m.isGoalkeeper && mProg > 77 && m.y > 26 && m.y < 74;
    });
    const crossProb = styleMods.possessionPatience > 0.75 ? 0.56 : 0.78;
    if (matesInBox.length > 0 && Math.random() < crossProb) {
      const target = matesInBox[Math.floor(Math.random() * matesInBox.length)];
      const leadX = clamp(target.x + attDir * 3, 8, 92);
      const leadY = clamp(target.y + target.vy * 0.25, 32, 68);
      kickBallTo(world, owner, leadX, leadY, 45, {
        passTargetId: target.id,
        isCross: true,
      });
      return;
    }
  }

  // 3. ESPAÇO LIVRE À FRENTE -> CONDUÇÃO (mais agressiva em contra-ataques e com bons dribladores)
  const aheadPointX = clamp(owner.x + attDir * 12, 8, 92);
  const oppsAhead = opponents.filter(
    (o) =>
      !o.isGoalkeeper &&
      pointToSegmentDist(o.x, o.y, owner.x, owner.y, aheadPointX, owner.y) < 5.5
  );
  const dribbleHoldChance =
    inCounterTransition && styleMods.directRunBias > 4
      ? 0.62
      : styleMods.possessionPatience > 0.75
      ? 0.32
      : 0.48;
  if (
    !underHeavyPressure &&
    oppsAhead.length === 0 &&
    attProgress < 80 &&
    Math.random() < dribbleHoldChance
  ) {
    return;
  }

  // 4. PASSE INTELIGENTE (respeita fortemente o estilo tático: Posse vs Contra-ataque vs Pressão!)
  const isCongested = nearbyOpps.length >= 2;
  const currentOffsideLine = computeOffsideLine(world, side, b.x);
  const maxPassDist =
    styleMods.passShortBias >= 6 ? 34 : styleMods.directRunBias >= 8 ? 64 : 52;
  let bestMate: Agent2D | null = null;
  let bestTargetPoint: PitchPoint = { x: 50, y: 50 };
  let bestScore = -999;

  for (const mate of teammates) {
    if (mate.isGoalkeeper && attProgress > (styleMods.possessionPatience > 0.75 ? 46 : 34)) {
      continue;
    }
    const d = dist(owner.x, owner.y, mate.x, mate.y);
    if (d < 7 || d > maxPassDist) continue;

    const isForwardPass = side === 'home' ? mate.x > owner.x + 5 : mate.x < owner.x - 5;
    const isThroughBall =
      (isForwardRole(mate.position) || mate.position === 'MEI') &&
      isForwardPass &&
      d < (inCounterTransition ? 52 : 40);
    const throughLead = isThroughBall
      ? attDir * (inCounterTransition && styleMods.directRunBias > 4 ? 8.5 : 5.5)
      : 0;
    const leadX = clamp(mate.x + mate.vx * 0.36 + throughLead, 5, 95);
    const leadY = clamp(mate.y + mate.vy * 0.36, 6, 94);

    let minLaneClearance = 99;
    let minMateSpace = 99;
    for (const opp of opponents) {
      if (opp.isGoalkeeper) continue;
      const laneDist = pointToSegmentDist(
        opp.x,
        opp.y,
        owner.x,
        owner.y,
        leadX,
        leadY
      );
      if (laneDist < minLaneClearance) minLaneClearance = laneDist;
      const mateDist = dist(leadX, leadY, opp.x, opp.y);
      if (mateDist < minMateSpace) minMateSpace = mateDist;
    }

    // Posse de bola pune muito mais passes arriscados em linhas fechadas!
    const laneRiskMult = 0.8 + styleMods.possessionPatience * 0.65;
    const lanePenalty =
      minLaneClearance < 3.2
        ? -38 * laneRiskMult
        : minLaneClearance < 5.4
        ? -14 * laneRiskMult
        : 0;

    const forwardGain = side === 'home' ? leadX - owner.x : owner.x - leadX;
    // Em Posse de bola, passes laterais/recuados seguros têm bom valor; em Contra-ataque, verticalidade domina!
    const verticalWeight =
      0.55 +
      styleMods.directRunBias * 0.09 +
      (inCounterTransition ? styleMods.directRunBias * 0.06 : 0);
    const forwardScore =
      forwardGain >= 0
        ? forwardGain * clamp(verticalWeight, 0.25, 1.85)
        : forwardGain * (1.05 - styleMods.possessionPatience * 0.72);

    const throughBonus =
      isThroughBall && minMateSpace > 4.5
        ? 8 +
          Math.max(0, styleMods.directRunBias) * 1.1 +
          (inCounterTransition ? 12 : 0)
        : 0;

    // Bônus de INVERSÃO DE JOGO quando o lado atual está congestionado!
    const oppositeFlank = Math.abs(leadY - owner.y) > 34;
    const switchBonus =
      isCongested && oppositeFlank && minMateSpace > 9 && owner.pas >= 13 ? 14 : 0;

    // Penalidade anti-ping-pong (menor em Posse de bola para permitir triangulação real!)
    const pingPongPenalty =
      owner.receivedFromId === mate.id && !underHeavyPressure
        ? styleMods.possessionPatience > 0.75
          ? -6
          : -14
        : 0;

    // Consciência de impedimento: evita claramente lançar quem já está impedido (só arrisca no limite!)
    const mateIsOffside = isPlayerOffside(mate.x, side, currentOffsideLine);
    const offsideOverrun = mateIsOffside
      ? Math.abs(mate.x - currentOffsideLine)
      : 0;
    const offsidePenalty = mateIsOffside
      ? offsideOverrun > 2.5
        ? -38
        : -20
      : 0;

    const spaceScore =
      Math.min(minMateSpace, 15) * (1.55 + styleMods.possessionPatience * 0.75);
    const idealDist = clamp(20 - styleMods.passShortBias * 0.85, 11, 32);
    const distWeight = styleMods.passShortBias >= 6 ? 0.85 : 0.4;
    const distScore = -Math.abs(d - idealDist) * distWeight;
    const safetyBonus =
      (underHeavyPressure || styleMods.possessionPatience > 0.75) &&
      minLaneClearance > 5.0 &&
      minMateSpace > 6.5
        ? 11
        : 0;

    const goalThreat = !mateIsOffside && minLaneClearance > 3.2 && minMateSpace > 4 &&
      dist(leadX, leadY, goalX, 50) < 17 ? 14 : 0;
    const total =
      goalThreat +
      forwardScore +
      throughBonus +
      spaceScore +
      distScore +
      lanePenalty +
      switchBonus +
      pingPongPenalty +
      offsidePenalty +
      safetyBonus +
      (Math.random() - 0.5) * 4.5;

    if (total > bestScore) {
      bestScore = total;
      bestMate = mate;
      bestTargetPoint = { x: leadX, y: leadY };
    }
  }

  if (bestMate && (underHeavyPressure || bestScore > -6)) {
    // Sem meio-campo (<2 meias), a ligação defesa-ataque sofre muito mais erros de passe!
    const voidPassErr = myShape.midfieldVoid ? 3.8 : 0;
    const patiencePrecision = styleMods.possessionPatience > 0.75 ? -0.35 : 0;
    const err = clamp((19 - owner.pas) * 0.13 + voidPassErr + patiencePrecision, 0.2, 6.0);
    const tx = clamp(bestTargetPoint.x + (Math.random() - 0.5) * err, 4, 96);
    const ty = clamp(bestTargetPoint.y + (Math.random() - 0.5) * err, 4, 96);
    const d = dist(b.x, b.y, tx, ty);
    const passSpeed = clamp(34 + d * 0.62, 36, 58);
    kickBallTo(world, owner, tx, ty, passSpeed, {
      passTargetId: bestMate.id,
    });
  } else if (underHeavyPressure) {
    // Sem opção limpa sob pressão -> alívio/inversão longa
    clearOrSwitchPlay(world, owner);
  }
}

function updateClock(world: Sim2DWorld, dtSec: number): void {
  const st = world.state;
  if (st.phase === 'pre_match') {
    st.phase = 'first_half';
    st.minute = 1;
    st.clockLabel = "1'";
    pushEvent(world, {
      type: 'kickoff',
      text: `Bola rolando! Começa ${world.home.team.name} × ${world.away.team.name}!`,
      pitchPosition: { x: 50, y: 50 },
      isKeyEvent: true,
    });
    setupKickoff(world, 'home', 0.45);
    return;
  }

  if (st.phase === 'half_time' || st.phase === 'full_time') return;

  world.matchClockMin += dtSec / world.secondsPerMatchMin;

  if (st.phase === 'first_half') {
    const total1H = 45 + st.firstHalfAddedTime;
    if (world.matchClockMin >= total1H) {
      st.phase = 'half_time';
      st.minute = 45;
      st.addedTime = st.firstHalfAddedTime;
      st.clockLabel = 'INT';
      world.playMode = 'half_time';
      pushEvent(world, {
        type: 'half_time',
        text: `Fim do 1º tempo! ${world.home.team.shortName} ${st.score.home} × ${st.score.away} ${world.away.team.shortName}.`,
        pitchPosition: { x: 50, y: 50 },
        isKeyEvent: true,
      });
      return;
    }

    const floored = Math.max(1, Math.floor(world.matchClockMin));
    if (floored <= 45) {
      st.minute = floored;
      st.addedTime = 0;
    } else {
      st.minute = 45;
      st.addedTime = floored - 45;
    }
    st.clockLabel = formatClock(st.minute, st.addedTime);
    return;
  }

  if (st.phase === 'second_half') {
    const total2H = 90 + st.secondHalfAddedTime;
    if (world.matchClockMin >= total2H) {
      st.phase = 'full_time';
      st.minute = 90;
      st.addedTime = st.secondHalfAddedTime;
      st.clockLabel = 'FIM';
      world.playMode = 'full_time';
      pushEvent(world, {
        type: 'full_time',
        text: `FIM DE JOGO! ${world.home.team.name} ${st.score.home} × ${st.score.away} ${world.away.team.name}.`,
        pitchPosition: { x: 50, y: 50 },
        isKeyEvent: true,
      });
      return;
    }

    const floored = Math.max(46, Math.floor(world.matchClockMin));
    if (floored <= 90) {
      st.minute = floored;
      st.addedTime = 0;
    } else {
      st.minute = 90;
      st.addedTime = floored - 90;
    }
    st.clockLabel = formatClock(st.minute, st.addedTime);
  }
}

export function startSecondHalf2D(world: Sim2DWorld): void {
  if (world.state.phase !== 'half_time') return;
  world.state.phase = 'second_half';
  world.matchClockMin = 46;
  world.state.minute = 46;
  world.state.addedTime = 0;
  world.state.clockLabel = "46'";
  pushEvent(world, {
    type: 'second_half_start',
    text: 'Começa o 2º tempo!',
    pitchPosition: { x: 50, y: 50 },
    isKeyEvent: true,
  });
  setupKickoff(world, 'away', 0.5);
}

function getSetPieceTarget(
  world: Sim2DWorld,
  agent: Agent2D,
  takerId: string
): PitchPoint | null {
  const side = world.setPieceSide;
  const spot = world.setPieceSpot;
  const attDir = side === 'home' ? 1 : -1;
  const goalX = side === 'home' ? 100 : 0;

  if (world.playMode === 'offside') {
    // Mantém os jogadores próximos ao lance (sem correr tudo de volta pra formação) enquanto a linha é exibida;
    // apenas o defensor cobrador se aproxima da bola para bater o tiro livre indireto!
    if (agent.id === takerId) {
      return { x: clamp(spot.x - attDir * 1.8, 4, 96), y: clamp(spot.y, 6, 94) };
    }
    return { x: agent.x, y: agent.y };
  }

  if (world.playMode === 'throw_in') {
    if (agent.id === takerId) {
      return { x: clamp(spot.x, 4, 96), y: spot.y < 50 ? 2 : 98 };
    }
    // Companheiros próximos se aproximam para oferecer opção no lateral
    if (agent.side === side && !agent.isGoalkeeper && dist(agent.baseX, agent.baseY, spot.x, spot.y) < 34) {
      return {
        x: clamp(spot.x + (agent.baseX - spot.x) * 0.45, 10, 90),
        y: spot.y < 50 ? clamp(16 + (agent.number % 4) * 5, 12, 34) : clamp(84 - (agent.number % 4) * 5, 66, 88),
      };
    }
    return null;
  }

  if (world.playMode === 'penalty') {
    if (agent.isGoalkeeper) {
      return { x: agent.side === 'home' ? 3 : 97, y: 50 };
    }
    if (agent.id === takerId) {
      return { x: spot.x - attDir * 3.5, y: 50 };
    }
    const edgeX = side === 'home' ? 80 : 20;
    const spreadY = clamp(22 + ((agent.number * 7) % 56), 20, 80);
    return { x: edgeX - attDir * (agent.side === side ? 2 : 0), y: spreadY };
  }

  if (world.playMode === 'corner') {
    if (agent.isGoalkeeper) {
      return { x: agent.side === 'home' ? 4 : 96, y: 50 };
    }
    if (agent.id === takerId) {
      return { x: spot.x, y: spot.y };
    }
    const isAttacking = agent.side === side;
    if (isAttacking) {
      if (agent.position === 'ATA' || agent.position === 'ZAG' || isWingerRole(agent.position)) {
        const bx = side === 'home' ? 88 + (agent.number % 5) : 12 - (agent.number % 5);
        const by = 34 + ((agent.number * 9) % 32);
        return { x: bx, y: by };
      }
      return { x: side === 'home' ? 74 : 26, y: agent.baseY };
    } else {
      if (isDefenderRole(agent.position) || agent.position === 'VOL' || agent.position === 'MC') {
        const bx = side === 'home' ? 91 - (agent.number % 4) : 9 + (agent.number % 4);
        const by = 32 + ((agent.number * 11) % 36);
        return { x: bx, y: by };
      }
      return { x: 52 - attDir * 8, y: agent.baseY };
    }
  }

  if (world.playMode === 'free_kick') {
    if (agent.isGoalkeeper) {
      return { x: agent.side === 'home' ? 4 : 96, y: clamp(50 + (spot.y - 50) * 0.25, 42, 58) };
    }
    if (agent.id === takerId) {
      return { x: clamp(spot.x - attDir * 2.5, 4, 96), y: spot.y };
    }
    const distGoal = dist(spot.x, spot.y, goalX, 50);
    if (
      distGoal < 33 &&
      agent.side !== side &&
      (agent.position === 'VOL' || agent.position === 'MC' || agent.position === 'MEI')
    ) {
      const dx = goalX - spot.x;
      const dy = 50 - spot.y;
      const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const wallX = spot.x + (dx / d) * 9.5;
      const wallY =
        spot.y +
        (dy / d) * 9.5 +
        (agent.position === 'VOL' ? -2.2 : agent.position === 'MC' ? 0 : 2.2);
      return { x: clamp(wallX, 6, 94), y: clamp(wallY, 10, 90) };
    }
  }

  return null;
}

export function stepSim2D(world: Sim2DWorld, dtSec: number): void {
  const dt = clamp(dtSec, 0.004, 0.05);
  updateClock(world, dt);

  const st = world.state;
  if (st.phase === 'half_time' || st.phase === 'full_time') return;

  const b = world.ball;

  // Acumula posse continuamente
  st.stats[b.lastTeam].possessionTicks += dt;
  const totalTicks =
    st.stats.home.possessionTicks + st.stats.away.possessionTicks;
  if (totalTicks > 0) {
    const homePct = clamp(
      Math.round((st.stats.home.possessionTicks / totalTicks) * 100),
      15,
      85
    );
    st.stats.home.possessionPct = homePct;
    st.stats.away.possessionPct = 100 - homePct;
  }

  if (world.playMode === 'goal_celebration') {
    world.setPieceTimer -= dt;
    if (world.setPieceTimer <= 0) {
      setupKickoff(world, world.setPieceSide, 0.55);
    }
    st.ballPosition = { x: b.x, y: b.y };
    return;
  }

  const isSetPiece =
    world.playMode === 'kickoff' ||
    world.playMode === 'free_kick' ||
    world.playMode === 'penalty' ||
    world.playMode === 'corner' ||
    world.playMode === 'throw_in' ||
    world.playMode === 'offside';

  let setPieceTakerId = '';
  if (isSetPiece) {
    if (world.playMode !== 'kickoff') {
      setPieceTakerId = pickSpecialist(
        world,
        world.setPieceSide,
        world.playMode as 'penalty' | 'free_kick' | 'corner' | 'throw_in' | 'offside'
      ).id;
    }
    world.setPieceTimer -= dt;
    if (world.setPieceTimer <= 0) {
      executeSetPiece(world);
    }
  }

  // Atualiza timers de cada jogador e transição tática
  if (world.transitionTimer > 0) {
    world.transitionTimer = Math.max(0, world.transitionTimer - dt);
    if (world.transitionTimer === 0) {
      world.transitionSide = null;
    }
  }
  for (const a of world.agents) {
    if (a.touchCooldown > 0) a.touchCooldown = Math.max(0, a.touchCooldown - dt);
    if (a.protectTimer > 0) a.protectTimer = Math.max(0, a.protectTimer - dt);
    if (a.stumbleTimer > 0) a.stumbleTimer = Math.max(0, a.stumbleTimer - dt);
    a.runBiasTimer -= dt;
    if (a.runBiasTimer <= 0) {
      a.runBiasTimer = 2.0 + Math.random() * 2.8;
      a.runBiasX = (Math.random() - 0.5) * 9;
      a.runBiasY = (Math.random() - 0.5) * 12;
    }
  }

  // Watchdog anti-bate-rebate: se a bola ficar numa área < 6.5 unidades por > 2.4s em open_play
  if (world.playMode === 'open_play') {
    if (dist(b.x, b.y, world.stuckAnchor.x, world.stuckAnchor.y) < 6.5) {
      world.stuckTimer += dt;
    } else {
      world.stuckAnchor = { x: b.x, y: b.y };
      world.stuckTimer = 0;
    }
  } else {
    world.stuckTimer = 0;
  }

  // ---------- Física e lógica da bola ----------
  const owner = getAgentById(world, b.ownerId);

  if (owner && !owner.sentOff && world.playMode === 'open_play') {
    // Se ficou travado em bate-rebate, força alívio/virada limpa!
    if (world.stuckTimer > 2.4) {
      clearOrSwitchPlay(world, owner);
    } else {
      const speedMag = Math.sqrt(owner.vx * owner.vx + owner.vy * owner.vy);
      const dirX = speedMag > 1 ? owner.vx / speedMag : owner.side === 'home' ? 1 : -1;
      const dirY = speedMag > 1 ? owner.vy / speedMag : 0;

      b.x = clamp(owner.x + dirX * 1.5, 2, 98);
      b.y = clamp(owner.y + dirY * 1.5, 2, 98);
      b.vx = owner.vx;
      b.vy = owner.vy;
      b.passTargetId = null;

      owner.decisionTimer -= dt;
      if (owner.decisionTimer <= 0) {
        const ownerMods = getTacticalMods(
          getLiveTeamStyle(world, owner.side),
          getEffectiveMentality(world, owner.side)
        );
        owner.decisionTimer = (0.28 + Math.random() * 0.34) / ownerMods.tempoFactor;
        ownerMakeDecision(world, owner);
      }

      // Duelo / dividida (GOLEIRO É INTOCÁVEL com a bola nas mãos! E respeita protectTimer)
      if (b.ownerId === owner.id && owner.protectTimer <= 0 && !owner.isGoalkeeper) {
        const isOwnerInBox =
          (owner.side === 'home' && owner.x > 84 && owner.y > 26 && owner.y < 74) ||
          (owner.side === 'away' && owner.x < 16 && owner.y > 26 && owner.y < 74);

        for (const opp of world.agents) {
          if (
            opp.side === owner.side ||
            opp.sentOff ||
            opp.touchCooldown > 0 ||
            opp.stumbleTimer > 0
          ) {
            continue;
          }
          if (dist(owner.x, owner.y, opp.x, opp.y) < 3.4) {
            const ownerShape = getFormationShapeMetrics(world, owner.side);
            const oppShape = getFormationShapeMetrics(world, opp.side);
            const ownerStyleNow = getLiveTeamStyle(world, owner.side);
            const oppStyleNow = getLiveTeamStyle(world, opp.side);
            const oppMods = getTacticalMods(
              oppStyleNow,
              getEffectiveMentality(world, opp.side)
            );
            // Vantagem tática de 5% no duelo: dá chance real de surpreender sem inverter a hierarquia de OVR
            const oppMatchupEdge = getTacticalMatchupEdge(oppStyleNow, ownerStyleNow);
            const oppTacticalMult = 1 + oppMatchupEdge * 0.05;
            const ownerTacticalMult = 1 - oppMatchupEdge * 0.05;
            // Cada disputa física desgasta ambos os jogadores (fundamental para cansar zagueiros e volantes!)
            opp.stamina = clamp(opp.stamina - 0.75, 12, 100);
            owner.stamina = clamp(owner.stamina - 0.55, 12, 100);

            // Defesa exposta (<3 defensores) perde força nos duelos; meio-campo vazio perde retenção!
            // Bloco baixo (Retranca/Contra-ataque) tem leve bônus defensivo no próprio terço; linha muito alta perde em transições!
            const oppDefMult =
              oppShape.defenseExposure === 2
                ? 0.42
                : oppShape.defenseExposure === 1
                ? 0.72
                : 1.0;
            const ownerDriMult = ownerShape.midfieldVoid ? 0.72 : 1.0;
            const lowBlockBonus =
              oppMods.lineHeight <= -8 && isOwnerInBox ? 1.12 : 1.0;
            const highLineRisk =
              oppMods.lineHeight >= 8 &&
              world.transitionSide === owner.side &&
              world.transitionTimer > 0
                ? 0.91
                : 1.0;
            const boxCautionMult = isOwnerInBox
              ? 0.94 * lowBlockBonus
              : (0.96 + (oppMods.tackleAggression - 1) * 0.25) * highLineRisk;
            const defPower = opp.def * 1.08 * oppDefMult * boxCautionMult * oppTacticalMult + Math.random() * 11.2;
            const driPower = owner.dri * 1.08 * ownerDriMult * ownerTacticalMult + Math.random() * 12.0;
            if (defPower > driPower) {
              // Dentro da área, chance de falta (pênalti) é realista (~13%), fora da área escala com agressividade tática
              const foulProb = isOwnerInBox
                ? clamp(0.135 * oppMods.tackleAggression, 0.1, 0.19)
                : clamp(0.26 * oppMods.tackleAggression, 0.18, 0.38);
              if (Math.random() < foulProb) {
                triggerFoul(world, opp, owner);
              } else {
                // Desarme limpo: quem perdeu fica desequilibrado e sem poder tocar por 1.15s!
                b.ownerId = opp.id;
                b.passTargetId = null;
                recordTouch(world, opp);
                owner.touchCooldown = 1.15;
                owner.stumbleTimer = 0.65;
                opp.protectTimer = 0.55;
                opp.decisionTimer = 0.24;
                // Empurrão suave afastando os dois para limpar espaço visual
                const dx = opp.x - owner.x;
                const dy = opp.y - owner.y;
                const d = Math.max(0.5, Math.sqrt(dx * dx + dy * dy));
                opp.x = clamp(opp.x + (dx / d) * 1.1, 4, 96);
                opp.y = clamp(opp.y + (dy / d) * 1.1, 5, 95);
              }
            } else {
              // Portador driblou o marcador! Marcador fica para trás brevemente
              opp.touchCooldown = 0.95;
              opp.stumbleTimer = 0.5;
              owner.protectTimer = 0.4;
            }
            break;
          }
        }
      }
    }
  } else if (world.playMode === 'open_play') {
    // Bola rolando / voando com atrito e curva
    if (b.aerialTimer > 0) {
      b.aerialTimer = Math.max(0, b.aerialTimer - dt);
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += b.curveY * dt;
    const friction = Math.pow(b.aerialTimer > 0 ? 0.68 : 0.46, dt);
    b.vx *= friction;
    b.vy *= friction;

    // BUG FIX #3: se um chute perder força antes do gol, vira bola viva (rebote disputável!)
    const ballSpeed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (b.isShot && ballSpeed < 14) {
      b.isShot = false;
      b.curveY = 0;
    }

    // 1. Checa GOL (linha de fundo entre traves y: 42..58)
    const inGoalMouth = b.y >= 42 && b.y <= 58;
    if ((b.x >= 99.5 || b.x <= 0.5) && inGoalMouth) {
      const scoringSide: TeamSide = b.x >= 99.5 ? 'home' : 'away';
      const scoringTeam = getTeamInput(world, scoringSide).team;
      const lastTouch = getAgentById(world, b.lastTouchId);
      // Um gol contra não deve atribuir o defensor ao clube adversário nas estatísticas.
      const ownGoal = lastTouch && lastTouch.side !== scoringSide;
      const scorer = ownGoal ? undefined : lastTouch;
      const isValidAssist =
        !ownGoal &&
        b.shotGoalType === 'open_play' &&
        b.prevTouchId &&
        b.prevTouchId !== b.lastTouchId &&
        b.prevTouchTeam === scoringSide;
      const assister = isValidAssist ? getAgentById(world, b.prevTouchId) : undefined;

      if (!b.shotCountedOnTarget) {
        st.stats[scoringSide].shotsOnTarget += 1;
        b.shotCountedOnTarget = true;
      }
      st.score[scoringSide] += 1;

      const labelPrefix =
        b.shotGoalType === 'penalty'
          ? 'GOL DE PÊNALTI!'
          : b.shotGoalType === 'free_kick'
          ? 'GOLAÇO DE FALTA!'
          : b.shotGoalType === 'olympic'
          ? 'GOL OLÍMPICO!!'
          : 'GOOOL!';

      pushEvent(world, {
        type: 'goal',
        goalType: b.shotGoalType,
        side: scoringSide,
        playerId: scorer?.id,
        playerName: scorer?.name ?? scoringTeam.shortName,
        assistPlayerId: assister?.id,
        assistPlayerName: assister?.name,
        text: ownGoal ? 'GOL CONTRA de ' + lastTouch.name + '! Gol do ' + scoringTeam.name + '!' : `${labelPrefix} ${scorer?.name ?? scoringTeam.name} marca para o ${scoringTeam.name}${
          assister ? ` (assistência de ${assister.name})` : ''
        }!`,
        pitchPosition: { x: clamp(b.x, 2, 98), y: 50 },
        isKeyEvent: true,
      });

      world.playMode = 'goal_celebration';
      world.setPieceSide = scoringSide === 'home' ? 'away' : 'home';
      world.setPieceTimer = 1.3;
      b.vx = 0;
      b.vy = 0;
      b.isShot = false;
      b.isCross = false;
      b.passTargetId = null;
      st.ballPosition = { x: clamp(b.x, 1, 99), y: 50 };
      return;
    }

    // 2. Defesa do goleiro em chutes (testada exatamente 1 vez quando o chute entra na pequena área!)
    if (b.isShot && !b.shotSaveChecked) {
      const defSide: TeamSide = b.vx > 0 ? 'away' : 'home';
      const attSide: TeamSide = defSide === 'home' ? 'away' : 'home';
      const gk = world.agents.find(
        (a) => a.side === defSide && a.isGoalkeeper && !a.sentOff
      );
      const nearGoalLine = defSide === 'away' ? b.x > 92 : b.x < 8;
      const gkDist = gk ? dist(b.x, b.y, gk.x, gk.y) : 99;
      if (gk && nearGoalLine && b.y >= 41.5 && b.y <= 58.5 && gkDist < 9.5) {
        b.shotSaveChecked = true;
        // Quanto mais perto do ângulo/longe do goleiro, mais difícil defender
        // Se for um jogador de linha improvisado no gol, cai drasticamente a chance de defesa!
        // Defesa exposta (<3 defensores) deixa o goleiro constantemente no 1v1!
        const defShape = getFormationShapeMetrics(world, defSide);
        const reachPenalty = clamp((gkDist - 2.6) * 0.036, 0, 0.21);
        const gkImprovisedPenalty = gk.isNaturalGoalkeeper ? 0 : 0.34;
        const exposedDefensePenalty =
          defShape.defenseExposure === 2
            ? 0.28
            : defShape.defenseExposure === 1
            ? 0.14
            : 0;
        const shooterForSave = getAgentById(world, b.lastTouchId);
        // Duelo direto (OVR goleiro vs finalizador) + Qualidade real da chance (xG: distância, ângulo, pressão)!
        const gkVsShooter = gk.ovr - (shooterForSave?.ovr ?? gk.ovr);
        // Chutes de longe (xG baixo ~0.15) têm ~76% de defesa; cara a cara na pequena área (xG ~0.82) têm ~40%!
        const baseSaveFromXg = clamp(0.84 - b.shotQuality * 0.54, 0.32, 0.84);
        const saveProb =
          b.shotGoalType === 'penalty'
            ? clamp(
                0.18 + gkVsShooter * 0.01 - gkImprovisedPenalty,
                0.08,
                0.34
              )
            : clamp(
                baseSaveFromXg +
                  gkVsShooter * 0.006 -
                  reachPenalty * 0.6 -
                  gkImprovisedPenalty -
                  exposedDefensePenalty,
                0.14,
                0.88
              );
        if (Math.random() < saveProb) {
          if (!b.shotCountedOnTarget) {
            st.stats[attSide].shotsOnTarget += 1;
            b.shotCountedOnTarget = true;
          }
          const shooter = getAgentById(world, b.lastTouchId);
          pushEvent(world, {
            type: b.shotGoalType === 'penalty' ? 'penalty_missed' : 'shot_saved',
            side: attSide,
            playerId: shooter?.id,
            playerName: shooter?.name,
            text:
              b.shotGoalType === 'penalty'
                ? `DEFENDEU O PÊNALTI! ${gk.name} busca a cobrança de ${shooter?.name ?? 'adversário'}!`
                : `GRANDE DEFESA! ${gk.name} segura o chute de ${shooter?.name ?? 'adversário'}!`,
            pitchPosition: { x: gk.x, y: gk.y },
            isKeyEvent: true,
          });
          b.isShot = false;
          b.isCross = false;
          b.passTargetId = null;

          if (Math.random() < 0.35) {
            world.playMode = 'corner';
            world.setPieceSide = attSide;
            const cornerX = attSide === 'home' ? 98.5 : 1.5;
            const cornerY = b.y < 50 ? 2 : 98;
            world.setPieceSpot = { x: cornerX, y: cornerY };
            b.x = cornerX;
            b.y = cornerY;
            b.vx = 0;
            b.vy = 0;
            world.setPieceTimer = 1.3;
            return;
          } else {
            b.ownerId = gk.id;
            recordTouch(world, gk);
            gk.protectTimer = 0.8;
            gk.decisionTimer = 0.6;
          }
        } else if (b.shotGoalType === 'penalty') {
          // Goleiro caiu para o canto errado no pênalti (feedback visual claro!)
          gk.y = b.y >= 50 ? 44 : 56;
        }
      }
    }

    // 3. Saiu pela linha de fundo fora do gol -> escanteio ou tiro de meta
    if (b.x <= 0.5 || b.x >= 99.5) {
      const wentRight = b.x >= 99.5;
      const defSide: TeamSide = wentRight ? 'away' : 'home';
      const attSide: TeamSide = wentRight ? 'home' : 'away';

      if (b.isShot && !b.shotCountedOnTarget) {
        const shooter = getAgentById(world, b.lastTouchId);
        pushEvent(world, {
          type: b.shotGoalType === 'penalty' ? 'penalty_missed' : 'shot_off_target',
          side: attSide,
          playerId: shooter?.id,
          playerName: shooter?.name,
          text:
            b.shotGoalType === 'penalty'
              ? `PÊNALTI PERDIDO! ${shooter?.name ?? 'O batedor'} manda para fora!`
              : `${shooter?.name ?? 'Finalização'} chuta para fora pela linha de fundo.`,
          pitchPosition: { x: clamp(b.x, 2, 98), y: clamp(b.y, 10, 90) },
          isKeyEvent: b.shotGoalType === 'penalty',
        });
      }

      b.isShot = false;
      b.isCross = false;
      b.passTargetId = null;

      if (b.lastTouchTeam === defSide) {
        world.playMode = 'corner';
        world.setPieceSide = attSide;
        const cornerX = attSide === 'home' ? 98.5 : 1.5;
        const cornerY = b.y < 50 ? 2 : 98;
        world.setPieceSpot = { x: cornerX, y: cornerY };
        b.x = cornerX;
        b.y = cornerY;
        b.vx = 0;
        b.vy = 0;
        world.setPieceTimer = 1.3;
      } else {
        const gk = world.agents.find(
          (a) => a.side === defSide && a.isGoalkeeper && !a.sentOff
        );
        if (gk) {
          b.x = gk.x;
          b.y = gk.y;
          b.vx = 0;
          b.vy = 0;
          b.ownerId = gk.id;
          recordTouch(world, gk);
          gk.protectTimer = 0.8;
          gk.decisionTimer = 0.55;
        }
      }
      return;
    }

    // 4. Saiu pela linha lateral -> cobrança de LATERAL real (elimina bola presa na linha!)
    if (b.y <= 0.8 || b.y >= 99.2) {
      const throwSide: TeamSide = b.lastTouchTeam === 'home' ? 'away' : 'home';
      world.playMode = 'throw_in';
      world.setPieceSide = throwSide;
      const spotX = clamp(b.x, 8, 92);
      const spotY = b.y <= 0.8 ? 1.5 : 98.5;
      world.setPieceSpot = { x: spotX, y: spotY };
      b.x = spotX;
      b.y = spotY;
      b.vx = 0;
      b.vy = 0;
      b.curveY = 0;
      b.isShot = false;
      b.isCross = false;
      b.passTargetId = null;
      world.setPieceTimer = 0.65;
      return;
    }

    // 5. Recepção / cabeceio / bloqueio / interceptação (sem viés de ordem home vs away!)
    // Enquanto a bola está no ar (chutão alto do goleiro), ninguém no chão intercepta no meio do caminho!
    let bestReceiver: Agent2D | null = null;
    let bestRecvScore = Infinity;

    for (const a of world.agents) {
      if (a.sentOff || a.touchCooldown > 0 || a.stumbleTimer > 0) continue;
      if (b.aerialTimer > 0 && !b.isShot) continue;

      // Chutes ao gol: goleiro NUNCA intercepta aqui (defesa já foi decidida exclusivamente na seção 2!)
      // e defensores podem travar chutes de bola rolando, mas nunca um pênalti no ar!
      if (b.isShot) {
        if (
          !a.isGoalkeeper &&
          b.shotGoalType !== 'penalty' &&
          a.side !== b.lastTouchTeam &&
          dist(a.x, a.y, b.x, b.y) < 1.55 &&
          Math.random() < 0.25
        ) {
          b.isShot = false;
          b.offsidePlayerIds = [];
          b.offsideLineAtPass = null;
          b.vx = -b.vx * 0.25 + (Math.random() - 0.5) * 14;
          b.vy = (Math.random() - 0.5) * 18;
          recordTouch(world, a);
          a.touchCooldown = 0.5;
        }
        continue;
      }

      const d = dist(a.x, a.y, b.x, b.y);
      if (d < 2.65) {
        // Pontuação justa: distância real + antecipação suave por OVR (zero viés de ordem!)
        const score =
          d -
          a.ovr * 0.025 -
          (a.id === b.passTargetId ? 0.25 : 0) +
          (Math.random() - 0.5) * 0.45;
        if (score < bestRecvScore) {
          bestRecvScore = score;
          bestReceiver = a;
        }
      }
    }

    if (bestReceiver) {
      const a = bestReceiver;
      // REGRA DO IMPEDIMENTO: jogador que estava irregular no passe participou do lance!
      if (b.offsidePlayerIds.includes(a.id)) {
        triggerOffside(world, a);
      } else {
        b.offsidePlayerIds = [];
        b.offsideLineAtPass = null;

        // Cabeceio / finalização de primeira em cruzamento na área
        const attProg = a.side === 'home' ? a.x : 100 - a.x;
        if (
          b.isCross &&
          a.side === b.lastTouchTeam &&
          !a.isGoalkeeper &&
          attProg > 79 &&
          a.y > 26 &&
          a.y < 74
        ) {
          recordTouch(world, a);
          world.state.stats[a.side].shots += 1;
          const goalX = a.side === 'home' ? 100 : 0;
          const distHeader = dist(a.x, a.y, goalX, 50);
          const nearestDef = Math.min(
            99,
            ...world.agents
              .filter((o) => o.side !== a.side && !o.sentOff && !o.isGoalkeeper)
              .map((o) => dist(a.x, a.y, o.x, o.y))
          );
          const headerXg = clamp(
            0.56 - distHeader * 0.012 - (nearestDef < 3.5 ? 0.14 : 0),
            0.22,
            0.64
          );
          const spread = clamp(24 - a.fin * 0.72, 9.5, 22);
          const targetY = 50 + (Math.random() - 0.5) * spread;
          kickBallTo(world, a, goalX, targetY, 52, {
            isShot: true,
            goalType: 'open_play',
            shotQuality: headerXg,
          });
        } else {
          b.ownerId = a.id;
          b.passTargetId = null;
          b.isShot = false;
          b.isCross = false;
          b.curveY = 0;
          recordTouch(world, a);
          // Proteção breve ao dominar (evita bate-rebate sem impedir marcação normal)
          a.protectTimer = 0.22;
          a.decisionTimer = a.isGoalkeeper ? 0.5 : 0.34 + Math.random() * 0.36;
        }
      }
    }
  }

  // ---------- IA DE MOVIMENTAÇÃO TÁTICA DOS 22 AGENTES ----------
  const homeMentalityNow = getEffectiveMentality(world, 'home');
  const awayMentalityNow = getEffectiveMentality(world, 'away');
  const homeMods = getTacticalMods(world.liveStyle.home, homeMentalityNow);
  const awayMods = getTacticalMods(world.liveStyle.away, awayMentalityNow);

  // A mesma passagem encontra a última linha e os três marcadores mais próximos.
  function scanSide(side: TeamSide) {
    let defenders = 0;
    let first: string | null = null, second: string | null = null, third: string | null = null;
    let d1 = Infinity, d2 = Infinity, d3 = Infinity;
    let last = side === 'home' ? Infinity : -Infinity;
    for (const a of world.agents) {
      if (a.side !== side || a.sentOff || a.isGoalkeeper) continue;
      if (isDefenderRole(a.position) || (side==='home' ? a.baseX : 100-a.baseX)<36) defenders++;
      last = side === 'home' ? Math.min(last, a.x) : Math.max(last, a.x);
      if (a.stumbleTimer > 0) continue;
      const dx = a.x - b.x, dy = a.y - b.y;
      const d = dx * dx + dy * dy;
      if (d >= d3) continue;
      if (d < d2) {
        third = second;
        d3 = d2;
        if (d < d1) {
          second = first;
          d2 = d1;
          first = a.id;
          d1 = d;
        } else {
          second = a.id;
          d2 = d;
        }
      } else {
        third = a.id;
        d3 = d;
      }
    }
    return { first, second, third, defenseExposure: defenseExposureFor(defenders), last: Number.isFinite(last) ? last : side === 'home' ? 22 : 78 };
  }

  const homeScan = scanSide('home');
  const awayScan = scanSide('away');
  const loose = !b.ownerId && world.playMode === 'open_play';
  const looseBallChaserHome = loose ? homeScan.first : null;
  const looseBallChaserAway = loose ? awayScan.first : null;
  const defPressers = b.lastTeam === 'home' ? awayScan : homeScan;

  // Linha coordenada de zagueiros — responde VISIVELMENTE à altura da linha (Retranca vs Pressão Alta!)
  const getBacklineX = (side: TeamSide): number => {
    const mods = side === 'home' ? homeMods : awayMods;
    const hasPoss = b.lastTeam === side;
    if (side === 'home') {
      const target = hasPoss
        ? clamp(24 + (b.x - 42) * 0.48 + mods.lineHeight * 0.95, 13, 62)
        : clamp(18 + (b.x - 32) * 0.44 + mods.lineHeight * 0.85, 10, 54);
      return Math.min(target, b.x - 4);
    } else {
      const target = hasPoss
        ? clamp(76 + (b.x - 58) * 0.48 - mods.lineHeight * 0.95, 38, 87)
        : clamp(82 + (b.x - 68) * 0.44 - mods.lineHeight * 0.85, 46, 90);
      return Math.max(target, b.x + 4);
    }
  };

  const homeLastDefX = homeScan.last;
  const awayLastDefX = awayScan.last;
  const homeBacklineX = getBacklineX('home');
  const awayBacklineX = getBacklineX('away');

  for (const a of world.agents) {
    if (a.sentOff) continue;

    let tx = a.baseX;
    let ty = a.baseY;
    let maxSpeed = 14.5;
    const agentMods = a.side === 'home' ? homeMods : awayMods;
    const agentMentality = a.side === 'home' ? homeMentalityNow : awayMentalityNow;

    if (isSetPiece) {
      const spTarget = getSetPieceTarget(world, a, setPieceTakerId);
      if (spTarget) {
        tx = spTarget.x;
        ty = spTarget.y;
        maxSpeed = 24;
      }
    } else if (a.isGoalkeeper) {
      const ownGoalX = a.side === 'home' ? 3.5 : 96.5;
      const distBallGoal = dist(b.x, b.y, ownGoalX, 50);
      const stepOut = clamp((30 - distBallGoal) * 0.16, 0, 5.5);
      tx = a.side === 'home' ? 4.2 + stepOut : 95.8 - stepOut;
      ty = clamp(50 + (b.y - 50) * 0.28, 39, 61);
      maxSpeed = 16.5;
    } else if (b.ownerId === a.id) {
      // Portador da bola conduz desviando dos marcadores à frente
      const attDir = a.side === 'home' ? 1 : -1;
      const inCounter = world.transitionSide === a.side && world.transitionTimer > 0;
      let moveX = attDir * (inCounter && agentMods.directRunBias > 4 ? 18 : 14);
      let moveY = (50 - a.y) * (agentMods.possessionPatience > 0.72 ? 0.14 : 0.25);

      if (isWingerRole(a.position) && Math.abs(a.y - 50) > 22) {
        moveY = a.y < 50 ? -2 : 2;
      }

      for (const opp of world.agents) {
        if (opp.side === a.side || opp.sentOff || opp.isGoalkeeper) continue;
        const dx=a.x-opp.x,dy=a.y-opp.y;
        const squared=dx*dx+dy*dy;
        if(squared>=121)continue;
        const d=Math.sqrt(squared);
        if (d < 11 && d > 0.1) {
          const awayX = dx / d;
          const awayY = dy / d;
          const force = ((11 - d) / 11) * 10;
          moveX += awayX * force * 0.45;
          moveY += awayY * force * 1.15;
        }
      }

      tx = clamp(a.x + moveX, 6, 94);
      ty = clamp(a.y + moveY, 6, 94);
      maxSpeed =
        (14.0 + (a.dri - 13) * 0.22) *
        (inCounter ? agentMods.counterBurst : 1.0);
    } else if (b.passTargetId === a.id && !b.isShot) {
      tx = clamp(b.x + b.vx * 0.18, 4, 96);
      ty = clamp(b.y + b.vy * 0.18, 4, 96);
      maxSpeed = 17.8;
    } else if (
      !b.ownerId &&
      !b.isShot &&
      (a.id === looseBallChaserHome || a.id === looseBallChaserAway)
    ) {
      tx = clamp(b.x + b.vx * 0.12, 4, 96);
      ty = clamp(b.y + b.vy * 0.12, 4, 96);
      maxSpeed = 17.5;
    } else {
      const hasPoss = b.lastTeam === a.side;
      const attDir = a.side === 'home' ? 1 : -1;
      const mods = agentMods;
      const ballProg = a.side === 'home' ? b.x : 100 - b.x;
      const myBacklineX = a.side === 'home' ? homeBacklineX : awayBacklineX;
      const inCounter = world.transitionSide === a.side && world.transitionTimer > 0;
      const inGegenpress =
        world.transitionSide !== null &&
        world.transitionSide !== a.side &&
        world.transitionTimer > 0 &&
        mods.pressIntensity >= 1.18;

      if (hasPoss) {
        const oppLastDef = a.side === 'home' ? awayLastDefX : homeLastDefX;

        if (a.position === 'ATA') {
          // Fica na mesma linha/ligeiramente atrás do último zagueiro para evitar impedimentos bobos
          const maxLegalX =
            a.side === 'home'
              ? Math.max(50, oppLastDef, b.x)
              : Math.min(50, oppLastDef, b.x);
          const timingDrift = a.runBiasX * 0.28;
          const stretch = inCounter ? 28 : 20 + Math.max(0, mods.directRunBias) * 0.7;
          const targetLineX =
            a.side === 'home'
              ? clamp(Math.min(b.x + stretch, maxLegalX - 1.0 + timingDrift), 50, 93)
              : clamp(Math.max(b.x - stretch, maxLegalX + 1.0 + timingDrift), 7, 50);
          // Respeita levemente o lado do atacante na formação (útil em 4-4-2 / 3-5-2 com 2 atacantes!)
          const formYBias = (a.baseY - 50) * 0.55;
          const cutY =
            50 + formYBias + (b.y < 50 ? 6 : -6) + a.runBiasY * 0.5;
          tx = targetLineX;
          ty = clamp(cutY, 22, 78);
          maxSpeed = 16.5 * (inCounter ? mods.counterBurst : 1.0);
        } else if (isWingerRole(a.position)) {
          const maxLegalX =
            a.side === 'home'
              ? Math.max(50, oppLastDef, b.x)
              : Math.min(50, oppLastDef, b.x);
          const timingDrift = a.runBiasX * 0.25;
          const isTopWing = a.baseY < 50;
          const ballOnMySide = (isTopWing && b.y < 50) || (!isTopWing && b.y >= 50);
          const stretch = inCounter ? 26 : 18 + Math.max(0, mods.directRunBias) * 0.6;
          if (ballOnMySide) {
            tx =
              a.side === 'home'
                ? clamp(Math.min(b.x + stretch, maxLegalX - 1.0 + timingDrift), 18, 93)
                : clamp(Math.max(b.x - stretch, maxLegalX + 1.0 + timingDrift), 7, 82);
            ty = isTopWing
              ? clamp(12 + a.runBiasY * 0.4, 6, 26)
              : clamp(88 + a.runBiasY * 0.4, 74, 94);
          } else {
            tx =
              a.side === 'home'
                ? clamp(Math.min(b.x + stretch - 2, maxLegalX - 1.1 + timingDrift), 16, 92)
                : clamp(Math.max(b.x - stretch + 2, maxLegalX + 1.1 + timingDrift), 8, 84);
            ty = isTopWing ? 36 + a.runBiasY * 0.4 : 64 + a.runBiasY * 0.4;
          }
          maxSpeed = 16.5 * (inCounter ? mods.counterBurst : 1.0);
        } else if (isMidfielderRole(a.position)) {
          if (a.position === 'VOL') {
            // Em Posse de bola oferece apoio curto; em Retranca/Contra-ataque protege a entrada da área
            const volOffset = mods.possessionPatience > 0.72 ? -10 : -15;
            tx = clamp(b.x + attDir * volOffset + mods.lineHeight * attDir * 0.35, 16, 84);
            ty = clamp(a.baseY * 0.4 + (50 + (b.y - 50) * 0.45) * 0.6 + a.runBiasY * 0.3, 20, 80);
          } else if (a.position === 'MEI') {
            const meiPush = agentMentality === 'Tudo ou Nada' ? 18 : 12;
            tx = clamp(b.x + attDir * meiPush + a.runBiasX * 0.5, 22, 90);
            ty = clamp(50 + (50 - b.y) * 0.35 + a.runBiasY * 0.6, 20, 80);
          } else {
            // MC: em Posse cria triângulos próximos à bola; em Tudo ou Nada infiltra na área
            const mcPush =
              agentMentality === 'Tudo ou Nada'
                ? 14
                : mods.possessionPatience > 0.72
                ? 2
                : 6;
            tx = clamp(b.x + attDir * mcPush + a.runBiasX * 0.5, 20, 88);
            ty = clamp(
              a.baseY + (b.y - a.baseY) * 0.35 + (b.y < 50 ? 10 : -10),
              16,
              84
            );
          }
          maxSpeed = 15.2 * (inCounter && a.position !== 'VOL' ? 1.08 : 1.0);
        } else if (isFullbackRole(a.position)) {
          const isTopFb = a.baseY < 50;
          const ballOnMySide = (isTopFb && b.y < 50) || (!isTopFb && b.y >= 50);
          // Laterais só passam da linha da bola conforme `fullbackOverlap` do estilo tático!
          const overlapThreshold = 68 - mods.fullbackOverlap * 38;
          if (ballOnMySide && ballProg > overlapThreshold && mods.fullbackOverlap >= 0.4) {
            tx = clamp(b.x + attDir * (6 + mods.fullbackOverlap * 7), 22, 90);
            ty = isTopFb ? 9 : 91;
          } else {
            tx = clamp(myBacklineX + attDir * (3 + mods.fullbackOverlap * 5), 14, 86);
            ty = isTopFb ? 22 : 78;
          }
          maxSpeed = 15.8;
        } else {
          // Zagueiros: mantêm linha coordenada; no Tudo ou Nada um zagueiro sobe pra área nos minutos finais!
          const pushCbIntoBox =
            agentMentality === 'Tudo ou Nada' &&
            ballProg > 68 &&
            a.baseY < 50;
          if (pushCbIntoBox) {
            tx = a.side === 'home' ? 88 : 12;
            ty = 46;
            maxSpeed = 15.0;
          } else {
            tx = clamp(myBacklineX, 11, 89);
            ty = clamp(a.baseY + (b.y - 50) * 0.24, 22, 78);
            maxSpeed = 14.0;
          }
        }
      } else {
        const isFirstPresser = a.id === defPressers.first;
        const isSecondPresser = a.id === defPressers.second;
        const isThirdPresser = a.id === defPressers.third;
        const ownGoalX = a.side === 'home' ? 0 : 100;
        // Distância da bola até o próprio gol (0 = nosso gol, 100 = gol adversário)
        const ballDistFromOwnGoal = a.side === 'home' ? b.x : 100 - b.x;
        // O time só dispara a pressão total quando a bola entra na sua zona de gatilho (`pressTriggerX`)!
        const inPressZone = ballDistFromOwnGoal <= mods.pressTriggerX || inGegenpress;

        if (isFirstPresser && inPressZone) {
          // Respeita o goleiro quando ele está com a bola nas mãos (não invade a pequena área!)
          if (owner?.isGoalkeeper) {
            tx = a.side === 'home' ? clamp(b.x - 16, 18, 78) : clamp(b.x + 16, 22, 82);
            ty = clamp(50 + (a.baseY - 50) * 0.4, 24, 76);
            maxSpeed = 13.5;
          } else {
            const goalDx = ownGoalX - b.x;
            const goalDy = 50 - b.y;
            const gd = Math.max(1, Math.sqrt(goalDx * goalDx + goalDy * goalDy));
            tx = clamp(b.x + (goalDx / gd) * 1.1, 6, 94);
            ty = clamp(b.y + (goalDy / gd) * 1.1, 6, 94);
            maxSpeed = 16.8 * mods.pressIntensity * (inGegenpress ? 1.1 : 1.0);
          }
        } else if (isSecondPresser && inPressZone && mods.numPressers >= 2) {
          const goalDx = ownGoalX - b.x;
          const goalDy = 50 - b.y;
          const gd = Math.max(1, Math.sqrt(goalDx * goalDx + goalDy * goalDy));
          const pressOffset = mods.numPressers === 3 ? 5.5 : 8.5;
          tx = clamp(b.x + (goalDx / gd) * pressOffset, 8, 92);
          ty = clamp(b.y + (goalDy / gd) * pressOffset + (a.baseY < 50 ? -4 : 4), 8, 92);
          maxSpeed = 15.8 * clamp(mods.pressIntensity, 0.9, 1.2);
        } else if (isThirdPresser && inPressZone && mods.numPressers >= 3 && !isCenterBackRole(a.position)) {
          // 3º marcador fecha linha de passe próxima na Pressão Alta / Tudo ou Nada!
          const goalDx = ownGoalX - b.x;
          const goalDy = 50 - b.y;
          const gd = Math.max(1, Math.sqrt(goalDx * goalDx + goalDy * goalDy));
          tx = clamp(b.x + (goalDx / gd) * 11, 8, 92);
          ty = clamp(b.y + (a.baseY < 50 ? -9 : 9), 8, 92);
          maxSpeed = 15.8;
        } else if (isDefenderRole(a.position) && ballProg < 48) {
          // Marcação ativa na área / último terço
          let closestAtt: Agent2D | undefined;
          let closestSquared = 20 * 20;
          for (const o of world.agents) {
            if (o.side === a.side || o.sentOff || o.isGoalkeeper) continue;
            if (a.side === 'home' ? o.x >= 48 : o.x <= 52) continue;
            const dx = o.x - a.x, dy = o.y - a.y;
            const squared = dx * dx + dy * dy;
            if (squared < closestSquared) {
              closestAtt = o;
              closestSquared = squared;
            }
          }
          if (closestAtt) {
            const goalDx = ownGoalX - closestAtt.x;
            const goalDy = 50 - closestAtt.y;
            const gd = Math.max(1, Math.sqrt(goalDx * goalDx + goalDy * goalDy));
            tx = clamp(closestAtt.x + (goalDx / gd) * 2.6, 8, 92);
            ty = clamp(closestAtt.y + (goalDy / gd) * 2.6, 8, 92);
            maxSpeed = 15.8;
          } else {
            tx = clamp(myBacklineX, 10, 90);
            ty = clamp(a.baseY + (b.y - 50) * 0.35, 10, 90);
            maxSpeed = 14.5;
          }
        } else if (isCenterBackRole(a.position)) {
          // Linha de zaga alinhada
          tx = clamp(myBacklineX, 10, 90);
          ty = clamp(a.baseY + (b.y - 50) * 0.32, 20, 80);
          maxSpeed = 14.4;
        } else if (a.position === 'ATA') {
          // Em Contra-ataque o centroavante fica "espetado" pronto para disparar nas costas!
          const stayHigh = mods.counterBurst >= 1.14 ? 32 : 24;
          tx =
            a.side === 'home'
              ? clamp(b.x + stayHigh, 44, 74)
              : clamp(b.x - stayHigh, 26, 56);
          ty = clamp(50 + (50 - b.y) * 0.25 + a.runBiasY * 0.3, 25, 75);
          maxSpeed = 13.8;
        } else {
          // Bloco compacto respeitando a altura da linha (`lineHeight`) e a formação base (`baseX/baseY`)
          const shiftX = (b.x - 50) * 0.48 + mods.lineHeight * attDir * 0.78 - attDir * 7;
          const compactY = a.baseY + (b.y - a.baseY) * 0.4;
          tx = clamp(a.baseX + shiftX, 10, 90);
          ty = clamp(compactY, 10, 90);
          maxSpeed = 14.8;
        }
      }
    }

    // Jogador que acabou de perder dividida fica brevemente mais lento
    if (a.stumbleTimer > 0) {
      maxSpeed *= 0.45;
    }
    // Punição de agilidade/posicionamento quando fora de posição
    if (a.fitLevel === 'critical') {
      maxSpeed *= 0.82;
    } else if (a.fitLevel === 'out_of_position') {
      maxSpeed *= 0.93;
    }

    // Dreno de stamina realista: inclui esforço basal de jogo (marcação, cobertura, deslocamento)
    // + sprints, atributo FIS, posição e intensidade do estilo + mentalidade ao vivo!
    if (world.playMode === 'open_play') {
      const currentSpeed = Math.sqrt(a.vx * a.vx + a.vy * a.vy);
      const speedRatio = clamp(currentSpeed / 16.5, 0, 1.2);
      const baseExertion = a.isGoalkeeper ? 0.08 : 0.44;
      const moveEffort =
        speedRatio > 0.65
          ? 0.3 + speedRatio * speedRatio * 0.62
          : speedRatio * 0.38;
      const totalEffort = baseExertion + moveEffort;

      // Diferença forte por atributo FIS (FIS 10 cansa bem mais rápido que FIS 18)
      const fisFactor = clamp(1.56 - a.baseFis * 0.048, 0.66, 1.34);

      // Diferença realista por papel tático (zagueiros agora cansam de verdade ao longo dos 90'!)
      let roleFactor = 1.0;
      if (a.isGoalkeeper) {
        roleFactor = 0.65;
      } else if (isCenterBackRole(a.position)) {
        roleFactor = 0.86;
      } else if (a.position === 'ATA') {
        roleFactor = 0.94;
      } else if (a.position === 'MEI') {
        roleFactor = 1.02;
      } else if (isFullbackRole(a.position) || isWingerRole(a.position)) {
        roleFactor = 1.18;
      } else if (a.position === 'MC' || a.position === 'VOL') {
        roleFactor = 1.12;
      }

      // Combina estilo tático + mentalidade ao vivo (Pressão Alta / Tudo ou Nada desgastam muito mais!)
      const styleFactor = agentMods.staminaFactor;

      // Conduzir a bola drena energia extra
      const actionBonus = b.ownerId === a.id ? 1.22 : 1.0;

      const drain =
        0.42 * totalEffort * fisFactor * roleFactor * styleFactor * actionBonus * dt;
      a.stamina = clamp(a.stamina - drain, 12, 100);
    }

    // Fadiga reduz velocidade abaixo de 55% de stamina
    if (a.stamina < 55) {
      const fatiguePenalty = ((55 - a.stamina) / 43) * 0.25;
      maxSpeed *= 1 - clamp(fatiguePenalty, 0, 0.25);
    }

    // Adversário acelera em contra-ataques livres quando o oponente tem defesa exposta (<3 defensores)
    // ou quando o oponente joga com linha alta (Pressão Alta / Tudo ou Nada)!
    const oppShapeNow = a.side === 'home' ? awayScan : homeScan;
    const oppModsNow = a.side === 'home' ? awayMods : homeMods;
    if (b.lastTeam === a.side && !a.isGoalkeeper) {
      if (oppShapeNow.defenseExposure > 0) {
        maxSpeed *= oppShapeNow.defenseExposure === 2 ? 1.24 : 1.12;
      } else if (oppModsNow.lineHeight >= 8 && (isForwardRole(a.position) || a.position === 'MEI')) {
        maxSpeed *= oppModsNow.lineHeight >= 14 ? 1.09 : 1.045;
      }
    }

    const dx = tx - a.x;
    const dy = ty - a.y;
    const d = Math.sqrt(dx * dx + dy * dy);

    if (d > 0.35) {
      const speed = Math.min(maxSpeed, d * 2.8);
      const desiredVx = (dx / d) * speed;
      const desiredVy = (dy / d) * speed;
      a.vx += (desiredVx - a.vx) * clamp(dt * 7.5, 0, 1);
      a.vy += (desiredVy - a.vy) * clamp(dt * 7.5, 0, 1);
    } else {
      a.vx *= 0.8;
      a.vy *= 0.8;
    }

    a.x = clamp(a.x + a.vx * dt, 3, 97);
    a.y = clamp(a.y + a.vy * dt, 4, 96);
  }

  // Separação suave (coerente com raio de dividida para nunca causar ping-pong)
  for (let i = 0; i < world.agents.length; i += 1) {
    const a = world.agents[i];
    if (a.sentOff) continue;
    for (let j = i + 1; j < world.agents.length; j += 1) {
      const c = world.agents[j];
      if (c.sentOff) continue;
      const dx = a.x - c.x;
      // Fora do maior raio possível não há contato, mesmo no mesmo time.
      if (dx >= 4.5 || dx <= -4.5) continue;
      const dy = a.y - c.y;
      const minSep = a.side === c.side ? 4.5 : 2.2;
      const squared = dx * dx + dy * dy;
      if (squared > 0.0001 && squared < minSep * minSep) {
        const d = Math.sqrt(squared);
        const push = (minSep - d) * 0.26;
        const nx = dx / d;
        const ny = dy / d;
        a.x = clamp(a.x + nx * push, 3, 97);
        a.y = clamp(a.y + ny * push, 4, 96);
        c.x = clamp(c.x - nx * push, 3, 97);
        c.y = clamp(c.y - ny * push, 4, 96);
      }
    }
  }

  st.ballPosition = { x: b.x, y: b.y };

  // No calendário os dois clubes delegam os ajustes do segundo tempo.
  if (world.playMode === 'open_play' && st.phase === 'second_half') {
    maybeAdaptAiStyle(world);
    if (world.autoSubUser || world.userSide !== 'home') maybeRunAutoSubs(world, 'home');
    if (world.autoSubUser || world.userSide !== 'away') maybeRunAutoSubs(world, 'away');
  }

  // Chance muito rara de lesão muscular em corrida no jogo aberto (~0.2 por partida)
  if (
    world.playMode === 'open_play' &&
    !world.pendingInterruption &&
    Math.random() < 0.0018 * dt
  ) {
    const candidates = world.agents.filter(
      (a) => !a.sentOff && !a.injured && !a.isGoalkeeper
    );
    if (candidates.length > 0) {
      const victim = candidates[Math.floor(Math.random() * candidates.length)];
      triggerInjury(world, victim);
    }
  }
}

// ---------- Sistema oficial de substituições e lesões ----------

/**
 * Regra real FIFA/Brasileirão:
 * - Até 5 substituições por partida
 * - Em até 3 paradas com bola rolando (intervalo e pré-jogo NÃO consomem parada!)
 */
export function canMakeSubstitution(world: Sim2DWorld, side: TeamSide): boolean {
  const tracker = world.subs[side];
  if (tracker.used >= tracker.max) return false;
  if (tracker.bench.length === 0) return false;
  const isFreeWindow =
    world.state.phase === 'half_time' || world.state.phase === 'pre_match';
  if (!isFreeWindow && tracker.windowsUsed >= tracker.maxWindows) return false;
  return true;
}

export function applySubstitutions2D(
  world: Sim2DWorld,
  side: TeamSide,
  changes: { outPlayerId: string; inPlayerId: string }[],
  swaps?: { idA: string; idB: string }[],
  slots?: LiveSlot[]
): { ok: boolean; error?: string } {
  const tracker = world.subs[side];
  const isFreeWindow =
    world.state.phase === 'half_time' || world.state.phase === 'pre_match';

  if (changes.length > 0) {
    if (tracker.used + changes.length > tracker.max) {
      return { ok: false, error: 'Limite máximo de 5 substituições atingido.' };
    }
    if (!isFreeWindow && tracker.windowsUsed >= tracker.maxWindows) {
      return { ok: false, error: 'Limite de 3 paradas de substituição atingido.' };
    }
  }

  // Valida o plano inteiro antes de alterar posições ou consumir uma parada.
  if (slots) {
    if (side !== world.userSide ||
        new Set(changes.map(c => c.outPlayerId)).size !== changes.length ||
        new Set(changes.map(c => c.inPlayerId)).size !== changes.length ||
        changes.some(c => !slots.some(s => s.player.id === c.outPlayerId) ||
          !tracker.bench.some(p => p.id === c.inPlayerId)) ||
        !applyLiveSlots(world, slots)) {
      return { ok: false, error: 'Confira a escalação e as trocas selecionadas.' };
    }
  }
  const teamShort = getTeamInput(world, side).team.shortName;

  for (const ch of changes) {
    const outIdx = world.agents.findIndex(
      (a) => a.id === ch.outPlayerId && a.side === side && !a.sentOff
    );
    const inIdx = tracker.bench.findIndex((p) => p.id === ch.inPlayerId);
    if (outIdx === -1 || inIdx === -1) continue;

    const outAgent = world.agents[outIdx];
    const inPlayer = tracker.bench[inIdx];

    const naturalPositions =
      inPlayer.positions && inPlayer.positions.length > 0
        ? inPlayer.positions
        : [inPlayer.position];
    const isNaturalGk = Boolean(
      inPlayer.isGoalkeeper || naturalPositions.includes('GOL')
    );
    const baseFin = getStat(inPlayer, 'fin');
    const basePas = getStat(inPlayer, 'pas');
    const baseDri = getStat(inPlayer, 'dri');
    const baseFis = getStat(inPlayer, 'fis');
    const baseDef = getStat(inPlayer, 'def');

    // Reserva entra herdando a posição tática e coordenadas do jogador que saiu
    const newAgent: Agent2D = {
      id: inPlayer.id,
      number: inPlayer.number,
      name: inPlayer.name,
      side,
      position: outAgent.position,
      isGoalkeeper: outAgent.position === 'GOL',
      naturalPositions,
      isNaturalGoalkeeper: isNaturalGk,
      fitLevel: 'natural',
      fitMultiplier: 1.0,
      teamMultiplier: outAgent.teamMultiplier,
      baseOvr: inPlayer.ovr,
      baseFin,
      basePas,
      baseDri,
      baseFis,
      baseDef,
      ovr: inPlayer.ovr,
      fin: baseFin,
      pas: basePas,
      dri: baseDri,
      fis: baseFis,
      def: baseDef,
      x: outAgent.x,
      y: outAgent.y,
      vx: 0,
      vy: 0,
      baseX: outAgent.baseX,
      baseY: outAgent.baseY,
      sentOff: false,
      injured: false,
      stamina: clamp(world.initialCondition[inPlayer.id] ?? 100, 35, 100),
      yellowCards: 0,
      decisionTimer: 0.35,
      touchCooldown: 0,
      protectTimer: 0,
      stumbleTimer: 0,
      receivedFromId: null,
      runBiasX: 0,
      runBiasY: 0,
      runBiasTimer: 2.0,
    };
    applyPositionFitToAgent(newAgent);

    const played = world.state.participants?.[side];
    if (world.state.phase === 'pre_match' && played) {
      const index = played.findIndex(p => p.id === outAgent.id);
      if (index >= 0) played[index] = newAgent;
    } else {
      world.substituted.push(outAgent);
      played?.push(newAgent);
    }
    world.agents[outIdx] = newAgent;
    if (world.ball.ownerId === outAgent.id) {
      world.ball.ownerId = newAgent.id;
    }

    tracker.bench.splice(inIdx, 1);
    tracker.subbedOutIds.push(outAgent.id);
    tracker.used += 1;

    pushEvent(world, {
      type: 'substitution',
      outgoingId:outAgent.id,
      side,
      playerId: newAgent.id,
      playerName: newAgent.name,
      text: `Substituição (${teamShort}): entra ${newAgent.name} (#${newAgent.number}), sai ${outAgent.name}.`,
      pitchPosition: { x: newAgent.x, y: newAgent.y },
      isKeyEvent: true,
    });
  }

  if (changes.length > 0 && !isFreeWindow) {
    tracker.windowsUsed += 1;
  }

  // Trocas de posição tática entre jogadores em campo (útil após expulsão!)
  if (swaps && swaps.length > 0) {
    for (const sw of swaps) {
      const a = world.agents.find((x) => x.id === sw.idA && x.side === side);
      const c = world.agents.find((x) => x.id === sw.idB && x.side === side);
      if (!a || !c) continue;
      const tmpBaseX = a.baseX;
      const tmpBaseY = a.baseY;
      const tmpPos = a.position;
      const tmpGk = a.isGoalkeeper;
      a.baseX = c.baseX;
      a.baseY = c.baseY;
      a.position = c.position;
      a.isGoalkeeper = c.isGoalkeeper;
      c.baseX = tmpBaseX;
      c.baseY = tmpBaseY;
      c.position = tmpPos;
      c.isGoalkeeper = tmpGk;
      applyPositionFitToAgent(a);
      applyPositionFitToAgent(c);
    }
  }

  const interruption = world.pendingInterruption;
  if (interruption?.type === 'injury' && interruption.side === side) {
    dismissInjuryWithoutSub(world, side, interruption.playerId);
  } else if (interruption?.side === side) {
    world.pendingInterruption = null;
  }
  return { ok: true };
}

/** Caso um jogador lesione e o time não tenha mais substituições/paradas, sai de campo */
export function dismissInjuryWithoutSub(
  world: Sim2DWorld,
  side: TeamSide,
  playerId: string
): void {
  const agent = world.agents.find((a) => a.id === playerId && a.side === side);
  if (agent && agent.injured) {
    agent.sentOff = true;
    if (world.ball.ownerId === agent.id) {
      world.ball.ownerId = null;
    }
  }
  world.pendingInterruption = null;
}

function triggerInjury(world: Sim2DWorld, victim: Agent2D): void {
  const side = victim.side;
  const teamShort = getTeamInput(world, side).team.shortName;
  victim.injured = true;
  world.subs[side].injuredIds.push(victim.id);

  pushEvent(world, {
    type: 'injury',
    side,
    playerId: victim.id,
    playerName: victim.name,
    text: `LESÃO! ${victim.name} (${teamShort}) cai sentindo e não consegue continuar na partida!`,
    pitchPosition: { x: victim.x, y: victim.y },
    isKeyEvent: true,
  });

  if (!world.autoSubUser && side === world.userSide) {
    world.pendingInterruption = {
      type: 'injury',
      side,
      playerId: victim.id,
      playerName: victim.name,
    };
  } else {
    // IA adversária substitui automaticamente o lesionado
    if (canMakeSubstitution(world, side)) {
      const bench = world.subs[side].bench;
      const bestSub =
        bench.find((p) => p.position === victim.position) ??
        bench.find((p) => !p.isGoalkeeper) ??
        bench[0];
      if (bestSub) {
        applySubstitutions2D(world, side, [
          { outPlayerId: victim.id, inPlayerId: bestSub.id },
        ]);
        return;
      }
    }
    dismissInjuryWithoutSub(world, side, victim.id);
  }
}

export interface PlayerMatchRating {
  playerId: string;
  name: string;
  number: number;
  position: string;
  side: TeamSide;
  rating: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCard: boolean;
}

/**
 * Calcula notas pós-jogo (3.5 a 10.0) de todos os jogadores e elege o Craque da Partida (MOTM).
 */
export function computeMatchRatings(world: Sim2DWorld): {
  ratings: PlayerMatchRating[];
  motm: PlayerMatchRating | null;
} {
  const { events, score } = world.state;
  const ratings: PlayerMatchRating[] = [...world.agents, ...world.substituted].map((a) => {
    let rating = 6.2 + (a.ovr - 78) * 0.025;
    let goals = 0;
    let assists = 0;
    let yellowCards = a.yellowCards;
    const redCard = a.sentOff && !a.injured;

    for (const ev of events) {
      if (ev.type === 'goal') {
        if (ev.playerId === a.id) {
          goals += 1;
          rating += ev.goalType === 'olympic' ? 1.8 : 1.25;
        }
        if (ev.assistPlayerId === a.id) {
          assists += 1;
          rating += 0.75;
        }
      } else if (ev.type === 'shot_saved' && a.isGoalkeeper && ev.side !== a.side) {
        rating += 0.35;
      } else if (ev.type === 'penalty_missed' && a.isGoalkeeper && ev.side !== a.side) {
        rating += 0.9;
      }
    }

    if (yellowCards > 0) rating -= 0.45 * yellowCards;
    if (redCard) rating -= 1.6;

    const myScore = a.side === 'home' ? score.home : score.away;
    const oppScore = a.side === 'home' ? score.away : score.home;
    if (myScore > oppScore) rating += 0.35;
    else if (myScore < oppScore) rating -= 0.25;

    if (oppScore === 0 && (a.isGoalkeeper || isDefenderRole(a.position))) {
      rating += 0.55;
    }

    const clamped = Math.round(clamp(rating, 3.5, 10.0) * 10) / 10;
    return {
      playerId: a.id,
      name: a.name,
      number: a.number,
      position: a.position,
      side: a.side,
      rating: clamped,
      goals,
      assists,
      yellowCards,
      redCard,
    };
  });

  ratings.sort((x, y) => y.rating - x.rating);
  return {
    ratings,
    motm: ratings[0] ?? null,
  };
}

/** Extrai a stamina final de TODOS os 22 atletas em campo (usuário + adversário) ao apito final */
export function extractHomeFinalStamina(
  world: Sim2DWorld
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of [...world.agents, ...world.substituted]) {
    out[a.id] = Math.round(a.stamina);
  }
  return out;
}

// Reavalia a cada 12 minutos, sem alternar a cada lance.
function maybeAdaptAiStyle(world: Sim2DWorld): void {
  const min = world.state.minute;
  if (min < world.nextReviewMinute) return;
  world.nextReviewMinute = min + 12;
  // As duas decisões usam os estilos do início da revisão.
  const { home, away } = world.liveStyle;
  if (world.autoTactics || world.userSide !== 'home') adaptStyle(world, 'home', away);
  if (world.autoTactics || world.userSide !== 'away') adaptStyle(world, 'away', home);
}

function adaptStyle(world: Sim2DWorld, aiSide: TeamSide, rivalStyle: TacticalStyle) {
  const min = world.state.minute;
  const opponent = aiSide === 'home' ? 'away' : 'home';
  const aiStyle = getLiveTeamStyle(world, aiSide);
  const margin = world.state.score[aiSide] - world.state.score[opponent];
  const stats = world.state.stats[aiSide];
  const rival = world.state.stats[opponent];
  const tired = world.agents.filter(a =>
    a.side === aiSide && !a.sentOff && !a.isGoalkeeper && a.stamina < 55
  ).length;
  const shortHanded = stats.redCards > rival.redCards;
  const losingMidfield = stats.possessionPct < 43 && stats.shotsOnTarget < rival.shotsOnTarget;
  let nextStyle = aiStyle;
  if ((shortHanded && margin >= 0) || (margin > 0 && min >= 78)) {
    nextStyle = losingMidfield || shortHanded ? 'Contra-ataque' : 'Posse de bola';
  } else if (margin < 0 && min >= 66) {
    nextStyle = tired >= 4 || shortHanded ? 'Contra-ataque' : 'Pressão alta';
  } else if (tired >= 4 && aiStyle === 'Pressão alta') {
    nextStyle = 'Posse de bola';
  } else if (margin <= 0 && (losingMidfield || getTacticalMatchupEdge(aiStyle, rivalStyle) < 0)) {
    nextStyle = getCounterStyleFor(rivalStyle);
  }

  if (nextStyle === aiStyle) return;
  world.liveStyle[aiSide] = nextStyle;
  const aiTeam = getTeamInput(world, aiSide).team;
  pushEvent(world, {
    type: 'tactical_change',
    side: aiSide,
    text: `Ajuste tático (${aiTeam.shortName}): treinador altera o estilo para ${nextStyle}.`,
    pitchPosition: { x: 50, y: 50 },
    isKeyEvent: false,
  });
}

/**
 * Substituições táticas e físicas automáticas (respeitando 5 trocas / 3 paradas):
 * entra perna nova entre 58' e 85' nos jogadores cansados ou amarelados!
 */
function maybeRunAutoSubs(world: Sim2DWorld, side: TeamSide): void {
  const min = world.state.minute;
  if (min < 58 || min > 85) return;
  if (min < world.aiLastSubMin[side] + 8) return;
  if (!canMakeSubstitution(world, side)) return;

  world.aiLastSubMin[side] = min;
  const tracker = world.subs[side];
  const remainingSubs = tracker.max - tracker.used;
  const remainingWindows = tracker.maxWindows - tracker.windowsUsed;
  if (remainingSubs <= 0 || remainingWindows <= 0 || tracker.bench.length === 0) return;

  const myScore = side === 'home' ? world.state.score.home : world.state.score.away;
  const oppScore = side === 'home' ? world.state.score.away : world.state.score.home;
  const isLosing = myScore < oppScore;
  const isDefendingLead = myScore > oppScore && min >= 74;

  // Seleciona candidatos a sair (prioriza baixa stamina e cartão amarelo)
  const outfield = world.agents
    .filter((a) => a.side === side && !a.sentOff && !a.injured && !a.isGoalkeeper)
    .map((a) => {
      const fatigueScore = (100 - a.stamina) + (a.yellowCards > 0 ? 14 : 0);
      return { agent: a, fatigueScore };
    })
    .filter((x) => x.agent.stamina < 68 || (x.agent.yellowCards > 0 && x.agent.stamina < 76) || (isLosing && min >= 70 && x.agent.stamina < 74))
    .sort((x, y) => y.fatigueScore - x.fatigueScore);

  if (outfield.length === 0) return;

  const maxBatch = Math.min(remainingSubs, remainingWindows === 1 ? remainingSubs : 2);
  const usedBenchIds = new Set<string>();
  const changes: { outPlayerId: string; inPlayerId: string }[] = [];

  for (const { agent } of outfield) {
    if (changes.length >= maxBatch) break;
    let bestBench: Player | null = null;
    let bestScore = -999;

    for (const bp of tracker.bench) {
      if (usedBenchIds.has(bp.id) || bp.isGoalkeeper) continue;
      const eff = getEffectiveOvrForPosition(bp, agent.position);
      if (eff.fit.level === 'critical') continue;
      const freshness = world.initialCondition[bp.id] ?? 100;
      if (freshness < agent.stamina + 5 && agent.yellowCards === 0) continue;
      let sc = eff.effectiveOvr - (100 - freshness) * 0.25;
      if (eff.fit.level === 'natural') sc += 5;
      if (isLosing && (bp.position === 'ATA' || bp.position === 'PE' || bp.position === 'PD' || bp.position === 'MEI')) {
        sc += 3;
      } else if (isDefendingLead && (bp.position === 'ZAG' || bp.position === 'VOL' || bp.position === 'LE' || bp.position === 'LD')) {
        sc += 3;
      }
      // Só substitui se o reserva fresco realmente compensar o titular cansado
      if (sc > bestScore && sc >= agent.baseOvr - 8) {
        bestScore = sc;
        bestBench = bp;
      }
    }

    if (bestBench) {
      usedBenchIds.add(bestBench.id);
      changes.push({ outPlayerId: agent.id, inPlayerId: bestBench.id });
    }
  }

  if (changes.length > 0) {
    applySubstitutions2D(world, side, changes);
  }
}

export function fastForwardSim2D(world: Sim2DWorld): void {
  finishTask(fastForwardSteps(world));
}

export function* fastForwardSteps(world:Sim2DWorld):SimulationTask<void>{
  world.autoTactics = world.state.phase === 'pre_match' &&
    world.homeMentality === getInitialMentalityForStyle(getTeamInput(world, world.userSide).tacticalStyle);
  world.autoSubUser = true;
  let guard = 0;
  while (world.state.phase !== 'full_time' && guard < 15000) {
    if (world.state.phase === 'half_time') {
      startSecondHalf2D(world);
    }
    // Se houver interrupção durante "Simular Fim", resolve automaticamente
    if (world.pendingInterruption) {
      const intr = world.pendingInterruption;
      if (intr.type === 'injury') {
        if (canMakeSubstitution(world, intr.side)) {
          const bench = world.subs[intr.side].bench;
          const victim = world.agents.find((a) => a.id === intr.playerId);
          const bestSub =
            bench.find((p) => p.position === victim?.position) ??
            bench.find((p) => !p.isGoalkeeper) ??
            bench[0];
          if (bestSub) {
            applySubstitutions2D(world, intr.side, [
              { outPlayerId: intr.playerId, inPlayerId: bestSub.id },
            ]);
          } else {
            dismissInjuryWithoutSub(world, intr.side, intr.playerId);
          }
        } else {
          dismissInjuryWithoutSub(world, intr.side, intr.playerId);
        }
      } else {
        world.pendingInterruption = null;
      }
    }
    stepSim2D(world, 0.05);
    guard += 1;
    if((guard & 31)===0)yield;
  }
}
