import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSortHarness } from '@angular/material/sort/testing';
import { MatTableHarness } from '@angular/material/table/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';

import axe from 'axe-core';
import { provideNullable } from 'ngx-nullable';
import { of } from 'rxjs';

import type { League } from '../../../../../shared/contracts';
import { DesktopApi } from '../../../core/desktop-api';
import { EntityTablePage } from './entity-table-page';
import {
  createPage,
  leagueRecord,
  playerRecord,
  projectSummary,
  rowCheckboxHarness,
  selectAllCheckboxHarness,
  selectedActions,
  teamRecord,
} from './entity-table-page.testing';

describe('EntityTablePage — entity-table-page.row-actions', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('shows accessible edit and refresh actions for league rows', async () => {
    const league: League = {
      id: 'league-id',
      projectId: 'project-id',
      sourceName: 'transfermarkt',
      sourceId: 'GB1',
      name: 'Premier League',
      countryName: 'England',
      countryCode2: 'GB',
      countryCode3: 'ENG',
      season: '2026',
      sourceUrl: 'https://example.test/GB1',
      teamCount: 20,
      playerCount: 501,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const api = {
      getProjectSummary: vi.fn(() =>
        Promise.resolve({ ok: true as const, value: projectSummary() }),
      ),
      listEntities: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: { rows: [league], total: 1, pageIndex: 0, pageSize: 25 },
        }),
      ),
      listEntityFilterOptions: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: { entity: 'leagues' as const, countries: [], seasons: ['2026'] },
        }),
      ),
    };
    const router = { navigate: vi.fn() };
    const dialog = { open: vi.fn(() => ({ afterClosed: () => of(undefined) })) };
    await TestBed.configureTestingModule({
      imports: [EntityTablePage],
      providers: [
        provideNullable(),
        { provide: DesktopApi, useValue: api },
        {
          provide: ActivatedRoute,
          useValue: {
            parent: { snapshot: { paramMap: convertToParamMap({ projectId: 'project-id' }) } },
            snapshot: { data: { entity: 'leagues' } },
            queryParamMap: of(convertToParamMap({})),
          },
        },
        { provide: Router, useValue: router },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityTablePage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('button[aria-label="Actions for Premier League"]')).toBeTruthy();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const table = await loader.getHarness(MatTableHarness);
    const header = (await table.getHeaderRows())[0];
    expect((await header.getCellTextByIndex()).slice(0, 4)).toEqual([
      '',
      'Name',
      'Source',
      'Country',
    ]);
    expect(await (await table.getRows())[0].getCellTextByColumnName()).toMatchObject({
      leagueCountry: 'England',
    });
    const countryFlag = element.querySelector('.mat-column-leagueCountry img');
    expect(countryFlag?.getAttribute('alt')).toBe('');
    expect(countryFlag?.getAttribute('src')).toContain('flags/20x15/gb-eng.png');
    const menu = await loader.getHarness(MatMenuHarness.with({ triggerIconName: 'more_vert' }));
    await menu.open();
    const items = await menu.getItems();
    const itemTexts = await Promise.all(items.map((item) => item.getText()));
    expect(itemTexts.map((text) => text.endsWith('Edit'))).toContain(true);
    expect(itemTexts.map((text) => text.endsWith('Refresh'))).toContain(true);
    expect(itemTexts.map((text) => text.endsWith('Delete'))).toContain(true);

    await menu.clickItem({ text: /Edit$/ });
    expect(dialog.open).toHaveBeenCalledOnce();
    await menu.open();
    await menu.clickItem({ text: /Refresh$/ });
    expect(router.navigate).toHaveBeenCalledWith(['../import'], {
      relativeTo: expect.anything(),
      queryParams: {
        operation: 'synchronize',
        entity: 'leagues',
        targetId: 'league-id',
        returnTo: 'leagues',
      },
    });
  });

  it('selects visible leagues with accessible row and indeterminate header checkboxes', async () => {
    const { fixture, loader } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
      rows: [leagueRecord('league-a', 'Alpha League'), leagueRecord('league-b', 'Beta League')],
      total: 51,
    });
    const alpha = await loader.getHarness(rowCheckboxHarness);
    const selectAll = await loader.getHarness(selectAllCheckboxHarness);

    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLInputElement>('td.mat-column-select mat-checkbox input')
        ?.getAttribute('aria-label'),
    ).toBe('Select Alpha League');
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
    await alpha.check();
    await fixture.whenStable();
    expect(await selectAll.isIndeterminate()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('1 league selected');
    expect(
      await loader.getHarness(MatButtonHarness.with({ text: /Change country$/ })),
    ).toBeTruthy();
    expect(await loader.getHarness(MatButtonHarness.with({ text: /Delete$/ }))).toBeTruthy();
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);

    await selectAll.check();
    await fixture.whenStable();
    expect(await selectAll.isChecked()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('2 leagues selected');

    const paginator = await loader.getHarness(MatPaginatorHarness);
    await paginator.goToNextPage();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();

    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    const sort = await loader.getHarness(MatSortHarness);
    await (await sort.getSortHeaders({ label: 'Name' }))[0]?.click();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
  });

  it('selects visible teams with entity-aware accessible labels', async () => {
    const { fixture, loader } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      rows: [teamRecord('team-a', 'Alpha FC', 28), teamRecord('team-b', 'Beta FC', 29)],
    });
    const rowCheckboxes = await loader.getAllHarnesses(rowCheckboxHarness);
    const selectAll = await loader.getHarness(selectAllCheckboxHarness);

    expect(rowCheckboxes).toHaveLength(2);
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLInputElement>('td.mat-column-select mat-checkbox input')
        ?.getAttribute('aria-label'),
    ).toBe('Select Alpha FC');
    await rowCheckboxes[0]?.check();
    await fixture.whenStable();

    const footer = (fixture.nativeElement as HTMLElement).querySelector(
      'aside[aria-label^="Selected "]',
    );
    expect(footer?.getAttribute('aria-label')).toBe('Selected team actions');
    expect(footer?.textContent).toContain('1 team selected');
    expect(await selectAll.isIndeterminate()).toBe(true);
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);

    await selectAll.check();
    await fixture.whenStable();
    expect(await selectAll.isChecked()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('2 teams selected');
  });

  it('keeps player rows read-only and deletes one player from its actions dropdown', async () => {
    const player = playerRecord('player-a', 'Ada Striker');
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
      rows: [player],
      rowsAfterDelete: [],
    });
    const table = await loader.getHarness(MatTableHarness);
    const headerCells = await (await table.getHeaderRows())[0].getCellTextByIndex();
    expect(headerCells[0]).toBe('');
    expect(headerCells).toContain('Actions');

    const menu = await loader.getHarness(MatMenuHarness.with({ triggerIconName: 'more_vert' }));
    await menu.open();
    expect(await Promise.all((await menu.getItems()).map((item) => item.getText()))).toEqual([
      'labelManage badges',
      'deleteDelete',
    ]);
    await menu.clickItem({ text: /Delete$/ });
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getRole()).toBe('alertdialog');
    expect(await dialog.getTitleText()).toBe('Delete player?');
    expect(await dialog.getText()).toContain('Ada Striker');
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete player' }))).click();

    await vi.waitFor(() => expect(api.deletePlayer).toHaveBeenCalledWith('project-id', 'player-a'));
    await fixture.whenStable();
    expect(snackBar.open).toHaveBeenCalledWith('Player deleted.', 'Dismiss', { duration: 3000 });
  });

  it('multiselects and bulk deletes players without exposing editable bulk fields', async () => {
    const players = [
      playerRecord('player-a', 'Ada Striker'),
      playerRecord('player-b', 'Ben Keeper'),
    ];
    const { api, documentLoader, fixture, loader, snackBar } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
      rows: players,
      rowsAfterDelete: [],
    });

    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await fixture.whenStable();
    const footer = (fixture.nativeElement as HTMLElement).querySelector(
      'aside[aria-label^="Selected "]',
    );
    expect(footer?.getAttribute('aria-label')).toBe('Selected player actions');
    expect(footer?.textContent).toContain('2 players selected');
    expect(
      await loader.getAllHarnesses(MatButtonHarness.with({ text: /Change country$/ })),
    ).toHaveLength(0);
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);

    await (await loader.getHarness(MatButtonHarness.with({ text: /Delete$/ }))).click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getTitleText()).toBe('Delete selected players?');
    await (await dialog.getHarness(MatButtonHarness.with({ text: 'Delete 2 players' }))).click();

    await vi.waitFor(() =>
      expect(api.deletePlayers).toHaveBeenCalledWith('project-id', ['player-a', 'player-b']),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector(selectedActions)).toBeNull();
    expect(snackBar.open).toHaveBeenCalledWith('2 players deleted.', 'Dismiss', {
      duration: 3000,
    });
  });
});
