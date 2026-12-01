import type { DatabaseSync } from 'node:sqlite';

import {
  type CommitImportRequest,
  type EditableEntity,
  type EditableEntityKind,
  type ImportPreview,
  type ImportResult,
  type ImportTeam,
  type LeagueSynchronizeImportOperation,
  type MergeImportOptions,
  type PlayerInput,
  type ProjectSummary,
  type SourceName,
} from '../shared/contracts.js';
import { playerIdentity, teamIdentity } from './entity-identity.js';
import { ImportPreviewCalculator } from './import-preview.js';
import { ImportRecords } from './import-records.js';
import { isLeagueSynchronization, validateImportRequest } from './import-validation.js';
import { type Row, optionalString } from './row-mappers.js';

interface ImportContext {
  database: DatabaseSync;
  getProjectSummary: (id: string) => ProjectSummary;
  getEntity: (request: {
    projectId: string;
    entity: EditableEntityKind;
    id: string;
  }) => EditableEntity;
  touchProject: (id: string, now: string) => void;
  transaction: <Value>(operation: () => Value) => Value;
}
export class ImportRepository {
  private readonly database: DatabaseSync;
  private readonly records: ImportRecords;
  private readonly preview: ImportPreviewCalculator;
  constructor(private readonly context: ImportContext) {
    this.database = context.database;
    this.records = new ImportRecords(this.database);
    this.preview = new ImportPreviewCalculator(this.records);
  }
  previewImportChanges(request: CommitImportRequest): ImportPreview {
    this.context.getProjectSummary(request.projectId);
    this.validateImportRequest(request);
    return {
      changes: this.preview.calculateImportChanges(request),
      conflicts: this.preview.calculateImportConflicts(request),
    };
  }

  commitImport(request: CommitImportRequest): ImportResult {
    this.context.getProjectSummary(request.projectId);
    this.validateImportRequest(request);
    return this.context.transaction(() => {
      const now = new Date().toISOString();
      const changes = this.preview.calculateImportChanges(request);
      if (request.operation.kind === 'merge') this.mergeImport(request, now);
      else this.synchronizeImport(request, now);
      this.context.touchProject(request.projectId, now);
      return {
        leagueCount: request.league ? 1 : 0,
        teamCount: request.teams.length,
        playerCount: request.teams.reduce((total, team) => total + team.players.length, 0),
        changes,
      };
    });
  }

  private validateImportRequest(request: CommitImportRequest): void {
    validateImportRequest(request, (target) =>
      this.context.getEntity({ projectId: request.projectId, ...target }),
    );
  }

  private mergeImport(request: CommitImportRequest, now: string): void {
    if (request.operation.kind !== 'merge') return;
    const refresh = request.operation.options.existingRecords === 'refresh';
    let leagueId: string | undefined;
    if (request.league) {
      leagueId = this.records.upsertLeague({
        projectId: request.projectId,
        sourceName: request.sourceName,
        league: request.league,
        now,
        refresh,
      });
    }
    for (const team of request.teams)
      this.mergeTeam(request, team, { now, leagueId, refresh, options: request.operation.options });
  }

  private synchronizeImport(request: CommitImportRequest, now: string): void {
    if (request.operation.kind !== 'synchronize') return;
    const operation = request.operation;
    const { entity, id } = operation.target;
    if (entity === 'teams') {
      const team = request.teams[0];
      this.records.touchEntity('teams', request.projectId, id, now);
      this.synchronizePlayers({
        projectId: request.projectId,
        sourceName: request.sourceName,
        teamId: id,
        players: team.players,
        now,
        absentPlayers: operation.options.absentPlayers,
        overridePlayerNames: operation.options.overridePlayerNames,
        ownershipPolicy: operation.options.playerTeamConflicts,
      });
      return;
    }

    if (!isLeagueSynchronization(operation)) return;
    const league = request.league;
    if (!league) return;
    this.records.touchEntity('leagues', request.projectId, id, now);
    const selectedTeamKeys = new Set(
      request.teams.map((team) => teamIdentity(team.sourceId, team.season)),
    );
    const existingTargetTeams = this.records.getTeamRowsForLeague(
      request.projectId,
      id,
      request.sourceName,
    );
    for (const team of request.teams) this.synchronizeTeam(request, team, { operation, now });
    this.synchronizeAbsentTeams(request, existingTargetTeams, { operation, now, selectedTeamKeys });
  }

  private synchronizePlayers({
    projectId,
    sourceName,
    teamId,
    players,
    now,
    absentPlayers,
    overridePlayerNames,
    ownershipPolicy,
  }: {
    projectId: string;
    sourceName: SourceName;
    teamId: string;
    players: PlayerInput[];
    now: string;
    absentPlayers: 'keep' | 'delete';
    overridePlayerNames: boolean;
    ownershipPolicy: 'keep' | 'move';
  }): void {
    const selectedKeys = new Set(players.map(playerIdentity));
    for (const player of players) {
      this.records.importPlayer({
        projectId,
        sourceName,
        teamId,
        player,
        now,
        refreshData: true,
        overrideNames: overridePlayerNames,
        ownershipPolicy,
      });
    }
    if (absentPlayers === 'keep') return;
    for (const row of this.records.getPlayerRows(teamId, sourceName)) {
      if (!selectedKeys.has(String(row['source_id']))) {
        this.database.prepare('DELETE FROM players WHERE id = $id').run({ id: row['id'] });
      }
    }
  }

  private mergeTeam(
    request: CommitImportRequest,
    team: ImportTeam,
    context: {
      now: string;
      leagueId: string | undefined;
      refresh: boolean;
      options: MergeImportOptions;
    },
  ): void {
    const { now, leagueId, refresh, options } = context;

    const existingTeam = this.records.findEntityByIdentity({
      entity: 'teams',
      projectId: request.projectId,
      sourceName: request.sourceName,
      sourceId: team.sourceId,
      season: team.season,
    });
    const applyLeague = this.shouldLinkLeague(leagueId, existingTeam, options.teamLeagueConflicts);
    const teamId = this.records.upsertTeam({
      projectId: request.projectId,
      sourceName: request.sourceName,
      leagueId,
      team,
      now,
      overrideName: refresh,
      refreshSource: refresh,
      applyLeague,
    });
    for (const player of team.players) {
      this.records.importPlayer({
        projectId: request.projectId,
        sourceName: request.sourceName,
        teamId,
        player,
        now,
        refreshData: refresh,
        overrideNames: true,
        ownershipPolicy: options.playerTeamConflicts,
      });
    }
  }
  private shouldLinkLeague(
    leagueId: string | undefined,
    team: Row | undefined,
    policy: 'keep' | 'move',
  ): boolean {
    if (!leagueId) return false;
    if (!team) return true;
    if (!team['league_id']) return team['league_id'] !== leagueId;
    return team['league_id'] !== leagueId && policy === 'move';
  }
  private synchronizeTeam(
    request: CommitImportRequest,
    team: ImportTeam,
    context: { operation: LeagueSynchronizeImportOperation; now: string },
  ): void {
    const { operation, now } = context;
    const id = operation.target.id;

    const existingTeam = this.records.findEntityByIdentity({
      entity: 'teams',
      projectId: request.projectId,
      sourceName: request.sourceName,
      sourceId: team.sourceId,
      season: team.season,
    });
    const hasLeagueConflict = Boolean(
      existingTeam?.['league_id'] && existingTeam['league_id'] !== id,
    );
    const teamId = this.records.upsertTeam({
      projectId: request.projectId,
      sourceName: request.sourceName,
      leagueId: id,
      team,
      now,
      overrideName: operation.options.overrideTeamNames,
      refreshSource: true,
      applyLeague: !hasLeagueConflict || operation.options.teamLeagueConflicts === 'move',
    });
    this.synchronizePlayers({
      projectId: request.projectId,
      sourceName: request.sourceName,
      teamId,
      players: team.players,
      now,
      absentPlayers: operation.options.absentPlayers,
      overridePlayerNames: operation.options.overridePlayerNames,
      ownershipPolicy: operation.options.playerTeamConflicts,
    });
  }
  private synchronizeAbsentTeams(
    request: CommitImportRequest,
    existingTargetTeams: Row[],
    context: {
      operation: LeagueSynchronizeImportOperation;
      now: string;
      selectedTeamKeys: Set<string>;
    },
  ): void {
    const { operation, now, selectedTeamKeys } = context;
    const id = operation.target.id;
    for (const teamRow of existingTargetTeams) {
      const key = teamIdentity(String(teamRow['source_id']), optionalString(teamRow['season']));
      if (selectedTeamKeys.has(key)) continue;
      if (operation.options.absentTeams === 'delete') {
        this.database.prepare('DELETE FROM teams WHERE id = $id').run({ id: teamRow['id'] });
      } else if (operation.options.absentTeams === 'detach') {
        this.database
          .prepare(
            `UPDATE teams SET league_id = NULL, updated_at = $now
             WHERE project_id = $projectId AND league_id = $leagueId AND id = $id`,
          )
          .run({ projectId: request.projectId, leagueId: id, id: teamRow['id'], now });
      }
    }
  }
}
