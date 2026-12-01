import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatRadioButtonHarness } from '@angular/material/radio/testing';
import { MatSelectHarness } from '@angular/material/select/testing';

import type { League, ProjectSummary, Result } from '../../../../../shared/contracts';
import {
  createPage,
  leagueRecord,
  selectAllCheckboxHarness,
  selectedActions,
} from './entity-table-page.filters.testing';

describe('EntityTablePage — entity-table-page.league-actions', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('bulk deletes selected leagues with aggregate descendant counts and clamps pagination', async () => {
    const leagues = [
      leagueRecord('league-a', 'Alpha League'),
      leagueRecord('league-b', 'Beta League'),
    ];
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
      rows: leagues,
      rowsAfterDelete: [],
      total: 27,
    });
    const paginator = await loader.getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Delete$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);

    expect(await dialog.getTitleText()).toBe('Delete selected leagues?');
    expect(await dialog.getText()).toContain('2 selected leagues');
    expect(await dialog.getText()).toContain('36 teams');
    expect(await dialog.getText()).toContain('800 players');
    await (
      await dialog.getHarness(
        MatRadioButtonHarness.with({
          label: /Delete selected leagues, teams and players/,
        }),
      )
    ).check();
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete 2 leagues' }))).click();

    await vi.waitFor(() =>
      expect(api.deleteLeagues).toHaveBeenCalledWith(
        'project-id',
        ['league-a', 'league-b'],
        'league-and-teams',
      ),
    );
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.at(-1)?.[0]).toMatchObject({ pageIndex: 0 });
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith('2 leagues deleted.', 'Dismiss', {
      duration: 3000,
    });
  });

  it('changes the tier for selected leagues with mixed values', async () => {
    const leagues = [
      { ...leagueRecord('league-a', 'Alpha League'), tier: 1 },
      leagueRecord('league-b', 'Beta League'),
    ];
    const updated = leagues.map((league) => ({ ...league, tier: 4 }));
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'leagues',
      options: {
        entity: 'leagues',
        countries: [],
        seasons: [],
        tiers: [1, 4],
        hasLeaguesWithoutTier: true,
      },
      rows: leagues,
      rowsAfterUpdate: updated,
    });

    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Change tier$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getTitleText()).toBe('Change tier for selected leagues');
    expect(await dialog.getText()).toContain('currently have different tiers');
    const tierSelect = await documentLoader.getHarness(
      MatSelectHarness.with({ selector: 'mat-select[aria-label="Tier for selected leagues"]' }),
    );
    await tierSelect.open();
    await tierSelect.clickOptions({ text: 'Tier 4' });
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Apply tier' }))).click();

    await vi.waitFor(() =>
      expect(api.updateLeagueTiers).toHaveBeenCalledWith('project-id', ['league-a', 'league-b'], 4),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith('Tier updated for 2 leagues.', 'Dismiss', {
      duration: 3000,
    });
  });

  it('changes the country for selected leagues', async () => {
    const leagues = [
      leagueRecord('league-a', 'Alpha League', {
        name: 'Czech Republic',
        code2: 'CZ',
        code3: 'CZE',
      }),
      leagueRecord('league-b', 'Beta League', {
        name: 'England',
        code2: 'GB',
        code3: 'ENG',
      }),
    ];
    const updated = leagues.map((league) => ({
      ...league,
      countryName: 'Slovakia',
      countryCode2: 'SK',
      countryCode3: 'SVK',
    }));
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
      rows: leagues,
      rowsAfterUpdate: updated,
    });
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Change country$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getText()).toContain('currently have different countries');
    const autocomplete = await documentLoader.getHarness(MatAutocompleteHarness);
    await autocomplete.enterText('svk');
    await autocomplete.selectOption({ text: 'Slovakia' });
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Apply country' }))).click();

    await vi.waitFor(() =>
      expect(api.updateLeagueCountries).toHaveBeenCalledWith(
        'project-id',
        ['league-a', 'league-b'],
        'SVK',
      ),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith('Country updated for 2 leagues.', 'Dismiss', {
      duration: 3000,
    });
  });

  it('clears a common country and retains selection when a bulk action fails', async () => {
    const leagues = [
      leagueRecord('league-a', 'Alpha League', {
        name: 'Czech Republic',
        code2: 'CZ',
        code3: 'CZE',
      }),
      leagueRecord('league-b', 'Beta League', {
        name: 'Czech Republic',
        code2: 'CZ',
        code3: 'CZE',
      }),
    ];
    const failure: Result<ProjectSummary> = {
      ok: false,
      error: { code: 'DATABASE', message: 'Countries could not be updated.' },
    };
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
      rows: leagues,
      updateLeagueCountriesResult: failure,
    });
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Change country$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    const autocomplete = await documentLoader.getHarness(MatAutocompleteHarness);
    expect(await autocomplete.getValue()).toBe('Czech Republic');
    await autocomplete.clear();
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Clear country' }))).click();

    await vi.waitFor(() =>
      expect(api.updateLeagueCountries).toHaveBeenCalledWith(
        'project-id',
        ['league-a', 'league-b'],
        undefined,
      ),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('2 leagues selected');
    expect(api.listEntities).toHaveBeenCalledOnce();
    expect(snackBar.open).toHaveBeenCalledWith('Countries could not be updated.', 'Dismiss', {
      duration: 6000,
    });
  });

  it('disables bulk actions while deleting and retains selection when deletion fails', async () => {
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
      rows: [leagueRecord('league-a', 'Alpha League')],
    });
    let resolveDelete!: (result: Result<ProjectSummary>) => void;
    api.deleteLeagues.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    const countryButton = await loader.getHarness(
      MatButtonHarness.with({ text: /Change country$/ }),
    );
    const deleteButton = await loader.getHarness(MatButtonHarness.with({ text: /Delete$/ }));
    await deleteButton.click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getTitleText()).toBe('Delete selected league?');
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete 1 league' }))).click();

    await vi.waitFor(() =>
      expect(api.deleteLeagues).toHaveBeenCalledWith('project-id', ['league-a'], 'league-only'),
    );
    await fixture.whenStable();
    expect(await countryButton.isDisabled()).toBe(true);
    expect(await deleteButton.isDisabled()).toBe(true);

    resolveDelete({
      ok: false,
      error: { code: 'DATABASE', message: 'Selected leagues could not be deleted.' },
    });
    await vi.waitFor(() =>
      expect(snackBar.open).toHaveBeenCalledWith(
        'Selected leagues could not be deleted.',
        'Dismiss',
        { duration: 6000 },
      ),
    );
    await fixture.whenStable();
    expect(await countryButton.isDisabled()).toBe(false);
    expect(await deleteButton.isDisabled()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('1 league selected');
    expect(api.listEntities).toHaveBeenCalledOnce();
  });

  it.each([
    { mode: 'league-only' as const, selectCascade: false },
    { mode: 'league-and-teams' as const, selectCascade: true },
  ])(
    'confirms league deletion with $mode and returns from an empty last page',
    async ({ mode, selectCascade }) => {
      const league: League = {
        id: 'league-id',
        projectId: 'project-id',
        sourceName: 'transfermarkt',
        sourceId: 'GB1',
        name: 'Premier League',
        sourceUrl: 'https://example.test/GB1',
        teamCount: 20,
        playerCount: 501,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      };
      const { api, documentLoader, fixture, loader, snackBar } = await createPage({
        entity: 'leagues',
        options: { entity: 'leagues', countries: [], seasons: [] },
        rows: [league],
        rowsAfterDelete: [],
        total: 26,
      });
      const paginator = await loader.getHarness(MatPaginatorHarness);
      await paginator.goToNextPage();
      const menu = await loader.getHarness(MatMenuHarness.with({ triggerIconName: 'more_vert' }));

      await menu.open();
      await menu.clickItem({ text: /Delete$/ });
      let dialog = await documentLoader.getHarness(MatDialogHarness);
      expect(await dialog.getRole()).toBe('alertdialog');
      expect(await dialog.getTitleText()).toBe('Delete league?');
      expect(await dialog.getText()).toContain('Premier League');
      expect(await dialog.getText()).toContain('20 teams');
      expect(await dialog.getText()).toContain('501 players');
      const safeOption = await dialog.getHarness(
        MatRadioButtonHarness.with({ label: /Delete league only/ }),
      );
      expect(await safeOption.isChecked()).toBe(true);

      if (!selectCascade) {
        await (await dialog.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
        expect(api.deleteLeague).not.toHaveBeenCalled();
        await menu.open();
        await menu.clickItem({ text: /Delete$/ });
        dialog = await documentLoader.getHarness(MatDialogHarness);
      } else {
        await (
          await dialog.getHarness(
            MatRadioButtonHarness.with({ label: /Delete league, teams and players/ }),
          )
        ).check();
      }
      await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete league' }))).click();

      await vi.waitFor(() =>
        expect(api.deleteLeague).toHaveBeenCalledWith('project-id', 'league-id', mode),
      );
      await fixture.whenStable();
      expect(api.listEntities.mock.calls.at(-1)?.[0]).toMatchObject({ pageIndex: 0 });
      expect(api.listEntityFilterOptions).toHaveBeenCalledTimes(2);
      expect(snackBar.open).toHaveBeenCalledWith('League deleted.', 'Dismiss', {
        duration: 3000,
      });
    },
  );

  it('keeps the league visible and reports an error when deletion fails', async () => {
    const league: League = {
      id: 'league-id',
      projectId: 'project-id',
      sourceName: 'soccerway',
      sourceId: 'premier-league',
      name: 'Premier League',
      sourceUrl: 'https://example.test/premier-league',
      teamCount: 20,
      playerCount: 501,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
      rows: [league],
      deleteLeagueResult: {
        ok: false,
        error: { code: 'DATABASE', message: 'The league could not be deleted.' },
      },
    });
    const menu = await loader.getHarness(MatMenuHarness.with({ triggerIconName: 'more_vert' }));

    await menu.open();
    await menu.clickItem({ text: /Delete$/ });
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete league' }))).click();

    await vi.waitFor(() =>
      expect(api.deleteLeague).toHaveBeenCalledWith('project-id', 'league-id', 'league-only'),
    );
    await fixture.whenStable();
    expect(api.listEntities).toHaveBeenCalledOnce();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Premier League');
    expect(snackBar.open).toHaveBeenCalledWith('The league could not be deleted.', 'Dismiss', {
      duration: 6000,
    });
  });
});
