import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { MatRadioGroupHarness } from '@angular/material/radio/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import type { League } from '../../../../../shared/contracts';
import { createPage } from './import-page.testing';

describe('ImportPage — import-page', () => {
  it('uses numbered dynamic wizard steps for all operation and entity combinations', async () => {
    const api = {
      scrapeProgress: signal(undefined).asReadonly(),
      listEntities: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          value: { rows: [], total: 0, pageIndex: 0, pageSize: 25 },
        }),
      ),
    };
    const { fixture, page } = await createPage(api);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    const labels = async () =>
      Promise.all((await stepper.getSteps()).map((step) => step.getLabel()));

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('app-page-header p')?.textContent,
    ).toContain('Source data');
    expect(await labels()).toEqual([
      'Operation',
      'Entity',
      'Provider',
      'Source details',
      'Teams',
      'Players',
      'Summary',
    ]);
    const icons = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '.mat-step-icon-content',
      ),
    ];
    expect(icons.map((icon) => icon.textContent.trim())).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
    ]);
    expect(icons.every((icon) => !icon.querySelector('mat-icon'))).toBe(true);
    const operationOptions = await loader.getHarness(
      MatRadioGroupHarness.with({ selector: '[aria-label="Import operation"]' }),
    );
    const entityOptions = await loader.getHarness(
      MatRadioGroupHarness.with({ selector: '[aria-label="Import source type"]' }),
    );
    expect(await operationOptions.getCheckedValue()).toBe('merge');
    expect(await entityOptions.getCheckedValue()).toBe('league');
    const providerOptions = await loader.getHarness(
      MatRadioGroupHarness.with({ selector: '[aria-label="Import provider"]' }),
    );
    expect(await providerOptions.getCheckedValue()).toBe('transfermarkt');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Transfermarkt — Recommended');
    expect(element.textContent).toContain(
      'Best coverage and faster imports. Supports optional seasons.',
    );
    expect(element.textContent).toContain('Soccerway — Alternative');
    expect(element.textContent).toContain(
      'Use when Transfermarkt data is unavailable. Imports are slower because Soccerway rate-limits requests. Seasons are not supported.',
    );
    expect(element.textContent).toContain('WorldFootball — Alternative');
    expect(element.textContent).toContain(
      'Global coverage with detailed player profiles. Squad imports can take longer because profiles are loaded separately. Seasons are not supported.',
    );
    expect(element.textContent).toContain('Eurofotbal — Alternative');
    expect(element.textContent).toContain(
      'Very fast, Europe-focused league and squad imports. League seasons are part of the Source ID.',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll('mat-button-toggle').length,
    ).toBe(0);

    page.changeMode('team');
    await fixture.whenStable();
    expect(await labels()).toEqual([
      'Operation',
      'Entity',
      'Provider',
      'Source details',
      'Players',
      'Summary',
    ]);
    await stepper.selectStep({ label: 'Source details' });
    expect(element.querySelector('mat-select[aria-label="Import provider"]')).toBeNull();
    const teamUrlExample = (fixture.nativeElement as HTMLElement).querySelector(
      'a[aria-label^="Open example "] code',
    );
    expect(teamUrlExample?.textContent.trim()).toBe(
      'https://www.transfermarkt.com/slug/kader/verein/281/plus/1',
    );
    expect(teamUrlExample?.querySelector('strong')?.textContent).toBe('281');
    expect(teamUrlExample?.closest('a')?.getAttribute('href')).toBe(
      'https://www.transfermarkt.com/slug/kader/verein/281/plus/1',
    );
    expect(
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('mat-hint strong')].map(
        (example) => example.textContent,
      ),
    ).toEqual(['281', '2026']);

    page.changeOperation('synchronize');
    await fixture.whenStable();
    expect(api.listEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceNames: ['transfermarkt'] }),
    );
    expect(await labels()).toEqual([
      'Operation',
      'Entity',
      'Provider',
      'Source details',
      'Update options',
      'Players',
      'Summary',
    ]);
    page.changeSource('soccerway');
    await fixture.whenStable();
    expect(api.listEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceNames: ['soccerway'] }),
    );

    page.changeMode('league');
    await fixture.whenStable();
    expect(await labels()).toEqual([
      'Operation',
      'Entity',
      'Provider',
      'Source details',
      'Update options',
      'Teams',
      'Players',
      'Summary',
    ]);
    await stepper.selectStep({ label: 'Provider' });
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);
  }, 15_000);

  it('preloads and locks a directly selected synchronization target', async () => {
    const target: League = {
      id: 'league-id',
      projectId: 'project-id',
      sourceName: 'soccerway',
      sourceId: 'czech-republic/chance-liga/standings/bNFMkskm',
      name: 'Chance Liga',
      sourceUrl:
        'https://www.soccerway.com/czech-republic/chance-liga/standings/bNFMkskm/standings/overall/',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const api = {
      scrapeProgress: signal(undefined).asReadonly(),
      getEntity: vi.fn(() => Promise.resolve({ ok: true as const, value: target })),
    };
    const { fixture } = await createPage(api, {
      operation: 'synchronize',
      entity: 'leagues',
      targetId: 'league-id',
      returnTo: 'leagues',
    });
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    const inputs = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(
        'mat-form-field input[readonly]',
      ),
    ];

    expect(api.getEntity).toHaveBeenCalledWith('project-id', 'leagues', 'league-id');
    expect(await Promise.all((await stepper.getSteps()).map((step) => step.getLabel()))).toEqual([
      'Operation',
      'Entity',
      'Provider',
      'Source details',
      'Update options',
      'Teams',
      'Players',
      'Summary',
    ]);
    expect(inputs.every((input) => input.readOnly)).toBe(true);
    expect(inputs.map((input) => input.value)).toEqual([
      'czech-republic/chance-liga/standings/bNFMkskm',
      'Chance Liga',
    ]);
    const providerOptions = await loader.getHarness(
      MatRadioGroupHarness.with({ selector: '[aria-label="Import provider"]' }),
    );
    expect(await providerOptions.getCheckedValue()).toBe('soccerway');
    const [absentTeams, absentPlayers] = await loader.getAllHarnesses(MatSelectHarness);
    expect(await absentTeams.getValueText()).toBe('Keep unchanged');
    expect(await absentPlayers.getValueText()).toBe('Keep unchanged');
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);
  }, 15_000);
});
