import { type WritableSignal, computed, signal } from '@angular/core';

import type { Result } from '../../../shared/contracts';

interface PresetMetadata {
  id: string;
  name: string;
}

interface PresetCollectionOptions<Preset> {
  builtIns: readonly Preset[];
  clone: (preset: Preset) => Preset;
  valid: (preset: Preset) => boolean;
  save: (presets: Preset[]) => Promise<Result<Preset[]>>;
  error: WritableSignal<string | undefined>;
}

export const newPresetMetadata = (name: string): PresetMetadata => ({
  id: `custom-${globalThis.crypto.randomUUID()}`,
  name,
});

// Both preset families share collection rules, while retaining their own payload validation.
export class ExportPresetCollection<Preset extends PresetMetadata> {
  private readonly custom = signal<readonly Preset[]>([]);
  readonly presets = computed(() => [
    ...this.options.builtIns.map((preset) => ({ ...this.options.clone(preset), builtIn: true })),
    ...this.custom().map((preset) => ({ ...this.options.clone(preset), builtIn: false })),
  ]);

  constructor(private readonly options: PresetCollectionOptions<Preset>) {}

  hasName(name: string, excludedId?: string): boolean {
    const normalized = name.toLocaleLowerCase();
    return this.presets().some(
      (preset) => preset.id !== excludedId && preset.name.toLocaleLowerCase() === normalized,
    );
  }

  async create(candidate: Preset): Promise<(Preset & { builtIn: boolean }) | undefined> {
    const preset = { ...candidate, name: candidate.name.trim() };
    if (!this.valid(preset)) return undefined;
    const created = this.options.clone(preset);
    if (!(await this.persist([...this.custom(), created]))) return undefined;
    return { ...this.options.clone(created), builtIn: false };
  }

  async update(candidate: Preset): Promise<boolean> {
    if (!this.custom().some(({ id }) => id === candidate.id)) return false;
    const preset = { ...candidate, name: candidate.name.trim() };
    if (!this.valid(preset, preset.id)) return false;
    return this.persist(
      this.custom().map((current) => (current.id === preset.id ? preset : current)),
    );
  }

  async delete(id: string): Promise<boolean> {
    const next = this.custom().filter((preset) => preset.id !== id);
    return next.length !== this.custom().length && this.persist(next);
  }

  async initialize(
    result: Result<readonly Preset[] | undefined>,
    migrated: readonly Preset[] | undefined,
  ): Promise<boolean> {
    if (!result.ok) {
      if (migrated) this.custom.set(migrated);
      return false;
    }
    if (result.value !== undefined) {
      this.custom.set(result.value);
      return true;
    }
    const persisted = await this.persist(migrated ?? []);
    if (!persisted && migrated) this.custom.set(migrated);
    return persisted;
  }

  private valid(preset: Preset, excludedId?: string): boolean {
    if (!preset.name || preset.name.length > 60) return false;
    if (this.hasName(preset.name, excludedId)) return false;
    return this.options.valid(preset);
  }

  private async persist(presets: readonly Preset[]): Promise<boolean> {
    const result = await this.options.save(presets.map(this.options.clone));
    if (!result.ok) {
      this.options.error.set(result.error.message);
      return false;
    }
    this.custom.set(result.value);
    this.options.error.set(undefined);
    return true;
  }
}
