import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatChipGridHarness } from '@angular/material/chips/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatSelectHarness } from '@angular/material/select/testing';

import { entityFilterPreferenceKey } from './entity-filter-preferences';
import { createPage, filterButtonHarness } from './entity-table-page.filters.testing';

describe('EntityTablePage — entity-table-page.filters', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('stages team filters in a right drawer, applies them together, and clears them', async () => {
    const { api, documentLoader, fixture, loader, router } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        sourceNames: ['transfermarkt', 'soccerway', 'worldfootball'],
        leagues: [
          { id: 'league-a', name: 'League A' },
          { id: 'league-b', name: 'League B' },
        ],
        hasTeamsWithoutLeague: true,
        countries: [
          { name: 'England', code: 'GB-ENG' },
          { name: 'Portugal', code: 'PT' },
          { name: 'Scotland', code: 'GB-SCT' },
        ],
        seasons: ['2025', '2026'],
      },
    });
    const filterButton = await loader.getHarness(filterButtonHarness);
    expect(await filterButton.getAppearance()).toBe('tonal');

    await filterButton.click();
    await fixture.whenStable();
    const drawer = await documentLoader.getHarness(MatDialogHarness);
    expect(await drawer.getRole()).toBe('dialog');
    expect(await drawer.getAriaLabelledby()).toBe('entity-filter-title');
    const panel = document.querySelector<HTMLElement>('.entity-filter-drawer-panel');
    expect(panel?.style.height).toBe('100vh');
    expect(panel?.parentElement?.style.justifyContent).toBe('flex-end');
    expect(
      panel?.querySelector('form[aria-labelledby="entity-filter-title"] > footer'),
    ).toBeTruthy();
    const countryAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter teams by countries"]',
      }),
    );
    await countryAutocomplete.enterText('ENG');
    expect(await countryAutocomplete.getOptions({ text: 'England' })).toHaveLength(1);
    expect(await countryAutocomplete.getOptions({ text: 'Scotland' })).toHaveLength(0);
    await countryAutocomplete.selectOption({ text: 'England' });
    await countryAutocomplete.enterText('sco');
    await countryAutocomplete.selectOption({ text: 'Scotland' });
    const countryGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({ selector: '[aria-label="Selected countries"]' }),
    );
    const selectedCountries = await countryGrid.getRows();
    expect(await Promise.all(selectedCountries.map((row) => row.getText()))).toEqual([
      'England',
      'Scotland',
    ]);
    expect(
      Array.from(
        document.querySelectorAll<HTMLImageElement>('[aria-label="Selected countries"] img'),
        (image) => image.getAttribute('src'),
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining('flags/20x15/gb-eng.png'),
        expect.stringContaining('flags/20x15/gb-sct.png'),
      ]),
    );
    await selectedCountries[0]?.remove();
    const leagueAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter teams by leagues"]',
      }),
    );
    await leagueAutocomplete.enterText('LEAGUE A');
    expect(await leagueAutocomplete.getOptions({ text: 'League A' })).toHaveLength(1);
    expect(await leagueAutocomplete.getOptions({ text: 'League B' })).toHaveLength(0);
    await leagueAutocomplete.selectOption({ text: 'League A' });
    await leagueAutocomplete.enterText('league a');
    expect(await leagueAutocomplete.getOptions({ text: 'League A' })).toHaveLength(0);
    expect(await leagueAutocomplete.getOptions({ text: 'No matching leagues' })).toHaveLength(1);
    await leagueAutocomplete.clear();
    await leagueAutocomplete.enterText('league b');
    await leagueAutocomplete.selectOption({ text: 'League B' });
    const leagueGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({ selector: '[aria-label="Selected leagues"]' }),
    );
    const selectedLeagues = await leagueGrid.getRows();
    expect(await Promise.all(selectedLeagues.map((row) => row.getText()))).toEqual([
      'League A',
      'League B',
    ]);
    await selectedLeagues[1]?.remove();
    const seasonSelect = await documentLoader.getHarness(
      MatSelectHarness.with({ selector: 'mat-select[aria-label="Filter teams by seasons"]' }),
    );
    await seasonSelect.open();
    const seasons = await seasonSelect.getOptions({ text: '2026' });
    await seasons[0]?.click();
    await seasonSelect.close();
    const sourceSelect = await documentLoader.getHarness(
      MatSelectHarness.with({ selector: 'mat-select[aria-label="Filter teams by sources"]' }),
    );
    await sourceSelect.open();
    await sourceSelect.clickOptions({ text: /Transfermarkt|Soccerway|WorldFootball/ });
    await sourceSelect.close();
    const badgeSelect = await documentLoader.getHarness(
      MatSelectHarness.with({ selector: 'mat-select[aria-label="Filter teams by badges"]' }),
    );
    await badgeSelect.open();
    await badgeSelect.clickOptions({ text: /New|Old/ });
    expect(document.querySelectorAll('.mat-mdc-option app-entity-status-badge')).toHaveLength(2);
    await badgeSelect.close();
    const noLeague = await documentLoader.getHarness(
      MatCheckboxHarness.with({ label: 'Include teams without a league' }),
    );
    await noLeague.check();
    await fixture.whenStable();
    expect(router.navigate).not.toHaveBeenCalled();

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledOnce());
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: ['league-a'],
        noLeague: 'true',
        noTier: null,
        tier: null,
        teamId: null,
        season: ['2026'],
        country: ['Scotland'],
        nationality: null,
        position: null,
        positionDetail: null,
        foot: null,
        badge: ['new', 'old'],
        sourceName: ['transfermarkt', 'soccerway', 'worldfootball'],
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      leagueId: 'league-a',
      leagueIds: ['league-a'],
      includeTeamsWithoutLeague: true,
      seasons: ['2026'],
      countries: ['Scotland'],
      sourceNames: ['transfermarkt', 'soccerway', 'worldfootball'],
      statuses: ['new', 'old'],
      statusSettings: { newDays: 3, oldMonths: 6 },
      pageIndex: 0,
    });
    expect(
      Number.isNaN(
        Date.parse(api.listEntities.mock.calls.map(([request]) => request.statusAsOf).at(-1) ?? ''),
      ),
    ).toBe(false);
    expect(
      JSON.parse(
        window.localStorage.getItem(entityFilterPreferenceKey('project-id', 'teams')) ?? '',
      ),
    ).toEqual({
      version: 6,
      filters: {
        parentIds: ['league-a'],
        includeTeamsWithoutLeague: true,
        tiers: [],
        includeLeaguesWithoutTier: false,
        seasons: ['2026'],
        countries: ['Scotland'],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
        sourceNames: ['transfermarkt', 'soccerway', 'worldfootball'],
        statuses: ['new', 'old'],
        customBadgeIds: [],
      },
    });
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 5 active',
    );

    await filterButton.click();
    const reopenedCountryGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({ selector: '[aria-label="Selected countries"]' }),
    );
    expect(
      await Promise.all((await reopenedCountryGrid.getRows()).map((row) => row.getText())),
    ).toEqual(['Scotland']);
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Clear all' }))).click();
    expect(router.navigate).toHaveBeenCalledOnce();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledTimes(2));
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      leagueIds: [],
      includeTeamsWithoutLeague: false,
      seasons: [],
      countries: [],
      sourceNames: [],
      statuses: [],
      pageIndex: 0,
    });
    expect(
      window.localStorage.getItem(entityFilterPreferenceKey('project-id', 'teams')),
    ).toBeNull();
  });

  it('searches, selects, removes, persists, and clears league country filters', async () => {
    const { api, documentLoader, fixture, loader, router } = await createPage({
      entity: 'leagues',
      options: {
        entity: 'leagues',
        countries: [
          { name: 'England', code: 'GB-ENG' },
          { name: 'Portugal', code: 'PT' },
          { name: 'Scotland', code: 'GB-SCT' },
        ],
        seasons: ['2026'],
      },
    });
    const filterButton = await loader.getHarness(filterButtonHarness);
    await filterButton.click();

    const countryAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter leagues by countries"]',
      }),
    );
    await countryAutocomplete.enterText('ENG');
    expect(await countryAutocomplete.getOptions({ text: 'England' })).toHaveLength(1);
    expect(await countryAutocomplete.getOptions({ text: 'Scotland' })).toHaveLength(0);
    await countryAutocomplete.selectOption({ text: 'England' });
    await countryAutocomplete.enterText('sco');
    await countryAutocomplete.selectOption({ text: 'Scotland' });
    expect(await countryAutocomplete.getValue()).toBe('');
    await countryAutocomplete.enterText('ENG');
    expect(await countryAutocomplete.getOptions({ text: 'England' })).toHaveLength(0);
    expect(await countryAutocomplete.getOptions({ text: 'No matching countries' })).toHaveLength(1);
    await countryAutocomplete.blur();

    const countryGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({ selector: '[aria-label="Selected countries"]' }),
    );
    const selectedCountries = await countryGrid.getRows();
    expect(await Promise.all(selectedCountries.map((row) => row.getText()))).toEqual([
      'England',
      'Scotland',
    ]);
    const selectedFlagSources = Array.from(
      document.querySelectorAll<HTMLImageElement>('[aria-label="Selected countries"] img'),
      (image) => image.getAttribute('src'),
    );
    expect(selectedFlagSources).toEqual(
      expect.arrayContaining([
        expect.stringContaining('flags/20x15/gb-eng.png'),
        expect.stringContaining('flags/20x15/gb-sct.png'),
      ]),
    );
    await selectedCountries[0]?.remove();

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledOnce());
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: null,
        noLeague: null,
        noTier: null,
        tier: null,
        teamId: null,
        season: null,
        country: ['Scotland'],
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
      countries: ['Scotland'],
      pageIndex: 0,
    });
    expect(
      JSON.parse(
        window.localStorage.getItem(entityFilterPreferenceKey('project-id', 'leagues')) ?? '',
      ),
    ).toEqual({
      version: 6,
      filters: {
        sourceNames: [],
        statuses: [],
        customBadgeIds: [],
        parentIds: [],
        includeTeamsWithoutLeague: false,
        tiers: [],
        includeLeaguesWithoutTier: false,
        seasons: [],
        countries: ['Scotland'],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
    });
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 1 active',
    );

    await filterButton.click();
    const reopenedCountryAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter leagues by countries"]',
      }),
    );
    await reopenedCountryAutocomplete.enterText('por');
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Clear all' }))).click();
    expect(await reopenedCountryAutocomplete.getValue()).toBe('');
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledTimes(2));
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      countries: [],
    });
    expect(
      window.localStorage.getItem(entityFilterPreferenceKey('project-id', 'leagues')),
    ).toBeNull();
  });

  it('filters leagues by assigned tiers and leagues without a tier', async () => {
    const { api, documentLoader, fixture, loader, router } = await createPage({
      entity: 'leagues',
      options: {
        entity: 'leagues',
        countries: [],
        seasons: [],
        tiers: [1, 3],
        hasLeaguesWithoutTier: true,
      },
    });
    const filterButton = await loader.getHarness(filterButtonHarness);
    await filterButton.click();
    const tierSelect = await documentLoader.getHarness(
      MatSelectHarness.with({ selector: 'mat-select[aria-label="Filter leagues by tiers"]' }),
    );
    await tierSelect.open();
    await tierSelect.clickOptions({ text: /Tier 1|Tier 3/ });
    await tierSelect.close();
    await (
      await documentLoader.getHarness(
        MatCheckboxHarness.with({ label: 'Include leagues without a tier' }),
      )
    ).check();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();

    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledOnce());
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: null,
        noLeague: null,
        noTier: 'true',
        tier: [1, 3],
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
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      tiers: [1, 3],
      includeLeaguesWithoutTier: true,
    });
    expect(
      JSON.parse(
        window.localStorage.getItem(entityFilterPreferenceKey('project-id', 'leagues')) ?? '',
      ),
    ).toEqual({
      version: 6,
      filters: {
        sourceNames: [],
        statuses: [],
        customBadgeIds: [],
        parentIds: [],
        includeTeamsWithoutLeague: false,
        tiers: [1, 3],
        includeLeaguesWithoutTier: true,
        seasons: [],
        countries: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
    });
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 1 active',
    );
  });
});
