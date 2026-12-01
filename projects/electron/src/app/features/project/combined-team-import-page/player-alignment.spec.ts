import { MatButtonHarness } from '@angular/material/button/testing';
import { MatTooltipHarness } from '@angular/material/tooltip/testing';

import axe from 'axe-core';

import { formatReferenceDate } from '../../../../../shared/reference-date';
import {
  dropPlayer,
  playersInRow,
  readMatchGroups,
  readPlayerResolutions,
  readSelectedPlayerGroupIds,
  requiredElement,
} from './combined-team-import.testing';
import { createAlignmentFixture } from './player-alignment.testing';

describe('CombinedTeamImportPage — player-alignment', () => {
  it('renders aligned provider columns with accessible player metadata and controls', async () => {
    const { element, loader } = await createAlignmentFixture();

    expect(
      [
        ...element.querySelectorAll<HTMLElement>(
          '[role="table"] > [role="row"]:first-child [role="columnheader"]',
        ),
      ].map((header) => header.textContent.trim()),
    ).toEqual(['Soccerway', 'Eurofotbal']);
    expect(element.querySelector('[data-group-id="group-a"]')?.textContent).toContain(
      'Automatic match',
    );
    const soccerwayAdam = requiredElement(element, '[data-player-id="sw-adam"]');
    const soccerwayAdamMetadata = [
      ...soccerwayAdam.querySelectorAll(':scope > div:first-child > div:last-child > span'),
    ].map((value) => value.textContent.trim());
    expect(soccerwayAdamMetadata).toEqual([formatReferenceDate('2000-01-01'), 'Czechia']);
    expect(soccerwayAdam.querySelector<HTMLImageElement>('app-country-flag img')?.src).toContain(
      '/flags/20x15/cz.png',
    );
    expect(
      soccerwayAdam.querySelector('app-country-flag picture')?.getAttribute('aria-hidden'),
    ).toBe('true');
    const goalkeeperBadge = requiredElement(soccerwayAdam, 'app-position-badge abbr');
    expect(goalkeeperBadge.textContent.trim()).toBe('GK');
    expect(goalkeeperBadge.getAttribute('aria-label')).toBe('Goalkeeper');
    expect(goalkeeperBadge.getAttribute('title')).toBe('Goalkeeper');
    const eurofotbalAdam = requiredElement(element, '[data-player-id="ef-adam"]');
    expect(eurofotbalAdam.textContent).toContain('Czechia');
    expect(eurofotbalAdam.querySelector('app-country-flag')).toBeNull();
    const soccerwayBruno = requiredElement(element, '[data-player-id="sw-bruno"]');
    expect(soccerwayBruno.textContent).toContain('SK');
    const eurofotbalBruno = requiredElement(element, '[data-player-id="ef-bruno"]');
    expect(eurofotbalBruno.textContent).toContain('Birthdate unknown');
    expect(eurofotbalBruno.querySelector('app-country-flag')).toBeNull();
    expect(eurofotbalBruno.querySelector('app-position-badge')).toBeNull();
    expect(
      ['ef-adam', 'sw-bruno', 'sw-carlo'].map((id) =>
        element
          .querySelector(`[data-player-id="${id}"] app-position-badge abbr`)
          ?.textContent.trim(),
      ),
    ).toEqual(['DEF', 'MID', 'ATT']);
    for (const [action, text] of [
      ['drag', 'Drag to align this player with another row'],
      ['up', 'Move this player up one row'],
      ['down', 'Move this player down one row'],
      ['separate', 'Separate this player into a new unmatched row'],
    ] as const) {
      const tooltip = await loader.getHarness(
        MatTooltipHarness.with({ selector: `[data-player-action="${action}-sw-adam"]` }),
      );
      await tooltip.show();
      expect(await tooltip.getTooltipText()).toBe(text);
      await tooltip.hide();
    }
    const disabledUpButton = await loader.getHarness(
      MatButtonHarness.with({ selector: '[aria-label="Move Adam SW up one row"]' }),
    );
    expect(await disabledUpButton.isDisabled()).toBe(true);
    expect(
      element
        .querySelector('[data-player-action="drag-sw-adam"] button')
        ?.getAttribute('aria-label'),
    ).toBe('Drag Adam SW within the Soccerway column');
    expect((await axe.run(element)).violations).toEqual([]);
  });

  it('swaps, merges, and splits rows without losing players or retaining stale resolutions', async () => {
    const { fixture, element } = await createAlignmentFixture();
    await dropPlayer(fixture, 'group-b', 'eurofotbal', {
      groupId: 'group-a',
      playerId: 'ef-adam',
      sourceName: 'eurofotbal',
      canSeparate: true,
    });
    expect(playersInRow(element, 'group-a')).toEqual(['sw-adam', 'ef-bruno']);
    expect(playersInRow(element, 'group-b')).toEqual(['sw-bruno', 'ef-adam']);

    await dropPlayer(fixture, 'group-d', 'soccerway', {
      groupId: 'group-c',
      playerId: 'sw-carlo',
      sourceName: 'soccerway',
      canSeparate: false,
    });
    expect(element.querySelector('[data-group-id="group-c"]')).toBeNull();
    expect(playersInRow(element, 'group-d')).toEqual(['sw-carlo', 'ef-dora']);

    await dropPlayer(fixture, undefined, 'soccerway', {
      groupId: 'group-a',
      playerId: 'sw-adam',
      sourceName: 'soccerway',
      canSeparate: true,
    });
    expect(playersInRow(element, 'group-a')).toEqual(['ef-bruno']);
    const rows = readMatchGroups(fixture);
    expect(rows.at(-1)?.players.map(({ id }) => id)).toEqual(['sw-adam']);
    expect(rows.flatMap(({ players }) => players.map(({ id }) => id)).sort()).toEqual(
      [
        'ef-adam',
        'ef-bruno',
        'ef-dora',
        'ef-evan',
        'sw-adam',
        'sw-bruno',
        'sw-carlo',
        'sw-evan',
      ].sort(),
    );
    expect([...readSelectedPlayerGroupIds(fixture)].sort()).toEqual(
      rows.map(({ id }) => id).sort(),
    );
    expect(readPlayerResolutions(fixture)).toEqual({
      'group-e': { name: { mode: 'custom', value: 'Evan' } },
    });
  });

  it('provides keyboard-equivalent row movement and separation controls', async () => {
    const { fixture, element, loader } = await createAlignmentFixture();

    await (
      await loader.getHarness(
        MatButtonHarness.with({ selector: '[aria-label="Move Adam SW down one row"]' }),
      )
    ).click();
    await fixture.whenStable();
    expect(playersInRow(element, 'group-a')).toEqual(['sw-bruno', 'ef-adam']);
    expect(playersInRow(element, 'group-b')).toEqual(['sw-adam', 'ef-bruno']);
    expect(
      element.querySelector<HTMLButtonElement>(
        '[data-player-id="sw-adam"] [data-player-action^="drag-"] button',
      ),
    ).toBe(document.activeElement);

    await (
      await loader.getHarness(
        MatButtonHarness.with({ selector: '[aria-label="Separate Adam SW into a new row"]' }),
      )
    ).click();
    await fixture.whenStable();
    expect(
      readMatchGroups(fixture)
        .at(-1)
        ?.players.map(({ id }) => id),
    ).toEqual(['sw-adam']);
    expect(
      element.querySelector<HTMLButtonElement>(
        '[data-player-id="sw-adam"] [data-player-action^="drag-"] button',
      ),
    ).toBe(document.activeElement);
  });
});
