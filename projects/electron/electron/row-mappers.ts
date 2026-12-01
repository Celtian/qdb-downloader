import {
  type League,
  type Player,
  type Project,
  type ProjectSummary,
  type SourceName,
  type Team,
  isSourceName,
  sourceNames,
} from '../shared/contracts.js';
import { buildSourceUrl } from './source-url.js';

export type Row = Record<string, string | number | null>;
export const optionalString = (value: string | number | null): string | undefined =>
  value === null || String(value) === '' ? undefined : String(value);
export const optionalNumber = (value: string | number | null | undefined): number | undefined =>
  value == null ? undefined : Number(value);
export function toProject(row: Row): Project {
  return {
    id: String(row['id']),
    name: String(row['name']),
    referenceDate: String(row['reference_date']),
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
  };
}

export function toProjectSummary(row: Row): ProjectSummary {
  const storedSourceNames = new Set(
    String(row['source_names'] ?? '')
      .split(',')
      .filter(isSourceName),
  );
  return {
    ...toProject(row),
    leagueCount: Number(row['league_count']),
    teamCount: Number(row['team_count']),
    playerCount: Number(row['player_count']),
    combinedLeagueCount: Number(row['combined_league_count']),
    combinedTeamCount: Number(row['combined_team_count']),
    combinedPlayerCount: Number(row['combined_player_count']),
    sourceNames: sourceNames.filter((sourceName) => storedSourceNames.has(sourceName)),
  };
}

export function toLeague(row: Row): League {
  const sourceName = String(row['source_name']) as SourceName;
  const sourceId = String(row['source_id']);
  const season = optionalString(row['season']);
  return {
    id: String(row['id']),
    projectId: String(row['project_id']),
    sourceName,
    sourceId,
    name: String(row['name']),
    tier: optionalNumber(row['tier']),
    countryName: optionalString(row['country_name']),
    countryCode2: optionalString(row['country_code2']),
    countryCode3: optionalString(row['country_code3']),
    season,
    sourceUrl: buildSourceUrl(sourceName, 'leagues', sourceId, season) ?? '',
    teamCount: optionalNumber(row['team_count']),
    playerCount: optionalNumber(row['player_count']),
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
    customBadges: [],
  };
}

export function toTeam(row: Row): Team {
  const sourceName = String(row['source_name']) as SourceName;
  const sourceId = String(row['source_id']);
  const season = optionalString(row['season']);
  return {
    id: String(row['id']),
    projectId: String(row['project_id']),
    leagueId: optionalString(row['league_id']),
    leagueName: optionalString(row['league_name']),
    sourceName,
    sourceId,
    name: String(row['name']),
    countryName: optionalString(row['country_name']),
    countryCode2: optionalString(row['country_code2']),
    countryCode3: optionalString(row['country_code3']),
    season,
    sourceUrl: buildSourceUrl(sourceName, 'teams', sourceId, season) ?? '',
    playerCount: optionalNumber(row['player_count']),
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
    customBadges: [],
  };
}

export function toPlayer(row: Row): Player {
  const sourceName = String(row['source_name']) as SourceName;
  const sourceId = String(row['source_id']);
  const sourceUrl = buildSourceUrl(sourceName, 'players', sourceId);
  return {
    id: String(row['id']),
    projectId: String(row['project_id']),
    teamId: String(row['team_id']),
    ...(optionalString(row['team_name']) && { teamName: String(row['team_name']) }),
    leagueName: optionalString(row['league_name']),
    sourceName,
    sourceId,
    ...(sourceUrl && { sourceUrl }),
    name: String(row['name']),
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
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
    customBadges: [],
  };
}
