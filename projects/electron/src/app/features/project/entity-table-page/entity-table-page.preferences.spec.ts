import { TestKey } from '@angular/cdk/testing';
import { type DebugElement, getDebugNode } from '@angular/core';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatSortHarness } from '@angular/material/sort/testing';
import { MatTableHarness } from '@angular/material/table/testing';

import type { Player } from '../../../../../shared/contracts';
import { formatUiTimestamp } from '../../../../../shared/ui-format';
import { entityColumnPreferenceKey } from './entity-column-preferences';
import { entityFilterPreferenceKey } from './entity-filter-preferences';
import { columnButtonHarness, createPage } from './entity-table-page.testing';

describe('EntityTablePage — entity-table-page.preferences', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('restores saved filters for an unfiltered project table', async () => {
    window.localStorage.setItem(
      entityFilterPreferenceKey('project-id', 'players'),
      JSON.stringify({
        version: 1,
        filters: {
          parentIds: ['team-a', 'missing-team'],
          includeTeamsWithoutLeague: false,
          seasons: [],
          nationalities: ['Senegal', 'Missing'],
          positions: ['ATTACKER'],
          positionDetails: ['ST'],
          feet: ['RIGHT'],
        },
      }),
    );
    const { api, router } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [{ id: 'team-a', name: 'Alpha FC' }],
        nationalities: [{ name: 'Senegal', code: 'SN' }],
        positions: ['ATTACKER'],
        positionDetails: ['ST'],
        feet: ['RIGHT'],
      },
    });

    expect(router.navigate).toHaveBeenCalledWith([], {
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
        badge: null,
        sourceName: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      teamIds: ['team-a'],
      nationalities: ['Senegal'],
      positions: ['ATTACKER'],
      positionDetails: ['ST'],
      feet: ['RIGHT'],
    });
    expect(
      JSON.parse(
        window.localStorage.getItem(entityFilterPreferenceKey('project-id', 'players')) ?? '',
      ),
    ).toEqual({
      version: 6,
      filters: {
        parentIds: ['team-a'],
        includeTeamsWithoutLeague: false,
        tiers: [],
        includeLeaguesWithoutTier: false,
        seasons: [],
        countries: [],
        nationalities: ['Senegal'],
        positions: ['ATTACKER'],
        positionDetails: ['ST'],
        feet: ['RIGHT'],
        sourceNames: [],
        statuses: [],
        customBadgeIds: [],
      },
    });
  });

  it('lets an explicit filtered link replace the complete saved filter set', async () => {
    window.localStorage.setItem(
      entityFilterPreferenceKey('project-id', 'teams'),
      JSON.stringify({
        version: 2,
        filters: {
          parentIds: ['league-a'],
          includeTeamsWithoutLeague: false,
          seasons: ['2025'],
          nationalities: [],
          positions: [],
          positionDetails: [],
          feet: [],
          sourceNames: [],
        },
      }),
    );
    await createPage({
      entity: 'teams',
      initialQuery: { leagueId: ['league-b'] },
      options: {
        entity: 'teams',
        sourceNames: ['transfermarkt', 'soccerway'],
        leagues: [
          { id: 'league-a', name: 'League A' },
          { id: 'league-b', name: 'League B' },
        ],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: ['2025'],
      },
    });

    await vi.waitFor(() =>
      expect(
        JSON.parse(
          window.localStorage.getItem(entityFilterPreferenceKey('project-id', 'teams')) ?? '',
        ),
      ).toEqual({
        version: 6,
        filters: {
          parentIds: ['league-b'],
          includeTeamsWithoutLeague: false,
          tiers: [],
          includeLeaguesWithoutTier: false,
          seasons: [],
          countries: [],
          nationalities: [],
          positions: [],
          positionDetails: [],
          feet: [],
          sourceNames: [],
          statuses: [],
          customBadgeIds: [],
        },
      }),
    );
  });

  it('stages, persists, cancels, and resets configurable columns with required actions', async () => {
    const { documentLoader, fixture, loader } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
    });
    const columnButton = await loader.getHarness(columnButtonHarness);
    expect(await (await columnButton.host()).getAttribute('aria-label')).toBe(
      'Choose columns, 5 hidden',
    );

    await columnButton.click();
    await fixture.whenStable();
    const drawer = await documentLoader.getHarness(MatDialogHarness);
    expect(await drawer.getAriaLabelledby()).toBe('entity-column-title');
    const name = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Name' }));
    const created = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Created' }));
    const season = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Season' }));
    const actions = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Actions' }));
    expect(await name.isChecked()).toBe(true);
    expect(await name.isDisabled()).toBe(true);
    expect(await created.isChecked()).toBe(false);
    expect(await season.isChecked()).toBe(false);
    expect(await actions.isChecked()).toBe(true);
    expect(await actions.isDisabled()).toBe(true);
    await created.check();
    const stagedNameHandle = await documentLoader.getHarness(
      MatButtonHarness.with({ selector: 'button[aria-label="Reorder Name column"]' }),
    );
    await (await stagedNameHandle.host()).sendKeys(TestKey.DOWN_ARROW, TestKey.DOWN_ARROW);
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
    await fixture.whenStable();
    await vi.waitFor(async () =>
      expect(await documentLoader.getAllHarnesses(MatDialogHarness)).toHaveLength(0),
    );

    let header = (
      await loader.getHarness(MatTableHarness).then((table) => table.getHeaderRows())
    )[0];
    expect(await header.getCellTextByIndex()).toEqual([
      '',
      'Name',
      'Source',
      'Country',
      'Tier',
      'Teams',
      'Source page',
      'Actions',
    ]);

    await columnButton.click();
    await (await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Created' }))).check();
    await (await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Season' }))).check();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem(entityColumnPreferenceKey('leagues')) ?? '{}',
      ) as { visible?: string[] };
      expect(stored.visible).toContain('createdAt');
    });

    header = (await loader.getHarness(MatTableHarness).then((table) => table.getHeaderRows()))[0];
    expect(await header.getCellTextByIndex()).toContain('Created');
    expect(await header.getCellTextByIndex()).toContain('Actions');
    expect(
      JSON.parse(
        window.localStorage.getItem(entityColumnPreferenceKey('leagues')) ?? '',
      ) as unknown,
    ).toEqual({
      version: 2,
      order: [
        'name',
        'badge',
        'sourceName',
        'leagueCountry',
        'tier',
        'sourceId',
        'season',
        'teamCount',
        'sourceUrl',
        'createdAt',
        'updatedAt',
        'actions',
      ],
      visible: [
        'name',
        'sourceName',
        'leagueCountry',
        'tier',
        'season',
        'teamCount',
        'sourceUrl',
        'createdAt',
        'actions',
      ],
    });

    await columnButton.click();
    const resetNameHandle = await documentLoader.getHarness(
      MatButtonHarness.with({ selector: 'button[aria-label="Reorder Name column"]' }),
    );
    await (await resetNameHandle.host()).sendKeys(TestKey.DOWN_ARROW, TestKey.DOWN_ARROW);
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Reset to defaults' }))
    ).click();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(
        JSON.parse(window.localStorage.getItem(entityColumnPreferenceKey('leagues')) ?? ''),
      ).toEqual({
        version: 2,
        order: [
          'name',
          'badge',
          'sourceName',
          'leagueCountry',
          'tier',
          'sourceId',
          'season',
          'teamCount',
          'sourceUrl',
          'createdAt',
          'updatedAt',
          'actions',
        ],
        visible: [
          'name',
          'sourceName',
          'leagueCountry',
          'tier',
          'teamCount',
          'sourceUrl',
          'actions',
        ],
      }),
    );
    header = (await loader.getHarness(MatTableHarness).then((table) => table.getHeaderRows()))[0];
    expect(await header.getCellTextByIndex()).toContain('Actions');
    expect(await header.getCellTextByIndex()).not.toContain('Created');
    expect(await header.getCellTextByIndex()).not.toContain('Season');
  });

  it('reorders hidden columns by pointer drop and retains their position when enabled', async () => {
    const { documentLoader, fixture, loader } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
    });
    const columnButton = await loader.getHarness(columnButtonHarness);
    await columnButton.click();
    await fixture.whenStable();

    const dropList = document.querySelector<HTMLElement>(
      'app-entity-column-editor div[role="list"]',
    );
    if (!dropList) throw new Error('Column drop list was not created.');
    const debugElement = getDebugNode(dropList) as DebugElement | null;
    if (!debugElement) throw new Error('Column drop list debug element was not created.');
    debugElement.triggerEventHandler('cdkDropListDropped', {
      previousIndex: 5,
      currentIndex: 8,
    });
    await fixture.whenStable();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(window.localStorage.getItem(entityColumnPreferenceKey('leagues'))).not.toBeNull(),
    );

    expect(
      JSON.parse(window.localStorage.getItem(entityColumnPreferenceKey('leagues')) ?? ''),
    ).toMatchObject({
      order: [
        'name',
        'badge',
        'sourceName',
        'leagueCountry',
        'tier',
        'season',
        'teamCount',
        'sourceUrl',
        'sourceId',
        'createdAt',
        'updatedAt',
        'actions',
      ],
    });

    await columnButton.click();
    await (
      await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Source ID' }))
    ).check();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem(entityColumnPreferenceKey('leagues')) ?? '{}',
      ) as { visible?: string[] };
      expect(stored.visible).toContain('sourceId');
    });

    const header = (await (await loader.getHarness(MatTableHarness)).getHeaderRows())[0];
    expect(await header.getCellTextByIndex()).toEqual([
      '',
      'Name',
      'Source',
      'Country',
      'Tier',
      'Teams',
      'Source page',
      'Source ID',
      'Actions',
    ]);
  });

  it('moves required columns with the keyboard without reloading table data', async () => {
    const { api, documentLoader, fixture, loader } = await createPage({
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
    });
    const callsBeforeReordering = api.listEntities.mock.calls.length;
    await (await loader.getHarness(columnButtonHarness)).click();
    await fixture.whenStable();
    const nameHandle = await documentLoader.getHarness(
      MatButtonHarness.with({ selector: 'button[aria-label="Reorder Name column"]' }),
    );
    const handleElement = await nameHandle.host();
    await handleElement.sendKeys(TestKey.DOWN_ARROW, TestKey.DOWN_ARROW);
    await fixture.whenStable();
    expect(
      document.querySelector('app-entity-column-editor [aria-live="polite"]')?.textContent,
    ).toContain('Name moved to position 3 of 12.');
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem(entityColumnPreferenceKey('leagues')) ?? '{}',
      ) as { order?: string[] };
      expect(stored.order?.indexOf('name')).toBe(2);
    });

    const header = (await (await loader.getHarness(MatTableHarness)).getHeaderRows())[0];
    expect(await header.getCellTextByIndex()).toEqual([
      '',
      'Source',
      'Name',
      'Country',
      'Tier',
      'Teams',
      'Source page',
      'Actions',
    ]);
    expect(api.listEntities).toHaveBeenCalledTimes(callsBeforeReordering);
  });

  it('shows player timestamps and resets hidden active sorting and pagination', async () => {
    const player: Player = {
      id: 'player-id',
      projectId: 'project-id',
      teamId: 'team-id',
      sourceName: 'transfermarkt',
      sourceId: 'player-1',
      name: 'Player One',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-02T10:00:00.000Z',
    };
    window.localStorage.setItem(
      entityColumnPreferenceKey('players'),
      JSON.stringify([
        'name',
        'sourceId',
        'countryName',
        'jerseyNumber',
        'position',
        'birthdate',
        'height',
        'foot',
        'joined',
        'contractExpires',
        'marketValue',
        'createdAt',
        'updatedAt',
      ]),
    );
    const { api, documentLoader, fixture, loader } = await createPage({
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
      total: 100,
    });
    const table = await loader.getHarness(MatTableHarness);
    const row = (await table.getRows())[0];
    const rowText = await row.getCellTextByColumnName();
    expect(rowText['sourceId']).toBe(player.sourceId);
    expect(rowText['positionDetail']).toBeUndefined();
    expect(rowText['createdAt']).toBe(formatUiTimestamp(player.createdAt));
    expect(rowText['updatedAt']).toBe(formatUiTimestamp(player.updatedAt));

    const sort = await loader.getHarness(MatSortHarness);
    const createdHeader = (await sort.getSortHeaders({ label: 'Created' }))[0];
    await createdHeader.click();
    await fixture.whenStable();
    await (await loader.getHarness(MatPaginatorHarness)).goToNextPage();
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      sort: 'createdAt',
      direction: 'asc',
      pageIndex: 1,
    });

    await (await loader.getHarness(columnButtonHarness)).click();
    await (
      await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Created' }))
    ).uncheck();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
        sort: 'name',
        direction: 'asc',
        pageIndex: 0,
      }),
    );
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      sort: 'name',
      direction: 'asc',
      pageIndex: 0,
    });
  });
});
