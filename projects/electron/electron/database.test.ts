import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';

import { SnapshotDatabase } from './database.js';
import { mergeOperation, setupDatabaseTests } from './database.testing.js';

const { createDatabasePath } = setupDatabaseTests();
describe('SnapshotDatabase — database', () => {
  test('records each migration once and preserves data when reopening the database', () => {
    const path = createDatabasePath();
    const database = new SnapshotDatabase(path);
    const project = database.createProject({ name: 'Reopen', referenceDate: '2026-07-01' });
    database.close();
    const readHistory = () => {
      const connection = new DatabaseSync(path);
      try {
        return connection
          .prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version')
          .all();
      } finally {
        connection.close();
      }
    };
    const history = readHistory();
    expect(history.map((row) => row['version'])).toEqual(
      Array.from({ length: 13 }, (_, index) => index + 1),
    );
    const reopened = new SnapshotDatabase(path);
    try {
      expect(reopened.getProjectSummary(project.id)).toMatchObject({ name: 'Reopen' });
    } finally {
      reopened.close();
    }
    expect(readHistory()).toEqual(history);
  });

  test('transactionally migrates the legacy schema and preserves IDs, links, dates, and seasons', () => {
    const path = createDatabasePath();
    const legacyDatabase = new DatabaseSync(path);
    legacyDatabase.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      ) STRICT;
      INSERT INTO schema_migrations VALUES
        (1, '2025-01-01T00:00:00.000Z'),
        (2, '2025-01-02T00:00:00.000Z');
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        reference_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE leagues (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        source TEXT NOT NULL CHECK(source = 'transfermarkt'),
        external_id TEXT NOT NULL,
        name TEXT NOT NULL,
        season TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(project_id, source, external_id, season)
      ) STRICT;
      CREATE TABLE teams (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        league_id TEXT REFERENCES leagues(id) ON DELETE SET NULL,
        source TEXT NOT NULL CHECK(source = 'transfermarkt'),
        external_id TEXT NOT NULL,
        name TEXT NOT NULL,
        season TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(project_id, source, external_id, season)
      ) STRICT;
      CREATE TABLE players (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        source TEXT NOT NULL CHECK(source = 'transfermarkt'),
        external_id TEXT NOT NULL,
        name TEXT NOT NULL,
        first_name TEXT,
        last_name TEXT,
        jersey_number INTEGER,
        position TEXT,
        birthdate TEXT,
        height REAL,
        weight REAL,
        foot TEXT,
        joined TEXT,
        contract_expires TEXT,
        market_value REAL,
        country_name TEXT,
        country_code2 TEXT,
        country_code3 TEXT,
        minutes_played INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(project_id, team_id, source, external_id)
      ) STRICT;
      CREATE INDEX players_project_external
        ON players(project_id, source, external_id);
      INSERT INTO projects VALUES (
        'project-legacy', 'Legacy schema', '2026-01-01',
        '2025-01-01T00:00:00.000Z', '2025-01-04T00:00:00.000Z'
      );
      INSERT INTO leagues VALUES (
        'league-legacy', 'project-legacy', 'transfermarkt', 'GB1',
        'Premier League', '2026', 'https://legacy.test/league',
        '2025-01-01T00:00:00.000Z', '2025-01-02T00:00:00.000Z'
      );
      INSERT INTO teams VALUES (
        'team-legacy', 'project-legacy', 'league-legacy', 'transfermarkt', '281',
        'Manchester City', '2026', 'https://legacy.test/team',
        '2025-01-02T00:00:00.000Z', '2025-01-03T00:00:00.000Z'
      );
      INSERT INTO players(
        id, project_id, team_id, source, external_id, name, created_at, updated_at
      ) VALUES (
        'player-legacy', 'project-legacy', 'team-legacy', 'transfermarkt', '10',
        'Legacy player', '2025-01-03T00:00:00.000Z', '2025-01-04T00:00:00.000Z'
      );
    `);
    legacyDatabase.close();

    const database = new SnapshotDatabase(path);
    expect(
      database.getEntity({
        projectId: 'project-legacy',
        entity: 'leagues',
        id: 'league-legacy',
      }),
    ).toMatchObject({
      sourceName: 'transfermarkt',
      sourceId: 'GB1',
      tier: undefined,
      season: '2026',
      sourceUrl: 'https://www.transfermarkt.com/slug/startseite/wettbewerb/GB1/plus?saison_id=2026',
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-02T00:00:00.000Z',
    });
    expect(
      database.getEntity({
        projectId: 'project-legacy',
        entity: 'teams',
        id: 'team-legacy',
      }),
    ).toMatchObject({ leagueId: 'league-legacy', sourceName: 'transfermarkt', sourceId: '281' });
    const legacyPlayer = database.listEntities({
      projectId: 'project-legacy',
      entity: 'players',
      pageIndex: 0,
      pageSize: 25,
      search: '',
      sort: 'name',
      direction: 'asc',
    }).rows[0];
    expect(legacyPlayer).toMatchObject({
      id: 'player-legacy',
      teamId: 'team-legacy',
      sourceName: 'transfermarkt',
      sourceId: '10',
      name: 'Legacy player',
      positionDetail: undefined,
    });

    database.commitImport({
      projectId: 'project-legacy',
      sourceName: 'transfermarkt',
      operation: mergeOperation(),
      teams: [
        {
          sourceId: '281',
          name: 'Team',
          season: '2026',
          sourceUrl: 'https://example.test/team',
          players: [{ sourceId: 'fresh', name: 'Fresh player', positionDetail: 'ST' }],
        },
      ],
    });
    expect(
      database.listEntities({
        projectId: 'project-legacy',
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: 'Fresh',
        sort: 'name',
        direction: 'asc',
      }).rows[0],
    ).toMatchObject({ name: 'Fresh player', positionDetail: 'ST' });

    database.close();
    const migratedDatabase = new DatabaseSync(path);
    const leagueColumns = migratedDatabase.prepare('PRAGMA table_info(leagues)').all() as {
      name: string;
    }[];
    const teamColumns = migratedDatabase.prepare('PRAGMA table_info(teams)').all() as {
      name: string;
    }[];
    expect(leagueColumns.map(({ name }) => name)).toContain('source_name');
    expect(leagueColumns.map(({ name }) => name)).toContain('source_id');
    expect(leagueColumns.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['country_name', 'country_code2', 'country_code3']),
    );
    expect(leagueColumns.map(({ name }) => name)).not.toContain('source_url');
    expect(leagueColumns.map(({ name }) => name)).not.toContain('external_id');
    expect(teamColumns.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['country_name', 'country_code2', 'country_code3']),
    );
    expect(
      migratedDatabase.prepare('SELECT max(version) AS version FROM schema_migrations').get(),
    ).toMatchObject({ version: 13 });
    migratedDatabase.close();
  });

  test('widens v5 source constraints without changing existing WorldFootball records', () => {
    const path = createDatabasePath();
    const v5Database = new DatabaseSync(path);
    v5Database.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      ) STRICT;
      INSERT INTO schema_migrations VALUES
        (1, '2025-01-01T00:00:00.000Z'),
        (2, '2025-01-02T00:00:00.000Z'),
        (3, '2025-01-03T00:00:00.000Z'),
        (4, '2025-01-04T00:00:00.000Z'),
        (5, '2025-01-05T00:00:00.000Z');
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        reference_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE leagues (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball')),
        source_id TEXT NOT NULL,
        name TEXT NOT NULL,
        season TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(project_id, source_name, source_id, season)
      ) STRICT;
      CREATE TABLE teams (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        league_id TEXT REFERENCES leagues(id) ON DELETE SET NULL,
        source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball')),
        source_id TEXT NOT NULL,
        name TEXT NOT NULL,
        season TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(project_id, source_name, source_id, season)
      ) STRICT;
      CREATE TABLE players (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball')),
        source_id TEXT NOT NULL,
        name TEXT NOT NULL,
        first_name TEXT,
        last_name TEXT,
        jersey_number INTEGER,
        position TEXT,
        birthdate TEXT,
        height REAL,
        weight REAL,
        foot TEXT,
        joined TEXT,
        contract_expires TEXT,
        market_value REAL,
        country_name TEXT,
        country_code2 TEXT,
        country_code3 TEXT,
        minutes_played INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        position_detail TEXT,
        UNIQUE(project_id, team_id, source_name, source_id)
      ) STRICT;
      INSERT INTO projects VALUES (
        'project-v5', 'WorldFootball v5', '2026-01-01',
        '2025-01-01T00:00:00.000Z', '2025-01-04T00:00:00.000Z'
      );
      INSERT INTO leagues VALUES (
        'league-v5', 'project-v5', 'worldfootball',
        'co7093/mexico-lp---serie-b', 'Mexico LP - Serie B', '',
        '2025-01-01T00:00:00.000Z', '2025-01-02T00:00:00.000Z'
      );
      INSERT INTO teams VALUES (
        'team-v5', 'project-v5', 'league-v5', 'worldfootball',
        'te237557/artesanos-metepec', 'Artesanos Metepec', '',
        '2025-01-02T00:00:00.000Z', '2025-01-03T00:00:00.000Z'
      );
      INSERT INTO players(
        id, project_id, team_id, source_name, source_id, name, position,
        created_at, updated_at, position_detail
      ) VALUES (
        'player-v5', 'project-v5', 'team-v5', 'worldfootball',
        'pe599828/oscar-altamirano', 'Óscar Altamirano', 'ATTACKER',
        '2025-01-03T00:00:00.000Z', '2025-01-04T00:00:00.000Z', 'GK'
      );
    `);
    v5Database.close();

    const database = new SnapshotDatabase(path);
    expect(
      database.getEntity({ projectId: 'project-v5', entity: 'leagues', id: 'league-v5' }),
    ).toMatchObject({
      sourceName: 'worldfootball',
      sourceId: 'co7093/mexico-lp---serie-b',
      sourceUrl: 'https://www.worldfootball.net/competition/co7093/mexico-lp---serie-b/',
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-02T00:00:00.000Z',
    });
    expect(
      database.getEntity({ projectId: 'project-v5', entity: 'teams', id: 'team-v5' }),
    ).toMatchObject({ leagueId: 'league-v5', sourceName: 'worldfootball' });
    expect(
      database.listEntities({
        projectId: 'project-v5',
        entity: 'players',
        pageIndex: 0,
        pageSize: 25,
        search: '',
        sort: 'name',
        direction: 'asc',
      }).rows[0],
    ).toMatchObject({
      id: 'player-v5',
      teamId: 'team-v5',
      sourceName: 'worldfootball',
      sourceId: 'pe599828/oscar-altamirano',
      position: 'ATTACKER',
      positionDetail: 'GK',
    });
    database.close();

    const migratedDatabase = new DatabaseSync(path);
    expect(
      migratedDatabase.prepare('SELECT max(version) AS version FROM schema_migrations').get(),
    ).toMatchObject({ version: 13 });
    const leagueSchema = migratedDatabase
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leagues'")
      .get() as { sql: string };
    expect(leagueSchema.sql).toContain("'eurofotbal'");
    expect(migratedDatabase.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    migratedDatabase.close();
  });
});
