import { TestKey } from '@angular/cdk/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatDialogHarness } from '@angular/material/dialog/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatTableHarness } from '@angular/material/table/testing';

import axe from 'axe-core';

import { formatUiTimestamp } from '../../../../../shared/ui-format';
import { combinedEntityColumnPreferenceKey } from './combined-entity-column-preferences';
import {
  league,
  player,
  renderPage,
  showCombinedColumns,
  team,
} from './combined-entity-page.testing';

describe('CombinedEntityPage — combined-entity-page', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('uses the source-table card structure and player table sizing', async () => {
    const { element, loader } = await renderPage('players', []);
    const card = element.querySelector('mat-card');
    const table = element.querySelector('table');
    const emptyCell = element.querySelector<HTMLTableCellElement>('tr.mat-mdc-no-data-row td');

    expect(card).not.toBeNull();
    expect(element.querySelector('app-page-header p')?.textContent).toContain('Combined data');
    expect(element.querySelector('h1')?.textContent).toContain('Players');
    expect(card?.querySelector(':scope > div:first-child')).not.toBeNull();
    expect(table?.parentElement).not.toBeNull();
    expect(card?.contains(table)).toBe(true);
    expect(card?.querySelector('mat-paginator')).not.toBeNull();
    expect(table?.classList.contains('min-w-448')).toBe(true);
    expect(emptyCell?.colSpan).toBe(14);
    expect(emptyCell?.textContent).toContain('No project players match the current filters.');
    expect(await (await loader.getHarness(MatPaginatorHarness)).getPageSize()).toBe(25);
  });

  it('applies, persists, cancels, and resets combined column layouts from the finder', async () => {
    const { documentLoader, element, fixture, loader } = await renderPage('players', [player()]);
    const columnButton = await loader.getHarness(
      MatButtonHarness.with({ selector: '[aria-label^="Choose columns"]' }),
    );
    expect(await (await columnButton.host()).getAttribute('aria-label')).toBe(
      'Choose columns, 4 hidden',
    );

    await columnButton.click();
    const dialog = await documentLoader.getHarness(MatDialogHarness);
    expect(await dialog.getAriaLabelledby()).toBe('entity-column-title');
    const name = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Name' }));
    const actions = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Actions' }));
    const badges = await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Badges' }));
    expect(await name.isDisabled()).toBe(true);
    expect(await actions.isDisabled()).toBe(true);
    const overlay = document.querySelector<HTMLElement>('.cdk-overlay-container');
    if (!overlay) throw new Error('Combined columns drawer overlay was not created.');
    expect((await axe.run(overlay)).violations).toEqual([]);

    await badges.check();
    const badgeHandle = await documentLoader.getHarness(
      MatButtonHarness.with({ selector: 'button[aria-label="Reorder Badges column"]' }),
    );
    await (await badgeHandle.host()).sendKeys(TestKey.DOWN_ARROW);
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();

    await vi.waitFor(() => expect(element.querySelector('.mat-column-badge')).not.toBeNull());
    expect(await (await columnButton.host()).getAttribute('aria-label')).toBe(
      'Choose columns, 3 hidden',
    );
    const stored = JSON.parse(
      window.localStorage.getItem(combinedEntityColumnPreferenceKey('players')) ?? '{}',
    ) as { order: string[]; visible: string[] };
    expect(stored.order.slice(0, 4)).toEqual(['name', 'parent', 'badge', 'sources']);
    expect(stored.visible).toContain('badge');

    await columnButton.click();
    await (await documentLoader.getHarness(MatCheckboxHarness.with({ label: 'Badges' }))).uncheck();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Cancel' }))).click();
    await fixture.whenStable();
    expect(element.querySelector('.mat-column-badge')).not.toBeNull();

    await columnButton.click();
    await (
      await documentLoader.getHarness(MatButtonHarness.with({ text: 'Reset to defaults' }))
    ).click();
    await (await documentLoader.getHarness(MatButtonHarness.with({ text: 'Apply' }))).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(element.querySelector('.mat-column-badge')).toBeNull());
    expect(element.querySelector('.mat-column-select')).not.toBeNull();
    expect(await (await columnButton.host()).getAttribute('aria-label')).toBe(
      'Choose columns, 4 hidden',
    );
  });

  it('shows the optional created timestamp before the updated timestamp', async () => {
    const createdAt = '2026-01-01T10:00:00.000Z';
    const updatedAt = '2026-01-02T10:00:00.000Z';
    showCombinedColumns('players', ['created', 'updated']);

    const { loader } = await renderPage('players', [player({ createdAt, updatedAt })]);
    const table = await loader.getHarness(MatTableHarness);
    const header = (await table.getHeaderRows())[0];
    const headerText = await header.getCellTextByIndex();
    const rowText = await (await table.getRows())[0].getCellTextByColumnName();
    const normalizeWhitespace = (value: string | undefined): string | undefined =>
      value?.replace(/\s/g, ' ');

    expect(headerText.indexOf('Created')).toBe(headerText.indexOf('Updated') - 1);
    expect(normalizeWhitespace(rowText['created'])).toBe(formatUiTimestamp(createdAt));
    expect(normalizeWhitespace(rowText['updated'])).toBe(formatUiTimestamp(updatedAt));
  });

  it('links a combined league name to its filtered teams', async () => {
    const { api, element, fixture, router } = await renderPage('leagues', [league()]);
    const nameLink = element.querySelector<HTMLAnchorElement>('.mat-column-name a');

    expect(nameLink?.textContent).toContain('Premier League');
    expect(nameLink?.getAttribute('href')).toBe(
      '/projects/project-id/combined/teams?leagueId=league-1',
    );

    nameLink?.click();
    await fixture.whenStable();

    expect(router.url).toBe('/projects/project-id/combined/teams?leagueId=league-1');
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entity: 'teams',
        leagueIds: ['league-1'],
      }),
    );
  });

  it('links a combined team name to its filtered players', async () => {
    const { api, element, fixture, router } = await renderPage('teams', [team()]);
    const nameLink = element.querySelector<HTMLAnchorElement>('.mat-column-name a');

    expect(nameLink?.textContent).toContain('Sparta Prague');
    expect(nameLink?.getAttribute('href')).toBe(
      '/projects/project-id/combined/players?teamId=team-1',
    );

    nameLink?.click();
    await fixture.whenStable();

    expect(router.url).toBe('/projects/project-id/combined/players?teamId=team-1');
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entity: 'players',
        teamIds: ['team-1'],
      }),
    );
  });

  it('keeps combined player names as plain text', async () => {
    const { element } = await renderPage('players', [player()]);
    const nameCell = element.querySelector<HTMLElement>('tbody .mat-column-name');

    expect(nameCell?.textContent).toContain('Adam Example');
    expect(nameCell?.querySelector('a')).toBeNull();
  });

  it('reacts to direct and subsequent parent-filter URL changes', async () => {
    const { api, fixture, harness } = await renderPage('teams', [team()], 1, undefined, undefined, {
      leagueId: ['league-1'],
    });

    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ leagueIds: ['league-1'] }),
    );

    await harness.navigateByUrl('/projects/project-id/combined/teams?leagueId=league-2');
    await fixture.whenStable();
    expect(api.listCombinedEntities).toHaveBeenLastCalledWith(
      expect.objectContaining({ leagueIds: ['league-2'], pageIndex: 0 }),
    );

    await harness.navigateByUrl('/projects/project-id/combined/teams');
    await fixture.whenStable();
    expect(api.listCombinedEntities.mock.calls.at(-1)?.[0]).not.toHaveProperty('leagueIds');
  });

  it('keeps load feedback inside the table card', async () => {
    const { element } = await renderPage('leagues', [], 0, 'Combined leagues unavailable.');
    const card = element.querySelector('mat-card');
    const error = element.querySelector<HTMLElement>('[role="alert"]');

    expect(error?.textContent).toContain('Combined leagues unavailable.');
    expect(card?.contains(error)).toBe(true);
  });
});
