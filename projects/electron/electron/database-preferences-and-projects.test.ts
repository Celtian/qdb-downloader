import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';

import { camelCaseExportFieldNames, defaultExportColumns } from '../shared/export-schema.js';
import { SnapshotDatabase } from './database.js';
import { setupDatabaseTests } from './database.testing.js';
import { ApplicationError } from './errors.js';

const { createDatabase, createDatabasePath } = setupDatabaseTests();
describe('SnapshotDatabase — database-preferences-and-projects', () => {
  test('persists one global export destination across database sessions', () => {
    const path = createDatabasePath();
    let database = new SnapshotDatabase(path);

    expect(database.getExportDestination()).toBeUndefined();
    database.setExportDestination('/exports/first');
    expect(database.getExportDestination()).toBe('/exports/first');
    database.setExportDestination('/exports/latest');
    database.close();

    database = new SnapshotDatabase(path);
    expect(database.getExportDestination()).toBe('/exports/latest');
    expect(() => database.setExportDestination('   ')).toThrow(ApplicationError);
    database.close();
  });

  test('persists one global export configuration and ignores invalid stored values', () => {
    const path = createDatabasePath();
    const configuration = {
      dataset: 'combined' as const,
      format: 'csv' as const,
      columns: defaultExportColumns(),
      fieldNames: camelCaseExportFieldNames(),
    };
    let database = new SnapshotDatabase(path);

    expect(database.getExportConfiguration()).toBeUndefined();
    expect(database.updateExportConfiguration(configuration)).toEqual(configuration);
    database.close();

    database = new SnapshotDatabase(path);
    expect(database.getExportConfiguration()).toEqual(configuration);
    const invalidConfiguration = {
      ...configuration,
      columns: { ...defaultExportColumns(), leagues: [] },
    };
    expect(() => database.updateExportConfiguration(invalidConfiguration)).toThrow(
      ApplicationError,
    );
    database.close();

    const rawDatabase = new DatabaseSync(path);
    rawDatabase
      .prepare("UPDATE application_preferences SET value = 'invalid' WHERE key = $key")
      .run({ key: 'export.configuration' });
    rawDatabase.close();

    database = new SnapshotDatabase(path);
    expect(database.getExportConfiguration()).toBeUndefined();
    database.close();
  });

  test('persists visibility and field-name preset collections independently', () => {
    const path = createDatabasePath();
    let database = new SnapshotDatabase(path);

    expect(database.getExportVisibilityPresets()).toBeUndefined();
    expect(database.getExportFieldNamePresets()).toBeUndefined();
    database.updateExportVisibilityPresets([
      {
        id: 'custom-visible',
        name: 'Public fields',
        columns: defaultExportColumns(),
      },
    ]);
    expect(database.getExportFieldNamePresets()).toBeUndefined();
    database.updateExportFieldNamePresets([]);
    expect(database.getExportFieldNamePresets()).toEqual([]);
    database.close();

    database = new SnapshotDatabase(path);
    expect(database.getExportVisibilityPresets()).toEqual([
      {
        id: 'custom-visible',
        name: 'Public fields',
        columns: defaultExportColumns(),
      },
    ]);
    expect(database.getExportFieldNamePresets()).toEqual([]);
    database.updateExportFieldNamePresets([
      {
        id: 'custom-api-names',
        name: 'API names',
        fieldNames: camelCaseExportFieldNames(),
      },
    ]);
    expect(database.getExportVisibilityPresets()).toHaveLength(1);
    database.close();
  });

  test('rejects invalid presets in either SQLite preference collection', () => {
    const database = createDatabase();
    const invalidColumns = defaultExportColumns();
    invalidColumns.leagues = [];
    const invalidNames = camelCaseExportFieldNames();
    invalidNames.players[0].outputName = 'sources';

    expect(() =>
      database.updateExportVisibilityPresets([
        { id: 'custom-empty', name: 'Empty', columns: invalidColumns },
      ]),
    ).toThrow(ApplicationError);
    expect(() =>
      database.updateExportFieldNamePresets([
        { id: 'custom-reserved', name: 'Reserved', fieldNames: invalidNames },
      ]),
    ).toThrow(ApplicationError);
    expect(database.getExportVisibilityPresets()).toBeUndefined();
    expect(database.getExportFieldNamePresets()).toBeUndefined();
    database.close();
  });

  test('normalizes names, rejects case-insensitive duplicates, and sorts by reference date', () => {
    const database = createDatabase();
    const first = database.createProject({ name: ' 2026/1 ', referenceDate: '2026-01-01' });
    database.createProject({ name: '2026/2', referenceDate: '2026-07-01' });

    expect(first.name).toBe('2026/1');
    expect(first).toMatchObject({
      leagueCount: 0,
      teamCount: 0,
      playerCount: 0,
      sourceNames: [],
    });
    expect(database.listProjects().map((project) => project.name)).toEqual(['2026/2', '2026/1']);
    expect(() => database.createProject({ name: '2026/1', referenceDate: '2025-01-01' })).toThrow(
      ApplicationError,
    );
    const renamed = database.renameProject({ projectId: first.id, name: '  Winter 2026  ' });
    expect(renamed).toMatchObject({ id: first.id, name: 'Winter 2026' });
    expect(() => database.renameProject({ projectId: first.id, name: '2026/2' })).toThrow(
      ApplicationError,
    );
    database.close();
  });
});
