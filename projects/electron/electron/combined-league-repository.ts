import type { DatabaseSync } from 'node:sqlite';

import { resolveNameValue, resolveValue } from '../shared/combined-data.js';
import type {
  CombinedLeague,
  CommitTeamCombinationRequest,
  FieldResolutions,
  League,
  SourceName,
  Team,
} from '../shared/contracts.js';
import { ApplicationError } from './errors.js';
import { uniqueStrings } from './sql-filters.js';

interface LeagueContext {
  sourceLeagues: (teams: readonly Team[]) => League[];
  getLeague: (id: string) => CombinedLeague;
}

const resolvedLeagueValues = (
  leagues: readonly League[],
  priority: readonly SourceName[],
  resolutions: FieldResolutions,
) => {
  const value = (key: 'countryName' | 'countryCode2' | 'countryCode3' | 'season' | 'tier') =>
    resolveValue(
      leagues.map((league) => ({ sourceName: league.sourceName, value: league[key] })),
      priority,
      resolutions[key],
    );
  const resolvedName: unknown =
    resolveNameValue(
      leagues.map((league) => ({ sourceName: league.sourceName, value: league.name })),
      priority,
      resolutions['name'],
    ) ?? '';
  const name = String(resolvedName).trim();
  if (!name)
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'The combined league name is required.',
    });
  return {
    name,
    tier: value('tier') ?? null,
    countryName: value('countryName') ?? null,
    countryCode2: value('countryCode2') ?? null,
    countryCode3: value('countryCode3') ?? null,
    season: value('season') ?? '',
  };
};

export class CombinedLeagueRepository {
  constructor(
    private readonly database: DatabaseSync,
    private readonly context: LeagueContext,
  ) {}

  resolve(
    request: CommitTeamCombinationRequest,
    teams: readonly Team[],
    priority: readonly SourceName[],
    now: string,
  ): CombinedLeague | undefined {
    if (request.league.kind === 'none') return undefined;
    if (request.league.kind === 'existing')
      return this.linkExisting(request.projectId, request.league.combinedLeagueId, teams);
    const leagues = this.selectedLeagues(teams, request.league.sourceLeagueIds);
    const id = crypto.randomUUID();
    const values = resolvedLeagueValues(leagues, priority, request.league.resolutions);
    this.database
      .prepare(
        `INSERT INTO combined_leagues(
      id, project_id, name, tier, country_name, country_code2, country_code3,
      season, resolutions, created_at, updated_at
    ) VALUES ($id, $projectId, $name, $tier, $countryName, $countryCode2, $countryCode3,
      $season, $resolutions, $now, $now)`,
      )
      .run({
        id,
        projectId: request.projectId,
        ...values,
        resolutions: JSON.stringify(request.league.resolutions),
        now,
      });
    this.addSources(id, leagues);
    return this.context.getLeague(id);
  }

  private linkExisting(projectId: string, id: string, teams: readonly Team[]): CombinedLeague {
    const league = this.database
      .prepare('SELECT id FROM combined_leagues WHERE project_id = $projectId AND id = $leagueId')
      .get({ projectId, leagueId: id });
    if (!league)
      throw new ApplicationError({
        code: 'NOT_FOUND',
        message: 'The combined league was not found.',
      });
    const existing = new Set(
      this.database
        .prepare(
          'SELECT source_name FROM combined_league_sources WHERE combined_league_id = $combinedLeagueId',
        )
        .all({ combinedLeagueId: id })
        .map((row) => String(row['source_name'])),
    );
    this.addSources(id, this.context.sourceLeagues(teams), existing);
    return this.context.getLeague(id);
  }

  private selectedLeagues(teams: readonly Team[], sourceIds: readonly string[]): League[] {
    const available = new Set(uniqueStrings(teams.map(({ leagueId }) => leagueId ?? '')));
    const ids = uniqueStrings(sourceIds);
    if (!ids.length || ids.some((id) => !available.has(id))) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose valid source leagues for the combined league.',
      });
    }
    return this.context.sourceLeagues(teams).filter(({ id }) => ids.includes(id));
  }

  private addSources(
    id: string,
    leagues: readonly League[],
    existing: ReadonlySet<string> = new Set(),
  ): void {
    const insert = this.database.prepare(`INSERT INTO combined_league_sources(
      id, combined_league_id, source_league_id, source_name, source_id, season, name
    ) VALUES ($id, $combinedLeagueId, $sourceLeagueId, $sourceName, $sourceId, $season, $name)`);
    for (const league of leagues) {
      if (existing.has(league.sourceName)) continue;
      insert.run({
        id: crypto.randomUUID(),
        combinedLeagueId: id,
        sourceLeagueId: league.id,
        sourceName: league.sourceName,
        sourceId: league.sourceId,
        season: league.season ?? '',
        name: league.name,
      });
    }
  }
}
