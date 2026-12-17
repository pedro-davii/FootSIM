import type { Player, TacticalStyle } from '../data/squadMock';
import type { MatchTeamInput } from '../types/match';

export const AI_CLUB_STYLES: Record<string, TacticalStyle> = {
  flamengo: 'Posse de bola',
  palmeiras: 'Pressão alta',
  cruzeiro: 'Posse de bola',
  fluminense: 'Posse de bola',
  bahia: 'Posse de bola',
  'sao-paulo': 'Equilibrado',
  'atletico-mg': 'Pressão alta',
  bragantino: 'Pressão alta',
  'athletico-pr': 'Pressão alta',
  vasco: 'Equilibrado',
  santos: 'Posse de bola',
  corinthians: 'Equilibrado',
  gremio: 'Equilibrado',
  fortaleza: 'Contra-ataque',
  coritiba: 'Contra-ataque',
  vitoria: 'Contra-ataque',
  mirassol: 'Contra-ataque',
  juventude: 'Contra-ataque',
  novorizontino: 'Contra-ataque',
  'vila-nova': 'Contra-ataque',
};

export function getTacticalMatchupEdge(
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

export function startingCaptain(starters: Player[], preferred?: string) {
  if (preferred && starters.some(p => p.id === preferred)) return preferred;
  // Sem indicação válida, o titular de maior OVR assume a braçadeira.
  let best: Player | undefined;
  for (const player of starters) {
    if (!best || player.ovr > best.ovr) best = player;
  }
  return best?.id;
}

// A mesma regra vale para os dois lados e nos dois motores.
export function technicalMultiplier(input: MatchTeamInput, morale = input.morale ?? 70) {
  const captain = input.setPieceTakers?.captainId;
  const bonus = captain && input.starters.some(p => p.id === captain) ? 0.01 : 0;
  return (morale >= 80 ? 1.018 : morale <= 40 ? 0.98 : 1) + bonus;
}
