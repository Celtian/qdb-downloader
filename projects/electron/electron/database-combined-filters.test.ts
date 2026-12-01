import { describe, expect, test } from 'vitest';

import type { League, Team } from '../shared/contracts.js';
import type { SnapshotDatabase } from './database.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabase } = setupDatabaseTests();
describe('SnapshotDatabase — database-combined-filters', () => {
  test('lists canonical combined filter options and applies entity-specific filters', () => {
    const database = createDatabase();
    const project = database.createProject({
      name: 'Combined filters',
      referenceDate: '2026-07-01',
    });
    const importTeam = (input: {
      sourceId: string;
      name: string;
      season: string;
      countryCode3: string;
      league?: {
        sourceId: string;
        name: string;
        tier?: number;
        countryCode3: string;
      };
      player?: {
        sourceId: string;
        name: string;
        countryName: string;
        countryCode2: string;
        countryCode3: string;
        position: 'ATTACKER' | 'DEFENDER';
        positionDetail: 'ST' | 'CB';
        foot: 'RIGHT' | 'LEFT';
      };
    }) => {
      for (const sourceName of ['transfermarkt', 'soccerway'] as const) {
        const season = sourceName === 'transfermarkt' ? input.season : undefined;
        database.commitImport({
          projectId: project.id,
          sourceName,
          operation: mergeOperation(),
          ...(input.league && {
            league: {
              ...input.league,
              sourceId: `${sourceName}-${input.league.sourceId}`,
              season,
              sourceUrl: `${sourceName}-${input.league.sourceId}-url`,
            },
          }),
          teams: [
            {
              sourceId: `${sourceName}-${input.sourceId}`,
              name: input.name,
              season,
              sourceUrl: `${sourceName}-${input.sourceId}-url`,
              players: input.player
                ? [
                    {
                      ...input.player,
                      sourceId: `${sourceName}-${input.player.sourceId}`,
                    },
                  ]
                : [],
            },
          ],
        });
      }
      if (input.league) {
        const sourceLeagues = database.listEntities({
          projectId: project.id,
          entity: 'leagues',
          pageIndex: 0,
          pageSize: 25,
          search: input.league.name,
          sort: 'name',
          direction: 'asc',
        }).rows as League[];
        database.updateLeagueCountries({
          projectId: project.id,
          ids: sourceLeagues.map(({ id }) => id),
          countryCode3: input.league.countryCode3,
        });
        if (input.league.tier !== undefined) {
          database.updateLeagueTiers({
            projectId: project.id,
            ids: sourceLeagues.map(({ id }) => id),
            tier: input.league.tier,
          });
        }
      }
      const importedTeams = database.listEntities({
        projectId: project.id,
        entity: 'teams',
        pageIndex: 0,
        pageSize: 25,
        search: input.name,
        sort: 'name',
        direction: 'asc',
      }).rows as Team[];
      database.updateTeamCountries({
        projectId: project.id,
        ids: importedTeams.map(({ id }) => id),
        countryCode3: input.countryCode3,
      });
      const sourceTeams = database
        .listCombineTeamCandidates({
          projectId: project.id,
          search: input.name,
        })
        .filter(({ name }) => name === input.name);
      if (sourceTeams.length !== 2) throw new Error(`Expected two source teams for ${input.name}`);
      const preview = database.previewTeamCombination({
        projectId: project.id,
        sourceTeamIds: sourceTeams.map(({ id }) => id),
      });
      return database.commitTeamCombination({
        projectId: project.id,
        sourceTeamIds: sourceTeams.map(({ id }) => id),
        league: input.league
          ? {
              kind: 'create',
              sourceLeagueIds: preview.sourceLeagues.map(({ id }) => id),
              resolutions: {},
            }
          : { kind: 'none' },
        matchGroups: preview.matchGroups,
        selectedPlayerGroupIds: preview.matchGroups.map(({ id }) => id),
        teamResolutions: {},
        playerResolutions: {},
      });
    };

    const english = importTeam({
      sourceId: 'alpha',
      name: 'Alpha FC',
      season: '2026',
      countryCode3: 'ENG',
      league: {
        sourceId: 'premier',
        name: 'Premier League',
        tier: 1,
        countryCode3: 'ENG',
      },
      player: {
        sourceId: 'alpha-player',
        name: 'Alpha Striker',
        countryName: 'Senegal',
        countryCode2: 'SN',
        countryCode3: 'SEN',
        position: 'ATTACKER',
        positionDetail: 'ST',
        foot: 'RIGHT',
      },
    });
    const czech = importTeam({
      sourceId: 'beta',
      name: 'Beta FC',
      season: '2025',
      countryCode3: 'CZE',
      league: {
        sourceId: 'czech-league',
        name: 'Czech First League',
        countryCode3: 'CZE',
      },
      player: {
        sourceId: 'beta-player',
        name: 'Beta Defender',
        countryName: 'Czech Republic',
        countryCode2: 'CZ',
        countryCode3: 'CZE',
        position: 'DEFENDER',
        positionDetail: 'CB',
        foot: 'LEFT',
      },
    });
    const unassigned = importTeam({
      sourceId: 'gamma',
      name: 'Gamma FC',
      season: '2024',
      countryCode3: 'DEU',
      player: {
        sourceId: 'gamma-player',
        name: 'Gamma Defender',
        countryName: 'Czech Republic',
        countryCode2: 'CZ',
        countryCode3: 'CZE',
        position: 'DEFENDER',
        positionDetail: 'CB',
        foot: 'LEFT',
      },
    });

    const leagueOptions = database.listCombinedEntityFilterOptions({
      projectId: project.id,
      entity: 'leagues',
    });
    expect(leagueOptions).toMatchObject({
      entity: 'leagues',
      tiers: [1],
      hasLeaguesWithoutTier: true,
    });
    expect(leagueOptions).not.toHaveProperty('seasons');
    if (leagueOptions.entity !== 'leagues') throw new Error('Expected league options');
    expect(leagueOptions.countries.map(({ name }) => name)).toEqual(['Czech Republic', 'England']);

    const teamOptions = database.listCombinedEntityFilterOptions({
      projectId: project.id,
      entity: 'teams',
    });
    expect(teamOptions).toMatchObject({
      entity: 'teams',
      hasTeamsWithoutLeague: true,
    });
    expect(teamOptions).not.toHaveProperty('seasons');
    if (teamOptions.entity !== 'teams') throw new Error('Expected team options');
    expect(teamOptions.leagues.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: czech.league?.id, name: 'Czech First League' },
      { id: english.league?.id, name: 'Premier League' },
    ]);

    const playerOptions = database.listCombinedEntityFilterOptions({
      projectId: project.id,
      entity: 'players',
    });
    expect(playerOptions).toMatchObject({
      entity: 'players',
      positions: ['DEFENDER', 'ATTACKER'],
      positionDetails: ['CB', 'ST'],
      feet: ['LEFT', 'RIGHT'],
    });
    if (playerOptions.entity !== 'players') throw new Error('Expected player options');
    expect(playerOptions.teams.map(({ id }) => id)).toEqual([
      english.team.id,
      czech.team.id,
      unassigned.team.id,
    ]);
    expect(playerOptions.nationalities.map(({ name }) => name)).toEqual([
      'Czech Republic',
      'Senegal',
    ]);

    const list = (
      entity: 'leagues' | 'teams' | 'players',
      filters: Partial<Parameters<SnapshotDatabase['listCombinedEntities']>[0]>,
    ) =>
      database.listCombinedEntities({
        projectId: project.id,
        entity,
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
        ...filters,
      });

    expect(
      list('leagues', {
        countries: ['Czech Republic', 'England'],
      }).total,
    ).toBe(2);
    expect(
      list('leagues', {
        tiers: [1],
        includeLeaguesWithoutTier: true,
      }).total,
    ).toBe(2);
    expect(
      list('leagues', {
        countries: ['England'],
      }).rows.map(({ name }) => name),
    ).toEqual(['Premier League']);
    expect(
      list('teams', {
        leagueIds: [english.league?.id ?? ''],
        includeTeamsWithoutLeague: true,
      }).rows.map(({ name }) => name),
    ).toEqual(['Alpha FC', 'Gamma FC']);
    expect(
      list('teams', {
        countries: ['Czech Republic', 'Germany'],
      }).rows.map(({ name }) => name),
    ).toEqual(['Beta FC', 'Gamma FC']);
    expect(
      list('players', {
        teamIds: [english.team.id, czech.team.id],
        nationalities: ['Czech Republic', 'Senegal'],
      }).total,
    ).toBe(2);
    expect(
      list('players', {
        positions: ['ATTACKER'],
        positionDetails: ['ST'],
        feet: ['RIGHT'],
      }).rows.map(({ name }) => name),
    ).toEqual(['Alpha Striker']);

    const otherProject = database.createProject({
      name: 'Other combined filters',
      referenceDate: '2026-08-01',
    });
    expect(
      database.listCombinedEntityFilterOptions({
        projectId: otherProject.id,
        entity: 'players',
      }),
    ).toEqual({
      entity: 'players',
      teams: [],
      nationalities: [],
      positions: [],
      positionDetails: [],
      feet: [],
      customBadges: [],
    });
    database.close();
  });
});
