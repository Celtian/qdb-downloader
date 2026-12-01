import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatRadioButtonHarness } from '@angular/material/radio/testing';

import axe from 'axe-core';

import {
  bulkDeleteButtonHarness,
  league,
  player,
  renderPage,
  selectedActions,
  team,
} from './combined-entity-page.testing';

describe('CombinedEntityPage — combined-entity-page.deletion', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('selects individual or all visible combined players accessibly', async () => {
    const { element, fixture, loader } = await renderPage('players', [
      player(),
      player({ id: 'player-2', name: 'Bea Example' }),
    ]);
    const checkboxes = await loader.getAllHarnesses(MatCheckboxHarness);
    const selectAll = checkboxes[0];
    const firstPlayer = checkboxes[1];

    expect(checkboxes).toHaveLength(3);
    expect(await selectAll.getAriaLabel()).toBe('Select all project players on this page');
    expect(await firstPlayer.getAriaLabel()).toBe('Select Adam Example');

    await firstPlayer.check();
    await fixture.whenStable();

    expect(await selectAll.isIndeterminate()).toBe(true);
    expect(element.querySelector(selectedActions)?.textContent).toContain('1 player selected');
    expect(element.querySelectorAll('tr.bg-secondary-container')).toHaveLength(1);
    expect((await axe.run(element)).violations).toEqual([]);

    await selectAll.check();
    await fixture.whenStable();
    expect(element.querySelector(selectedActions)?.textContent).toContain('2 players selected');
    expect(element.querySelectorAll('tr.bg-secondary-container')).toHaveLength(2);

    await selectAll.uncheck();
    await fixture.whenStable();
    expect(element.querySelector(selectedActions)).toBeNull();
  });

  it('keeps the existing row-menu deletion for a combined player', async () => {
    const { api, documentLoader, fixture, loader, snackBar } = await renderPage('players', [
      player(),
    ]);
    await (
      await loader.getHarness(
        MatButtonHarness.with({ selector: '[aria-label="Actions for Adam Example"]' }),
      )
    ).click();
    const menu = await documentLoader.getHarness(MatMenuHarness);
    await (await menu.getItems({ text: /Delete/ }))[0].click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);

    expect(await dialog.getTitleText()).toBe('Delete project player');
    expect(await dialog.getText()).toContain('Raw source records are not affected.');
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: /^Delete$/ }))).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.deleteCombinedEntity).toHaveBeenCalledWith(
        'project-id',
        'players',
        'player-1',
        false,
      ),
    );
    expect(snackBar.open).toHaveBeenCalledWith(
      'Adam Example deleted. Source data was preserved.',
      'Dismiss',
      { duration: 4000 },
    );
  });

  it('selects and atomically deletes combined leagues with detach or cascade behavior', async () => {
    const { api, documentLoader, element, fixture, loader, snackBar } = await renderPage(
      'leagues',
      [
        league({ teamCount: 2, playerCount: 5 }),
        league({
          id: 'league-2',
          name: 'Czech First League',
          teamCount: 3,
          playerCount: 7,
        }),
      ],
    );
    const checkboxes = await loader.getAllHarnesses(MatCheckboxHarness);
    expect(await checkboxes[0].getAriaLabel()).toBe('Select all project leagues on this page');
    await checkboxes[0].check();
    await fixture.whenStable();

    expect(element.querySelector(selectedActions)?.textContent).toContain('2 leagues selected');
    await (await loader.getHarness(bulkDeleteButtonHarness)).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getTitleText()).toBe('Delete selected project leagues?');
    expect(await dialog.getText()).toContain('5 project teams');
    expect(await dialog.getText()).toContain('12 project players');
    expect(await dialog.getText()).toContain('Raw source records are not affected.');
    const radioButtons = await documentLoader.getAllHarnesses(MatRadioButtonHarness);
    expect(await radioButtons[0].isChecked()).toBe(true);
    await radioButtons[1].check();
    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    if (!overlay) throw new Error('Bulk league deletion dialog overlay was not created.');
    expect((await axe.run(overlay)).violations).toEqual([]);

    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Delete 2 project leagues' }))
    ).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.deleteCombinedLeagues).toHaveBeenCalledWith(
        'project-id',
        ['league-1', 'league-2'],
        true,
      ),
    );
    expect(api.listCombinedEntityFilterOptions).toHaveBeenCalledTimes(2);
    expect(element.querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith(
      '2 project leagues deleted. Source data was preserved.',
      'Dismiss',
      { duration: 4000 },
    );
  });

  it('selects and atomically deletes combined teams with their project players', async () => {
    const { api, documentLoader, element, fixture, loader } = await renderPage('teams', [
      team({ playerCount: 4 }),
    ]);
    const checkboxes = await loader.getAllHarnesses(MatCheckboxHarness);
    expect(await checkboxes[0].getAriaLabel()).toBe('Select all project teams on this page');
    expect(await checkboxes[1].getAriaLabel()).toBe('Select Sparta Prague');
    await checkboxes[1].check();
    await fixture.whenStable();
    await (await loader.getHarness(bulkDeleteButtonHarness)).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);

    expect(await dialog.getTitleText()).toBe('Delete selected project team?');
    expect(await dialog.getText()).toContain('1 project team selected');
    expect(await dialog.getText()).toContain('4 project players');
    expect(await dialog.getText()).toContain('Raw source records are not affected.');
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Delete 1 project team' }))
    ).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.deleteCombinedTeams).toHaveBeenCalledWith('project-id', ['team-1']),
    );
    expect(element.querySelector(selectedActions)).toBeNull();
  });

  it('confirms and atomically deletes selected combined players', async () => {
    const { api, documentLoader, element, fixture, loader, snackBar } = await renderPage(
      'players',
      [player(), player({ id: 'player-2', name: 'Bea Example' })],
    );
    const checkboxes = await loader.getAllHarnesses(MatCheckboxHarness);
    await checkboxes[1].check();
    await checkboxes[2].check();
    await fixture.whenStable();
    const deleteButton = await loader.getHarness(bulkDeleteButtonHarness);

    await deleteButton.click();
    let dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getRole()).toBe('alertdialog');
    expect(await dialog.getTitleText()).toBe('Delete selected project players?');
    expect(await dialog.getText()).toContain('2 project players selected');
    expect(await dialog.getText()).toContain('Raw source records are not affected.');
    expect(await dialog.getText()).toContain('This action cannot be undone.');
    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    if (!overlay) throw new Error('Bulk deletion dialog overlay was not created.');
    expect((await axe.run(overlay)).violations).toEqual([]);

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
    await fixture.whenStable();
    expect(api.deleteCombinedPlayers).not.toHaveBeenCalled();
    expect(element.querySelector(selectedActions)?.textContent).toContain('2 players selected');

    await deleteButton.click();
    dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getTitleText()).toBe('Delete selected project players?');
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Delete 2 project players' }))
    ).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.deleteCombinedPlayers).toHaveBeenCalledWith('project-id', [
        'player-1',
        'player-2',
      ]),
    );
    expect(element.querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith(
      '2 project players deleted. Source data was preserved.',
      'Dismiss',
      { duration: 4000 },
    );
  });

  it('keeps selected players available when bulk deletion fails', async () => {
    const { api, documentLoader, element, fixture, loader, snackBar } = await renderPage(
      'players',
      [player()],
    );
    api.deleteCombinedPlayers.mockResolvedValueOnce({
      ok: false,
      error: { code: 'DATABASE', message: 'Combined players could not be deleted.' },
    });
    const checkboxes = await loader.getAllHarnesses(MatCheckboxHarness);
    await checkboxes[1].check();
    await (await loader.getHarness(bulkDeleteButtonHarness)).click();
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Delete 1 project player' }))
    ).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.deleteCombinedPlayers).toHaveBeenCalledOnce());

    expect(element.querySelector(selectedActions)?.textContent).toContain('1 player selected');
    expect(snackBar.open).toHaveBeenCalledWith(
      'Combined players could not be deleted.',
      'Dismiss',
      { duration: 6000 },
    );
  });

  it('clamps pagination after deleting the last combined player on a page', async () => {
    const { api, documentLoader, fixture, loader } = await renderPage('players', [player()], 26);
    const paginator = await loader.getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await fixture.whenStable();
    const checkboxes = await loader.getAllHarnesses(MatCheckboxHarness);
    await checkboxes[1].check();
    await (await loader.getHarness(bulkDeleteButtonHarness)).click();
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Delete 1 project player' }))
    ).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.listCombinedEntities).toHaveBeenCalledTimes(3));

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ pageIndex: 0 }),
    );
  });
});
