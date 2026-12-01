import type { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import { vi } from 'vitest';

import type {
  CombineTeamCandidate,
  League,
  PlayerSourceRecord,
  SourceName,
  TeamCombinationPreview,
} from '../../../../../shared/contracts';
import { candidate, createPage, league, sourcePriority } from './combined-team-import.testing';

export const createSourceSelectionFixture = async () => {
  const { teams, leagues, preview } = sourceSelectionData();
  const api = sourceSelectionApi({ teams, leagues, preview });
  const { fixture } = await createPage(api, {});
  const element = fixture.nativeElement as HTMLElement;
  const loader = TestbedHarnessEnvironment.loader(fixture);
  const stepper = await loader.getHarness(MatStepperHarness);

  const transfermarktLeagueAutocomplete = await autocomplete(
    loader,
    'Search Transfermarkt leagues',
  );
  const transfermarktTeamAutocomplete = await autocomplete(loader, 'Search Transfermarkt teams');
  const soccerwayTeamAutocomplete = await autocomplete(loader, 'Search Soccerway teams');
  const soccerwayLeagueAutocomplete = await autocomplete(loader, 'Search Soccerway leagues');
  const worldFootballTeamAutocomplete = await autocomplete(loader, 'Search WorldFootball teams');
  const eurofotbalTeamAutocomplete = await autocomplete(loader, 'Search Eurofotbal teams');
  const eurofotbalLeagueAutocomplete = await autocomplete(loader, 'Search Eurofotbal leagues');
  return {
    fixture,
    element,
    loader,
    stepper,
    api,
    transfermarktLeagueAutocomplete,
    transfermarktTeamAutocomplete,
    soccerwayTeamAutocomplete,
    soccerwayLeagueAutocomplete,
    worldFootballTeamAutocomplete,
    eurofotbalTeamAutocomplete,
    eurofotbalLeagueAutocomplete,
  };
};
export type SourceSelectionFixture = Awaited<ReturnType<typeof createSourceSelectionFixture>>;
const sourceSelectionData = () => {
  const transfermarktLeague = league('tm-league', 'transfermarkt', 'Czech First League', {
    countryName: 'Czechia',
    countryCode2: 'CZ',
    tier: 1,
  });
  const transfermarktSecondLeague = secondTransfermarktLeague();
  const soccerwayLeague = league('sw-league', 'soccerway', 'Czech First League', {
    countryName: 'Czechia',
    countryCode2: 'CZ',
    tier: 1,
  });
  const transfermarkt = candidate('tm-team', 'transfermarkt', 'Team A', {
    leagueId: transfermarktLeague.id,
    leagueName: transfermarktLeague.name,
    countryName: 'Czechia',
    countryCode2: 'CZ',
  });
  const soccerway = candidate('sw-team', 'soccerway', 'Team A', {
    leagueId: soccerwayLeague.id,
    leagueName: soccerwayLeague.name,
    countryName: 'Czechia',
    countryCode2: 'CZ',
  });
  const linkedTeam = candidate('wf-team', 'worldfootball', 'Used Team', {
    combinedTeamId: 'another-combined-team',
    combinedTeamName: 'Already Combined',
  });
  const unassignedTeam = candidate('ef-team', 'eurofotbal', 'Unassigned Team', {
    countryName: 'Czechia',
    countryCode2: 'CZ',
  });
  const leagues: Record<SourceName, League[]> = {
    transfermarkt: [transfermarktLeague, transfermarktSecondLeague],
    soccerway: [soccerwayLeague],
    worldfootball: [],
    eurofotbal: [],
  };
  const teams: Record<SourceName, CombineTeamCandidate[]> = {
    transfermarkt: [transfermarkt],
    soccerway: [soccerway],
    worldfootball: [linkedTeam],
    eurofotbal: [unassignedTeam],
  };
  const players = sourceSelectionPlayers(transfermarkt, soccerway);

  const preview: TeamCombinationPreview = {
    sourceTeams: [transfermarkt, soccerway],
    matchGroups: [
      {
        id: 'group',
        players,
        automatic: true,
        ambiguous: false,
      },
    ],
    conflicts: [],
    sourceLeagues: [],
    combinedLeagues: [],
    existingResolutions: {},
    existingPlayerResolutions: {},
  };

  return { teams, leagues, preview };
};

const sourceSelectionPlayers = (
  transfermarkt: CombineTeamCandidate,
  soccerway: CombineTeamCandidate,
): PlayerSourceRecord[] => [
  {
    id: 'tm-player',
    sourceName: 'transfermarkt',
    sourceId: 'tm-player',
    teamId: transfermarkt.id,
    teamName: transfermarkt.name,
    name: 'Player One',
  },
  {
    id: 'sw-player',
    sourceName: 'soccerway',
    sourceId: 'sw-player',
    teamId: soccerway.id,
    teamName: soccerway.name,
    name: 'Player One',
  },
];

const sourceSelectionApi = ({
  teams,
  leagues,
  preview,
}: ReturnType<typeof sourceSelectionData>) => ({
  getSourcePriority: sourcePriority(['transfermarkt', 'soccerway', 'worldfootball', 'eurofotbal']),
  listCombineTeamCandidates: vi.fn(
    (
      _projectId: string,
      search: string,
      sourceName: SourceName,
      _combinedTeamId?: string,
      leagueId?: string,
    ) =>
      Promise.resolve({
        ok: true as const,
        value: teams[sourceName].filter(
          (team) =>
            (!leagueId || team.leagueId === leagueId) &&
            team.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
        ),
      }),
  ),
  listEntities: vi.fn(
    (request: {
      sourceNames?: SourceName[];
      search: string;
      pageIndex: number;
      pageSize: number;
    }) => {
      const sourceName = request.sourceNames?.[0] ?? 'transfermarkt';
      const search = request.search.toLocaleLowerCase();
      const rows = leagues[sourceName].filter(
        (item) =>
          item.name.toLocaleLowerCase().includes(search) ||
          item.sourceId.toLocaleLowerCase().includes(search) ||
          item.countryName?.toLocaleLowerCase().includes(search),
      );
      return Promise.resolve({
        ok: true as const,
        value: {
          rows,
          total: rows.length,
          pageIndex: request.pageIndex,
          pageSize: request.pageSize,
        },
      });
    },
  ),
  getEntity: vi.fn(),
  previewTeamCombination: vi.fn(() => Promise.resolve({ ok: true as const, value: preview })),
});

const autocomplete = (loader: HarnessLoader, label: string) =>
  loader.getHarness(MatAutocompleteHarness.with({ selector: '[aria-label="' + label + '"]' }));

const secondTransfermarktLeague = () =>
  league('tm-league-two', 'transfermarkt', 'Czech Second League', {
    countryName: 'Czechia',
    countryCode2: 'CZ',
    tier: 2,
  });
