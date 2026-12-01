import { resolveNameValue, resolveValue } from '../shared/combined-data.js';
import {
  type FieldConflict,
  type FieldResolutions,
  type PlayerMatchGroup,
  type PlayerSourceRecord,
  type SourceName,
  type Team,
} from '../shared/contracts.js';
import { ApplicationError } from './errors.js';
import { type Row } from './row-mappers.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
export function collectTeamConflicts(
  teams: readonly Team[],
  priority: readonly SourceName[],
  resolutions: FieldResolutions,
): FieldConflict[] {
  const fields = ['name', 'countryName', 'countryCode2', 'countryCode3', 'season'] as const;
  return fields.flatMap((field) => {
    const values = teams
      .map((team) => ({
        sourceName: team.sourceName,
        value: team[field],
      }))
      .filter(({ value }) => value !== undefined && value !== '');
    if (new Set(values.map(({ value }) => String(value))).size <= 1) return [];
    return [
      {
        entity: 'team' as const,
        entityId: 'team',
        field,
        values,
        resolution: resolutions[field],
        resolvedValue:
          field === 'name'
            ? resolveNameValue(values, priority, resolutions[field])
            : resolveValue(values, priority, resolutions[field]),
      },
    ];
  });
}

export function readResolutions(row: Row | undefined): FieldResolutions {
  if (!row) return {};
  try {
    const value: unknown = JSON.parse(String(row['resolutions']));
    return isRecord(value) ? (value as FieldResolutions) : {};
  } catch {
    return {};
  }
}

export function validateMatchGroups(
  sourcePlayers: readonly PlayerSourceRecord[],
  groups: readonly PlayerMatchGroup[],
): void {
  const expected = new Set(sourcePlayers.map(({ id }) => id));
  const selected = new Set<string>();
  const groupIds = new Set<string>();
  for (const group of groups) {
    validateGroup(group, { expected, selected, groupIds });
  }
  if (selected.size !== expected.size) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Every source player must appear in exactly one match group.',
    });
  }
}

interface MatchGroupState {
  expected: ReadonlySet<string>;
  selected: Set<string>;
  groupIds: Set<string>;
}

function validateGroupedPlayer(
  player: PlayerSourceRecord,
  context: { expected: ReadonlySet<string>; selected: Set<string>; providers: Set<SourceName> },
): void {
  const { expected, selected, providers } = context;
  if (!expected.has(player.id) || selected.has(player.id) || providers.has(player.sourceName)) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Player match groups are invalid.',
    });
  }
  selected.add(player.id);
  providers.add(player.sourceName);
}

function validateGroup(group: PlayerMatchGroup, context: MatchGroupState): void {
  const { expected, selected, groupIds } = context;
  const providers = new Set<SourceName>();
  if (!group.players.length) {
    throw new ApplicationError({ code: 'INVALID_INPUT', message: 'A player group is empty.' });
  }
  if (!group.id || groupIds.has(group.id)) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Player match groups are invalid.',
    });
  }
  groupIds.add(group.id);
  for (const player of group.players)
    validateGroupedPlayer(player, { expected, selected, providers });
}

export function validateSelectedPlayerGroups(
  groups: readonly PlayerMatchGroup[],
  selectedGroupIds: readonly string[],
): Set<string> {
  if (!selectedGroupIds.length) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'Select at least one project player.',
    });
  }
  const available = new Set(groups.map(({ id }) => id));
  const selected = new Set<string>();
  for (const id of selectedGroupIds) {
    if (!available.has(id) || selected.has(id)) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Selected player groups are invalid.',
      });
    }
    selected.add(id);
  }
  return selected;
}

export function resolveCombinedTeamValues(
  teams: readonly Team[],
  priority: readonly SourceName[],
  resolutions: FieldResolutions,
): {
  name: string;
  countryName: string | null;
  countryCode2: string | null;
  countryCode3: string | null;
  season: string;
} {
  const field = (key: 'name' | 'countryName' | 'countryCode2' | 'countryCode3' | 'season') =>
    key === 'name'
      ? resolveNameValue(
          teams.map((team) => ({
            sourceName: team.sourceName,
            value: team.name,
          })),
          priority,
          resolutions['name'],
        )
      : resolveValue(
          teams.map((team) => ({
            sourceName: team.sourceName,
            value: team[key],
          })),
          priority,
          resolutions[key],
        );
  const name = field('name')?.trim();
  if (!name) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: 'The combined team name is required.',
    });
  }
  return {
    name,
    ...resolveCountryFields(teams, priority, resolutions),
    season: field('season') ?? '',
  };
}

function resolveCountryFields(
  teams: readonly Team[],
  priority: readonly SourceName[],
  resolutions: FieldResolutions,
) {
  const field = (key: 'countryName' | 'countryCode2' | 'countryCode3') =>
    resolveValue(
      teams.map((team) => ({ sourceName: team.sourceName, value: team[key] })),
      priority,
      resolutions[key],
    );
  const countrySource =
    (['countryName', 'countryCode2', 'countryCode3'] as const)
      .map((key) => resolutions[key])
      .find((resolution) => resolution?.mode === 'source')?.sourceName ??
    priority.find((sourceName) =>
      teams.some(
        (team) =>
          team.sourceName === sourceName &&
          [team.countryName, team.countryCode2, team.countryCode3].some(Boolean),
      ),
    );
  const countryTeam = teams.find(({ sourceName }) => sourceName === countrySource);
  const countryField = (key: 'countryName' | 'countryCode2' | 'countryCode3') =>
    resolutions[key]?.mode === 'custom' ? field(key) : countryTeam?.[key];
  return {
    countryName: countryField('countryName') ?? null,
    countryCode2: countryField('countryCode2') ?? null,
    countryCode3: countryField('countryCode3') ?? null,
  };
}
