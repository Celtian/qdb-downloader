import type { EntityKind } from '../../../../../shared/contracts';
import type { EntityFilters } from '../entity-filter-form/entity-filter-form';

type QueryValue = readonly (string | number)[] | 'true' | null;
type FilterQuery = Record<string, QueryValue>;

const selected = <Value extends string | number>(values: readonly Value[]): Value[] | null =>
  values.length ? [...values] : null;
const enabled = (value: boolean): 'true' | null => (value ? 'true' : null);

const entityQueries: Record<EntityKind, (filters: EntityFilters) => FilterQuery> = {
  leagues: (filters) => ({
    tier: selected(filters.tiers),
    noTier: enabled(filters.includeLeaguesWithoutTier),
    season: selected(filters.seasons),
    country: selected(filters.countries),
  }),
  teams: (filters) => ({
    leagueId: selected(filters.parentIds),
    noLeague: enabled(filters.includeTeamsWithoutLeague),
    season: selected(filters.seasons),
    country: selected(filters.countries),
  }),
  players: (filters) => ({
    teamId: selected(filters.parentIds),
    nationality: selected(filters.nationalities),
    position: selected(filters.positions),
    positionDetail: selected(filters.positionDetails),
    foot: selected(filters.feet),
  }),
};

export const entityFilterQuery = (entity: EntityKind, filters: EntityFilters): FilterQuery => ({
  // Nulls explicitly remove parameters belonging to the previously displayed entity.
  leagueId: null,
  noLeague: null,
  tier: null,
  noTier: null,
  teamId: null,
  season: null,
  country: null,
  nationality: null,
  position: null,
  positionDetail: null,
  foot: null,
  sourceName: selected(filters.sourceNames),
  badge: selected([...filters.statuses, ...filters.customBadgeIds]),
  ...entityQueries[entity](filters),
});
