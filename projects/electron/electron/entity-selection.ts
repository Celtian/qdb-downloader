import type { DatabaseSync } from 'node:sqlite';

import type { EntityKind } from '../shared/contracts.js';
import { ApplicationError } from './errors.js';
import { uniqueStrings } from './sql-filters.js';

interface SelectionRequest {
  projectId: string;
  entity: EntityKind;
  ids: unknown;
  combined: boolean;
}

const selectedIds = (ids: unknown, label: string): string[] => {
  const message = `Choose at least one valid ${label}.`;
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
    throw new ApplicationError({ code: 'INVALID_INPUT', message });
  }
  const selected = uniqueStrings(ids);
  if (!selected.length) throw new ApplicationError({ code: 'INVALID_INPUT', message });
  return selected;
};

export class EntitySelectionRepository {
  constructor(
    private readonly database: DatabaseSync,
    private readonly ensureProject: (id: string) => unknown,
  ) {}

  prepare(request: SelectionRequest): { parameters: Record<string, string>; idFilter: string } {
    const prefix = request.combined ? 'combined_' : '';
    const singular = request.entity.slice(0, -1);
    const ids = selectedIds(request.ids, `${request.combined ? 'combined ' : ''}${singular}`);
    this.ensureProject(request.projectId);
    const parameters: Record<string, string> = { projectId: request.projectId };
    const keyPrefix = request.combined ? 'combinedEntityId' : `${singular}Id`;
    const idFilter = ids
      .map((id, index) => {
        const key = `${keyPrefix}${index}`;
        parameters[key] = id;
        return `$${key}`;
      })
      .join(', ');
    const row = this.database
      .prepare(
        `SELECT count(*) AS count FROM ${prefix}${request.entity}
      WHERE project_id = $projectId AND id IN (${idFilter})`,
      )
      .get(parameters);
    if (Number(row?.['count']) !== ids.length) {
      throw new ApplicationError({
        code: 'NOT_FOUND',
        message: `One or more selected ${request.combined ? 'combined ' : ''}${request.entity} were not found.`,
      });
    }
    return { parameters, idFilter };
  }
}
