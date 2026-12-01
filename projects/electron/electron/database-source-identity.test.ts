import { describe, expect, test } from 'vitest';

import type { CommitImportRequest } from '../shared/contracts.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';
import { ApplicationError } from './errors.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-source-identity', () => {
  test('edits source identity and team relationships with project-scoped validation', () => {
    const { database, project, premier, championship, chanceLiga, bundesliga } =
      createSourceIdentityFixture();
    const updatedLeague = database.updateEntityMetadata({
      projectId: project.id,
      entity: 'leagues',
      id: premier.id,
      name: 'Premier League renamed',
      countryCode3: 'ENG',
      sourceId: 'GBX',
      season: '2026',
    });
    expect(updatedLeague).toMatchObject({
      id: premier.id,
      sourceId: 'GBX',
      countryName: 'England',
      countryCode2: 'GB',
      countryCode3: 'ENG',
      season: '2026',
      sourceUrl: 'https://www.transfermarkt.com/slug/startseite/wettbewerb/GBX/plus?saison_id=2026',
    });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'leagues',
        pageIndex: 0,
        pageSize: 25,
        search: 'England',
        sort: 'leagueCountry',
        direction: 'asc',
      }).rows,
    ).toEqual([expect.objectContaining({ id: premier.id, countryCode3: 'ENG' })]);
    expect(() =>
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'leagues',
        id: premier.id,
        name: 'Invalid country',
        countryCode3: 'XXX',
        sourceId: 'GBX',
        season: '2026',
      }),
    ).toThrow('Choose a valid country or leave it empty.');
    const team = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: 'Premier',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    expect(
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: team.id,
        name: 'Moved team',
        countryCode3: 'CZE',
        sourceId: 'moved-team',
        season: '2026',
        leagueId: championship.id,
      }),
    ).toMatchObject({
      id: team.id,
      leagueId: championship.id,
      sourceId: 'moved-team',
      countryName: 'Czech Republic',
      countryCode2: 'CZ',
      countryCode3: 'CZE',
    });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: 'Czech Republic',
        sort: 'teamCountry',
        direction: 'asc',
      }).rows,
    ).toEqual([expect.objectContaining({ id: team.id, countryCode3: 'CZE' })]);
    expect(() =>
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: team.id,
        name: 'Invalid country',
        countryCode3: 'XXX',
        sourceId: 'moved-team',
        season: '2026',
        leagueId: championship.id,
      }),
    ).toThrow('Choose a valid country or leave it empty.');
    expect(() =>
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: team.id,
        name: 'Invalid move',
        sourceId: 'moved-team',
        season: '2026',
        leagueId: bundesliga.id,
      }),
    ).toThrow(ApplicationError);
    expect(() =>
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: team.id,
        name: 'Invalid cross-source move',
        sourceId: 'moved-team',
        season: '2026',
        leagueId: chanceLiga.id,
      }),
    ).toThrow('A team can only belong to a league from the same provider.');
    expect(
      database.getEntity({ projectId: project.id, entity: 'teams', id: team.id }),
    ).toMatchObject({
      name: 'Moved team',
      sourceId: 'moved-team',
      leagueId: championship.id,
      countryCode3: 'CZE',
    });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: {
        kind: 'synchronize',
        target: { entity: 'teams', id: team.id },
        options: {
          absentPlayers: 'keep',
          overridePlayerNames: false,
          playerTeamConflicts: 'move',
        },
      },
      teams: [
        {
          sourceId: 'moved-team',
          name: 'Incoming team name',
          season: '2026',
          sourceUrl: 'https://example.test/team',
          players: [],
        },
      ],
    });
    expect(
      database.getEntity({ projectId: project.id, entity: 'teams', id: team.id }),
    ).toMatchObject({ countryCode3: 'CZE' });
    expect(
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: team.id,
        name: 'Unassigned team',
        sourceId: 'moved-team',
        season: '2026',
      }),
    ).toMatchObject({ id: team.id, leagueId: undefined, countryCode3: undefined });
    expect(() =>
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'leagues',
        id: premier.id,
        name: 'Duplicate',
        sourceId: 'GB2',
      }),
    ).toThrow(ApplicationError);
    database.close();
  });

  test('keeps or moves team and player ownership without creating player copies', () => {
    const context = createOwnershipFixture();
    assertMergeTeamOwnership(context);
    assertMergePlayerOwnership(context);
    assertLeagueSyncOwnership(context);
    assertTeamSyncOwnership(context);
    context.database.close();
  });

  test('consolidates legacy player copies on import and rejects ambiguous incoming squads', () => {
    const database = createDatabase();
    const project = database.createProject({ name: 'Legacy copies', referenceDate: '2026-01-01' });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      teams: [
        {
          sourceId: 'team-a',
          name: 'Team A',
          sourceUrl: 'team-a',
          players: [{ sourceId: 'player', name: 'Older copy' }],
        },
        { sourceId: 'team-b', name: 'Team B', sourceUrl: 'team-b', players: [] },
      ],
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
    const teamA = teams.find((team) => team.sourceId === 'team-a');
    const teamB = teams.find((team) => team.sourceId === 'team-b');
    if (!teamA || !teamB) throw new Error('Expected test teams.');
    const sqlite = (
      database as unknown as {
        database: {
          prepare(sql: string): { run(values: Record<string, string>): unknown };
        };
      }
    ).database;
    sqlite
      .prepare(
        `INSERT INTO players(
           id, project_id, team_id, source_name, source_id, name, created_at, updated_at
         )
         VALUES (
           $id, $projectId, $teamId, 'transfermarkt', $sourceId, $name, $createdAt, $updatedAt
         )`,
      )
      .run({
        id: 'legacy-copy',
        projectId: project.id,
        teamId: teamB.id,
        sourceId: 'player',
        name: 'Newest legacy copy',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2099-01-01T00:00:00.000Z',
      });
    const request: CommitImportRequest = {
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: {
        kind: 'merge',
        options: {
          existingRecords: 'keep',
          teamLeagueConflicts: 'keep',
          playerTeamConflicts: 'keep',
        },
      },
      teams: [
        {
          sourceId: 'team-a',
          name: 'Team A',
          sourceUrl: 'team-a',
          players: [{ sourceId: 'player', name: 'Incoming player' }],
        },
      ],
    };
    const preview = database.previewImportChanges(request);
    expect(preview.conflicts.playerTeamConflicts[0]).toMatchObject({ legacyCopyCount: 2 });
    expect(preview.changes.players).toMatchObject({ moved: 1, deduplicated: 1 });
    database.commitImport(request);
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
    ).toEqual([expect.objectContaining({ name: 'Newest legacy copy', teamId: teamA.id })]);

    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      teams: [
        {
          sourceId: 'team-a',
          name: 'Team A',
          sourceUrl: 'team-a',
          players: [{ name: 'Unknown identity' }],
        },
        {
          sourceId: 'team-b',
          name: 'Team B',
          sourceUrl: 'team-b',
          players: [{ name: 'Unknown identity' }],
        },
      ],
    });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: 'Unknown identity',
        sort: 'name',
        direction: 'asc',
      }).rows,
    ).toHaveLength(2);

    const duplicateRequest: CommitImportRequest = {
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      teams: [
        {
          sourceId: 'team-a',
          name: 'Team A',
          sourceUrl: 'team-a',
          players: [{ sourceId: 'duplicate', name: 'Duplicate player' }],
        },
        {
          sourceId: 'team-b',
          name: 'Team B',
          sourceUrl: 'team-b',
          players: [{ sourceId: 'duplicate', name: 'Duplicate player' }],
        },
      ],
    };
    expect(() => database.previewImportChanges(duplicateRequest)).toThrow(
      /selected for multiple teams/,
    );
    database.close();
  });
});

const createOwnershipFixture = () => {
  const database = createDatabase();
  const project = database.createProject({ name: 'Ownership', referenceDate: '2026-01-01' });
  const importLeague = (leagueId: string, teamId: string, playerId?: string) =>
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      league: { sourceId: leagueId, name: `League ${leagueId}`, sourceUrl: leagueId },
      teams: [
        {
          sourceId: teamId,
          name: `Team ${teamId}`,
          sourceUrl: teamId,
          players: playerId ? [{ sourceId: playerId, name: 'Shared player' }] : [],
        },
      ],
    });
  importLeague('A', 'team-a', 'player');
  importLeague('B', 'team-b');
  const leagues = database.listEntities({
    projectId: project.id,
    entity: 'leagues',
    pageIndex: 0,
    pageSize: 25,
    search: '',
    sort: 'name',
    direction: 'asc',
  }).rows;
  const leagueA = leagues.find((league) => league.sourceId === 'A');
  const leagueB = leagues.find((league) => league.sourceId === 'B');
  if (!leagueA || !leagueB) throw new Error('Expected test leagues.');
  const findTeam = (sourceId: string) =>
    database
      .listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: sourceId,
        sort: 'name',
        direction: 'asc',
      })
      .rows.find((team) => team.sourceId === sourceId);

  return { database, project, leagueA, leagueB, findTeam };
};
type OwnershipFixture = ReturnType<typeof createOwnershipFixture>;

const assertMergeTeamOwnership = ({
  database,
  project,
  leagueA,
  leagueB,
  findTeam,
}: OwnershipFixture) => {
  const teamMove: CommitImportRequest = {
    projectId: project.id,
    sourceName: 'transfermarkt' as const,
    operation: {
      kind: 'merge',
      options: {
        existingRecords: 'refresh',
        teamLeagueConflicts: 'keep',
        playerTeamConflicts: 'move',
      },
    },
    league: { sourceId: 'B', name: 'League B', sourceUrl: 'B' },
    teams: [{ sourceId: 'team-a', name: 'Team A', sourceUrl: 'team-a', players: [] }],
  };
  expect(database.previewImportChanges(teamMove).conflicts.teamLeagueConflicts).toHaveLength(1);
  database.commitImport(teamMove);
  expect(findTeam('team-a')).toMatchObject({ leagueId: leagueA.id });
  if (teamMove.operation.kind !== 'merge') throw new Error('Expected merge operation.');
  teamMove.operation.options.teamLeagueConflicts = 'move';
  database.commitImport(teamMove);
  expect(findTeam('team-a')).toMatchObject({ leagueId: leagueB.id });
};

const assertMergePlayerOwnership = ({ database, project, findTeam }: OwnershipFixture) => {
  const playerMove: CommitImportRequest = {
    projectId: project.id,
    sourceName: 'transfermarkt' as const,
    operation: {
      kind: 'merge',
      options: {
        existingRecords: 'refresh',
        teamLeagueConflicts: 'move',
        playerTeamConflicts: 'keep',
      },
    },
    teams: [
      {
        sourceId: 'team-b',
        name: 'Team B',
        sourceUrl: 'team-b',
        players: [{ sourceId: 'player', name: 'Shared player' }],
      },
    ],
  };
  expect(database.previewImportChanges(playerMove).conflicts.playerTeamConflicts).toHaveLength(1);
  database.commitImport(playerMove);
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
  ).toEqual([expect.objectContaining({ teamId: findTeam('team-a')?.id })]);
  playerMove.operation.options.playerTeamConflicts = 'move';
  database.commitImport(playerMove);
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
  ).toEqual([expect.objectContaining({ teamId: findTeam('team-b')?.id })]);
};

const assertLeagueSyncOwnership = ({
  database,
  project,
  leagueA,
  leagueB,
  findTeam,
}: OwnershipFixture) => {
  const leagueSync: CommitImportRequest = {
    projectId: project.id,
    sourceName: 'transfermarkt' as const,
    operation: {
      kind: 'synchronize',
      target: { entity: 'leagues', id: leagueA.id },
      options: {
        absentTeams: 'keep',
        absentPlayers: 'keep',
        overrideTeamNames: false,
        overridePlayerNames: false,
        teamLeagueConflicts: 'keep',
        playerTeamConflicts: 'keep',
      },
    },
    league: { sourceId: 'A', name: 'League A', sourceUrl: 'A' },
    teams: [{ sourceId: 'team-a', name: 'Team A', sourceUrl: 'team-a', players: [] }],
  };
  expect(database.previewImportChanges(leagueSync).conflicts.teamLeagueConflicts).toHaveLength(1);
  database.commitImport(leagueSync);
  expect(findTeam('team-a')).toMatchObject({ leagueId: leagueB.id });
  if (
    leagueSync.operation.kind !== 'synchronize' ||
    !('teamLeagueConflicts' in leagueSync.operation.options)
  ) {
    throw new Error('Expected league synchronization.');
  }
  leagueSync.operation.options.teamLeagueConflicts = 'move';
  database.commitImport(leagueSync);
  expect(findTeam('team-a')).toMatchObject({ leagueId: leagueA.id });
};

const assertTeamSyncOwnership = ({ database, project, findTeam }: OwnershipFixture) => {
  const teamA = findTeam('team-a');
  if (!teamA) throw new Error('Expected team A.');
  const teamSync: CommitImportRequest = {
    projectId: project.id,
    sourceName: 'transfermarkt' as const,
    operation: {
      kind: 'synchronize',
      target: { entity: 'teams', id: teamA.id },
      options: {
        absentPlayers: 'keep',
        overridePlayerNames: false,
        playerTeamConflicts: 'keep',
      },
    },
    teams: [
      {
        sourceId: 'team-a',
        name: 'Team A',
        sourceUrl: 'team-a',
        players: [{ sourceId: 'player', name: 'Shared player' }],
      },
    ],
  };
  expect(database.previewImportChanges(teamSync).conflicts.playerTeamConflicts).toHaveLength(1);
  database.commitImport(teamSync);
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
  ).toEqual([expect.objectContaining({ teamId: findTeam('team-b')?.id })]);
  teamSync.operation.options.playerTeamConflicts = 'move';
  database.commitImport(teamSync);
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
  ).toEqual([expect.objectContaining({ teamId: teamA.id })]);
};

const createSourceIdentityFixture = () => {
  const database = createDatabase();
  const project = database.createProject({ name: '2026/1', referenceDate: '2026-01-01' });
  const otherProject = database.createProject({ name: '2026/2', referenceDate: '2026-07-01' });
  const importLeague = (projectId: string, sourceId: string, name: string) =>
    database.commitImport({
      projectId,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      league: { sourceId, name, sourceUrl: `https://example.test/${sourceId}` },
      teams: [
        {
          sourceId: `${sourceId}-team`,
          name: `${name} team`,
          sourceUrl: `https://example.test/${sourceId}-team`,
          players: [],
        },
      ],
    });
  importLeague(project.id, 'GB1', 'Premier League');
  importLeague(project.id, 'GB2', 'Championship');
  importLeague(otherProject.id, 'DE1', 'Bundesliga');
  database.commitImport({
    projectId: project.id,
    sourceName: 'soccerway',
    operation: mergeOperation(),
    league: {
      sourceId: 'czech-republic/chance-liga/standings/bNFMkskm',
      name: 'Chance Liga',
      sourceUrl: 'https://example.test/chance-liga',
    },
    teams: [
      {
        sourceId: 'slavia-prague/viXGgnyB',
        name: 'Slavia Prague',
        sourceUrl: 'https://example.test/slavia-prague',
        players: [],
      },
    ],
  });
  const projectLeagues = database.listEntities({
    projectId: project.id,
    entity: 'leagues',
    pageIndex: 0,
    pageSize: 25,
    search: '',
    sort: 'name',
    direction: 'asc',
  }).rows;
  const premier = projectLeagues.find((league) => league.sourceId === 'GB1');
  const championship = projectLeagues.find((league) => league.sourceId === 'GB2');
  const chanceLiga = projectLeagues.find((league) => league.sourceName === 'soccerway');
  const bundesliga = database.listEntities({
    projectId: otherProject.id,
    entity: 'leagues',
    pageIndex: 0,
    pageSize: 25,
    search: '',
    sort: 'name',
    direction: 'asc',
  }).rows[0];
  if (!premier || !championship || !chanceLiga) throw new Error('League fixtures missing.');

  return { database, project, premier, championship, chanceLiga, bundesliga };
};
