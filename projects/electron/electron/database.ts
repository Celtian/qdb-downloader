import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { CombinedCustomBadgeSummary } from '../shared/combined-custom-badge.js';
import {
  type CombineTeamCandidate,
  type CombinedEntity,
  type CombinedEntityFilterOptions,
  type CombinedEntityFilterOptionsRequest,
  type CombinedEntityKind,
  type CombinedLeague,
  type CombinedPageRequest,
  type CombinedPlayer,
  type CombinedSourceRef,
  type CombinedTeam,
  type CommitImportRequest,
  type CommitTeamCombinationRequest,
  type CreateCombinedCustomBadgeRequest,
  type CreateCustomBadgeRequest,
  type DeleteCombinedCustomBadgeResult,
  type DeleteCombinedLeaguesRequest,
  type DeleteCombinedPlayersRequest,
  type DeleteCombinedTeamsRequest,
  type DeleteCustomBadgeResult,
  type DeleteLeagueRequest,
  type DeleteLeaguesRequest,
  type DeletePlayersRequest,
  type DeleteSourceDataRequest,
  type DeleteSourceDataResult,
  type DeleteTeamsRequest,
  type EditableEntity,
  type EditableEntityKind,
  type Entity,
  type EntityFilterOptions,
  type EntityFilterOptionsRequest,
  type EntityKind,
  type ExportConfigurationPreference,
  type ExportFieldNamePresetPreference,
  type ExportVisibilityPresetPreference,
  type ImportPreview,
  type ImportResult,
  type League,
  type Page,
  type PageRequest,
  type Player,
  type ProjectSummary,
  type SourceDataDeletionCounts,
  type SourceName,
  type Team,
  type TeamCombinationPreview,
  type TeamCombinationResult,
  type UpdateCombinedCustomBadgeRequest,
  type UpdateCombinedEntityCustomBadgesRequest,
  type UpdateCombinedEntityCustomBadgesResult,
  type UpdateCustomBadgeRequest,
  type UpdateEntityCustomBadgesRequest,
  type UpdateEntityCustomBadgesResult,
  type UpdateEntityMetadataRequest,
  type UpdateLeagueCountriesRequest,
  type UpdateLeagueTiersRequest,
  type UpdateTeamCountriesRequest,
  isSourceName,
  leagueTiers,
} from '../shared/contracts.js';
import { type CustomBadgeSummary } from '../shared/custom-badge.js';
import { findFootballCountryByCode3 } from '../shared/football-countries.js';
import { ApplicationPreferences } from './application-preferences.js';
import { BadgeRepository, badgeAssignmentSchema } from './badge-repository.js';
import { buildCombinedFilters, combinedSelect } from './combined-entity-query.js';
import { EntityFilterOptionsRepository } from './entity-filter-options-repository.js';
import { metadataUpdateQueries, normalizeEntityMetadata } from './entity-metadata.js';
import { buildSourceFilters } from './entity-query-filters.js';
import { sourceEntitySelect } from './entity-query-projections.js';
import { EntitySelectionRepository } from './entity-selection.js';
import { ApplicationError } from './errors.js';
import { ImportRepository } from './import-repository.js';
import { ProjectRepository } from './project-repository.js';
import {
  type Row,
  optionalNumber,
  optionalString,
  toLeague,
  toPlayer,
  toTeam,
} from './row-mappers.js';
import { schemaMigrations } from './schema-migrations.js';
import { buildSourceUrl } from './source-url.js';
import { TeamCombinationRepository } from './team-combination-repository.js';

const entitySortColumns = {
  leagues: {
    sourceName: 'source_name',
    name: 'name',
    tier: 'tier',
    leagueCountry: 'country_name',
    sourceId: 'source_id',
    season: 'season',
    teamCount: 'team_count',
    sourceUrl: 'source_name',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
  teams: {
    sourceName: 'source_name',
    name: 'name',
    leagueName: 'league_name COLLATE NOCASE',
    teamCountry: 'country_name',
    sourceId: 'source_id',
    season: 'season',
    playerCount: 'player_count',
    sourceUrl: 'source_name',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
  players: {
    sourceName: 'source_name',
    name: 'name',
    teamName: 'team_name COLLATE NOCASE',
    leagueName: 'league_name COLLATE NOCASE',
    sourceId: 'source_id',
    countryName: 'country_name',
    jerseyNumber: 'jersey_number',
    position: 'position',
    positionDetail: 'position_detail',
    birthdate: 'birthdate',
    height: 'height',
    weight: 'weight',
    foot: 'foot',
    joined: 'joined',
    contractExpires: 'contract_expires',
    marketValue: 'market_value',
    sourceUrl: 'source_name',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
  },
} as const;

const uniqueStrings = (values: readonly string[]): string[] => [
  ...new Set(values.map((value) => value.trim()).filter(Boolean)),
];

export class SnapshotDatabase {
  private readonly database: DatabaseSync;
  private readonly selections: EntitySelectionRepository;
  private readonly projects: ProjectRepository;
  private readonly filterOptions: EntityFilterOptionsRepository;
  private readonly combinations: TeamCombinationRepository;
  private readonly imports: ImportRepository;
  private readonly badges: BadgeRepository;
  private readonly combinedBadges: BadgeRepository;
  private readonly preferences: ApplicationPreferences;

  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.database = new DatabaseSync(path);
    this.database.exec(
      'PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;',
    );
    this.migrate();
    this.selections = new EntitySelectionRepository(this.database, (id) =>
      this.getProjectSummary(id),
    );
    this.projects = new ProjectRepository(this.database, (operation) =>
      this.transaction(operation),
    );
    this.combinations = new TeamCombinationRepository({
      database: this.database,
      getSourcePriority: () => this.getSourcePriority(),
      listCombinedEntities: (request) => this.listCombinedEntities(request),
      getCombinedLeague: (id) => this.getCombinedLeague(id),
      getCombinedTeam: (id) => this.getCombinedTeam(id),
      touchProject: (id, now) => this.projects.touchProject(id, now),
      transaction: (operation) => this.transaction(operation),
    });
    this.imports = new ImportRepository({
      database: this.database,
      getProjectSummary: (id) => this.getProjectSummary(id),
      getEntity: (request) => this.getEntity(request),
      touchProject: (id, now) => this.projects.touchProject(id, now),
      transaction: (operation) => this.transaction(operation),
    });
    this.badges = new BadgeRepository(this.database, {
      combined: false,
      transaction: (operation) => this.transaction(operation),
    });
    this.combinedBadges = new BadgeRepository(this.database, {
      combined: true,
      transaction: (operation) => this.transaction(operation),
    });
    this.preferences = new ApplicationPreferences(this.database);
    this.filterOptions = new EntityFilterOptionsRepository(this.database, {
      source: this.badges,
      combined: this.combinedBadges,
    });
  }

  close(): void {
    this.database.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    this.database.close();
  }

  private migrate(): void {
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      ) STRICT
    `);
    const version = Number(
      (
        this.database
          .prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations')
          .get() as Row
      )['version'],
    );
    for (const migration of schemaMigrations) {
      if (migration.version <= version) continue;
      this.transaction(() => {
        this.database.exec(migration.sql);
        this.database
          .prepare(
            'INSERT INTO schema_migrations(version, applied_at) VALUES ($version, $appliedAt)',
          )
          .run({ version: migration.version, appliedAt: new Date().toISOString() });
      });
    }
  }

  listCustomBadges(): CustomBadgeSummary[] {
    return this.badges.list();
  }

  createCustomBadge(request: CreateCustomBadgeRequest): CustomBadgeSummary {
    return this.badges.create(request);
  }

  updateCustomBadge(request: UpdateCustomBadgeRequest): CustomBadgeSummary {
    return this.badges.update(request);
  }

  deleteCustomBadge(id: string): DeleteCustomBadgeResult {
    return this.badges.delete(id);
  }

  updateEntityCustomBadges(
    request: UpdateEntityCustomBadgesRequest,
  ): UpdateEntityCustomBadgesResult {
    return this.updateBadges(request, false);
  }

  listCombinedCustomBadges(): CombinedCustomBadgeSummary[] {
    return this.combinedBadges.list();
  }

  createCombinedCustomBadge(request: CreateCombinedCustomBadgeRequest): CombinedCustomBadgeSummary {
    return this.combinedBadges.create(request);
  }

  updateCombinedCustomBadge(request: UpdateCombinedCustomBadgeRequest): CombinedCustomBadgeSummary {
    return this.combinedBadges.update(request);
  }

  deleteCombinedCustomBadge(id: string): DeleteCombinedCustomBadgeResult {
    return this.combinedBadges.delete(id);
  }

  updateCombinedEntityCustomBadges(
    request: UpdateCombinedEntityCustomBadgesRequest,
  ): UpdateCombinedEntityCustomBadgesResult {
    return this.updateBadges(request, true);
  }

  getExportDestination(): string | undefined {
    return this.preferences.getExportDestination();
  }

  setExportDestination(destination: string): void {
    return this.preferences.setExportDestination(destination);
  }

  getExportConfiguration(): ExportConfigurationPreference | undefined {
    return this.preferences.getExportConfiguration();
  }

  updateExportConfiguration(
    configuration: ExportConfigurationPreference,
  ): ExportConfigurationPreference {
    return this.preferences.updateExportConfiguration(configuration);
  }

  getSourcePriority(): SourceName[] {
    return this.preferences.getSourcePriority();
  }

  updateSourcePriority(sourcePriority: SourceName[]): SourceName[] {
    return this.preferences.updateSourcePriority(sourcePriority);
  }

  getExportVisibilityPresets(): ExportVisibilityPresetPreference[] | undefined {
    return this.preferences.getExportVisibilityPresets();
  }

  updateExportVisibilityPresets(
    presets: ExportVisibilityPresetPreference[],
  ): ExportVisibilityPresetPreference[] {
    return this.preferences.updateExportVisibilityPresets(presets);
  }

  getExportFieldNamePresets(): ExportFieldNamePresetPreference[] | undefined {
    return this.preferences.getExportFieldNamePresets();
  }

  updateExportFieldNamePresets(
    presets: ExportFieldNamePresetPreference[],
  ): ExportFieldNamePresetPreference[] {
    return this.preferences.updateExportFieldNamePresets(presets);
  }

  listProjects(): ProjectSummary[] {
    return this.projects.listProjects();
  }

  createProject(input: { name: string; referenceDate: string }): ProjectSummary {
    return this.projects.createProject(input);
  }

  renameProject(input: { projectId: string; name: string }): ProjectSummary {
    return this.projects.renameProject(input);
  }

  deleteProject(projectId: string): ProjectSummary {
    return this.projects.deleteProject(projectId);
  }

  deleteAllProjects(): string[] {
    return this.projects.deleteAllProjects();
  }

  deleteLeague(request: DeleteLeagueRequest): ProjectSummary {
    return this.deleteLeagues({
      projectId: request.projectId,
      ids: [request.id],
      mode: request.mode,
    });
  }

  deleteLeagues(request: DeleteLeaguesRequest): ProjectSummary {
    if (!['league-only', 'league-and-teams'].includes(request.mode)) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose a valid league deletion option.',
      });
    }
    const query = this.selections.prepare({
      entity: 'leagues',
      projectId: request.projectId,
      ids: request.ids,
      combined: false,
    });
    return this.transaction(() => {
      if (request.mode === 'league-and-teams') {
        this.database
          .prepare(
            `DELETE FROM teams
             WHERE project_id = $projectId AND league_id IN (${query.idFilter})`,
          )
          .run(query.parameters);
      }
      this.database
        .prepare(
          `DELETE FROM leagues
           WHERE project_id = $projectId AND id IN (${query.idFilter})`,
        )
        .run(query.parameters);
      this.projects.touchProject(request.projectId, new Date().toISOString());
      return this.getProjectSummary(request.projectId);
    });
  }

  updateLeagueCountries(request: UpdateLeagueCountriesRequest): ProjectSummary {
    return this.updateEntityCountries('leagues', request);
  }

  updateLeagueTiers(request: UpdateLeagueTiersRequest): ProjectSummary {
    if (request.tier !== undefined && !(leagueTiers as readonly number[]).includes(request.tier)) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose a tier from 1 to 10 or leave it empty.',
      });
    }
    const query = this.selections.prepare({
      entity: 'leagues',
      projectId: request.projectId,
      ids: request.ids,
      combined: false,
    });
    return this.transaction(() => {
      const now = new Date().toISOString();
      this.database
        .prepare(
          `UPDATE leagues SET tier = $tier, updated_at = $now
           WHERE project_id = $projectId AND id IN (${query.idFilter})`,
        )
        .run({ ...query.parameters, tier: request.tier ?? null, now });
      this.projects.touchProject(request.projectId, now);
      return this.getProjectSummary(request.projectId);
    });
  }

  deleteTeam(request: { projectId: string; id: string }): ProjectSummary {
    this.getEntity({ ...request, entity: 'teams' });
    return this.deleteTeams({ projectId: request.projectId, ids: [request.id] });
  }

  deleteTeams(request: DeleteTeamsRequest): ProjectSummary {
    return this.deleteSelected('teams', request, false);
  }

  updateTeamCountries(request: UpdateTeamCountriesRequest): ProjectSummary {
    return this.updateEntityCountries('teams', request);
  }

  deletePlayer(request: { projectId: string; id: string }): ProjectSummary {
    return this.deletePlayers({ projectId: request.projectId, ids: [request.id] });
  }

  deletePlayers(request: DeletePlayersRequest): ProjectSummary {
    return this.deleteSelected('players', request, false);
  }

  private updateEntityCountries(
    entity: 'leagues' | 'teams',
    request: UpdateLeagueCountriesRequest | UpdateTeamCountriesRequest,
  ): ProjectSummary {
    if (request.countryCode3 !== undefined && typeof request.countryCode3 !== 'string') {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose a valid country or leave it empty.',
      });
    }
    const countryCode3 = request.countryCode3?.trim() ?? '';
    const country = countryCode3 ? findFootballCountryByCode3(countryCode3) : undefined;
    if (countryCode3 && !country) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose a valid country or leave it empty.',
      });
    }
    const query = this.selections.prepare({
      entity: entity,
      projectId: request.projectId,
      ids: request.ids,
      combined: false,
    });
    return this.transaction(() => {
      const now = new Date().toISOString();
      this.database
        .prepare(
          `UPDATE ${entity}
           SET country_name = $countryName, country_code2 = $countryCode2,
               country_code3 = $countryCode3, updated_at = $now
           WHERE project_id = $projectId AND id IN (${query.idFilter})`,
        )
        .run({
          ...query.parameters,
          countryName: country?.name ?? null,
          countryCode2: country?.code2 ?? null,
          countryCode3: country?.code3 ?? null,
          now,
        });
      this.projects.touchProject(request.projectId, now);
      return this.getProjectSummary(request.projectId);
    });
  }

  previewSourceDataDeletion(request: DeleteSourceDataRequest): SourceDataDeletionCounts {
    const query = this.prepareSourceDataDeletion(request);
    return this.countSourceDataDeletion(query);
  }

  deleteSourceData(request: DeleteSourceDataRequest): DeleteSourceDataResult {
    const query = this.prepareSourceDataDeletion(request);

    return this.transaction(() => {
      const deleted = this.countSourceDataDeletion(query);
      this.database
        .prepare(
          `DELETE FROM players
           WHERE project_id = $projectId AND source_name IN (${query.sourceFilter})`,
        )
        .run(query.parameters);
      this.database
        .prepare(
          `DELETE FROM teams
           WHERE project_id = $projectId AND source_name IN (${query.sourceFilter})`,
        )
        .run(query.parameters);
      this.database
        .prepare(
          `DELETE FROM leagues
           WHERE project_id = $projectId AND source_name IN (${query.sourceFilter})`,
        )
        .run(query.parameters);
      this.projects.touchProject(request.projectId, new Date().toISOString());
      return {
        project: this.getProjectSummary(request.projectId),
        deleted,
      };
    });
  }

  private prepareSourceDataDeletion(request: DeleteSourceDataRequest): {
    parameters: Record<string, string>;
    sourceFilter: string;
  } {
    if (
      !Array.isArray(request.sourceNames) ||
      request.sourceNames.length === 0 ||
      request.sourceNames.some((sourceName) => !isSourceName(sourceName))
    ) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose at least one valid source to delete.',
      });
    }
    this.getProjectSummary(request.projectId);
    const sourceNames = [...new Set(request.sourceNames)];
    const parameters: Record<string, string> = { projectId: request.projectId };
    const placeholders = sourceNames.map((sourceName, index) => {
      const key = `sourceName${index}`;
      parameters[key] = sourceName;
      return `$${key}`;
    });
    return { parameters, sourceFilter: placeholders.join(', ') };
  }

  private countSourceDataDeletion(query: {
    parameters: Record<string, string>;
    sourceFilter: string;
  }): SourceDataDeletionCounts {
    const count = (statement: string): number =>
      Number((this.database.prepare(statement).get(query.parameters) as Row)['count']);
    return {
      leagues: count(
        `SELECT count(*) AS count FROM leagues
         WHERE project_id = $projectId AND source_name IN (${query.sourceFilter})`,
      ),
      teams: count(
        `SELECT count(*) AS count FROM teams
         WHERE project_id = $projectId AND source_name IN (${query.sourceFilter})`,
      ),
      players: count(
        `SELECT count(*) AS count FROM players
         WHERE project_id = $projectId
         AND (
           source_name IN (${query.sourceFilter})
           OR team_id IN (
             SELECT id FROM teams
             WHERE project_id = $projectId AND source_name IN (${query.sourceFilter})
           )
         )`,
      ),
    };
  }

  getProjectSummary(projectId: string): ProjectSummary {
    return this.projects.getProjectSummary(projectId);
  }

  getEntity(request: {
    projectId: string;
    entity: EditableEntityKind;
    id: string;
  }): EditableEntity {
    this.getProjectSummary(request.projectId);
    const row =
      request.entity === 'leagues'
        ? (this.database
            .prepare(
              `SELECT leagues.*,
               (SELECT count(*) FROM teams WHERE teams.league_id = leagues.id) AS team_count,
               (SELECT count(*) FROM players
                JOIN teams ON teams.id = players.team_id
                WHERE teams.league_id = leagues.id) AS player_count
               FROM leagues WHERE leagues.project_id = $projectId AND leagues.id = $id`,
            )
            .get({ projectId: request.projectId, id: request.id }) as Row | null)
        : (this.database
            .prepare(
              `SELECT teams.*,
               (SELECT count(*) FROM players WHERE players.team_id = teams.id) AS player_count
               FROM teams WHERE teams.project_id = $projectId AND teams.id = $id`,
            )
            .get({ projectId: request.projectId, id: request.id }) as Row | null);
    if (!row) {
      throw new ApplicationError({
        code: 'NOT_FOUND',
        message: `${request.entity === 'leagues' ? 'League' : 'Team'} was not found.`,
      });
    }
    const entity = request.entity === 'leagues' ? toLeague(row) : toTeam(row);
    return this.attachCustomBadges(request.entity, [entity])[0];
  }

  updateEntityMetadata(request: UpdateEntityMetadataRequest): EditableEntity {
    const current = this.getEntity(request);
    const metadata = normalizeEntityMetadata(request, current);
    this.validateMetadataLeague(request, current);
    try {
      return this.transaction(() => {
        const now = new Date().toISOString();
        const relation: Record<string, string | number | null> =
          request.entity === 'leagues'
            ? { tier: request.tier ?? null }
            : { leagueId: request.leagueId ?? null };
        this.database.prepare(metadataUpdateQueries[request.entity]).run({
          projectId: request.projectId,
          id: request.id,
          ...metadata,
          ...relation,
          now,
        });
        this.projects.touchProject(request.projectId, now);
        return this.getEntity(request);
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE')) {
        throw new ApplicationError({
          code: 'CONFLICT',
          message: `A ${request.entity === 'leagues' ? 'league' : 'team'} with this Source ID and season already exists.`,
        });
      }
      throw error;
    }
  }

  private availableBadgeIds(
    requested: readonly string[] | undefined,
    list: () => readonly { id: string }[],
  ): string[] {
    const ids = uniqueStrings(requested ?? []);
    if (!ids.length) return [];
    const available = new Set(list().map(({ id }) => id));
    return ids.filter((id) => available.has(id));
  }

  listEntities(request: PageRequest): Page<Entity> {
    if (!['leagues', 'teams', 'players'].includes(request.entity)) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'The requested table is invalid.',
      });
    }
    const project = this.getProjectSummary(request.projectId);
    const pageSize = Math.min(Math.max(request.pageSize, 1), 200);
    const pageIndex = Math.max(request.pageIndex, 0);
    const offset = pageIndex * pageSize;
    const table = request.entity;
    const assignment = badgeAssignmentSchema(table);
    const filters = buildSourceFilters({
      request,
      referenceDate: project.referenceDate,
      badge: {
        ...assignment,
        entityId: `${table}.id`,
        parameterPrefix: 'customBadgeId',
        ids: this.availableBadgeIds(request.customBadgeIds, () => this.listCustomBadges()),
      },
    });
    const clause = filters.clause;
    const values = filters.parameters;
    const total = Number(
      (
        this.database
          .prepare(`SELECT count(*) AS total FROM ${table} WHERE ${clause}`)
          .get(values) as Row
      )['total'],
    );
    const columns = entitySortColumns[table] as Record<string, string>;
    const sort = columns[request.sort] ?? columns['name'];
    const direction = request.direction === 'desc' ? 'DESC' : 'ASC';
    const select = sourceEntitySelect[table];
    const rows = this.database
      .prepare(
        `${select} WHERE ${clause}
         ORDER BY ${sort} ${direction}, name COLLATE NOCASE ASC, id ASC LIMIT $pageSize OFFSET $offset`,
      )
      .all({ ...values, pageSize, offset }) as Row[];
    const mapped = rows.map((row) => {
      if (table === 'leagues') return toLeague(row);
      if (table === 'teams') return toTeam(row);
      return toPlayer(row);
    });
    return {
      rows: this.attachCustomBadges(table, mapped),
      total,
      pageIndex,
      pageSize,
    };
  }

  listEntityFilterOptions(request: EntityFilterOptionsRequest): EntityFilterOptions {
    this.assertTable(request.entity);
    this.getProjectSummary(request.projectId);
    return this.filterOptions.list(request.projectId, request.entity, false);
  }

  previewImportChanges(request: CommitImportRequest): ImportPreview {
    return this.imports.previewImportChanges(request);
  }

  commitImport(request: CommitImportRequest): ImportResult {
    return this.imports.commitImport(request);
  }

  private transaction<T>(operation: () => T): T {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  listCombinedEntityFilterOptions(
    request: CombinedEntityFilterOptionsRequest,
  ): CombinedEntityFilterOptions {
    this.assertTable(request.entity);
    this.getProjectSummary(request.projectId);
    return this.filterOptions.list(request.projectId, request.entity, true);
  }

  listCombinedEntities(request: CombinedPageRequest): Page<CombinedEntity> {
    this.getProjectSummary(request.projectId);
    if (!['leagues', 'teams', 'players'].includes(request.entity)) {
      throw new ApplicationError({ code: 'INVALID_INPUT', message: 'Choose a valid table.' });
    }
    const pageIndex = Math.max(0, Math.floor(request.pageIndex));
    const pageSize = Math.min(200, Math.max(1, Math.floor(request.pageSize)));
    const table = `combined_${request.entity}`;
    const filters = buildCombinedFilters(
      request,
      this.availableBadgeIds(request.customBadgeIds, () => this.listCombinedCustomBadges()),
    );
    const whereClause = filters.clause;
    const parameters = filters.parameters;
    const total = Number(
      (
        this.database
          .prepare(`SELECT count(*) AS count FROM ${table} entity WHERE ${whereClause}`)
          .get(parameters) as Row
      )['count'],
    );
    const pageParameters = {
      ...parameters,
      limit: pageSize,
      offset: pageIndex * pageSize,
    };
    const rows = this.database
      .prepare(
        `${combinedSelect(request.entity)}
         WHERE ${whereClause}
         ORDER BY entity.name COLLATE NOCASE ${request.direction === 'desc' ? 'DESC' : 'ASC'},
                  entity.id ASC
         LIMIT $limit OFFSET $offset`,
      )
      .all(pageParameters) as Row[];
    return {
      rows: this.attachCombinedCustomBadges(
        request.entity,
        rows.map((row) => this.toCombinedEntity(request.entity, row)),
      ),
      total,
      pageIndex,
      pageSize,
    };
  }

  listCombineTeamCandidates(input: {
    projectId: string;
    sourceName?: SourceName;
    leagueId?: string;
    search: string;
    combinedTeamId?: string;
  }): CombineTeamCandidate[] {
    this.getProjectSummary(input.projectId);
    const rows = this.database
      .prepare(
        `SELECT team.*, league.name AS league_name,
           combined_source.combined_team_id,
           combined.name AS combined_team_name,
           (SELECT count(*) FROM players WHERE team_id = team.id) AS player_count
         FROM teams team
         LEFT JOIN leagues league ON league.id = team.league_id
         LEFT JOIN combined_team_sources combined_source ON combined_source.source_team_id = team.id
         LEFT JOIN combined_teams combined ON combined.id = combined_source.combined_team_id
         WHERE team.project_id = $projectId
           AND ($sourceName IS NULL OR team.source_name = $sourceName)
           AND ($leagueId IS NULL OR team.league_id = $leagueId)
           AND (team.name LIKE $search COLLATE NOCASE OR team.source_id LIKE $search)
         ORDER BY (combined_source.combined_team_id = $combinedTeamId) DESC,
                  team.name COLLATE NOCASE ASC, team.id ASC
         LIMIT 100`,
      )
      .all({
        projectId: input.projectId,
        sourceName: input.sourceName ?? null,
        leagueId: input.leagueId ?? null,
        combinedTeamId: input.combinedTeamId ?? '',
        search: `%${input.search.trim()}%`,
      }) as Row[];
    return rows.map((row) => ({
      ...toTeam(row),
      ...(row['combined_team_id']
        ? {
            combinedTeamId: String(row['combined_team_id']),
            combinedTeamName: String(row['combined_team_name']),
          }
        : {}),
    }));
  }

  previewTeamCombination(request: {
    projectId: string;
    sourceTeamIds: string[];
    combinedTeamId?: string;
  }): TeamCombinationPreview {
    return this.combinations.previewTeamCombination(request);
  }

  commitTeamCombination(request: CommitTeamCombinationRequest): TeamCombinationResult {
    return this.combinations.commitTeamCombination(request);
  }

  deleteCombinedEntity(request: {
    projectId: string;
    entity: CombinedEntityKind;
    id: string;
    cascade?: boolean;
  }): ProjectSummary {
    this.getProjectSummary(request.projectId);
    const table = `combined_${request.entity}`;
    const existing = this.database
      .prepare(`SELECT id FROM ${table} WHERE project_id = $projectId AND id = $id`)
      .get({ projectId: request.projectId, id: request.id });
    if (!existing) {
      throw new ApplicationError({ code: 'NOT_FOUND', message: 'Combined record was not found.' });
    }
    return this.transaction(() => {
      if (request.entity === 'leagues' && request.cascade) {
        this.database
          .prepare('DELETE FROM combined_teams WHERE project_id = $projectId AND league_id = $id')
          .run({ projectId: request.projectId, id: request.id });
      }
      this.database
        .prepare(`DELETE FROM ${table} WHERE project_id = $projectId AND id = $id`)
        .run({ projectId: request.projectId, id: request.id });
      this.projects.touchProject(request.projectId, new Date().toISOString());
      return this.getProjectSummary(request.projectId);
    });
  }

  deleteCombinedPlayers(request: DeleteCombinedPlayersRequest): ProjectSummary {
    return this.deleteSelected('players', request, true);
  }

  deleteCombinedLeagues(request: DeleteCombinedLeaguesRequest): ProjectSummary {
    const query = this.selections.prepare({
      entity: 'leagues',
      projectId: request.projectId,
      ids: request.ids,
      combined: true,
    });
    return this.transaction(() => {
      const now = new Date().toISOString();
      if (request.cascade) {
        this.database
          .prepare(
            `DELETE FROM combined_teams
             WHERE project_id = $projectId AND league_id IN (${query.idFilter})`,
          )
          .run(query.parameters);
      }
      this.database
        .prepare(
          `DELETE FROM combined_leagues
           WHERE project_id = $projectId AND id IN (${query.idFilter})`,
        )
        .run(query.parameters);
      this.projects.touchProject(request.projectId, now);
      return this.getProjectSummary(request.projectId);
    });
  }

  deleteCombinedTeams(request: DeleteCombinedTeamsRequest): ProjectSummary {
    return this.deleteSelected('teams', request, true);
  }

  private combinedSources(entity: CombinedEntityKind, combinedId: string): CombinedSourceRef[] {
    const config = {
      leagues: {
        table: 'combined_league_sources',
        combined: 'combined_league_id',
        raw: 'source_league_id',
        kind: 'leagues' as const,
      },
      teams: {
        table: 'combined_team_sources',
        combined: 'combined_team_id',
        raw: 'source_team_id',
        kind: 'teams' as const,
      },
      players: {
        table: 'combined_player_sources',
        combined: 'combined_player_id',
        raw: 'source_player_id',
        kind: 'players' as const,
      },
    }[entity];
    const rows = this.database
      .prepare(
        `SELECT * FROM ${config.table} WHERE ${config.combined} = $combinedId
         ORDER BY source_name`,
      )
      .all({ combinedId }) as Row[];
    const priority = this.getSourcePriority();
    return rows
      .map((row) => {
        const sourceName = String(row['source_name']) as SourceName;
        const sourceId = String(row['source_id']);
        const season = optionalString(row['season']);
        return {
          recordId: optionalString(row[config.raw]),
          sourceName,
          sourceId,
          sourceUrl: buildSourceUrl(sourceName, config.kind, sourceId, season),
          season,
          name: String(row['name']),
          available: row[config.raw] !== null,
        };
      })
      .sort(
        (left, right) => priority.indexOf(left.sourceName) - priority.indexOf(right.sourceName),
      );
  }

  private toCombinedEntity(entity: CombinedEntityKind, row: Row): CombinedEntity {
    const common = {
      id: String(row['id']),
      projectId: String(row['project_id']),
      name: String(row['name']),
      sources: this.combinedSources(entity, String(row['id'])),
      needsReview: Boolean(row['needs_review']),
      createdAt: String(row['created_at']),
      updatedAt: String(row['updated_at']),
      customBadges: [],
    };
    if (entity === 'leagues') {
      return {
        ...common,
        tier: optionalNumber(row['tier']),
        countryName: optionalString(row['country_name']),
        countryCode2: optionalString(row['country_code2']),
        countryCode3: optionalString(row['country_code3']),
        season: optionalString(row['season']),
        teamCount: optionalNumber(row['team_count']),
        playerCount: optionalNumber(row['player_count']),
      } satisfies CombinedLeague;
    }
    if (entity === 'teams') {
      return {
        ...common,
        leagueId: optionalString(row['league_id']),
        leagueName: optionalString(row['league_name']),
        countryName: optionalString(row['country_name']),
        countryCode2: optionalString(row['country_code2']),
        countryCode3: optionalString(row['country_code3']),
        season: optionalString(row['season']),
        playerCount: optionalNumber(row['player_count']),
      } satisfies CombinedTeam;
    }
    return {
      ...common,
      teamId: String(row['team_id']),
      teamName: optionalString(row['team_name']),
      leagueName: optionalString(row['league_name']),
      firstName: optionalString(row['first_name']),
      lastName: optionalString(row['last_name']),
      jerseyNumber: optionalNumber(row['jersey_number']),
      position: optionalString(row['position']) as Player['position'],
      positionDetail: optionalString(row['position_detail']) as Player['positionDetail'],
      birthdate: optionalString(row['birthdate']),
      height: optionalNumber(row['height']),
      weight: optionalNumber(row['weight']),
      foot: optionalString(row['foot']) as Player['foot'],
      joined: optionalString(row['joined']),
      contractExpires: optionalString(row['contract_expires']),
      marketValue: optionalNumber(row['market_value']),
      countryName: optionalString(row['country_name']),
      countryCode2: optionalString(row['country_code2']),
      countryCode3: optionalString(row['country_code3']),
      minutesPlayed: optionalNumber(row['minutes_played']),
    } satisfies CombinedPlayer;
  }

  private getCombinedLeague(id: string): CombinedLeague {
    const row = this.database
      .prepare(
        `SELECT league.*,
           EXISTS (
             SELECT 1 FROM combined_league_sources source
             WHERE source.combined_league_id = league.id AND source.source_league_id IS NULL
           ) AS needs_review
         FROM combined_leagues league WHERE league.id = $id`,
      )
      .get({ id }) as Row | undefined;
    if (!row) {
      throw new ApplicationError({ code: 'NOT_FOUND', message: 'Combined league was not found.' });
    }
    return this.attachCombinedCustomBadges('leagues', [
      this.toCombinedEntity('leagues', row) as CombinedLeague,
    ])[0];
  }

  private getCombinedTeam(id: string): CombinedTeam {
    const row = this.database
      .prepare(
        `SELECT team.*, league.name AS league_name,
           EXISTS (
             SELECT 1 FROM combined_team_sources source
             WHERE source.combined_team_id = team.id AND source.source_team_id IS NULL
           ) OR EXISTS (
             SELECT 1 FROM combined_players player
             JOIN combined_player_sources source ON source.combined_player_id = player.id
             WHERE player.team_id = team.id AND source.source_player_id IS NULL
           ) AS needs_review
         FROM combined_teams team
         LEFT JOIN combined_leagues league ON league.id = team.league_id
         WHERE team.id = $id`,
      )
      .get({ id }) as Row | undefined;
    if (!row) {
      throw new ApplicationError({ code: 'NOT_FOUND', message: 'Combined team was not found.' });
    }
    return this.attachCombinedCustomBadges('teams', [
      this.toCombinedEntity('teams', row) as CombinedTeam,
    ])[0];
  }

  exportRows(projectId: string): { leagues: League[]; teams: Team[]; players: Player[] } {
    this.getProjectSummary(projectId);
    return {
      leagues: this.collectExportRows<League>(projectId, 'leagues', false),
      teams: this.collectExportRows<Team>(projectId, 'teams', false),
      players: this.collectExportRows<Player>(projectId, 'players', false),
    };
  }

  exportCombinedRows(projectId: string): {
    leagues: CombinedLeague[];
    teams: CombinedTeam[];
    players: CombinedPlayer[];
  } {
    return {
      leagues: this.collectExportRows<CombinedLeague>(projectId, 'leagues', true),
      teams: this.collectExportRows<CombinedTeam>(projectId, 'teams', true),
      players: this.collectExportRows<CombinedPlayer>(projectId, 'players', true),
    };
  }

  private attachCustomBadges<T extends Entity>(entity: EntityKind, rows: T[]): T[] {
    return this.badges.attach(entity, rows);
  }

  private attachCombinedCustomBadges<T extends CombinedEntity>(
    entity: CombinedEntityKind,
    rows: T[],
  ): T[] {
    return this.combinedBadges.attach(entity, rows);
  }

  private assertTable(entity: EntityKind, message = 'The requested table is invalid.'): void {
    if (!['leagues', 'teams', 'players'].includes(entity))
      throw new ApplicationError({ code: 'INVALID_INPUT', message });
  }
  private updateBadges(
    request: UpdateEntityCustomBadgesRequest,
    combined: boolean,
  ): UpdateEntityCustomBadgesResult {
    this.assertTable(
      request.entity,
      combined ? 'The requested combined table is invalid.' : 'The requested table is invalid.',
    );
    const selection = this.selections.prepare({
      entity: request.entity,
      projectId: request.projectId,
      ids: request.ids,
      combined,
    });
    const ids = Object.entries(selection.parameters)
      .filter(([key]) => key !== 'projectId')
      .map(([, id]) => id);
    return (combined ? this.combinedBadges : this.badges).updateAssignments(request, ids);
  }
  private deleteSelected(
    entity: EntityKind,
    request: { projectId: string; ids: string[] },
    combined: boolean,
  ): ProjectSummary {
    const query = this.selections.prepare({
      entity,
      projectId: request.projectId,
      ids: request.ids,
      combined,
    });
    return this.transaction(() => {
      const now = new Date().toISOString();
      this.database
        .prepare(
          `DELETE FROM ${combined ? 'combined_' : ''}${entity} WHERE project_id=$projectId AND id IN (${query.idFilter})`,
        )
        .run(query.parameters);
      this.projects.touchProject(request.projectId, now);
      return this.getProjectSummary(request.projectId);
    });
  }
  private collectExportRows<Value extends Entity | CombinedEntity>(
    projectId: string,
    entity: EntityKind,
    combined: boolean,
  ): Value[] {
    const rows: Value[] = [];
    let pageIndex = 0;
    let total = 1;
    while (rows.length < total) {
      const request = {
        projectId,
        entity,
        pageIndex,
        pageSize: 200,
        search: '',
        sort: 'name',
        direction: 'asc' as const,
      };
      const page = combined ? this.listCombinedEntities(request) : this.listEntities(request);
      rows.push(...(page.rows as Value[]));
      total = page.total;
      pageIndex += 1;
    }
    return rows;
  }
  private validateMetadataLeague(
    request: UpdateEntityMetadataRequest,
    current: EditableEntity,
  ): void {
    if (request.entity === 'teams' && request.leagueId) {
      const league = this.getEntity({
        projectId: request.projectId,
        entity: 'leagues',
        id: request.leagueId,
      });
      if (league.sourceName !== current.sourceName) {
        throw new ApplicationError({
          code: 'INVALID_INPUT',
          message: 'A team can only belong to a league from the same provider.',
        });
      }
    }
  }
}
