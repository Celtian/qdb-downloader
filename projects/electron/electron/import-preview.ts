import {
  type CommitImportRequest,
  type ImportChangeSummary,
  type ImportConflictSummary,
  type ImportTeam,
  type MergeImportOptions,
  type PlayerInput,
  type SourceName,
  type SynchronizeImportOperation,
} from '../shared/contracts.js';
import { playerIdentity, teamIdentity } from './entity-identity.js';
import type { ImportRecords } from './import-records.js';
import { isLeagueSynchronization } from './import-validation.js';
import { decidePlayerImport } from './player-import-policy.js';
import { type Row, optionalString } from './row-mappers.js';
import { uniqueStrings } from './sql-filters.js';

const emptyChanges = (): ImportChangeSummary => ({
  leagues: { added: 0, updated: 0, preserved: 0, deleted: 0 },
  teams: { added: 0, updated: 0, preserved: 0, moved: 0, detached: 0, deleted: 0 },
  players: { added: 0, updated: 0, preserved: 0, moved: 0, deduplicated: 0, deleted: 0 },
});
const emptyConflicts = (): ImportConflictSummary => ({
  existingRecords: [],
  teamLeagueConflicts: [],
  playerTeamConflicts: [],
});

function recordPlayerDecision(
  changes: ImportChangeSummary['players'],
  decision: ReturnType<typeof decidePlayerImport>,
  refresh: boolean,
): void {
  if (decision.kind === 'add') {
    changes.added += 1;
    return;
  }
  if (decision.kind === 'preserve') {
    changes.preserved += 1;
    return;
  }
  changes[refresh ? 'updated' : 'preserved'] += 1;
  if (decision.move) changes.moved += 1;
  changes.deduplicated += decision.duplicates;
}

export class ImportPreviewCalculator {
  constructor(private readonly records: ImportRecords) {}
  calculateImportChanges(request: CommitImportRequest): ImportChangeSummary {
    const changes = emptyChanges();
    if (request.operation.kind === 'merge')
      this.calculateMergeChanges(request, request.operation.options, changes);
    else this.calculateSynchronizationChanges(request, request.operation, changes);
    return changes;
  }
  private calculateMergeChanges(
    request: CommitImportRequest,
    options: MergeImportOptions,
    changes: ImportChangeSummary,
  ): void {
    const refresh = options.existingRecords === 'refresh';
    const incomingLeague = this.findIncomingLeague(request);
    if (request.league) changes.leagues[this.changeKind(incomingLeague, refresh)] += 1;
    for (const team of request.teams)
      this.recordTeamChanges(request, team, changes, {
        refresh,
        leagueId: incomingLeague?.['id'],
        linkLeague: Boolean(request.league),
        moveLeague: options.teamLeagueConflicts === 'move',
        absentPlayers: 'keep',
        ownershipPolicy: options.playerTeamConflicts,
      });
  }
  private changeKind(
    existing: Row | undefined,
    refresh: boolean,
  ): 'added' | 'updated' | 'preserved' {
    if (!existing) return 'added';
    return refresh ? 'updated' : 'preserved';
  }
  private findIncomingLeague(request: CommitImportRequest): Row | undefined {
    if (!request.league) return undefined;
    return this.records.findEntityByIdentity({
      entity: 'leagues',
      projectId: request.projectId,
      sourceName: request.sourceName,
      sourceId: request.league.sourceId,
      season: request.league.season,
    });
  }
  private recordTeamChanges(
    request: CommitImportRequest,
    team: ImportTeam,
    changes: ImportChangeSummary,
    policy: {
      refresh: boolean;
      leagueId: Row[string] | undefined;
      linkLeague: boolean;
      moveLeague: boolean;
      absentPlayers: 'keep' | 'delete';
      ownershipPolicy: 'keep' | 'move';
    },
  ): void {
    const existingTeam = this.records.findEntityByIdentity({
      entity: 'teams',
      projectId: request.projectId,
      sourceName: request.sourceName,
      sourceId: team.sourceId,
      season: team.season,
    });
    changes.teams[this.changeKind(existingTeam, policy.refresh)] += 1;
    if (
      policy.linkLeague &&
      policy.moveLeague &&
      this.hasLeagueConflict(existingTeam, policy.leagueId)
    )
      changes.teams.moved += 1;
    this.calculatePlayerChanges({
      changes,
      projectId: request.projectId,
      sourceName: request.sourceName,
      existingTeam,
      players: team.players,
      absentPlayers: policy.absentPlayers,
      refreshExisting: policy.refresh,
      ownershipPolicy: policy.ownershipPolicy,
    });
  }

  private hasLeagueConflict(team: Row | undefined, leagueId: Row[string] | undefined): boolean {
    return Boolean(team?.['league_id']) && team?.['league_id'] !== leagueId;
  }

  private calculateSynchronizationChanges(
    request: CommitImportRequest,
    operation: SynchronizeImportOperation,
    changes: ImportChangeSummary,
  ): void {
    const { entity, id } = operation.target;
    if (entity === 'teams') {
      changes.teams.updated = 1;
      const targetRow = this.records.getEntityRow('teams', request.projectId, id);
      this.calculatePlayerChanges({
        changes,
        projectId: request.projectId,
        sourceName: request.sourceName,
        existingTeam: targetRow,
        players: request.teams[0]?.players ?? [],
        absentPlayers: operation.options.absentPlayers,
        refreshExisting: true,
        ownershipPolicy: operation.options.playerTeamConflicts,
      });
      return;
    }
    if (!isLeagueSynchronization(operation)) return;
    changes.leagues.updated = 1;
    const existingTargetTeams = this.records.getTeamRowsForLeague(
      request.projectId,
      id,
      request.sourceName,
    );
    const selectedTeamKeys = new Set(
      request.teams.map((team) => teamIdentity(team.sourceId, team.season)),
    );
    for (const team of request.teams)
      this.recordTeamChanges(request, team, changes, {
        refresh: true,
        leagueId: id,
        linkLeague: true,
        moveLeague: operation.options.teamLeagueConflicts === 'move',
        absentPlayers: operation.options.absentPlayers,
        ownershipPolicy: operation.options.playerTeamConflicts,
      });
    this.recordAbsentTeams(
      existingTargetTeams,
      selectedTeamKeys,
      operation.options.absentTeams,
      changes,
    );
    return;
  }
  private recordAbsentTeams(
    teams: Row[],
    selectedTeamKeys: Set<string>,
    policy: 'keep' | 'detach' | 'delete',
    changes: ImportChangeSummary,
  ): void {
    for (const teamRow of teams) {
      const key = teamIdentity(String(teamRow['source_id']), optionalString(teamRow['season']));
      if (selectedTeamKeys.has(key)) continue;
      if (policy === 'delete') {
        changes.teams.deleted += 1;
        changes.players.deleted += this.records.getPlayerRows(String(teamRow['id'])).length;
      } else if (policy === 'detach') {
        changes.teams.detached += 1;
      }
    }
  }

  private calculatePlayerChanges({
    changes,
    projectId,
    sourceName,
    existingTeam,
    players,
    absentPlayers,
    refreshExisting,
    ownershipPolicy,
  }: {
    changes: ImportChangeSummary;
    projectId: string;
    sourceName: SourceName;
    existingTeam: Row | undefined;
    players: PlayerInput[];
    absentPlayers: 'keep' | 'delete';
    refreshExisting: boolean;
    ownershipPolicy: 'keep' | 'move';
  }): void {
    const existingPlayers = existingTeam
      ? this.records.getPlayerRows(String(existingTeam['id']), sourceName)
      : ([] as Row[]);
    const selectedKeys = new Set<string>();
    for (const player of players) {
      const key = playerIdentity(player);
      selectedKeys.add(key);
      const rows = this.records.getPlayerRowsByIdentity(
        projectId,
        sourceName,
        existingTeam,
        player,
      );
      const decision = decidePlayerImport(rows, existingTeam?.['id'], ownershipPolicy);
      recordPlayerDecision(changes.players, decision, refreshExisting);
    }
    if (absentPlayers === 'delete') {
      changes.players.deleted += existingPlayers.filter(
        (row) => !selectedKeys.has(String(row['source_id'])),
      ).length;
    }
  }

  calculateImportConflicts(request: CommitImportRequest): ImportConflictSummary {
    const conflicts = emptyConflicts();
    const incomingLeague = request.league
      ? this.records.findEntityByIdentity({
          entity: 'leagues',
          projectId: request.projectId,
          sourceName: request.sourceName,
          sourceId: request.league.sourceId,
          season: request.league.season,
        })
      : undefined;
    if (request.league && incomingLeague) {
      conflicts.existingRecords.push({
        entity: 'leagues',
        sourceName: request.sourceName,
        sourceId: request.league.sourceId,
        ...(request.league.season && { season: request.league.season }),
        storedName: String(incomingLeague['name']),
        incomingName: request.league.name,
      });
    }
    for (const team of request.teams)
      this.recordTeamConflict(request, team, conflicts, incomingLeague);
    return conflicts;
  }

  private recordTeamConflict(
    request: CommitImportRequest,
    team: ImportTeam,
    conflicts: ImportConflictSummary,
    incomingLeague: Row | undefined,
  ): void {
    const existingTeam = this.records.findEntityByIdentity({
      entity: 'teams',
      projectId: request.projectId,
      sourceName: request.sourceName,
      sourceId: team.sourceId,
      season: team.season,
    });
    if (existingTeam) {
      conflicts.existingRecords.push({
        entity: 'teams',
        sourceName: request.sourceName,
        sourceId: team.sourceId,
        ...(team.season && { season: team.season }),
        storedName: String(existingTeam['name']),
        incomingName: team.name,
      });
    }
    this.recordLeagueConflict(request, team, conflicts, { existingTeam, incomingLeague });
    for (const player of team.players)
      this.recordPlayerConflict(request, player, conflicts, { existingTeam, team });
  }
  private recordPlayerConflict(
    request: CommitImportRequest,
    player: PlayerInput,
    conflicts: ImportConflictSummary,
    context: { existingTeam: Row | undefined; team: ImportTeam },
  ): void {
    const { existingTeam, team } = context;
    const rows = this.records.getPlayerRowsByIdentity(
      request.projectId,
      request.sourceName,
      existingTeam,
      player,
    );
    if (!rows.length) return;
    const canonical = rows[0];
    conflicts.existingRecords.push({
      entity: 'players',
      sourceName: request.sourceName,
      sourceId: playerIdentity(player),
      storedName: String(canonical['name']),
      incomingName: player.name,
    });
    const currentTeamIds = uniqueStrings(rows.map((row) => String(row['team_id'])));
    const differentTeam = !existingTeam || currentTeamIds.some((id) => id !== existingTeam['id']);
    if (differentTeam) {
      conflicts.playerTeamConflicts.push({
        entity: 'players',
        sourceName: request.sourceName,
        sourceId: playerIdentity(player),
        name: player.name,
        currentParents: currentTeamIds.map((id) => this.records.getTeamName(id)),
        incomingParent: team.name,
        legacyCopyCount: rows.length,
      });
    }
  }
  private recordLeagueConflict(
    request: CommitImportRequest,
    team: ImportTeam,
    conflicts: ImportConflictSummary,
    context: { existingTeam: Row | undefined; incomingLeague: Row | undefined },
  ): void {
    const { existingTeam, incomingLeague } = context;
    if (
      request.league &&
      existingTeam?.['league_id'] &&
      existingTeam['league_id'] !== incomingLeague?.['id']
    ) {
      conflicts.teamLeagueConflicts.push({
        entity: 'teams',
        sourceName: request.sourceName,
        sourceId: team.sourceId,
        name: team.name,
        currentParents: [this.records.getLeagueName(String(existingTeam['league_id']))],
        incomingParent: request.league.name,
        legacyCopyCount: 1,
      });
    }
  }
}
