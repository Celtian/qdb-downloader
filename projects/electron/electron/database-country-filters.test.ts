import { describe, expect, test } from 'vitest';

import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-country-filters', () => {
  test('lists and combines project-scoped league country filters', () => {
    const database = createDatabase();
    const project = database.createProject({ name: 'Countries', referenceDate: '2026-01-01' });
    const otherProject = database.createProject({
      name: 'Other countries',
      referenceDate: '2026-07-01',
    });
    const importLeague = (
      projectId: string,
      sourceId: string,
      name: string,
      season: string,
    ): void => {
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId,
          name,
          season,
          sourceUrl: `https://example.test/${sourceId}`,
        },
        teams: [
          {
            sourceId: `${sourceId}-team`,
            name: `${name} Team`,
            season,
            sourceUrl: `https://example.test/${sourceId}-team`,
            players: [],
          },
        ],
      });
    };
    importLeague(project.id, 'league-a', 'Alpha League', '2026');
    importLeague(project.id, 'league-b', 'Championship', '2025');
    importLeague(project.id, 'league-c', 'Scottish League', '2026');
    importLeague(project.id, 'league-d', 'Unassigned League', '2026');
    importLeague(otherProject.id, 'league-e', 'Other League', '2026');

    const updateCountry = (projectId: string, sourceId: string, countryCode3: string): void => {
      const league = database
        .listEntities({
          projectId,
          entity: 'leagues',
          pageIndex: 0,
          pageSize: 25,
          search: '',
          sort: 'name',
          direction: 'asc',
        })
        .rows.find((row) => row.sourceId === sourceId);
      if (!league || !('season' in league)) throw new Error(`League ${sourceId} is missing.`);
      database.updateEntityMetadata({
        projectId,
        entity: 'leagues',
        id: league.id,
        name: league.name,
        sourceId: league.sourceId,
        countryCode3,
        season: league.season,
      });
    };
    updateCountry(project.id, 'league-a', 'ENG');
    updateCountry(project.id, 'league-b', 'ENG');
    updateCountry(project.id, 'league-c', 'SCO');
    updateCountry(otherProject.id, 'league-e', 'PRT');
    const alphaLeague = database
      .listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      })
      .rows.find(({ sourceId }) => sourceId === 'league-a');
    if (!alphaLeague) throw new Error('Alpha League is missing.');
    database.updateLeagueTiers({
      projectId: project.id,
      ids: [alphaLeague.id],
      tier: 2,
    });

    expect(database.listEntityFilterOptions({ projectId: project.id, entity: 'leagues' })).toEqual({
      entity: 'leagues',
      sourceNames: ['transfermarkt'],
      countries: [
        { name: 'England', code: 'GB-ENG' },
        { name: 'Scotland', code: 'GB-SCT' },
      ],
      seasons: ['2025', '2026'],
      tiers: [2],
      hasLeaguesWithoutTier: true,
      customBadges: [],
    });
    const teamFilterOptions = database.listEntityFilterOptions({
      projectId: project.id,
      entity: 'teams',
    });
    if (teamFilterOptions.entity !== 'teams') throw new Error('Team filter options are missing.');
    expect(
      teamFilterOptions.leagues.map(({ name, countryName, countryCode, tier }) => ({
        name,
        countryName,
        countryCode,
        tier,
      })),
    ).toEqual([
      { name: 'Alpha League', countryName: 'England', countryCode: 'GB-ENG', tier: 2 },
      {
        name: 'Championship',
        countryName: 'England',
        countryCode: 'GB-ENG',
        tier: undefined,
      },
      {
        name: 'Scottish League',
        countryName: 'Scotland',
        countryCode: 'GB-SCT',
        tier: undefined,
      },
      {
        name: 'Unassigned League',
        countryName: undefined,
        countryCode: undefined,
        tier: undefined,
      },
    ]);
    expect(
      database.listEntityFilterOptions({ projectId: otherProject.id, entity: 'leagues' }),
    ).toMatchObject({
      countries: [{ name: 'Portugal', code: 'PT' }],
    });
    const otherTeamFilterOptions = database.listEntityFilterOptions({
      projectId: otherProject.id,
      entity: 'teams',
    });
    if (otherTeamFilterOptions.entity !== 'teams') {
      throw new Error('Other team filter options are missing.');
    }
    expect(otherTeamFilterOptions.leagues).toHaveLength(1);
    expect(otherTeamFilterOptions.leagues[0]).toMatchObject({
      name: 'Other League',
      countryName: 'Portugal',
      countryCode: 'PT',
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
          sourceNames: ['transfermarkt'],
          seasons: ['2026'],
          countries: ['england', 'SCOTLAND'],
        })
        .rows.map((row) => row.name),
    ).toEqual(['Alpha League', 'Scottish League']);
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).total,
    ).toBe(4);
    database.close();
  });

  test('lists and combines project-scoped team country filters', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Team countries',
      referenceDate: '2026-01-01',
    });
    const otherProject = database.createProject({
      name: 'Other team countries',
      referenceDate: '2026-07-01',
    });
    const importLeague = (
      projectId: string,
      sourceId: string,
      leagueName: string,
      season: string,
      teamName: string,
    ): void => {
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt',
        operation: mergeOperation(),
        league: {
          sourceId,
          name: leagueName,
          season,
          sourceUrl: `https://example.test/${sourceId}`,
        },
        teams: [
          {
            sourceId: `${sourceId}-team`,
            name: teamName,
            season,
            sourceUrl: `https://example.test/${sourceId}-team`,
            players: [],
          },
        ],
      });
    };
    importLeague(project.id, 'league-a', 'Alpha League', '2026', 'Alpha FC');
    importLeague(project.id, 'league-b', 'Beta League', '2025', 'Beta FC');
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      teams: [
        {
          sourceId: 'independent',
          name: 'Independent FC',
          season: '2026',
          sourceUrl: 'https://example.test/independent',
          players: [],
        },
      ],
    });
    database.commitImport({
      projectId: otherProject.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      teams: [
        {
          sourceId: 'other-team',
          name: 'Other FC',
          season: '2026',
          sourceUrl: 'https://example.test/other-team',
          players: [],
        },
      ],
    });

    const listTeams = (projectId: string) =>
      database.listEntities({
        projectId,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows;
    const updateCountry = (projectId: string, sourceId: string, countryCode3: string): void => {
      const team = listTeams(projectId).find((row) => row.sourceId === sourceId);
      if (!team) throw new Error(`Team ${sourceId} is missing.`);
      database.updateEntityMetadata({
        projectId,
        entity: 'teams',
        id: team.id,
        name: team.name,
        sourceId: team.sourceId,
        countryCode3,
        season: 'season' in team ? team.season : undefined,
        leagueId: 'leagueId' in team ? team.leagueId : undefined,
      });
    };
    updateCountry(project.id, 'league-a-team', 'ENG');
    updateCountry(project.id, 'league-b-team', 'SCO');
    updateCountry(project.id, 'independent', 'ENG');
    updateCountry(otherProject.id, 'other-team', 'PRT');

    expect(
      database.listEntityFilterOptions({ projectId: project.id, entity: 'teams' }),
    ).toMatchObject({
      countries: [
        { name: 'England', code: 'GB-ENG' },
        { name: 'Scotland', code: 'GB-SCT' },
      ],
    });
    expect(
      database.listEntityFilterOptions({ projectId: otherProject.id, entity: 'teams' }),
    ).toMatchObject({
      countries: [{ name: 'Portugal', code: 'PT' }],
    });
    expect(
      database
        .listEntities({
          projectId: project.id,
          entity: 'teams',
          pageIndex: 0,
          pageSize: 25,
          search: '',
          sort: 'name',
          direction: 'asc',
          countries: ['england', 'SCOTLAND'],
        })
        .rows.map((row) => row.name),
    ).toEqual(['Alpha FC', 'Beta FC', 'Independent FC']);

    const teamOptions = database.listEntityFilterOptions({
      projectId: project.id,
      entity: 'teams',
    });
    if (teamOptions.entity !== 'teams') throw new Error('Team options are missing.');
    const leagueA = teamOptions.leagues.find(({ sourceId }) => sourceId === 'league-a');
    if (!leagueA) throw new Error('League A is missing.');
    expect(
      database
        .listEntities({
          projectId: project.id,
          entity: 'teams',
          pageIndex: 0,
          pageSize: 25,
          search: '',
          sort: 'name',
          direction: 'asc',
          sourceNames: ['transfermarkt'],
          leagueIds: [leagueA.id],
          includeTeamsWithoutLeague: true,
          seasons: ['2026'],
          countries: ['England'],
        })
        .rows.map((row) => row.name),
    ).toEqual(['Alpha FC', 'Independent FC']);
    database.close();
  });
});
