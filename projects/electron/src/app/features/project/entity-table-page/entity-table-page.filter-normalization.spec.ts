import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatChipGridHarness } from '@angular/material/chips/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { convertToParamMap } from '@angular/router';

import { createPage, filterButtonHarness } from './entity-table-page.filters.testing';

describe('EntityTablePage — entity-table-page.filter-normalization', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('normalizes stale league country URL filters', async () => {
    const { api, router } = await createPage({
      entity: 'leagues',
      initialQuery: { country: ['England', 'Missing'] },
      options: {
        entity: 'leagues',
        countries: [
          { name: 'England', code: 'GB-ENG' },
          { name: 'Scotland', code: 'GB-SCT' },
        ],
        seasons: [],
      },
    });

    expect(router.navigate).toHaveBeenCalledOnce();
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: null,
        noLeague: null,
        noTier: null,
        tier: null,
        teamId: null,
        season: null,
        country: ['England'],
        nationality: null,
        position: null,
        positionDetail: null,
        foot: null,
        badge: null,
        sourceName: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      countries: ['England'],
    });
  });

  it('normalizes stale team country URL filters', async () => {
    const { api, router } = await createPage({
      entity: 'teams',
      initialQuery: { country: ['England', 'Missing'] },
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [
          { name: 'England', code: 'GB-ENG' },
          { name: 'Scotland', code: 'GB-SCT' },
        ],
        seasons: [],
      },
    });

    expect(router.navigate).toHaveBeenCalledOnce();
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: null,
        noLeague: null,
        noTier: null,
        tier: null,
        teamId: null,
        season: null,
        country: ['England'],
        nationality: null,
        position: null,
        positionDetail: null,
        foot: null,
        badge: null,
        sourceName: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      countries: ['England'],
    });
  });

  it('normalizes stale player URL filters and keeps cancelled edits unapplied', async () => {
    const { api, documentLoader, fixture, loader, queryParams, router } = await createPage({
      entity: 'players',
      initialQuery: {
        sourceName: ['soccerway', 'stale-source'],
        badge: ['new', 'needs-update', 'INVALID'],
        teamId: ['team-a', 'missing-team'],
        nationality: ['Senegal', 'Missing'],
        position: ['ATTACKER', 'INVALID'],
        positionDetail: ['ST', 'INVALID'],
        foot: ['RIGHT'],
      },
      options: {
        entity: 'players',
        sourceNames: ['soccerway', 'transfermarkt'],
        teams: [
          { id: 'team-a', name: 'Alpha FC' },
          { id: 'team-b', name: 'Beta FC' },
        ],
        nationalities: [
          { name: 'Guinea', code: 'GN' },
          { name: 'Senegal', code: 'SN' },
        ],
        positions: ['DEFENDER', 'ATTACKER'],
        positionDetails: ['CB', 'ST'],
        feet: ['LEFT', 'RIGHT'],
      },
    });
    expect(router.navigate).toHaveBeenCalledOnce();
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: null,
        noLeague: null,
        noTier: null,
        tier: null,
        teamId: ['team-a'],
        season: null,
        country: null,
        nationality: ['Senegal'],
        position: ['ATTACKER'],
        positionDetail: ['ST'],
        foot: ['RIGHT'],
        badge: ['new', 'old'],
        sourceName: ['soccerway'],
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    const filterButton = await loader.getHarness(filterButtonHarness);
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 7 active',
    );
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      sourceNames: ['soccerway'],
      statuses: ['new', 'old'],
    });

    await filterButton.click();
    const teamGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({ selector: '[aria-label="Selected teams"]' }),
    );
    expect(await Promise.all((await teamGrid.getRows()).map((row) => row.getText()))).toEqual([
      'Alpha FC',
    ]);
    const teamAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter players by teams"]',
      }),
    );
    await teamAutocomplete.enterText('BETA');
    expect(await teamAutocomplete.getOptions({ text: 'Beta FC' })).toHaveLength(1);
    expect(await teamAutocomplete.getOptions({ text: 'Alpha FC' })).toHaveLength(0);
    await teamAutocomplete.selectOption({ text: 'Beta FC' });
    expect(await teamAutocomplete.getValue()).toBe('');
    const nationalityGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({
        selector: '[aria-label="Selected nationalities"]',
      }),
    );
    expect(
      await Promise.all((await nationalityGrid.getRows()).map((row) => row.getText())),
    ).toEqual(['Senegal']);
    const nationalityAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter players by nationalities"]',
      }),
    );
    await nationalityAutocomplete.enterText('gui');
    expect(await nationalityAutocomplete.getOptions({ text: 'Guinea' })).toHaveLength(1);
    expect(
      [...document.querySelectorAll<HTMLImageElement>('.mat-mdc-option app-country-flag img')].map(
        (image) => image.getAttribute('src'),
      ),
    ).toEqual(['flags/20x15/gn.png']);
    expect(
      document.querySelector<HTMLImageElement>('mat-chip-row app-country-flag img')?.src,
    ).toContain('flags/20x15/sn.png');
    await nationalityAutocomplete.selectOption({ text: 'Guinea' });
    expect(await nationalityAutocomplete.getValue()).toBe('');
    const positionSelect = await documentLoader.getHarness(
      MatSelectHarness.with({ selector: 'mat-select[aria-label="Filter players by positions"]' }),
    );
    expect(
      document
        .querySelector('mat-select[aria-label="Filter players by positions"] mat-select-trigger')
        ?.textContent.trim(),
    ).toBe('ATT');
    await positionSelect.open();
    expect(await positionSelect.getOptions({ text: 'DEF' })).toHaveLength(1);
    expect(await positionSelect.getOptions({ text: 'ATT' })).toHaveLength(1);
    expect(document.querySelectorAll('.mat-mdc-option app-position-badge')).toHaveLength(2);
    await positionSelect.close();
    const positionDetailSelect = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: 'mat-select[aria-label="Filter players by position details"]',
      }),
    );
    expect(await positionDetailSelect.getValueText()).toBe('ST');
    await positionDetailSelect.open();
    expect(await positionDetailSelect.getOptions({ text: 'CB' })).toHaveLength(1);
    expect(await positionDetailSelect.getOptions({ text: 'ST' })).toHaveLength(1);
    expect(document.querySelectorAll('.mat-mdc-option app-position-detail-badge')).toHaveLength(2);
    await positionDetailSelect.close();
    const footSelect = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: 'mat-select[aria-label="Filter players by preferred foot"]',
      }),
    );
    await footSelect.open();
    await (await footSelect.getOptions({ text: 'Left' }))[0]?.click();
    await footSelect.close();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
    await fixture.whenStable();
    expect(router.navigate).toHaveBeenCalledOnce();

    queryParams.next(convertToParamMap({ teamId: ['team-b'], nationality: ['Guinea'] }));
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      teamId: 'team-b',
      teamIds: ['team-b'],
      nationalities: ['Guinea'],
      positions: [],
      positionDetails: [],
      feet: [],
      pageIndex: 0,
    });

    queryParams.next(
      convertToParamMap({
        teamId: ['missing-team'],
        position: ['INVALID'],
        badge: ['INVALID'],
      }),
    );
    await fixture.whenStable();
    expect(router.navigate).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: null,
        noLeague: null,
        noTier: null,
        tier: null,
        teamId: null,
        season: null,
        country: null,
        nationality: null,
        position: null,
        positionDetail: null,
        foot: null,
        badge: null,
        sourceName: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });
});
