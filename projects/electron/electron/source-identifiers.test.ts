import { describe, expect, test } from 'vitest';

import { sourceLabels, sourceNames } from '../shared/contracts.js';
import { parseSourceIdentifier } from './source-identifiers.js';

describe('Source identifier validation errors', () => {
  test.each(sourceNames)('keeps actionable errors for empty %s input', (source) => {
    expect(() => parseSourceIdentifier(source, '  ', 'team')).toThrow(
      `Enter a ${sourceLabels[source]} source ID or URL.`,
    );
  });

  test.each(sourceNames)('rejects misleading %s hosts', (source) => {
    const hosts = {
      transfermarkt: 'transfermarkt.com',
      soccerway: 'soccerway.com',
      worldfootball: 'worldfootball.net',
      eurofotbal: 'eurofotbal.cz',
    };
    const host =
      source === 'transfermarkt' ? 'transfermarkt-example.com' : `${hosts[source]}.example.com`;
    expect(() => parseSourceIdentifier(source, `https://${host}/team/id`, 'team')).toThrow(
      `Only ${sourceLabels[source]} URLs are supported for this source.`,
    );
  });

  test('keeps Transfermarkt raw IDs distinct from slash-delimited provider IDs', () => {
    expect(() => parseSourceIdentifier('transfermarkt', '/GB1/', 'league')).toThrow(
      'The Transfermarkt source ID is invalid.',
    );
    expect(parseSourceIdentifier('soccerway', ' /slavia/id/ ', 'team')).toBe('slavia/id');
    expect(parseSourceIdentifier('worldfootball', ' /te123/slavia/ ', 'team')).toBe('te123/slavia');
    expect(parseSourceIdentifier('eurofotbal', ' /cesko/slavia/ ', 'team')).toBe('cesko/slavia');
  });

  test('ignores query strings and fragments when extracting Soccerway standings IDs', () => {
    expect(
      parseSourceIdentifier(
        'soccerway',
        ' https://www.soccerway.com/czech/liga/standings/id/standings/overall/?tab=home#results ',
        'league',
      ),
    ).toBe('czech/liga/standings/id');
    expect(() =>
      parseSourceIdentifier(
        'soccerway',
        'https://www.soccerway.com/czech/liga/standings/id/standings/home/',
        'league',
      ),
    ).toThrow('The Soccerway league source ID is invalid.');
  });
});
