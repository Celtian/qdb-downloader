import { MatButtonToggleGroupHarness } from '@angular/material/button-toggle/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import { formatReferenceDate } from '../../../../../shared/reference-date';
import { readPlayerResolutions, requiredElement } from './combined-team-import.testing';
import { createConflictReviewFixture } from './conflict-review.testing';

describe('CombinedTeamImportPage — conflict-review', () => {
  it('shows only conflicting cards and fields with their country metadata', async () => {
    const { element } = await createConflictReviewFixture();
    const cards = [...element.querySelectorAll<HTMLElement>('[data-review-card]')];
    const teamCard = requiredElement(element, '[data-review-card="team"]');
    const playerCard = requiredElement(element, '[data-review-card="player-group-a"]');

    expect(cards.map((card) => card.dataset['reviewCard'])).toEqual(['team', 'player-group-a']);
    expect(teamCard.textContent).toContain('Český Team');
    expect(teamCard.querySelector('mat-card-subtitle')).not.toBeNull();
    expect(teamCard.querySelector<HTMLImageElement>('app-country-flag img')?.src).toContain(
      '/flags/20x15/cz.png',
    );
    expect(teamCard.querySelector('app-country-flag picture')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(teamCard.querySelector('mat-card-subtitle')?.textContent.trim()).toBe('Czech Republic');
    expect(
      [...teamCard.querySelectorAll<HTMLElement>('[data-review-field]')].map(
        (field) => field.dataset['reviewField'],
      ),
    ).toEqual(['name', 'countryName']);
    expect(playerCard.querySelector('mat-card-subtitle')).not.toBeNull();
    expect(teamCard.querySelector('mat-card-subtitle')).not.toBeNull();
    expect(playerCard.querySelector('mat-card-subtitle')).not.toBeNull();
    expect(playerCard.querySelector('mat-card-subtitle')?.textContent).toContain(
      formatReferenceDate('2000-01-01'),
    );
    expect(playerCard.querySelector<HTMLImageElement>('app-country-flag img')?.src).toContain(
      '/flags/20x15/cz.png',
    );
    expect(playerCard.querySelector('app-country-flag picture')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(playerCard.querySelector('mat-card-subtitle')?.textContent).toContain('Czechia');
    expect(
      [...playerCard.querySelectorAll<HTMLElement>('[data-review-field]')].map(
        (field) => field.dataset['reviewField'],
      ),
    ).toEqual(['name', 'position', 'positionDetail', 'height']);
  });

  it('selects the preferred distinct team name', async () => {
    const { loader } = await createConflictReviewFixture();
    const teamNameGroup = await loader.getHarness(
      MatButtonToggleGroupHarness.with({
        selector: '[data-review-card="team"] [data-review-field="name"] mat-button-toggle-group',
      }),
    );
    const teamNameOptions = await teamNameGroup.getToggles();
    expect(teamNameOptions).toHaveLength(2);
    expect(await teamNameOptions[0].getText()).toBe('Cesky Team');
    expect(await teamNameOptions[0].isChecked()).toBe(false);
    expect(await teamNameOptions[1].getText()).toBe('Český Team');
    expect(await teamNameOptions[1].isChecked()).toBe(true);
  });

  it('updates the team subtitle when its country resolution changes', async () => {
    const { fixture, element, loader } = await createConflictReviewFixture();
    const teamCountryGroup = await loader.getHarness(
      MatButtonToggleGroupHarness.with({
        selector:
          '[data-review-card="team"] [data-review-field="countryName"] mat-button-toggle-group',
      }),
    );
    const czechia = await teamCountryGroup.getToggles({ text: 'Czechia' });
    expect(czechia).toHaveLength(1);
    await czechia[0].check();
    await fixture.whenStable();
    expect(
      element.querySelector('[data-review-card="team"] mat-card-subtitle')?.textContent.trim(),
    ).toBe('Czechia');
  });

  it('updates the player name and stores its source resolution', async () => {
    const { fixture, element, loader } = await createConflictReviewFixture();
    const playerNameGroup = await loader.getHarness(
      MatButtonToggleGroupHarness.with({
        selector:
          '[data-review-card="player-group-a"] [data-review-field="name"] mat-button-toggle-group',
      }),
    );
    const playerNameOptions = await playerNameGroup.getToggles();
    expect(await playerNameOptions[0].getText()).toBe('David Simek');
    expect(await playerNameOptions[0].isChecked()).toBe(false);
    expect(await playerNameOptions[1].getText()).toBe('David Šimek');
    expect(await playerNameOptions[1].isChecked()).toBe(true);
    await playerNameOptions[0].check();
    await fixture.whenStable();
    expect(
      element
        .querySelector('[data-review-card="player-group-a"] mat-card-title span')
        ?.textContent.trim(),
    ).toBe('David Simek');
    expect(readPlayerResolutions(fixture)).toMatchObject({
      'group-a': { name: { mode: 'source', sourceName: 'soccerway' } },
    });
  });

  it('updates the position badge and stores its source resolution', async () => {
    const { fixture, element, loader } = await createConflictReviewFixture();
    const positionGroup = await loader.getHarness(
      MatButtonToggleGroupHarness.with({
        selector:
          '[data-review-card="player-group-a"] [data-review-field="position"] mat-button-toggle-group',
      }),
    );
    const positionOptions = await positionGroup.getToggles();
    expect(positionOptions).toHaveLength(2);
    const defender = await positionGroup.getToggles({
      text: /Defender/,
    });
    expect(await defender[0].getText()).toBe('Defender');
    expect(await defender[0].isChecked()).toBe(true);

    const midfielder = await positionGroup.getToggles({ text: /Midfielder/ });
    await midfielder[0].check();
    await fixture.whenStable();
    expect(
      element
        .querySelector(
          '[data-review-card="player-group-a"] mat-card-header > app-position-badge abbr',
        )
        ?.textContent.trim(),
    ).toBe('MID');
    expect(readPlayerResolutions(fixture)).toMatchObject({
      'group-a': { position: { mode: 'source', sourceName: 'eurofotbal' } },
    });
  });

  it('provides an accessible review without custom or bulk resolution controls', async () => {
    const { element, loader } = await createConflictReviewFixture();
    expect(element.querySelector('.custom-resolution')).toBeNull();
    expect(
      await loader.getHarnessOrNull(MatButtonHarness.with({ text: /Auto-resolve all/ })),
    ).toBeNull();
    expect((await axe.run(element)).violations).toEqual([]);
  });

  for (const { scenario, expectedCountry, hasFlag } of [
    { scenario: 'name-only', expectedCountry: 'Czechia', hasFlag: false },
    { scenario: 'code-only', expectedCountry: 'CZ', hasFlag: true },
    { scenario: 'missing', expectedCountry: 'Country unknown', hasFlag: false },
  ] as const) {
    it(`renders ${scenario} team country metadata without collapsing the review header`, async () => {
      const { element } = await createConflictReviewFixture({
        teamCountryScenario: scenario,
      });
      const teamCard = element.querySelector<HTMLElement>('[data-review-card="team"]');

      expect(teamCard?.querySelector('mat-card-subtitle')).not.toBeNull();
      expect(teamCard?.querySelector('mat-card-subtitle')?.textContent.trim()).toBe(
        expectedCountry,
      );
      const flag = teamCard?.querySelector<HTMLImageElement>('app-country-flag img');
      if (hasFlag) {
        expect(flag?.src).toContain('/flags/20x15/cz.png');
      } else {
        expect(flag).toBeNull();
      }
    });
  }

  it('skips the conflicts step when there are no conflicts', async () => {
    const { element, loader } = await createConflictReviewFixture({
      withoutConflicts: true,
    });

    expect(element.querySelector('[data-review-card]')).toBeNull();
    expect(element.textContent).not.toContain('No conflicts to resolve.');
    expect(await loader.getHarness(MatButtonHarness.with({ text: 'Back' }))).toBeDefined();
    expect((await axe.run(element)).violations).toEqual([]);

    const steps = await (await loader.getHarness(MatStepperHarness)).getSteps();
    expect(await Promise.all(steps.map((step) => step.getLabel()))).toEqual([
      'Source teams',
      'League',
      'Player matches',
      'Summary',
    ]);
    expect(await steps[3].isSelected()).toBe(true);
  });
});
