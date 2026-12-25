/**
 * Parsers for simulation output.
 *
 * `run --json --inline-result` returns typed columns. `run --json -f csv -o
 * <file>` returns a file reference; that file is still parsed as CSV when a
 * summary is requested. Both paths produce the same model-facing summary.
 */

export interface SimulationColumn {
  name: string;
  type: "double" | "variant" | string;
  values: unknown[];
}

export interface SimulationTimeSettings {
  start_time: number;
  time_step: number;
  final_time: number;
}

export interface SimulationContent {
  time_settings: SimulationTimeSettings;
  columns: SimulationColumn[];
}

export interface RunSummaryVariable {
  variable: string;
  initial: number;
  final: number;
  min: number;
  max: number;
}

export interface ParsedRun {
  columns: string[];
  rows: number[][];
  summary: RunSummaryVariable[];
}

const BOOKKEEPING = new Set(["simulation_step", "time", "time_delta"]);

function numericValue(value: unknown, column: string, row: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  throw new Error(`Non-numeric value in simulation column '${column}' at row ${row}`);
}

function summarize(columns: string[], rows: number[][]): RunSummaryVariable[] {
  const summary: RunSummaryVariable[] = [];
  for (let col = 0; col < columns.length; col++) {
    if (BOOKKEEPING.has(columns[col])) continue;
    let initial = rows[0]?.[col] ?? 0;
    let final = rows[rows.length - 1]?.[col] ?? 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const row of rows) {
      const value = row[col];
      if (value < min) min = value;
      if (value > max) max = value;
    }
    if (!Number.isFinite(min)) min = initial;
    if (!Number.isFinite(max)) max = final;
    if (!Number.isFinite(initial)) initial = 0;
    if (!Number.isFinite(final)) final = 0;
    summary.push({ variable: columns[col], initial, final, min, max });
  }
  return summary;
}

export function parseSimulationColumns(columns: SimulationColumn[]): ParsedRun {
  if (columns.length === 0) {
    throw new Error("Simulation produced no columns");
  }
  const rowCount = columns[0].values.length;
  for (const column of columns) {
    if (column.values.length !== rowCount) {
      throw new Error(
        `Simulation columns have different lengths: '${column.name}' has ${column.values.length}, expected ${rowCount}`,
      );
    }
  }

  const rows: number[][] = [];
  for (let row = 0; row < rowCount; row++) {
    rows.push(columns.map((column) => numericValue(column.values[row], column.name, row)));
  }
  const names = columns.map((column) => column.name);
  return { columns: names, rows, summary: summarize(names, rows) };
}

export function parseRunCsv(csv: string): ParsedRun {
  const lines = csv.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    throw new Error("Simulation produced no output");
  }
  const columns = lines[0].split(",").map((column) => column.trim());

  const rows: number[][] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const row = cells.map((cell) => Number(cell.trim()));
    if (row.some((number) => Number.isNaN(number))) {
      throw new Error(`Non-numeric cell in simulation output: ${line}`);
    }
    rows.push(row);
  }

  return { columns, rows, summary: summarize(columns, rows) };
}

/**
 * Pick up to `limit` evenly spaced rows (always including the first and
 * last) for display.
 */
export function sampleRows(rows: number[][], limit: number): number[][] {
  if (rows.length <= limit) return rows;
  if (limit <= 1) return [rows[rows.length - 1]];
  if (limit === 2) return [rows[0], rows[rows.length - 1]];
  const picked: number[][] = [];
  for (let i = 0; i < limit; i++) {
    picked.push(rows[Math.round((i * (rows.length - 1)) / (limit - 1))]);
  }
  return picked;
}
