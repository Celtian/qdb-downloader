import { describe, expect, test, vi } from 'vitest';

import { mergeOperation, setupDatabaseTests } from './database.testing.js';
import { ApplicationError } from './errors.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-league-deletion', () => {
  test.each(['league-only', 'league-and-teams'] as const)(
    'deletes a project-scoped league using the %s mode',
    (mode) => {
      const database = createDatabase();
      const project = database.createProject({
        name: `League deletion ${mode}`,
        referenceDate: '2026-01-01',
      });
      const preservedProject = database.createProject({
        name: `Preserved league project ${mode}`,
        referenceDate: '2026-07-01',
      });
      database.commitImport({
        projectId: project.id,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId: 'league-delete',
          name: 'Delete League',
          sourceUrl: 'https://example.test/delete-league',
        },
        teams: [
          {
            sourceId: 'delete-team-one',
            name: 'Delete Team One',
            sourceUrl: 'https://example.test/delete-team-one',
            players: [
              { sourceId: 'delete-player-one', name: 'Delete Player One' },
              { sourceId: 'delete-player-two', name: 'Delete Player Two' },
            ],
          },
          {
            sourceId: 'delete-team-two',
            name: 'Delete Team Two',
            sourceUrl: 'https://example.test/delete-team-two',
            players: [{ sourceId: 'delete-player-three', name: 'Delete Player Three' }],
          },
        ],
      });
      database.commitImport({
        projectId: project.id,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId: 'league-keep',
          name: 'Keep League',
          sourceUrl: 'https://example.test/keep-league',
        },
        teams: [
          {
            sourceId: 'keep-team',
            name: 'Keep Team',
            sourceUrl: 'https://example.test/keep-team',
            players: [{ sourceId: 'keep-player', name: 'Keep Player' }],
          },
        ],
      });
      const deletedLeague = database.listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: 'Delete League',
        sort: 'name',
        direction: 'asc',
      }).rows[0];
      expect(deletedLeague).toMatchObject({
        name: 'Delete League',
        teamCount: 2,
        playerCount: 3,
      });
      expect(
        database.getEntity({
          projectId: project.id,
          entity: 'leagues',
          id: deletedLeague.id,
        }),
      ).toMatchObject({ teamCount: 2, playerCount: 3 });
      expect(() =>
        database.deleteLeague({
          projectId: preservedProject.id,
          id: deletedLeague.id,
          mode,
        }),
      ).toThrow(ApplicationError);
      expect(() =>
        database.deleteLeague({
          projectId: project.id,
          id: deletedLeague.id,
          mode: 'invalid' as never,
        }),
      ).toThrow('Choose a valid league deletion option.');

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2030-01-01T00:00:00.000Z'));
      const summary = database.deleteLeague({
        projectId: project.id,
        id: deletedLeague.id,
        mode,
      });
      vi.useRealTimers();

      expect(summary).toMatchObject({
        id: project.id,
        leagueCount: 1,
        teamCount: mode === 'league-only' ? 3 : 1,
        playerCount: mode === 'league-only' ? 4 : 1,
        updatedAt: '2030-01-01T00:00:00.000Z',
      });
      const teams = database.listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows;
      expect(teams.map((team) => team.name)).toEqual(
        mode === 'league-only'
          ? ['Delete Team One', 'Delete Team Two', 'Keep Team']
          : ['Keep Team'],
      );
      if (mode === 'league-only') {
        expect(teams.filter((team) => team.name.startsWith('Delete'))).toEqual([
          expect.objectContaining({ leagueId: undefined, playerCount: 2 }),
          expect.objectContaining({ leagueId: undefined, playerCount: 1 }),
        ]);
      }
      expect(
        database
          .listEntities({
            projectId: project.id,
            entity: 'players',
            pageIndex: 0,
            pageSize: 25,
            search: '',
            sort: 'name',
            direction: 'asc',
          })
          .rows.map((player) => player.name),
      ).toEqual(
        mode === 'league-only'
          ? ['Delete Player One', 'Delete Player Three', 'Delete Player Two', 'Keep Player']
          : ['Keep Player'],
      );
      expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
        leagueCount: 0,
        teamCount: 0,
        playerCount: 0,
      });
      expect(() =>
        database.deleteLeague({ projectId: project.id, id: deletedLeague.id, mode }),
      ).toThrow(ApplicationError);
      database.close();
    },
  );

  test.each(['league-only', 'league-and-teams'] as const)(
    'atomically deletes selected leagues using the %s mode',
    (mode) => {
      const database = createDatabase();
      const project = database.createProject({
        name: `Bulk league deletion ${mode}`,
        referenceDate: '2026-01-01',
      });
      const preservedProject = database.createProject({
        name: `Preserved bulk deletion ${mode}`,
        referenceDate: '2026-07-01',
      });
      const importLeague = (projectId: string, suffix: string, name: string): void => {
        database.commitImport({
          projectId,
          sourceName: 'transfermarkt',
          operation: mergeOperation(),
          league: {
            sourceId: `league-${suffix}`,
            name,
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
      };
      importLeague(project.id, 'a', 'Delete League A');
      importLeague(project.id, 'b', 'Delete League B');
      importLeague(project.id, 'keep', 'Keep League');
      importLeague(preservedProject.id, 'other', 'Other Project League');
      const selectedLeagues = database.listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: 'Delete League',
        sort: 'name',
        direction: 'asc',
      }).rows;
      const preservedLeague = database.listEntities({
        projectId: preservedProject.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows[0];

      expect(() =>
        database.deleteLeagues({
          projectId: project.id,
          ids: [selectedLeagues[0].id, preservedLeague.id],
          mode,
        }),
      ).toThrow('One or more selected leagues were not found.');
      expect(database.getProjectSummary(project.id).leagueCount).toBe(3);
      expect(() => database.deleteLeagues({ projectId: project.id, ids: [], mode })).toThrow(
        'Choose at least one valid league.',
      );

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2031-01-01T00:00:00.000Z'));
      const summary = database.deleteLeagues({
        projectId: project.id,
        ids: [...selectedLeagues.map(({ id }) => id), selectedLeagues[0].id],
        mode,
      });
      vi.useRealTimers();

      expect(summary).toMatchObject({
        leagueCount: 1,
        teamCount: mode === 'league-only' ? 3 : 1,
        playerCount: mode === 'league-only' ? 3 : 1,
        updatedAt: '2031-01-01T00:00:00.000Z',
      });
      expect(
        database
          .listEntities({
            projectId: project.id,
            entity: 'leagues',
            pageIndex: 0,
            pageSize: 25,
            search: '',
            sort: 'name',
            direction: 'asc',
          })
          .rows.map(({ name }) => name),
      ).toEqual(['Keep League']);
      const teams = database.listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows;
      expect(teams.map(({ name }) => name)).toEqual(
        mode === 'league-only' ? ['Team a', 'Team b', 'Team keep'] : ['Team keep'],
      );
      if (mode === 'league-only') {
        expect(teams.filter(({ name }) => name !== 'Team keep')).toEqual([
          expect.objectContaining({ leagueId: undefined }),
          expect.objectContaining({ leagueId: undefined }),
        ]);
      }
      expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
        leagueCount: 1,
        teamCount: 1,
        playerCount: 1,
      });
      database.close();
    },
  );
});
