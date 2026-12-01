import axe from 'axe-core';

import {
  columnButtonHarness,
  createPage,
  filterButtonHarness,
} from './entity-table-page.filters.testing';

describe('EntityTablePage — entity-table-page.filter-accessibility', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it.each<{ state: string; initialQuery: Record<string, string | string[]> }>([
    { state: 'empty', initialQuery: {} },
    {
      state: 'selected',
      initialQuery: { teamId: ['team-a'], nationality: ['Senegal'] },
    },
  ])(
    'has no detectable AXE violations with the $state filter drawer open',
    async ({ initialQuery }) => {
      const { fixture, loader } = await createPage({
        entity: 'players',
        initialQuery,
        options: {
          entity: 'players',
          teams: [{ id: 'team-a', name: 'Alpha FC' }],
          nationalities: [{ name: 'Senegal', code: 'SN' }],
          positions: ['ATTACKER'],
          positionDetails: ['ST'],
          feet: ['RIGHT'],
        },
      });
      await (await loader.getHarness(filterButtonHarness)).click();
      await fixture.whenStable();

      const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
      if (!overlay) throw new Error('Filter drawer overlay was not created.');
      const results = await axe.run(overlay);
      expect(results.violations).toEqual([]);
    },
  );

  it('has no detectable AXE violations with a selected league filter', async () => {
    const { fixture, loader } = await createPage({
      entity: 'teams',
      initialQuery: { leagueId: ['league-a'] },
      options: {
        entity: 'teams',
        leagues: [{ id: 'league-a', name: 'League A' }],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
    });
    await (await loader.getHarness(filterButtonHarness)).click();
    await fixture.whenStable();

    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    if (!overlay) throw new Error('Filter drawer overlay was not created.');
    const results = await axe.run(overlay);
    expect(results.violations).toEqual([]);
  });

  it('has no detectable AXE violations with a selected team country filter', async () => {
    const { fixture, loader } = await createPage({
      entity: 'teams',
      initialQuery: { country: ['England'] },
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [{ name: 'England', code: 'GB-ENG' }],
        seasons: [],
      },
    });
    await (await loader.getHarness(filterButtonHarness)).click();
    await fixture.whenStable();

    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    if (!overlay) throw new Error('Filter drawer overlay was not created.');
    const results = await axe.run(overlay);
    expect(results.violations).toEqual([]);
  });

  it('has no detectable AXE violations with the columns drawer open', async () => {
    const { fixture, loader } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
    });
    await (await loader.getHarness(columnButtonHarness)).click();
    await fixture.whenStable();

    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    if (!overlay) throw new Error('Columns drawer overlay was not created.');
    const results = await axe.run(overlay);
    expect(results.violations).toEqual([]);
  });
});
