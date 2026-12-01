import { MatButtonHarness } from '@angular/material/button/testing';

import type { League } from '../../../../../shared/contracts';

export const leagueRecord = (
  id: string,
  name: string,
  country?: { name: string; code2: string; code3: string },
): League => ({
  id,
  projectId: 'project-id',
  sourceName: 'transfermarkt',
  sourceId: id,
  name,
  countryName: country?.name,
  countryCode2: country?.code2,
  countryCode3: country?.code3,
  sourceUrl: `https://example.test/${id}`,
  teamCount: id === 'league-a' ? 20 : 16,
  playerCount: id === 'league-a' ? 500 : 300,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

export const filterButtonHarness = MatButtonHarness.with({
  selector: '[aria-label^="Open filters"]',
});

export {
  columnButtonHarness,
  createPage,
  projectSummary,
  selectAllCheckboxHarness,
  selectedActions,
} from './entity-table-page.testing';
export type { PageSetup } from './entity-table-page.testing';
