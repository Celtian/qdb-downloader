import { describe, expect, test, vi } from 'vitest';

import type { CombinedLeague, CombinedPlayer, CombinedTeam } from '../shared/contracts.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-combined-deletion', () => {
  test('atomically deletes selected combined players while preserving source records', () => {
    const database = createDatabase();
    const createCombinedPlayers = (
      projectName: string,
      playerNames: readonly string[],
    ): {
      projectId: string;
      combinedPlayers: CombinedPlayer[];
      sourcePlayerCount: number;
    } => {
      const project = database.createProject({
        name: projectName,
        referenceDate: '2026-07-01',
      });
      for (const sourceName of ['transfermarkt', 'soccerway'] as const) {
        database.commitImport({
          projectId: project.id,
          sourceName,
          operation: mergeOperation(),
          teams: [
            {
              sourceId: `${sourceName}-team`,
              name: `${projectName} Team`,
              sourceUrl: `${sourceName}-team-url`,
              players: playerNames.map((name, index) => ({
                sourceId: `${sourceName}-player-${index}`,
                name,
                birthdate: `199${index}-01-01`,
              })),
            },
          ],
        });
      }
      const candidates = database.listCombineTeamCandidates({
        projectId: project.id,
        search: `${projectName} Team`,
      });
      const preview = database.previewTeamCombination({
        projectId: project.id,
        sourceTeamIds: candidates.map(({ id }) => id),
      });
      const result = database.commitTeamCombination({
        projectId: project.id,
        sourceTeamIds: candidates.map(({ id }) => id),
        league: { kind: 'none' },
        matchGroups: preview.matchGroups,
        selectedPlayerGroupIds: preview.matchGroups.map(({ id }) => id),
        teamResolutions: {},
        playerResolutions: {},
      });
      const sourcePlayerCount = database.listEntities({
        projectId: project.id,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).total;
      return { projectId: project.id, combinedPlayers: result.players, sourcePlayerCount };
    };
    const selected = createCombinedPlayers('Combined player deletion', [
      'Ada Striker',
      'Bea Keeper',
      'Cia Midfielder',
    ]);
    const preserved = createCombinedPlayers('Preserved combined player deletion', ['Dee Defender']);

    expect(() =>
      database.deleteCombinedPlayers({
        projectId: selected.projectId,
        ids: [selected.combinedPlayers[0].id, preserved.combinedPlayers[0].id],
      }),
    ).toThrow('One or more selected combined players were not found.');
    expect(() =>
      database.deleteCombinedPlayers({ projectId: selected.projectId, ids: [] }),
    ).toThrow('Choose at least one valid combined player.');
    expect(database.getProjectSummary(selected.projectId)).toMatchObject({
      combinedPlayerCount: 3,
    });

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2035-01-01T00:00:00.000Z'));
    const summary = database.deleteCombinedPlayers({
      projectId: selected.projectId,
      ids: [
        selected.combinedPlayers[0].id,
        selected.combinedPlayers[1].id,
        selected.combinedPlayers[0].id,
      ],
    });
    vi.useRealTimers();

    expect(summary).toMatchObject({
      combinedPlayerCount: 1,
      playerCount: selected.sourcePlayerCount,
      updatedAt: '2035-01-01T00:00:00.000Z',
    });
    expect(
      database.listEntities({
        projectId: selected.projectId,
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).total,
    ).toBe(selected.sourcePlayerCount);
    expect(database.getProjectSummary(preserved.projectId)).toMatchObject({
      combinedPlayerCount: 1,
      playerCount: preserved.sourcePlayerCount,
    });
    database.close();
  });

  test('atomically deletes selected combined leagues and teams with detach or cascade behavior', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Combined league and team deletion',
      referenceDate: '2026-07-01',
    });
    const preservedProject = database.createProject({
      name: 'Preserved combined deletion',
      referenceDate: '2026-07-01',
    });
    const combineTeam = (
      projectId: string,
      suffix: string,
    ): { league: CombinedLeague; team: CombinedTeam; players: CombinedPlayer[] } => {
      for (const sourceName of ['transfermarkt', 'soccerway'] as const) {
        database.commitImport({
          projectId,
          sourceName,
          operation: mergeOperation(),
          league: {
            sourceId: `${sourceName}-league-${suffix}`,
            name: `League ${suffix}`,
            sourceUrl: `${sourceName}-league-${suffix}-url`,
          },
          teams: [
            {
              sourceId: `${sourceName}-team-${suffix}`,
              name: `Team ${suffix}`,
              sourceUrl: `${sourceName}-team-${suffix}-url`,
              players: [
                {
                  sourceId: `${sourceName}-player-${suffix}`,
                  name: `Player ${suffix}`,
                },
              ],
            },
          ],
        });
      }
      const candidates = database.listCombineTeamCandidates({
        projectId,
        search: `Team ${suffix}`,
      });
      const preview = database.previewTeamCombination({
        projectId,
        sourceTeamIds: candidates.map(({ id }) => id),
      });
      const result = database.commitTeamCombination({
        projectId,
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
      if (!result.league) throw new Error('Expected a combined league.');
      return { league: result.league, team: result.team, players: result.players };
    };
    const first = combineTeam(project.id, 'A');
    const second = combineTeam(project.id, 'B');
    const preserved = combineTeam(preservedProject.id, 'C');
    const combinedPlayerCount = first.players.length + second.players.length;

    expect(() =>
      database.deleteCombinedLeagues({
        projectId: project.id,
        ids: [first.league.id, preserved.league.id],
        cascade: false,
      }),
    ).toThrow('One or more selected combined leagues were not found.');
    expect(() =>
      database.deleteCombinedLeagues({ projectId: project.id, ids: [], cascade: false }),
    ).toThrow('Choose at least one valid combined league.');
    expect(() => database.deleteCombinedTeams({ projectId: project.id, ids: [] })).toThrow(
      'Choose at least one valid combined team.',
    );
    expect(database.getProjectSummary(project.id)).toMatchObject({
      combinedLeagueCount: 2,
      combinedTeamCount: 2,
      combinedPlayerCount,
    });

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2035-02-01T00:00:00.000Z'));
    const detachedSummary = database.deleteCombinedLeagues({
      projectId: project.id,
      ids: [first.league.id, first.league.id],
      cascade: false,
    });
    vi.useRealTimers();
    expect(detachedSummary).toMatchObject({
      combinedLeagueCount: 1,
      combinedTeamCount: 2,
      combinedPlayerCount,
      updatedAt: '2035-02-01T00:00:00.000Z',
    });
    expect(
      database.listCombinedEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: 'Team A',
        sort: 'name',
        direction: 'asc',
      }).rows,
    ).toEqual([expect.objectContaining({ id: first.team.id, leagueId: undefined })]);

    expect(
      database.deleteCombinedLeagues({
        projectId: project.id,
        ids: [second.league.id],
        cascade: true,
      }),
    ).toMatchObject({
      combinedLeagueCount: 0,
      combinedTeamCount: 1,
      combinedPlayerCount: first.players.length,
    });
    expect(
      database.deleteCombinedTeams({
        projectId: project.id,
        ids: [first.team.id, first.team.id],
      }),
    ).toMatchObject({
      combinedLeagueCount: 0,
      combinedTeamCount: 0,
      combinedPlayerCount: 0,
      leagueCount: 4,
      teamCount: 4,
      playerCount: 4,
    });
    expect(database.getProjectSummary(preservedProject.id)).toMatchObject({
      combinedLeagueCount: 1,
      combinedTeamCount: 1,
      combinedPlayerCount: preserved.players.length,
      leagueCount: 2,
      teamCount: 2,
      playerCount: 2,
    });
    database.close();
  });
});
