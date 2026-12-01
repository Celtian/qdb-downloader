import type { DatabaseSync } from 'node:sqlite';

import {
  type CombinedEntityFilterOptions,
  type CountryFilterOption,
  type EntityFilterOptions,
  type EntityKind,
  type NationalityFilterOption,
  type SourceName,
  isSourceName,
  playerPositionDetails,
} from '../shared/contracts.js';
import { findFootballCountryByCode3 } from '../shared/football-countries.js';
import type { BadgeRepository } from './badge-repository.js';
import { playerFeet, playerPositions } from './entity-query-filters.js';
import { type Row, optionalNumber, optionalString } from './row-mappers.js';

export class EntityFilterOptionsRepository {
  constructor(
    private readonly database: DatabaseSync,
    private readonly badges: { source: BadgeRepository; combined: BadgeRepository },
  ) {}
  list(projectId: string, entity: EntityKind, combined: false): EntityFilterOptions;
  list(projectId: string, entity: EntityKind, combined: true): CombinedEntityFilterOptions;
  list(
    projectId: string,
    entity: EntityKind,
    combined: boolean,
  ): EntityFilterOptions | CombinedEntityFilterOptions {
    const prefix = combined ? 'combined_' : '';
    const table = prefix + entity;
    const customBadges = (combined ? this.badges.combined : this.badges.source).list();
    const common = {
      customBadges,
      ...(combined ? {} : { sourceNames: this.listSourceNames(table, projectId) }),
    };
    if (entity === 'leagues')
      return {
        ...common,
        ...this.leagueOptions(projectId, table),
        ...(combined ? {} : { seasons: this.listDistinctText(table, 'season', projectId) }),
      };
    if (entity === 'teams')
      return {
        ...common,
        ...this.teamOptions(projectId, prefix),
        ...(combined ? {} : { seasons: this.listDistinctText(table, 'season', projectId) }),
      };
    return { ...common, ...this.playerOptions(projectId, prefix) };
  }
  private leagueOptions(
    projectId: string,
    table: string,
  ): CombinedEntityFilterOptions & { entity: 'leagues' } {
    const tiers = this.database
      .prepare(
        'SELECT DISTINCT tier FROM ' +
          table +
          ' WHERE project_id=$projectId AND tier IS NOT NULL ORDER BY tier ASC',
      )
      .all({ projectId })
      .map((row) => Number(row['tier']));
    const without = this.database
      .prepare(
        'SELECT EXISTS(SELECT 1 FROM ' +
          table +
          ' WHERE project_id=$projectId AND tier IS NULL) AS present',
      )
      .get({ projectId });
    return {
      entity: 'leagues',
      countries: this.listCountryOptions(table, projectId),
      tiers,
      hasLeaguesWithoutTier: Boolean(without?.['present']),
    };
  }
  private teamOptions(
    projectId: string,
    prefix: string,
  ): CombinedEntityFilterOptions & { entity: 'teams' } {
    const sourceColumns = prefix ? '' : ', source_name, source_id';
    const leagues = this.database
      .prepare(
        'SELECT id,name,country_name,country_code2,country_code3,tier' +
          sourceColumns +
          ' FROM ' +
          prefix +
          'leagues WHERE project_id=$projectId ORDER BY name COLLATE NOCASE ASC,id ASC',
      )
      .all({ projectId }) as Row[];
    const without = this.database
      .prepare(
        'SELECT EXISTS(SELECT 1 FROM ' +
          prefix +
          'teams WHERE project_id=$projectId AND league_id IS NULL) AS present',
      )
      .get({ projectId });
    return {
      entity: 'teams',
      leagues: leagues.map((row) => this.leagueOption(row, Boolean(prefix))),
      hasTeamsWithoutLeague: Boolean(without?.['present']),
      countries: this.listCountryOptions(prefix + 'teams', projectId),
    };
  }
  private leagueOption(row: Row, combined: boolean) {
    const code2 = optionalString(row['country_code2']),
      code3 = optionalString(row['country_code3']);
    return {
      id: String(row['id']),
      name: String(row['name']),
      countryName: optionalString(row['country_name']),
      countryCode: code3 ? (findFootballCountryByCode3(code3)?.flagCode ?? code2) : code2,
      tier: optionalNumber(row['tier']),
      ...(combined
        ? {}
        : {
            sourceName: String(row['source_name']) as SourceName,
            sourceId: String(row['source_id']),
          }),
    };
  }
  private playerOptions(
    projectId: string,
    prefix: string,
  ): CombinedEntityFilterOptions & { entity: 'players' } {
    const sourceColumns = prefix ? '' : ',source_name,source_id';
    const teams = this.database
      .prepare(
        'SELECT id,name' +
          sourceColumns +
          ' FROM ' +
          prefix +
          'teams WHERE project_id=$projectId ORDER BY name COLLATE NOCASE ASC,id ASC',
      )
      .all({ projectId });
    const table = prefix + 'players';
    const positions = new Set(this.listDistinctText(table, 'position', projectId));
    const details = new Set(this.listDistinctText(table, 'position_detail', projectId));
    const feet = new Set(this.listDistinctText(table, 'foot', projectId));
    return {
      entity: 'players',
      teams: teams.map((row) => ({
        id: String(row['id']),
        name: String(row['name']),
        ...(prefix
          ? {}
          : {
              sourceName: String(row['source_name']) as SourceName,
              sourceId: String(row['source_id']),
            }),
      })),
      nationalities: this.listNationalityOptions(projectId, table),
      positions: playerPositions.filter((value) => positions.has(value)),
      positionDetails: playerPositionDetails.filter((value) => details.has(value)),
      feet: playerFeet.filter((value) => feet.has(value)),
    };
  }
  private listDistinctText(table: string, column: string, projectId: string): string[] {
    const rows = this.database
      .prepare(
        `SELECT DISTINCT ${column} AS value FROM ${table}
         WHERE project_id = $projectId AND ${column} IS NOT NULL AND trim(${column}) != ''
         ORDER BY value COLLATE NOCASE ASC`,
      )
      .all({ projectId }) as Row[];
    return rows.map((row) => String(row['value']));
  }
  private listSourceNames(table: string, projectId: string): SourceName[] {
    return this.listDistinctText(table, 'source_name', projectId).filter(isSourceName);
  }
  private listNationalityOptions(projectId: string, table = 'players'): NationalityFilterOption[] {
    return this.countryOptions(projectId, {
      table,
      column: 'country_code2',
      mapCode: (code) => code,
    });
  }
  private listCountryOptions(table: string, projectId: string): CountryFilterOption[] {
    return this.countryOptions(projectId, {
      table,
      column: 'country_code3',
      mapCode: (code) => (code ? findFootballCountryByCode3(code)?.flagCode : undefined),
    });
  }
  private countryOptions(
    projectId: string,
    source: {
      table: string;
      column: string;
      mapCode: (value: string | undefined) => string | undefined;
    },
  ): CountryFilterOption[] {
    const rows = this.database
      .prepare(
        `SELECT country_name AS name, ${source.column} AS code FROM ${source.table}
      WHERE project_id = $projectId AND country_name IS NOT NULL AND trim(country_name) != ''
      ORDER BY name COLLATE NOCASE ASC, code COLLATE NOCASE ASC`,
      )
      .all({ projectId }) as Row[];
    const options = new Map<string, CountryFilterOption>();
    for (const row of rows) {
      const name = String(row['name']);
      const code = source.mapCode(optionalString(row['code']));
      const key = name.toLocaleLowerCase('en');
      const existing = options.get(key);
      if (!existing || (!existing.code && code)) options.set(key, { name, ...(code && { code }) });
    }
    return [...options.values()];
  }
}
