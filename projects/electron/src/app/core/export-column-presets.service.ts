import { DOCUMENT } from '@angular/common';
import { Service, inject, signal } from '@angular/core';

import type {
  EntityKind,
  ExportColumnMapping,
  ExportColumnSelection,
  ExportFieldNameConfiguration,
  ExportFieldNamePresetPreference,
  ExportFieldNameStyle,
  ExportVisibilityPresetPreference,
} from '../../../shared/contracts';
import {
  camelCaseExportFieldNames,
  cloneExportColumns,
  cloneExportFieldNames,
  createExportFieldNames,
  defaultExportColumns,
  exportColumnDefinitions,
  exportEntityKinds,
  exportFieldNamePattern,
  fullExportColumns,
  reservedExportFieldNames,
  snakeCaseExportFieldNames,
  validateExportColumns,
  validateExportFieldNames,
} from '../../../shared/export-schema';
import { DesktopApi } from './desktop-api';
import { ExportPresetCollection, newPresetMetadata } from './export-preset-collection';

export const EXPORT_COLUMN_PRESETS_STORAGE_KEY = 'qdb-downloader.export-column-presets';
export const defaultExportVisibilityPresetId = 'default';
export const fullExportVisibilityPresetId = 'full';
export const camelCaseExportFieldNamePresetId = 'camel-case';
export const snakeCaseExportFieldNamePresetId = 'snake-case';

export interface ExportVisibilityPreset extends ExportVisibilityPresetPreference {
  builtIn: boolean;
}
export interface ExportFieldNamePreset extends ExportFieldNamePresetPreference {
  builtIn: boolean;
}
interface LegacyPresetCollection {
  version: 1 | 2;
  presets: readonly LegacyPreset[];
}
interface LegacyPreset {
  id: string;
  name: string;
  columns: unknown;
}

const builtInVisibilityPresets = (): readonly ExportVisibilityPreset[] => [
  {
    id: defaultExportVisibilityPresetId,
    name: 'Default',
    columns: defaultExportColumns(),
    builtIn: true,
  },
  {
    id: fullExportVisibilityPresetId,
    name: 'Full',
    columns: fullExportColumns(),
    builtIn: true,
  },
];

const builtInFieldNamePresets = (): readonly ExportFieldNamePreset[] => [
  {
    id: camelCaseExportFieldNamePresetId,
    name: 'Camel case',
    fieldNames: camelCaseExportFieldNames(),
    builtIn: true,
  },
  {
    id: snakeCaseExportFieldNamePresetId,
    name: 'Snake case',
    fieldNames: snakeCaseExportFieldNames(),
    builtIn: true,
  },
];

const uniqueName = (name: string, existing: ReadonlySet<string>): string => {
  if (!existing.has(name.toLocaleLowerCase())) return name;
  let candidate = `${name} (custom)`;
  let suffix = 2;
  while (existing.has(candidate.toLocaleLowerCase())) {
    candidate = `${name} (custom ${suffix++})`;
  }
  return candidate;
};

@Service()
export class ExportColumnPresetsService {
  private readonly document = inject(DOCUMENT);
  private readonly desktopApi = inject(DesktopApi);
  private readonly loadingState = signal(true);
  private readonly errorState = signal<string | undefined>(undefined);
  private readonly visibility = new ExportPresetCollection<ExportVisibilityPresetPreference>({
    builtIns: builtInVisibilityPresets(),
    clone: ({ id, name, columns }) => ({ id, name, columns: cloneExportColumns(columns) }),
    valid: ({ columns }) => validateExportColumns(columns).length === 0,
    save: (presets) => this.desktopApi.updateExportVisibilityPresets(presets),
    error: this.errorState,
  });
  private readonly fieldNames = new ExportPresetCollection<ExportFieldNamePresetPreference>({
    builtIns: builtInFieldNamePresets(),
    clone: ({ id, name, fieldNames }) => ({
      id,
      name,
      fieldNames: cloneExportFieldNames(fieldNames),
    }),
    valid: ({ fieldNames }) => validateExportFieldNames(fieldNames).length === 0,
    save: (presets) => this.desktopApi.updateExportFieldNamePresets(presets),
    error: this.errorState,
  });

  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly visibilityPresets = this.visibility.presets;
  readonly fieldNamePresets = this.fieldNames.presets;

  private readonly initialization = this.initialize();

  whenInitialized(): Promise<void> {
    return this.initialization;
  }

  createVisibility(
    name: string,
    columns: ExportColumnSelection,
  ): Promise<ExportVisibilityPreset | undefined> {
    return this.visibility.create({ ...newPresetMetadata(name), columns });
  }

  updateVisibility(id: string, name: string, columns: ExportColumnSelection): Promise<boolean> {
    return this.visibility.update({ id, name, columns });
  }

  deleteVisibility(id: string): Promise<boolean> {
    return this.visibility.delete(id);
  }

  createFieldNames(
    name: string,
    fieldNames: ExportFieldNameConfiguration,
  ): Promise<ExportFieldNamePreset | undefined> {
    return this.fieldNames.create({ ...newPresetMetadata(name), fieldNames });
  }

  updateFieldNames(
    id: string,
    name: string,
    fieldNames: ExportFieldNameConfiguration,
  ): Promise<boolean> {
    return this.fieldNames.update({ id, name, fieldNames });
  }

  deleteFieldNames(id: string): Promise<boolean> {
    return this.fieldNames.delete(id);
  }

  hasVisibilityName(name: string, excludedId?: string): boolean {
    return this.visibility.hasName(name, excludedId);
  }

  hasFieldNameName(name: string, excludedId?: string): boolean {
    return this.fieldNames.hasName(name, excludedId);
  }

  private async initialize(): Promise<void> {
    const [visibilityResult, fieldNameResult] = await Promise.all([
      this.desktopApi.getExportVisibilityPresets(),
      this.desktopApi.getExportFieldNamePresets(),
    ]);
    const legacy = this.readLegacyCollection();
    const migrated = legacy ? this.splitLegacyCollection(legacy) : undefined;
    const visibilityInitialized = await this.visibility.initialize(
      visibilityResult,
      migrated?.visibility,
    );
    const fieldNamesInitialized = await this.fieldNames.initialize(
      fieldNameResult,
      migrated?.fieldNames,
    );

    this.completeMigration(legacy, visibilityInitialized && fieldNamesInitialized);
    this.loadingState.set(false);
  }

  private completeMigration(
    legacy: LegacyPresetCollection | undefined,
    initialized: boolean,
  ): void {
    if (!initialized) {
      this.errorState.set('Export presets could not be loaded or saved.');
      return;
    }
    if (!legacy) return;
    try {
      this.document.defaultView?.localStorage.removeItem(EXPORT_COLUMN_PRESETS_STORAGE_KEY);
    } catch {
      // The SQLite migration is complete even when legacy storage is unavailable.
    }
  }

  private readLegacyCollection(): LegacyPresetCollection | undefined {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(
        EXPORT_COLUMN_PRESETS_STORAGE_KEY,
      );
      if (!stored) return undefined;
      const value: unknown = JSON.parse(stored);
      if (typeof value !== 'object' || value === null) return undefined;
      const candidate = value as Record<string, unknown>;
      if (
        (candidate['version'] !== 1 && candidate['version'] !== 2) ||
        !Array.isArray(candidate['presets'])
      ) {
        return undefined;
      }
      return {
        version: candidate['version'],
        presets: candidate['presets'].filter(this.isLegacyPreset),
      };
    } catch {
      return undefined;
    }
  }

  private readonly isLegacyPreset = (value: unknown): value is LegacyPreset => {
    if (typeof value !== 'object' || value === null) return false;
    const candidate = value as Record<string, unknown>;
    return (
      typeof candidate['id'] === 'string' &&
      candidate['id'].startsWith('custom-') &&
      typeof candidate['name'] === 'string' &&
      typeof candidate['columns'] === 'object' &&
      candidate['columns'] !== null
    );
  };

  private splitLegacyCollection(collection: LegacyPresetCollection): {
    visibility: ExportVisibilityPresetPreference[];
    fieldNames: ExportFieldNamePresetPreference[];
  } {
    const visibility: ExportVisibilityPresetPreference[] = [];
    const fieldNames: ExportFieldNamePresetPreference[] = [];
    const ids = new Set<string>();
    const visibilityNames = new Set(
      builtInVisibilityPresets().map(({ name }) => name.toLocaleLowerCase()),
    );
    const fieldNameNames = new Set(
      builtInFieldNamePresets().map(({ name }) => name.toLocaleLowerCase()),
    );
    for (const preset of collection.presets) {
      const originalName = preset.name.trim();
      if (!originalName || ids.has(preset.id)) continue;
      ids.add(preset.id);
      const visibilityName = uniqueName(originalName, visibilityNames);
      const fieldNameName = uniqueName(originalName, fieldNameNames);
      visibilityNames.add(visibilityName.toLocaleLowerCase());
      fieldNameNames.add(fieldNameName.toLocaleLowerCase());
      visibility.push({
        id: preset.id,
        name: visibilityName,
        columns: this.legacyVisibility(preset.columns, collection.version),
      });
      fieldNames.push({
        id: preset.id,
        name: fieldNameName,
        fieldNames: this.legacyFieldNames(preset.columns, collection.version),
      });
    }
    return { visibility, fieldNames };
  }

  private legacyVisibility(value: unknown, version: 1 | 2): ExportColumnSelection {
    const source =
      typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    const defaults = defaultExportColumns();
    return {
      leagues: this.legacySelectedKeys('leagues', source['leagues'], defaults.leagues, version),
      teams: this.legacySelectedKeys('teams', source['teams'], defaults.teams, version),
      players: this.legacySelectedKeys('players', source['players'], defaults.players, version),
    };
  }

  private legacySelectedKeys<Entity extends EntityKind>(
    entity: Entity,
    value: unknown,
    fallback: ExportColumnSelection[Entity],
    version: 1 | 2,
  ): ExportColumnSelection[Entity] {
    if (!Array.isArray(value)) return [...fallback] as ExportColumnSelection[Entity];
    const selected = new Set(
      value.flatMap((item) => {
        if (version === 1 && typeof item === 'string') return [item];
        if (typeof item !== 'object' || item === null) return [];
        const sourceKey = (item as Record<string, unknown>)['sourceKey'];
        return typeof sourceKey === 'string' ? [sourceKey] : [];
      }),
    );
    const normalized = exportColumnDefinitions[entity]
      .filter(({ key }) => selected.has(key))
      .map(({ key }) => key) as ExportColumnSelection[Entity];
    return normalized.length > 0 ? normalized : ([...fallback] as ExportColumnSelection[Entity]);
  }

  private legacyFieldNames(value: unknown, version: 1 | 2): ExportFieldNameConfiguration {
    const source =
      typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    const style: ExportFieldNameStyle =
      version === 2 && source['nameStyle'] === 'snake_case' ? 'snake_case' : 'camelCase';
    const fieldNames = createExportFieldNames(style);
    if (version === 1) return fieldNames;
    for (const entity of exportEntityKinds) {
      this.applyLegacyAliases(entity, fieldNames, source[entity]);
    }
    return validateExportFieldNames(fieldNames).length === 0
      ? fieldNames
      : createExportFieldNames(style);
  }

  private applyLegacyAliases<Entity extends EntityKind>(
    entity: Entity,
    fieldNames: ExportFieldNameConfiguration,
    value: unknown,
  ): void {
    if (!Array.isArray(value)) return;
    const aliases = new Map<string, string>();
    const allowed = new Set<string>(exportColumnDefinitions[entity].map(({ key }) => key));
    const reserved = new Set(reservedExportFieldNames.map((name) => name.toLocaleLowerCase()));
    const aliasNames = new Set<string>();
    for (const item of value) {
      if (typeof item !== 'object' || item === null) continue;
      const mapping = item as Record<string, unknown>;
      const sourceKey = mapping['sourceKey'];
      const outputName = mapping['outputName'];
      if (
        typeof sourceKey !== 'string' ||
        typeof outputName !== 'string' ||
        !allowed.has(sourceKey) ||
        !exportFieldNamePattern.test(outputName) ||
        reserved.has(outputName.toLocaleLowerCase()) ||
        aliasNames.has(outputName.toLocaleLowerCase())
      ) {
        continue;
      }
      aliases.set(sourceKey, outputName);
      aliasNames.add(outputName.toLocaleLowerCase());
    }
    const used = new Set(aliasNames);
    fieldNames[entity] = (fieldNames[entity] as ExportColumnMapping[]).map((mapping) => {
      const alias = aliases.get(mapping.sourceKey);
      if (alias) return { ...mapping, outputName: alias };
      let outputName = mapping.outputName;
      if (used.has(outputName.toLocaleLowerCase())) {
        const baseName = `${outputName}_field`;
        outputName = baseName;
        let suffix = 2;
        while (used.has(outputName.toLocaleLowerCase())) {
          outputName = `${baseName}_${suffix++}`;
        }
      }
      used.add(outputName.toLocaleLowerCase());
      return { ...mapping, outputName };
    }) as ExportFieldNameConfiguration[Entity];
  }
}
