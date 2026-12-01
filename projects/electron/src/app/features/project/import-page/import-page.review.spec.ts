import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import type { ExternalTeam, ImportPreview, TeamPreview } from '../../../../../shared/contracts';
import { createPage, emptyPreview, selectedStepLabel } from './import-page.testing';

describe('ImportPage — import-page.review', () => {
  it('runs a new league import through team and player selection into inline review', async () => {
    const teams: ExternalTeam[] = [
      {
        sourceId: '281',
        name: 'Manchester City',
        season: '2026',
        sourceUrl: 'https://example.test/281',
      },
      {
        sourceId: '31',
        name: 'Liverpool',
        season: '2026',
        sourceUrl: 'https://example.test/31',
      },
    ];
    const squad: TeamPreview = {
      ...teams[0],
      players: [
        { sourceId: '10', name: 'First Player' },
        { sourceId: '11', name: 'Second Player' },
      ],
    };
    const importPreview: ImportPreview = {
      ...emptyPreview(),
      conflicts: {
        existingRecords: [
          {
            entity: 'teams',
            sourceName: 'transfermarkt',
            sourceId: '281',
            storedName: 'Stored City',
            incomingName: 'Manchester City',
          },
        ],
        teamLeagueConflicts: [],
        playerTeamConflicts: [
          {
            entity: 'players',
            sourceName: 'transfermarkt',
            sourceId: '10',
            name: 'First Player',
            currentParents: ['Old Team'],
            incomingParent: 'Manchester City',
            legacyCopyCount: 2,
          },
        ],
      },
    };
    const api = {
      scrapeProgress: signal(undefined).asReadonly(),
      previewLeague: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: {
            sourceId: 'GB1',
            name: 'Premier League',
            season: '2026',
            sourceUrl: 'https://example.test/GB1',
            teams,
          },
        }),
      ),
      previewTeams: vi.fn(() => Promise.resolve({ ok: true as const, value: [squad] })),
      previewImportChanges: vi.fn(() =>
        Promise.resolve({ ok: true as const, value: importPreview }),
      ),
      commitImport: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: { leagueCount: 1, teamCount: 1, playerCount: 1, changes: importPreview.changes },
        }),
      ),
      getProjectSummary: vi.fn(() => Promise.resolve({ ok: true as const, value: {} })),
      cancelScrape: vi.fn(() => Promise.resolve({ ok: true as const, value: true })),
    };
    const { fixture, page, router, confetti } = await createPage(api);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    await stepper.selectStep({ label: 'Source details' });
    page.setIdentifier('GB1');

    await page.preview();
    await fixture.whenStable();
    expect(page.name()).toBe('Premier League');
    expect(page.teamSelection.selected).toHaveLength(2);
    expect(selectedStepLabel(fixture.nativeElement as HTMLElement)).toContain('Teams');
    const allTeams = await loader.getHarness(MatCheckboxHarness.with({ label: 'All 2 teams' }));
    const liverpool = await loader.getHarness(MatCheckboxHarness.with({ label: 'Liverpool' }));
    expect(await allTeams.isChecked()).toBe(true);
    await liverpool.uncheck();
    expect(await allTeams.isIndeterminate()).toBe(true);

    await page.loadSelectedSquads();
    await fixture.whenStable();
    expect(api.previewTeams).toHaveBeenCalledWith({
      sourceName: 'transfermarkt',
      jobId: expect.any(String),
      teams: [teams[0]],
    });
    expect(selectedStepLabel(fixture.nativeElement as HTMLElement)).toContain('Players');
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);

    page.togglePlayer('281', '11', false);
    page.mergeOptions.set({
      existingRecords: 'refresh',
      teamLeagueConflicts: 'move',
      playerTeamConflicts: 'keep',
    });
    await page.review();
    await fixture.whenStable();
    expect(selectedStepLabel(fixture.nativeElement as HTMLElement)).toContain('Summary');
    expect(api.previewImportChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 'project-id',
        teams: [expect.objectContaining({ players: [{ sourceId: '10', name: 'First Player' }] })],
      }),
    );
    expect(fixture.nativeElement.textContent).toContain('GB1 — Premier League');
    expect(api.previewImportChanges).toHaveBeenCalledTimes(2);
    expect(page.preparedRequest()?.operation).toEqual({
      kind: 'merge',
      options: {
        existingRecords: 'refresh',
        teamLeagueConflicts: 'move',
        playerTeamConflicts: 'move',
      },
    });

    const existingPolicy = await loader.getHarness(
      MatSelectHarness.with({
        selector: '[aria-labelledby="existing-records-heading"] mat-select',
      }),
    );
    await existingPolicy.open();
    await existingPolicy.clickOptions({ text: 'Keep stored data' });
    await fixture.whenStable();
    expect(api.previewImportChanges).toHaveBeenCalledTimes(3);
    expect(page.preparedRequest()?.operation).toEqual({
      kind: 'merge',
      options: {
        existingRecords: 'keep',
        teamLeagueConflicts: 'move',
        playerTeamConflicts: 'move',
      },
    });
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);

    await page.commit();
    expect(api.commitImport).toHaveBeenCalledWith(page.preparedRequest());
    expect(confetti.celebrate).toHaveBeenCalledOnce();
    expect(router.navigate).toHaveBeenCalledWith(['../overview'], {
      relativeTo: expect.anything(),
    });

    page.jobId.set('job-id');
    page.cancel();
    expect(api.cancelScrape).toHaveBeenCalledWith('job-id');
  }, 15_000);
});
