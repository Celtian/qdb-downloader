import type {
  ExportColumnSelection,
  ExportConfigurationPreference,
  ExportFieldNameConfiguration,
  ExportFieldNamePresetPreference,
  ExportVisibilityPresetPreference,
} from '../shared/contracts.js';
import {
  cloneExportColumns,
  cloneExportFieldNames,
  validateExportColumns,
  validateExportFieldNames,
} from '../shared/export-schema.js';
import { ApplicationError } from './errors.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const entities = ['leagues', 'teams', 'players'] as const;
const isMapping = (value: unknown): boolean => {
  if (!isRecord(value)) return false;
  return typeof value['sourceKey'] === 'string' && typeof value['outputName'] === 'string';
};

const isColumns = (value: unknown): value is ExportColumnSelection => {
  if (!isRecord(value)) return false;
  return entities.every(
    (entity) =>
      Array.isArray(value[entity]) && value[entity].every((key) => typeof key === 'string'),
  );
};

const isFieldNames = (value: unknown): value is ExportFieldNameConfiguration => {
  if (!isRecord(value)) return false;
  if (value['nameStyle'] !== 'camelCase' && value['nameStyle'] !== 'snake_case') return false;
  return entities.every((entity) => Array.isArray(value[entity]) && value[entity].every(isMapping));
};

function invalid(message: string): never {
  throw new ApplicationError({ code: 'INVALID_INPUT', message });
}

const validColumns = (value: unknown): value is ExportColumnSelection =>
  isColumns(value) && validateExportColumns(value).length === 0;
const validFieldNames = (value: unknown): value is ExportFieldNameConfiguration =>
  isFieldNames(value) && validateExportFieldNames(value).length === 0;

export const normalizeExportConfiguration = (value: unknown): ExportConfigurationPreference => {
  const message = 'Export configuration must be valid.';
  if (!isRecord(value)) invalid(message);
  const { dataset, format, columns, fieldNames } = value;
  if (dataset !== 'source' && dataset !== 'combined') invalid(message);
  if (format !== 'json' && format !== 'single-json' && format !== 'csv') invalid(message);
  if (!validColumns(columns) || !validFieldNames(fieldNames)) invalid(message);
  return {
    dataset,
    format,
    columns: cloneExportColumns(columns),
    fieldNames: cloneExportFieldNames(fieldNames),
  };
};

interface PresetMetadata {
  id: string;
  name: string;
}
interface PresetSchema<Preset extends PresetMetadata> {
  label: string;
  invalidFields: string;
  reservedIds: readonly string[];
  reservedNames: readonly string[];
  normalize: (value: Record<string, unknown>, metadata: PresetMetadata) => Preset;
}

const validMetadata = (preset: PresetMetadata): boolean => {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(preset.id)) return false;
  if (preset.name !== preset.name.trim()) return false;
  return preset.name.length > 0 && preset.name.length <= 60;
};

const validateMetadata = <Preset extends PresetMetadata>(
  presets: readonly Preset[],
  schema: PresetSchema<Preset>,
): void => {
  const ids = new Set(schema.reservedIds);
  const names = new Set(schema.reservedNames);
  for (const preset of presets) {
    const name = preset.name.toLocaleLowerCase();
    if (!validMetadata(preset) || ids.has(preset.id) || names.has(name)) {
      invalid('Export preset IDs and names must be valid and unique.');
    }
    ids.add(preset.id);
    names.add(name);
  }
};

const normalizePresets = <Preset extends PresetMetadata>(
  value: unknown,
  schema: PresetSchema<Preset>,
): Preset[] => {
  if (!Array.isArray(value)) invalid(`${schema.label} presets must be a collection.`);
  const presets = value.map((candidate: unknown) => {
    if (!isRecord(candidate)) invalid(schema.invalidFields);
    const { id, name } = candidate;
    if (typeof id !== 'string' || typeof name !== 'string') invalid(schema.invalidFields);
    return schema.normalize(candidate, { id, name });
  });
  validateMetadata(presets, schema);
  return presets;
};

const visibilitySchema: PresetSchema<ExportVisibilityPresetPreference> = {
  label: 'Visibility',
  invalidFields: 'Visibility presets contain invalid fields.',
  reservedIds: ['default', 'full'],
  reservedNames: ['default', 'full'],
  normalize: (candidate, metadata) => {
    const columns = candidate['columns'];
    if (!validColumns(columns)) invalid('Visibility presets contain invalid fields.');
    return { ...metadata, columns: cloneExportColumns(columns) };
  },
};
const fieldNameSchema: PresetSchema<ExportFieldNamePresetPreference> = {
  label: 'Field-name',
  invalidFields: 'Field-name presets contain invalid names.',
  reservedIds: ['camel-case', 'snake-case'],
  reservedNames: ['camel case', 'snake case'],
  normalize: (candidate, metadata) => {
    const fieldNames = candidate['fieldNames'];
    if (!validFieldNames(fieldNames)) invalid('Field-name presets contain invalid names.');
    return { ...metadata, fieldNames: cloneExportFieldNames(fieldNames) };
  },
};

export const normalizeVisibilityPresets = (value: unknown): ExportVisibilityPresetPreference[] =>
  normalizePresets(value, visibilitySchema);
export const normalizeFieldNamePresets = (value: unknown): ExportFieldNamePresetPreference[] =>
  normalizePresets(value, fieldNameSchema);
