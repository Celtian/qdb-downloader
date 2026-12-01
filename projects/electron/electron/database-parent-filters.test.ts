import { describe, expect, test } from 'vitest';

import type { CommitImportRequest, Player, Team } from '../shared/contracts.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-parent-filters', () => {
  test('filters teams and players by multiple parents, including teams without a league', () => {
    const { database, project, teams, leagueA, leagueB, teamA, teamB, otherTeam } =
      createParentFilterFixture();
    expect((teams as Team[]).map((team) => team.leagueName)).toEqual([
      'alpha League',
      'Beta League',
      undefined,
    ]);

    const teamsByLeague = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'leagueName',
      direction: 'desc',
    });
    expect(teamsByLeague.rows.map((team) => team.name)).toEqual([
      'Beta City',
      'Alpha United',
      'Independent Alpha',
    ]);

    const leaguePage = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 1,
      search: '',
      sort: 'name',
      direction: 'asc',
      leagueIds: [leagueA.id, leagueB.id, leagueA.id],
    });
    expect(leaguePage.total).toBe(2);
    expect(leaguePage.rows).toHaveLength(1);

    const legacyLeaguePage = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
      leagueId: leagueA.id,
    });
    expect(legacyLeaguePage.rows.map((team) => team.name)).toEqual(['Alpha United']);

    const mixedPage = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: 'Alpha',
      sort: 'name',
      direction: 'asc',
      leagueIds: [leagueA.id],
      includeTeamsWithoutLeague: true,
    });
    expect(mixedPage.rows.map((team) => team.name)).toEqual(['Alpha United', 'Independent Alpha']);

    const detachedPage = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
      leagueIds: [],
      includeTeamsWithoutLeague: true,
    });
    expect(detachedPage.rows.map((team) => team.name)).toEqual(['Independent Alpha']);

    const playerPage = database.listEntities({
      projectId: project.id,
      entity: 'players',
      pageIndex: 0,
      pageSize: 25,
      search: 'Selected',
      sort: 'name',
      direction: 'asc',
      teamIds: [teamA.id, teamB.id, otherTeam.id, teamA.id],
    });
    expect(playerPage.rows.map((player) => player.name)).toEqual(['Selected One', 'Selected Two']);
    expect((playerPage.rows as Player[]).map((player) => player.teamName)).toEqual([
      'Alpha United',
      'Beta City',
    ]);
    expect((playerPage.rows as Player[]).map((player) => player.leagueName)).toEqual([
      'alpha League',
      'Beta League',
    ]);

    const playersByTeam = database.listEntities({
      projectId: project.id,
      entity: 'players',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'teamName',
      direction: 'desc',
    });
    expect((playersByTeam.rows as Player[]).map((player) => player.teamName)).toEqual([
      'Independent Alpha',
      'Beta City',
      'Alpha United',
    ]);

    const playersByLeague = database.listEntities({
      projectId: project.id,
      entity: 'players',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'leagueName',
      direction: 'desc',
    });
    expect(playersByLeague.rows.map((player) => player.name)).toEqual([
      'Selected Two',
      'Selected One',
      'Independent Player',
    ]);
    expect((playersByLeague.rows as Player[]).map((player) => player.leagueName)).toEqual([
      'Beta League',
      'alpha League',
      undefined,
    ]);

    const legacyPlayerPage = database.listEntities({
      projectId: project.id,
      entity: 'players',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
      teamId: teamB.id,
    });
    expect(legacyPlayerPage.rows.map((player) => player.name)).toEqual(['Selected Two']);

    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
        leagueIds: [],
      }).total,
    ).toBe(3);
    database.close();
  });

  test('lists project-scoped filter options and combines categorical entity filters', () => {
    const database = createDatabase();
    const project = database.createProject({ name: 'Facets', referenceDate: '2026-01-01' });
    const otherProject = database.createProject({
      name: 'Other facets',
      referenceDate: '2026-07-01',
    });
    const importLeague = (
      projectId: string,
      leagueId: string,
      leagueName: string,
      season: string,
      teamId: string,
      teamName: string,
      players: CommitImportRequest['teams'][number]['players'],
    ) =>
      database.commitImport({
        projectId,
        sourceName: 'transfermarkt' as const,
        operation: mergeOperation(),
        league: {
          sourceId: leagueId,
          name: leagueName,
          season,
          sourceUrl: `https://example.test/${leagueId}`,
        },
        teams: [
          {
            sourceId: teamId,
            name: teamName,
            season,
            sourceUrl: `https://example.test/${teamId}`,
            players,
          },
        ],
      });
    importLeague(project.id, 'league-z', 'Zulu League', '2025', 'team-b', 'Beta FC', [
      {
        sourceId: 'player-a',
        name: 'Attacker One',
        countryName: 'Senegal',
        countryCode2: 'SN',
        position: 'ATTACKER',
        positionDetail: 'ST',
        foot: 'RIGHT',
      },
      {
        sourceId: 'player-b',
        name: 'Defender One',
        countryName: 'Guinea',
        countryCode2: 'GN',
        position: 'DEFENDER',
        positionDetail: 'CB',
        foot: 'LEFT',
      },
    ]);
    importLeague(project.id, 'league-a', 'alpha League', '2026', 'team-a', 'Alpha FC', [
      {
        sourceId: 'player-c',
        name: 'Midfielder One',
        countryName: 'Senegal',
        countryCode2: 'SN',
        position: 'MIDFIELDER',
        positionDetail: 'CAM',
        foot: 'LEFT',
      },
    ]);
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      teams: [
        {
          sourceId: 'independent',
          name: 'Independent',
          season: '2024',
          sourceUrl: 'https://example.test/independent',
          players: [],
        },
      ],
    });
    importLeague(otherProject.id, 'other', 'Other League', '2030', 'other-team', 'Other FC', [
      {
        sourceId: 'other-player',
        name: 'Other Player',
        countryName: 'Portugal',
        countryCode2: 'PT',
        position: 'GOALKEEPER',
        positionDetail: 'GK',
        foot: 'RIGHT',
      },
    ]);

    expect(database.listEntityFilterOptions({ projectId: project.id, entity: 'leagues' })).toEqual({
      entity: 'leagues',
      sourceNames: ['transfermarkt'],
      countries: [],
      seasons: ['2025', '2026'],
      tiers: [],
      hasLeaguesWithoutTier: true,
      customBadges: [],
    });
    const teamOptions = database.listEntityFilterOptions({
      projectId: project.id,
      entity: 'teams',
    });
    expect(teamOptions).toMatchObject({
      entity: 'teams',
      hasTeamsWithoutLeague: true,
      seasons: ['2024', '2025', '2026'],
      leagues: [
        { sourceId: 'league-a', name: 'alpha League' },
        { sourceId: 'league-z', name: 'Zulu League' },
      ],
    });
    const playerOptions = database.listEntityFilterOptions({
      projectId: project.id,
      entity: 'players',
    });
    expect(playerOptions).toMatchObject({
      entity: 'players',
      teams: [{ name: 'Alpha FC' }, { name: 'Beta FC' }, { name: 'Independent' }],
      nationalities: [
        { name: 'Guinea', code: 'GN' },
        { name: 'Senegal', code: 'SN' },
      ],
      positions: ['DEFENDER', 'MIDFIELDER', 'ATTACKER'],
      positionDetails: ['CB', 'CAM', 'ST'],
      feet: ['LEFT', 'RIGHT'],
    });

    const leagueRows = database.listEntities({
      projectId: project.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
      seasons: ['2026', '2026', ''],
    }).rows;
    expect(leagueRows.map((row) => row.name)).toEqual(['alpha League']);
    const betaTeam =
      playerOptions.entity === 'players'
        ? playerOptions.teams.find((team) => team.name === 'Beta FC')
        : undefined;
    const zuluLeague =
      teamOptions.entity === 'teams'
        ? teamOptions.leagues.find((league) => league.name === 'Zulu League')
        : undefined;
    if (!betaTeam || !zuluLeague) throw new Error('Filter option fixture missing.');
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
          leagueIds: [zuluLeague.id],
          seasons: ['2025'],
        })
        .rows.map((row) => row.name),
    ).toEqual(['Beta FC']);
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
          teamIds: [betaTeam.id],
          nationalities: ['senegal', 'Guinea'],
          positions: ['ATTACKER'],
          positionDetails: ['ST'],
          feet: ['RIGHT'],
        })
        .rows.map((row) => row.name),
    ).toEqual(['Attacker One']);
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
          positions: ['DEFENDER', 'ATTACKER'],
          positionDetails: ['CB', 'ST'],
        })
        .rows.map((row) => row.name),
    ).toEqual(['Attacker One', 'Defender One']);
    expect(
      database
        .listEntities({
          projectId: project.id,
          entity: 'players',
          pageIndex: 0,
          pageSize: 25,
          search: '',
          sort: 'positionDetail',
          direction: 'asc',
        })
        .rows.map((row) => row.name),
    ).toEqual(['Midfielder One', 'Defender One', 'Attacker One']);
    expect(
      database.listEntityFilterOptions({ projectId: otherProject.id, entity: 'players' }),
    ).toMatchObject({
      nationalities: [{ name: 'Portugal', code: 'PT' }],
      positions: ['GOALKEEPER'],
      positionDetails: ['GK'],
    });
    database.close();
  });
});

const createParentFilterFixture = () => {
  const database = createDatabase();
  const project = database.createProject({ name: 'Filtered', referenceDate: '2026-01-01' });
  const otherProject = database.createProject({ name: 'Other', referenceDate: '2026-07-01' });
  const importLeague = ({
    projectId,
    leagueId,
    leagueName,
    teamId,
    teamName,
    playerName,
  }: {
    projectId: string;
    leagueId: string;
    leagueName: string;
    teamId: string;
    teamName: string;
    playerName: string;
  }) =>
    database.commitImport({
      projectId,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      league: {
        sourceId: leagueId,
        name: leagueName,
        sourceUrl: `https://example.test/${leagueId}`,
      },
      teams: [
        {
          sourceId: teamId,
          name: teamName,
          sourceUrl: `https://example.test/${teamId}`,
          players: [{ sourceId: `player-${teamId}`, name: playerName }],
        },
      ],
    });
  importLeague({
    projectId: project.id,
    leagueId: 'league-a',
    leagueName: 'alpha League',
    teamId: 'team-a',
    teamName: 'Alpha United',
    playerName: 'Selected One',
  });
  importLeague({
    projectId: project.id,
    leagueId: 'league-b',
    leagueName: 'Beta League',
    teamId: 'team-b',
    teamName: 'Beta City',
    playerName: 'Selected Two',
  });
  database.commitImport({
    projectId: project.id,
    sourceName: 'transfermarkt' as const,
    operation: mergeOperation(),
    teams: [
      {
        sourceId: 'team-independent',
        name: 'Independent Alpha',
        sourceUrl: 'https://example.test/team-independent',
        players: [{ sourceId: 'player-independent', name: 'Independent Player' }],
      },
    ],
  });
  importLeague({
    projectId: otherProject.id,
    leagueId: 'league-other',
    leagueName: 'Other League',
    teamId: 'team-other',
    teamName: 'Other Team',
    playerName: 'Other Player',
  });
  const list = (projectId: string, entity: 'leagues' | 'teams') =>
    database.listEntities({
      projectId,
      entity,
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows;
  const leagues = list(project.id, 'leagues');
  const teams = list(project.id, 'teams');
  const leagueA = leagues.find((league) => league.name === 'alpha League');
  const leagueB = leagues.find((league) => league.name === 'Beta League');
  const teamA = teams.find((team) => team.name === 'Alpha United');
  const teamB = teams.find((team) => team.name === 'Beta City');
  const otherTeam = list(otherProject.id, 'teams')[0];
  if (!leagueA || !leagueB || !teamA || !teamB) {
    throw new Error('Filter fixture missing.');
  }

  return { database, project, teams, leagueA, leagueB, teamA, teamB, otherTeam };
};
