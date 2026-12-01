import { type SourceName, sourceLabels } from '../shared/contracts.js';
import { ApplicationError } from './errors.js';

type IdentifierKind = 'league' | 'team';
type PathIdentifier = (parts: string[], kind: IdentifierKind) => string;

const sourceIdPattern = /^[a-zA-Z0-9_-]+$/;
const pathPairPattern = /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/;

const transfermarktPath: PathIdentifier = (parts, kind) => {
  const index = parts.indexOf(kind === 'league' ? 'wettbewerb' : 'verein');
  return index >= 0 ? (parts[index + 1] ?? '') : '';
};

const soccerwayLeaguePath = (parts: string[]): string => {
  for (let index = parts.length - 2; index >= 0; index -= 1) {
    if (parts[index] === 'standings' && parts[index + 1] === 'overall') {
      return parts.slice(0, index).join('/');
    }
  }
  return parts.join('/');
};

const soccerwayPath: PathIdentifier = (parts, kind) => {
  if (kind === 'league') return soccerwayLeaguePath(parts);
  return parts[0] === 'team' ? parts.slice(1, 3).join('/') : '';
};

const worldFootballPath: PathIdentifier = (parts, kind) => {
  const root = kind === 'league' ? 'competition' : 'teams';
  return parts[0] === root ? parts.slice(1, 3).join('/') : '';
};

const eurofotbalLeaguePath = (parts: string[]): string => {
  if (parts.length !== 3 || parts[2] !== 'tabulky') return '';
  return parts.slice(0, 2).join('/');
};

const eurofotbalPath: PathIdentifier = (parts, kind) => {
  if (kind === 'league') return eurofotbalLeaguePath(parts);
  if (parts.length !== 4 || parts[0] !== 'kluby' || parts[3] !== 'soupiska') return '';
  return parts.slice(1, 3).join('/');
};

interface IdentifierRules {
  host: RegExp;
  patterns: Record<IdentifierKind, RegExp>;
  path: PathIdentifier;
  raw: (value: string) => string;
}

const trimSlashes = (value: string): string => value.replace(/^\/+|\/+$/g, '');
const sourceRules: Record<SourceName, IdentifierRules> = {
  transfermarkt: {
    host: /(^|\.)transfermarkt\.[a-z.]+$/i,
    patterns: { league: sourceIdPattern, team: sourceIdPattern },
    path: transfermarktPath,
    raw: (value) => value,
  },
  soccerway: {
    host: /(^|\.)soccerway\.com$/i,
    patterns: {
      league: /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/standings\/[a-zA-Z0-9_-]+$/,
      team: pathPairPattern,
    },
    path: soccerwayPath,
    raw: trimSlashes,
  },
  worldfootball: {
    host: /(^|\.)worldfootball\.net$/i,
    patterns: { league: /^co\d+\/[a-zA-Z0-9_-]+$/, team: /^te\d+\/[a-zA-Z0-9_-]+$/ },
    path: worldFootballPath,
    raw: trimSlashes,
  },
  eurofotbal: {
    host: /(^|\.)eurofotbal\.cz$/i,
    patterns: { league: pathPairPattern, team: pathPairPattern },
    path: eurofotbalPath,
    raw: trimSlashes,
  },
};

function invalidInput(message: string): never {
  throw new ApplicationError({ code: 'INVALID_INPUT', message });
}

const parseUrl = (value: string, sourceName: SourceName): URL => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    invalidInput(`The ${sourceLabels[sourceName]} URL is invalid.`);
  }
  if (!sourceRules[sourceName].host.test(url.hostname)) {
    invalidInput(`Only ${sourceLabels[sourceName]} URLs are supported for this source.`);
  }
  return url;
};

const invalidIdentifierMessage = (
  sourceName: SourceName,
  kind: IdentifierKind,
  isUrl: boolean,
): string => {
  if (sourceName !== 'transfermarkt')
    return `The ${sourceLabels[sourceName]} ${kind} source ID is invalid.`;
  if (isUrl) return `The URL does not contain a Transfermarkt ${kind} source ID.`;
  return 'The Transfermarkt source ID is invalid.';
};

export const parseSourceIdentifier = (
  sourceName: SourceName,
  value: string,
  kind: IdentifierKind,
): string => {
  const trimmed = value.trim();
  if (!trimmed) invalidInput(`Enter a ${sourceLabels[sourceName]} source ID or URL.`);
  const rules = sourceRules[sourceName];
  const isUrl = trimmed.includes('://');
  const identifier = isUrl
    ? rules.path(parseUrl(trimmed, sourceName).pathname.split('/').filter(Boolean), kind)
    : rules.raw(trimmed);
  if (!rules.patterns[kind].test(identifier)) {
    invalidInput(invalidIdentifierMessage(sourceName, kind, isUrl));
  }
  return identifier;
};

export const parseTransfermarktIdentifier = (value: string, kind: IdentifierKind): string =>
  parseSourceIdentifier('transfermarkt', value, kind);
export const parseSoccerwayIdentifier = (value: string, kind: IdentifierKind): string =>
  parseSourceIdentifier('soccerway', value, kind);
export const parseWorldFootballIdentifier = (value: string, kind: IdentifierKind): string =>
  parseSourceIdentifier('worldfootball', value, kind);
export const parseEurofotbalIdentifier = (value: string, kind: IdentifierKind): string =>
  parseSourceIdentifier('eurofotbal', value, kind);
