import { describe, expect, test, vi } from 'vitest';

import type { CommitImportRequest, ImportTeam } from '../shared/contracts.js';
import { validateImportRequest } from './import-validation.js';

const team = (sourceId: string): ImportTeam => ({
  sourceId,
  name: sourceId,
  sourceUrl: `https://example.test/${sourceId}`,
  players: [],
});

const request = (): CommitImportRequest => ({
  projectId: 'project',
  sourceName: 'transfermarkt',
  operation: {
    kind: 'merge',
    options: {
      existingRecords: 'refresh',
      teamLeagueConflicts: 'move',
      playerTeamConflicts: 'keep',
    },
  },
  teams: [team('one')],
});

const unexpectedTarget = (): never => {
  throw new Error('Unexpected database lookup.');
};

describe('Import request validation', () => {
  test.each([
    null,
    {},
    { existingRecords: 'delete', teamLeagueConflicts: 'move', playerTeamConflicts: 'keep' },
    { existingRecords: 'refresh', teamLeagueConflicts: 'delete', playerTeamConflicts: 'keep' },
    { existingRecords: 'refresh', teamLeagueConflicts: 'move', playerTeamConflicts: 'delete' },
  ])('rejects malformed merge policies received across IPC: %j', (options) => {
    const candidate = request();
    candidate.operation.options = options as never;
    expect(() => validateImportRequest(candidate, unexpectedTarget)).toThrow(
      'The import conflict behavior is invalid.',
    );
  });

  test('rejects an unsupported source before resolving a synchronization target', () => {
    const candidate = request();
    candidate.sourceName = 'unsupported' as never;
    candidate.operation = {
      kind: 'synchronize',
      target: { entity: 'teams', id: 'target' },
      options: { absentPlayers: 'keep', overridePlayerNames: false, playerTeamConflicts: 'keep' },
    };
    const resolveTarget = vi.fn(unexpectedTarget);
    expect(() => validateImportRequest(candidate, resolveTarget)).toThrow('Choose a valid source.');
    expect(resolveTarget).not.toHaveBeenCalled();
  });

  test('treats a missing and empty season as the same team identity', () => {
    const candidate = request();
    candidate.teams.push({ ...team('one'), season: '' });
    expect(() => validateImportRequest(candidate, unexpectedTarget)).toThrow(
      'Duplicate team selected.',
    );
  });

  test('allows the same team ID in distinct seasons', () => {
    const candidate = request();
    candidate.teams = [
      { ...team('one'), season: '2025' },
      { ...team('one'), season: '2026' },
    ];
    expect(() => validateImportRequest(candidate, unexpectedTarget)).not.toThrow();
  });

  test('rejects name-only duplicates within a team but permits names shared by different teams', () => {
    const candidate = request();
    candidate.teams[0].players = [{ name: ' Player ' }, { name: 'player' }];
    expect(() => validateImportRequest(candidate, unexpectedTarget)).toThrow(
      'Duplicate player selected.',
    );
    candidate.teams[0].players.pop();
    candidate.teams.push({ ...team('two'), players: [{ name: 'player' }] });
    expect(() => validateImportRequest(candidate, unexpectedTarget)).not.toThrow();
  });

  test('rejects a stable player ID selected for different teams', () => {
    const candidate = request();
    const player = { sourceId: 'player', name: 'Player' };
    candidate.teams[0].players = [player];
    candidate.teams.push({ ...team('two'), players: [player] });
    expect(() => validateImportRequest(candidate, unexpectedTarget)).toThrow(
      'selected for multiple teams',
    );
  });
});
