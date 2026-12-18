import { FormationKey, PitchSlot, Player, TacticalStyle } from '../data/squadMock';
import { Team } from './game';

export type TeamSide = 'home' | 'away';

/**
 * Padrões visuais de uniforme — compartilhados entre a camisa SVG
 * e os futuros "botões" 2D de cada time no campo.
 */
export type KitPattern =
  | 'horizontal_stripes'
  | 'vertical_tricolor'
  | 'vertical_stripes'
  | 'diagonal_sash'
  | 'solid';

export interface TeamKit {
  pattern: KitPattern;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  numberColor: string;
}

export type MatchPhase =
  | 'pre_match'
  | 'first_half'
  | 'half_time'
  | 'second_half'
  | 'full_time';

export type GoalType = 'open_play' | 'free_kick' | 'penalty' | 'olympic';

export type MatchEventType =
  | 'kickoff'
  | 'goal'
  | 'shot_saved'
  | 'shot_off_target'
  | 'penalty_missed'
  | 'offside'
  | 'foul'
  | 'yellow_card'
  | 'second_yellow'
  | 'red_card'
  | 'injury'
  | 'tactical_change'
  | 'substitution'
  | 'half_time'
  | 'second_half_start'
  | 'full_time';

/**
 * Coordenada normalizada no campo (0..100 em X e Y), compatível com
 * o mesmo sistema de coordenadas já usado em `TacticsView` para facilitar
 * a evolução para o renderizador 2D.
 */
export interface PitchPoint {
  x: number;
  y: number;
}

export interface MatchEvent {
  outgoingId?:string;
  id: string;
  minute: number;
  addedTime?: number;
  displayMinute: string;
  half: 1 | 2;
  type: MatchEventType;
  side?: TeamSide;
  playerId?: string;
  playerName?: string;
  assistPlayerId?: string;
  assistPlayerName?: string;
  goalType?: GoalType;
  text: string;
  pitchPosition?: PitchPoint;
  /** Eventos de destaque (gols, cartões, defesas difíceis, pênaltis, marcos de tempo) */
  isKeyEvent: boolean;
}

export interface TeamMatchStats {
  /** Acumulador interno de ticks de posse a cada minuto */
  possessionTicks: number;
  /** Porcentagem de posse (0..100), sempre somando 100% entre mandante e visitante */
  possessionPct: number;
  shots: number;
  shotsOnTarget: number;
  fouls: number;
  offsides: number;
  yellowCards: number;
  redCards: number;
}

export interface SetPieceTakers {
  captainId?: string;
  penaltyTakerId?: string;
  freeKickTakerId?: string;
}

export interface TeamLineupConfig {
  formation: FormationKey;
  tacticalStyle: TacticalStyle;
  starters: Player[];
  bench: Player[];
  slots: PitchSlot[];
  effectivePositions?: string[];
  setPieceTakers?: SetPieceTakers;
}

export interface MatchInterruption {
  type: 'red_card' | 'injury';
  side: TeamSide;
  playerId: string;
  playerName: string;
}

export interface MatchTeamInput {
  morale?: number;
  team: Team;
  kit: TeamKit;
  starters: Player[];
  bench: Player[];
  formation: FormationKey;
  slots?: PitchSlot[];
  effectivePositions?: string[];
  tacticalStyle: TacticalStyle;
  setPieceTakers?: SetPieceTakers;
}

export interface MatchState {
  participants?: Record<TeamSide, Pick<Player, 'id' | 'name' | 'isGoalkeeper'>[]>;
  phase: MatchPhase;
  /** Minuto base atual (0..90) */
  minute: number;
  /** Minuto de acréscimo atual (0 quando no tempo regulamentar) */
  addedTime: number;
  /** Texto pronto para placar: "0'", "37'", "45+2'", "INT", "90+4'", "FIM" */
  clockLabel: string;
  /** Acréscimos sorteados para o 1º tempo (revelados aos 45') */
  firstHalfAddedTime: number;
  /** Acréscimos sorteados para o 2º tempo (revelados aos 90') */
  secondHalfAddedTime: number;
  score: {
    home: number;
    away: number;
  };
  stats: {
    home: TeamMatchStats;
    away: TeamMatchStats;
  };
  /** Posição atual da bola (0..100) — pronta para o motor 2D */
  ballPosition: PitchPoint;
  /** Time com a posse no minuto atual */
  possessionSide: TeamSide;
  /** Mapa de cartões amarelos por playerId */
  yellowCardsByPlayer: Record<string, number>;
  /** IDs de jogadores expulsos (não participam mais dos lances) */
  sentOffPlayerIds: string[];
  /** Lista cronológica de eventos (do início ao fim) */
  events: MatchEvent[];
}
