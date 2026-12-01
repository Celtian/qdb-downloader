import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import type { CommitImportRequest, Team } from '../shared/contracts.js';
import { SnapshotDatabase } from './database.js';

describe('Import preview and commit ownership policies', () => {
  test.each([
    { ownership: 'keep', existing: 'keep' },
    { ownership: 'keep', existing: 'refresh' },
    { ownership: 'move', existing: 'keep' },
    { ownership: 'move', existing: 'refresh' },
  ] as const)(
    'keeps preview, ownership, and field refresh consistent for $ownership / $existing',
    ({ ownership, existing }) => {
      const directory = mkdtempSync(join(tmpdir(), 'qdb-import-policy-'));
      const database = new SnapshotDatabase(join(directory, 'snapshot.sqlite'));
      try {
        const project = database.createProject({ name: 'Policies', referenceDate: '2026-07-01' });
        const initial: CommitImportRequest = {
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
          teams: [
            {
              sourceId: 'original',
              name: 'Original team',
              sourceUrl: '',
              players: [{ sourceId: 'player', name: 'Original name' }],
            },
            { sourceId: 'destination', name: 'Destination team', sourceUrl: '', players: [] },
          ],
        };
        database.commitImport(initial);
        const request: CommitImportRequest = {
          ...initial,
          operation: {
            kind: 'merge',
            options: {
              existingRecords: existing,
              teamLeagueConflicts: 'keep',
              playerTeamConflicts: ownership,
            },
          },
          teams: [
            { ...initial.teams[1], players: [{ sourceId: 'player', name: 'Incoming name' }] },
          ],
        };
        const preview = database.previewImportChanges(request);
        const committed = database.commitImport(request);
        expect(committed.changes).toEqual(preview.changes);
        const teams = database.listEntities({
          projectId: project.id,
          entity: 'teams',
          pageIndex: 0,
          pageSize: 25,
          search: '',
          sort: 'name',
          direction: 'asc',
        }).rows as Team[];
        const owner = teams.find(
          (team) => team.sourceId === (ownership === 'move' ? 'destination' : 'original'),
        );
        const players = database.listEntities({
          projectId: project.id,
          entity: 'players',
          pageIndex: 0,
          pageSize: 25,
          search: '',
          sort: 'name',
          direction: 'asc',
        }).rows;
        expect(players).toEqual([
          expect.objectContaining({
            teamId: owner?.id,
            name:
              ownership === 'move' && existing === 'refresh' ? 'Incoming name' : 'Original name',
          }),
        ]);
        expect(preview.changes.players.moved).toBe(ownership === 'move' ? 1 : 0);
      } finally {
        database.close();
        rmSync(directory, { recursive: true, force: true });
      }
    },
  );
});
