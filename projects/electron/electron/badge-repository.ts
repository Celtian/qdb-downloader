import type { DatabaseSync } from 'node:sqlite';

import type {
  CreateCustomBadgeRequest,
  EntityKind,
  UpdateCustomBadgeRequest,
  UpdateEntityCustomBadgesRequest,
} from '../shared/contracts.js';
import {
  type CustomBadge,
  type CustomBadgeColor,
  type CustomBadgeSummary,
  customBadgeLimits,
  isCustomBadgeColor,
} from '../shared/custom-badge.js';
import { ApplicationError } from './errors.js';
import { SqlFilters, uniqueStrings } from './sql-filters.js';

export const badgeAssignmentSchema = (
  entity: EntityKind,
  combined = false,
): { table: string; entityIdColumn: string } => {
  const singular = `${combined ? 'combined_' : ''}${entity.slice(0, -1)}`;
  return { table: `${singular}_custom_badges`, entityIdColumn: `${singular}_id` };
};

const toBadge = (row: Record<string, unknown>): CustomBadge => ({
  id: String(row['id']),
  name: String(row['name']),
  description: String(row['description']),
  color: String(row['color']) as CustomBadgeColor,
});

const normalizeInput = (input: CreateCustomBadgeRequest): Omit<CustomBadge, 'id'> => {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const validName = name.length > 0 && name.length <= customBadgeLimits.name.max;
  const validDescription =
    description.length > 0 && description.length <= customBadgeLimits.description.max;
  if (!validName || !validDescription || !isCustomBadgeColor(input.color)) {
    throw new ApplicationError({
      code: 'INVALID_INPUT',
      message: `Enter a badge name using at most ${customBadgeLimits.name.max} characters, a description using at most ${customBadgeLimits.description.max} characters, and a valid color.`,
    });
  }
  return { name, description, color: input.color };
};

const validIds = (ids: unknown): ids is string[] =>
  Array.isArray(ids) && ids.every((id) => typeof id === 'string');

interface BadgeRepositoryOptions {
  combined: boolean;
  transaction: <Value>(operation: () => Value) => Value;
}

export class BadgeRepository {
  private readonly table: string;
  private readonly label: string;
  private readonly sentenceLabel: string;

  constructor(
    private readonly database: DatabaseSync,
    private readonly options: BadgeRepositoryOptions,
  ) {
    this.table = options.combined ? 'combined_custom_badges' : 'custom_badges';
    this.label = options.combined ? 'combined custom badge' : 'custom badge';
    this.sentenceLabel = options.combined ? 'Combined custom badge' : 'Custom badge';
  }

  list(): CustomBadgeSummary[] {
    const counts = (['leagues', 'teams', 'players'] as const).map(
      (entity) =>
        `(SELECT count(*) FROM ${badgeAssignmentSchema(entity, this.options.combined).table} WHERE badge_id = badges.id)`,
    );
    const rows = this.database
      .prepare(
        `SELECT badges.*, (${counts.join(' + ')}) AS assignment_count
      FROM ${this.table} badges ORDER BY badges.name COLLATE NOCASE ASC, badges.id ASC`,
      )
      .all();
    return rows.map((row) => ({
      ...toBadge(row),
      assignmentCount: Number(row['assignment_count']),
    }));
  }

  create(request: CreateCustomBadgeRequest): CustomBadgeSummary {
    const value = normalizeInput(request);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    this.write(() =>
      this.database
        .prepare(
          `INSERT INTO ${this.table}(id, name, description, color, created_at, updated_at)
      VALUES ($id, $name, $description, $color, $now, $now)`,
        )
        .run({ id, ...value, now }),
    );
    return { id, ...value, assignmentCount: 0 };
  }

  update(request: UpdateCustomBadgeRequest): CustomBadgeSummary {
    const value = normalizeInput(request);
    const existing = this.find(request.id);
    this.write(() =>
      this.database
        .prepare(
          `UPDATE ${this.table}
      SET name = $name, description = $description, color = $color, updated_at = $updatedAt WHERE id = $id`,
        )
        .run({ id: request.id, ...value, updatedAt: new Date().toISOString() }),
    );
    return { id: request.id, ...value, assignmentCount: existing.assignmentCount };
  }

  delete(id: string): { id: string; deletedAssignmentCount: number } {
    const badge = this.find(id);
    this.database.prepare(`DELETE FROM ${this.table} WHERE id = $id`).run({ id });
    return { id, deletedAssignmentCount: badge.assignmentCount };
  }

  updateAssignments(
    request: UpdateEntityCustomBadgesRequest,
    entityIds: readonly string[],
  ): { updatedEntityCount: number } {
    const { add, remove } = this.validateAssignmentChanges(request);
    const { table, entityIdColumn } = badgeAssignmentSchema(request.entity, this.options.combined);
    this.options.transaction(() => {
      const insert = this.database.prepare(
        `INSERT OR IGNORE INTO ${table}(badge_id, ${entityIdColumn}) VALUES ($badgeId, $entityId)`,
      );
      const deletion = this.database.prepare(
        `DELETE FROM ${table} WHERE badge_id = $badgeId AND ${entityIdColumn} = $entityId`,
      );
      for (const entityId of entityIds) {
        for (const badgeId of add) insert.run({ badgeId, entityId });
        for (const badgeId of remove) deletion.run({ badgeId, entityId });
      }
    });
    return { updatedEntityCount: entityIds.length };
  }

  attach<Value extends { id: string }>(
    entity: EntityKind,
    rows: Value[],
  ): (Value & { customBadges: CustomBadge[] })[] {
    if (!rows.length) return [];
    const { table, entityIdColumn } = badgeAssignmentSchema(entity, this.options.combined);
    const query = new SqlFilters({}, []);
    const ids = query.placeholders(
      'entityId',
      rows.map(({ id }) => id),
    );
    const assignments = this.database
      .prepare(
        `SELECT assignment.${entityIdColumn} AS entity_id, badges.*
      FROM ${table} assignment JOIN ${this.table} badges ON badges.id = assignment.badge_id
      WHERE assignment.${entityIdColumn} IN (${ids}) ORDER BY badges.name COLLATE NOCASE ASC, badges.id ASC`,
      )
      .all(query.parameters);
    const byEntity = new Map<string, CustomBadge[]>();
    for (const assignment of assignments) {
      const id = String(assignment['entity_id']);
      const badges = byEntity.get(id) ?? [];
      badges.push(toBadge(assignment));
      byEntity.set(id, badges);
    }
    return rows.map((row) => ({ ...row, customBadges: byEntity.get(row.id) ?? [] }));
  }

  private find(id: string): CustomBadgeSummary {
    const badge = this.list().find((candidate) => candidate.id === id);
    if (!badge)
      throw new ApplicationError({
        code: 'NOT_FOUND',
        message: `${this.sentenceLabel} was not found.`,
      });
    return badge;
  }

  private write(operation: () => unknown): void {
    try {
      operation();
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE')) {
        throw new ApplicationError({
          code: 'CONFLICT',
          message: `A ${this.label} with this name already exists.`,
        });
      }
      throw error;
    }
  }

  private validateAssignmentChanges(request: UpdateEntityCustomBadgesRequest): {
    add: string[];
    remove: string[];
  } {
    if (!validIds(request.addBadgeIds) || !validIds(request.removeBadgeIds)) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: `Choose valid ${this.label}s to update.`,
      });
    }
    const add = uniqueStrings(request.addBadgeIds);
    const remove = uniqueStrings(request.removeBadgeIds);
    if (add.some((id) => remove.includes(id))) {
      throw new ApplicationError({
        code: 'INVALID_INPUT',
        message: `A ${this.label} cannot be added and removed in the same update.`,
      });
    }
    this.assertBadgesExist([...new Set([...add, ...remove])]);
    return { add, remove };
  }

  private assertBadgesExist(ids: readonly string[]): void {
    if (!ids.length) return;
    const query = new SqlFilters({}, []);
    const placeholders = query.placeholders('badgeId', ids);
    const count = this.database
      .prepare(`SELECT count(*) AS count FROM ${this.table} WHERE id IN (${placeholders})`)
      .get(query.parameters);
    if (Number(count?.['count']) !== ids.length) {
      throw new ApplicationError({
        code: 'NOT_FOUND',
        message: `One or more ${this.label}s were not found.`,
      });
    }
  }
}
