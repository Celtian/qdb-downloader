import type { DatabaseSync } from 'node:sqlite';

import {
  collectPlayerConflicts,
  identifyPlayers,
  normalizePersonName,
  resolvePlayer,
} from '../shared/combined-data.js';
import {
  type CombineTeamCandidate,
  type CombinedEntity,
  type CombinedLeague,
  type CombinedPageRequest,
  type CombinedPlayer,
  type CombinedTeam,
  type CommitTeamCombinationRequest,
  type FieldResolutions,
  type League,
  type Page,
  type PlayerInput,
  type PlayerMatchGroup,
  type PlayerSourceRecord,
  type SourceName,
  type Team,
  type TeamCombinationPreview,
  type TeamCombinationResult,
  sourceNames,
} from '../shared/contracts.js';
import {
  collectTeamConflicts,
  readResolutions,
  resolveCombinedTeamValues,
  validateMatchGroups,
  validateSelectedPlayerGroups,
} from './combination-rules.js';
import { validateSourceTeams } from './combination-selection.js';
import { CombinedLeagueRepository } from './combined-league-repository.js';
import { replaceCombinedSources } from './combined-source-records.js';
import { ApplicationError } from './errors.js';
import { type Row, optionalString, toLeague, toPlayer, toTeam } from './row-mappers.js';
import { uniqueStrings } from './sql-filters.js';

interface CombinationContext {
  database: DatabaseSync;
  getSourcePriority: () => SourceName[];
  listCombinedEntities: (request: CombinedPageRequest) => Page<CombinedEntity>;
  getCombinedLeague: (id: string) => CombinedLeague;
  getCombinedTeam: (id: string) => CombinedTeam;
  touchProject: (id: string, now: string) => void;
  transaction: <Value>(operation: () => Value) => Value;
}
export class TeamCombinationRepository {
  private readonly database: DatabaseSync;
  private readonly leagues: CombinedLeagueRepository;
  constructor(private readonly context: CombinationContext) {
    this.database = context.database;
    this.leagues = new CombinedLeagueRepository(this.database, {
      sourceLeagues: (teams) => this.listSourceLeagues(teams),
      getLeague: (id) => context.getCombinedLeague(id),
    });
  }
  previewTeamCombination(request: {
    projectId: string;
    sourceTeamIds: string[];
    combinedTeamId?: string;
  }): TeamCombinationPreview {
    const sourceTeams = this.validateCombinationTeams(
      request.projectId,
      request.sourceTeamIds,
      request.combinedTeamId,
    );
    const priority = this.context.getSourcePriority();
    const players = this.listSourcePlayers(sourceTeams);
    const existing = request.combinedTeamId
      ? this.loadExistingPlayerGroups(request.combinedTeamId, players)
      : { groups: [] as PlayerMatchGroup[], resolutions: {} as Record<string, FieldResolutions> };
    const groupedIds = new Set(
      existing.groups.flatMap((group) => group.players.map(({ id }) => id)),
    );
    const matchGroups = [
      ...existing.groups,
      ...identifyPlayers(
        players.filter(({ id }) => !groupedIds.has(id)),
        priority,
      ),
    ];
    const sourceLeagues = this.listSourceLeagues(sourceTeams);
    const detectedCombinedLeagueId = this.detectCombinedLeagueId(
      request.projectId,
      request.combinedTeamId,
      sourceLeagues,
    );
    const listedCombinedLeagues = this.context.listCombinedEntities({
      projectId: request.projectId,
      entity: 'leagues',
      pageIndex: 0,
      pageSize: 200,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows as CombinedLeague[];
    const combinedLeagues =
      detectedCombinedLeagueId &&
      !listedCombinedLeagues.some(({ id }) => id === detectedCombinedLeagueId)
        ? [this.context.getCombinedLeague(detectedCombinedLeagueId), ...listedCombinedLeagues]
        : listedCombinedLeagues;
    const existingResolutions = request.combinedTeamId
      ? readResolutions(
          this.database
            .prepare(
              'SELECT resolutions FROM combined_teams WHERE project_id = $projectId AND id = $id',
            )
            .get({ projectId: request.projectId, id: request.combinedTeamId }) as Row | undefined,
        )
      : {};
    return {
      sourceTeams,
      matchGroups,
      sourceLeagues,
      combinedLeagues,
      detectedCombinedLeagueId,
      existingResolutions,
      existingPlayerResolutions: existing.resolutions,
      conflicts: [
        ...collectTeamConflicts(sourceTeams, priority, existingResolutions),
        ...collectPlayerConflicts(matchGroups, priority, existing.resolutions),
      ],
    };
  }

  private detectCombinedLeagueId(
    projectId: string,
    combinedTeamId: string | undefined,
    sourceLeagues: readonly League[],
  ): string | undefined {
    if (combinedTeamId) {
      const currentLeague = this.database
        .prepare(
          `SELECT league_id FROM combined_teams
           WHERE project_id = $projectId AND id = $combinedTeamId`,
        )
        .get({ projectId, combinedTeamId }) as Row | undefined;
      const currentLeagueId = currentLeague
        ? optionalString(currentLeague['league_id'])
        : undefined;
      if (currentLeagueId) return currentLeagueId;
    }

    if (!sourceLeagues.length) return undefined;
    const parameters = Object.fromEntries(
      sourceLeagues.map(({ id }, index) => [`sourceLeagueId${index}`, id]),
    );
    const placeholders = sourceLeagues.map((_, index) => `$sourceLeagueId${index}`).join(', ');
    const matches = this.database
      .prepare(
        `SELECT DISTINCT source.combined_league_id
         FROM combined_league_sources source
         JOIN combined_leagues league ON league.id = source.combined_league_id
         WHERE league.project_id = $projectId
           AND source.source_league_id IN (${placeholders})
         LIMIT 2`,
      )
      .all({ projectId, ...parameters }) as Row[];
    return matches.length === 1 ? String(matches[0]['combined_league_id']) : undefined;
  }

  commitTeamCombination(request: CommitTeamCombinationRequest): TeamCombinationResult {
    const sourceTeams = this.validateCombinationTeams(
      request.projectId,
      request.sourceTeamIds,
      request.combinedTeamId,
    );
    const sourcePlayers = this.listSourcePlayers(sourceTeams);
    validateMatchGroups(sourcePlayers, request.matchGroups);
    const selectedPlayerGroupIds = validateSelectedPlayerGroups(
      request.matchGroups,
      request.selectedPlayerGroupIds,
    );
    const priority = this.context.getSourcePriority();
    return this.context.transaction(() => {
      const now = new Date().toISOString();
      const league = this.leagues.resolve(request, sourceTeams, priority, now);
      const teamId = request.combinedTeamId ?? crypto.randomUUID();
      this.writeTeam(request, sourceTeams, { teamId, league, priority, now });
      const { addedPlayers, updatedPlayers, deletedPlayers } = this.writePlayers(request, teamId, {
        priority,
        now,
        selectedPlayerGroupIds,
      });
      this.context.touchProject(request.projectId, now);
      const team = this.context.getCombinedTeam(teamId);
      const players = this.context.listCombinedEntities({
        projectId: request.projectId,
        entity: 'players',
        pageIndex: 0,
        pageSize: 200,
        search: '',
        sort: 'name',
        direction: 'asc',
        teamId,
      }).rows as CombinedPlayer[];
      return {
        team,
        ...(league && { league }),
        players,
        addedPlayers,
        updatedPlayers,
        deletedPlayers,
      };
    });
  }

  private validateCombinationTeams(
    projectId: string,
    sourceTeamIds: string[],
    combinedTeamId?: string,
  ): CombineTeamCandidate[] {
    const ids = uniqueStrings(sourceTeamIds);
    if (ids.length < 1 || ids.length > sourceNames.length) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose between one and four source teams.',
      });
    }
    const placeholders = ids.map((_, index) => `$id${index}`);
    const parameters: Record<string, string> = { projectId };
    ids.forEach((id, index) => {
      parameters[`id${index}`] = id;
    });
    const rows = this.database
      .prepare(
        `SELECT team.*, league.name AS league_name,
           combined_source.combined_team_id, combined.name AS combined_team_name,
           (SELECT count(*) FROM players WHERE team_id = team.id) AS player_count
         FROM teams team
         LEFT JOIN leagues league ON league.id = team.league_id
         LEFT JOIN combined_team_sources combined_source ON combined_source.source_team_id = team.id
         LEFT JOIN combined_teams combined ON combined.id = combined_source.combined_team_id
         WHERE team.project_id = $projectId AND team.id IN (${placeholders.join(', ')})`,
      )
      .all(parameters) as Row[];
    validateSourceTeams(rows, ids.length, combinedTeamId);
    const priority = this.context.getSourcePriority();
    return rows
      .map((row) => ({
        ...toTeam(row),
        ...(row['combined_team_id']
          ? {
              combinedTeamId: String(row['combined_team_id']),
              combinedTeamName: String(row['combined_team_name']),
            }
          : {}),
      }))
      .sort(
        (left, right) => priority.indexOf(left.sourceName) - priority.indexOf(right.sourceName),
      );
  }

  private listSourcePlayers(teams: readonly Team[]): PlayerSourceRecord[] {
    const ids = teams.map(({ id }) => id);
    const placeholders = ids.map((_, index) => `$team${index}`);
    const parameters: Record<string, string> = {};
    ids.forEach((id, index) => {
      parameters[`team${index}`] = id;
    });
    const rows = this.database
      .prepare(
        `SELECT player.*, team.name AS team_name
         FROM players player
         JOIN teams team ON team.id = player.team_id
         WHERE player.team_id IN (${placeholders.join(', ')})
         ORDER BY player.name COLLATE NOCASE ASC, player.id ASC`,
      )
      .all(parameters) as Row[];
    return rows.map((row) => {
      const player = toPlayer(row);
      return {
        id: player.id,
        sourceName: player.sourceName,
        sourceUrl: player.sourceUrl,
        teamId: player.teamId,
        teamName: player.teamName ?? '',
        sourceId: player.sourceId,
        name: player.name,
        firstName: player.firstName,
        lastName: player.lastName,
        jerseyNumber: player.jerseyNumber,
        position: player.position,
        positionDetail: player.positionDetail,
        birthdate: player.birthdate,
        height: player.height,
        weight: player.weight,
        foot: player.foot,
        joined: player.joined,
        contractExpires: player.contractExpires,
        marketValue: player.marketValue,
        countryName: player.countryName,
        countryCode2: player.countryCode2,
        countryCode3: player.countryCode3,
        minutesPlayed: player.minutesPlayed,
      };
    });
  }

  private listSourceLeagues(teams: readonly Team[]): League[] {
    const ids = uniqueStrings(teams.map(({ leagueId }) => leagueId ?? ''));
    if (!ids.length) return [];
    const placeholders = ids.map((_, index) => `$id${index}`);
    const parameters: Record<string, string> = {};
    ids.forEach((id, index) => {
      parameters[`id${index}`] = id;
    });
    const rows = this.database
      .prepare(
        `SELECT league.*,
           (SELECT count(*) FROM teams WHERE league_id = league.id) AS team_count,
           (SELECT count(*) FROM players player JOIN teams team ON team.id = player.team_id
             WHERE team.league_id = league.id) AS player_count
         FROM leagues league WHERE league.id IN (${placeholders.join(', ')})`,
      )
      .all(parameters) as Row[];
    return rows.map((row) => toLeague(row));
  }

  private loadExistingPlayerGroups(
    combinedTeamId: string,
    availablePlayers: readonly PlayerSourceRecord[],
  ): { groups: PlayerMatchGroup[]; resolutions: Record<string, FieldResolutions> } {
    const available = new Map(availablePlayers.map((player) => [player.id, player]));
    const rows = this.database
      .prepare(
        `SELECT player.id AS combined_player_id, player.resolutions, source.source_player_id
         FROM combined_players player
         JOIN combined_player_sources source ON source.combined_player_id = player.id
         WHERE player.team_id = $combinedTeamId AND source.source_player_id IS NOT NULL
         ORDER BY player.id, source.source_name`,
      )
      .all({ combinedTeamId }) as Row[];
    const grouped = new Map<string, PlayerSourceRecord[]>();
    const resolutions: Record<string, FieldResolutions> = {};
    for (const row of rows) {
      const sourcePlayer = available.get(String(row['source_player_id']));
      if (!sourcePlayer) continue;
      const id = String(row['combined_player_id']);
      const players = grouped.get(id) ?? [];
      players.push(sourcePlayer);
      grouped.set(id, players);
      resolutions[id] = readResolutions(row);
    }
    return {
      groups: [...grouped.entries()].map(([id, players]) => ({
        id,
        players,
        automatic: false,
        ambiguous: false,
      })),
      resolutions,
    };
  }

  private replaceCombinedTeamSources(combinedTeamId: string, sourceTeams: readonly Team[]): void {
    replaceCombinedSources(this.database, {
      entity: 'team',
      id: combinedTeamId,
      sources: sourceTeams,
    });
  }

  private findCombinedPlayerForGroup(
    combinedTeamId: string,
    group: PlayerMatchGroup,
  ): string | undefined {
    const ids = group.players.map(({ id }) => id);
    const placeholders = ids.map((_, index) => `$id${index}`);
    const parameters: Record<string, string> = { combinedTeamId };
    ids.forEach((id, index) => {
      parameters[`id${index}`] = id;
    });
    const row = this.database
      .prepare(
        `SELECT player.id
         FROM combined_players player
         JOIN combined_player_sources source ON source.combined_player_id = player.id
         WHERE player.team_id = $combinedTeamId
           AND source.source_player_id IN (${placeholders.join(', ')})
         ORDER BY player.updated_at DESC LIMIT 1`,
      )
      .get(parameters) as Row | undefined;
    return row ? String(row['id']) : undefined;
  }

  private upsertCombinedPlayer({
    id,
    projectId,
    teamId,
    player,
    resolutions,
    now,
  }: {
    id: string;
    projectId: string;
    teamId: string;
    player: PlayerInput;
    resolutions: FieldResolutions;
    now: string;
  }): void {
    this.database
      .prepare(
        `INSERT INTO combined_players(
           id, project_id, team_id, name, first_name, last_name, jersey_number, position,
           position_detail, birthdate, height, weight, foot, joined, contract_expires,
           market_value, country_name, country_code2, country_code3, minutes_played,
           resolutions, created_at, updated_at
         ) VALUES (
           $id, $projectId, $teamId, $name, $firstName, $lastName, $jerseyNumber, $position,
           $positionDetail, $birthdate, $height, $weight, $foot, $joined, $contractExpires,
           $marketValue, $countryName, $countryCode2, $countryCode3, $minutesPlayed,
           $resolutions, $now, $now
         )
         ON CONFLICT(id) DO UPDATE SET
           team_id = excluded.team_id, name = excluded.name, first_name = excluded.first_name,
           last_name = excluded.last_name, jersey_number = excluded.jersey_number,
           position = excluded.position, position_detail = excluded.position_detail,
           birthdate = excluded.birthdate, height = excluded.height, weight = excluded.weight,
           foot = excluded.foot, joined = excluded.joined,
           contract_expires = excluded.contract_expires, market_value = excluded.market_value,
           country_name = excluded.country_name, country_code2 = excluded.country_code2,
           country_code3 = excluded.country_code3, minutes_played = excluded.minutes_played,
           resolutions = excluded.resolutions, updated_at = excluded.updated_at`,
      )
      .run({
        id,
        projectId,
        teamId,
        name: player.name.trim(),
        firstName: player.firstName ?? null,
        lastName: player.lastName ?? null,
        jerseyNumber: player.jerseyNumber ?? null,
        position: player.position ?? null,
        positionDetail: player.positionDetail ?? null,
        birthdate: player.birthdate ?? null,
        height: player.height ?? null,
        weight: player.weight ?? null,
        foot: player.foot ?? null,
        joined: player.joined ?? null,
        contractExpires: player.contractExpires ?? null,
        marketValue: player.marketValue ?? null,
        countryName: player.countryName ?? null,
        countryCode2: player.countryCode2 ?? null,
        countryCode3: player.countryCode3 ?? null,
        minutesPlayed: player.minutesPlayed ?? null,
        resolutions: JSON.stringify(resolutions),
        now,
      });
  }

  private replaceCombinedPlayerSources(
    combinedPlayerId: string,
    players: readonly PlayerSourceRecord[],
  ): void {
    replaceCombinedSources(this.database, {
      entity: 'player',
      id: combinedPlayerId,
      sources: players.map((player) => ({
        ...player,
        sourceId: player.sourceId ?? `name:${normalizePersonName(player.name)}`,
      })),
    });
  }

  private writeTeam(
    request: CommitTeamCombinationRequest,
    sourceTeams: readonly Team[],
    context: {
      teamId: string;
      league: CombinedLeague | undefined;
      priority: readonly SourceName[];
      now: string;
    },
  ): void {
    const { teamId, league, priority, now } = context;
    const existingTeam = request.combinedTeamId
      ? (this.database
          .prepare('SELECT * FROM combined_teams WHERE project_id = $projectId AND id = $id')
          .get({ projectId: request.projectId, id: request.combinedTeamId }) as Row | undefined)
      : undefined;
    if (request.combinedTeamId && !existingTeam) {
      throw new ApplicationError({
        code: 'NOT_FOUND',
        message: 'The combined team was not found.',
      });
    }
    const teamValues = resolveCombinedTeamValues(sourceTeams, priority, request.teamResolutions);
    this.database
      .prepare(
        `INSERT INTO combined_teams(
             id, project_id, league_id, name, country_name, country_code2, country_code3,
             season, resolutions, created_at, updated_at
           ) VALUES (
             $id, $projectId, $leagueId, $name, $countryName, $countryCode2, $countryCode3,
             $season, $resolutions, $createdAt, $updatedAt
           )
           ON CONFLICT(id) DO UPDATE SET
             league_id = excluded.league_id, name = excluded.name,
             country_name = excluded.country_name, country_code2 = excluded.country_code2,
             country_code3 = excluded.country_code3, season = excluded.season,
             resolutions = excluded.resolutions, updated_at = excluded.updated_at`,
      )
      .run({
        id: teamId,
        projectId: request.projectId,
        leagueId: league?.id ?? null,
        ...teamValues,
        resolutions: JSON.stringify(request.teamResolutions),
        createdAt: existingTeam?.['created_at'] ?? now,
        updatedAt: now,
      });
    this.replaceCombinedTeamSources(teamId, sourceTeams);
  }
  private writePlayers(
    request: CommitTeamCombinationRequest,
    teamId: string,
    context: {
      priority: readonly SourceName[];
      now: string;
      selectedPlayerGroupIds: ReadonlySet<string>;
    },
  ): { addedPlayers: number; updatedPlayers: number; deletedPlayers: number } {
    const { priority, now, selectedPlayerGroupIds } = context;
    const existingPlayerIds = new Set(
      (
        this.database
          .prepare('SELECT id FROM combined_players WHERE team_id = $teamId')
          .all({ teamId }) as Row[]
      ).map((row) => String(row['id'])),
    );
    const retainedPlayerIds = new Set<string>();
    let addedPlayers = 0;
    let updatedPlayers = 0;
    for (const group of request.matchGroups) {
      if (!selectedPlayerGroupIds.has(group.id)) continue;
      const linked = this.findCombinedPlayerForGroup(teamId, group);
      const playerId = linked ?? crypto.randomUUID();
      const resolutions = request.playerResolutions[group.id] ?? {};
      const player = resolvePlayer(group, priority, resolutions);
      if (!player.name.trim()) {
        throw new ApplicationError({
          code: 'INVALID_INPUT',
          message: 'Every combined player must have a name.',
        });
      }
      this.upsertCombinedPlayer({
        id: playerId,
        projectId: request.projectId,
        teamId,
        player,
        resolutions,
        now,
      });
      this.replaceCombinedPlayerSources(playerId, group.players);
      retainedPlayerIds.add(playerId);
      if (linked) updatedPlayers += 1;
      else addedPlayers += 1;
    }
    const deletedPlayerIds = [...existingPlayerIds].filter((id) => !retainedPlayerIds.has(id));
    for (const id of deletedPlayerIds) {
      this.database.prepare('DELETE FROM combined_players WHERE id = $id').run({ id });
    }

    return { addedPlayers, updatedPlayers, deletedPlayers: deletedPlayerIds.length };
  }
}
