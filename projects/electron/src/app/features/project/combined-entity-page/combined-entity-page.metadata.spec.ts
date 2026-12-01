import { MatButtonHarness } from '@angular/material/button/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatTableHarness } from '@angular/material/table/testing';
import { MatTooltipHarness } from '@angular/material/tooltip/testing';

import axe from 'axe-core';

import { formatReferenceDate } from '../../../../../shared/reference-date';
import { formatEuroCurrency } from '../../../../../shared/ui-format';
import {
  league,
  player,
  renderPage,
  showCombinedColumns,
  team,
} from './combined-entity-page.testing';

describe('CombinedEntityPage — combined-entity-page.metadata', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('shows country and tier metadata for combined leagues', async () => {
    const { element, loader } = await renderPage('leagues', [
      league({
        countryName: 'England',
        countryCode2: 'GB',
        countryCode3: 'ENG',
        tier: 1,
      }),
      league({ id: 'league-2', name: 'Unknown League', teamCount: undefined }),
    ]);
    const table = await loader.getHarness(MatTableHarness);
    const header = (await table.getHeaderRows())[0];
    const rows = await table.getRows();

    expect(await header.getCellTextByIndex()).toEqual([
      '',
      'Name',
      'Sources',
      'Country',
      'Tier',
      'Teams',
      'Actions',
    ]);
    expect(await rows[0].getCellTextByColumnName()).toMatchObject({
      country: 'England',
      parent: '20',
      tier: '1',
    });
    expect(await rows[1].getCellTextByColumnName()).toMatchObject({
      country: '—',
      parent: '0',
      tier: '—',
    });

    const renderedRows = element.querySelectorAll('tbody tr');
    const flag = renderedRows[0].querySelector<HTMLImageElement>('app-country-flag img');
    expect(flag?.getAttribute('alt')).toBe('');
    expect(flag?.getAttribute('src')).toContain('flags/20x15/gb-eng.png');
    expect(renderedRows[1].querySelector('app-country-flag')).toBeNull();
    expect(element.querySelector('.mat-column-select')).not.toBeNull();
    expect((await axe.run(element)).violations).toEqual([]);
  });

  it('shows country and player counts without player metadata columns for combined teams', async () => {
    const { element, loader } = await renderPage('teams', [
      team({
        countryName: 'Czech Republic',
        countryCode2: 'CZ',
        countryCode3: 'CZE',
        playerCount: 24,
      }),
      team({ id: 'team-2', name: 'Reserve Team' }),
    ]);
    const table = await loader.getHarness(MatTableHarness);
    const header = (await table.getHeaderRows())[0];
    const rows = await table.getRows();

    expect(await header.getCellTextByIndex()).toEqual([
      '',
      'Name',
      'Sources',
      'Country',
      'Players',
      'Actions',
    ]);
    expect(await rows[0].getCellTextByColumnName()).toMatchObject({
      country: 'Czech Republic',
      playerCount: '24',
    });
    expect(await rows[1].getCellTextByColumnName()).toMatchObject({
      playerCount: '0',
    });
    expect(element.querySelector('.mat-column-tier')).toBeNull();
    expect(element.querySelector('.mat-column-jerseyNumber')).toBeNull();
    expect(element.querySelector('.mat-column-select')).not.toBeNull();
    expect(
      element.querySelector<HTMLImageElement>('.mat-column-country app-country-flag img')?.src,
    ).toContain('flags/20x15/cz.png');
  });

  it('links team import and recombination actions to the unified Import route', async () => {
    const { documentLoader, element, loader } = await renderPage('teams', [team()]);
    const importLink = element.querySelector<HTMLAnchorElement>('app-page-header a');

    expect(importLink?.textContent).toContain('Import teams');
    expect(importLink?.getAttribute('href')).toBe('/projects/project-id/combined/import');

    await (
      await loader.getHarness(
        MatButtonHarness.with({ selector: '[aria-label="Actions for Sparta Prague"]' }),
      )
    ).click();
    const menu = await documentLoader.getHarness(MatMenuHarness);
    expect(await (await menu.getItems({ text: /Recombine team/ }))[0].getText()).toContain(
      'Recombine team',
    );
    expect(
      document
        .querySelector<HTMLAnchorElement>('.mat-mdc-menu-panel a[href]')
        ?.getAttribute('href'),
    ).toBe('/projects/project-id/combined/import?teamId=team-1');
  });

  it('shows accessible status badges with team-specific tooltips', async () => {
    showCombinedColumns('teams', ['badge']);
    const { element, loader } = await renderPage('teams', [
      team(),
      team({ id: 'team-2', name: 'Missing Sources', needsReview: true }),
    ]);
    const table = await loader.getHarness(MatTableHarness);
    const rows = await table.getRows();

    expect((await rows[0].getCellTextByColumnName())['badge']).toContain('Ready');
    expect((await rows[1].getCellTextByColumnName())['badge']).toContain('Needs review');

    const [readyBadge, needsReviewBadge] = element.querySelectorAll<HTMLElement>(
      'app-combined-entity-status-badge span',
    );
    expect(readyBadge.getAttribute('tabindex')).toBe('0');
    expect(readyBadge.querySelector('mat-icon')?.textContent.trim()).toBe('check_circle');
    expect(needsReviewBadge.getAttribute('tabindex')).toBe('0');
    expect(needsReviewBadge.querySelector('mat-icon')?.textContent.trim()).toBe('warning');

    const [readyTooltip, needsReviewTooltip] = await loader.getAllHarnesses(MatTooltipHarness);
    await readyTooltip.show();
    expect(await readyTooltip.getTooltipText()).toBe(
      'All source teams and players linked to this project team are still available.',
    );
    await readyTooltip.hide();

    await needsReviewTooltip.show();
    expect(await needsReviewTooltip.getTooltipText()).toBe(
      'One or more source teams or players linked to this project team are missing. Review this project team.',
    );
    await needsReviewTooltip.hide();
    expect((await axe.run(element)).violations).toEqual([]);
  });

  it.each([
    {
      entity: 'leagues' as const,
      row: league({ needsReview: true }),
      tooltip:
        'One or more source leagues linked to this project league are missing. Review this project league.',
    },
    {
      entity: 'players' as const,
      row: player({ needsReview: true }),
      tooltip:
        'One or more source players linked to this project player are missing. Review this project player.',
    },
  ])('uses the $entity-specific review explanation', async ({ entity, row, tooltip }) => {
    showCombinedColumns(entity, ['badge']);
    const { loader } = await renderPage(entity, [row]);
    const statusTooltip = await loader.getHarness(MatTooltipHarness);

    await statusTooltip.show();
    expect(await statusTooltip.getTooltipText()).toBe(tooltip);
  });

  it('shows formatted player metadata and placeholders for missing values', async () => {
    const { element, loader } = await renderPage('players', [
      player({
        countryName: 'Senegal',
        countryCode2: 'SN',
        countryCode3: 'SEN',
        jerseyNumber: 9,
        position: 'ATTACKER',
        positionDetail: 'ST',
        birthdate: '1995-03-14',
        height: 183,
        foot: 'RIGHT',
        joined: '2024-07-01',
        contractExpires: '2027-06-30',
        marketValue: 12_500_000,
      }),
      player({
        id: 'player-2',
        name: 'Unknown Player',
      }),
    ]);
    const table = await loader.getHarness(MatTableHarness);
    const header = (await table.getHeaderRows())[0];
    const rows = await table.getRows();

    expect(await header.getCellTextByIndex()).toEqual([
      '',
      'Name',
      'Sources',
      'Country',
      'Number',
      'Position',
      'Position detail',
      'Birth date',
      'Height',
      'Foot',
      'Joined',
      'Contract until',
      'Market value',
      'Actions',
    ]);
    expect(await rows[0].getCellTextByColumnName()).toMatchObject({
      country: 'Senegal',
      jerseyNumber: '9',
      position: 'ATT',
      positionDetail: 'ST',
      birthdate: formatReferenceDate('1995-03-14'),
      height: '183 cm',
      foot: 'Right',
      joined: formatReferenceDate('2024-07-01'),
      contractExpires: formatReferenceDate('2027-06-30'),
      marketValue: formatEuroCurrency(12_500_000),
    });
    expect(await rows[1].getCellTextByColumnName()).toMatchObject({
      country: '—',
      jerseyNumber: '—',
      position: '—',
      positionDetail: '—',
      birthdate: '—',
      height: '—',
      foot: '—',
      joined: '—',
      contractExpires: '—',
      marketValue: '—',
    });

    const renderedRows = element.querySelectorAll('tbody tr');
    expect(
      renderedRows[0].querySelector('.mat-column-position abbr')?.getAttribute('aria-label'),
    ).toBe('Attacker');
    expect(
      renderedRows[0].querySelector('.mat-column-positionDetail abbr')?.getAttribute('aria-label'),
    ).toBe('Detailed position ST');
    expect(
      renderedRows[0].querySelector<HTMLImageElement>('.mat-column-country app-country-flag img')
        ?.src,
    ).toContain('flags/20x15/sn.png');
    expect(element.querySelector('.mat-column-tier')).toBeNull();
    expect((await axe.run(element)).violations).toEqual([]);
  });
});
