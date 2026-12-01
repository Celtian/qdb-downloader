export type QueryParameters = Record<string, string | number | null>;

export const uniqueStrings = (values: readonly string[]): string[] => [
  ...new Set(values.map((value) => value.trim()).filter(Boolean)),
];

// SQL identifiers and expressions come from application-owned schemas, never request values.
export class SqlFilters {
  readonly parameters: QueryParameters;
  private readonly conditions: string[];

  constructor(parameters: QueryParameters, conditions: string[]) {
    this.parameters = parameters;
    this.conditions = [...conditions];
  }

  get clause(): string {
    return this.conditions.join(' AND ');
  }

  add(expression: string): void {
    this.conditions.push(expression);
  }

  any(expressions: readonly string[]): void {
    if (expressions.length) this.add(`(${expressions.join(' OR ')})`);
  }

  placeholders(prefix: string, values: readonly (string | number)[]): string {
    return values
      .map((value, index) => {
        const key = `${prefix}${index}`;
        this.parameters[key] = value;
        return `$${key}`;
      })
      .join(', ');
  }

  inExpression(
    column: string,
    prefix: string,
    values: readonly (string | number)[],
  ): string | undefined {
    if (!values.length) return undefined;
    return `${column} IN (${this.placeholders(prefix, values)})`;
  }

  in(column: string, prefix: string, values: readonly (string | number)[]): void {
    const expression = this.inExpression(column, prefix, values);
    if (expression) this.add(expression);
  }

  inOrNull({
    column,
    prefix,
    values,
    includeNull,
  }: {
    column: string;
    prefix: string;
    values: readonly (string | number)[];
    includeNull: boolean;
  }): void {
    const expressions: string[] = [];
    const selected = this.inExpression(column, prefix, values);
    if (selected) expressions.push(selected);
    if (includeNull) expressions.push(`${column} IS NULL`);
    this.any(expressions);
  }
}
