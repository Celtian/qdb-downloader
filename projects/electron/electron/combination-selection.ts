import { ApplicationError } from './errors.js';
import { type Row, optionalString } from './row-mappers.js';

export const validateSourceTeams = (
  rows: readonly Row[],
  expectedCount: number,
  combinedTeamId?: string,
): void => {
  if (rows.length !== expectedCount) {
    throw new ApplicationError({
      code: 'NOT_FOUND',
      message: 'One or more source teams were not found.',
    });
  }
  const providers = new Set(rows.map((row) => String(row['source_name'])));
  if (providers.size !== rows.length) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Choose no more than one team from each provider.',
    });
  }
  for (const row of rows) {
    const owner = optionalString(row['combined_team_id']);
    if (owner && owner !== combinedTeamId) {
      throw new ApplicationError({
        code: 'CONFLICT',
        message: `${String(row['name'])} already belongs to ${String(row['combined_team_name'])}.`,
      });
    }
  }
};
