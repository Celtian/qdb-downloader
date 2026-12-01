import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatChipGridHarness } from '@angular/material/chips/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';

import { provideNullable } from 'ngx-nullable';
import { of } from 'rxjs';

import type { EntityFilterOptions, PageRequest } from '../../../../../shared/contracts';
import { DesktopApi } from '../../../core/desktop-api';
import { EntityTablePage } from './entity-table-page';
import {
  createPage,
  filterButtonHarness,
  projectSummary,
} from './entity-table-page.filters.testing';

describe('EntityTablePage — entity-table-page.player-filters', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('searches, selects, removes, and applies multiple team and nationality filters', async () => {
    const { api, documentLoader, fixture, loader, router } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [
          { id: 'team-a', name: 'Alpha FC' },
          { id: 'team-b', name: 'Beta FC' },
          { id: 'team-c', name: 'Gamma FC' },
        ],
        nationalities: [
          { name: 'Guinea', code: 'GN' },
          { name: 'Senegal', code: 'SN' },
          { name: 'Spain', code: 'ES' },
        ],
        positions: [],
        positionDetails: [],
        feet: [],
      },
    });
    const filterButton = await loader.getHarness(filterButtonHarness);
    await filterButton.click();

    const teamAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter players by teams"]',
      }),
    );
    await teamAutocomplete.enterText('ALP');
    expect(await teamAutocomplete.getOptions({ text: 'Alpha FC' })).toHaveLength(1);
    expect(await teamAutocomplete.getOptions({ text: 'Beta FC' })).toHaveLength(0);
    await teamAutocomplete.selectOption({ text: 'Alpha FC' });
    await teamAutocomplete.enterText('beta');
    await teamAutocomplete.selectOption({ text: 'Beta FC' });
    expect(await teamAutocomplete.getValue()).toBe('');
    await teamAutocomplete.enterText('BETA');
    expect(await teamAutocomplete.getOptions({ text: 'Beta FC' })).toHaveLength(0);
    expect(await teamAutocomplete.getOptions({ text: 'No matching teams' })).toHaveLength(1);
    await teamAutocomplete.blur();

    const teamGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({ selector: '[aria-label="Selected teams"]' }),
    );
    const selectedTeams = await teamGrid.getRows();
    expect(await Promise.all(selectedTeams.map((row) => row.getText()))).toEqual([
      'Alpha FC',
      'Beta FC',
    ]);
    await selectedTeams[0]?.remove();

    const nationalityAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter players by nationalities"]',
      }),
    );
    await nationalityAutocomplete.enterText('gui');
    await nationalityAutocomplete.selectOption({ text: 'Guinea' });
    await nationalityAutocomplete.enterText('SEN');
    await nationalityAutocomplete.selectOption({ text: 'Senegal' });
    const nationalityGrid = await documentLoader.getHarness(
      MatChipGridHarness.with({
        selector: '[aria-label="Selected nationalities"]',
      }),
    );
    const selectedNationalities = await nationalityGrid.getRows();
    expect(await Promise.all(selectedNationalities.map((row) => row.getText()))).toEqual([
      'Guinea',
      'Senegal',
    ]);
    await selectedNationalities[0]?.remove();

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(router.navigate).toHaveBeenCalledOnce());
    expect(router.navigate).toHaveBeenLastCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {
        leagueId: null,
        noLeague: null,
        noTier: null,
        tier: null,
        teamId: ['team-b'],
        season: null,
        country: null,
        nationality: ['Senegal'],
        position: null,
        positionDetail: null,
        foot: null,
        badge: null,
        sourceName: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    expect(api.listEntities.mock.calls.map(([request]) => request).at(-1)).toMatchObject({
      teamId: 'team-b',
      teamIds: ['team-b'],
      nationalities: ['Senegal'],
    });

    await filterButton.click();
    const reopenedTeamAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter players by teams"]',
      }),
    );
    const reopenedNationalityAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter players by nationalities"]',
      }),
    );
    await reopenedTeamAutocomplete.enterText('gam');
    await reopenedNationalityAutocomplete.enterText('spa');
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Clear all' }))).click();
    expect(await reopenedTeamAutocomplete.getValue()).toBe('');
    expect(await reopenedNationalityAutocomplete.getValue()).toBe('');
  });

  it('keeps legacy string nationality options visible', async () => {
    const { documentLoader, loader } = await createPage({
      entity: 'players',
      options: {
        entity: 'players',
        teams: [],
        nationalities: ['Guinea', 'Senegal'],
        positions: [],
        positionDetails: [],
        feet: [],
      } as unknown as EntityFilterOptions,
    });
    await (await loader.getHarness(filterButtonHarness)).click();
    const nationalityAutocomplete = await documentLoader.getHarness(
      MatAutocompleteHarness.with({
        selector: 'input[aria-label="Filter players by nationalities"]',
      }),
    );
    await nationalityAutocomplete.focus();
    expect(await nationalityAutocomplete.getOptions({ text: 'Guinea' })).toHaveLength(1);
    expect(await nationalityAutocomplete.getOptions({ text: 'Senegal' })).toHaveLength(1);
  });

  it('keeps the table available and retries filter-option loading errors', async () => {
    const api = {
      getProjectSummary: vi.fn(() =>
        Promise.resolve({ ok: true as const, value: projectSummary() }),
      ),
      listEntities: vi.fn((request: PageRequest) =>
        Promise.resolve({
          ok: true as const,
          value: { rows: [], total: 0, pageIndex: request.pageIndex, pageSize: request.pageSize },
        }),
      ),
      listEntityFilterOptions: vi
        .fn()
        .mockResolvedValueOnce({
          ok: false as const,
          error: { code: 'DATABASE' as const, message: 'Options unavailable' },
        })
        .mockResolvedValueOnce({
          ok: true as const,
          value: { entity: 'leagues' as const, countries: [], seasons: ['2026'] },
        }),
    };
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
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntityTablePage);
    await fixture.whenStable();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const documentLoader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    await (await loader.getHarness(filterButtonHarness)).click();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    expect(overlay?.querySelector('[role="alert"]')?.textContent).toContain(
      'Filters could not be loaded: Options unavailable',
    );
    expect(element.textContent).toContain('0 records');

    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Retry' }))).click();
    await fixture.whenStable();
    expect(api.listEntityFilterOptions).toHaveBeenCalledTimes(2);
    expect(overlay?.querySelector('[role="alert"]')).toBeNull();
    const select = await documentLoader.getHarness(MatSelectHarness);
    expect(await select.isDisabled()).toBe(false);
  });
});
