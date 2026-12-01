import {
  type CombinedPageRequest,
  type PageRequest,
  isSourceName,
  leagueTiers,
  playerPositionDetails,
} from '../shared/contracts.js';
import { createEntityStatusThresholds, normalizeEntityStatus } from '../shared/entity-status.js';
import { SqlFilters, uniqueStrings } from './sql-filters.js';

export const playerPositions = ['GOALKEEPER', 'DEFENDER', 'MIDFIELDER', 'ATTACKER'] as const;
export const playerFeet = ['LEFT', 'RIGHT'] as const;

type EntityRequest = PageRequest | CombinedPageRequest;
interface FilterContext {
  query: SqlFilters;
  request: EntityRequest;
  columnPrefix: '' | 'entity.';
}

const validTiers = (tiers: readonly number[] = []): number[] => [
  ...new Set(
    tiers.filter(
      (tier) =>
        typeof tier === 'number' &&
        Number.isInteger(tier) &&
        (leagueTiers as readonly number[]).includes(tier),
    ),
  ),
];

const leagueFilters = ({ query, request, columnPrefix }: FilterContext): void => {
  query.inOrNull({
    column: `${columnPrefix}tier`,
    prefix: 'tier',
    values: validTiers(request.tiers),
    includeNull: Boolean(request.includeLeaguesWithoutTier),
  });
};

const teamFilters = ({ query, request, columnPrefix }: FilterContext): void => {
  query.inOrNull({
    column: `${columnPrefix}league_id`,
    prefix: 'leagueId',
    values: uniqueStrings([...(request.leagueIds ?? []), request.leagueId ?? '']),
    includeNull: Boolean(request.includeTeamsWithoutLeague),
  });
};

const playerFilters = ({ query, request, columnPrefix }: FilterContext): void => {
  query.in(
    `${columnPrefix}team_id`,
    'teamId',
    uniqueStrings([...(request.teamIds ?? []), request.teamId ?? '']),
  );
  query.in(
    `${columnPrefix}country_name COLLATE NOCASE`,
    'nationality',
    uniqueStrings(request.nationalities ?? []),
  );
  query.in(
    `${columnPrefix}position`,
    'position',
    uniqueStrings(request.positions ?? []).filter((value) =>
      playerPositions.includes(value as (typeof playerPositions)[number]),
    ),
  );
  query.in(
    `${columnPrefix}position_detail`,
    'positionDetail',
    uniqueStrings(request.positionDetails ?? []).filter((value) =>
      playerPositionDetails.includes(value as (typeof playerPositionDetails)[number]),
    ),
  );
  query.in(
    `${columnPrefix}foot`,
    'foot',
    uniqueStrings(request.feet ?? []).filter((value) =>
      playerFeet.includes(value as (typeof playerFeet)[number]),
    ),
  );
};

const entityFilters = { leagues: leagueFilters, teams: teamFilters, players: playerFilters };

export const appendEntityFilters = (context: FilterContext): void => {
  const { query, request, columnPrefix } = context;
  entityFilters[request.entity](context);
  if (request.entity !== 'players') {
    query.in(
      `${columnPrefix}country_name COLLATE NOCASE`,
      'country',
      uniqueStrings(request.countries ?? []),
    );
  }
};

const appendSearch = (query: SqlFilters, request: PageRequest): void => {
  const search = request.search.trim();
  if (!search) return;
  const columns =
    request.entity === 'players' ? ['name', 'source_id'] : ['name', 'source_id', 'country_name'];
  query.any(columns.map((column) => `${column} LIKE $search ESCAPE '\\'`));
  query.parameters['search'] =
    `%${search.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`;
};

const statusExpressions = (
  query: SqlFilters,
  request: PageRequest,
  referenceDate: string,
): string[] => {
  const statuses = uniqueStrings(request.statuses ?? [])
    .map(normalizeEntityStatus)
    .filter((value) => value !== undefined);
  if (!statuses.length) return [];
  const requestedAsOf = request.statusAsOf ? new Date(request.statusAsOf) : new Date();
  const thresholds =
    createEntityStatusThresholds(referenceDate, requestedAsOf, request.statusSettings) ??
    createEntityStatusThresholds(referenceDate, new Date(), request.statusSettings);
  if (!thresholds) return ['0 = 1'];
  query.parameters['statusAsOf'] = thresholds.asOfIso;
  const expressions: string[] = [];
  if (statuses.includes('new')) {
    query.parameters['newCutoff'] = thresholds.newCutoffIso;
    expressions.push('(created_at >= $newCutoff AND created_at <= $statusAsOf)');
  }
  if (statuses.includes('old') && thresholds.oldCutoffDate) {
    query.parameters['oldCutoff'] = thresholds.oldCutoffDate;
    expressions.push('(date(updated_at) <= $oldCutoff AND updated_at <= $statusAsOf)');
  }
  return expressions;
};

interface BadgeFilter {
  table: string;
  entityIdColumn: string;
  entityId: string;
  parameterPrefix: string;
  ids: readonly string[];
}

export const customBadgeExpression = (query: SqlFilters, badge: BadgeFilter): string[] => {
  if (!badge.ids.length) return [];
  return [
    `EXISTS (
    SELECT 1 FROM ${badge.table} badge_assignment
    WHERE badge_assignment.${badge.entityIdColumn} = ${badge.entityId}
      AND badge_assignment.badge_id IN (${query.placeholders(badge.parameterPrefix, badge.ids)})
  )`,
  ];
};

export const buildSourceFilters = (input: {
  request: PageRequest;
  referenceDate: string;
  badge: BadgeFilter;
}): SqlFilters => {
  const { request } = input;
  const query = new SqlFilters({ projectId: request.projectId }, ['project_id = $projectId']);
  appendSearch(query, request);
  query.in(
    'source_name',
    'sourceName',
    uniqueStrings(request.sourceNames ?? []).filter(isSourceName),
  );
  query.any([
    ...statusExpressions(query, request, input.referenceDate),
    ...customBadgeExpression(query, input.badge),
  ]);
  query.in('season', 'season', uniqueStrings(request.seasons ?? []));
  appendEntityFilters({ query, request, columnPrefix: '' });
  return query;
};
