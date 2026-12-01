import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { expect, vi } from 'vitest';

import type {
  CombineTeamCandidate,
  League,
  PlayerMatchGroup,
  PlayerSourceRecord,
  SourceName,
  TeamCombinationPreview,
} from '../../../../../shared/contracts';
import { DesktopApi } from '../../../core/desktop-api';
import { ConfettiService } from '../../../shared/confetti/confetti.service';
import { CombinedTeamImportPage } from './combined-team-import-page';

@Component({ template: '' })
class EmptyTestPage {
  readonly destination = 'combined teams';
}

export const candidate = (
  id: string,
  sourceName: SourceName,
  name: string,
  overrides: Partial<CombineTeamCandidate> = {},
): CombineTeamCandidate => ({
  ...sourceRecord(id, sourceName, name),
  ...overrides,
});

export const league = (
  id: string,
  sourceName: SourceName,
  name: string,
  overrides: Partial<League> = {},
): League => ({
  ...sourceRecord(id, sourceName, name),
  ...overrides,
});

export const player = (
  id: string,
  name: string,
  team: CombineTeamCandidate,
  overrides: Partial<PlayerSourceRecord> = {},
): PlayerSourceRecord => ({
  id,
  sourceName: team.sourceName,
  sourceId: id,
  teamId: team.id,
  teamName: team.name,
  name,
  birthdate: '2000-01-01',
  ...overrides,
});

export const dropPlayer = async (
  fixture: ComponentFixture<CombinedTeamImportPage>,
  groupId: string | undefined,
  sourceName: SourceName,
  data: {
    groupId: string;
    playerId: string;
    sourceName: SourceName;
    canSeparate: boolean;
  },
): Promise<void> => {
  const selector = groupId
    ? `[data-cell-group-id="${groupId}"][data-source-name="${sourceName}"]`
    : `[data-new-row="true"][data-source-name="${sourceName}"]`;
  const cell = fixture.debugElement.query(By.css(selector));
  expect(cell).not.toBeNull();
  cell.triggerEventHandler('cdkDropListDropped', {
    item: { data },
    container: { data: { groupId, sourceName, newRow: !groupId } },
  });
  await fixture.whenStable();
};

export const playersInRow = (element: HTMLElement, groupId: string): string[] =>
  [
    ...(element
      .querySelector(`[data-group-id="${groupId}"]`)
      ?.querySelectorAll('[data-player-id]') ?? []),
  ].map((tile) => (tile as HTMLElement).dataset['playerId'] ?? '');

export const readMatchGroups = (fixture: ComponentFixture<CombinedTeamImportPage>) =>
  (
    fixture.componentInstance as unknown as {
      matchGroups: () => PlayerMatchGroup[];
    }
  ).matchGroups();

export const readPlayerResolutions = (fixture: ComponentFixture<CombinedTeamImportPage>) =>
  (
    fixture.componentInstance as unknown as {
      playerResolutions: () => Record<string, unknown>;
    }
  ).playerResolutions();

export const readSelectedPlayerGroupIds = (fixture: ComponentFixture<CombinedTeamImportPage>) =>
  (
    fixture.componentInstance as unknown as {
      selectedPlayerGroupIds: () => ReadonlySet<string>;
    }
  ).selectedPlayerGroupIds();

export const createPage = async (
  api: object,
  query: Record<string, string> = {},
  confetti = { celebrate: vi.fn() },
) => {
  await TestBed.configureTestingModule({
    imports: [CombinedTeamImportPage],
    providers: [
      provideRouter([{ path: 'projects/:projectId/combined/teams', component: EmptyTestPage }]),
      { provide: DesktopApi, useValue: api },
      { provide: ConfettiService, useValue: confetti },
      {
        provide: ActivatedRoute,
        useValue: {
          parent: { snapshot: { paramMap: convertToParamMap({ projectId: 'project' }) } },
          snapshot: { queryParamMap: convertToParamMap(query) },
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(CombinedTeamImportPage);
  await fixture.whenStable();
  return {
    fixture,
    element: fixture.nativeElement as HTMLElement,
    loader: TestbedHarnessEnvironment.loader(fixture),
  };
};

export const requiredElement = <T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
): T => {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error('Missing element: ' + selector);
  return element;
};

export const sourcePriority = (value: SourceName[]) =>
  vi.fn(() => Promise.resolve({ ok: true as const, value }));
export const emptyEntities = () =>
  vi.fn(() =>
    Promise.resolve({
      ok: true as const,
      value: { rows: [], total: 0, pageIndex: 0, pageSize: 100 },
    }),
  );
export const teamCandidates = (teams: CombineTeamCandidate[]) =>
  vi.fn((_projectId: string, _search: string, sourceName: SourceName) =>
    Promise.resolve({
      ok: true as const,
      value: teams.filter((team) => team.sourceName === sourceName),
    }),
  );
export const createPreviewApi = (preview: TeamCombinationPreview, priority: SourceName[]) => ({
  getSourcePriority: sourcePriority(priority),
  listCombineTeamCandidates: teamCandidates(preview.sourceTeams),
  listEntities: emptyEntities(),
  previewTeamCombination: vi.fn(() => Promise.resolve({ ok: true as const, value: preview })),
});

const sourceRecord = (id: string, sourceName: SourceName, name: string) => ({
  id,
  projectId: 'project',
  sourceName,
  sourceId: id,
  name,
  sourceUrl: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});
