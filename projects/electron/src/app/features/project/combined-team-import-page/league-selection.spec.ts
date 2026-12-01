import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatRadioButtonHarness } from '@angular/material/radio/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import type {
  CombineTeamCandidate,
  CombinedLeague,
  League,
  SourceName,
  TeamCombinationPreview,
} from '../../../../../shared/contracts';
import { candidate, createPage, league, sourcePriority } from './combined-team-import.testing';

describe('CombinedTeamImportPage — league-selection', () => {
  it('preselects a detected combined league and shows its flag and tier metadata', async () => {
    const { teams, leagues, preview } = detectedLeagueData();
    const api = {
      getSourcePriority: sourcePriority([
        'transfermarkt',
        'soccerway',
        'worldfootball',
        'eurofotbal',
      ]),
      listCombineTeamCandidates: vi.fn(
        (_projectId: string, _search: string, sourceName: SourceName) =>
          Promise.resolve({
            ok: true as const,
            value: teams[sourceName] ? [teams[sourceName]] : [],
          }),
      ),
      listEntities: vi.fn((request: { sourceNames?: SourceName[] }) => {
        const sourceName = request.sourceNames?.[0];
        const rows = sourceName && leagues[sourceName] ? [leagues[sourceName]] : [];
        return Promise.resolve({
          ok: true as const,
          value: { rows, total: rows.length, pageIndex: 0, pageSize: 100 },
        });
      }),
      previewTeamCombination: vi.fn(() => Promise.resolve({ ok: true as const, value: preview })),
    };
    const { fixture } = await createPage(api, { teamId: 'combined-team' });
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);

    await (await loader.getHarness(MatButtonHarness.with({ text: 'Prepare import' }))).click();
    await fixture.whenStable();

    const existingLeagueMode = await loader.getHarness(
      MatRadioButtonHarness.with({ label: 'Use an existing project league' }),
    );
    expect(await existingLeagueMode.isChecked()).toBe(true);

    const combinedLeagueSelect = await loader.getHarness(MatSelectHarness);
    expect(await combinedLeagueSelect.getValueText()).toMatch(/Chance Liga.*Tier 1/);
    expect(
      element.querySelector<HTMLImageElement>('.mat-mdc-select-value app-country-flag img')?.src,
    ).toContain('/flags/20x15/cz.png');
    await combinedLeagueSelect.open();
    expect(
      await Promise.all(
        (await combinedLeagueSelect.getOptions()).map((option) => option.getText()),
      ),
    ).toEqual(['Chance Liga Tier 1', 'League without metadata Tier not set']);
    expect(
      [...document.querySelectorAll<HTMLImageElement>('.mat-mdc-option app-country-flag img')].map(
        ({ src }) => src,
      ),
    ).toEqual([expect.stringContaining('/flags/20x15/cz.png')]);
    await combinedLeagueSelect.clickOptions({ text: /League without metadata/ });
    await fixture.whenStable();

    expect(await combinedLeagueSelect.getValueText()).toMatch(
      /League without metadata.*Tier not set/,
    );
    expect(element.querySelector('.mat-mdc-select-value app-country-flag')).toBeNull();
    expect((await axe.run(element)).violations).toEqual([]);
  });

  it('starts recombination at source teams with existing links preselected', async () => {
    const linkedLeague = league('tm-league', 'transfermarkt', 'Czech First League');
    const linkedTeam: CombineTeamCandidate = {
      ...candidate('tm-team', 'transfermarkt', 'Team A', {
        leagueId: linkedLeague.id,
        leagueName: linkedLeague.name,
      }),
      combinedTeamId: 'combined-team',
      combinedTeamName: 'Team A',
    };
    const api = {
      getSourcePriority: sourcePriority([
        'transfermarkt',
        'soccerway',
        'worldfootball',
        'eurofotbal',
      ]),
      listCombineTeamCandidates: vi.fn(
        (_projectId: string, _search: string, sourceName: SourceName) =>
          Promise.resolve({
            ok: true as const,
            value: sourceName === 'transfermarkt' ? [linkedTeam] : [],
          }),
      ),
      listEntities: vi.fn((request: { sourceNames?: SourceName[] }) =>
        Promise.resolve({
          ok: true as const,
          value: {
            rows: request.sourceNames?.[0] === 'transfermarkt' ? [linkedLeague] : [],
            total: request.sourceNames?.[0] === 'transfermarkt' ? 1 : 0,
            pageIndex: 0,
            pageSize: 100,
          },
        }),
      ),
    };
    const { fixture } = await createPage(api, { teamId: 'combined-team' });
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);

    expect(element.querySelector('h1')?.textContent).toContain('Recombine team');
    expect(element.textContent).toContain('Existing linked teams are preselected.');
    expect(await Promise.all((await stepper.getSteps()).map((step) => step.getLabel()))).toEqual([
      'Source teams',
      'League',
      'Summary',
    ]);
    const teamAutocomplete = await loader.getHarness(
      MatAutocompleteHarness.with({
        selector: '[aria-label="Search Transfermarkt teams"]',
      }),
    );
    const leagueAutocomplete = await loader.getHarness(
      MatAutocompleteHarness.with({
        selector: '[aria-label="Search Transfermarkt leagues"]',
      }),
    );
    expect(await teamAutocomplete.getValue()).toBe('Team A');
    expect(await leagueAutocomplete.getValue()).toBe('Czech First League');
    expect(element.textContent).not.toContain('Matched automatically from');
    expect(element.textContent).toContain('1 providers selected');
  });
});

const detectedLeagueData = () => {
  const transfermarktLeague = league('tm-league', 'transfermarkt', 'Chance Liga');
  const soccerwayLeague = league('sw-league', 'soccerway', 'Chance Liga');
  const transfermarkt = candidate('tm-team', 'transfermarkt', 'Team A', {
    leagueId: transfermarktLeague.id,
    leagueName: transfermarktLeague.name,
    combinedTeamId: 'combined-team',
    combinedTeamName: 'Team A',
  });
  const soccerway = candidate('sw-team', 'soccerway', 'Team A', {
    leagueId: soccerwayLeague.id,
    leagueName: soccerwayLeague.name,
    combinedTeamId: 'combined-team',
    combinedTeamName: 'Team A',
  });
  const detectedLeague: CombinedLeague = {
    id: 'combined-league',
    projectId: 'project',
    name: 'Chance Liga',
    tier: 1,
    countryName: 'Czechia',
    countryCode2: 'CZ',
    countryCode3: 'CZE',
    sources: [],
    needsReview: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const leagueWithoutMetadata: CombinedLeague = {
    id: 'combined-league-without-metadata',
    projectId: 'project',
    name: 'League without metadata',
    sources: [],
    needsReview: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const preview: TeamCombinationPreview = {
    sourceTeams: [transfermarkt, soccerway],
    matchGroups: [],
    conflicts: [],
    sourceLeagues: [transfermarktLeague, soccerwayLeague],
    combinedLeagues: [detectedLeague, leagueWithoutMetadata],
    detectedCombinedLeagueId: detectedLeague.id,
    existingResolutions: {},
    existingPlayerResolutions: {},
  };
  const teams: Partial<Record<SourceName, CombineTeamCandidate>> = {
    transfermarkt,
    soccerway,
  };
  const leagues: Partial<Record<SourceName, League>> = {
    transfermarkt: transfermarktLeague,
    soccerway: soccerwayLeague,
  };

  return { teams, leagues, preview };
};
