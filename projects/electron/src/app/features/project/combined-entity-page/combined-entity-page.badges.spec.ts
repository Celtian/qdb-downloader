import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';

import {
  bulkManageBadgesButtonHarness,
  combinedBadge,
  player,
  renderPage,
  showCombinedColumns,
} from './combined-entity-page.testing';

describe('CombinedEntityPage — combined-entity-page.badges', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('renders combined custom badges and updates them for selected rows', async () => {
    showCombinedColumns('players', ['badge']);
    const { api, documentLoader, element, fixture, loader } = await renderPage('players', [
      player({ customBadges: [combinedBadge] }),
      player({ id: 'player-2', name: 'Bea Example' }),
    ]);
    expect(element.querySelector('.mat-column-badge app-custom-badge')?.textContent).toContain(
      'Manual review',
    );

    const rowCheckboxes = await loader.getAllHarnesses(
      MatCheckboxHarness.with({ selector: 'td.mat-column-select mat-checkbox' }),
    );
    await rowCheckboxes[0].check();
    await rowCheckboxes[1].check();
    await fixture.whenStable();
    await (await loader.getHarness(bulkManageBadgesButtonHarness)).click();
    const badgeCheckbox = await documentLoader.getHarness(
      MatCheckboxHarness.with({ label: /Manual review/ }),
    );
    expect(await badgeCheckbox.isIndeterminate()).toBe(true);
    await badgeCheckbox.check();
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply badges' }))
    ).click();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(api.updateCombinedEntityCustomBadges).toHaveBeenCalledWith({
        projectId: 'project-id',
        entity: 'players',
        ids: ['player-1', 'player-2'],
        addBadgeIds: ['combined-badge-review'],
        removeBadgeIds: [],
      }),
    );
  });

  it('updates combined custom badges from a row action', async () => {
    const { api, documentLoader, fixture, loader } = await renderPage('players', [player()]);
    await (
      await loader.getHarness(
        MatButtonHarness.with({ selector: '[aria-label="Actions for Adam Example"]' }),
      )
    ).click();
    const menu = await documentLoader.getHarness(MatMenuHarness);
    await (await menu.getItems({ text: /Manage badges/ }))[0].click();
    const badgeCheckbox = await documentLoader.getHarness(
      MatCheckboxHarness.with({ label: /Manual review/ }),
    );
    await badgeCheckbox.check();
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply badges' }))
    ).click();
    await fixture.whenStable();

    await vi.waitFor(() =>
      expect(api.updateCombinedEntityCustomBadges).toHaveBeenCalledWith({
        projectId: 'project-id',
        entity: 'players',
        ids: ['player-1'],
        addBadgeIds: ['combined-badge-review'],
        removeBadgeIds: [],
      }),
    );
  });
});
