import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';

import { SnapshotDatabase } from './database.js';

export const setupDatabaseTests = () => {
  const directories: string[] = [];
  const createDatabasePath = (): string => {
    const directory = mkdtempSync(join(tmpdir(), 'qdb-downloader-test-'));
    directories.push(directory);
    return join(directory, 'snapshot.sqlite');
  };
  afterEach(() => {
    for (const directory of directories.splice(0))
      rmSync(directory, { recursive: true, force: true });
  });
  return { createDatabasePath, createDatabase: () => new SnapshotDatabase(createDatabasePath()) };
};
export const mergeOperation = () =>
  ({
    kind: 'merge',
    options: {
      existingRecords: 'refresh',
      teamLeagueConflicts: 'move',
      playerTeamConflicts: 'move',
    },
  }) as const;
