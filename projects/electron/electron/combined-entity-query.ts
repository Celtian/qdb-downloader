import {
  type CombinedEntityKind,
  type CombinedPageRequest,
  isSourceName,
} from '../shared/contracts.js';
import { appendEntityFilters, customBadgeExpression } from './entity-query-filters.js';
import { SqlFilters, uniqueStrings } from './sql-filters.js';

const sourceSchemas = {
  leagues: {
    sourceTable: 'combined_league_sources',
    sourceForeignKey: 'combined_league_id',
    rawIdColumn: 'source_league_id',
  },
  teams: {
    sourceTable: 'combined_team_sources',
    sourceForeignKey: 'combined_team_id',
    rawIdColumn: 'source_team_id',
  },
  players: {
    sourceTable: 'combined_player_sources',
    sourceForeignKey: 'combined_player_id',
    rawIdColumn: 'source_player_id',
  },
};

export const combinedOrphanExpression = (entity: CombinedEntityKind): string => {
  const { sourceTable, sourceForeignKey, rawIdColumn } = sourceSchemas[entity];
  return entity === 'teams'
    ? `(EXISTS (
             SELECT 1 FROM combined_team_sources review_source
             WHERE review_source.combined_team_id = entity.id
               AND review_source.source_team_id IS NULL
           ) OR EXISTS (
             SELECT 1 FROM combined_players review_player
             JOIN combined_player_sources review_player_source
               ON review_player_source.combined_player_id = review_player.id
             WHERE review_player.team_id = entity.id
               AND review_player_source.source_player_id IS NULL
           ))`
    : `EXISTS (
             SELECT 1 FROM ${sourceTable} review_source
             WHERE review_source.${sourceForeignKey} = entity.id
               AND review_source.${rawIdColumn} IS NULL
           )`;
};

const projections = {
  leagues: {
    columns: `(SELECT count(*) FROM combined_teams WHERE league_id = entity.id) AS team_count,
      (SELECT count(*) FROM combined_players player
       JOIN combined_teams team ON team.id = player.team_id
       WHERE team.league_id = entity.id) AS player_count`,
    joins: '',
  },
  teams: {
    columns:
      '(SELECT count(*) FROM combined_players WHERE team_id = entity.id) AS player_count, league.name AS league_name',
    joins: 'LEFT JOIN combined_leagues league ON league.id = entity.league_id',
  },
  players: {
    columns: 'team.name AS team_name, league.name AS league_name',
    joins: `LEFT JOIN combined_teams team ON team.id = entity.team_id
      LEFT JOIN combined_leagues league ON league.id = team.league_id`,
  },
};

export const combinedSelect = (entity: CombinedEntityKind): string => {
  const projection = projections[entity];
  return `SELECT entity.*, ${projection.columns}, ${combinedOrphanExpression(entity)} AS needs_review
    FROM combined_${entity} entity ${projection.joins}`;
};

const appendSources = (query: SqlFilters, request: CombinedPageRequest): void => {
  const names = uniqueStrings(request.sourceNames ?? []).filter(isSourceName);
  if (!names.length) return;
  const schema = sourceSchemas[request.entity];
  query.add(`EXISTS (
    SELECT 1 FROM ${schema.sourceTable} source_filter
    WHERE source_filter.${schema.sourceForeignKey} = entity.id
      AND source_filter.source_name IN (${query.placeholders('source', names)})
  )`);
};

export const buildCombinedFilters = (
  request: CombinedPageRequest,
  badgeIds: readonly string[],
): SqlFilters => {
  const query = new SqlFilters(
    { projectId: request.projectId, search: `%${request.search.trim()}%` },
    ['entity.project_id = $projectId', 'entity.name LIKE $search COLLATE NOCASE'],
  );
  appendSources(query, request);
  appendEntityFilters({ query, request, columnPrefix: 'entity.' });
  const badges: string[] = [];
  if (request.needsReview !== undefined) {
    badges.push(`${request.needsReview ? '' : 'NOT '}${combinedOrphanExpression(request.entity)}`);
  }
  badges.push(
    ...customBadgeExpression(query, {
      table: `combined_${request.entity.slice(0, -1)}_custom_badges`,
      entityIdColumn: `combined_${request.entity.slice(0, -1)}_id`,
      entityId: 'entity.id',
      parameterPrefix: 'combinedCustomBadgeId',
      ids: badgeIds,
    }),
  );
  query.any(badges);
  return query;
};
