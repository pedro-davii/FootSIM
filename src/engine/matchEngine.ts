import {
  FORMATION_SLOTS,
  FormationKey,
  getSquadForClub,
  PitchSlot,
  Player,
  TacticalStyle,
} from '../data/squadMock';
import { Team } from '../types/game';
import {
  GoalType,
  MatchEvent,
  MatchState,
  MatchTeamInput,
  PitchPoint,
  TeamKit,
  TeamMatchStats,
  TeamSide,
} from '../types/match';

export function getTeamKit(team: Team): TeamKit {
  switch (team.id) {
    case 'flamengo':
    case 'vitoria':
      return {
        pattern: 'horizontal_stripes',
        primaryColor: team.primaryColor,
        secondaryColor: '#111111',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'fluminense':
      return {
        pattern: 'vertical_tricolor',
        primaryColor: '#8C0E28',
        secondaryColor: '#005A2B',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'gremio':
      return {
        pattern: 'vertical_tricolor',
        primaryColor: '#0D80BF',
        secondaryColor: '#111111',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'bahia':
      return {
        pattern: 'vertical_tricolor',
        primaryColor: '#005CA9',
        secondaryColor: '#E30613',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'fortaleza':
      return {
        pattern: 'horizontal_stripes',
        primaryColor: '#003DA5',
        secondaryColor: '#D51920',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'botafogo':
    case 'atletico-mg':
      return {
        pattern: 'vertical_stripes',
        primaryColor: '#111111',
        secondaryColor: '#FFFFFF',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'juventude':
      return {
        pattern: 'vertical_stripes',
        primaryColor: '#00843D',
        secondaryColor: '#FFFFFF',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'vasco':
      return {
        pattern: 'diagonal_sash',
        primaryColor: '#111111',
        secondaryColor: '#FFFFFF',
        accentColor: '#E30613',
        numberColor: '#FFFFFF',
      };
    case 'athletico-pr':
      return {
        pattern: 'diagonal_sash',
        primaryColor: '#C8102E',
        secondaryColor: '#111111',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'sao-paulo':
      return {
        pattern: 'horizontal_stripes',
        primaryColor: '#C8102E',
        secondaryColor: '#FFFFFF',
        accentColor: '#111111',
        numberColor: '#FFFFFF',
      };
    case 'coritiba':
      return {
        pattern: 'horizontal_stripes',
        primaryColor: '#005A32',
        secondaryColor: '#FFFFFF',
        accentColor: '#FFFFFF',
        numberColor: '#FFFFFF',
      };
    case 'corinthians':
    case 'santos':
    case 'bragantino':
      return {
        pattern: 'solid',
        primaryColor: '#F8FAFC',
        secondaryColor: team.secondaryColor,
        accentColor: team.accentColor,
        numberColor: '#0A111B',
      };
    case 'mirassol':
    case 'novorizontino':
      return {
        pattern: 'solid',
        primaryColor: '#FACC15',
        secondaryColor: team.secondaryColor,
        accentColor: team.accentColor,
        numberColor: '#0A111B',
      };
    default:
      return {
        pattern: 'solid',
        primaryColor: team.primaryColor,
        secondaryColor: team.secondaryColor,
        accentColor: team.accentColor,
        numberColor: '#FFFFFF',
      };
  }
}

export function createMatchTeamInput(
  team: Team,
  options?: {
    formation?: FormationKey;
    tacticalStyle?: TacticalStyle;
    starters?: Player[];
    bench?: Player[];
    slots?: PitchSlot[];
    effectivePositions?: string[];
    setPieceTakers?: MatchTeamInput['setPieceTakers'];
  }
): MatchTeamInput {
  const squad =
    options?.starters && options?.bench
      ? { starters: options.starters, bench: options.bench }
      : getSquadForClub(team.id);

  const formation = options?.formation ?? '4-3-3';

  return {
    team,
    kit: getTeamKit(team),
    starters: squad.starters,
    bench: squad.bench,
    formation,
    slots: options?.slots ?? FORMATION_SLOTS[formation],
    effectivePositions: options?.effectivePositions,
    tacticalStyle: options?.tacticalStyle ?? 'Equilibrado',
    setPieceTakers: options?.setPieceTakers,
  };
}

function createEmptyStats(): TeamMatchStats {
  return {
    possessionTicks: 0,
    possessionPct: 50,
    shots: 0,
    shotsOnTarget: 0,
    fouls: 0,
    offsides: 0,
    yellowCards: 0,
    redCards: 0,
  };
}

export function createInitialMatchState(): MatchState {
  return {
    phase: 'pre_match',
    minute: 0,
    addedTime: 0,
    clockLabel: "0'",
    firstHalfAddedTime: 0,
    secondHalfAddedTime: 0,
    score: { home: 0, away: 0 },
    stats: {
      home: createEmptyStats(),
      away: createEmptyStats(),
    },
    ballPosition: { x: 50, y: 50 },
    possessionSide: 'home',
    yellowCardsByPlayer: {},
    sentOffPlayerIds: [],
    events: [],
  };
}

// ---------- Helpers estatísticos e sorteio ponderado ----------

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickWeighted<T>(items: T[], getWeight: (item: T) => number): T {
  const weights = items.map((item) => Math.max(0.01, getWeight(item)));
  const total = weights.reduce((acc, w) => acc + w, 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function getPlayerStat(
  player: Player,
  stat: 'fin' | 'pas' | 'dri' | 'fis' | 'def'
): number {
  if (player.stats && typeof player.stats[stat] === 'number') {
    return player.stats[stat];
  }
  // Derivação coerente com o OVR na database OVR-only (63..85 -> 9..19)
  const base = clamp((player.ovr - 45) * 0.46, 8, 19);
  const pos = player.position;
  if (stat === 'fin') {
    if (pos === 'ATA') return base + 2;
    if (pos === 'PE' || pos === 'PD' || pos === 'MEI') return base + 1;
    if (pos === 'ZAG' || pos === 'GOL') return base - 4;
  }
  if (stat === 'pas') {
    if (pos === 'MEI' || pos === 'MC' || pos === 'VOL') return base + 1.5;
  }
  if (stat === 'def') {
    if (pos === 'ZAG' || pos === 'VOL' || pos === 'LE' || pos === 'LD') {
      return base + 2;
    }
    if (pos === 'ATA' || pos === 'PE' || pos === 'PD') return base - 4;
  }
  return base;
}

interface TeamRatings {
  attack: number;
  midfield: number;
  defense: number;
  goalkeeper: number;
  foulTendency: number;
  possessionBonus: number;
  chanceBonus: number;
}

function getActivePlayers(
  input: MatchTeamInput,
  sentOffIds: Set<string>
): Player[] {
  return input.starters.filter((p) => !sentOffIds.has(p.id));
}

function getOutfieldPlayers(active: Player[]): Player[] {
  const outfield = active.filter((p) => !p.isGoalkeeper && p.position !== 'GOL');
  return outfield.length > 0 ? outfield : active;
}

function getGoalkeeper(active: Player[]): Player | undefined {
  return active.find((p) => p.isGoalkeeper || p.position === 'GOL') ?? active[0];
}

function computeTeamRatings(
  input: MatchTeamInput,
  sentOffIds: Set<string>
): TeamRatings {
  const active = getActivePlayers(input, sentOffIds);
  const outfield = getOutfieldPlayers(active);
  const gk = getGoalkeeper(active);

  const redCardPenalty = Math.max(0, input.starters.length - active.length);

  const avgOvr =
    outfield.reduce((sum, p) => sum + p.ovr, 0) / Math.max(1, outfield.length);
  const avgFin =
    outfield.reduce((sum, p) => sum + getPlayerStat(p, 'fin'), 0) /
    Math.max(1, outfield.length);
  const avgPas =
    outfield.reduce((sum, p) => sum + getPlayerStat(p, 'pas'), 0) /
    Math.max(1, outfield.length);
  const avgDef =
    outfield.reduce((sum, p) => sum + getPlayerStat(p, 'def'), 0) /
    Math.max(1, outfield.length);

  let possessionBonus = 0;
  let chanceBonus = 0;
  let foulTendency = 1.0;

  switch (input.tacticalStyle) {
    case 'Pressão alta':
      possessionBonus = 2.5;
      chanceBonus = 0.022;
      foulTendency = 1.2;
      break;
    case 'Posse de bola':
      possessionBonus = 5;
      chanceBonus = 0.006;
      foulTendency = 0.92;
      break;
    case 'Contra-ataque':
      possessionBonus = -4.5;
      chanceBonus = 0.035;
      foulTendency = 1.04;
      break;
    case 'Equilibrado':
    default:
      break;
  }

  return {
    attack: avgOvr * 0.65 + avgFin * 1.15 - redCardPenalty * 3.0,
    midfield: avgOvr * 0.6 + avgPas * 1.2 - redCardPenalty * 3.8,
    defense: avgOvr * 0.65 + avgDef * 1.15 - redCardPenalty * 3.4,
    goalkeeper: gk ? gk.ovr : 73,
    foulTendency: foulTendency + redCardPenalty * 0.08,
    possessionBonus: possessionBonus - redCardPenalty * 3.0,
    chanceBonus: chanceBonus - redCardPenalty * 0.015,
  };
}

function formatDisplayMinute(minute: number, addedTime: number): string {
  return addedTime > 0 ? `${minute}+${addedTime}'` : `${minute}'`;
}

function getGoalX(attackingSide: TeamSide): number {
  return attackingSide === 'home' ? 96 : 4;
}

function getBoxPoint(attackingSide: TeamSide): PitchPoint {
  return {
    x: attackingSide === 'home' ? randomBetween(82, 95) : randomBetween(5, 18),
    y: randomBetween(30, 70),
  };
}

function getFreeKickPoint(attackingSide: TeamSide): PitchPoint {
  return {
    x: attackingSide === 'home' ? randomBetween(72, 82) : randomBetween(18, 28),
    y: randomBetween(24, 76),
  };
}

function getCornerPoint(attackingSide: TeamSide): PitchPoint {
  return {
    x: attackingSide === 'home' ? 99 : 1,
    y: Math.random() < 0.5 ? 2 : 98,
  };
}

function getMidfieldPoint(): PitchPoint {
  return {
    x: randomBetween(32, 68),
    y: randomBetween(18, 82),
  };
}

// ---------- Seleção realista de jogadores por tipo de lance ----------

function pickShooter(outfield: Player[]): Player {
  return pickWeighted(outfield, (p) => {
    const fin = getPlayerStat(p, 'fin');
    const dri = getPlayerStat(p, 'dri');
    let posWeight = 1;
    if (p.position === 'ATA') posWeight = 5.2;
    else if (p.position === 'PE' || p.position === 'PD') posWeight = 3.8;
    else if (p.position === 'MEI') posWeight = 3.3;
    else if (p.position === 'MC' || p.position === 'ME' || p.position === 'MD')
      posWeight = 2.0;
    else if (p.position === 'VOL') posWeight = 1.1;
    else if (p.position === 'LE' || p.position === 'LD') posWeight = 0.85;
    else posWeight = 0.45;
    return posWeight * (0.6 + (fin + dri * 0.4) / 18);
  });
}

function pickAssister(outfield: Player[], scorerId: string): Player | undefined {
  const candidates = outfield.filter((p) => p.id !== scorerId);
  if (candidates.length === 0) return undefined;

  return pickWeighted(candidates, (p) => {
    const pas = getPlayerStat(p, 'pas');
    let posWeight = 1;
    if (p.position === 'MEI') posWeight = 4.2;
    else if (p.position === 'PE' || p.position === 'PD') posWeight = 3.6;
    else if (p.position === 'MC' || p.position === 'ME' || p.position === 'MD')
      posWeight = 3.0;
    else if (p.position === 'LE' || p.position === 'LD') posWeight = 2.4;
    else if (p.position === 'ATA') posWeight = 2.0;
    else if (p.position === 'VOL') posWeight = 1.5;
    else posWeight = 0.5;
    return posWeight * (0.5 + pas / 14);
  });
}

function pickPenaltyTaker(outfield: Player[]): Player {
  return pickWeighted(outfield, (p) => {
    const fin = getPlayerStat(p, 'fin');
    const base =
      p.position === 'ATA'
        ? 6
        : p.position === 'MEI' || p.position === 'PE' || p.position === 'PD'
        ? 3.5
        : 0.5;
    return Math.pow(base * (fin / 10) * (p.ovr / 75), 2);
  });
}

function pickFreeKickTaker(outfield: Player[]): Player {
  return pickWeighted(outfield, (p) => {
    const fin = getPlayerStat(p, 'fin');
    const pas = getPlayerStat(p, 'pas');
    const posWeight =
      p.position === 'MEI' || p.position === 'PE' || p.position === 'PD'
        ? 4.2
        : p.position === 'ATA' || p.position === 'MC'
        ? 3.0
        : p.position === 'LE' || p.position === 'LD'
        ? 1.8
        : 0.4;
    return Math.pow(posWeight * ((fin + pas) / 22), 2);
  });
}

function pickCornerTaker(outfield: Player[]): Player {
  return pickWeighted(outfield, (p) => {
    const pas = getPlayerStat(p, 'pas');
    const posWeight =
      p.position === 'MEI' || p.position === 'PE' || p.position === 'PD'
        ? 4.0
        : p.position === 'LE' || p.position === 'LD' || p.position === 'MC'
        ? 3.0
        : 0.4;
    return posWeight * (pas / 10);
  });
}

function pickFouler(outfield: Player[]): Player {
  return pickWeighted(outfield, (p) => {
    const fis = getPlayerStat(p, 'fis');
    let posWeight = 1;
    if (p.position === 'VOL') posWeight = 3.6;
    else if (p.position === 'ZAG') posWeight = 3.2;
    else if (p.position === 'LE' || p.position === 'LD') posWeight = 2.6;
    else if (p.position === 'MC') posWeight = 2.2;
    else if (p.position === 'MEI' || p.position === 'ME' || p.position === 'MD')
      posWeight = 1.4;
    else posWeight = 1.0;
    return posWeight * (0.7 + fis / 20);
  });
}

// ---------- Textos de narração em PT-BR ----------

function buildGoalText(
  goalType: GoalType,
  teamName: string,
  scorerName: string,
  assistName?: string
): string {
  if (goalType === 'penalty') {
    return pickRandom([
      `GOL DE PÊNALTI! ${scorerName} desloca o goleiro e coloca o ${teamName} na rede!`,
      `GOL DE PÊNALTI! Cobrança firme no canto de ${scorerName} para o ${teamName}!`,
      `GOL DE PÊNALTI! ${scorerName} bate com categoria, sem chance para o goleiro!`,
    ]);
  }
  if (goalType === 'free_kick') {
    return pickRandom([
      `GOLAÇO DE FALTA! ${scorerName} cobra por cima da barreira e acerta o ângulo para o ${teamName}!`,
      `GOL DE FALTA! ${scorerName} pega cheio na bola parada e manda no cantinho!`,
      `GOL DE FALTA! Cobrança magistral de ${scorerName} — a bola morre no fundo do gol!`,
    ]);
  }
  if (goalType === 'olympic') {
    return pickRandom([
      `GOL OLÍMPICO!! ${scorerName} bate o escanteio fechado com efeito e encobre o goleiro! Que pintura do ${teamName}!`,
      `INACREDITÁVEL! GOL OLÍMPICO de ${scorerName}! Direto da bandeirinha de escanteio para as redes!`,
    ]);
  }

  if (assistName) {
    return pickRandom([
      `GOOOL do ${teamName}! ${assistName} encontra ${scorerName} livre na área, que finaliza firme para o gol!`,
      `GOOOL! Bela trama do ${teamName}: passe preciso de ${assistName} e toque decisivo de ${scorerName}!`,
      `GOOOL do ${teamName}! ${assistName} cruza na medida e ${scorerName} manda para o fundo das redes!`,
      `GOOOL! ${scorerName} recebe enfiada de ${assistName} e bate cruzado sem defesa!`,
    ]);
  }

  return pickRandom([
    `GOOOL do ${teamName}! ${scorerName} aproveita a sobra na área e fuzila para as redes!`,
    `GOOOL! Jogada individual de ${scorerName}, que limpa a marcação e marca para o ${teamName}!`,
    `GOOOL do ${teamName}! ${scorerName} arrisca de fora da área e acerta um belo chute!`,
  ]);
}

function recalculatePossession(
  home: TeamMatchStats,
  away: TeamMatchStats
): void {
  const total = home.possessionTicks + away.possessionTicks;
  if (total <= 0) {
    home.possessionPct = 50;
    away.possessionPct = 50;
    return;
  }
  const homePct = Math.round((home.possessionTicks / total) * 100);
  home.possessionPct = clamp(homePct, 15, 85);
  away.possessionPct = 100 - home.possessionPct;
}

// ---------- Motor principal minuto a minuto ----------

let eventSeq = 1;

function makeEventId(minute: number, addedTime: number): string {
  eventSeq += 1;
  return `evt-${minute}-${addedTime}-${eventSeq}`;
}

function getStyleMatchupEdge(
  myStyle: TacticalStyle,
  oppStyle: TacticalStyle
): -1 | 0 | 1 {
  if (myStyle === oppStyle || myStyle === 'Equilibrado' || oppStyle === 'Equilibrado') {
    return 0;
  }
  if (
    (myStyle === 'Contra-ataque' && oppStyle === 'Pressão alta') ||
    (myStyle === 'Posse de bola' && oppStyle === 'Contra-ataque') ||
    (myStyle === 'Pressão alta' && oppStyle === 'Posse de bola')
  ) {
    return 1;
  }
  return -1;
}

function simulateMinuteEvents(
  nextState: MatchState,
  home: MatchTeamInput,
  away: MatchTeamInput,
  half: 1 | 2
): void {
  const { minute, addedTime } = nextState;
  const displayMinute = formatDisplayMinute(minute, addedTime);

  const sentOffSet = new Set(nextState.sentOffPlayerIds);
  const homeActive = getActivePlayers(home, sentOffSet);
  const awayActive = getActivePlayers(away, sentOffSet);

  const homeRatings = computeTeamRatings(home, sentOffSet);
  const awayRatings = computeTeamRatings(away, sentOffSet);

  // 1. Posse de bola no minuto atual (fator casa realista + meio-campo + estilo tático + matchup sutil)
  const homeMatchup = getStyleMatchupEdge(home.tacticalStyle, away.tacticalStyle);
  const homePossWeight = clamp(
    50 +
      (homeRatings.midfield - awayRatings.midfield) * 0.45 +
      (homeRatings.possessionBonus - awayRatings.possessionBonus) * 0.6 +
      homeMatchup * 2.2 +
      4.8,
    34,
    66
  );
  const attackingSide: TeamSide =
    Math.random() * 100 < homePossWeight ? 'home' : 'away';
  const defendingSide: TeamSide = attackingSide === 'home' ? 'away' : 'home';

  nextState.possessionSide = attackingSide;
  nextState.stats[attackingSide].possessionTicks += 1;
  recalculatePossession(nextState.stats.home, nextState.stats.away);

  const attInput = attackingSide === 'home' ? home : away;
  const defInput = defendingSide === 'home' ? home : away;
  const attActive = attackingSide === 'home' ? homeActive : awayActive;
  const defActive = defendingSide === 'home' ? homeActive : awayActive;
  const attOutfield = getOutfieldPlayers(attActive);
  const defOutfield = getOutfieldPlayers(defActive);
  const defGk = getGoalkeeper(defActive);
  const attRatings = attackingSide === 'home' ? homeRatings : awayRatings;
  const defRatings = defendingSide === 'home' ? homeRatings : awayRatings;

  const pushEvent = (
    partial: Omit<MatchEvent, 'id' | 'minute' | 'addedTime' | 'displayMinute' | 'half'>
  ) => {
    nextState.events.push({
      id: makeEventId(minute, addedTime),
      minute,
      addedTime: addedTime > 0 ? addedTime : undefined,
      displayMinute,
      half,
      ...partial,
    });
  };

  // 2. Checagem de falta (~25% por minuto no agregado)
  const foulChance = clamp(0.24 * defRatings.foulTendency, 0.16, 0.36);
  if (Math.random() < foulChance) {
    const fouler = pickFouler(defOutfield);
    nextState.stats[defendingSide].fouls += 1;

    const isPenaltyFoul = Math.random() < 0.015;
    const isDangerousFreeKick = !isPenaltyFoul && Math.random() < 0.095;

    const foulPos = isPenaltyFoul
      ? getBoxPoint(attackingSide)
      : isDangerousFreeKick
      ? getFreeKickPoint(attackingSide)
      : getMidfieldPoint();
    nextState.ballPosition = foulPos;

    // Avaliação de cartão
    const cardRoll = Math.random();
    const redThreshold = isPenaltyFoul ? 0.015 : 0.004;
    const yellowThreshold = isPenaltyFoul ? 0.28 : isDangerousFreeKick ? 0.22 : 0.135;

    if (cardRoll < redThreshold) {
      nextState.stats[defendingSide].redCards += 1;
      nextState.sentOffPlayerIds.push(fouler.id);
      pushEvent({
        type: 'red_card',
        side: defendingSide,
        playerId: fouler.id,
        playerName: fouler.name,
        text: `CARTÃO VERMELHO DIRETO! Entrada duríssima de ${fouler.name} (${defInput.team.shortName}) — está expulso de campo!`,
        pitchPosition: foulPos,
        isKeyEvent: true,
      });
    } else if (cardRoll < redThreshold + yellowThreshold) {
      const prevYellows = nextState.yellowCardsByPlayer[fouler.id] ?? 0;
      const nextYellows = prevYellows + 1;
      nextState.yellowCardsByPlayer[fouler.id] = nextYellows;
      nextState.stats[defendingSide].yellowCards += 1;

      if (nextYellows >= 2) {
        nextState.stats[defendingSide].redCards += 1;
        nextState.sentOffPlayerIds.push(fouler.id);
        pushEvent({
          type: 'second_yellow',
          side: defendingSide,
          playerId: fouler.id,
          playerName: fouler.name,
          text: `SEGUNDO AMARELO E EXPULSÃO! ${fouler.name} (${defInput.team.shortName}) comete nova falta e deixa o time com um a menos!`,
          pitchPosition: foulPos,
          isKeyEvent: true,
        });
      } else {
        pushEvent({
          type: 'yellow_card',
          side: defendingSide,
          playerId: fouler.id,
          playerName: fouler.name,
          text: `Cartão amarelo para ${fouler.name} (${defInput.team.shortName}) após falta dura.`,
          pitchPosition: foulPos,
          isKeyEvent: true,
        });
      }
    } else if (!isPenaltyFoul && !isDangerousFreeKick) {
      pushEvent({
        type: 'foul',
        side: defendingSide,
        playerId: fouler.id,
        playerName: fouler.name,
        text: `Falta cometida por ${fouler.name} (${defInput.team.shortName}) no setor intermediário.`,
        pitchPosition: foulPos,
        isKeyEvent: false,
      });
    }

    // 2a. Cobrança de pênalti
    if (isPenaltyFoul) {
      const taker = pickPenaltyTaker(attOutfield);
      const fin = getPlayerStat(taker, 'fin');
      nextState.stats[attackingSide].shots += 1;

      // Duelo direto: batedor vs goleiro (sem referência fixa de OVR!)
      const penGoalChance = clamp(
        0.76 + (taker.ovr - defRatings.goalkeeper) * 0.008,
        0.64,
        0.88
      );
      const penRoll = Math.random();
      const goalPoint: PitchPoint = { x: getGoalX(attackingSide), y: 50 };
      nextState.ballPosition = goalPoint;

      if (penRoll < penGoalChance) {
        nextState.stats[attackingSide].shotsOnTarget += 1;
        nextState.score[attackingSide] += 1;
        pushEvent({
          type: 'goal',
          goalType: 'penalty',
          side: attackingSide,
          playerId: taker.id,
          playerName: taker.name,
          text: buildGoalText('penalty', attInput.team.name, taker.name),
          pitchPosition: goalPoint,
          isKeyEvent: true,
        });
      } else if (penRoll < penGoalChance + 0.16) {
        nextState.stats[attackingSide].shotsOnTarget += 1;
        pushEvent({
          type: 'penalty_missed',
          side: attackingSide,
          playerId: taker.id,
          playerName: taker.name,
          text: `DEFENDEU O PÊNALTI! ${defGk?.name ?? 'O goleiro'} busca no canto a cobrança de ${taker.name}!`,
          pitchPosition: goalPoint,
          isKeyEvent: true,
        });
      } else {
        pushEvent({
          type: 'penalty_missed',
          side: attackingSide,
          playerId: taker.id,
          playerName: taker.name,
          text: `PÊNALTI PERDIDO! ${taker.name} (${attInput.team.shortName}) pega mal na bola e manda para fora!`,
          pitchPosition: goalPoint,
          isKeyEvent: true,
        });
      }
      return;
    }

    // 2b. Cobrança direta de falta perigosa
    if (isDangerousFreeKick) {
      const taker = pickFreeKickTaker(attOutfield);
      const fin = getPlayerStat(taker, 'fin');
      const pas = getPlayerStat(taker, 'pas');
      nextState.stats[attackingSide].shots += 1;

      // Duelo direto: cobrador vs goleiro (sem referência fixa de OVR!)
      const fkGoalChance = clamp(
        0.12 + (taker.ovr - defRatings.goalkeeper) * 0.006,
        0.06,
        0.22
      );
      const fkRoll = Math.random();
      const goalPoint: PitchPoint = { x: getGoalX(attackingSide), y: randomBetween(42, 58) };
      nextState.ballPosition = goalPoint;

      if (fkRoll < fkGoalChance) {
        nextState.stats[attackingSide].shotsOnTarget += 1;
        nextState.score[attackingSide] += 1;
        pushEvent({
          type: 'goal',
          goalType: 'free_kick',
          side: attackingSide,
          playerId: taker.id,
          playerName: taker.name,
          text: buildGoalText('free_kick', attInput.team.name, taker.name),
          pitchPosition: goalPoint,
          isKeyEvent: true,
        });
      } else if (fkRoll < fkGoalChance + 0.34) {
        nextState.stats[attackingSide].shotsOnTarget += 1;
        pushEvent({
          type: 'shot_saved',
          side: attackingSide,
          playerId: taker.id,
          playerName: taker.name,
          text: `Boa falta cobrada por ${taker.name} (${attInput.team.shortName}), mas ${defGk?.name ?? 'o goleiro'} espalma para escanteio!`,
          pitchPosition: goalPoint,
          isKeyEvent: true,
        });
      } else {
        pushEvent({
          type: 'shot_off_target',
          side: attackingSide,
          playerId: taker.id,
          playerName: taker.name,
          text: `${taker.name} (${attInput.team.shortName}) bate falta colocada, mas a bola passa raspando por cima do travessão.`,
          pitchPosition: goalPoint,
          isKeyEvent: false,
        });
      }
      return;
    }

    return;
  }

  // 3. Sequência ofensiva / escanteio / finalização (com controle de ritmo quando já há vantagem larga!)
  const attScoreNow = nextState.score[attackingSide];
  const defScoreNow = nextState.score[defendingSide];
  const lead = attScoreNow - defScoreNow;
  const leadDamp =
    lead >= 4 ? 0.34 : lead === 3 ? 0.58 : lead === 2 ? 0.82 : 1.0;
  const attMatchup = getStyleMatchupEdge(
    attInput.tacticalStyle,
    defInput.tacticalStyle
  );
  const homeBoost = attackingSide === 'home' ? 0.014 : 0;

  const attackChance =
    clamp(
      0.245 +
        (attRatings.attack - defRatings.defense) * 0.002 +
        attRatings.chanceBonus +
        attMatchup * 0.008 +
        homeBoost,
      0.18,
      0.305
    ) * leadDamp;

  if (Math.random() >= attackChance) {
    // Minuto de disputa no meio-campo sem evento discreto (atualiza posição da bola para 2D)
    nextState.ballPosition = {
      x: attackingSide === 'home' ? randomBetween(46, 72) : randomBetween(28, 54),
      y: randomBetween(18, 82),
    };
    return;
  }

  // 3a. Escanteio (com possibilidade rara de Gol Olímpico!)
  if (Math.random() < 0.08) {
    const taker = pickCornerTaker(attOutfield);
    const cornerPoint = getCornerPoint(attackingSide);
    nextState.ballPosition = cornerPoint;

    const olympicChance = clamp(
      0.008 + (getPlayerStat(taker, 'pas') - 14) * 0.0012,
      0.004,
      0.015
    );

    if (Math.random() < olympicChance) {
      nextState.stats[attackingSide].shots += 1;
      nextState.stats[attackingSide].shotsOnTarget += 1;
      nextState.score[attackingSide] += 1;
      const goalPoint: PitchPoint = { x: getGoalX(attackingSide), y: 50 };
      nextState.ballPosition = goalPoint;

      pushEvent({
        type: 'goal',
        goalType: 'olympic',
        side: attackingSide,
        playerId: taker.id,
        playerName: taker.name,
        text: buildGoalText('olympic', attInput.team.name, taker.name),
        pitchPosition: goalPoint,
        isKeyEvent: true,
      });
      return;
    }

    // Cabeceio / finalização após o escanteio
    const headerCandidates = attOutfield.filter((p) => p.id !== taker.id);
    if (headerCandidates.length > 0) {
      const headerPlayer = pickWeighted(headerCandidates, (p) => {
        const fis = getPlayerStat(p, 'fis');
        const bonus = p.position === 'ZAG' || p.position === 'ATA' ? 3.5 : 1.0;
        return bonus * (fis / 10);
      });
      nextState.stats[attackingSide].shots += 1;
      const boxPoint = getBoxPoint(attackingSide);
      nextState.ballPosition = boxPoint;

      const onTarget = Math.random() < 0.4;
      if (onTarget) {
        nextState.stats[attackingSide].shotsOnTarget += 1;
        if (Math.random() < 0.28) {
          nextState.score[attackingSide] += 1;
          pushEvent({
            type: 'goal',
            goalType: 'open_play',
            side: attackingSide,
            playerId: headerPlayer.id,
            playerName: headerPlayer.name,
            assistPlayerId: taker.id,
            assistPlayerName: taker.name,
            text: `GOOOL de cabeça! Escanteio preciso de ${taker.name} e ${headerPlayer.name} sobe mais alto para marcar para o ${attInput.team.name}!`,
            pitchPosition: { x: getGoalX(attackingSide), y: 50 },
            isKeyEvent: true,
          });
        } else {
          pushEvent({
            type: 'shot_saved',
            side: attackingSide,
            playerId: headerPlayer.id,
            playerName: headerPlayer.name,
            text: `Escanteio de ${taker.name}! ${headerPlayer.name} testa firme, mas ${defGk?.name ?? 'o goleiro'} faz grande defesa!`,
            pitchPosition: boxPoint,
            isKeyEvent: true,
          });
        }
      } else {
        pushEvent({
          type: 'shot_off_target',
          side: attackingSide,
          playerId: headerPlayer.id,
          playerName: headerPlayer.name,
          text: `${headerPlayer.name} sobe no escanteio de ${taker.name}, mas cabeceia para fora.`,
          pitchPosition: boxPoint,
          isKeyEvent: false,
        });
      }
    }
    return;
  }

  // 3b. Finalização com bola rolando
  const shooter = pickShooter(attOutfield);
  const fin = getPlayerStat(shooter, 'fin');
  nextState.stats[attackingSide].shots += 1;

  const shotPoint = getBoxPoint(attackingSide);
  nextState.ballPosition = shotPoint;

  const onTargetProb = clamp(
    0.42 + (attRatings.attack - defRatings.defense) * 0.0022,
    0.34,
    0.50
  );

  if (Math.random() < onTargetProb) {
    nextState.stats[attackingSide].shotsOnTarget += 1;

    // Duelo direto: finalizador vs goleiro (independe da escala de OVR da liga/divisão!)
    const goalProb = clamp(
      0.24 + (shooter.ovr - defRatings.goalkeeper) * 0.005,
      0.16,
      0.32
    );

    if (Math.random() < goalProb) {
      nextState.score[attackingSide] += 1;
      const hasAssist = Math.random() < 0.82;
      const assister = hasAssist ? pickAssister(attOutfield, shooter.id) : undefined;
      const goalPoint: PitchPoint = { x: getGoalX(attackingSide), y: 50 };
      nextState.ballPosition = goalPoint;

      pushEvent({
        type: 'goal',
        goalType: 'open_play',
        side: attackingSide,
        playerId: shooter.id,
        playerName: shooter.name,
        assistPlayerId: assister?.id,
        assistPlayerName: assister?.name,
        text: buildGoalText(
          'open_play',
          attInput.team.name,
          shooter.name,
          assister?.name
        ),
        pitchPosition: goalPoint,
        isKeyEvent: true,
      });
    } else {
      pushEvent({
        type: 'shot_saved',
        side: attackingSide,
        playerId: shooter.id,
        playerName: shooter.name,
        text: pickRandom([
          `GRANDE DEFESA! ${shooter.name} (${attInput.team.shortName}) finaliza forte, e ${defGk?.name ?? 'o goleiro'} salva!`,
          `${shooter.name} bate cruzado no canto, mas ${defGk?.name ?? 'o goleiro'} se estica todo para defender!`,
          `Chute perigoso de ${shooter.name} (${attInput.team.shortName})! ${defGk?.name ?? 'O goleiro'} segura em dois tempos.`,
        ]),
        pitchPosition: shotPoint,
        isKeyEvent: true,
      });
    }
  } else {
    pushEvent({
      type: 'shot_off_target',
      side: attackingSide,
      playerId: shooter.id,
      playerName: shooter.name,
      text: pickRandom([
        `${shooter.name} (${attInput.team.shortName}) arrisca o chute, mas a bola sai à esquerda do gol.`,
        `Finalização de ${shooter.name} (${attInput.team.shortName}) sobe demais e vai por cima da meta.`,
        `${shooter.name} tenta de fora da área, mas manda sem direção pela linha de fundo.`,
      ]),
      pitchPosition: shotPoint,
      isKeyEvent: false,
    });
  }
}

function computeAddedTime(eventsInHalf: MatchEvent[], half: 1 | 2): number {
  const goals = eventsInHalf.filter((e) => e.type === 'goal').length;
  const cards = eventsInHalf.filter(
    (e) =>
      e.type === 'yellow_card' ||
      e.type === 'second_yellow' ||
      e.type === 'red_card'
  ).length;
  const base = half === 1 ? 1 : 2;
  const extra = Math.floor(goals * 0.7 + cards * 0.5 + Math.random() * 2);
  return clamp(base + extra, half === 1 ? 1 : 2, half === 1 ? 5 : 7);
}

/**
 * Avança a simulação em exatamente 1 minuto (ou transição de período: início,
 * intervalo, volta do 2º tempo, fim de jogo). Função pura: retorna um novo MatchState.
 */
export function simulateNextMinute(
  state: MatchState,
  home: MatchTeamInput,
  away: MatchTeamInput
): MatchState {
  if (state.phase === 'full_time') return state;

  const next: MatchState = {
    ...state,
    score: { ...state.score },
    stats: {
      home: { ...state.stats.home },
      away: { ...state.stats.away },
    },
    ballPosition: { ...state.ballPosition },
    yellowCardsByPlayer: { ...state.yellowCardsByPlayer },
    sentOffPlayerIds: [...state.sentOffPlayerIds],
    events: [...state.events],
  };

  // Início da partida -> minuto 1
  if (next.phase === 'pre_match') {
    next.phase = 'first_half';
    next.minute = 1;
    next.addedTime = 0;
    next.clockLabel = "1'";
    next.events.push({
      id: makeEventId(1, 0),
      minute: 1,
      displayMinute: "1'",
      half: 1,
      type: 'kickoff',
      text: `Bola rolando! Começa ${home.team.name} × ${away.team.name}!`,
      pitchPosition: { x: 50, y: 50 },
      isKeyEvent: true,
    });
    simulateMinuteEvents(next, home, away, 1);
    return next;
  }

  // 1º tempo (minutos 1..45 + acréscimos)
  if (next.phase === 'first_half') {
    if (next.minute < 45) {
      next.minute += 1;
      next.addedTime = 0;
      next.clockLabel = `${next.minute}'`;
      simulateMinuteEvents(next, home, away, 1);
      if (next.minute === 45) {
        const firstHalfEvents = next.events.filter((e) => e.half === 1);
        next.firstHalfAddedTime = computeAddedTime(firstHalfEvents, 1);
      }
      return next;
    }

    if (next.addedTime < next.firstHalfAddedTime) {
      next.addedTime += 1;
      next.clockLabel = `45+${next.addedTime}'`;
      simulateMinuteEvents(next, home, away, 1);
      return next;
    }

    // Fim do 1º tempo -> Intervalo
    next.phase = 'half_time';
    next.clockLabel = 'INT';
    next.ballPosition = { x: 50, y: 50 };
    next.events.push({
      id: makeEventId(45, next.addedTime),
      minute: 45,
      addedTime: next.addedTime > 0 ? next.addedTime : undefined,
      displayMinute: 'INT',
      half: 1,
      type: 'half_time',
      text: `Fim do 1º tempo! Placar parcial: ${home.team.shortName} ${next.score.home} × ${next.score.away} ${away.team.shortName}.`,
      pitchPosition: { x: 50, y: 50 },
      isKeyEvent: true,
    });
    return next;
  }

  // Intervalo -> início do 2º tempo (minuto 46)
  if (next.phase === 'half_time') {
    next.phase = 'second_half';
    next.minute = 46;
    next.addedTime = 0;
    next.clockLabel = "46'";
    next.events.push({
      id: makeEventId(46, 0),
      minute: 46,
      displayMinute: "46'",
      half: 2,
      type: 'second_half_start',
      text: `Começa o 2º tempo! Bola em jogo para os 45 minutos finais.`,
      pitchPosition: { x: 50, y: 50 },
      isKeyEvent: true,
    });
    simulateMinuteEvents(next, home, away, 2);
    return next;
  }

  // 2º tempo (minutos 46..90 + acréscimos)
  if (next.phase === 'second_half') {
    if (next.minute < 90) {
      next.minute += 1;
      next.addedTime = 0;
      next.clockLabel = `${next.minute}'`;
      simulateMinuteEvents(next, home, away, 2);
      if (next.minute === 90) {
        const secondHalfEvents = next.events.filter((e) => e.half === 2);
        next.secondHalfAddedTime = computeAddedTime(secondHalfEvents, 2);
      }
      return next;
    }

    if (next.addedTime < next.secondHalfAddedTime) {
      next.addedTime += 1;
      next.clockLabel = `90+${next.addedTime}'`;
      simulateMinuteEvents(next, home, away, 2);
      return next;
    }

    // Fim de jogo
    next.phase = 'full_time';
    next.clockLabel = 'FIM';
    next.ballPosition = { x: 50, y: 50 };
    next.events.push({
      id: makeEventId(90, next.addedTime),
      minute: 90,
      addedTime: next.addedTime > 0 ? next.addedTime : undefined,
      displayMinute: 'FIM',
      half: 2,
      type: 'full_time',
      text: `APITA O ÁRBITRO! Fim de jogo: ${home.team.name} ${next.score.home} × ${next.score.away} ${away.team.name}.`,
      pitchPosition: { x: 50, y: 50 },
      isKeyEvent: true,
    });
    return next;
  }

  return next;
}

/**
 * Simula instantaneamente do estado atual até o apito final.
 */
export function simulateFullMatch(
  home: MatchTeamInput,
  away: MatchTeamInput,
  fromState?: MatchState
): MatchState {
  let current = fromState ?? createInitialMatchState();
  let safetyGuard = 0;
  while (current.phase !== 'full_time' && safetyGuard < 140) {
    current = simulateNextMinute(current, home, away);
    safetyGuard += 1;
  }
  return current;
}
