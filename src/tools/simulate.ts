/**
 * Simulation: `run -f csv -o -` with per-variable summary and capped sample
 * rows, plus optional full CSV output to a file.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { PoieticError } from "../errors.js";
import { parseRunCsv, sampleRows as pickRows } from "../parse/csv.js";
import { ok, toolError } from "./common.js";

export function registerSimulateTools(server: McpServer, runner: PoieticRunner): void {
  server.registerTool(
    "poietic_run",
    {
      title: "Run Poietic simulation",
      description:
        "Run the Stock and Flow simulation and return a per-variable summary (initial, final, min, max) " +
        "plus capped sample rows of the CSV output. Use 'variables' to observe specific nodes (names or IDs); " +
        "with no 'variables', output contains time plus all object variables (poietic-tool v0.8+; use " +
        "'allVariables' to also include internal/built-in variables). Use 'parameters' to override node " +
        "values for the run: stocks get a new initial value, other nodes are affected only at t=0 and then " +
        "recomputed from their formulas. " +
        "Pass 'outputPath' to also save the full CSV (inside the workspace). " +
        "Validate the design first: a model with formula errors fails here.",
      inputSchema: {
        steps: z.number().int().positive().optional().describe("Maximum number of simulation steps."),
        timeDelta: z.number().positive().optional().describe("Time delta (overrides design default)."),
        startTime: z.number().optional().describe("Initial time (overrides design default)."),
        solver: z.string().optional().describe("Solver type (default: euler)."),
        variables: z.array(z.string()).optional().describe("Variables to observe in the output (object IDs or names)."),
        allVariables: z.boolean().optional().describe("Include internal and built-in variables when no 'variables' is given (poietic-tool v0.8+; ignored by older builds, which always include them)."),
        parameters: z.record(z.number()).optional().describe("Overrides for node values, e.g. {\"rate\": 0.05}. Stocks get a new initial value; other nodes are affected only at t=0 and then recomputed from their formulas."),
        plane: z.string().optional().describe("Plane name or ID to run (default: current plane)."),
        outputPath: z.string().optional().describe("Write the full CSV here (inside the workspace)."),
        sampleRows: z.number().int().positive().max(1000).optional().describe("Max sample rows returned (default 100)."),
        design: z.string().optional().describe("Path to the design file."),
      },
    },
    async ({ steps, timeDelta, startTime, solver, variables, allVariables, parameters, plane, outputPath, sampleRows: sampleRowsLimit, design }) => {
      try {
        const resolvedDesign = design ?? runner.getCurrentDesign();
        if (!resolvedDesign) {
          throw new PoieticError("No design selected. Call poietic_use_design first (or set POIETIC_DESIGN).");
        }
        const args = ["run", "-f", "csv", "-o", "-"];
        if (steps !== undefined) args.push("--steps", String(steps));
        if (timeDelta !== undefined) args.push("--time-delta", String(timeDelta));
        if (startTime !== undefined) args.push("--start-time", String(startTime));
        if (solver !== undefined) args.push("--solver", solver);
        if (plane !== undefined) args.push("--plane", plane);
        for (const v of variables ?? []) args.push("-V", v);
        if (allVariables) args.push("--all-variables");
        for (const [k, v] of Object.entries(parameters ?? {})) args.push("-p", `${k}=${v}`);

        const result = await runner.run(args, { design: resolvedDesign });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic run failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }

        const parsed = parseRunCsv(result.stdout);
        const limit = sampleRowsLimit ?? 100;
        const rows = pickRows(parsed.rows, limit);

        let csvPath: string | undefined;
        if (outputPath) {
          const resolved = path.resolve(outputPath);
          const rel = path.relative(runner.workspace, resolved);
          if (rel.startsWith("..") || path.isAbsolute(rel)) {
            throw new PoieticError(`Output path is outside the allowed workspace (${runner.workspace}): ${resolved}`);
          }
          await fs.writeFile(resolved, result.stdout, "utf8");
          csvPath = resolved;
        }

        return ok({
          rowCount: parsed.rows.length,
          columns: parsed.columns,
          summary: parsed.summary,
          rows,
          csvPath,
          design: resolvedDesign,
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
