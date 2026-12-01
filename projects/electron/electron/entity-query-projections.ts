export const sourceEntitySelect = {
  leagues: `SELECT leagues.*,
           (SELECT count(*) FROM teams WHERE teams.league_id = leagues.id) AS team_count,
           (SELECT count(*) FROM players
            JOIN teams ON teams.id = players.team_id
            WHERE teams.league_id = leagues.id) AS player_count
           FROM leagues`,
  teams: `SELECT teams.*,
             (SELECT count(*) FROM players WHERE players.team_id = teams.id) AS player_count,
             (SELECT name FROM leagues WHERE leagues.id = teams.league_id) AS league_name
             FROM teams`,
  players: `SELECT players.*,
             (SELECT name FROM teams WHERE teams.id = players.team_id) AS team_name,
             (SELECT leagues.name
              FROM teams
              JOIN leagues ON leagues.id = teams.league_id
              WHERE teams.id = players.team_id) AS league_name
             FROM players`,
} as const;
