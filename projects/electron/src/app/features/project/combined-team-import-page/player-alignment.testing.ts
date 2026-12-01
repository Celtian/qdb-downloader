import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatStepperHarness } from '@angular/material/stepper/testing';

import { expect, vi } from 'vitest';

import type { PlayerMatchGroup, TeamCombinationPreview } from '../../../../../shared/contracts';
import { candidate, createPage, createPreviewApi, player } from './combined-team-import.testing';

export const createAlignmentFixture = async () => {
  const { preview } = alignmentData();
  const api = {
    ...createPreviewApi(preview, ['soccerway', 'eurofotbal', 'transfermarkt', 'worldfootball']),
    commitTeamCombination: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        value: {
          team: { name: 'Team A' },
          players: [],
          addedPlayers: 1,
          updatedPlayers: 0,
          deletedPlayers: 0,
        },
      }),
    ),
  };
  const confetti = { celebrate: vi.fn() };
  const { fixture } = await createPage(api, { teamId: 'combined-team' }, confetti);
  const loader = TestbedHarnessEnvironment.loader(fixture);
  const stepper = await loader.getHarness(MatStepperHarness);
  await (await loader.getHarness(MatButtonHarness.with({ text: 'Prepare import' }))).click();
  await fixture.whenStable();
  expect(await (await stepper.getSteps())[1].isSelected()).toBe(true);
  await (await loader.getHarness(MatButtonHarness.with({ text: 'Review matches' }))).click();
  await fixture.whenStable();
  expect(await (await stepper.getSteps())[2].isSelected()).toBe(true);
  return { fixture, loader, element: fixture.nativeElement as HTMLElement, api, confetti };
};

const alignmentData = () => {
  const soccerway = candidate('sw-team', 'soccerway', 'Team A', {
    combinedTeamId: 'combined-team',
    combinedTeamName: 'Team A',
  });
  const eurofotbal = candidate('ef-team', 'eurofotbal', 'Team A', {
    combinedTeamId: 'combined-team',
    combinedTeamName: 'Team A',
  });
  const matchGroups = alignmentGroups(soccerway, eurofotbal);
  const preview: TeamCombinationPreview = {
    sourceTeams: [soccerway, eurofotbal],
    matchGroups,
    conflicts: [],
    sourceLeagues: [],
    combinedLeagues: [],
    existingResolutions: {},
    existingPlayerResolutions: {
      'group-a': { name: { mode: 'custom', value: 'Adam' } },
      'group-b': { name: { mode: 'custom', value: 'Bruno' } },
      'group-c': { name: { mode: 'custom', value: 'Carlo' } },
      'group-d': { name: { mode: 'custom', value: 'Dora' } },
      'group-e': { name: { mode: 'custom', value: 'Evan' } },
    },
  };

  return { preview };
};

const alignmentGroups = (
  soccerway: ReturnType<typeof candidate>,
  eurofotbal: ReturnType<typeof candidate>,
): PlayerMatchGroup[] => [
  {
    id: 'group-a',
    players: [
      player('sw-adam', 'Adam SW', soccerway, {
        countryName: 'Czechia',
        countryCode2: 'CZ',
        position: 'GOALKEEPER',
      }),
      player('ef-adam', 'Adam EF', eurofotbal, {
        countryName: 'Czechia',
        position: 'DEFENDER',
      }),
    ],
    automatic: true,
    ambiguous: false,
  },
  {
    id: 'group-b',
    players: [
      player('sw-bruno', 'Bruno SW', soccerway, {
        countryCode2: 'SK',
        position: 'MIDFIELDER',
      }),
      player('ef-bruno', 'Bruno EF', eurofotbal, {
        birthdate: undefined,
      }),
    ],
    automatic: true,
    ambiguous: false,
  },
  {
    id: 'group-c',
    players: [
      player('sw-carlo', 'Carlo SW', soccerway, {
        position: 'ATTACKER',
      }),
    ],
    automatic: false,
    ambiguous: false,
  },
  {
    id: 'group-d',
    players: [
      player('ef-dora', 'Dora EF', eurofotbal, {
        birthdate: undefined,
      }),
    ],
    automatic: false,
    ambiguous: false,
  },
  {
    id: 'group-e',
    players: [player('sw-evan', 'Evan SW', soccerway), player('ef-evan', 'Evan EF', eurofotbal)],
    automatic: false,
    ambiguous: false,
  },
];
