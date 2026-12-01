import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test, vi } from 'vitest';

import type { CommitImportRequest } from '../shared/contracts.js';
import { SnapshotDatabase } from './database.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';
import { ApplicationError } from './errors.js';

const { createDatabase, createDatabasePath } = setupDatabaseTests();
describe('SnapshotDatabase — database-provider-identity', () => {
  test('deletes selected source data with mixed-source descendants and preserves other projects', () => {
    const path = createDatabasePath();
    let database = new SnapshotDatabase(path);
    const project = database.createProject({
      name: 'Source deletion',
      referenceDate: '2026-01-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved project',
      referenceDate: '2026-07-01',
    });
    const importSource = (
      projectId: string,
      sourceName: 'transfermarkt' | 'soccerway',
      suffix: string,
    ) =>
      database.commitImport({
        projectId,
        sourceName,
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
    importSource(project.id, 'transfermarkt', 'transfer');
    importSource(project.id, 'soccerway', 'soccer');
    importSource(preservedProject.id, 'transfermarkt', 'preserved');
    const transferLeague = database.listEntities({
      projectId: project.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: 'League transfer',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    const soccerTeam = database.listEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: 'Team soccer',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    expect(transferLeague.id).toBeTruthy();
    expect(soccerTeam.id).toBeTruthy();
    database.close();

    const rawDatabase = new DatabaseSync(path);
    rawDatabase
      .prepare('UPDATE teams SET league_id = $leagueId WHERE id = $teamId')
      .run({ leagueId: transferLeague.id, teamId: soccerTeam.id });
    rawDatabase
      .prepare(
        `UPDATE players SET source_name = 'worldfootball'
         WHERE project_id = $projectId AND source_id = 'player-transfer'`,
      )
      .run({ projectId: project.id });
    rawDatabase
      .prepare(
        `UPDATE players SET source_name = 'transfermarkt'
         WHERE project_id = $projectId AND source_id = 'player-soccer'`,
      )
      .run({ projectId: project.id });
    rawDatabase.close();
    database = new SnapshotDatabase(path);

    const preview = database.previewSourceDataDeletion({
      projectId: project.id,
      sourceNames: ['transfermarkt', 'eurofotbal', 'transfermarkt'],
    });

    expect(preview).toEqual({ leagues: 1, teams: 1, players: 2 });
    expect(database.getProjectSummary(project.id)).toMatchObject({
      leagueCount: 2,
      teamCount: 2,
      playerCount: 2,
      sourceNames: ['transfermarkt', 'soccerway', 'worldfootball'],
    });

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2030-01-01T00:00:00.000Z'));
    const result = database.deleteSourceData({
      projectId: project.id,
      sourceNames: ['transfermarkt', 'eurofotbal', 'transfermarkt'],
    });
    vi.useRealTimers();

    expect(result.deleted).toEqual(preview);
    expect(result.project).toMatchObject({
      id: project.id,
      leagueCount: 1,
      teamCount: 1,
      playerCount: 0,
      sourceNames: ['soccerway'],
      updatedAt: '2030-01-01T00:00:00.000Z',
    });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows,
    ).toEqual([
      expect.objectContaining({
        id: soccerTeam.id,
        sourceName: 'soccerway',
        leagueId: undefined,
      }),
    ]);
    expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
      leagueCount: 1,
      teamCount: 1,
      playerCount: 1,
      sourceNames: ['transfermarkt'],
    });
    database.close();
  });

  test('rejects empty or unsupported source deletion requests', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Invalid source deletion',
      referenceDate: '2026-01-01',
    });

    expect(() => database.deleteSourceData({ projectId: project.id, sourceNames: [] })).toThrow(
      ApplicationError,
    );
    expect(() =>
      database.previewSourceDataDeletion({ projectId: project.id, sourceNames: [] }),
    ).toThrow(ApplicationError);
    expect(() =>
      database.deleteSourceData({
        projectId: project.id,
        sourceNames: ['unsupported' as never],
      }),
    ).toThrow(ApplicationError);
    expect(() =>
      database.previewSourceDataDeletion({
        projectId: project.id,
        sourceNames: ['unsupported' as never],
      }),
    ).toThrow(ApplicationError);
    expect(database.getProjectSummary(project.id)).toMatchObject({
      leagueCount: 0,
      teamCount: 0,
      playerCount: 0,
    });
    database.close();
  });

  test('isolates projects, pages data, and deduplicates imports without a season', () => {
    const database = createDatabase();
    const first = database.createProject({ name: '2026/1', referenceDate: '2026-01-01' });
    const second = database.createProject({ name: '2026/2', referenceDate: '2026-07-01' });
    const request = {
      projectId: first.id,
      sourceName: 'transfermarkt' as const,
      operation: mergeOperation(),
      league: {
        sourceId: 'GB1',
        name: 'Premier League',
        sourceUrl: 'https://www.transfermarkt.com/premier-league/startseite/wettbewerb/GB1',
      },
      teams: [
        {
          sourceId: '281',
          name: 'Manchester City',
          sourceUrl: 'https://www.transfermarkt.com/manchester-city/startseite/verein/281',
          players: [{ sourceId: '1', name: 'One, Player' }],
        },
      ],
    };

    database.commitImport(request);
    database.commitImport(request);
    expect(database.getProjectSummary(first.id)).toMatchObject({
      leagueCount: 1,
      teamCount: 1,
      playerCount: 1,
      sourceNames: ['transfermarkt'],
    });
    expect(database.getProjectSummary(second.id)).toMatchObject({
      leagueCount: 0,
      teamCount: 0,
      playerCount: 0,
      sourceNames: [],
    });
    expect(database.listProjects()).toEqual([
      expect.objectContaining({
        id: second.id,
        leagueCount: 0,
        teamCount: 0,
        playerCount: 0,
        sourceNames: [],
      }),
      expect.objectContaining({
        id: first.id,
        leagueCount: 1,
        teamCount: 1,
        playerCount: 1,
        sourceNames: ['transfermarkt'],
      }),
    ]);
    const page = database.listEntities({
      projectId: first.id,
      entity: 'players',
      pageIndex: 0,
      pageSize: 1,
      search: 'One',
      sort: 'name',
      direction: 'asc',
    });
    expect(page.total).toBe(1);
    expect(page.rows[0]?.name).toBe('One, Player');
    const leagues = database.listEntities({
      projectId: first.id,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'teamCount',
      direction: 'desc',
    });
    const teams = database.listEntities({
      projectId: first.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'playerCount',
      direction: 'desc',
    });
    expect(leagues.rows[0]).toMatchObject({ name: 'Premier League', teamCount: 1 });
    expect(teams.rows[0]).toMatchObject({ name: 'Manchester City', playerCount: 1 });
    database.close();
  });

  test('keeps provider identities independent, derives URLs, and filters every entity by source', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Provider identities',
      referenceDate: '2026-01-01',
    });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      league: {
        sourceId: 'CZ1',
        name: 'Czech First League',
        season: '2026',
        sourceUrl: 'https://ignored.test/transfermarkt-league',
      },
      teams: [
        {
          sourceId: '281',
          name: 'Transfermarkt Team',
          season: '2026',
          sourceUrl: 'https://ignored.test/transfermarkt-team',
          players: [{ sourceId: 'shared-player', name: 'Transfermarkt Player' }],
        },
      ],
    });
    const soccerwayRequest: CommitImportRequest = {
      projectId: project.id,
      sourceName: 'soccerway',
      operation: mergeOperation(),
      league: {
        sourceId: 'czech-republic/chance-liga/standings/bNFMkskm',
        name: 'Chance Liga',
        sourceUrl: 'https://ignored.test/soccerway-league',
      },
      teams: [
        {
          sourceId: 'slavia-prague/viXGgnyB',
          name: 'Soccerway Team',
          sourceUrl: 'https://ignored.test/soccerway-team',
          players: [{ sourceId: 'shared-player', name: 'Soccerway Player' }],
        },
      ],
    };
    database.commitImport(soccerwayRequest);
    database.commitImport(soccerwayRequest);
    const worldFootballRequest: CommitImportRequest = {
      projectId: project.id,
      sourceName: 'worldfootball',
      operation: mergeOperation(),
      league: {
        sourceId: 'co7093/mexico-lp---serie-b',
        name: 'Mexico LP - Serie B',
        sourceUrl: 'https://ignored.test/worldfootball-league',
      },
      teams: [
        {
          sourceId: 'te237557/artesanos-metepec',
          name: 'WorldFootball Team',
          sourceUrl: 'https://ignored.test/worldfootball-team',
          players: [{ sourceId: 'pe599828/oscar-altamirano', name: 'WorldFootball Player' }],
        },
      ],
    };
    database.commitImport(worldFootballRequest);
    database.commitImport(worldFootballRequest);
    const eurofotbalRequest: CommitImportRequest = {
      projectId: project.id,
      sourceName: 'eurofotbal',
      operation: mergeOperation(),
      league: {
        sourceId: 'chance-liga/2026-2027',
        name: 'Chance Liga',
        sourceUrl: 'https://ignored.test/eurofotbal-league',
      },
      teams: [
        {
          sourceId: 'cesko/sparta-praha',
          name: 'Eurofotbal Team',
          sourceUrl: 'https://ignored.test/eurofotbal-team',
          players: [{ sourceId: 'cesko/example-player', name: 'Eurofotbal Player' }],
        },
      ],
    };
    database.commitImport(eurofotbalRequest);
    database.commitImport(eurofotbalRequest);

    expect(database.getProjectSummary(project.id)).toMatchObject({
      leagueCount: 4,
      teamCount: 4,
      playerCount: 4,
    });
    const listBySource = (
      entity: 'leagues' | 'teams' | 'players',
      sourceName: 'soccerway' | 'worldfootball' | 'eurofotbal',
    ) =>
      database.listEntities({
        projectId: project.id,
        entity,
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
        sourceNames: [sourceName, 'invalid' as never],
      });
    const soccerwayLeague = listBySource('leagues', 'soccerway').rows[0];
    const soccerwayTeam = listBySource('teams', 'soccerway').rows[0];
    const soccerwayPlayer = listBySource('players', 'soccerway').rows[0];
    expect(soccerwayLeague).toMatchObject({
      sourceName: 'soccerway',
      sourceId: 'czech-republic/chance-liga/standings/bNFMkskm',
      season: undefined,
      sourceUrl:
        'https://www.soccerway.com/czech-republic/chance-liga/standings/bNFMkskm/standings/overall/',
    });
    expect(soccerwayTeam).toMatchObject({
      sourceName: 'soccerway',
      sourceId: 'slavia-prague/viXGgnyB',
      season: undefined,
      sourceUrl: 'https://www.soccerway.com/team/slavia-prague/viXGgnyB/squad/',
    });
    expect(
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: soccerwayTeam.id,
        name: 'Soccerway Team',
        sourceId: 'sparta-prague/hM8p0S1x',
        season: '2027',
      }),
    ).toMatchObject({
      sourceName: 'soccerway',
      sourceId: 'sparta-prague/hM8p0S1x',
      season: undefined,
      sourceUrl: 'https://www.soccerway.com/team/sparta-prague/hM8p0S1x/squad/',
    });
    expect(soccerwayPlayer).toMatchObject({
      sourceName: 'soccerway',
      sourceId: 'shared-player',
      sourceUrl: 'https://www.soccerway.com/player/shared-player/',
    });
    const worldFootballLeague = listBySource('leagues', 'worldfootball').rows[0];
    const worldFootballTeam = listBySource('teams', 'worldfootball').rows[0];
    const worldFootballPlayer = listBySource('players', 'worldfootball').rows[0];
    expect(worldFootballLeague).toMatchObject({
      sourceName: 'worldfootball',
      sourceId: 'co7093/mexico-lp---serie-b',
      season: undefined,
      sourceUrl: 'https://www.worldfootball.net/competition/co7093/mexico-lp---serie-b/',
    });
    expect(worldFootballTeam).toMatchObject({
      sourceName: 'worldfootball',
      sourceId: 'te237557/artesanos-metepec',
      season: undefined,
      sourceUrl: 'https://www.worldfootball.net/teams/te237557/artesanos-metepec/squad/',
    });
    expect(worldFootballPlayer).toMatchObject({
      sourceName: 'worldfootball',
      sourceId: 'pe599828/oscar-altamirano',
      sourceUrl: 'https://www.worldfootball.net/person/pe599828/oscar-altamirano/',
    });
    expect(
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: worldFootballTeam.id,
        name: 'WorldFootball Team',
        sourceId: 'te162876/sporting-caneramy',
        season: '2027',
      }),
    ).toMatchObject({
      sourceId: 'te162876/sporting-caneramy',
      season: undefined,
      sourceUrl: 'https://www.worldfootball.net/teams/te162876/sporting-caneramy/squad/',
    });
    const eurofotbalLeague = listBySource('leagues', 'eurofotbal').rows[0];
    const eurofotbalTeam = listBySource('teams', 'eurofotbal').rows[0];
    const eurofotbalPlayer = listBySource('players', 'eurofotbal').rows[0];
    expect(eurofotbalLeague).toMatchObject({
      sourceName: 'eurofotbal',
      sourceId: 'chance-liga/2026-2027',
      season: undefined,
      sourceUrl: 'https://www.eurofotbal.cz/chance-liga/2026-2027/tabulky/',
    });
    expect(eurofotbalTeam).toMatchObject({
      sourceName: 'eurofotbal',
      sourceId: 'cesko/sparta-praha',
      season: undefined,
      sourceUrl: 'https://www.eurofotbal.cz/kluby/cesko/sparta-praha/soupiska',
    });
    expect(eurofotbalPlayer).toMatchObject({
      sourceName: 'eurofotbal',
      sourceId: 'cesko/example-player',
    });
    expect(eurofotbalPlayer).not.toHaveProperty('sourceUrl');
    expect(
      database.updateEntityMetadata({
        projectId: project.id,
        entity: 'teams',
        id: eurofotbalTeam.id,
        name: 'Eurofotbal Team',
        sourceId: 'cesko/slavia-praha',
        season: '2027',
      }),
    ).toMatchObject({
      sourceId: 'cesko/slavia-praha',
      season: undefined,
      sourceUrl: 'https://www.eurofotbal.cz/kluby/cesko/slavia-praha/soupiska',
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
        sourceNames: ['transfermarkt'],
      }).rows[0],
    ).toMatchObject({
      sourceName: 'transfermarkt',
      sourceId: 'shared-player',
    });
    for (const entity of ['leagues', 'teams', 'players'] as const) {
      expect(
        database.listEntityFilterOptions({ projectId: project.id, entity }).sourceNames,
      ).toEqual(['eurofotbal', 'soccerway', 'transfermarkt', 'worldfootball']);
    }
    if (!soccerwayRequest.league) throw new Error('Expected a Soccerway league fixture.');
    const soccerwayImportLeague = soccerwayRequest.league;
    expect(() =>
      database.commitImport({
        ...soccerwayRequest,
        league: { ...soccerwayImportLeague, season: '2026' },
      }),
    ).toThrow('Soccerway imports do not support seasons.');
    if (!worldFootballRequest.league) throw new Error('Expected a WorldFootball league fixture.');
    const worldFootballImportLeague = worldFootballRequest.league;
    expect(() =>
      database.commitImport({
        ...worldFootballRequest,
        league: { ...worldFootballImportLeague, season: '2026' },
      }),
    ).toThrow('WorldFootball imports do not support seasons.');
    if (!eurofotbalRequest.league) throw new Error('Expected a Eurofotbal league fixture.');
    const eurofotbalImportLeague = eurofotbalRequest.league;
    expect(() =>
      database.commitImport({
        ...eurofotbalRequest,
        league: { ...eurofotbalImportLeague, season: '2026' },
      }),
    ).toThrow('Eurofotbal imports do not support seasons.');
    database.close();
  });
});
