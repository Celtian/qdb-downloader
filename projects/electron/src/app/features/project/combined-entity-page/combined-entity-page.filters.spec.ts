import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatChipGridHarness } from '@angular/material/chips/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatSelectHarness } from '@angular/material/select/testing';

import { combinedEntityFilterPreferenceKey } from './combined-entity-filter-preferences';
import {
  league,
  openFiltersButtonHarness,
  player,
  renderPage,
  team,
} from './combined-entity-page.testing';

describe('CombinedEntityPage — combined-entity-page.filters', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('stages combined filters in a right drawer and applies them with search', async () => {
    const { api, documentLoader, element, fixture, loader } = await renderPage(
      'players',
      [player()],
      12_345,
    );
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    const filterButtonElement = element.querySelector<HTMLButtonElement>(
      'button[aria-label^="Open filters"]',
    );

    expect(await filterButton.getAppearance()).toBe('tonal');
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe('Open filters');
    expect(element.querySelector('mat-card > div:first-child > span')?.textContent).toContain(
      '12,345 records',
    );
    expect(element.textContent).not.toContain('Linked providers');

    const paginator = await loader.getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await fixture.whenStable();
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageIndex: 1 }),
    );
    const callsBeforeOpen = api.listCombinedEntities.mock.calls.length;

    filterButtonElement?.focus();
    await filterButton.click();
    await fixture.whenStable();
    const drawer = await documentLoader.getHarness(MatDialogHarness);
    expect(await drawer.getRole()).toBe('dialog');
    expect(await drawer.getAriaLabelledby()).toBe('combined-entity-filter-title');
    const panel = document.querySelector<HTMLElement>('.entity-filter-drawer-panel');
    expect(panel?.style.height).toBe('100vh');
    expect(panel?.parentElement?.style.justifyContent).toBe('flex-end');
    expect(panel?.contains(document.activeElement)).toBe(true);

    const providers = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by linked providers"]',
      }),
    );
    await providers.open();
    await providers.clickOptions({ text: /Transfermarkt|Soccerway/ });
    const statuses = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by badges"]',
      }),
    );
    await statuses.open();
    await statuses.clickOptions({ text: 'Needs review' });
    await statuses.clickOptions({ text: 'Manual review' });
    expect(api.listCombinedEntities).toHaveBeenCalledTimes(callsBeforeOpen);

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.listCombinedEntities).toHaveBeenCalledTimes(callsBeforeOpen + 1),
    );
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageIndex: 0,
        sourceNames: ['transfermarkt', 'soccerway'],
        needsReview: true,
        customBadgeIds: ['combined-badge-review'],
      }),
    );
    expect(document.activeElement).toBe(filterButtonElement);
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 2 active',
    );
    expect(
      JSON.parse(
        window.localStorage.getItem(combinedEntityFilterPreferenceKey('project-id', 'players')) ??
          '{}',
      ),
    ).toMatchObject({
      filters: {
        sourceNames: ['transfermarkt', 'soccerway'],
        statuses: ['needsReview'],
        customBadgeIds: ['combined-badge-review'],
      },
    });

    const search = element.querySelector<HTMLInputElement>('input[type=search]');
    if (!search) throw new Error('Combined entity search input was not created.');
    search.value = 'Adam';
    search.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.listCombinedEntities).toHaveBeenCalledTimes(callsBeforeOpen + 2),
    );
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        search: 'Adam',
        sourceNames: ['transfermarkt', 'soccerway'],
        needsReview: true,
        customBadgeIds: ['combined-badge-review'],
      }),
    );
  });

  it('maps Ready to false and both selected statuses to no request restriction', async () => {
    const { api, documentLoader, fixture, loader } = await renderPage('players', [player()]);
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    await filterButton.click();

    const statuses = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by badges"]',
      }),
    );
    await statuses.open();
    await statuses.clickOptions({ text: 'Ready' });
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(2));
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ needsReview: false }),
    );
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 1 active',
    );

    await filterButton.click();
    const restoredStatuses = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by badges"]',
      }),
    );
    await restoredStatuses.open();
    await restoredStatuses.clickOptions({ text: 'Needs review' });
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(3));
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('needsReview');
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 1 active',
    );

    await filterButton.click();
    const selectedStatuses = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by badges"]',
      }),
    );
    await selectedStatuses.open();
    expect(
      await Promise.all(
        (await selectedStatuses.getOptions()).map(async (option) => ({
          selected: await option.isSelected(),
          text: await option.getText(),
        })),
      ),
    ).toEqual([
      { selected: true, text: 'Ready' },
      { selected: true, text: 'Needs review' },
      { selected: false, text: 'Manual review' },
    ]);
    await selectedStatuses.close();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
  });

  it('applies every player-specific canonical filter as one staged request', async () => {
    const { api, documentLoader, fixture, loader } = await renderPage('players', [player()]);
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    await filterButton.click();

    const teamAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter project players by project teams"]',
      }),
    );
    await teamAutocomplete.enterText('ars');
    await teamAutocomplete.selectOption({ text: 'Arsenal' });
    const teamGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({ selector: '[aria-label="Selected project teams"]' }),
    );
    expect(await Promise.all((await teamGrid.getRows()).map((row) => row.getText()))).toEqual([
      'Arsenal',
    ]);

    const nationalityAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter project players by nationalities"]',
      }),
    );
    await nationalityAutocomplete.enterText('sen');
    await nationalityAutocomplete.selectOption({ text: 'Senegal' });

    const positions = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by positions"]',
      }),
    );
    await positions.open();
    await positions.clickOptions({ text: 'ATT' });
    const positionDetails = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by position details"]',
      }),
    );
    await positionDetails.open();
    await positionDetails.clickOptions({ text: 'ST' });
    const feet = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by preferred foot"]',
      }),
    );
    await feet.open();
    await feet.clickOptions({ text: 'Right' });

    expect(api.listCombinedEntities).toHaveBeenCalledOnce();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(2));

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageIndex: 0,
        teamIds: ['team-2'],
        nationalities: ['Senegal'],
        positions: ['ATTACKER'],
        positionDetails: ['ST'],
        feet: ['RIGHT'],
      }),
    );
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 5 active',
    );
  });

  it('applies league country, tier, and missing-tier filters without offering seasons', async () => {
    const { api, documentLoader, fixture, loader } = await renderPage('leagues', [league()]);
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    await filterButton.click();

    const countryAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter project leagues by countries"]',
      }),
    );
    await countryAutocomplete.enterText('eng');
    await countryAutocomplete.selectOption({ text: 'England' });
    const tiers = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project leagues by tiers"]',
      }),
    );
    await tiers.open();
    await tiers.clickOptions({ text: /Tier 1|Tier 2/ });
    await (
      await documentLoader.getHarness(
        MatCheckboxHarness.with({ label: 'Include leagues without a tier' }),
      )
    ).check();
    expect(
      await documentLoader.getAllHarnesses(
        MatSelectHarness.with({
          selector: '[aria-label="Filter project leagues by seasons"]',
        }),
      ),
    ).toHaveLength(0);

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(2));

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        countries: ['England'],
        tiers: [1, 2],
        includeLeaguesWithoutTier: true,
      }),
    );
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('seasons');
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 2 active',
    );
  });

  it('applies project league, missing-league, and country filters without offering seasons', async () => {
    const { api, documentLoader, fixture, loader, router } = await renderPage('teams', [team()]);
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    await filterButton.click();
    await fixture.whenStable();

    const leagueAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter project teams by project leagues"]',
      }),
    );
    await leagueAutocomplete.enterText('czech');
    await leagueAutocomplete.selectOption({ text: 'Czech First League' });
    await (
      await documentLoader.getHarness(
        MatCheckboxHarness.with({ label: 'Include teams without a league' }),
      )
    ).check();
    const countryAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter project teams by countries"]',
      }),
    );
    await countryAutocomplete.enterText('cze');
    await countryAutocomplete.selectOption({ text: 'Czechia' });
    expect(
      await documentLoader.getAllHarnesses(
        MatSelectHarness.with({
          selector: '[aria-label="Filter project teams by seasons"]',
        }),
      ),
    ).toHaveLength(0);

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(2));

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        leagueIds: ['league-2'],
        includeTeamsWithoutLeague: true,
        countries: ['Czechia'],
      }),
    );
    expect(router.url).toBe('/projects/project-id/combined/teams?leagueId=league-2');
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('seasons');
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 2 active',
    );
  });
});
