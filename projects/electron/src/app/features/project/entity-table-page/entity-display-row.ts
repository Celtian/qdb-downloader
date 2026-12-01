import {
  type Entity,
  type PlayerFoot,
  type PlayerPosition,
  type PlayerPositionDetail,
  isSourceName,
  playerPositionDetails,
  sourceLabels,
} from '../../../../../shared/contracts';
import type { CustomBadge } from '../../../../../shared/custom-badge';
import {
  type EntityStatus,
  type EntityStatusSettings,
  deriveEntityStatuses,
} from '../../../../../shared/entity-status';
import { findFootballCountryByCode3 } from '../../../../../shared/football-countries';
import { formatReferenceDate } from '../../../../../shared/reference-date';
import {
  formatEuroCurrency,
  formatUiNumber,
  formatUiTimestamp,
} from '../../../../../shared/ui-format';
import { positionBadgeDetails } from '../../../shared/position-badge/position-badge';
import type { EntityColumnDefinition } from './entity-table-columns';

export interface DisplayRow {
  id: string;
  entity: Entity;
  statuses: readonly EntityStatus[];
  customBadges: readonly CustomBadge[];
  countryCode?: string;
  position?: PlayerPosition;
  positionDetail?: PlayerPositionDetail;
  sourceLabel?: string;
  sourceUrl?: string;
  cells: Record<string, string | number | undefined>;
}

const footLabels: Record<PlayerFoot, string> = {
  LEFT: 'Left',
  RIGHT: 'Right',
};

export function isPlayerPosition(value: unknown): value is PlayerPosition {
  return typeof value === 'string' && value in positionBadgeDetails;
}

export function isPlayerPositionDetail(value: unknown): value is PlayerPositionDetail {
  return typeof value === 'string' && playerPositionDetails.includes(value as PlayerPositionDetail);
}

export function isPlayerFoot(value: unknown): value is PlayerFoot {
  return typeof value === 'string' && value in footLabels;
}

export function isHttpsUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('https://');
}

type CellValue = string | number | undefined;
type CellFormatter<Value> = (value: Value) => CellValue;

const textFormatters: Partial<Record<string, CellFormatter<string>>> = {
  createdAt: formatUiTimestamp,
  updatedAt: formatUiTimestamp,
  birthdate: formatReferenceDate,
  joined: formatReferenceDate,
  contractExpires: formatReferenceDate,
  position: (value) => (isPlayerPosition(value) ? positionBadgeDetails[value].abbreviation : value),
  sourceName: (value) => (isSourceName(value) ? sourceLabels[value] : value),
  foot: (value) => (isPlayerFoot(value) ? footLabels[value] : value),
};
const numberFormatters: Partial<Record<string, CellFormatter<number>>> = {
  height: (value) => `${formatUiNumber(value)} cm`,
  weight: (value) => `${formatUiNumber(value)} kg`,
  marketValue: formatEuroCurrency,
  playerCount: formatUiNumber,
  teamCount: formatUiNumber,
};

export const formatEntityCell = (column: string, value: unknown): CellValue => {
  if (typeof value === 'string') return textFormatters[column]?.(value) ?? value;
  if (typeof value === 'number') return numberFormatters[column]?.(value) ?? value;
  if (typeof value === 'boolean') return String(value);
  return undefined;
};

const countryCode = (record: Record<string, unknown>): string | undefined => {
  if (typeof record['countryCode3'] === 'string') {
    return findFootballCountryByCode3(record['countryCode3'])?.flagCode;
  }
  return typeof record['countryCode2'] === 'string' ? record['countryCode2'] : undefined;
};

interface DisplayRowContext {
  columns: readonly EntityColumnDefinition[];
  referenceDate: string | undefined;
  now: Date;
  statusSettings: EntityStatusSettings;
}

export const toEntityDisplayRow = (entity: Entity, context: DisplayRowContext): DisplayRow => {
  const record = entity as unknown as Record<string, unknown>;
  const cells: DisplayRow['cells'] = {};
  for (const { key } of context.columns) {
    const sourceKey = key === 'leagueCountry' || key === 'teamCountry' ? 'countryName' : key;
    cells[key] = formatEntityCell(key, record[sourceKey]);
  }
  return {
    id: entity.id,
    entity,
    statuses: deriveEntityStatuses(
      entity,
      context.referenceDate,
      context.now,
      context.statusSettings,
    ),
    customBadges: entity.customBadges ?? [],
    countryCode: countryCode(record),
    position: isPlayerPosition(record['position']) ? record['position'] : undefined,
    positionDetail: isPlayerPositionDetail(record['positionDetail'])
      ? record['positionDetail']
      : undefined,
    sourceLabel: isSourceName(record['sourceName'])
      ? sourceLabels[record['sourceName']]
      : undefined,
    sourceUrl: isHttpsUrl(record['sourceUrl']) ? record['sourceUrl'] : undefined,
    cells,
  };
};
