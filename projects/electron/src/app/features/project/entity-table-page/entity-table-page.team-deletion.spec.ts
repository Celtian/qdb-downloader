import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatTableHarness } from '@angular/material/table/testing';

import type { Team } from '../../../../../shared/contracts';
import { createPage } from './entity-table-page.filters.testing';

describe('EntityTablePage — entity-table-page.team-deletion', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('confirms team deletion, cascades the player warning, and returns from an empty last page', async () => {
    const team: Team = {
      id: 'team-id',
      projectId: 'project-id',
      leagueId: 'league-id',
      sourceName: 'eurofotbal',
      sourceId: 'bohemians-1905',
      name: 'Bohemians Praha 1905',
      countryName: 'Czech Republic',
      countryCode2: 'CZ',
      countryCode3: 'CZE',
      sourceUrl: 'https://example.test/bohemians-1905',
      playerCount: 28,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [{ id: 'league-id', name: 'League' }],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      rows: [team],
      rowsAfterDelete: [],
      total: 26,
    });
    const table = await loader.getHarness(MatTableHarness);
    const header = (await table.getHeaderRows())[0];
    expect((await header.getCellTextByIndex()).slice(0, 4)).toEqual([
      '',
      'Name',
      'Source',
      'Country',
    ]);
    expect(await (await table.getRows())[0].getCellTextByColumnName()).toMatchObject({
      teamCountry: 'Czech Republic',
    });
    const countryFlag = (fixture.nativeElement as HTMLElement).querySelector(
      '.mat-column-teamCountry img',
    );
    expect(countryFlag?.getAttribute('alt')).toBe('');
    expect(countryFlag?.getAttribute('src')).toContain('flags/20x15/cz.png');
    const paginator = await loader.getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    const menu = await loader.getHarness(MatMenuHarness.with({ triggerIconName: 'more_vert' }));

    await menu.open();
    expect(await Promise.all((await menu.getItems()).map((item) => item.getText()))).toEqual([
      'labelManage badges',
      'editEdit',
      'syncRefresh',
      'deleteDelete',
    ]);
    await menu.clickItem({ text: /Delete$/ });
    let dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getRole()).toBe('alertdialog');
    expect(await dialog.getTitleText()).toBe('Delete team?');
    expect(await dialog.getText()).toContain('Bohemians Praha 1905');
    expect(await dialog.getText()).toContain('28 players');
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
    expect(api.deleteTeam).not.toHaveBeenCalled();

    await menu.open();
    await menu.clickItem({ text: /Delete$/ });
    dialog = await documentLoader.getHarness(MatDialogHarness);
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete team' }))).click();

    await vi.waitFor(() => expect(api.deleteTeam).toHaveBeenCalledWith('project-id', 'team-id'));
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.at(-1)?.[0]).toMatchObject({ pageIndex: 0 });
    expect(snackBar.open).toHaveBeenCalledWith('Team deleted.', 'Dismiss', { duration: 3000 });
  });

  it('keeps the team visible and reports the error when deletion fails', async () => {
    const team: Team = {
      id: 'team-id',
      projectId: 'project-id',
      sourceName: 'soccerway',
      sourceId: 'slavia-prague',
      name: 'Slavia Prague',
      sourceUrl: 'https://example.test/slavia-prague',
      playerCount: 30,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: true,
        countries: [],
        seasons: [],
      },
      rows: [team],
      deleteTeamResult: {
        ok: false,
        error: { code: 'DATABASE', message: 'The team could not be deleted.' },
      },
    });
    const menu = await loader.getHarness(MatMenuHarness.with({ triggerIconName: 'more_vert' }));

    await menu.open();
    await menu.clickItem({ text: /Delete$/ });
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete team' }))).click();

    await vi.waitFor(() => expect(api.deleteTeam).toHaveBeenCalledWith('project-id', 'team-id'));
    await fixture.whenStable();
    expect(api.listEntities).toHaveBeenCalledOnce();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Slavia Prague');
    expect(snackBar.open).toHaveBeenCalledWith('The team could not be deleted.', 'Dismiss', {
      duration: 6000,
    });
  });
});
