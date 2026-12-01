import { describe, expect, test } from 'vitest';

import type { CommitImportRequest } from '../shared/contracts.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-synchronization-policies', () => {
  test('keeps absent records and preserves existing names while refreshing other metadata', () => {
    const database = createDatabase();
    const project = database.createProject({ name: '2026/1', referenceDate: '2026-01-01' });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      league: {
        sourceId: 'GB1',
        name: 'Stored league',
        sourceUrl: 'https://example.test/GB1',
      },
      teams: [
        {
          sourceId: '281',
          name: 'Stored team',
          sourceUrl: 'https://example.test/281',
          players: [
            {
              sourceId: '1',
              name: 'Stored Player',
              firstName: 'Stored',
              lastName: 'Player',
              jerseyNumber: 7,
            },
            { sourceId: '2', name: 'Absent Player' },
          ],
        },
        {
          sourceId: '985',
          name: 'Absent team',
          sourceUrl: 'https://example.test/985',
          players: [{ sourceId: '3', name: 'Absent team player' }],
        },
      ],
    });
    const league = database.listEntities({
      projectId: project.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    const teamsBefore = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows;
    const storedTeam = teamsBefore.find((team) => team.sourceId === '281');
    if (!storedTeam) throw new Error('Stored team fixture missing.');
    const playersBefore = database.listEntities({
      projectId: project.id,
      entity: 'players',
      teamIds: [storedTeam.id],
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows;
    const storedPlayer = playersBefore.find((player) => player.sourceId === '1');
    if (!storedPlayer) throw new Error('Stored player fixture missing.');
    const request = {
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: {
        kind: 'synchronize' as const,
        target: { entity: 'leagues' as const, id: league.id },
        options: {
          absentTeams: 'keep' as const,
          absentPlayers: 'keep' as const,
          overrideTeamNames: false,
          overridePlayerNames: false,
          teamLeagueConflicts: 'move' as const,
          playerTeamConflicts: 'move' as const,
        },
      },
      league: {
        sourceId: 'GB1',
        name: 'Scraped league',
        sourceUrl: 'https://example.test/GB1-refreshed',
      },
      teams: [
        {
          sourceId: '281',
          name: 'Scraped team',
          sourceUrl: 'https://example.test/281-refreshed',
          players: [
            {
              sourceId: '1',
              name: 'Scraped Name',
              firstName: 'Scraped',
              lastName: 'Name',
              jerseyNumber: 10,
              position: 'ATTACKER' as const,
            },
          ],
        },
      ],
    };

    const expectedChanges = {
      leagues: { added: 0, updated: 1, preserved: 0, deleted: 0 },
      teams: { added: 0, updated: 1, preserved: 0, moved: 0, detached: 0, deleted: 0 },
      players: {
        added: 0,
        updated: 1,
        preserved: 0,
        moved: 0,
        deduplicated: 0,
        deleted: 0,
      },
    };
    expect(database.previewImportChanges(request).changes).toEqual(expectedChanges);
    expect(database.commitImport(request).changes).toEqual(expectedChanges);
    expect(
      database.getEntity({ projectId: project.id, entity: 'leagues', id: league.id }),
    ).toMatchObject({ name: 'Stored league', teamCount: 2 });
    expect(
      database.getEntity({ projectId: project.id, entity: 'teams', id: storedTeam.id }),
    ).toMatchObject({
      id: storedTeam.id,
      name: 'Stored team',
      leagueId: league.id,
      playerCount: 2,
    });
    const playersAfter = database.listEntities({
      projectId: project.id,
      entity: 'players',
      teamIds: [storedTeam.id],
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows;
    expect(playersAfter).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: storedPlayer.id,
          name: 'Stored Player',
          firstName: 'Stored',
          lastName: 'Player',
          jerseyNumber: 10,
          position: 'ATTACKER',
        }),
        expect.objectContaining({ name: 'Absent Player' }),
      ]),
    );

    request.operation.options.overrideTeamNames = true;
    request.operation.options.overridePlayerNames = true;
    database.commitImport(request);
    expect(
      database.getEntity({ projectId: project.id, entity: 'teams', id: storedTeam.id }),
    ).toMatchObject({ id: storedTeam.id, name: 'Scraped team' });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'players',
        teamIds: [storedTeam.id],
        pageIndex: 0,
        pageSize: 25,
        search: 'Scraped',
        sort: 'name',
        direction: 'asc',
      }).rows[0],
    ).toMatchObject({
      id: storedPlayer.id,
      name: 'Scraped Name',
      firstName: 'Scraped',
      lastName: 'Name',
    });
    database.close();
  });

  test('detaches absent teams while preserving their squads', () => {
    const database = createDatabase();
    const project = database.createProject({ name: '2026/1', referenceDate: '2026-01-01' });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      league: { sourceId: 'GB1', name: 'League', sourceUrl: 'https://example.test/GB1' },
      teams: [
        {
          sourceId: '281',
          name: 'Detached team',
          sourceUrl: 'https://example.test/281',
          players: [{ sourceId: '1', name: 'Preserved player' }],
        },
      ],
    });
    const league = database.listEntities({
      projectId: project.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    const team = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    const request = {
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: {
        kind: 'synchronize' as const,
        target: { entity: 'leagues' as const, id: league.id },
        options: {
          absentTeams: 'detach' as const,
          absentPlayers: 'delete' as const,
          overrideTeamNames: false,
          overridePlayerNames: false,
          teamLeagueConflicts: 'move' as const,
          playerTeamConflicts: 'move' as const,
        },
      },
      league: { sourceId: 'GB1', name: 'League', sourceUrl: 'https://example.test/GB1' },
      teams: [],
    };

    expect(database.previewImportChanges(request).changes).toEqual({
      leagues: { added: 0, updated: 1, preserved: 0, deleted: 0 },
      teams: { added: 0, updated: 0, preserved: 0, moved: 0, detached: 1, deleted: 0 },
      players: {
        added: 0,
        updated: 0,
        preserved: 0,
        moved: 0,
        deduplicated: 0,
        deleted: 0,
      },
    });
    expect(database.commitImport(request).changes.teams.detached).toBe(1);
    expect(database.getProjectSummary(project.id)).toMatchObject({ teamCount: 1, playerCount: 1 });
    expect(
      database.getEntity({ projectId: project.id, entity: 'teams', id: team.id }),
    ).toMatchObject({ leagueId: undefined, playerCount: 1 });
    expect(
      database.getEntity({ projectId: project.id, entity: 'leagues', id: league.id }),
    ).toMatchObject({ teamCount: 0 });
    database.close();
  });

  test('previews and applies global keep or refresh policies for matching records', () => {
    const database = createDatabase();
    const project = database.createProject({ name: 'Conflicts', referenceDate: '2026-01-01' });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      league: { sourceId: 'GB1', name: 'Stored league', sourceUrl: 'https://old.test/league' },
      teams: [
        {
          sourceId: '281',
          name: 'Stored team',
          sourceUrl: 'https://old.test/team',
          players: [
            {
              sourceId: '10',
              name: 'Stored player',
              position: 'DEFENDER',
              positionDetail: 'CB',
            },
          ],
        },
      ],
    });
    const request: CommitImportRequest = {
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: {
        kind: 'merge',
        options: {
          existingRecords: 'keep',
          teamLeagueConflicts: 'move',
          playerTeamConflicts: 'move',
        },
      },
      league: { sourceId: 'GB1', name: 'Fresh league', sourceUrl: 'https://new.test/league' },
      teams: [
        {
          sourceId: '281',
          name: 'Fresh team',
          sourceUrl: 'https://new.test/team',
          players: [
            {
              sourceId: '10',
              name: 'Fresh player',
              position: 'ATTACKER',
              positionDetail: 'ST',
            },
          ],
        },
      ],
    };

    const preview = database.previewImportChanges(request);
    expect(preview.conflicts.existingRecords).toHaveLength(3);
    expect(preview.changes).toMatchObject({
      leagues: { preserved: 1 },
      teams: { preserved: 1 },
      players: { preserved: 1 },
    });
    database.commitImport(request);
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows[0],
    ).toMatchObject({
      name: 'Stored league',
      sourceUrl: 'https://www.transfermarkt.com/slug/startseite/wettbewerb/GB1',
    });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows[0],
    ).toMatchObject({ name: 'Stored player', position: 'DEFENDER', positionDetail: 'CB' });

    if (request.operation.kind !== 'merge') throw new Error('Expected merge operation.');
    request.operation.options.existingRecords = 'refresh';
    database.commitImport(request);
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows[0],
    ).toMatchObject({
      name: 'Fresh league',
      sourceUrl: 'https://www.transfermarkt.com/slug/startseite/wettbewerb/GB1',
    });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows[0],
    ).toMatchObject({ name: 'Fresh player', position: 'ATTACKER', positionDetail: 'ST' });
    database.close();
  });
});
