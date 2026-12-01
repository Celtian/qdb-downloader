import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';

import axe from 'axe-core';

import { formatReferenceDate } from '../../../../../shared/reference-date';
import { createAlignmentFixture } from './player-alignment.testing';

describe('CombinedTeamImportPage — player-summary', () => {
  it('selects resolved project players and bulk-deselects only missing birthdates', async () => {
    const { fixture, element, loader, api, confetti } = await createAlignmentFixture();

    await (await loader.getHarness(MatButtonHarness.with({ text: 'Resolve fields' }))).click();
    await fixture.whenStable();
    await (await loader.getHarness(MatButtonHarness.with({ text: 'Review summary' }))).click();
    await fixture.whenStable();

    const playerCheckboxes = await loader.getAllHarnesses(
      MatCheckboxHarness.with({ selector: '[data-summary-player-group-id]' }),
    );
    expect(playerCheckboxes).toHaveLength(5);
    expect(await Promise.all(playerCheckboxes.map((checkbox) => checkbox.isChecked()))).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    await expectAccessiblePlayerSummary(element);

    const bulkDeselect = await loader.getHarness(
      MatButtonHarness.with({ text: 'Deselect players without birthdate' }),
    );
    await bulkDeselect.click();
    await fixture.whenStable();

    const bruno = await loader.getHarness(MatCheckboxHarness.with({ label: /Bruno/ }));
    const dora = await loader.getHarness(MatCheckboxHarness.with({ label: /Dora/ }));
    expect(await bruno.isChecked()).toBe(true);
    expect(await dora.isChecked()).toBe(false);
    expect(
      element.querySelector('[aria-labelledby="summary-player-heading"]')?.textContent,
    ).toContain('4 of 5 selected');
    expect(await bulkDeselect.isDisabled()).toBe(true);

    await dora.check();
    for (const checkbox of playerCheckboxes) {
      await checkbox.uncheck();
    }
    await fixture.whenStable();

    const commitButton = await loader.getHarness(
      MatButtonHarness.with({ text: /Apply recombination/ }),
    );
    expect(await commitButton.isDisabled()).toBe(true);
    expect(
      element
        .querySelector('[aria-labelledby="summary-player-heading"] [role="status"]')
        ?.textContent.trim(),
    ).toBe('Select at least one project player to continue.');

    const adam = await loader.getHarness(MatCheckboxHarness.with({ label: /Adam/ }));
    await adam.check();
    await fixture.whenStable();
    expect(await commitButton.isDisabled()).toBe(false);
    await commitButton.click();
    await fixture.whenStable();

    expect(api.commitTeamCombination).toHaveBeenCalledWith(
      expect.objectContaining({
        matchGroups: expect.arrayContaining([
          expect.objectContaining({ id: 'group-a' }),
          expect.objectContaining({ id: 'group-d' }),
        ]),
        selectedPlayerGroupIds: ['group-a'],
      }),
    );
    expect(confetti.celebrate).toHaveBeenCalledOnce();
  });
});

const expectAccessiblePlayerSummary = async (element: HTMLElement) => {
  expect(
    element.querySelector('[aria-labelledby="summary-player-heading"]')?.textContent,
  ).toContain('5 of 5 selected');
  expect(element.querySelector('[data-summary-player-group-id="group-a"]')?.textContent).toContain(
    formatReferenceDate('2000-01-01'),
  );
  expect(element.querySelector('[data-summary-player-group-id="group-a"]')?.textContent).toContain(
    'Czechia',
  );
  expect(element.querySelector('[data-summary-player-group-id="group-d"]')?.textContent).toContain(
    'Birthdate unknown',
  );
  expect((await axe.run(element)).violations).toEqual([]);
};
