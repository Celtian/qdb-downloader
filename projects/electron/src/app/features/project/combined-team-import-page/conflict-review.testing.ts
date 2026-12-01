import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';

import type {
  CombineTeamCandidate,
  FieldConflict,
  PlayerMatchGroup,
  SourceName,
  TeamCombinationPreview,
} from '../../../../../shared/contracts';
import { candidate, createPage, createPreviewApi, player } from './combined-team-import.testing';

type TeamCountryScenario = 'conflicting' | 'name-only' | 'code-only' | 'missing';

export const createConflictReviewFixture = async ({
  withoutConflicts = false,
  teamCountryScenario = 'conflicting',
}: {
  withoutConflicts?: boolean;
  teamCountryScenario?: TeamCountryScenario;
} = {}) => {
  const { preview } = conflictReviewData(withoutConflicts, teamCountryScenario);
  const api = createPreviewApi(preview, [
    'soccerway',
    'eurofotbal',
    'worldfootball',
    'transfermarkt',
  ]);
  const { fixture } = await createPage(api, { teamId: 'combined-team' });
  const loader = TestbedHarnessEnvironment.loader(fixture);
  await (await loader.getHarness(MatButtonHarness.with({ text: 'Prepare import' }))).click();
  await fixture.whenStable();
  await (await loader.getHarness(MatButtonHarness.with({ text: 'Review matches' }))).click();
  await fixture.whenStable();
  await (
    await loader.getHarness(
      MatButtonHarness.with({ text: withoutConflicts ? 'Review summary' : 'Resolve fields' }),
    )
  ).click();
  await fixture.whenStable();
  return { fixture, loader, element: fixture.nativeElement as HTMLElement };
};

const conflictReviewData = (
  withoutConflicts: boolean,
  teamCountryScenario: TeamCountryScenario,
) => {
  const teamCountries: Record<
    TeamCountryScenario,
    Partial<Record<SourceName, Pick<CombineTeamCandidate, 'countryName' | 'countryCode2'>>>
  > = countryScenarios();
  const countries = teamCountries[teamCountryScenario];
  const soccerway = candidate('sw-team', 'soccerway', 'Cesky Team', {
    combinedTeamId: 'combined-team',
    combinedTeamName: 'Český Team',
    ...countries.soccerway,
  });
  const eurofotbal = candidate(
    'ef-team',
    'eurofotbal',
    withoutConflicts ? 'Cesky Team' : 'Český Team',
    {
      combinedTeamId: 'combined-team',
      combinedTeamName: 'Český Team',
      ...countries.eurofotbal,
    },
  );
  const worldfootball = candidate('wf-team', 'worldfootball', 'Cesky Team', {
    combinedTeamId: 'combined-team',
    combinedTeamName: 'Český Team',
    ...countries.worldfootball,
  });
  const playerGroups: PlayerMatchGroup[] = conflictPlayerGroups(
    { soccerway, eurofotbal, worldfootball },
    withoutConflicts,
  );
  const teamConflicts = reviewTeamConflicts(withoutConflicts, teamCountryScenario);
  const preview: TeamCombinationPreview = {
    sourceTeams: [soccerway, eurofotbal, worldfootball],
    matchGroups: playerGroups,
    conflicts: teamConflicts,
    sourceLeagues: [],
    combinedLeagues: [],
    existingResolutions: {},
    existingPlayerResolutions: {},
  };

  return { preview };
};

const reviewTeamConflicts = (
  withoutConflicts: boolean,
  teamCountryScenario: TeamCountryScenario,
): FieldConflict[] =>
  withoutConflicts
    ? []
    : [
        {
          entity: 'team',
          entityId: 'team',
          field: 'name',
          values: [
            { sourceName: 'soccerway', value: 'Cesky Team' },
            { sourceName: 'eurofotbal', value: 'Český Team' },
            { sourceName: 'worldfootball', value: 'Cesky Team' },
          ],
          resolvedValue: 'Český Team',
        },
        ...(teamCountryScenario === 'conflicting'
          ? [
              {
                entity: 'team' as const,
                entityId: 'team',
                field: 'countryName',
                values: [
                  { sourceName: 'soccerway' as const, value: 'Czech Republic' },
                  { sourceName: 'eurofotbal' as const, value: 'Czechia' },
                  { sourceName: 'worldfootball' as const, value: 'Czechia' },
                ],
                resolvedValue: 'Czech Republic',
              },
            ]
          : []),
      ];

const countryScenarios = (): Record<
  TeamCountryScenario,
  Partial<Record<SourceName, Pick<CombineTeamCandidate, 'countryName' | 'countryCode2'>>>
> => ({
  conflicting: {
    soccerway: { countryName: 'Czech Republic', countryCode2: 'CZ' },
    eurofotbal: { countryName: 'Czechia', countryCode2: 'CZ' },
    worldfootball: { countryName: 'Czechia', countryCode2: 'CZ' },
  },
  'name-only': {
    soccerway: { countryName: 'Czechia' },
    eurofotbal: { countryName: 'Czechia' },
    worldfootball: { countryName: 'Czechia' },
  },
  'code-only': {
    soccerway: { countryCode2: 'CZ' },
    eurofotbal: { countryCode2: 'CZ' },
    worldfootball: { countryCode2: 'CZ' },
  },
  missing: {},
});

const conflictPlayerGroups = (
  {
    soccerway,
    eurofotbal,
    worldfootball,
  }: Record<'soccerway' | 'eurofotbal' | 'worldfootball', CombineTeamCandidate>,
  withoutConflicts: boolean,
): PlayerMatchGroup[] => [
  {
    id: 'group-a',
    players: withoutConflicts
      ? [player('sw-adam', 'David Simek', soccerway)]
      : [
          player('sw-adam', 'David Simek', soccerway, {
            position: 'DEFENDER',
            positionDetail: 'CB',
            height: 180,
            countryName: 'Czechia',
            countryCode2: 'CZ',
            joined: '2024-07-01',
            marketValue: 1_000_000,
            minutesPlayed: 1200,
          }),
          player('ef-adam', 'David Šimek', eurofotbal, {
            position: 'MIDFIELDER',
            positionDetail: 'CM',
            height: 181,
            countryName: 'Czechia',
          }),
          player('wf-adam', 'David Simek', worldfootball, {
            position: 'DEFENDER',
            positionDetail: 'CB',
            height: 180,
            countryName: 'Czechia',
          }),
        ],
    automatic: true,
    ambiguous: false,
  },
  {
    id: 'group-b',
    players: [
      player('wf-bruno', 'Bruno', worldfootball, {
        position: 'ATTACKER',
        jerseyNumber: 9,
      }),
    ],
    automatic: false,
    ambiguous: false,
  },
];
