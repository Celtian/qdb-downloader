import { describe, expect, test, vi } from 'vitest';

import { mergeOperation, setupDatabaseTests } from './database.testing.js';
import { ApplicationError } from './errors.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-project-deletion', () => {
  test('deletes a project with all related data and preserves unrelated projects', () => {
    const database = createDatabase();
    const deletedProject = database.createProject({
      name: 'Deleted project',
      referenceDate: '2026-01-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved project',
      referenceDate: '2026-07-01',
    });
    const importProject = (projectId: string, suffix: string) =>
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt' as const,
        operation: mergeOperation(),
        league: {
          sourceId: `league-${suffix}`,
          name: `League ${suffix}`,
          sourceUrl: `https://example.test/league-${suffix}`,
        },
        teams: [
          {
            sourceId: `team-${suffix}`,
            name: `Team ${suffix}`,
            sourceUrl: `https://example.test/team-${suffix}`,
            players: [{ sourceId: `player-${suffix}`, name: `Player ${suffix}` }],
          },
        ],
      });
    importProject(deletedProject.id, 'deleted');
    importProject(preservedProject.id, 'preserved');

    expect(database.deleteProject(deletedProject.id)).toMatchObject({
      id: deletedProject.id,
      leagueCount: 1,
      teamCount: 1,
      playerCount: 1,
    });
    expect(() => database.getProjectSummary(deletedProject.id)).toThrow(ApplicationError);
    expect(() => database.deleteProject(deletedProject.id)).toThrow(ApplicationError);
    expect(database.listProjects()).toEqual([expect.objectContaining({ id: preservedProject.id })]);
    expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
      leagueCount: 1,
      teamCount: 1,
      playerCount: 1,
    });
    database.close();
  });

  test('deletes all projects and their related data in one operation', () => {
    const database = createDatabase();
    const first = database.createProject({
      name: 'First project',
      referenceDate: '2026-01-01',
    });
    const second = database.createProject({
      name: 'Second project',
      referenceDate: '2026-07-01',
    });
    const importProject = (projectId: string, suffix: string) =>
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId: `league-${suffix}`,
          name: `League ${suffix}`,
          sourceUrl: `https://example.test/league-${suffix}`,
        },
        teams: [
          {
            sourceId: `team-${suffix}`,
            name: `Team ${suffix}`,
            sourceUrl: `https://example.test/team-${suffix}`,
            players: [{ sourceId: `player-${suffix}`, name: `Player ${suffix}` }],
          },
        ],
      });
    importProject(first.id, 'first');
    importProject(second.id, 'second');

    expect(database.deleteAllProjects()).toEqual([first.id, second.id].sort());
    expect(database.listProjects()).toEqual([]);
    expect(() => database.getProjectSummary(first.id)).toThrow(ApplicationError);
    expect(() => database.getProjectSummary(second.id)).toThrow(ApplicationError);
    expect(database.deleteAllProjects()).toEqual([]);
    database.close();
  });

  test('deletes a project-scoped team with its players and refreshes the project summary', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Team deletion',
      referenceDate: '2026-01-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved team project',
      referenceDate: '2026-07-01',
    });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      league: {
        sourceId: 'league-delete-team',
        name: 'League',
        sourceUrl: 'https://example.test/league',
      },
      teams: [
        {
          sourceId: 'delete-team',
          name: 'Delete Team',
          sourceUrl: 'https://example.test/delete-team',
          players: [
            { sourceId: 'delete-player-1', name: 'Delete Player 1' },
            { sourceId: 'delete-player-2', name: 'Delete Player 2' },
          ],
        },
        {
          sourceId: 'keep-team',
          name: 'Keep Team',
          sourceUrl: 'https://example.test/keep-team',
          players: [{ sourceId: 'keep-player', name: 'Keep Player' }],
        },
      ],
    });
    const deletedTeam = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: 'Delete Team',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    expect(deletedTeam).toMatchObject({ name: 'Delete Team', playerCount: 2 });
    expect(() =>
      database.deleteTeam({ projectId: preservedProject.id, id: deletedTeam.id }),
    ).toThrow(ApplicationError);

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00.000Z'));
    const summary = database.deleteTeam({ projectId: project.id, id: deletedTeam.id });
    vi.useRealTimers();

    expect(summary).toMatchObject({
      id: project.id,
      leagueCount: 1,
      teamCount: 1,
      playerCount: 1,
      updatedAt: '2030-01-01T00:00:00.000Z',
    });
    expect(() =>
      database.getEntity({ projectId: project.id, entity: 'teams', id: deletedTeam.id }),
    ).toThrow(ApplicationError);
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows,
    ).toEqual([expect.objectContaining({ name: 'Keep Player' })]);
    expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
      teamCount: 0,
      playerCount: 0,
    });
    expect(() => database.deleteTeam({ projectId: project.id, id: deletedTeam.id })).toThrow(
      ApplicationError,
    );
    database.close();
  });

  test('atomically deletes selected project teams with their players', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Bulk team deletion',
      referenceDate: '2026-01-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved bulk team deletion',
      referenceDate: '2026-07-01',
    });
    const importTeams = (projectId: string, suffix: string): void => {
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId: `bulk-league-${suffix}`,
          name: `Bulk League ${suffix}`,
          sourceUrl: `https://example.test/bulk-league-${suffix}`,
        },
        teams: [
          {
            sourceId: `bulk-team-a-${suffix}`,
            name: `Bulk Team A ${suffix}`,
            sourceUrl: `https://example.test/bulk-team-a-${suffix}`,
            players: [
              { sourceId: `bulk-player-a1-${suffix}`, name: `Bulk Player A1 ${suffix}` },
              { sourceId: `bulk-player-a2-${suffix}`, name: `Bulk Player A2 ${suffix}` },
            ],
          },
          {
            sourceId: `bulk-team-b-${suffix}`,
            name: `Bulk Team B ${suffix}`,
            sourceUrl: `https://example.test/bulk-team-b-${suffix}`,
            players: [{ sourceId: `bulk-player-b-${suffix}`, name: `Bulk Player B ${suffix}` }],
          },
        ],
      });
    };
    importTeams(project.id, 'selected');
    importTeams(preservedProject.id, 'preserved');
    const selectedTeams = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows;
    const preservedTeam = database.listEntities({
      projectId: preservedProject.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows[0];

    expect(() =>
      database.deleteTeams({
        projectId: project.id,
        ids: [selectedTeams[0].id, preservedTeam.id],
      }),
    ).toThrow('One or more selected teams were not found.');
    expect(database.getProjectSummary(project.id)).toMatchObject({ teamCount: 2, playerCount: 3 });
    expect(() => database.deleteTeams({ projectId: project.id, ids: [] })).toThrow(
      'Choose at least one valid team.',
    );

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2033-01-01T00:00:00.000Z'));
    const summary = database.deleteTeams({
      projectId: project.id,
      ids: [...selectedTeams.map(({ id }) => id), selectedTeams[0].id],
    });
    vi.useRealTimers();

    expect(summary).toMatchObject({
      leagueCount: 1,
      teamCount: 0,
      playerCount: 0,
      updatedAt: '2033-01-01T00:00:00.000Z',
    });
    expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
      leagueCount: 1,
      teamCount: 2,
      playerCount: 3,
    });
    database.close();
  });

  test('deletes single and selected players within the requested project', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Player deletion',
      referenceDate: '2026-01-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved player deletion',
      referenceDate: '2026-07-01',
    });
    const importPlayers = (projectId: string, suffix: string): void => {
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        teams: [
          {
            sourceId: `player-team-${suffix}`,
            name: `Player Team ${suffix}`,
            sourceUrl: `https://example.test/player-team-${suffix}`,
            players: [
              { sourceId: `player-a-${suffix}`, name: `Player A ${suffix}` },
              { sourceId: `player-b-${suffix}`, name: `Player B ${suffix}` },
              { sourceId: `player-c-${suffix}`, name: `Player C ${suffix}` },
            ],
          },
        ],
      });
    };
    importPlayers(project.id, 'selected');
    importPlayers(preservedProject.id, 'preserved');
    const players = database.listEntities({
      projectId: project.id,
      entity: 'players',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows;
    const preservedPlayer = database.listEntities({
      projectId: preservedProject.id,
      entity: 'players',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows[0];

    expect(() =>
      database.deletePlayers({
        projectId: project.id,
        ids: [players[0].id, preservedPlayer.id],
      }),
    ).toThrow('One or more selected players were not found.');
    expect(() => database.deletePlayers({ projectId: project.id, ids: [] })).toThrow(
      'Choose at least one valid player.',
    );

    database.deletePlayer({ projectId: project.id, id: players[0].id });
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2034-01-01T00:00:00.000Z'));
    const summary = database.deletePlayers({
      projectId: project.id,
      ids: [players[1].id, players[2].id, players[1].id],
    });
    vi.useRealTimers();

    expect(summary).toMatchObject({
      leagueCount: 0,
      teamCount: 1,
      playerCount: 0,
      updatedAt: '2034-01-01T00:00:00.000Z',
    });
    expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
      teamCount: 1,
      playerCount: 3,
    });
    database.close();
  });
});
