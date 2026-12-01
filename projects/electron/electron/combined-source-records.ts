import type { DatabaseSync } from 'node:sqlite';

import type { SourceName } from '../shared/contracts.js';

interface SourceRecord {
  id: string;
  sourceName: SourceName;
  sourceId: string;
  name: string;
  season?: string;
}

export const replaceCombinedSources = (
  database: DatabaseSync,
  selection: {
    entity: 'team' | 'player';
    id: string;
    sources: readonly SourceRecord[];
  },
): void => {
  const { entity, id, sources } = selection;
  database
    .prepare(`DELETE FROM combined_${entity}_sources WHERE combined_${entity}_id = $id`)
    .run({ id });
  const hasSeason = entity === 'team';
  const insert = database.prepare(`INSERT INTO combined_${entity}_sources(
    id, combined_${entity}_id, source_${entity}_id, source_name, source_id, name${hasSeason ? ', season' : ''}
  ) VALUES ($id, $combinedId, $sourceId, $sourceName, $externalId, $name${hasSeason ? ', $season' : ''})`);
  for (const source of sources) {
    insert.run({
      id: crypto.randomUUID(),
      combinedId: id,
      sourceId: source.id,
      sourceName: source.sourceName,
      externalId: source.sourceId,
      name: source.name,
      ...(hasSeason ? { season: source.season ?? '' } : {}),
    });
  }
};
