import { type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';

import { vi } from 'vitest';

import type {
  CommitImportRequest,
  ExternalTeam,
  ImportPreview,
  MergeImportOptions,
  SourceName,
} from '../../../../../shared/contracts';
import { DesktopApi } from '../../../core/desktop-api';
import { ConfettiService } from '../../../shared/confetti/confetti.service';
import { ImportPage } from './import-page';

export const emptyPreview = (): ImportPreview => ({
  changes: {
    leagues: { added: 1, updated: 0, preserved: 0, deleted: 0 },
    teams: { added: 1, updated: 0, preserved: 0, moved: 0, detached: 0, deleted: 0 },
    players: {
      added: 1,
      updated: 0,
      preserved: 0,
      moved: 0,
      deduplicated: 0,
      deleted: 0,
    },
  },
  conflicts: {
    existingRecords: [],
    teamLeagueConflicts: [],
    playerTeamConflicts: [],
  },
});

export const route = (query: Record<string, string> = {}) => ({
  parent: { snapshot: { paramMap: convertToParamMap({ projectId: 'project-id' }) } },
  snapshot: { queryParamMap: convertToParamMap(query) },
});

export const selectedStepLabel = (element: HTMLElement): string =>
  element
    .querySelector<HTMLElement>('.mat-step-header[aria-selected="true"]')
    ?.textContent.trim() ?? '';

export interface TestImportPage {
  operation: WritableSignal<'merge' | 'synchronize'>;
  mode: WritableSignal<'league' | 'team'>;
  sourceName: WritableSignal<SourceName>;
  name: WritableSignal<string>;
  identifier: WritableSignal<string>;
  season: WritableSignal<string>;
  error: WritableSignal<string>;
  errorLocation: WritableSignal<'page' | 'target' | 'name' | 'identifier'>;
  teamSelection: { selected: ExternalTeam[] };
  mergeOptions: WritableSignal<MergeImportOptions>;
  preparedRequest: WritableSignal<CommitImportRequest | undefined>;
  jobId: WritableSignal<string>;
  changeOperation(operation: 'merge' | 'synchronize'): void;
  changeMode(mode: 'league' | 'team'): void;
  changeSource(sourceName: SourceName): void;
  setName(value: string): void;
  setIdentifier(value: string): void;
  setSeason(value: string): void;
  preview(): Promise<void>;
  loadSelectedSquads(): Promise<void>;
  togglePlayer(teamId: string, playerKey: string, selected: boolean): void;
  review(): Promise<void>;
  commit(): Promise<void>;
  cancel(): void;
}

export async function createPage(
  api: object,
  query: Record<string, string> = {},
): Promise<{
  fixture: ReturnType<typeof TestBed.createComponent<ImportPage>>;
  page: TestImportPage;
  router: { navigate: ReturnType<typeof vi.fn> };
  confetti: { celebrate: ReturnType<typeof vi.fn> };
}> {
  const router = { navigate: vi.fn(() => Promise.resolve(true)) };
  const confetti = { celebrate: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [ImportPage],
    providers: [
      { provide: DesktopApi, useValue: api },
      { provide: ConfettiService, useValue: confetti },
      { provide: ActivatedRoute, useValue: route(query) },
      { provide: Router, useValue: router },
      { provide: MatSnackBar, useValue: { open: vi.fn() } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ImportPage);
  await fixture.whenStable();
  return {
    fixture,
    page: fixture.componentInstance as unknown as TestImportPage,
    router,
    confetti,
  };
}
