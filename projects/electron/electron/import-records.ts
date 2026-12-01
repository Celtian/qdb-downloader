import type { DatabaseSync } from 'node:sqlite';

import {
  type CommitImportRequest,
  type EditableEntityKind,
  type PlayerInput,
  type SourceName,
} from '../shared/contracts.js';
import { isStablePlayerIdentity, playerIdentity } from './entity-identity.js';
import { ApplicationError } from './errors.js';
import { decidePlayerImport } from './player-import-policy.js';
import { type Row } from './row-mappers.js';

interface PlayerImportRequest {
  projectId: string;
  sourceName: SourceName;
  teamId: string;
  player: PlayerInput;
  now: string;
  refreshData: boolean;
  overrideNames: boolean;
  ownershipPolicy: 'keep' | 'move';
}
export class ImportRecords {
  constructor(private readonly database: DatabaseSync) {}
  touchEntity(entity: 'leagues' | 'teams', projectId: string, id: string, now: string): void {
    this.database
      .prepare(`UPDATE ${entity} SET updated_at = $now WHERE project_id = $projectId AND id = $id`)
      .run({ projectId, id, now });
  }

  findEntityByIdentity({
    entity,
    projectId,
    sourceName,
    sourceId,
    season,
  }: {
    entity: EditableEntityKind;
    projectId: string;
    sourceName: SourceName;
    sourceId: string;
    season: string | undefined;
  }): Row | undefined {
    return this.database
      .prepare(
        `SELECT * FROM ${entity} WHERE project_id = $projectId AND source_name = $sourceName
         AND source_id = $sourceId AND season = $season`,
      )
      .get({ projectId, sourceName, sourceId, season: season ?? '' }) as Row | undefined;
  }

  getEntityRow(entity: EditableEntityKind, projectId: string, id: string): Row {
    const row = this.database
      .prepare(`SELECT * FROM ${entity} WHERE project_id = $projectId AND id = $id`)
      .get({ projectId, id }) as Row | undefined;
    if (!row) throw new ApplicationError({ code: 'NOT_FOUND', message: 'Record was not found.' });
    return row;
  }

  getTeamRowsForLeague(projectId: string, leagueId: string, sourceName?: SourceName): Row[] {
    return this.database
      .prepare(
        `SELECT * FROM teams WHERE project_id = $projectId AND league_id = $leagueId
         AND ($sourceName IS NULL OR source_name = $sourceName)`,
      )
      .all({ projectId, leagueId, sourceName: sourceName ?? null }) as Row[];
  }

  getPlayerRows(teamId: string, sourceName?: SourceName): Row[] {
    return this.database
      .prepare(
        `SELECT * FROM players WHERE team_id = $teamId
         AND ($sourceName IS NULL OR source_name = $sourceName)`,
      )
      .all({ teamId, sourceName: sourceName ?? null }) as Row[];
  }

  getPlayerRowsByIdentity(
    projectId: string,
    sourceName: SourceName,
    team: Row | undefined,
    player: PlayerInput,
  ): Row[] {
    if (!isStablePlayerIdentity(player)) {
      if (!team) return [];
      return this.database
        .prepare(
          `SELECT * FROM players WHERE project_id = $projectId AND team_id = $teamId
           AND source_name = $sourceName AND source_id = $sourceId
           ORDER BY updated_at DESC, id DESC`,
        )
        .all({
          projectId,
          sourceName,
          teamId: team['id'],
          sourceId: playerIdentity(player),
        }) as Row[];
    }
    return this.database
      .prepare(
        `SELECT * FROM players WHERE project_id = $projectId AND source_name = $sourceName
         AND source_id = $sourceId ORDER BY updated_at DESC, id DESC`,
      )
      .all({ projectId, sourceName, sourceId: player.sourceId }) as Row[];
  }

  getLeagueName(id: string): string {
    const row = this.database.prepare('SELECT name FROM leagues WHERE id = $id').get({ id }) as
      Row | undefined;
    return row ? String(row['name']) : 'Unknown league';
  }

  getTeamName(id: string): string {
    const row = this.database.prepare('SELECT name FROM teams WHERE id = $id').get({ id }) as
      Row | undefined;
    return row ? String(row['name']) : 'Unknown team';
  }

  upsertLeague({
    projectId,
    sourceName,
    league,
    now,
    refresh,
  }: {
    projectId: string;
    sourceName: SourceName;
    league: NonNullable<CommitImportRequest['league']>;
    now: string;
    refresh: boolean;
  }): string {
    const id = crypto.randomUUID();
    this.database
      .prepare(
        `INSERT INTO leagues(
          id, project_id, source_name, source_id, name, season, created_at, updated_at
        )
        VALUES ($id, $projectId, $sourceName, $sourceId, $name, $season, $now, $now)
        ON CONFLICT(project_id, source_name, source_id, season) DO UPDATE SET
          name = CASE WHEN $refresh = 1 THEN excluded.name ELSE leagues.name END,
          updated_at = CASE WHEN $refresh = 1 THEN excluded.updated_at ELSE leagues.updated_at END`,
      )
      .run({
        id,
        projectId,
        sourceName,
        sourceId: league.sourceId,
        name: league.name,
        season: league.season ?? '',
        refresh: refresh ? 1 : 0,
        now,
      });
    return String(
      (
        this.database
          .prepare(
            `SELECT id FROM leagues WHERE project_id = $projectId AND source_name = $sourceName
          AND source_id = $sourceId AND season = $season`,
          )
          .get({
            projectId,
            sourceName,
            sourceId: league.sourceId,
            season: league.season ?? '',
          }) as Row
      )['id'],
    );
  }

  upsertTeam({
    projectId,
    sourceName,
    leagueId,
    team,
    now,
    overrideName,
    refreshSource,
    applyLeague,
  }: {
    projectId: string;
    sourceName: SourceName;
    leagueId: string | undefined;
    team: CommitImportRequest['teams'][number];
    now: string;
    overrideName: boolean;
    refreshSource: boolean;
    applyLeague: boolean;
  }): string {
    const id = crypto.randomUUID();
    this.database
      .prepare(
        `INSERT INTO teams(
          id, project_id, league_id, source_name, source_id, name, season, created_at, updated_at
        )
        VALUES ($id, $projectId, $leagueId, $sourceName, $sourceId, $name, $season, $now, $now)
        ON CONFLICT(project_id, source_name, source_id, season) DO UPDATE SET
          league_id = CASE WHEN $applyLeague = 1 THEN excluded.league_id ELSE teams.league_id END,
          name = CASE WHEN $overrideName = 1 THEN excluded.name ELSE teams.name END,
          updated_at = CASE
            WHEN $applyLeague = 1 OR $overrideName = 1 OR $refreshSource = 1
            THEN excluded.updated_at ELSE teams.updated_at END`,
      )
      .run({
        id,
        projectId,
        sourceName,
        leagueId: leagueId ?? null,
        sourceId: team.sourceId,
        name: team.name,
        season: team.season ?? '',
        overrideName: overrideName ? 1 : 0,
        refreshSource: refreshSource ? 1 : 0,
        applyLeague: applyLeague ? 1 : 0,
        now,
      });
    return String(
      (
        this.database
          .prepare(
            `SELECT id FROM teams WHERE project_id = $projectId AND source_name = $sourceName
          AND source_id = $sourceId AND season = $season`,
          )
          .get({
            projectId,
            sourceName,
            sourceId: team.sourceId,
            season: team.season ?? '',
          }) as Row
      )['id'],
    );
  }

  private upsertPlayer({
    projectId,
    sourceName,
    teamId,
    player,
    now,
    overrideNames,
  }: {
    projectId: string;
    sourceName: SourceName;
    teamId: string;
    player: PlayerInput;
    now: string;
    overrideNames: boolean;
  }): void {
    const sourceId = player.sourceId ?? `name:${player.name.trim().toLocaleLowerCase('en')}`;
    this.database
      .prepare(
        `INSERT INTO players(
        id, project_id, team_id, source_name, source_id, name, first_name, last_name, jersey_number,
        position, position_detail, birthdate, height, weight, foot, joined, contract_expires, market_value,
        country_name, country_code2, country_code3, minutes_played, created_at, updated_at
      ) VALUES (
        $id, $projectId, $teamId, $sourceName, $sourceId, $name, $firstName, $lastName,
        $jerseyNumber, $position, $positionDetail, $birthdate, $height, $weight, $foot, $joined, $contractExpires,
        $marketValue, $countryName, $countryCode2, $countryCode3, $minutesPlayed, $now, $now
      ) ON CONFLICT(project_id, team_id, source_name, source_id) DO UPDATE SET
        name = CASE WHEN $overrideNames = 1 THEN excluded.name ELSE players.name END,
        first_name = CASE
          WHEN $overrideNames = 1 THEN excluded.first_name ELSE players.first_name END,
        last_name = CASE
          WHEN $overrideNames = 1 THEN excluded.last_name ELSE players.last_name END,
        jersey_number = excluded.jersey_number, position = excluded.position,
        position_detail = excluded.position_detail, birthdate = excluded.birthdate,
        height = excluded.height, weight = excluded.weight, foot = excluded.foot, joined = excluded.joined,
        contract_expires = excluded.contract_expires, market_value = excluded.market_value,
        country_name = excluded.country_name, country_code2 = excluded.country_code2,
        country_code3 = excluded.country_code3, minutes_played = excluded.minutes_played,
        updated_at = excluded.updated_at`,
      )
      .run({
        id: crypto.randomUUID(),
        projectId,
        sourceName,
        teamId,
        sourceId,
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
        overrideNames: overrideNames ? 1 : 0,
        now,
      });
  }

  importPlayer(input: PlayerImportRequest): void {
    const { projectId, sourceName, teamId, player, now, refreshData, overrideNames } = input;
    const team = this.getEntityRow('teams', projectId, teamId);
    const rows = this.getPlayerRowsByIdentity(projectId, sourceName, team, player);
    if (!rows.length) {
      this.upsertPlayer({
        projectId,
        sourceName,
        teamId,
        player,
        now,
        overrideNames: true,
      });
      return;
    }
    if (!isStablePlayerIdentity(player)) {
      if (refreshData)
        this.upsertPlayer({
          projectId,
          sourceName,
          teamId,
          player,
          now,
          overrideNames,
        });
      return;
    }
    this.updateStablePlayer(input, rows);
  }
  private updateStablePlayer(input: PlayerImportRequest, rows: Row[]): void {
    const { teamId, player, now, refreshData, overrideNames, ownershipPolicy } = input;
    const canonical = rows[0];
    const decision = decidePlayerImport(rows, teamId, ownershipPolicy);
    if (decision.kind === 'preserve') return;
    for (const row of rows.slice(1))
      this.database.prepare('DELETE FROM players WHERE id = $id').run({ id: row['id'] });
    const move = decision.move;
    if (refreshData) {
      this.updatePlayerFromImport({
        id: String(canonical['id']),
        teamId: move ? teamId : String(canonical['team_id']),
        player,
        now,
        overrideNames,
      });
    } else if (move || decision.duplicates > 0) {
      this.database
        .prepare('UPDATE players SET team_id = $teamId, updated_at = $now WHERE id = $id')
        .run({ id: canonical['id'], teamId: move ? teamId : canonical['team_id'], now });
    }
  }

  private updatePlayerFromImport({
    id,
    teamId,
    player,
    now,
    overrideNames,
  }: {
    id: string;
    teamId: string;
    player: PlayerInput;
    now: string;
    overrideNames: boolean;
  }): void {
    this.database
      .prepare(
        `UPDATE players SET
          team_id = $teamId,
          name = CASE WHEN $overrideNames = 1 THEN $name ELSE name END,
          first_name = CASE WHEN $overrideNames = 1 THEN $firstName ELSE first_name END,
          last_name = CASE WHEN $overrideNames = 1 THEN $lastName ELSE last_name END,
          jersey_number = $jerseyNumber, position = $position,
          position_detail = $positionDetail, birthdate = $birthdate,
          height = $height, weight = $weight, foot = $foot, joined = $joined,
          contract_expires = $contractExpires, market_value = $marketValue,
          country_name = $countryName, country_code2 = $countryCode2,
          country_code3 = $countryCode3, minutes_played = $minutesPlayed, updated_at = $now
         WHERE id = $id`,
      )
      .run({
        id,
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
        overrideNames: overrideNames ? 1 : 0,
        now,
      });
  }
}
