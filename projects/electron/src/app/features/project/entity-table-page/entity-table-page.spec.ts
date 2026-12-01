import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatSortHarness } from '@angular/material/sort/testing';
import { MatTableHarness } from '@angular/material/table/testing';

import type { EntityFilterOptions, EntityKind, Player } from '../../../../../shared/contracts';
import { entityColumnPreferenceKey } from './entity-column-preferences';
import {
  columnButtonHarness,
  createPage,
  playerRecord,
  teamRecord,
} from './entity-table-page.testing';

describe('EntityTablePage — entity-table-page', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it.each<{ entity: EntityKind; options: EntityFilterOptions; hiddenColumns: number }>([
    {
      entity: 'leagues',
      options: { entity: 'leagues', countries: [], seasons: [] },
      hiddenColumns: 5,
    },
    {
      entity: 'teams',
      options: {
        entity: 'teams',
        leagues: [],
        hasTeamsWithoutLeague: false,
        countries: [],
        seasons: [],
      },
      hiddenColumns: 6,
    },
    {
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
      hiddenColumns: 7,
    },
  ])(
    'hides optional columns by default in the $entity table',
    async ({ entity, options, hiddenColumns }) => {
      const { fixture, loader } = await createPage({ entity, options });
      const table = await loader.getHarness(MatTableHarness);
      const headers = await table.getHeaderRows();

      expect(
        (fixture.nativeElement as HTMLElement).querySelector('app-page-header p')?.textContent,
      ).toContain('Source data');
      expect(
        (fixture.nativeElement as HTMLElement).querySelector('app-page-header p:last-of-type')
          ?.textContent,
      ).toContain(`Search and browse imported provider ${entity}`);
      expect(await headers[0]?.getCellTextByIndex()).not.toContain('Source ID');
      expect(await headers[0]?.getCellTextByIndex()).not.toContain('Created');
      const headerCells = await headers[0]?.getCellTextByIndex();
      expect(headerCells).not.toContain('Badge');
      expect(headerCells).not.toContain('Updated');
      expect(
        await (
          await loader.getHarness(columnButtonHarness)
        )
          .host()
          .then((host) => host.getAttribute('aria-label')),
      ).toBe(`Choose columns, ${hiddenColumns} hidden`);
      if (entity !== 'leagues') expect(headerCells).not.toContain('League');
      if (entity !== 'players') expect(headerCells).not.toContain('Season');
      if (entity === 'players') {
        expect(headerCells).toContain('Position detail');
        expect(headerCells).not.toContain('Team');
        expect(headerCells).not.toContain('Weight');
      }
    },
  );

  it('renders source player names with the same emphasis as combined player names', async () => {
    const { fixture } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
      rows: [playerRecord('player-a', 'Ada Striker')],
    });
    const name = (fixture.nativeElement as HTMLElement).querySelector(
      'tbody .mat-column-name strong',
    );

    expect(name?.textContent).toContain('Ada Striker');
  });

  it.each([
    {
      entity: 'teams' as const,
      options: {
        entity: 'teams' as const,
        leagues: [{ id: 'league-id', name: 'Alpha League' }],
        hasTeamsWithoutLeague: true,
        countries: [],
        seasons: [],
      },
      rows: [
        {
          ...teamRecord('team-with-league', 'Alpha FC', 20),
          leagueId: 'league-id',
          leagueName: 'Alpha League',
        },
        teamRecord('team-without-league', 'Independent FC', 18),
      ],
    },
    {
      entity: 'players' as const,
      options: {
        entity: 'players' as const,
        teams: [{ id: 'team-id', name: 'Alpha FC' }],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
      rows: [
        {
          id: 'player-with-league',
          projectId: 'project-id',
          teamId: 'team-id',
          teamName: 'Alpha FC',
          leagueName: 'Alpha League',
          sourceName: 'transfermarkt' as const,
          sourceId: 'player-with-league',
          name: 'Player One',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'player-without-league',
          projectId: 'project-id',
          teamId: 'independent-team',
          teamName: 'Independent FC',
          sourceName: 'transfermarkt' as const,
          sourceId: 'player-without-league',
          name: 'Player Two',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  ])(
    'offers League as a hidden, persisted, sortable $entity column',
    async ({ entity, options, rows }) => {
      const { api, documentLoader, fixture, loader } = await createPage({
        entity,
        options,
        rows,
      });

      await (await loader.getHarness(columnButtonHarness)).click();
      const leagueColumn = await documentLoader.getHarness(
        MatCheckboxHarness.with({ label: 'League' }),
      );
      expect(await leagueColumn.isChecked()).toBe(false);
      await leagueColumn.check();
      await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
      await fixture.whenStable();

      await vi.waitFor(() => {
        const stored = JSON.parse(
          window.localStorage.getItem(entityColumnPreferenceKey(entity)) ?? '{}',
        ) as { visible?: string[] };
        expect(stored.visible).toContain('leagueName');
      });
      const table = await loader.getHarness(MatTableHarness);
      const header = (await table.getHeaderRows())[0];
      expect(await header.getCellTextByIndex()).toContain('League');
      const tableRows = await table.getRows();
      const firstRow = tableRows[0];
      const secondRow = tableRows[1];
      expect((await firstRow.getCellTextByColumnName())['leagueName']).toBe('Alpha League');
      expect((await secondRow.getCellTextByColumnName())['leagueName']).toBe('—');

      const sort = await loader.getHarness(MatSortHarness);
      await (await sort.getSortHeaders({ label: 'League' }))[0]?.click();
      await fixture.whenStable();
      expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
        sort: 'leagueName',
        direction: 'asc',
      });
    },
  );

  it('offers the owning team as a hidden player column and sorts it when displayed', async () => {
    const player: Player = {
      id: 'player-id',
      projectId: 'project-id',
      teamId: 'team-id',
      teamName: 'Alpha FC',
      sourceName: 'transfermarkt',
      sourceId: 'player-id',
      name: 'Player One',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const { api, documentLoader, fixture, loader } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [{ id: 'team-id', name: 'Alpha FC' }],
        nationalities: [],
        positions: [],
        positionDetails: [],
        feet: [],
      },
      rows: [player],
    });

    await (await loader.getHarness(columnButtonHarness)).click();
    const teamColumn = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Team' }));
    expect(await teamColumn.isChecked()).toBe(false);
    await teamColumn.check();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem(entityColumnPreferenceKey('players')) ?? '{}',
      ) as { visible?: string[] };
      expect(stored.visible).toContain('teamName');
    });

    const table = await loader.getHarness(MatTableHarness);
    const header = (await table.getHeaderRows())[0];
    expect(await header.getCellTextByIndex()).toContain('Team');
    const firstRow = (await table.getRows())[0];
    expect((await firstRow.getCellTextByColumnName())['teamName']).toBe('Alpha FC');

    const sort = await loader.getHarness(MatSortHarness);
    const teamSortHeader = (await sort.getSortHeaders({ label: 'Team' }))[0];
    await teamSortHeader.click();
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      sort: 'teamName',
      direction: 'asc',
    });
  });

  it('offers Weight as a hidden player column, formats kilograms, and sorts it when displayed', async () => {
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
      rows: [
        { ...playerRecord('weighted-player', 'Weighted Player'), weight: 82 },
        playerRecord('unknown-weight', 'Unknown Weight'),
      ],
    });

    const table = await loader.getHarness(MatTableHarness);
    expect(await (await table.getHeaderRows())[0].getCellTextByIndex()).not.toContain('Weight');

    await (await loader.getHarness(columnButtonHarness)).click();
    const weightColumn = await documentLoader.getHarness(
      MatCheckboxHarness.with({ label: 'Weight' }),
    );
    expect(await weightColumn.isChecked()).toBe(false);
    await weightColumn.check();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();

    await vi.waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem(entityColumnPreferenceKey('players')) ?? '{}',
      ) as { visible?: string[] };
      expect(stored.visible).toContain('weight');
    });
    const rows = await table.getRows();
    expect((await rows[0].getCellTextByColumnName())['weight']).toBe('82 kg');
    expect((await rows[1].getCellTextByColumnName())['weight']).toBe('—');

    const sort = await loader.getHarness(MatSortHarness);
    await (await sort.getSortHeaders({ label: 'Weight' }))[0]?.click();
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      sort: 'weight',
      direction: 'asc',
    });
  });

  it('renders and sorts the detailed player position as a raw code', async () => {
    const player: Player = {
      id: 'player-id',
      projectId: 'project-id',
      teamId: 'team-id',
      sourceName: 'transfermarkt',
      sourceId: 'striker-id',
      name: 'Striker',
      positionDetail: 'ST',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const { api, fixture, loader } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: [],
        positions: [],
        positionDetails: ['ST'],
        feet: [],
      },
      rows: [player],
    });
    const row = (await (await loader.getHarness(MatTableHarness)).getRows())[0];
    expect((await row.getCellTextByColumnName())['positionDetail']).toBe('ST');
    const detailBadge = (fixture.nativeElement as HTMLElement).querySelector(
      'app-position-detail-badge abbr',
    );
    expect(detailBadge?.classList).toContain('bg-position-attacker');

    const sort = await loader.getHarness(MatSortHarness);
    await (await sort.getSortHeaders({ label: 'Position detail' }))[0]?.click();
    await fixture.whenStable();
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      sort: 'positionDetail',
      direction: 'asc',
    });
  });
});
