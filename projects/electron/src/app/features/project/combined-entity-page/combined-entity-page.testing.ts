import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { vi } from 'vitest';

import type {
  CombinedEntity,
  CombinedEntityFilterOptions,
  CombinedEntityKind,
  CombinedLeague,
  CombinedPageRequest,
  CombinedPlayer,
  CombinedTeam,
} from '../../../../../shared/contracts';
import { DesktopApi } from '../../../core/desktop-api';
import { combinedEntityColumnPreferenceKey } from './combined-entity-column-preferences';
import { defaultCombinedColumnPreference } from './combined-entity-columns';
import { CombinedEntityPage } from './combined-entity-page';

export const timestamps = {
  createdAt: '2026-07-25T00:00:00.000Z',
  updatedAt: '2026-07-25T00:00:00.000Z',
};

export const combinedBadge = {
  id: 'combined-badge-review',
  name: 'Manual review',
  description: 'Needs manual canonical review',
  color: 'purple' as const,
};

export const league = (overrides: Partial<CombinedLeague> = {}): CombinedLeague => ({
  id: 'league-1',
  projectId: 'project-id',
  name: 'Premier League',
  teamCount: 20,
  sources: [],
  needsReview: false,
  ...timestamps,
  ...overrides,
});

export const team = (overrides: Partial<CombinedTeam> = {}): CombinedTeam => ({
  id: 'team-1',
  projectId: 'project-id',
  leagueId: 'league-1',
  leagueName: 'Premier League',
  name: 'Sparta Prague',
  sources: [],
  needsReview: false,
  ...timestamps,
  ...overrides,
});

export const player = (overrides: Partial<CombinedPlayer> = {}): CombinedPlayer => ({
  id: 'player-1',
  projectId: 'project-id',
  teamId: 'team-1',
  teamName: 'Sparta Prague',
  name: 'Adam Example',
  sources: [],
  needsReview: false,
  ...timestamps,
  ...overrides,
});

export const combinedFilterOptions = (entity: CombinedEntityKind): CombinedEntityFilterOptions =>
  entity === 'leagues'
    ? {
        entity,
        countries: [
          { name: 'Czechia', code: 'cz' },
          { name: 'England', code: 'gb-eng' },
        ],
        tiers: [1, 2],
        hasLeaguesWithoutTier: true,
        customBadges: [combinedBadge],
      }
    : entity === 'teams'
      ? {
          entity,
          leagues: [
            { id: 'league-1', name: 'Premier League' },
            { id: 'league-2', name: 'Czech First League' },
          ],
          hasTeamsWithoutLeague: true,
          countries: [
            { name: 'Czechia', code: 'cz' },
            { name: 'England', code: 'gb-eng' },
          ],
          customBadges: [combinedBadge],
        }
      : {
          entity,
          teams: [
            { id: 'team-1', name: 'Sparta Prague' },
            { id: 'team-2', name: 'Arsenal' },
          ],
          nationalities: [
            { name: 'Czechia', code: 'cz' },
            { name: 'Senegal', code: 'sn' },
          ],
          positions: ['DEFENDER', 'ATTACKER'],
          positionDetails: ['CB', 'ST'],
          feet: ['LEFT', 'RIGHT'],
          customBadges: [combinedBadge],
        };

export const queryString = (query: Record<string, string | readonly string[]>): string => {
  const parameters = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const item of typeof value === 'string' ? [value] : value) {
      parameters.append(name, item);
    }
  }
  const value = parameters.toString();
  return value ? `?${value}` : '';
};

export const showCombinedColumns = (
  entity: CombinedEntityKind,
  columns: readonly string[],
): void => {
  const defaults = defaultCombinedColumnPreference(entity);
  window.localStorage.setItem(
    combinedEntityColumnPreferenceKey(entity),
    JSON.stringify({
      ...defaults,
      visible: [...new Set([...defaults.visible, ...columns])],
    }),
  );
};

export const renderPage = async (
  entity: CombinedEntityKind,
  rows: CombinedEntity[],
  total = rows.length,
  loadError?: string,
  filterOptionsError?: string,
  initialQuery: Record<string, string | readonly string[]> = {},
) => {
  const api = {
    // Keep the request parameter so mock calls retain the API argument type.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    listCombinedEntities: vi.fn((request: CombinedPageRequest) => {
      if (loadError) {
        return Promise.resolve({
          ok: false as const,
          error: { code: 'DATABASE' as const, message: loadError },
        });
      }
      return Promise.resolve({
        ok: true as const,
        value: {
          rows,
          total,
          pageIndex: 0,
          pageSize: 25,
        },
      });
    }),
    listCombinedEntityFilterOptions: vi.fn(
      ({ entity: requestedEntity }: { entity: CombinedEntityKind }) =>
        filterOptionsError
          ? Promise.resolve({
              ok: false as const,
              error: { code: 'DATABASE' as const, message: filterOptionsError },
            })
          : Promise.resolve({
              ok: true as const,
              value: combinedFilterOptions(requestedEntity),
            }),
    ),
    deleteCombinedEntity: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        value: {},
      }),
    ),
    deleteCombinedLeagues: vi.fn(
      (): Promise<
        | { ok: true; value: Record<string, never> }
        | { ok: false; error: { code: 'DATABASE'; message: string } }
      > =>
        Promise.resolve({
          ok: true,
          value: {},
        }),
    ),
    deleteCombinedTeams: vi.fn(
      (): Promise<
        | { ok: true; value: Record<string, never> }
        | { ok: false; error: { code: 'DATABASE'; message: string } }
      > =>
        Promise.resolve({
          ok: true,
          value: {},
        }),
    ),
    deleteCombinedPlayers: vi.fn(
      (): Promise<
        | { ok: true; value: Record<string, never> }
        | { ok: false; error: { code: 'DATABASE'; message: string } }
      > =>
        Promise.resolve({
          ok: true,
          value: {},
        }),
    ),
    updateCombinedEntityCustomBadges: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        value: { updatedEntityCount: 1 },
      }),
    ),
  };
  const snackBar = { open: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [CombinedEntityPage],
    providers: [
      provideRouter([
        {
          path: 'projects/:projectId',
          children: (['leagues', 'teams', 'players'] as const).map((routeEntity) => ({
            path: `combined/${routeEntity}`,
            component: CombinedEntityPage,
            data: { entity: routeEntity },
          })),
        },
      ]),
      { provide: DesktopApi, useValue: api },
      { provide: MatSnackBar, useValue: snackBar },
    ],
  }).compileComponents();
  const harness = await RouterTestingHarness.create(
    `/projects/project-id/combined/${entity}${queryString(initialQuery)}`,
  );
  const fixture = harness.fixture;
  const router = TestBed.inject(Router);
  await fixture.whenStable();

  return {
    api,
    documentLoader: TestbedHarnessEnvironment.documentRootLoader(fixture),
    element: fixture.nativeElement as HTMLElement,
    fixture,
    harness,
    loader: TestbedHarnessEnvironment.loader(fixture),
    router,
    snackBar,
  };
};

export const selectedActions = 'aside[aria-label^="Selected project"]';

export const openFiltersButtonHarness = MatButtonHarness.with({
  selector: '[aria-label^="Open filters"]',
});

export const bulkDeleteButtonHarness = MatButtonHarness.with({
  selector: `${selectedActions} button`,
  text: /Delete$/,
});

export const bulkManageBadgesButtonHarness = MatButtonHarness.with({
  selector: `${selectedActions} button`,
  text: /Manage badges/,
});
