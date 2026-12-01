// Historical SQL stays ordered and immutable; each migration is applied in its own transaction.
export const schemaMigrations = [
  {
    version: 1,
    sql: `
        CREATE TABLE projects (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 80),
          reference_date TEXT NOT NULL CHECK(reference_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        ) STRICT;
        CREATE TABLE leagues (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          source TEXT NOT NULL CHECK(source = 'transfermarkt'),
          external_id TEXT NOT NULL,
          name TEXT NOT NULL CHECK(length(trim(name)) > 0),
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
          name TEXT NOT NULL CHECK(length(trim(name)) > 0),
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
          name TEXT NOT NULL CHECK(length(trim(name)) > 0),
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
        CREATE INDEX leagues_project_name ON leagues(project_id, name COLLATE NOCASE);
        CREATE INDEX teams_project_name ON teams(project_id, name COLLATE NOCASE);
        CREATE INDEX teams_league ON teams(league_id);
        CREATE INDEX players_project_name ON players(project_id, name COLLATE NOCASE);
        CREATE INDEX players_team ON players(team_id);
      `,
  },
  {
    version: 2,
    sql: `CREATE INDEX IF NOT EXISTS players_project_external
           ON players(project_id, source, external_id)`,
  },
  {
    version: 3,
    sql: 'ALTER TABLE players ADD COLUMN position_detail TEXT',
  },
  {
    version: 4,
    sql: `
          CREATE TABLE leagues_v4 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            season TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(project_id, source_name, source_id, season)
          ) STRICT;
          CREATE TABLE teams_v4 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            league_id TEXT REFERENCES leagues_v4(id) ON DELETE SET NULL,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            season TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(project_id, source_name, source_id, season)
          ) STRICT;
          CREATE TABLE players_v4 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            team_id TEXT NOT NULL REFERENCES teams_v4(id) ON DELETE CASCADE,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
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
          INSERT INTO leagues_v4(
            id, project_id, source_name, source_id, name, season, created_at, updated_at
          )
          SELECT id, project_id, source, external_id, name, season, created_at, updated_at
          FROM leagues;
          INSERT INTO teams_v4(
            id, project_id, league_id, source_name, source_id, name, season, created_at, updated_at
          )
          SELECT id, project_id, league_id, source, external_id, name, season, created_at, updated_at
          FROM teams;
          INSERT INTO players_v4(
            id, project_id, team_id, source_name, source_id, name, first_name, last_name,
            jersey_number, position, birthdate, height, weight, foot, joined, contract_expires,
            market_value, country_name, country_code2, country_code3, minutes_played, created_at,
            updated_at, position_detail
          )
          SELECT id, project_id, team_id, source, external_id, name, first_name, last_name,
            jersey_number, position, birthdate, height, weight, foot, joined, contract_expires,
            market_value, country_name, country_code2, country_code3, minutes_played, created_at,
            updated_at, position_detail
          FROM players;
          DROP TABLE players;
          DROP TABLE teams;
          DROP TABLE leagues;
          ALTER TABLE leagues_v4 RENAME TO leagues;
          ALTER TABLE teams_v4 RENAME TO teams;
          ALTER TABLE players_v4 RENAME TO players;
          CREATE INDEX leagues_project_name ON leagues(project_id, name COLLATE NOCASE);
          CREATE INDEX teams_project_name ON teams(project_id, name COLLATE NOCASE);
          CREATE INDEX teams_league ON teams(league_id);
          CREATE INDEX players_project_name ON players(project_id, name COLLATE NOCASE);
          CREATE INDEX players_team ON players(team_id);
          CREATE INDEX players_project_source
            ON players(project_id, source_name, source_id);
        `,
  },
  {
    version: 5,
    sql: `
          CREATE TABLE leagues_v5 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            season TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(project_id, source_name, source_id, season)
          ) STRICT;
          CREATE TABLE teams_v5 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            league_id TEXT REFERENCES leagues_v5(id) ON DELETE SET NULL,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            season TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(project_id, source_name, source_id, season)
          ) STRICT;
          CREATE TABLE players_v5 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            team_id TEXT NOT NULL REFERENCES teams_v5(id) ON DELETE CASCADE,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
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
          INSERT INTO leagues_v5
          SELECT * FROM leagues;
          INSERT INTO teams_v5
          SELECT * FROM teams;
          INSERT INTO players_v5
          SELECT * FROM players;
          DROP TABLE players;
          DROP TABLE teams;
          DROP TABLE leagues;
          ALTER TABLE leagues_v5 RENAME TO leagues;
          ALTER TABLE teams_v5 RENAME TO teams;
          ALTER TABLE players_v5 RENAME TO players;
          CREATE INDEX leagues_project_name ON leagues(project_id, name COLLATE NOCASE);
          CREATE INDEX teams_project_name ON teams(project_id, name COLLATE NOCASE);
          CREATE INDEX teams_league ON teams(league_id);
          CREATE INDEX players_project_name ON players(project_id, name COLLATE NOCASE);
          CREATE INDEX players_team ON players(team_id);
          CREATE INDEX players_project_source
            ON players(project_id, source_name, source_id);
        `,
  },
  {
    version: 6,
    sql: `
          CREATE TABLE leagues_v6 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball', 'eurofotbal')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            season TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(project_id, source_name, source_id, season)
          ) STRICT;
          CREATE TABLE teams_v6 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            league_id TEXT REFERENCES leagues_v6(id) ON DELETE SET NULL,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball', 'eurofotbal')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            season TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(project_id, source_name, source_id, season)
          ) STRICT;
          CREATE TABLE players_v6 (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            team_id TEXT NOT NULL REFERENCES teams_v6(id) ON DELETE CASCADE,
            source_name TEXT NOT NULL CHECK(source_name IN ('transfermarkt', 'soccerway', 'worldfootball', 'eurofotbal')),
            source_id TEXT NOT NULL CHECK(length(trim(source_id)) > 0),
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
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
          INSERT INTO leagues_v6
          SELECT * FROM leagues;
          INSERT INTO teams_v6
          SELECT * FROM teams;
          INSERT INTO players_v6
          SELECT * FROM players;
          DROP TABLE players;
          DROP TABLE teams;
          DROP TABLE leagues;
          ALTER TABLE leagues_v6 RENAME TO leagues;
          ALTER TABLE teams_v6 RENAME TO teams;
          ALTER TABLE players_v6 RENAME TO players;
          CREATE INDEX leagues_project_name ON leagues(project_id, name COLLATE NOCASE);
          CREATE INDEX teams_project_name ON teams(project_id, name COLLATE NOCASE);
          CREATE INDEX teams_league ON teams(league_id);
          CREATE INDEX players_project_name ON players(project_id, name COLLATE NOCASE);
          CREATE INDEX players_team ON players(team_id);
          CREATE INDEX players_project_source
            ON players(project_id, source_name, source_id);
        `,
  },
  {
    version: 7,
    sql: `
          ALTER TABLE leagues ADD COLUMN country_name TEXT
            CHECK(country_name IS NULL OR length(trim(country_name)) > 0);
          ALTER TABLE leagues ADD COLUMN country_code2 TEXT
            CHECK(country_code2 IS NULL OR length(country_code2) = 2);
          ALTER TABLE leagues ADD COLUMN country_code3 TEXT
            CHECK(country_code3 IS NULL OR length(country_code3) = 3);
        `,
  },
  {
    version: 8,
    sql: `
          ALTER TABLE teams ADD COLUMN country_name TEXT
            CHECK(country_name IS NULL OR length(trim(country_name)) > 0);
          ALTER TABLE teams ADD COLUMN country_code2 TEXT
            CHECK(country_code2 IS NULL OR length(country_code2) = 2);
          ALTER TABLE teams ADD COLUMN country_code3 TEXT
            CHECK(country_code3 IS NULL OR length(country_code3) = 3);
        `,
  },
  {
    version: 9,
    sql: `
          ALTER TABLE leagues ADD COLUMN tier INTEGER
            CHECK(tier IS NULL OR (tier BETWEEN 1 AND 10 AND typeof(tier) = 'integer'));
        `,
  },
  {
    version: 10,
    sql: `
          CREATE TABLE application_preferences (
            key TEXT PRIMARY KEY CHECK(length(trim(key)) > 0),
            value TEXT NOT NULL
          ) STRICT;
        `,
  },
  {
    version: 11,
    sql: `
          CREATE TABLE custom_badges (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL COLLATE NOCASE UNIQUE
              CHECK(length(trim(name)) BETWEEN 1 AND 40),
            description TEXT NOT NULL
              CHECK(length(trim(description)) BETWEEN 1 AND 200),
            color TEXT NOT NULL
              CHECK(color IN ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink')),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE league_custom_badges (
            badge_id TEXT NOT NULL REFERENCES custom_badges(id) ON DELETE CASCADE,
            league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
            PRIMARY KEY (badge_id, league_id)
          ) STRICT;
          CREATE TABLE team_custom_badges (
            badge_id TEXT NOT NULL REFERENCES custom_badges(id) ON DELETE CASCADE,
            team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
            PRIMARY KEY (badge_id, team_id)
          ) STRICT;
          CREATE TABLE player_custom_badges (
            badge_id TEXT NOT NULL REFERENCES custom_badges(id) ON DELETE CASCADE,
            player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
            PRIMARY KEY (badge_id, player_id)
          ) STRICT;
          CREATE INDEX league_custom_badges_entity ON league_custom_badges(league_id);
          CREATE INDEX team_custom_badges_entity ON team_custom_badges(team_id);
          CREATE INDEX player_custom_badges_entity ON player_custom_badges(player_id);
        `,
  },
  {
    version: 12,
    sql: `
          CREATE TABLE combined_leagues (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            tier INTEGER CHECK(tier IS NULL OR (tier BETWEEN 1 AND 10 AND typeof(tier) = 'integer')),
            country_name TEXT,
            country_code2 TEXT CHECK(country_code2 IS NULL OR length(country_code2) = 2),
            country_code3 TEXT CHECK(country_code3 IS NULL OR length(country_code3) = 3),
            season TEXT NOT NULL DEFAULT '',
            resolutions TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(resolutions)),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE combined_teams (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            league_id TEXT REFERENCES combined_leagues(id) ON DELETE SET NULL,
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            country_name TEXT,
            country_code2 TEXT CHECK(country_code2 IS NULL OR length(country_code2) = 2),
            country_code3 TEXT CHECK(country_code3 IS NULL OR length(country_code3) = 3),
            season TEXT NOT NULL DEFAULT '',
            resolutions TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(resolutions)),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE combined_players (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            team_id TEXT NOT NULL REFERENCES combined_teams(id) ON DELETE CASCADE,
            name TEXT NOT NULL CHECK(length(trim(name)) > 0),
            first_name TEXT,
            last_name TEXT,
            jersey_number INTEGER,
            position TEXT,
            position_detail TEXT,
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
            resolutions TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(resolutions)),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE combined_league_sources (
            id TEXT PRIMARY KEY,
            combined_league_id TEXT NOT NULL REFERENCES combined_leagues(id) ON DELETE CASCADE,
            source_league_id TEXT UNIQUE REFERENCES leagues(id) ON DELETE SET NULL,
            source_name TEXT NOT NULL,
            source_id TEXT NOT NULL,
            season TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL,
            UNIQUE(combined_league_id, source_name)
          ) STRICT;
          CREATE TABLE combined_team_sources (
            id TEXT PRIMARY KEY,
            combined_team_id TEXT NOT NULL REFERENCES combined_teams(id) ON DELETE CASCADE,
            source_team_id TEXT UNIQUE REFERENCES teams(id) ON DELETE SET NULL,
            source_name TEXT NOT NULL,
            source_id TEXT NOT NULL,
            season TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL,
            UNIQUE(combined_team_id, source_name)
          ) STRICT;
          CREATE TABLE combined_player_sources (
            id TEXT PRIMARY KEY,
            combined_player_id TEXT NOT NULL REFERENCES combined_players(id) ON DELETE CASCADE,
            source_player_id TEXT UNIQUE REFERENCES players(id) ON DELETE SET NULL,
            source_name TEXT NOT NULL,
            source_id TEXT NOT NULL,
            name TEXT NOT NULL,
            UNIQUE(combined_player_id, source_name)
          ) STRICT;
          CREATE INDEX combined_leagues_project_name
            ON combined_leagues(project_id, name COLLATE NOCASE);
          CREATE INDEX combined_teams_project_name
            ON combined_teams(project_id, name COLLATE NOCASE);
          CREATE INDEX combined_teams_league ON combined_teams(league_id);
          CREATE INDEX combined_players_project_name
            ON combined_players(project_id, name COLLATE NOCASE);
          CREATE INDEX combined_players_team ON combined_players(team_id);
        `,
  },
  {
    version: 13,
    sql: `
          CREATE TABLE combined_custom_badges (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL COLLATE NOCASE UNIQUE
              CHECK(length(trim(name)) BETWEEN 1 AND 40),
            description TEXT NOT NULL
              CHECK(length(trim(description)) BETWEEN 1 AND 200),
            color TEXT NOT NULL
              CHECK(color IN ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink')),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE combined_league_custom_badges (
            badge_id TEXT NOT NULL REFERENCES combined_custom_badges(id) ON DELETE CASCADE,
            combined_league_id TEXT NOT NULL REFERENCES combined_leagues(id) ON DELETE CASCADE,
            PRIMARY KEY (badge_id, combined_league_id)
          ) STRICT;
          CREATE TABLE combined_team_custom_badges (
            badge_id TEXT NOT NULL REFERENCES combined_custom_badges(id) ON DELETE CASCADE,
            combined_team_id TEXT NOT NULL REFERENCES combined_teams(id) ON DELETE CASCADE,
            PRIMARY KEY (badge_id, combined_team_id)
          ) STRICT;
          CREATE TABLE combined_player_custom_badges (
            badge_id TEXT NOT NULL REFERENCES combined_custom_badges(id) ON DELETE CASCADE,
            combined_player_id TEXT NOT NULL REFERENCES combined_players(id) ON DELETE CASCADE,
            PRIMARY KEY (badge_id, combined_player_id)
          ) STRICT;
          CREATE INDEX combined_league_custom_badges_entity
            ON combined_league_custom_badges(combined_league_id);
          CREATE INDEX combined_team_custom_badges_entity
            ON combined_team_custom_badges(combined_team_id);
          CREATE INDEX combined_player_custom_badges_entity
            ON combined_player_custom_badges(combined_player_id);
        `,
  },
] as const;
