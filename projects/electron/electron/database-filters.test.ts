import { describe, expect, test, vi } from 'vitest';

import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-filters', () => {
  test('filters league, team, and player pages by badge status before counting and pagination', () => {
    vi.useFakeTimers();
    const database = createDatabase();
    try {
      vi.setSystemTime(new Date('2026-01-24T12:00:00.000Z'));
      const project = database.createProject({
        name: 'Badge filters',
        referenceDate: '2026-07-24',
      });
      const importSnapshot = (suffix: string, label: string): void => {
        database.commitImport({
          projectId: project.id,
          sourceName: 'transfermarkt',
          operation: mergeOperation(),
          league: {
            sourceId: `league-${suffix}`,
            name: `${label} League`,
            sourceUrl: `https://example.test/league-${suffix}`,
          },
          teams: [
            {
              sourceId: `team-${suffix}`,
              name: `${label} Team`,
              sourceUrl: `https://example.test/team-${suffix}`,
              players: [{ sourceId: `player-${suffix}`, name: `${label} Player` }],
            },
          ],
        });
      };
      importSnapshot('old', 'Old');

      const statusAsOf = '2026-07-24T12:00:00.000Z';
      vi.setSystemTime(new Date('2026-07-14T12:00:00.000Z'));
      importSnapshot('recent', 'Recent');
      vi.setSystemTime(new Date(statusAsOf));
      importSnapshot('new', 'New');
      const customBadge = database.createCustomBadge({
        name: 'Review status',
        description: 'Included through the custom badge filter',
        color: 'blue',
      });

      for (const entity of ['leagues', 'teams', 'players'] as const) {
        const entityLabel = { leagues: 'League', teams: 'Team', players: 'Player' }[entity];
        const list = (
          statuses: ('new' | 'old')[],
          pageIndex = 0,
          pageSize = 25,
          statusSettings = { newDays: 3, oldMonths: 6 },
        ) =>
          database.listEntities({
            projectId: project.id,
            entity,
            pageIndex,
            pageSize,
            search: '',
            sort: 'name',
            direction: 'asc',
            statuses,
            statusAsOf,
            statusSettings,
          });

        expect(list(['new'])).toMatchObject({
          total: 1,
          rows: [expect.objectContaining({ name: `New ${entityLabel}` })],
        });
        expect(list(['old'])).toMatchObject({
          total: 1,
          rows: [expect.objectContaining({ name: `Old ${entityLabel}` })],
        });
        const oldRow = list([]).rows.find(({ name }) => name === `Old ${entityLabel}`);
        if (!oldRow) throw new Error('Old badge fixture is missing.');
        database.updateEntityCustomBadges({
          projectId: project.id,
          entity,
          ids: [oldRow.id],
          addBadgeIds: [customBadge.id],
          removeBadgeIds: [],
        });
        expect(
          database
            .listEntities({
              projectId: project.id,
              entity,
              pageIndex: 0,
              pageSize: 25,
              search: '',
              sort: 'name',
              direction: 'asc',
              statuses: ['new'],
              customBadgeIds: [customBadge.id],
              statusAsOf,
            })
            .rows.map(({ name }) => name),
        ).toEqual([`New ${entityLabel}`, `Old ${entityLabel}`]);

        const firstPage = list(['new', 'old'], 0, 1);
        const secondPage = list(['new', 'old'], 1, 1);
        expect(firstPage.total).toBe(2);
        expect(firstPage.rows).toHaveLength(1);
        expect(secondPage.total).toBe(2);
        expect(secondPage.rows).toHaveLength(1);

        expect(list(['new'], 0, 25, { newDays: 30, oldMonths: 6 }).total).toBe(2);
        expect(list(['old'], 0, 25, { newDays: 3, oldMonths: 1 }).total).toBe(1);
        expect(new Set([...firstPage.rows, ...secondPage.rows].map(({ name }) => name))).toEqual(
          new Set([`New ${entityLabel}`, `Old ${entityLabel}`]),
        );
      }

      const invalidRequest = {
        projectId: project.id,
        entity: 'leagues' as const,
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc' as const,
      };
      expect(
        database.listEntities({
          ...invalidRequest,
          statuses: ['new'],
          statusAsOf: 'not-a-timestamp',
        }).total,
      ).toBe(1);
      expect(
        database.listEntities({
          ...invalidRequest,
          statuses: ['not-a-status' as never],
          statusAsOf,
        }).total,
      ).toBe(3);
    } finally {
      database.close();
      vi.useRealTimers();
    }
  });

  test('sorts players by creation timestamp', () => {
    vi.useFakeTimers();
    try {
      const database = createDatabase();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      const project = database.createProject({
        name: 'Timestamp sort',
        referenceDate: '2026-01-01',
      });
      const request = {
        projectId: project.id,
        sourceName: 'transfermarkt' as const,
        operation: mergeOperation(),
        teams: [
          {
            sourceId: 'team',
            name: 'Team',
            sourceUrl: 'https://example.test/team',
            players: [{ sourceId: 'older', name: 'Older Player' }],
          },
        ],
      };
      database.commitImport(request);

      vi.setSystemTime(new Date('2026-01-02T00:00:00.000Z'));
      database.commitImport({
        ...request,
        teams: [
          {
            ...request.teams[0],
            players: [...request.teams[0].players, { sourceId: 'newer', name: 'Newer Player' }],
          },
        ],
      });

      const list = (direction: 'asc' | 'desc') =>
        database
          .listEntities({
            projectId: project.id,
            entity: 'players',
            pageIndex: 0,
            pageSize: 25,
            search: '',
            sort: 'createdAt',
            direction,
          })
          .rows.map((player) => player.name);
      expect(list('asc')).toEqual(['Older Player', 'Newer Player']);
      expect(list('desc')).toEqual(['Newer Player', 'Older Player']);
      expect(
        database
          .listEntities({
            projectId: project.id,
            entity: 'players',
            pageIndex: 0,
            pageSize: 25,
            search: '',
            sort: 'sourceId',
            direction: 'asc',
          })
          .rows.map((player) => player.name),
      ).toEqual(['Newer Player', 'Older Player']);
      database.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test('sorts players numerically by weight', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Weight sort',
      referenceDate: '2026-01-01',
    });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      teams: [
        {
          sourceId: 'team',
          name: 'Team',
          sourceUrl: 'https://example.test/team',
          players: [
            { sourceId: 'heavier', name: 'Heavier Player', weight: 82 },
            { sourceId: 'lighter', name: 'Lighter Player', weight: 75 },
          ],
        },
      ],
    });

    const list = (direction: 'asc' | 'desc') =>
      database
        .listEntities({
          projectId: project.id,
          entity: 'players',
          pageIndex: 0,
          pageSize: 25,
          search: '',
          sort: 'weight',
          direction,
        })
        .rows.map((player) => player.name);

    expect(list('asc')).toEqual(['Lighter Player', 'Heavier Player']);
    expect(list('desc')).toEqual(['Heavier Player', 'Lighter Player']);
    database.close();
  });
});
