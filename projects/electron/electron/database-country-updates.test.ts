import { describe, expect, test, vi } from 'vitest';

import type { League } from '../shared/contracts.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-country-updates', () => {
  test('atomically applies and clears a canonical country for selected teams', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Bulk team countries',
      referenceDate: '2026-01-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved bulk team countries',
      referenceDate: '2026-07-01',
    });
    const importTeam = (projectId: string, suffix: string): void => {
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        teams: [
          {
            sourceId: `country-team-${suffix}`,
            name: `Country Team ${suffix}`,
            sourceUrl: `https://example.test/country-team-${suffix}`,
            players: [],
          },
        ],
      });
    };
    importTeam(project.id, 'a');
    importTeam(project.id, 'b');
    importTeam(preservedProject.id, 'preserved');
    const teams = database.listEntities({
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
      database.updateTeamCountries({
        projectId: project.id,
        ids: [teams[0].id, preservedTeam.id],
        countryCode3: 'CZE',
      }),
    ).toThrow('One or more selected teams were not found.');
    expect(() =>
      database.updateTeamCountries({
        projectId: project.id,
        ids: teams.map(({ id }) => id),
        countryCode3: 'invalid',
      }),
    ).toThrow('Choose a valid country or leave it empty.');

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2034-01-01T00:00:00.000Z'));
    const summary = database.updateTeamCountries({
      projectId: project.id,
      ids: [...teams.map(({ id }) => id), teams[0].id],
      countryCode3: 'CZE',
    });
    vi.useRealTimers();

    expect(summary.updatedAt).toBe('2034-01-01T00:00:00.000Z');
    for (const team of teams) {
      expect(
        database.getEntity({ projectId: project.id, entity: 'teams', id: team.id }),
      ).toMatchObject({
        countryName: 'Czech Republic',
        countryCode2: 'CZ',
        countryCode3: 'CZE',
        updatedAt: '2034-01-01T00:00:00.000Z',
      });
    }

    database.updateTeamCountries({
      projectId: project.id,
      ids: teams.map(({ id }) => id),
    });
    for (const team of teams) {
      expect(
        database.getEntity({ projectId: project.id, entity: 'teams', id: team.id }),
      ).toMatchObject({
        countryName: undefined,
        countryCode2: undefined,
        countryCode3: undefined,
      });
    }
    expect(
      database.getEntity({
        projectId: preservedProject.id,
        entity: 'teams',
        id: preservedTeam.id,
      }),
    ).toMatchObject({ countryName: undefined });
    database.close();
  });

  test('atomically applies and clears a canonical country for selected leagues', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Bulk league countries',
      referenceDate: '2026-01-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved bulk countries',
      referenceDate: '2026-07-01',
    });
    const importLeague = (projectId: string, suffix: string): void => {
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId: `country-${suffix}`,
          name: `Country League ${suffix}`,
          sourceUrl: `https://example.test/country-${suffix}`,
        },
        teams: [
          {
            sourceId: `country-team-${suffix}`,
            name: `Country Team ${suffix}`,
            sourceUrl: `https://example.test/country-team-${suffix}`,
            players: [],
          },
        ],
      });
    };
    importLeague(project.id, 'a');
    importLeague(project.id, 'b');
    importLeague(preservedProject.id, 'other');
    const leagues = database.listEntities({
      projectId: project.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: '',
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
      database.updateLeagueCountries({
        projectId: project.id,
        ids: [leagues[0].id, preservedLeague.id],
        countryCode3: 'CZE',
      }),
    ).toThrow('One or more selected leagues were not found.');
    expect(() =>
      database.updateLeagueCountries({
        projectId: project.id,
        ids: leagues.map(({ id }) => id),
        countryCode3: 'invalid',
      }),
    ).toThrow('Choose a valid country or leave it empty.');
    expect(
      database.getEntity({ projectId: project.id, entity: 'leagues', id: leagues[0].id }),
    ).toMatchObject({ countryName: undefined });

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2032-01-01T00:00:00.000Z'));
    const summary = database.updateLeagueCountries({
      projectId: project.id,
      ids: leagues.map(({ id }) => id),
      countryCode3: 'CZE',
    });
    vi.useRealTimers();

    expect(summary.updatedAt).toBe('2032-01-01T00:00:00.000Z');
    for (const league of leagues) {
      expect(
        database.getEntity({ projectId: project.id, entity: 'leagues', id: league.id }),
      ).toMatchObject({
        countryName: 'Czech Republic',
        countryCode2: 'CZ',
        countryCode3: 'CZE',
        updatedAt: '2032-01-01T00:00:00.000Z',
      });
    }

    database.updateLeagueCountries({
      projectId: project.id,
      ids: leagues.map(({ id }) => id),
    });
    for (const league of leagues) {
      expect(
        database.getEntity({ projectId: project.id, entity: 'leagues', id: league.id }),
      ).toMatchObject({
        countryName: undefined,
        countryCode2: undefined,
        countryCode3: undefined,
      });
    }
    expect(
      database.getEntity({
        projectId: preservedProject.id,
        entity: 'leagues',
        id: preservedLeague.id,
      }),
    ).toMatchObject({ countryName: undefined });
    database.close();
  });

  test('validates, preserves, sorts, and filters optional league tiers', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'League tiers',
      referenceDate: '2026-01-01',
    });
    const otherProject = database.createProject({
      name: 'Other league tiers',
      referenceDate: '2026-07-01',
    });
    const importLeague = (projectId: string, suffix: string): void => {
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId: `tier-${suffix}`,
          name: `Tier League ${suffix}`,
          sourceUrl: `https://example.test/tier-${suffix}`,
        },
        teams: [
          {
            sourceId: `tier-team-${suffix}`,
            name: `Tier Team ${suffix}`,
            sourceUrl: `https://example.test/tier-team-${suffix}`,
            players: [],
          },
        ],
      });
    };
    importLeague(project.id, 'a');
    importLeague(project.id, 'b');
    importLeague(project.id, 'unset');
    importLeague(otherProject.id, 'other');
    const leagues = database.listEntities({
      projectId: project.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows;
    const otherLeague = database.listEntities({
      projectId: otherProject.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows[0];

    for (const tier of [0, 1.5, 11]) {
      expect(() =>
        database.updateLeagueTiers({
          projectId: project.id,
          ids: [leagues[0].id],
          tier,
        }),
      ).toThrow('Choose a tier from 1 to 10 or leave it empty.');
    }
    expect(() =>
      database.updateLeagueTiers({
        projectId: project.id,
        ids: [leagues[0].id, otherLeague.id],
        tier: 2,
      }),
    ).toThrow('One or more selected leagues were not found.');

    const first = leagues[0];
    expect(
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'leagues',
        id: first.id,
        name: first.name,
        sourceId: first.sourceId,
        tier: 3,
      }),
    ).toMatchObject({ tier: 3 });
    database.updateLeagueTiers({
      projectId: project.id,
      ids: [leagues[1].id],
      tier: 7,
    });

    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'tier',
        direction: 'asc',
      }).rows as League[],
    ).toEqual([
      expect.objectContaining({ tier: undefined }),
      expect.objectContaining({ tier: 3 }),
      expect.objectContaining({ tier: 7 }),
    ]);
    expect(
      database.listEntityFilterOptions({ projectId: project.id, entity: 'leagues' }),
    ).toMatchObject({
      tiers: [3, 7],
      hasLeaguesWithoutTier: true,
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
          tiers: [3],
          includeLeaguesWithoutTier: true,
        })
        .rows.map(({ name }) => name),
    ).toEqual(['Tier League a', 'Tier League unset']);

    importLeague(project.id, 'a');
    expect(
      database.getEntity({ projectId: project.id, entity: 'leagues', id: first.id }),
    ).toMatchObject({ tier: 3 });

    database.updateLeagueTiers({ projectId: project.id, ids: [first.id] });
    expect(
      database.getEntity({ projectId: project.id, entity: 'leagues', id: first.id }),
    ).toMatchObject({ tier: undefined });
    expect(
      database.getEntity({
        projectId: otherProject.id,
        entity: 'leagues',
        id: otherLeague.id,
      }),
    ).toMatchObject({ tier: undefined });
    database.close();
  });
});
