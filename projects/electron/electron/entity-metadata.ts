import {
  type EditableEntity,
  type UpdateEntityMetadataRequest,
  leagueTiers,
  sourceSupportsSeason,
} from '../shared/contracts.js';
import { findFootballCountryByCode3 } from '../shared/football-countries.js';
import { ApplicationError } from './errors.js';
import { parseSourceIdentifier } from './source-identifiers.js';

export const metadataUpdateQueries = {
  leagues: `UPDATE leagues SET name = $name, country_name = $countryName,
    country_code2 = $countryCode2, country_code3 = $countryCode3,
    source_id = $sourceId, season = $season, tier = $tier, updated_at = $now
    WHERE project_id = $projectId AND id = $id`,
  teams: `UPDATE teams SET name = $name, country_name = $countryName,
    country_code2 = $countryCode2, country_code3 = $countryCode3,
    source_id = $sourceId, season = $season, league_id = $leagueId, updated_at = $now
    WHERE project_id = $projectId AND id = $id`,
};

const validateTier = (request: UpdateEntityMetadataRequest): void => {
  if (request.entity !== 'leagues' || request.tier === undefined) return;
  if (!(leagueTiers as readonly number[]).includes(request.tier)) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Choose a tier from 1 to 10 or leave it empty.',
    });
  }
};

export const normalizeEntityMetadata = (
  request: UpdateEntityMetadataRequest,
  current: EditableEntity,
): {
  name: string;
  sourceId: string;
  season: string;
  countryName: string | null;
  countryCode2: string | null;
  countryCode3: string | null;
} => {
  const name = request.name.trim();
  const sourceId = parseSourceIdentifier(
    current.sourceName,
    request.sourceId,
    request.entity === 'leagues' ? 'league' : 'team',
  );
  const season = sourceSupportsSeason[current.sourceName] ? (request.season?.trim() ?? '') : '';
  const country = request.countryCode3
    ? findFootballCountryByCode3(request.countryCode3)
    : undefined;
  validateTier(request);
  if (!name || (season && !/^\d{4}$/.test(season))) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Enter a name, a valid Source ID, and an optional four-digit season.',
    });
  }
  if (request.countryCode3 && !country) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Choose a valid country or leave it empty.',
    });
  }
  return {
    name,
    sourceId,
    season,
    countryName: country?.name ?? null,
    countryCode2: country?.code2 ?? null,
    countryCode3: country?.code3 ?? null,
  };
};
