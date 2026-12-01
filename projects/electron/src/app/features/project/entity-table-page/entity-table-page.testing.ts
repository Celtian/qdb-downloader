import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';

import { provideNullable } from 'ngx-nullable';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';

import type {
  Entity,
  EntityFilterOptions,
  EntityKind,
  League,
  PageRequest,
  Player,
  ProjectSummary,
  Result,
  Team,
} from '../../../../../shared/contracts';
import { DesktopApi } from '../../../core/desktop-api';
import { EntityTablePage } from './entity-table-page';

export interface PageSetup {
  entity: EntityKind;
  options: EntityFilterOptions;
  referenceDate?: string;
  initialQuery?: Record<string, string | string[]>;
  rows?: Entity[];
  rowsAfterDelete?: Entity[];
  rowsAfterUpdate?: Entity[];
  total?: number;
  deleteLeagueResult?: Result<ProjectSummary>;
  deleteLeaguesResult?: Result<ProjectSummary>;
  deleteTeamResult?: Result<ProjectSummary>;
  deleteTeamsResult?: Result<ProjectSummary>;
  deletePlayerResult?: Result<ProjectSummary>;
  deletePlayersResult?: Result<ProjectSummary>;
  updateLeagueCountriesResult?: Result<ProjectSummary>;
  updateLeagueTiersResult?: Result<ProjectSummary>;
  updateTeamCountriesResult?: Result<ProjectSummary>;
}

export const projectSummary = (referenceDate = '2026-01-01'): ProjectSummary => ({
  id: 'project-id',
  name: 'Project',
  referenceDate,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-07-01T00:00:00.000Z',
  leagueCount: 1,
  teamCount: 0,
  playerCount: 0,
  sourceNames: [],
});

export const createPage = async ({
  entity,
  options,
  referenceDate = '2026-01-01',
  initialQuery = {},
  rows = [],
  rowsAfterDelete = rows,
  rowsAfterUpdate = rows,
  total = rows.length,
  deleteTeamResult = {
    ok: true,
    value: projectSummary(),
  },
  deleteLeagueResult = deleteTeamResult,
  deleteLeaguesResult = deleteLeagueResult,
  deleteTeamsResult = deleteTeamResult,
  deletePlayerResult = deleteTeamResult,
  deletePlayersResult = deletePlayerResult,
  updateLeagueCountriesResult = deleteTeamResult,
  updateLeagueTiersResult = deleteTeamResult,
  updateTeamCountriesResult = deleteTeamResult,
}: PageSetup) => {
  const queryParams = new BehaviorSubject(convertToParamMap(initialQuery));
  const currentQuery: Record<string, unknown> = { ...initialQuery };
  let entityDeleted = false;
  let entityUpdated = false;
  const api = {
    getProjectSummary: vi.fn(() =>
      Promise.resolve({ ok: true as const, value: projectSummary(referenceDate) }),
    ),
    listEntities: vi.fn((request: PageRequest) =>
      Promise.resolve({
        ok: true as const,
        value: {
          rows: entityDeleted ? rowsAfterDelete : entityUpdated ? rowsAfterUpdate : rows,
          total: entityDeleted ? rowsAfterDelete.length : total,
          pageIndex: request.pageIndex,
          pageSize: request.pageSize,
        },
      }),
    ),
    listEntityFilterOptions: vi.fn(() => Promise.resolve({ ok: true as const, value: options })),
    deleteLeague: vi.fn(() => {
      if (deleteLeagueResult.ok) entityDeleted = true;
      return Promise.resolve(deleteLeagueResult);
    }),
    deleteLeagues: vi.fn(() => {
      if (deleteLeaguesResult.ok) entityDeleted = true;
      return Promise.resolve(deleteLeaguesResult);
    }),
    updateLeagueCountries: vi.fn(() => {
      if (updateLeagueCountriesResult.ok) entityUpdated = true;
      return Promise.resolve(updateLeagueCountriesResult);
    }),
    updateLeagueTiers: vi.fn(() => {
      if (updateLeagueTiersResult.ok) entityUpdated = true;
      return Promise.resolve(updateLeagueTiersResult);
    }),
    deleteTeam: vi.fn(() => {
      if (deleteTeamResult.ok) entityDeleted = true;
      return Promise.resolve(deleteTeamResult);
    }),
    deleteTeams: vi.fn(() => {
      if (deleteTeamsResult.ok) entityDeleted = true;
      return Promise.resolve(deleteTeamsResult);
    }),
    updateTeamCountries: vi.fn(() => {
      if (updateTeamCountriesResult.ok) entityUpdated = true;
      return Promise.resolve(updateTeamCountriesResult);
    }),
    updateEntityCustomBadges: vi.fn(() => {
      entityUpdated = true;
      return Promise.resolve({
        ok: true as const,
        value: { updatedEntityCount: 1 },
      });
    }),
    deletePlayer: vi.fn(() => {
      if (deletePlayerResult.ok) entityDeleted = true;
      return Promise.resolve(deletePlayerResult);
    }),
    deletePlayers: vi.fn(() => {
      if (deletePlayersResult.ok) entityDeleted = true;
      return Promise.resolve(deletePlayersResult);
    }),
  };
  const snackBar = { open: vi.fn() };
  const router = {
    navigate: vi.fn(
      (
        _commands: unknown[],
        extras: { queryParams?: Record<string, unknown> },
      ): Promise<boolean> => {
        for (const [key, value] of Object.entries(extras.queryParams ?? {})) {
          if (value === null) Reflect.deleteProperty(currentQuery, key);
          else currentQuery[key] = value;
        }
        queryParams.next(convertToParamMap(currentQuery));
        return Promise.resolve(true);
      },
    ),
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
          snapshot: { data: { entity } },
          queryParamMap: queryParams.asObservable(),
        },
      },
      { provide: Router, useValue: router },
      { provide: MatSnackBar, useValue: snackBar },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(EntityTablePage);
  await fixture.whenStable();
  return {
    api,
    fixture,
    documentLoader: TestbedHarnessEnvironment.documentRootLoader(fixture),
    loader: TestbedHarnessEnvironment.loader(fixture),
    queryParams,
    router,
    snackBar,
  };
};

export const leagueRecord = (
  id: string,
  name: string,
  country?: { name: string; code2: string; code3: string },
): League => ({
  id,
  projectId: 'project-id',
  sourceName: 'transfermarkt',
  sourceId: id,
  name,
  countryName: country?.name,
  countryCode2: country?.code2,
  countryCode3: country?.code3,
  sourceUrl: `https://example.test/${id}`,
  teamCount: id === 'league-a' ? 20 : 16,
  playerCount: id === 'league-a' ? 500 : 300,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

export const teamRecord = (
  id: string,
  name: string,
  playerCount: number,
  country?: { name: string; code2: string; code3: string },
): Team => ({
  id,
  projectId: 'project-id',
  sourceName: 'transfermarkt',
  sourceId: id,
  name,
  countryName: country?.name,
  countryCode2: country?.code2,
  countryCode3: country?.code3,
  sourceUrl: `https://example.test/${id}`,
  playerCount,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

export const playerRecord = (id: string, name: string): Player => ({
  id,
  projectId: 'project-id',
  teamId: 'team-id',
  sourceName: 'transfermarkt',
  sourceId: id,
  name,
  sourceUrl: `https://example.test/${id}`,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

export const columnButtonHarness = MatButtonHarness.with({
  selector: '[aria-label^="Choose columns"]',
});

export const rowCheckboxHarness = MatCheckboxHarness.with({
  selector: 'td.mat-column-select mat-checkbox',
});

export const selectAllCheckboxHarness = MatCheckboxHarness.with({
  selector: 'th.mat-column-select mat-checkbox',
});

export const selectedActions = 'aside[aria-label^="Selected "]';
