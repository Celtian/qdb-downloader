import { formatEntityCell } from './entity-display-row';

describe('Entity cell formatting', () => {
  it.each<[string, unknown, unknown]>([
    ['height', 185, '185 cm'],
    ['weight', 80, '80 kg'],
    ['marketValue', 1200000, '€1,200,000'],
    ['teamCount', 1200, '1,200'],
    ['birthdate', '2000-01-02', 'Jan 2, 2000'],
    ['foot', 'LEFT', 'Left'],
    ['sourceName', 'transfermarkt', 'Transfermarkt'],
    ['height', 'unknown', 'unknown'],
    ['foot', 'unknown', 'unknown'],
    ['name', 'Example', 'Example'],
    ['tier', 0, 0],
    ['name', false, 'false'],
    ['name', null, undefined],
    ['name', undefined, undefined],
    ['name', { nested: true }, undefined],
  ])('formats %s = %j without changing the fallback behavior', (column, value, expected) => {
    expect(formatEntityCell(column, value)).toBe(expected);
  });
});
