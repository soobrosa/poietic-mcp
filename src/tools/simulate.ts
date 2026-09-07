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
        "plus capped sample rows of the CSV output. Use 'variables' to observe specific nodes by name; " +
        "with no 'variables', output contains time plus all object variables (use " +
        "'allVariables' to also include internal/built-in variables). Use 'parameters' to override node " +
        "values for the run: stocks get a new initial value, other nodes are affected only at t=0 and then " +
        "recomputed from their formulas. Prefer 'finalTime' and 'timeStep'; 'steps' remains available but is " +
        "deprecated by poietic-tool v0.9. Use solver 'rk4' for the fixed fourth-order Runge-Kutta solver. " +
        "Pass 'outputPath' to also save the full CSV (inside the workspace). " +
        "Validate the design first: a model with formula errors fails here.",
      inputSchema: {
        finalTime: z.number().optional().describe("Final simulation time (overrides the design's final_time). Preferred over the deprecated 'steps'."),
        timeStep: z.number().positive().optional().describe("Time step (overrides the design's time_step)."),
        startTime: z.number().optional().describe("Initial time (overrides design default)."),
        steps: z.number().int().positive().optional().describe("Deprecated: maximum number of simulation steps. Prefer 'finalTime'."),
        solver: z.enum(["euler", "rk4"]).optional().describe("Solver type (default: euler). RK4 is fixed in poietic-tool v0.9."),
        variables: z.array(z.string()).optional().describe("Variable names to observe in the output."),
        allVariables: z.boolean().optional().describe("Include internal and built-in variables when no 'variables' is given."),
        nameFormat: z.enum(["display", "normalized"]).optional().describe("Output column names: original display names (default) or normalized names."),
        parameters: z.record(z.number()).optional().describe("Overrides for node values, e.g. {\"rate\": 0.05}. Stocks get a new initial value; other nodes are affected only at t=0 and then recomputed from their formulas."),
        plane: z.string().optional().describe("Plane name or ID to run (default: current plane)."),
        outputPath: z.string().optional().describe("Write the full CSV here (inside the workspace)."),
        sampleRows: z.number().int().positive().max(1000).optional().describe("Max sample rows returned (default 100)."),
        design: z.string().optional().describe("Path to the design file."),
      },
    },
    async ({ finalTime, timeStep, startTime, steps, solver, variables, allVariables, nameFormat, parameters, plane, outputPath, sampleRows: sampleRowsLimit, design }) => {
      try {
        const resolvedDesign = design ?? runner.getCurrentDesign();
        if (!resolvedDesign) {
          throw new PoieticError("No design selected. Call poietic_use_design first (or set POIETIC_DESIGN).");
        }
        if (finalTime !== undefined && steps !== undefined) {
          throw new PoieticError("Use either finalTime or the deprecated steps, not both.");
        }
        if (finalTime !== undefined && startTime !== undefined && finalTime < startTime) {
          throw new PoieticError("finalTime must be greater than or equal to startTime.");
        }
        const args = ["run", "-f", "csv", "-o", "-"];
        if (startTime !== undefined) args.push("--start-time", String(startTime));
        if (finalTime !== undefined) args.push("--final-time", String(finalTime));
        if (timeStep !== undefined) args.push("--time-step", String(timeStep));
        if (steps !== undefined) args.push("--steps", String(steps));
        if (solver !== undefined) args.push("--solver", solver);
        if (plane !== undefined) args.push("--plane", plane);
        for (const v of variables ?? []) args.push("-V", v);
        if (allVariables) args.push("--all-variables");
        if (nameFormat !== undefined) args.push("--name-format", nameFormat);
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
