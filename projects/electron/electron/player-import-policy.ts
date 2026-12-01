import type { Row } from './row-mappers.js';

export interface PlayerImportDecision {
  kind: 'add' | 'preserve' | 'update';
  move: boolean;
  duplicates: number;
}

// Preview and commit use the same ownership rule, including cleanup of historical copies.
export const decidePlayerImport = (
  rows: readonly Row[],
  targetTeamId: Row[string] | undefined,
  ownership: 'keep' | 'move',
): PlayerImportDecision => {
  if (!rows.length) return { kind: 'add', move: false, duplicates: 0 };
  const differentTeam = rows[0]['team_id'] !== targetTeamId;
  const duplicates = rows.length - 1;
  if (differentTeam && ownership === 'keep' && duplicates === 0) {
    return { kind: 'preserve', move: false, duplicates: 0 };
  }
  return { kind: 'update', move: differentTeam, duplicates };
};
