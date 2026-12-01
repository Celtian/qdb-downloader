import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import type { SourceName } from '../../../../../shared/contracts';
import {
  candidate,
  createPage,
  emptyEntities,
  sourcePriority,
} from './combined-team-import.testing';
import {
  type SourceSelectionFixture,
  createSourceSelectionFixture,
} from './source-selection.testing';

describe('CombinedTeamImportPage — source-selection', () => {
  it('imports matched providers and renders only the required steps', async () => {
    const context = await createSourceSelectionFixture();
    await assertInitialWizard(context);
    await selectLeagueWithMetadata(context);
    await selectTeamWithinLeague(context);
    await changeLeagueAndClearTeam(context);
    await clearLeagueAndKeepTeam(context);
    await selectOtherProviders(context);
    await prepareImportAndAssertSteps(context);
  });

  it('remains on source teams when player identification fails', async () => {
    const soccerway = candidate('sw-team', 'soccerway', 'Artis Brno', {
      combinedTeamId: 'combined-team',
      combinedTeamName: 'Artis Brno',
    });
    const eurofotbal = candidate('ef-team', 'eurofotbal', 'Artis Brno', {
      combinedTeamId: 'combined-team',
      combinedTeamName: 'Artis Brno',
    });
    const api = {
      getSourcePriority: sourcePriority([
        'soccerway',
        'eurofotbal',
        'transfermarkt',
        'worldfootball',
      ]),
      listCombineTeamCandidates: vi.fn(
        (_projectId: string, _search: string, sourceName: SourceName) =>
          Promise.resolve({
            ok: true as const,
            value:
              sourceName === 'soccerway'
                ? [soccerway]
                : sourceName === 'eurofotbal'
                  ? [eurofotbal]
                  : [],
          }),
      ),
      listEntities: emptyEntities(),
      previewTeamCombination: vi.fn(() =>
        Promise.resolve({
          ok: false as const,
          error: { code: 'INVALID_INPUT' as const, message: 'Unable to identify players.' },
        }),
      ),
    };
    const { fixture } = await createPage(api, { teamId: 'combined-team' });
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    const identifyPlayers = await loader.getHarness(
      MatButtonHarness.with({ text: 'Prepare import' }),
    );

    await identifyPlayers.click();
    await fixture.whenStable();

    expect(api.previewTeamCombination).toHaveBeenCalledTimes(1);
    const steps = await stepper.getSteps();
    expect(await steps[0].isSelected()).toBe(true);
    expect(await steps[0].isCompleted()).toBe(false);
    expect(await identifyPlayers.isDisabled()).toBe(false);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Unable to identify players.',
    );
  });
});

const assertInitialWizard = async ({ element, loader, stepper }: SourceSelectionFixture) => {
  expect(await Promise.all((await stepper.getSteps()).map((step) => step.getLabel()))).toEqual([
    'Source teams',
    'League',
    'Summary',
  ]);
  const stepIcons = [...element.querySelectorAll<HTMLElement>('.mat-step-icon-content')];
  expect(stepIcons.map((icon) => icon.textContent.trim())).toEqual(['1', '2', '3']);
  expect(stepIcons.every((icon) => !icon.querySelector('mat-icon'))).toBe(true);
  expect(element.querySelector('mat-stepper')?.getAttribute('aria-label')).toBe(
    'Import team wizard',
  );
  expect(element.querySelector('app-page-header p')?.textContent).toContain('Combined data');
  expect(element.querySelector('h1')?.textContent).toContain('Import teams');
  expect(element.textContent).toContain('Source records remain unchanged.');
  expect(
    [...element.querySelectorAll('fieldset > legend')].map((legend) => legend.textContent.trim()),
  ).toEqual(['Transfermarkt', 'Soccerway', 'WorldFootball', 'Eurofotbal']);
  expect((await axe.run(element)).violations).toEqual([]);

  const autocompletes = await loader.getAllHarnesses(MatAutocompleteHarness);
  expect(autocompletes).toHaveLength(8);
};

const selectLeagueWithMetadata = async ({
  fixture,
  api,
  transfermarktLeagueAutocomplete,
}: SourceSelectionFixture) => {
  await transfermarktLeagueAutocomplete.enterText('Czech');
  await new Promise((resolve) => setTimeout(resolve, 300));
  await fixture.whenStable();
  expect(api.listEntities).toHaveBeenCalledWith(
    expect.objectContaining({
      entity: 'leagues',
      search: 'Czech',
      sourceNames: ['transfermarkt'],
    }),
  );
  const leagueOptions = await transfermarktLeagueAutocomplete.getOptions();
  expect(await Promise.all(leagueOptions.map((option) => option.getText()))).toEqual([
    'Czech First League Tier 1',
    'Czech Second League Tier 2',
  ]);
  expect(
    document.querySelector<HTMLImageElement>('.mat-mdc-option app-country-flag img')?.src,
  ).toContain('/flags/20x15/cz.png');
  await transfermarktLeagueAutocomplete.selectOption({ text: /Czech First League/ });
  await fixture.whenStable();
};

const selectTeamWithinLeague = async ({
  fixture,
  element,
  api,
  transfermarktLeagueAutocomplete,
  transfermarktTeamAutocomplete,
}: SourceSelectionFixture) => {
  await transfermarktTeamAutocomplete.enterText('Team A');
  await new Promise((resolve) => setTimeout(resolve, 300));
  await fixture.whenStable();
  expect(api.listCombineTeamCandidates).toHaveBeenCalledWith(
    'project',
    'Team A',
    'transfermarkt',
    undefined,
    'tm-league',
  );
  await transfermarktTeamAutocomplete.selectOption({ text: /Team A/ });
  await fixture.whenStable();
  expect(await transfermarktLeagueAutocomplete.getValue()).toBe('Czech First League');
  const leagueInput = element.querySelector<HTMLInputElement>(
    '[aria-label="Search Transfermarkt leagues"]',
  );
  const teamInput = element.querySelector<HTMLInputElement>(
    '[aria-label="Search Transfermarkt teams"]',
  );
  expect(leagueInput?.closest('mat-form-field')?.querySelector('app-country-flag')).not.toBeNull();
  expect(teamInput?.closest('mat-form-field')?.querySelector('app-country-flag')).not.toBeNull();
  expect(leagueInput?.closest('mat-form-field')?.textContent).toContain('Tier 1');
  expect(element.querySelector('button[aria-label="Clear Transfermarkt league"]')).not.toBeNull();
  expect(element.querySelector('button[aria-label="Clear Transfermarkt team"]')).not.toBeNull();
};

const changeLeagueAndClearTeam = async ({
  fixture,
  api,
  transfermarktLeagueAutocomplete,
  transfermarktTeamAutocomplete,
}: SourceSelectionFixture) => {
  await transfermarktLeagueAutocomplete.clear();
  await transfermarktLeagueAutocomplete.enterText('Czech Second');
  await new Promise((resolve) => setTimeout(resolve, 300));
  await fixture.whenStable();
  expect(api.listEntities).toHaveBeenLastCalledWith(
    expect.objectContaining({ search: 'Czech Second' }),
  );
  expect(
    await Promise.all(
      (await transfermarktLeagueAutocomplete.getOptions()).map((option) => option.getText()),
    ),
  ).toContain('Czech Second League Tier 2');
  await transfermarktLeagueAutocomplete.selectOption({ text: /Czech Second League/ });
  expect(await transfermarktTeamAutocomplete.getValue()).toBe('');
};

const clearLeagueAndKeepTeam = async ({
  fixture,
  loader,
  transfermarktLeagueAutocomplete,
  transfermarktTeamAutocomplete,
}: SourceSelectionFixture) => {
  await transfermarktLeagueAutocomplete.clear();
  await transfermarktLeagueAutocomplete.enterText('Czech First');
  await new Promise((resolve) => setTimeout(resolve, 300));
  await fixture.whenStable();
  await transfermarktLeagueAutocomplete.selectOption({ text: /Czech First League/ });
  await transfermarktTeamAutocomplete.enterText('Team A');
  await transfermarktTeamAutocomplete.selectOption({ text: /Team A/ });
  await (
    await loader.getHarness(
      MatButtonHarness.with({
        selector: 'button[aria-label="Clear Transfermarkt league"]',
      }),
    )
  ).click();
  expect(await transfermarktLeagueAutocomplete.getValue()).toBe('');
  expect(await transfermarktTeamAutocomplete.getValue()).toBe('Team A');
};

const selectOtherProviders = async ({
  fixture,
  soccerwayTeamAutocomplete,
  soccerwayLeagueAutocomplete,
  worldFootballTeamAutocomplete,
  eurofotbalTeamAutocomplete,
  eurofotbalLeagueAutocomplete,
}: SourceSelectionFixture) => {
  await soccerwayTeamAutocomplete.enterText('Team A');
  await soccerwayTeamAutocomplete.selectOption({ text: /Team A/ });

  expect(await soccerwayLeagueAutocomplete.getValue()).toBe('Czech First League');

  await worldFootballTeamAutocomplete.enterText('Used');
  const [usedOption] = await worldFootballTeamAutocomplete.getOptions({
    text: /Already Combined/,
  });
  expect(usedOption).toBeDefined();
  expect(await usedOption.isDisabled()).toBe(true);

  await eurofotbalTeamAutocomplete.enterText('Unassigned');
  await eurofotbalTeamAutocomplete.selectOption({ text: /Unassigned Team/ });

  expect(await eurofotbalLeagueAutocomplete.getValue()).toBe('');
  await fixture.whenStable();
};

const prepareImportAndAssertSteps = async ({
  fixture,
  loader,
  stepper,
  api,
}: SourceSelectionFixture) => {
  await (await loader.getHarness(MatButtonHarness.with({ text: 'Prepare import' }))).click();
  await fixture.whenStable();

  expect(api.previewTeamCombination).toHaveBeenCalledWith(
    expect.objectContaining({
      projectId: 'project',
      sourceTeamIds: expect.arrayContaining(['tm-team', 'sw-team']),
    }),
  );
  expect(api.previewTeamCombination).toHaveBeenCalledTimes(1);
  const stepsAfterIdentification = await stepper.getSteps();
  expect(await Promise.all(stepsAfterIdentification.map((step) => step.getLabel()))).toEqual([
    'Source teams',
    'League',
    'Player matches',
    'Summary',
  ]);
  expect(await stepsAfterIdentification[0].isCompleted()).toBe(true);
  expect(await stepsAfterIdentification[1].isSelected()).toBe(true);
};
