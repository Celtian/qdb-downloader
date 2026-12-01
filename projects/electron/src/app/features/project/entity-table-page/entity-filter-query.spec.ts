import { emptyEntityFilters } from '../entity-filter-form/entity-filter-form';
import { entityFilterQuery } from './entity-filter-query';

describe('Entity filter URL parameters', () => {
  it('clears incompatible filters when navigating between entity types', () => {
    const filters = {
      ...emptyEntityFilters(),
      parentIds: ['parent'],
      tiers: [1],
      includeLeaguesWithoutTier: true,
      includeTeamsWithoutLeague: true,
      countries: ['CZE'],
      nationalities: ['Czechia'],
    };
    const league = entityFilterQuery('leagues', filters);
    const team = entityFilterQuery('teams', filters);
    const player = entityFilterQuery('players', filters);

    expect(league).toMatchObject({
      tier: [1],
      noTier: 'true',
      country: ['CZE'],
      leagueId: null,
      teamId: null,
      nationality: null,
    });
    expect(team).toMatchObject({
      leagueId: ['parent'],
      noLeague: 'true',
      country: ['CZE'],
      tier: null,
      noTier: null,
      teamId: null,
      nationality: null,
    });
    expect(player).toMatchObject({
      teamId: ['parent'],
      nationality: ['Czechia'],
      leagueId: null,
      noLeague: null,
      tier: null,
      noTier: null,
      country: null,
    });
  });

  it('combines status and custom badges and copies selections without mutating filters', () => {
    const filters = emptyEntityFilters();
    filters.sourceNames = ['transfermarkt'];
    filters.customBadgeIds = ['custom-badge'];
    const query = entityFilterQuery('teams', filters);
    expect(query['badge']).toEqual(['custom-badge']);
    expect(query['sourceName']).toEqual(['transfermarkt']);
    expect(query['sourceName']).not.toBe(filters.sourceNames);
    expect(entityFilterQuery('players', emptyEntityFilters())['badge']).toBeNull();
  });
});
