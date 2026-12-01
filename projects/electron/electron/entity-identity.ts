import type { PlayerInput } from '../shared/contracts.js';

export const teamIdentity = (sourceId: string, season: string | undefined): string =>
  `${sourceId}\u0000${season ?? ''}`;
export const playerIdentity = (player: PlayerInput): string =>
  player.sourceId ?? `name:${player.name.trim().toLocaleLowerCase('en')}`;
export const isStablePlayerIdentity = (
  player: PlayerInput,
): player is PlayerInput & { sourceId: string } => Boolean(player.sourceId);
