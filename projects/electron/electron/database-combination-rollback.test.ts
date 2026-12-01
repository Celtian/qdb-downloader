import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';

import { SnapshotDatabase } from './database.js';

test('rolls back league, team, player, and source links when a later combined player is invalid', () => {
  const directory = mkdtempSync(join(tmpdir(), 'qdb-combination-rollback-'));
  const database = new SnapshotDatabase(join(directory, 'snapshot.sqlite'));
  try {
    const project = database.createProject({ name: 'Rollback', referenceDate: '2026-07-01' });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: {
        kind: 'merge',
        options: {
          existingRecords: 'refresh',
          teamLeagueConflicts: 'keep',
          playerTeamConflicts: 'keep',
        },
      },
      league: { sourceId: 'league', name: 'League', sourceUrl: '' },
      teams: [
        {
          sourceId: 'team',
          name: 'Team',
          sourceUrl: '',
          players: [
            { sourceId: 'one', name: 'First player' },
            { sourceId: 'two', name: 'Second player' },
          ],
        },
      ],
    });
    const candidates = database.listCombineTeamCandidates({ projectId: project.id, search: '' });
    const sourceTeamIds = candidates.map(({ id }) => id);
    const preview = database.previewTeamCombination({ projectId: project.id, sourceTeamIds });
    expect(preview.matchGroups).toHaveLength(2);
    const last = preview.matchGroups[1];
    const request = {
      projectId: project.id,
      sourceTeamIds,
      league: {
        kind: 'create' as const,
        sourceLeagueIds: preview.sourceLeagues.map(({ id }) => id),
        resolutions: {},
      },
      matchGroups: preview.matchGroups,
      selectedPlayerGroupIds: preview.matchGroups.map(({ id }) => id),
      teamResolutions: {},
      playerResolutions: { [last.id]: { name: { mode: 'custom' as const, value: '   ' } } },
    };
    const before = database.getProjectSummary(project.id);
    expect(() => database.commitTeamCombination(request)).toThrow(
      'Every combined player must have a name.',
    );
    expect(database.getProjectSummary(project.id)).toEqual(before);
    expect(database.listCombineTeamCandidates({ projectId: project.id, search: '' })).toEqual(
      candidates,
    );
    const retried = database.commitTeamCombination({ ...request, playerResolutions: {} });
    expect(retried.players).toHaveLength(2);
    expect(retried.team.sources).toHaveLength(1);
    expect(database.getProjectSummary(project.id)).toMatchObject({
      combinedLeagueCount: 1,
      combinedTeamCount: 1,
      combinedPlayerCount: 2,
    });
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
