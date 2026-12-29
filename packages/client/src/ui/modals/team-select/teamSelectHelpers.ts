import { PLAYER_POSITIONS, type PlayerPosition } from '@legacyx/core';
import type { RosterPlayer, TeamKitConfig } from '../../state/gameUI.svelte.js';
import { getKitPatternCss } from '../../utils/kitPatterns.js';

export interface TeamKitDisplay {
  name: string;
  tag: string;
  primaryColor: string;
  secondaryColor: string;
  tertiaryColor: string;
  hasOutline: boolean;
  kitBg: string;
}

export function resolveTeamKitDisplay(
  team: 'red' | 'blue',
  hasPlayers: boolean,
  activeKit: TeamKitConfig | null | undefined,
  fallbackKit: TeamKitConfig | null | undefined
): TeamKitDisplay {
  const defaultName = team === 'red' ? 'ROJO' : 'AZUL';
  const defaultTag = team === 'red' ? 'RED' : 'BLU';
  const defaultPrimary = team === 'red' ? '#e74c3c' : '#3498db';
  const defaultSecondary = team === 'red' ? '#b02a1c' : '#217dbb';
  const primaryColor = activeKit?.primaryColor || fallbackKit?.primaryColor || defaultPrimary;
  return {
    name: hasPlayers ? activeKit?.name || defaultName : defaultName,
    tag: hasPlayers ? activeKit?.tag || defaultTag : defaultTag,
    primaryColor,
    secondaryColor: activeKit?.secondaryColor || fallbackKit?.secondaryColor || defaultSecondary,
    tertiaryColor: activeKit?.tertiaryColor || fallbackKit?.tertiaryColor || '#ffffff',
    hasOutline: Boolean(activeKit?.outline === true || activeKit?.hasOutline === true),
    kitBg: getKitPatternCss(activeKit ?? fallbackKit, primaryColor)
  };
}

export const RED_ZONE_ORDER: readonly PlayerPosition[] = ['GK', 'DFC', 'MC', 'ST'];
export const BLUE_ZONE_ORDER: readonly PlayerPosition[] = ['ST', 'MC', 'DFC', 'GK'];

export const POSITION_META: Record<PlayerPosition, { label: string; title: string }> = {
  GK: { label: 'GK', title: 'Portero' },
  DFC: { label: 'DFC', title: 'Defensa' },
  MC: { label: 'MC', title: 'Mediocampista' },
  ST: { label: 'ST', title: 'Delantero' }
};

export function resolvePlayerZone(p: RosterPlayer, idxInTeam: number): PlayerPosition {
  if (p.position && PLAYER_POSITIONS.includes(p.position)) {
    return p.position;
  }
  if (idxInTeam === 0) return 'GK';
  if (idxInTeam === 1) return 'DFC';
  if (idxInTeam === 2) return 'MC';
  return 'ST';
}

export function getZonePlayers(players: RosterPlayer[], zone: PlayerPosition): RosterPlayer[] {
  return players.filter((p, idx) => resolvePlayerZone(p, idx) === zone);
}

export function computeFormationLabel(players: RosterPlayer[]): string {
  if (players.length === 0) return '0 - 0 - 0';
  let dfc = 0;
  let mc = 0;
  let st = 0;
  players.forEach((p, idx) => {
    const zone = resolvePlayerZone(p, idx);
    if (zone === 'DFC') dfc++;
    else if (zone === 'MC') mc++;
    else if (zone === 'ST') st++;
  });
  return `${dfc} - ${mc} - ${st}`;
}

export function botDifficultyLabel(diff?: 'easy' | 'medium' | 'hard'): string {
  if (diff === 'easy') return 'FÁC';
  if (diff === 'hard') return 'DIF';
  return 'MED';
}

export function formatTimeLimit(val: number): string {
  return val === 0 ? '0 (Indefinido)' : `${val} min`;
}

export function formatGoalsLimit(val: number): string {
  return val === 0 ? '0 (Sin límite)' : `${val} ${val === 1 ? 'gol' : 'goles'}`;
}
