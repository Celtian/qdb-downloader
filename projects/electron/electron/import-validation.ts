import {
  type CommitImportRequest,
  type EditableEntity,
  type ImportTeam,
  type LeagueSynchronizeImportOperation,
  type SourceName,
  type SynchronizeImportOperation,
  isSourceName,
  sourceLabels,
  sourceSupportsSeason,
} from '../shared/contracts.js';
import { isStablePlayerIdentity, playerIdentity, teamIdentity } from './entity-identity.js';
import { ApplicationError } from './errors.js';

export const isLeagueSynchronization = (
  operation: SynchronizeImportOperation,
): operation is LeagueSynchronizeImportOperation => operation.target.entity === 'leagues';

type OptionRule = (value: unknown) => boolean;
type OptionRules = Readonly<Record<string, OptionRule>>;

const oneOf =
  (...choices: string[]): OptionRule =>
  (value) =>
    choices.includes(String(value));
const booleanOption: OptionRule = (value) => typeof value === 'boolean';
const teamSynchronizationRules: OptionRules = {
  absentPlayers: oneOf('keep', 'delete'),
  overridePlayerNames: booleanOption,
  playerTeamConflicts: oneOf('keep', 'move'),
};
const leagueSynchronizationRules: OptionRules = {
  ...teamSynchronizationRules,
  absentTeams: oneOf('keep', 'detach', 'delete'),
  overrideTeamNames: booleanOption,
  teamLeagueConflicts: oneOf('keep', 'move'),
};
const mergeRules: OptionRules = {
  existingRecords: oneOf('keep', 'refresh'),
  teamLeagueConflicts: oneOf('keep', 'move'),
  playerTeamConflicts: oneOf('keep', 'move'),
};

function invalidInput(message: string): never {
  throw new ApplicationError({ code: 'INVALID_INPUT', message });
}

const validateOptions = (value: unknown, rules: OptionRules, message: string): void => {
  if (typeof value !== 'object' || value === null) invalidInput(message);
  const options = value as Record<string, unknown>;
  if (!Object.entries(rules).every(([key, valid]) => valid(options[key]))) invalidInput(message);
};

const validateSource = (request: CommitImportRequest): void => {
  if (!isSourceName(request.sourceName)) invalidInput('Choose a valid source.');
  if (sourceSupportsSeason[request.sourceName]) return;
  const hasSeason =
    Boolean(request.league?.season) || request.teams.some((team) => Boolean(team.season));
  if (hasSeason) {
    invalidInput(`${sourceLabels[request.sourceName]} imports do not support seasons.`);
  }
};

const validateMerge = (request: CommitImportRequest): void => {
  if (!request.teams.length) invalidInput('Select at least one team to import.');
  validateOptions(
    request.operation.options,
    mergeRules,
    'The import conflict behavior is invalid.',
  );
};

const assertIdentityMatches = (
  target: EditableEntity,
  sourceName: SourceName,
  imported: { sourceId: string; season?: string },
): void => {
  if (
    target.sourceName !== sourceName ||
    teamIdentity(target.sourceId, target.season) !==
      teamIdentity(imported.sourceId, imported.season)
  ) {
    throw new ApplicationError({
      code: 'CONFLICT',
      message: 'The selected record changed. Reload it before synchronizing.',
    });
  }
};

const validateSynchronization = (
  request: CommitImportRequest,
  target: EditableEntity,
  operation: SynchronizeImportOperation,
): void => {
  if (isLeagueSynchronization(operation)) {
    validateOptions(
      operation.options,
      leagueSynchronizationRules,
      'The league update behavior is invalid.',
    );
    if (!request.league) invalidInput('The synchronized league payload is invalid.');
    assertIdentityMatches(target, request.sourceName, request.league);
    return;
  }
  validateOptions(
    operation.options,
    teamSynchronizationRules,
    'The team update behavior is invalid.',
  );
  if (request.league || request.teams.length !== 1) {
    invalidInput('A synchronized team update must contain exactly one team.');
  }
  assertIdentityMatches(target, request.sourceName, request.teams[0]);
};

const assertUnique = (seen: Set<string>, key: string, message: string): void => {
  if (seen.has(key)) invalidInput(message);
  seen.add(key);
};

const validatePlayers = (
  team: ImportTeam,
  stablePlayerKeys: Set<string>,
  sourceName: SourceName,
): void => {
  const playerKeys = new Set<string>();
  for (const player of team.players) {
    assertUnique(playerKeys, playerIdentity(player), 'Duplicate player selected.');
    if (!isStablePlayerIdentity(player)) continue;
    assertUnique(
      stablePlayerKeys,
      player.sourceId,
      `The same ${sourceLabels[sourceName]} player is selected for multiple teams. Deselect one occurrence.`,
    );
  }
};

const validateSelection = (request: CommitImportRequest): void => {
  const teamKeys = new Set<string>();
  const stablePlayerKeys = new Set<string>();
  for (const team of request.teams) {
    assertUnique(teamKeys, teamIdentity(team.sourceId, team.season), 'Duplicate team selected.');
    validatePlayers(team, stablePlayerKeys, request.sourceName);
  }
};

export const validateImportRequest = (
  request: CommitImportRequest,
  resolveTarget: (target: SynchronizeImportOperation['target']) => EditableEntity,
): void => {
  validateSource(request);
  if (request.operation.kind === 'merge') validateMerge(request);
  else validateSynchronization(request, resolveTarget(request.operation.target), request.operation);
  validateSelection(request);
};
