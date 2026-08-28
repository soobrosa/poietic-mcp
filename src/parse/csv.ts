/**
 * Parser for `poietic run -f csv -o -` output.
 *
 * Header: `simulation_step,time,time_delta,account,rate,interest,flow_adjusted_10`
 * All cells are numeric. The summarizer exists so that dumping 1000 raw
 * steps into model context is never the default.
 */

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

export function parseRunCsv(csv: string): ParsedRun {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    throw new Error("Simulation produced no output");
  }
  const columns = lines[0].split(",").map((c) => c.trim());

  const rows: number[][] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const row = cells.map((c) => Number(c.trim()));
    if (row.some((n) => Number.isNaN(n))) {
      throw new Error(`Non-numeric cell in simulation output: ${line}`);
    }
    rows.push(row);
  }

  // Columns beyond the first three (simulation_step, time, time_delta) are
  // observed variables.
  const summary: RunSummaryVariable[] = [];
  for (let col = 3; col < columns.length; col++) {
    let initial = rows[0]?.[col] ?? 0;
    let final = rows[rows.length - 1]?.[col] ?? 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const row of rows) {
      const v = row[col];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (!Number.isFinite(min)) min = initial;
    if (!Number.isFinite(max)) max = final;
    if (!Number.isFinite(initial)) initial = 0;
    if (!Number.isFinite(final)) final = 0;
    summary.push({ variable: columns[col], initial, final, min, max });
  }

  return { columns, rows, summary };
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
