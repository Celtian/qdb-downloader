import type { DatabaseSync } from 'node:sqlite';

import { defaultSourcePriority, normalizeSourcePriority } from '../shared/combined-data.js';
import type {
  ExportConfigurationPreference,
  ExportFieldNamePresetPreference,
  ExportVisibilityPresetPreference,
  SourceName,
} from '../shared/contracts.js';
import { ApplicationError } from './errors.js';
import {
  normalizeExportConfiguration,
  normalizeFieldNamePresets,
  normalizeVisibilityPresets,
} from './export-preference-validation.js';

export class ApplicationPreferences {
  constructor(private readonly database: DatabaseSync) {}

  getExportDestination(): string | undefined {
    return this.readText('export_destination');
  }

  setExportDestination(destination: string): void {
    if (!destination.trim())
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Choose a valid export folder.',
      });
    this.writeText('export_destination', destination);
  }

  getExportConfiguration(): ExportConfigurationPreference | undefined {
    return this.readJson('export.configuration', normalizeExportConfiguration, undefined);
  }

  updateExportConfiguration(
    configuration: ExportConfigurationPreference,
  ): ExportConfigurationPreference {
    return this.writeJson('export.configuration', normalizeExportConfiguration(configuration));
  }

  getSourcePriority(): SourceName[] {
    return this.readJson('source_priority', normalizeSourcePriority, [...defaultSourcePriority]);
  }

  updateSourcePriority(priority: SourceName[]): SourceName[] {
    const normalized = normalizeSourcePriority(priority);
    if (
      normalized.length !== priority.length ||
      normalized.some((source, index) => source !== priority[index])
    ) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: 'Source priority must contain every provider exactly once.',
      });
    }
    return this.writeJson('source_priority', normalized);
  }

  getExportVisibilityPresets(): ExportVisibilityPresetPreference[] | undefined {
    return this.readPresetCollection('export.visibility-presets', normalizeVisibilityPresets);
  }

  updateExportVisibilityPresets(
    presets: ExportVisibilityPresetPreference[],
  ): ExportVisibilityPresetPreference[] {
    return this.writeJson('export.visibility-presets', normalizeVisibilityPresets(presets));
  }

  getExportFieldNamePresets(): ExportFieldNamePresetPreference[] | undefined {
    return this.readPresetCollection('export.field-name-presets', normalizeFieldNamePresets);
  }

  updateExportFieldNamePresets(
    presets: ExportFieldNamePresetPreference[],
  ): ExportFieldNamePresetPreference[] {
    return this.writeJson('export.field-name-presets', normalizeFieldNamePresets(presets));
  }

  private readText(key: string): string | undefined {
    const row = this.database
      .prepare('SELECT value FROM application_preferences WHERE key = $key')
      .get({ key });
    return row ? String(row['value']) : undefined;
  }

  private writeText(key: string, value: string): void {
    this.database
      .prepare(
        `INSERT INTO application_preferences(key, value) VALUES ($key, $value)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run({ key, value });
  }

  private readJson<Value, Fallback>(
    key: string,
    normalize: (value: unknown) => Value,
    fallback: Fallback,
  ): Value | Fallback {
    return this.decodeJson(this.readText(key), normalize, fallback);
  }

  private decodeJson<Value, Fallback>(
    stored: string | undefined,
    normalize: (value: unknown) => Value,
    fallback: Fallback,
  ): Value | Fallback {
    if (stored === undefined) return fallback;
    try {
      return normalize(JSON.parse(stored) as unknown);
    } catch {
      return fallback;
    }
  }

  private readPresetCollection<Preset>(
    key: string,
    normalize: (value: unknown) => Preset[],
  ): Preset[] | undefined {
    const stored = this.readText(key);
    if (stored === undefined) return undefined;
    return this.decodeJson(stored, normalize, []);
  }

  private writeJson<Value>(key: string, value: Value): Value {
    this.writeText(key, JSON.stringify(value));
    return value;
  }
}
