import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import type { TeamCombinationPreview } from '../../../../../shared/contracts';
import { candidate, createPage, createPreviewApi, player } from './combined-team-import.testing';

describe('CombinedTeamImportPage — combined-team-import-page', () => {
  it('supports a single source team and always exposes player selection on Summary', async () => {
    const sourceTeam = candidate('sw-team', 'soccerway', 'Single Team', { playerCount: 1 });
    const preview: TeamCombinationPreview = {
      sourceTeams: [sourceTeam],
      matchGroups: [
        {
          id: 'single-group',
          players: [
            player('sw-player', 'Single Player', sourceTeam, {
              birthdate: undefined,
              position: 'DEFENDER',
            }),
          ],
          automatic: false,
          ambiguous: false,
        },
      ],
      conflicts: [],
      sourceLeagues: [],
      combinedLeagues: [],
      existingResolutions: {},
      existingPlayerResolutions: {},
    };
    const api = createPreviewApi(preview, [
      'soccerway',
      'transfermarkt',
      'worldfootball',
      'eurofotbal',
    ]);
    const { fixture } = await createPage(api, {});
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const sourceTeamAutocomplete = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[aria-label="Search Soccerway teams"]' }),
    );

    await sourceTeamAutocomplete.enterText('Single');
    expect(
      await Promise.all(
        (await sourceTeamAutocomplete.getOptions()).map((option) => option.getText()),
      ),
    ).toContain('Single Team 1 players');
    await sourceTeamAutocomplete.selectOption({ text: /Single Team/ });
    await fixture.whenStable();
    await (await loader.getHarness(MatButtonHarness.with({ text: 'Prepare import' }))).click();
    await fixture.whenStable();

    const stepper = await loader.getHarness(MatStepperHarness);
    const steps = await stepper.getSteps();
    expect(await Promise.all(steps.map((step) => step.getLabel()))).toEqual([
      'Source teams',
      'League',
      'Summary',
    ]);
    expect(await steps[1].isSelected()).toBe(true);

    await (await loader.getHarness(MatButtonHarness.with({ text: 'Review summary' }))).click();
    await fixture.whenStable();
    const playerCheckbox = await loader.getHarness(
      MatCheckboxHarness.with({ selector: '[data-summary-player-group-id]' }),
    );
    expect(await playerCheckbox.isChecked()).toBe(true);
    expect(await playerCheckbox.getLabelText()).toContain('Single Player');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[data-summary-player-group-id="single-group"] app-position-badge',
      ),
    ).not.toBeNull();
    expect((await axe.run(fixture.nativeElement as HTMLElement)).violations).toEqual([]);
  });
});
