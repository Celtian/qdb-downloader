import type { DatabaseSync } from 'node:sqlite';

import { type ProjectSummary } from '../shared/contracts.js';
import { isReferenceDate } from '../shared/reference-date.js';
import { ApplicationError } from './errors.js';
import { type Row, toProjectSummary } from './row-mappers.js';

export class ProjectRepository {
  constructor(
    private readonly database: DatabaseSync,
    private readonly transaction: <Value>(operation: () => Value) => Value,
  ) {}
  listProjects(): ProjectSummary[] {
    const rows = this.database
      .prepare(
        `WITH project_sources AS (
           SELECT project_id, source_name FROM leagues
           UNION
           SELECT project_id, source_name FROM teams
           UNION
           SELECT project_id, source_name FROM players
         ),
         source_summaries AS (
           SELECT project_id, group_concat(source_name) AS source_names
           FROM project_sources
           GROUP BY project_id
         )
         SELECT p.*,
         COALESCE(l.league_count, 0) AS league_count,
         COALESCE(t.team_count, 0) AS team_count,
         COALESCE(pl.player_count, 0) AS player_count,
         COALESCE(cl.combined_league_count, 0) AS combined_league_count,
         COALESCE(ct.combined_team_count, 0) AS combined_team_count,
         COALESCE(cp.combined_player_count, 0) AS combined_player_count,
         COALESCE(s.source_names, '') AS source_names
         FROM projects p
         LEFT JOIN (
           SELECT project_id, count(*) AS league_count FROM leagues GROUP BY project_id
         ) l ON l.project_id = p.id
         LEFT JOIN (
           SELECT project_id, count(*) AS team_count FROM teams GROUP BY project_id
         ) t ON t.project_id = p.id
         LEFT JOIN (
           SELECT project_id, count(*) AS player_count FROM players GROUP BY project_id
         ) pl ON pl.project_id = p.id
         LEFT JOIN (
           SELECT project_id, count(*) AS combined_league_count
           FROM combined_leagues GROUP BY project_id
         ) cl ON cl.project_id = p.id
         LEFT JOIN (
           SELECT project_id, count(*) AS combined_team_count
           FROM combined_teams GROUP BY project_id
         ) ct ON ct.project_id = p.id
         LEFT JOIN (
           SELECT project_id, count(*) AS combined_player_count
           FROM combined_players GROUP BY project_id
         ) cp ON cp.project_id = p.id
         LEFT JOIN source_summaries s ON s.project_id = p.id
         ORDER BY p.reference_date DESC, p.name COLLATE NOCASE ASC`,
      )
      .all() as Row[];
    return rows.map((row) => toProjectSummary(row));
  }

  createProject(input: { name: string; referenceDate: string }): ProjectSummary {
    const name = input.name.trim();
    if (!name || name.length > 80 || !isReferenceDate(input.referenceDate)) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Enter a project name and a valid reference date.',
      });
    }
    const now = new Date().toISOString();
    const project: ProjectSummary = {
      id: crypto.randomUUID(),
      name,
      referenceDate: input.referenceDate,
      createdAt: now,
      updatedAt: now,
      leagueCount: 0,
      teamCount: 0,
      playerCount: 0,
      combinedLeagueCount: 0,
      combinedTeamCount: 0,
      combinedPlayerCount: 0,
      sourceNames: [],
    };
    try {
      this.database
        .prepare(
          `INSERT INTO projects(id, name, reference_date, created_at, updated_at)
                VALUES ($id, $name, $referenceDate, $createdAt, $updatedAt)`,
        )
        .run({
          id: project.id,
          name: project.name,
          referenceDate: project.referenceDate,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
        });
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE')) {
        throw new ApplicationError({
          code: 'CONFLICT',
          message: 'A project with this name already exists.',
        });
      }
      throw error;
    }
    return project;
  }

  renameProject(input: { projectId: string; name: string }): ProjectSummary {
    const name = input.name.trim();
    if (!name || name.length > 80) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Enter a project name using at most 80 characters.',
      });
    }
    this.getProjectSummary(input.projectId);
    try {
      this.database
        .prepare(`UPDATE projects SET name = $name, updated_at = $updatedAt WHERE id = $projectId`)
        .run({ projectId: input.projectId, name, updatedAt: new Date().toISOString() });
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE')) {
        throw new ApplicationError({
          code: 'CONFLICT',
          message: 'A project with this name already exists.',
        });
      }
      throw error;
    }
    return this.getProjectSummary(input.projectId);
  }

  deleteProject(projectId: string): ProjectSummary {
    const project = this.getProjectSummary(projectId);
    this.database.prepare('DELETE FROM projects WHERE id = $projectId').run({ projectId });
    return project;
  }

  deleteAllProjects(): string[] {
    return this.transaction(() => {
      const projectIds = (
        this.database.prepare('SELECT id FROM projects ORDER BY id').all() as Row[]
      ).map((row) => String(row['id']));
      this.database.prepare('DELETE FROM projects').run();
      return projectIds;
    });
  }

  getProjectSummary(projectId: string): ProjectSummary {
    const row = this.database
      .prepare(
        `SELECT p.*,
        (SELECT count(*) FROM leagues WHERE project_id = p.id) AS league_count,
        (SELECT count(*) FROM teams WHERE project_id = p.id) AS team_count,
        (SELECT count(*) FROM players WHERE project_id = p.id) AS player_count,
        (SELECT count(*) FROM combined_leagues WHERE project_id = p.id) AS combined_league_count,
        (SELECT count(*) FROM combined_teams WHERE project_id = p.id) AS combined_team_count,
        (SELECT count(*) FROM combined_players WHERE project_id = p.id) AS combined_player_count,
        COALESCE(
          (
            SELECT group_concat(source_name)
            FROM (
              SELECT source_name FROM leagues WHERE project_id = p.id
              UNION
              SELECT source_name FROM teams WHERE project_id = p.id
              UNION
              SELECT source_name FROM players WHERE project_id = p.id
            )
          ),
          ''
        ) AS source_names
        FROM projects p WHERE p.id = $projectId`,
      )
      .get({ projectId }) as Row | null;
    if (!row) throw new ApplicationError({ code: 'NOT_FOUND', message: 'Project was not found.' });
    return toProjectSummary(row);
  }

  touchProject(projectId: string, updatedAt: string): void {
    this.database
      .prepare('UPDATE projects SET updated_at = $updatedAt WHERE id = $projectId')
      .run({ projectId, updatedAt });
  }
}
