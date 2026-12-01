import { describe, expect, test } from 'vitest';

import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-team-combination', () => {
  test('combines teams across providers and preserves canonical data after source deletion', () => {
    const database = createDatabase();
    const project = database.createProject({ name: 'Combined', referenceDate: '2026-07-01' });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      league: {
        sourceId: 'tm-league',
        name: 'Ceska Liga',
        sourceUrl: 'league',
      },
      teams: [
        {
          sourceId: 'tm-team',
          name: 'Cesky Team',
          sourceUrl: 'team',
          players: [
            {
              sourceId: 'tm-player',
              name: 'Ondrej Kolar',
              firstName: 'Ondrej',
              lastName: 'Kolar',
              birthdate: '1994-10-17',
              height: 193,
            },
          ],
        },
      ],
    });
    database.commitImport({
      projectId: project.id,
      sourceName: 'soccerway',
      operation: mergeOperation(),
      league: {
        sourceId: 'sw-league',
        name: 'Česká Liga',
        sourceUrl: 'league',
      },
      teams: [
        {
          sourceId: 'sw-team',
          name: 'Český Team',
          sourceUrl: 'team',
          players: [
            {
              sourceId: 'sw-player',
              name: 'Ondřej Kolář',
              firstName: 'Ondřej',
              lastName: 'Kolář',
              birthdate: '1994-10-17',
              height: 192,
            },
          ],
        },
      ],
    });
    const candidates = database.listCombineTeamCandidates({
      projectId: project.id,
      search: '',
    });
    const preview = database.previewTeamCombination({
      projectId: project.id,
      sourceTeamIds: candidates.map(({ id }) => id),
    });
    expect(preview.matchGroups).toHaveLength(1);
    expect(preview.matchGroups[0].players).toHaveLength(2);

    const result = database.commitTeamCombination({
      projectId: project.id,
      sourceTeamIds: candidates.map(({ id }) => id),
      league: {
        kind: 'create',
        sourceLeagueIds: preview.sourceLeagues.map(({ id }) => id),
        resolutions: {},
      },
      matchGroups: preview.matchGroups,
      selectedPlayerGroupIds: preview.matchGroups.map(({ id }) => id),
      teamResolutions: {},
      playerResolutions: {},
    });
    expect(result.team).toMatchObject({
      name: 'Český Team',
      needsReview: false,
    });
    expect(result.league).toMatchObject({ name: 'Česká Liga' });
    expect(result.team.sources).toHaveLength(2);
    expect(result.players).toEqual([
      expect.objectContaining({
        name: 'Ondřej Kolář',
        firstName: 'Ondřej',
        lastName: 'Kolář',
        height: 193,
      }),
    ]);
    expect(database.getProjectSummary(project.id)).toMatchObject({
      combinedLeagueCount: 1,
      combinedTeamCount: 1,
      combinedPlayerCount: 1,
    });

    database.deleteSourceData({
      projectId: project.id,
      sourceNames: ['transfermarkt'],
    });
    const combinedTeams = database.listCombinedEntities({
      projectId: project.id,
      entity: 'teams',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    });
    expect(combinedTeams.rows).toEqual([
      expect.objectContaining({
        name: 'Český Team',
        needsReview: true,
        sources: expect.arrayContaining([
          expect.objectContaining({ sourceName: 'transfermarkt', available: false }),
        ]),
      }),
    ]);
    database.close();
  });

  test('validates selected player groups and removes deselected canonical players on recombine', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Selected combined players',
      referenceDate: '2026-07-01',
    });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      league: {
        sourceId: 'tm-selected-league',
        name: 'Selected League',
        sourceUrl: 'league',
      },
      teams: [
        {
          sourceId: 'tm-selected-team',
          name: 'Selected Team',
          sourceUrl: 'team',
          players: [
            {
              sourceId: 'tm-selected-one',
              name: 'Selected One',
              birthdate: '2000-01-01',
            },
            {
              sourceId: 'tm-selected-two',
              name: 'Selected Two',
            },
          ],
        },
      ],
    });
    const sourceTeam = database.listCombineTeamCandidates({
      projectId: project.id,
      sourceName: 'transfermarkt',
      search: 'Selected Team',
    })[0];
    const preview = database.previewTeamCombination({
      projectId: project.id,
      sourceTeamIds: [sourceTeam.id],
    });
    const groupIds = preview.matchGroups.map(({ id }) => id);
    const commit = (selectedPlayerGroupIds: string[]) =>
      database.commitTeamCombination({
        projectId: project.id,
        sourceTeamIds: [sourceTeam.id],
        league: { kind: 'none' },
        matchGroups: preview.matchGroups,
        selectedPlayerGroupIds,
        teamResolutions: {},
        playerResolutions: {},
      });

    expect(() => commit([])).toThrow('Select at least one project player.');
    expect(() => commit([groupIds[0], 'unknown-group'])).toThrow(
      'Selected player groups are invalid.',
    );
    expect(() => commit([groupIds[0], groupIds[0]])).toThrow('Selected player groups are invalid.');

    const imported = commit(groupIds);
    expect(imported.players).toHaveLength(2);
    expect(imported.addedPlayers).toBe(2);

    const recombinePreview = database.previewTeamCombination({
      projectId: project.id,
      combinedTeamId: imported.team.id,
      sourceTeamIds: [sourceTeam.id],
    });
    const retainedGroupId = recombinePreview.matchGroups[0].id;
    const recombined = database.commitTeamCombination({
      projectId: project.id,
      combinedTeamId: imported.team.id,
      sourceTeamIds: [sourceTeam.id],
      league: { kind: 'none' },
      matchGroups: recombinePreview.matchGroups,
      selectedPlayerGroupIds: [retainedGroupId],
      teamResolutions: {},
      playerResolutions: {},
    });

    expect(recombined.players).toHaveLength(1);
    expect(recombined.addedPlayers).toBe(0);
    expect(recombined.updatedPlayers).toBe(1);
    expect(recombined.deletedPlayers).toBe(1);
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).total,
    ).toBe(2);
    database.close();
  });

  test('imports one source team into combined data and later recombines it', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Single-source combined import',
      referenceDate: '2026-07-01',
    });
    database.commitImport({
      projectId: project.id,
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      league: {
        sourceId: 'tm-league',
        name: 'Czech First League',
        sourceUrl: 'tm-league-url',
      },
      teams: [
        {
          sourceId: 'tm-team',
          name: 'Solo Team',
          sourceUrl: 'tm-team-url',
          players: [
            {
              sourceId: 'tm-player',
              name: 'Player One',
              birthdate: '2000-01-01',
              height: 180,
            },
          ],
        },
      ],
    });

    const transfermarktTeam = database.listCombineTeamCandidates({
      projectId: project.id,
      sourceName: 'transfermarkt',
      search: 'Solo Team',
    })[0];
    const preview = database.previewTeamCombination({
      projectId: project.id,
      sourceTeamIds: [transfermarktTeam.id],
    });
    expect(preview.sourceTeams).toEqual([
      expect.objectContaining({ id: transfermarktTeam.id, sourceName: 'transfermarkt' }),
    ]);
    expect(preview.matchGroups).toEqual([
      expect.objectContaining({
        automatic: false,
        players: [expect.objectContaining({ sourceId: 'tm-player' })],
      }),
    ]);

    const imported = database.commitTeamCombination({
      projectId: project.id,
      sourceTeamIds: [transfermarktTeam.id],
      league: {
        kind: 'create',
        sourceLeagueIds: preview.sourceLeagues.map(({ id }) => id),
        resolutions: {},
      },
      matchGroups: preview.matchGroups,
      selectedPlayerGroupIds: preview.matchGroups.map(({ id }) => id),
      teamResolutions: {},
      playerResolutions: {},
    });
    expect(imported.team).toMatchObject({
      name: 'Solo Team',
      needsReview: false,
      sources: [expect.objectContaining({ sourceName: 'transfermarkt', available: true })],
    });
    expect(imported.league).toMatchObject({
      name: 'Czech First League',
      sources: [expect.objectContaining({ sourceName: 'transfermarkt', available: true })],
    });
    expect(imported.players).toEqual([
      expect.objectContaining({
        name: 'Player One',
        sources: [expect.objectContaining({ sourceName: 'transfermarkt', available: true })],
      }),
    ]);
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }),
    ).toMatchObject({ total: 1 });
    expect(
      database.listEntities({
        projectId: project.id,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }),
    ).toMatchObject({ total: 1 });
    expect(() =>
      database.previewTeamCombination({
        projectId: project.id,
        sourceTeamIds: [transfermarktTeam.id],
      }),
    ).toThrow('already belongs to Solo Team');
    if (!imported.league || !imported.players[0]) {
      throw new Error('Expected the source league and player to be imported.');
    }

    database.commitImport({
      projectId: project.id,
      sourceName: 'soccerway',
      operation: mergeOperation(),
      league: {
        sourceId: 'sw-league',
        name: 'Czech First League',
        sourceUrl: 'sw-league-url',
      },
      teams: [
        {
          sourceId: 'sw-team',
          name: 'Solo Team',
          sourceUrl: 'sw-team-url',
          players: [
            {
              sourceId: 'sw-player',
              name: 'Player One',
              birthdate: '2000-01-01',
              height: 181,
            },
          ],
        },
      ],
    });
    const soccerwayTeam = database.listCombineTeamCandidates({
      projectId: project.id,
      sourceName: 'soccerway',
      search: 'Solo Team',
    })[0];
    const recombinePreview = database.previewTeamCombination({
      projectId: project.id,
      combinedTeamId: imported.team.id,
      sourceTeamIds: [transfermarktTeam.id, soccerwayTeam.id],
    });
    const matchedPlayers = [
      {
        ...recombinePreview.matchGroups[0],
        players: recombinePreview.matchGroups.flatMap(({ players }) => players),
        automatic: false,
      },
    ];
    const recombined = database.commitTeamCombination({
      projectId: project.id,
      combinedTeamId: imported.team.id,
      sourceTeamIds: [transfermarktTeam.id, soccerwayTeam.id],
      league: { kind: 'existing', combinedLeagueId: imported.league.id },
      matchGroups: matchedPlayers,
      selectedPlayerGroupIds: matchedPlayers.map(({ id }) => id),
      teamResolutions: {},
      playerResolutions: {},
    });
    expect(recombined.team.id).toBe(imported.team.id);
    expect(recombined.team.sources).toHaveLength(2);
    expect(recombined.players).toEqual([
      expect.objectContaining({
        id: imported.players[0].id,
        sources: [
          expect.objectContaining({ sourceName: 'transfermarkt' }),
          expect.objectContaining({ sourceName: 'soccerway' }),
        ],
      }),
    ]);
    expect(database.getProjectSummary(project.id)).toMatchObject({
      teamCount: 2,
      playerCount: 2,
      combinedLeagueCount: 1,
      combinedTeamCount: 1,
      combinedPlayerCount: 1,
    });
    expect(() =>
      database.previewTeamCombination({
        projectId: project.id,
        sourceTeamIds: [],
      }),
    ).toThrow('Choose between one and four source teams.');
    database.close();
  });
});
