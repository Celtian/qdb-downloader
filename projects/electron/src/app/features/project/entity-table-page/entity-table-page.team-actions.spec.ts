import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';

import type { ProjectSummary, Result } from '../../../../../shared/contracts';
import {
  createPage,
  selectAllCheckboxHarness,
  selectedActions,
  teamRecord,
} from './entity-table-page.testing';

describe('EntityTablePage — entity-table-page.team-actions', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('bulk deletes selected teams with aggregate player counts and clamps pagination', async () => {
    const teams = [teamRecord('team-a', 'Alpha FC', 28), teamRecord('team-b', 'Beta FC', 29)];
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      rows: teams,
      rowsAfterDelete: [],
      total: 27,
    });
    const paginator = await loader.getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Delete$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);

    expect(await dialog.getTitleText()).toBe('Delete selected teams?');
    expect(await dialog.getText()).toContain('2 teams selected');
    expect(await dialog.getText()).toContain('57 players');
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete 2 teams' }))).click();

    await vi.waitFor(() =>
      expect(api.deleteTeams).toHaveBeenCalledWith('project-id', ['team-a', 'team-b']),
    );
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.at(-1)?.[0]).toMatchObject({ pageIndex: 0 });
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith('2 teams deleted.', 'Dismiss', {
      duration: 3000,
    });
  });

  it('changes the country for selected teams', async () => {
    const teams = [
      teamRecord('team-a', 'Alpha FC', 28, {
        name: 'Czech Republic',
        code2: 'CZ',
        code3: 'CZE',
      }),
      teamRecord('team-b', 'Beta FC', 29, {
        name: 'England',
        code2: 'GB',
        code3: 'ENG',
      }),
    ];
    const updated = teams.map((team) => ({
      ...team,
      countryName: 'Slovakia',
      countryCode2: 'SK',
      countryCode3: 'SVK',
    }));
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      rows: teams,
      rowsAfterUpdate: updated,
    });
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Change country$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getTitleText()).toBe('Change country for selected teams');
    expect(await dialog.getText()).toContain('selected teams currently have different countries');
    const autocomplete = await documentLoader.getHarness(MatAutocompleteHarness);
    await autocomplete.enterText('svk');
    await autocomplete.selectOption({ text: 'Slovakia' });
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Apply country' }))).click();

    await vi.waitFor(() =>
      expect(api.updateTeamCountries).toHaveBeenCalledWith(
        'project-id',
        ['team-a', 'team-b'],
        'SVK',
      ),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith('Country updated for 2 teams.', 'Dismiss', {
      duration: 3000,
    });
  });

  it('clears a common team country and retains selection when the update fails', async () => {
    const teams = [
      teamRecord('team-a', 'Alpha FC', 28, {
        name: 'Czech Republic',
        code2: 'CZ',
        code3: 'CZE',
      }),
      teamRecord('team-b', 'Beta FC', 29, {
        name: 'Czech Republic',
        code2: 'CZ',
        code3: 'CZE',
      }),
    ];
    const failure: Result<ProjectSummary> = {
      ok: false,
      error: { code: 'DATABASE', message: 'Team countries could not be updated.' },
    };
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      rows: teams,
      updateTeamCountriesResult: failure,
    });
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Change country$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    const autocomplete = await documentLoader.getHarness(MatAutocompleteHarness);
    expect(await autocomplete.getValue()).toBe('Czech Republic');
    await autocomplete.clear();
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Clear country' }))).click();

    await vi.waitFor(() =>
      expect(api.updateTeamCountries).toHaveBeenCalledWith(
        'project-id',
        ['team-a', 'team-b'],
        undefined,
      ),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('2 teams selected');
    expect(api.listEntities).toHaveBeenCalledOnce();
    expect(snackBar.open).toHaveBeenCalledWith('Team countries could not be updated.', 'Dismiss', {
      duration: 6000,
    });
  });

  it('disables team bulk actions while deleting and retains selection when deletion fails', async () => {
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      rows: [teamRecord('team-a', 'Alpha FC', 28)],
    });
    let resolveDelete!: (result: Result<ProjectSummary>) => void;
    api.deleteTeams.mockImplementationOnce(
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
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete 1 team' }))).click();

    await vi.waitFor(() => expect(api.deleteTeams).toHaveBeenCalledWith('project-id', ['team-a']));
    await fixture.whenStable();
    expect(await countryButton.isDisabled()).toBe(true);
    expect(await deleteButton.isDisabled()).toBe(true);

    resolveDelete({
      ok: false,
      error: { code: 'DATABASE', message: 'Selected teams could not be deleted.' },
    });
    await vi.waitFor(() =>
      expect(snackBar.open).toHaveBeenCalledWith(
        'Selected teams could not be deleted.',
        'Dismiss',
        { duration: 6000 },
      ),
    );
    await fixture.whenStable();
    expect(await countryButton.isDisabled()).toBe(false);
    expect(await deleteButton.isDisabled()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('1 team selected');
    expect(api.listEntities).toHaveBeenCalledOnce();
  });
});
