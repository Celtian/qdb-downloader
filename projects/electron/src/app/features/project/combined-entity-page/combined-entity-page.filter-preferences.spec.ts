import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatSelectHarness } from '@angular/material/select/testing';

import axe from 'axe-core';

import { emptyCombinedEntityFilters } from '../combined-entity-filter-drawer/combined-entity-filter-drawer';
import { combinedEntityFilterPreferenceKey } from './combined-entity-filter-preferences';
import {
  league,
  openFiltersButtonHarness,
  player,
  renderPage,
  team,
} from './combined-entity-page.testing';

describe('CombinedEntityPage — combined-entity-page.filter-preferences', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('restores saved combined filters when no explicit parent filter is linked', async () => {
    window.localStorage.setItem(
      combinedEntityFilterPreferenceKey('project-id', 'players'),
      JSON.stringify({
        version: 1,
        filters: {
          ...emptyCombinedEntityFilters(),
          sourceNames: ['soccerway'],
          statuses: ['needsReview'],
          customBadgeIds: ['combined-badge-review'],
          parentIds: ['team-2'],
          nationalities: ['Senegal'],
          positions: ['ATTACKER'],
          positionDetails: ['ST'],
          feet: ['RIGHT'],
        },
      }),
    );

    const { api, loader, router } = await renderPage('players', [player()]);

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sourceNames: ['soccerway'],
        teamIds: ['team-2'],
        nationalities: ['Senegal'],
        positions: ['ATTACKER'],
        positionDetails: ['ST'],
        feet: ['RIGHT'],
        needsReview: true,
        customBadgeIds: ['combined-badge-review'],
      }),
    );
    expect(router.url).toBe('/projects/project-id/combined/players?teamId=team-2');
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 7 active',
    );
  });

  it('uses an explicit parent link instead of saved combined filters', async () => {
    window.localStorage.setItem(
      combinedEntityFilterPreferenceKey('project-id', 'teams'),
      JSON.stringify({
        version: 1,
        filters: {
          ...emptyCombinedEntityFilters(),
          sourceNames: ['soccerway'],
          parentIds: ['league-1'],
          countries: ['England'],
        },
      }),
    );

    const { api } = await renderPage('teams', [team()], 1, undefined, undefined, {
      leagueId: 'league-2',
    });

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        leagueIds: ['league-2'],
        sourceNames: [],
      }),
    );
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('countries');
    expect(
      JSON.parse(
        window.localStorage.getItem(combinedEntityFilterPreferenceKey('project-id', 'teams')) ??
          '{}',
      ),
    ).toMatchObject({
      filters: {
        sourceNames: [],
        parentIds: ['league-2'],
        countries: [],
      },
    });
  });

  it('removes stale saved combined options after current options load', async () => {
    window.localStorage.setItem(
      combinedEntityFilterPreferenceKey('project-id', 'players'),
      JSON.stringify({
        version: 1,
        filters: {
          ...emptyCombinedEntityFilters(),
          sourceNames: ['transfermarkt'],
          customBadgeIds: ['missing-badge'],
          parentIds: ['missing-team'],
          nationalities: ['Missing nationality'],
          positions: ['MIDFIELDER'],
          positionDetails: ['CM'],
          feet: ['LEFT'],
        },
      }),
    );

    const { api } = await renderPage('players', [player()]);

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceNames: ['transfermarkt'] }),
    );
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('teamIds');
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('customBadgeIds');
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('nationalities');
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('positions');
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('positionDetails');
    expect(
      JSON.parse(
        window.localStorage.getItem(combinedEntityFilterPreferenceKey('project-id', 'players')) ??
          '{}',
      ),
    ).toMatchObject({
      filters: {
        sourceNames: ['transfermarkt'],
        customBadgeIds: [],
        parentIds: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
      },
    });
  });

  it('clears a parent filter from the URL when the drawer clears it', async () => {
    const { api, documentLoader, fixture, loader, router } = await renderPage(
      'teams',
      [team()],
      1,
      undefined,
      undefined,
      { leagueId: 'league-1' },
    );
    await (await loader.getHarness(openFiltersButtonHarness)).click();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Clear all' }))).click();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();

    await vi.waitFor(() => expect(router.url).toBe('/projects/project-id/combined/teams'));
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('leagueIds');
  });

  it('keeps provider and status filters usable when canonical options fail', async () => {
    const { api, documentLoader, fixture, loader } = await renderPage(
      'players',
      [player()],
      1,
      undefined,
      'Options unavailable',
    );
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    await filterButton.click();

    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getText()).toContain(
      'Additional filters could not be loaded: Options unavailable',
    );
    const providers = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by linked providers"]',
      }),
    );
    expect(await providers.isDisabled()).toBe(false);
    await providers.open();
    await providers.clickOptions({ text: 'Transfermarkt' });
    const statuses = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project players by badges"]',
      }),
    );
    expect(await statuses.isDisabled()).toBe(false);
    await statuses.open();
    await statuses.clickOptions({ text: 'Needs review' });
    const teamAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter project players by project teams"]',
      }),
    );
    expect(await teamAutocomplete.isDisabled()).toBe(true);

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Retry' }))).click();
    await fixture.whenStable();
    expect(api.listCombinedEntityFilterOptions).toHaveBeenCalledTimes(2);
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(2));
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sourceNames: ['transfermarkt'],
        needsReview: true,
      }),
    );
  });

  it('discards cancelled filter edits and applies Clear all once confirmed', async () => {
    const { api, documentLoader, fixture, loader } = await renderPage('teams', [team()]);
    const filterButton = await loader.getHarness(openFiltersButtonHarness);
    await filterButton.click();
    const providers = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project teams by linked providers"]',
      }),
    );
    await providers.open();
    await providers.clickOptions({ text: 'Transfermarkt' });
    const statuses = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project teams by badges"]',
      }),
    );
    await statuses.open();
    await statuses.clickOptions({ text: 'Needs review' });
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(2));
    await vi.waitFor(() =>
      expect(document.querySelector('.entity-filter-drawer-panel')).toBeNull(),
    );

    await filterButton.click();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Clear all' }))).click();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(document.querySelector('.entity-filter-drawer-panel')).toBeNull(),
    );
    expect(api.listCombinedEntities).toHaveBeenCalledTimes(2);
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe(
      'Open filters, 2 active',
    );

    await filterButton.click();
    await fixture.whenStable();
    const restoredProviders = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project teams by linked providers"]',
      }),
    );
    await restoredProviders.open();
    const restoredProviderOptions = await restoredProviders.getOptions();
    expect(
      await Promise.all(
        restoredProviderOptions.map(async (option) => ({
          selected: await option.isSelected(),
          text: await option.getText(),
        })),
      ),
    ).toContainEqual({ selected: true, text: 'Transfermarkt' });
    await restoredProviders.close();
    const restoredStatuses = await documentLoader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-label="Filter project teams by badges"]',
      }),
    );
    await restoredStatuses.open();
    expect(
      await Promise.all(
        (await restoredStatuses.getOptions()).map(async (option) => ({
          selected: await option.isSelected(),
          text: await option.getText(),
        })),
      ),
    ).toContainEqual({ selected: true, text: 'Needs review' });
    await restoredStatuses.close();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Clear all' }))).click();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(3));

    const request = api.listCombinedEntities.mock.calls.at(-1)?.[0];
    expect(request).toMatchObject({ pageIndex: 0, sourceNames: [] });
    expect(request).not.toHaveProperty('needsReview');
    expect(await (await filterButton.host()).getAttribute('aria-label')).toBe('Open filters');
    expect(
      window.localStorage.getItem(combinedEntityFilterPreferenceKey('project-id', 'teams')),
    ).toBeNull();
  });

  it('has no detectable AXE violations with the combined filter drawer open', async () => {
    const { fixture, loader } = await renderPage('leagues', [league()]);
    await (await loader.getHarness(openFiltersButtonHarness)).click();
    await fixture.whenStable();

    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    if (!overlay) throw new Error('Combined filter drawer overlay was not created.');
    expect((await axe.run(overlay)).violations).toEqual([]);
  });
});
