import type { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import axe from 'axe-core';

import type {
  CombineTeamCandidate,
  League,
  SourceName,
  TeamCombinationPreview,
} from '../../../../../shared/contracts';
import {
  candidate,
  createPage,
  emptyEntities,
  league,
  sourcePriority,
} from './combined-team-import.testing';

describe('CombinedTeamImportPage — automatic-matching', () => {
  it('automatically selects only a unique normalized and country-compatible team', async () => {
    const { api, fixture } = await createAutomaticMatchingFixture();
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const stepper = await loader.getHarness(MatStepperHarness);
    const soccerwayAutocomplete = await loader.getHarness(
      MatAutocompleteHarness.with({
        selector: '[aria-label="Search Soccerway teams"]',
      }),
    );

    await soccerwayAutocomplete.enterText('Artís');
    await soccerwayAutocomplete.selectOption({ text: /Artís—Brno/ });
    await fixture.whenStable();

    const {
      eurofotbalAutocomplete,
      eurofotbalLeagueAutocomplete,
      worldFootballAutocomplete,
      transfermarktAutocomplete,
    } = await automaticMatchAutocompletes(loader);
    expect(await eurofotbalAutocomplete.getValue()).toBe('ARTIS BRNO');
    expect(await eurofotbalLeagueAutocomplete.getValue()).toBe('Chance Liga');
    expect(await worldFootballAutocomplete.getValue()).toBe('');
    expect(await transfermarktAutocomplete.getValue()).toBe('');
    expect(element.textContent).toContain('Matched automatically from Soccerway');
    expect(element.textContent).toContain('2 providers selected');
    expect(element.textContent).toContain('1 matched automatically');
    expect(api.listCombineTeamCandidates).toHaveBeenCalledWith(
      'project',
      'artis',
      'eurofotbal',
      undefined,
      undefined,
    );
    const identifyPlayers = await loader.getHarness(
      MatButtonHarness.with({ text: 'Prepare import' }),
    );
    expect(await identifyPlayers.isDisabled()).toBe(false);
    expect((await axe.run(element)).violations).toEqual([]);

    await identifyPlayers.click();
    await fixture.whenStable();

    expect(api.previewTeamCombination).toHaveBeenCalledTimes(1);
    const stepsAfterIdentification = await stepper.getSteps();
    expect(await stepsAfterIdentification[0].isCompleted()).toBe(true);
    expect(await stepsAfterIdentification[1].isSelected()).toBe(true);

    await stepper.selectStep({ label: 'Source teams' });
    await (
      await loader.getHarness(
        MatButtonHarness.with({ selector: 'button[aria-label="Clear Soccerway team"]' }),
      )
    ).click();
    await fixture.whenStable();

    expect(await soccerwayAutocomplete.getValue()).toBe('');
    expect(await eurofotbalAutocomplete.getValue()).toBe('');
    expect(await eurofotbalLeagueAutocomplete.getValue()).toBe('');
    expect(element.textContent).not.toContain('Matched automatically from');
    expect(element.textContent).toContain('0 providers selected');
  });

  it('ignores automatic matches that finish after the anchor is cleared', async () => {
    const transfermarkt = candidate('tm-team', 'transfermarkt', 'Team A');
    const soccerway = candidate('sw-team', 'soccerway', 'Team A');
    const pendingResolvers: ((result: { ok: true; value: CombineTeamCandidate[] }) => void)[] = [];
    const api = {
      getSourcePriority: sourcePriority([
        'transfermarkt',
        'soccerway',
        'worldfootball',
        'eurofotbal',
      ]),
      listCombineTeamCandidates: vi.fn(
        (_projectId: string, search: string, sourceName: SourceName) => {
          if (sourceName === 'soccerway' && search) {
            return new Promise<{ ok: true; value: CombineTeamCandidate[] }>((resolve) => {
              pendingResolvers.push(resolve);
            });
          }
          return Promise.resolve({
            ok: true as const,
            value:
              sourceName === 'transfermarkt'
                ? [transfermarkt]
                : sourceName === 'soccerway'
                  ? [soccerway]
                  : [],
          });
        },
      ),
      listEntities: emptyEntities(),
    };
    const { fixture } = await createPage(api, {});
    const component = fixture.componentInstance as unknown as {
      selectTeam(sourceName: SourceName, event: { option: { value: CombineTeamCandidate } }): void;
      clearTeam(sourceName: SourceName): void;
      autoMatching(): boolean;
      selectedTeamIds(): Partial<Record<SourceName, string>>;
    };

    component.selectTeam('transfermarkt', { option: { value: transfermarkt } });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(component.autoMatching()).toBe(true);
    expect(pendingResolvers).toHaveLength(2);
    const element = fixture.nativeElement as HTMLElement;
    const identifyButton = [...element.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent.includes('Prepare import'),
    );
    expect(element.textContent).toContain('Finding matching teams in other providers');
    expect(identifyButton?.disabled).toBe(true);

    component.clearTeam('transfermarkt');
    for (const resolve of pendingResolvers) {
      resolve({ ok: true, value: [soccerway] });
    }
    await fixture.whenStable();

    expect(component.autoMatching()).toBe(false);
    expect(component.selectedTeamIds().transfermarkt).toBeUndefined();
    expect(component.selectedTeamIds().soccerway).toBeUndefined();
    expect(element.textContent).not.toContain('Matched automatically from');
  });
});

const automaticMatchingData = () => {
  const soccerwayLeague = league('sw-league', 'soccerway', 'Chance Liga');
  const eurofotbalLeague = league('ef-league', 'eurofotbal', 'Chance Liga');
  const soccerway = candidate('sw-team', 'soccerway', 'Artís—Brno', {
    leagueId: soccerwayLeague.id,
    leagueName: soccerwayLeague.name,
    countryCode2: 'cz',
    countryCode3: 'cze',
  });
  const eurofotbal = candidate('ef-team', 'eurofotbal', 'ARTIS BRNO', {
    leagueId: eurofotbalLeague.id,
    leagueName: eurofotbalLeague.name,
    countryCode2: 'CZ',
    countryCode3: 'CZE',
  });
  const linkedEurofotbal = candidate('ef-linked', 'eurofotbal', 'Artis / Brno', {
    countryCode2: 'CZ',
    combinedTeamId: 'different-combined-team',
    combinedTeamName: 'Other canonical team',
  });
  const ambiguousWorldFootball = [
    candidate('wf-team-one', 'worldfootball', 'Artis Brno', { countryCode2: 'CZ' }),
    candidate('wf-team-two', 'worldfootball', 'Artís / Brno', { countryCode2: 'CZ' }),
  ];
  const wrongCountry = candidate('tm-team', 'transfermarkt', 'Artis Brno', {
    countryCode2: 'SK',
    countryCode3: 'SVK',
  });
  const teams: Record<SourceName, CombineTeamCandidate[]> = {
    transfermarkt: [wrongCountry],
    soccerway: [soccerway],
    worldfootball: ambiguousWorldFootball,
    eurofotbal: [eurofotbal, linkedEurofotbal],
  };
  const leagues: Record<SourceName, League[]> = {
    transfermarkt: [],
    soccerway: [soccerwayLeague],
    worldfootball: [],
    eurofotbal: [eurofotbalLeague],
  };
  const preview: TeamCombinationPreview = {
    sourceTeams: [soccerway, eurofotbal],
    matchGroups: [],
    conflicts: [],
    sourceLeagues: [],
    combinedLeagues: [],
    existingResolutions: {},
    existingPlayerResolutions: {},
  };

  return { teams, leagues, preview };
};

const createAutomaticMatchingFixture = async () => {
  const { teams, leagues, preview } = automaticMatchingData();
  const api = {
    getSourcePriority: sourcePriority([
      'transfermarkt',
      'soccerway',
      'worldfootball',
      'eurofotbal',
    ]),
    listCombineTeamCandidates: vi.fn(
      (_projectId: string, _search: string, sourceName: SourceName) =>
        Promise.resolve({ ok: true as const, value: teams[sourceName] }),
    ),
    listEntities: vi.fn((request: { sourceNames?: SourceName[] }) => {
      const rows = leagues[request.sourceNames?.[0] ?? 'transfermarkt'];
      return Promise.resolve({
        ok: true as const,
        value: { rows, total: rows.length, pageIndex: 0, pageSize: 100 },
      });
    }),
    previewTeamCombination: vi.fn(() => Promise.resolve({ ok: true as const, value: preview })),
  };
  const { fixture } = await createPage(api, {});

  return { api, fixture };
};

const automaticMatchAutocompletes = async (loader: HarnessLoader) => {
  const eurofotbalAutocomplete = await loader.getHarness(
    MatAutocompleteHarness.with({
      selector: '[aria-label="Search Eurofotbal teams"]',
    }),
  );
  const eurofotbalLeagueAutocomplete = await loader.getHarness(
    MatAutocompleteHarness.with({
      selector: '[aria-label="Search Eurofotbal leagues"]',
    }),
  );
  const worldFootballAutocomplete = await loader.getHarness(
    MatAutocompleteHarness.with({
      selector: '[aria-label="Search WorldFootball teams"]',
    }),
  );
  const transfermarktAutocomplete = await loader.getHarness(
    MatAutocompleteHarness.with({
      selector: '[aria-label="Search Transfermarkt teams"]',
    }),
  );

  return {
    eurofotbalAutocomplete,
    eurofotbalLeagueAutocomplete,
    worldFootballAutocomplete,
    transfermarktAutocomplete,
  };
};
