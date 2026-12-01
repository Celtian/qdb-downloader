import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatSortHarness } from '@angular/material/sort/testing';
import { MatTableHarness } from '@angular/material/table/testing';

import axe from 'axe-core';

import { ENTITY_STATUS_SETTINGS_STORAGE_KEY } from '../../../core/entity-status-settings.service';
import { entityColumnPreferenceKey } from './entity-column-preferences';
import {
  columnButtonHarness,
  createPage,
  leagueRecord,
  playerRecord,
  selectAllCheckboxHarness,
  teamRecord,
} from './entity-table-page.testing';

describe('EntityTablePage — entity-table-page.badges', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('assigns a global custom badge from a row action and filters by it', async () => {
    const badge = {
      id: 'badge-review',
      name: 'Review',
      description: 'Needs manual review',
      color: 'purple' as const,
    };
    const player = playerRecord('player-a', 'Ada Striker');
    const { api, documentLoader, fixture, loader, router } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
        customBadges: [badge],
      },
      rows: [player],
      rowsAfterUpdate: [{ ...player, customBadges: [badge] }],
    });

    const menu = await loader.getHarness(MatMenuHarness.with({ triggerIconName: 'more_vert' }));
    await menu.open();
    await menu.clickItem({ text: /Manage badges$/ });
    await documentLoader.getHarness(MatDialogHarness);
    const badgeCheckbox = await documentLoader.getHarness(
      MatCheckboxHarness.with({ label: /Review/ }),
    );
    await badgeCheckbox.check();
    await fixture.whenStable();
    const applyBadges = await documentLoader.getHarness(
      MatButtonHarness.with({ text: 'Apply badges' }),
    );
    expect(await applyBadges.isDisabled()).toBe(false);
    await applyBadges.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(api.updateEntityCustomBadges).toHaveBeenCalledOnce());

    expect(api.updateEntityCustomBadges).toHaveBeenCalledWith({
      projectId: 'project-id',
      entity: 'players',
      ids: ['player-a'],
      addBadgeIds: ['badge-review'],
      removeBadgeIds: [],
    });
    expect(await documentLoader.getAllHarnesses(MatDialogHarness)).toHaveLength(0);

    await (await loader.getHarness(MatButtonHarness.with({ text: /Filters/ }))).click();
    const badges = await documentLoader.getHarness(
      MatSelectHarness.with({ selector: '[aria-label="Filter players by badges"]' }),
    );
    await badges.open();
    await badges.clickOptions({ text: /Review/ });
    await fixture.whenStable();
    expect(await badges.getValueText()).toContain('Review');
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalled());

    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: expect.objectContaining({ badge: ['badge-review'] }),
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      statuses: [],
      customBadgeIds: ['badge-review'],
    });
  });

  it.each([
    {
      entity: 'leagues' as const,
      options: { entity: 'leagues' as const, countries: [], seasons: [] },
      row: leagueRecord('league-status', 'Status League'),
    },
    {
      entity: 'teams' as const,
      options: {
        entity: 'teams' as const,
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      row: teamRecord('team-status', 'Status Team', 20),
    },
    {
      entity: 'players' as const,
      options: {
        entity: 'players' as const,
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
      row: playerRecord('player-status', 'Status Player'),
    },
  ])(
    'renders derived statuses and an empty marker in the $entity badge column',
    async ({ entity, options, row }) => {
      window.localStorage.setItem(
        entityColumnPreferenceKey(entity),
        JSON.stringify({
          version: 2,
          order: ['name', 'badge', 'actions'],
          visible: ['name', 'badge', 'actions'],
        }),
      );
      const recentCreatedAt = new Date().toISOString();
      const { api, fixture, loader } = await createPage({
        entity,
        options,
        referenceDate: '2020-07-24',
        rows: [
          {
            ...row,
            createdAt: recentCreatedAt,
            updatedAt: '2020-01-24T23:59:59.999Z',
            customBadges: [
              {
                id: 'badge-review',
                name: 'Review',
                description: 'Needs manual review',
                color: 'purple',
              },
            ],
          },
          {
            ...row,
            id: `${row.id}-plain`,
            name: `${row.name} Plain`,
            createdAt: '2020-01-01T00:00:00.000Z',
            updatedAt: '2020-01-25T00:00:00.000Z',
          },
        ],
      });
      const table = await loader.getHarness(MatTableHarness);
      const rows = await table.getRows();

      expect((await rows[0].getCellTextByColumnName())['badge'].replace(/\s+/g, ' ').trim()).toBe(
        'New Old Review',
      );
      expect((await rows[1].getCellTextByColumnName())['badge']).toBe('—');
      expect(
        Array.from(
          (fixture.nativeElement as HTMLElement).querySelectorAll(
            '.mat-column-badge app-entity-status-badge span',
          ),
          (badge) => badge.textContent.trim(),
        ),
      ).toEqual(['New', 'Old']);
      expect(
        (fixture.nativeElement as HTMLElement)
          .querySelector('.mat-column-badge app-custom-badge span')
          ?.getAttribute('title'),
      ).toBe('Needs manual review');
      expect(api.getProjectSummary).toHaveBeenCalledWith('project-id');
      if (entity === 'teams') {
        expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);
      }
    },
  );

  it('uses the global badge ages for finder requests and displayed statuses', async () => {
    window.localStorage.setItem(
      ENTITY_STATUS_SETTINGS_STORAGE_KEY,
      JSON.stringify({ newDays: 10, oldMonths: 2 }),
    );
    window.localStorage.setItem(
      entityColumnPreferenceKey('teams'),
      JSON.stringify({
        version: 2,
        order: ['name', 'badge', 'actions'],
        visible: ['name', 'badge', 'actions'],
      }),
    );
    const createdAt = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    const { api, loader } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      referenceDate: '2020-07-24',
      rows: [
        {
          ...teamRecord('configured-status', 'Configured status', 1),
          createdAt,
          updatedAt: '2020-05-24T23:59:59.999Z',
        },
      ],
    });

    const rows = await (await loader.getHarness(MatTableHarness)).getRows();
    expect((await rows[0].getCellTextByColumnName())['badge'].replace(/\s+/g, ' ').trim()).toBe(
      'New Old',
    );
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      statusSettings: { newDays: 10, oldMonths: 2 },
    });
  });

  it('keeps the Badge column configurable and non-sortable', async () => {
    const { api, documentLoader, fixture, loader } = await createPage({
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      rows: [teamRecord('team-id', 'Team', 20)],
    });
    await (await loader.getHarness(columnButtonHarness)).click();
    const badgeColumn = await documentLoader.getHarness(
      MatCheckboxHarness.with({ label: 'Badge' }),
    );
    expect(await badgeColumn.isChecked()).toBe(false);
    expect(await badgeColumn.isDisabled()).toBe(false);
    await badgeColumn.check();
    await fixture.whenStable();
    expect(await badgeColumn.isChecked()).toBe(true);
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem(entityColumnPreferenceKey('teams')) ?? '{}',
      ) as { visible?: string[] };
      expect(stored.visible).toContain('badge');
    });

    const header = (await (await loader.getHarness(MatTableHarness)).getHeaderRows())[0];
    expect(await header.getCellTextByIndex()).toContain('Badge');
    const sort = await loader.getHarness(MatSortHarness);
    const badgeHeader = (await sort.getSortHeaders({ label: 'Badge' }))[0];
    const callsBeforeClick = api.listEntities.mock.calls.length;

    expect(await badgeHeader.isDisabled()).toBe(true);
    await badgeHeader.click();
    await fixture.whenStable();
    expect(api.listEntities).toHaveBeenCalledTimes(callsBeforeClick);
  });

  it('preserves mixed custom badge assignments until a bulk tri-state choice changes them', async () => {
    const badge = {
      id: 'badge-review',
      name: 'Review',
      description: 'Needs manual review',
      color: 'purple' as const,
    };
    const { api, documentLoader, fixture, loader } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
        customBadges: [badge],
      },
      rows: [
        { ...playerRecord('player-a', 'Ada Striker'), customBadges: [badge] },
        playerRecord('player-b', 'Bea Keeper'),
      ],
    });
    await (await loader.getHarness(selectAllCheckboxHarness)).check();
    await fixture.whenStable();
    await (await loader.getHarness(MatButtonHarness.with({ text: /Manage badges$/ }))).click();
    const badgeCheckbox = await documentLoader.getHarness(
      MatCheckboxHarness.with({ label: /Review/ }),
    );
    expect(await badgeCheckbox.isIndeterminate()).toBe(true);

    await badgeCheckbox.check();
    await fixture.whenStable();
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply badges' }))
    ).click();
    await vi.waitFor(() => expect(api.updateEntityCustomBadges).toHaveBeenCalledOnce());
    expect(api.updateEntityCustomBadges).toHaveBeenCalledWith({
      projectId: 'project-id',
      entity: 'players',
      ids: ['player-a', 'player-b'],
      addBadgeIds: ['badge-review'],
      removeBadgeIds: [],
    });
  });
});
