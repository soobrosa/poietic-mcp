/**
 * Simulation: structured run results with a per-variable summary and capped
 * sample rows, plus optional full CSV output to a file.
 */
import fs from "node:fs/promises";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { PoieticError } from "../errors.js";
import {
  parseRunCsv,
  parseSimulationColumns,
  sampleRows as pickRows,
  type SimulationContent,
} from "../parse/csv.js";
import { requireOkContent } from "../parse/result.js";
import {
  assertInWorkspace,
  compositeArg,
  designArg,
  ok,
  pushComposite,
  requireDesign,
  toolError,
} from "./common.js";

export function registerSimulateTools(server: McpServer, runner: PoieticRunner): void {
  server.registerTool(
    "poietic_run",
    {
      title: "Run Poietic simulation",
      description:
        "Run the Stock and Flow simulation and return a per-variable summary (initial, final, min, max) " +
        "plus capped sample rows of the simulation output. Use 'variables' to observe specific nodes by name; " +
        "with no 'variables', output contains time plus all object variables (use " +
        "'allVariables' to also include internal/built-in variables). Use 'parameters' to override node " +
        "values for the run: stocks get a new initial value, other nodes are affected only at t=0 and then " +
        "recomputed from their formulas. Prefer 'finalTime' and 'timeStep'; 'steps' remains available but is " +
        "deprecated. Use solver 'rk4' for the fixed fourth-order Runge-Kutta solver. " +
        "Pass 'outputPath' to also save the full CSV (inside the workspace). " +
        "Validate the design first: a model with formula errors fails here.",
      inputSchema: {
        finalTime: z.number().optional().describe("Final simulation time (overrides the design's final_time). Preferred over the deprecated 'steps'."),
        timeStep: z.number().positive().optional().describe("Time step (overrides the design's time_step)."),
        startTime: z.number().optional().describe("Initial time (overrides design default)."),
        steps: z.number().int().positive().optional().describe("Deprecated: maximum number of simulation steps. Prefer 'finalTime'."),
        solver: z.enum(["euler", "rk4"]).optional().describe("Solver type (default: euler)."),
        variables: z.array(z.string()).optional().describe("Variable names to observe in the output."),
        allVariables: z.boolean().optional().describe("Include internal and built-in variables when no 'variables' is given."),
        nameFormat: z.enum(["display", "normalized"]).optional().describe("Output column names: original display names (default) or normalized names."),
        parameters: z.record(z.number()).optional().describe("Overrides for node values, e.g. {\"rate\": 0.05}. Stocks get a new initial value; other nodes are affected only at t=0 and then recomputed from their formulas."),
        outputPath: z.string().optional().describe("Write the full CSV here (inside the workspace)."),
        sampleRows: z.number().int().positive().max(1000).optional().describe("Max sample rows returned (default 100)."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ finalTime, timeStep, startTime, steps, solver, variables, allVariables, nameFormat, parameters, outputPath, sampleRows: sampleRowsLimit, design, composite }) => {
      try {
        const resolvedDesign = requireDesign(runner, design);
        if (finalTime !== undefined && steps !== undefined) {
          throw new PoieticError("Use either finalTime or the deprecated steps, not both.");
        }
        if (finalTime !== undefined && startTime !== undefined && finalTime < startTime) {
          throw new PoieticError("finalTime must be greater than or equal to startTime.");
        }
        const commonArgs = ["run"];
        if (startTime !== undefined) commonArgs.push("--start-time", String(startTime));
        if (finalTime !== undefined) commonArgs.push("--final-time", String(finalTime));
        if (timeStep !== undefined) commonArgs.push("--time-step", String(timeStep));
        if (steps !== undefined) commonArgs.push("--steps", String(steps));
        if (solver !== undefined) commonArgs.push("--solver", solver);
        for (const v of variables ?? []) commonArgs.push("-V", v);
        if (allVariables) commonArgs.push("--all-variables");
        if (nameFormat !== undefined) commonArgs.push("--name-format", nameFormat);
        for (const [k, v] of Object.entries(parameters ?? {})) commonArgs.push("-p", `${k}=${v}`);
        pushComposite(commonArgs, composite);

        const limit = sampleRowsLimit ?? 100;
        const resolvedOut = outputPath ? assertInWorkspace(runner, outputPath) : undefined;

        if (resolvedOut) {
          // The CLI writes the full CSV; read it back to produce the compact
          // summary without passing a second copy through stdout.
          const args = [...commonArgs, "-f", "csv", "-o", resolvedOut];
          const envelope = await runner.runJson<{ path: string; format: string }>(args, {
            design: resolvedDesign,
          });
          requireOkContent(envelope, "poietic run");
          const csv = await fs.readFile(resolvedOut, "utf8");
          const parsed = parseRunCsv(csv);
          return ok({
            rowCount: parsed.rows.length,
            columns: parsed.columns,
            summary: parsed.summary,
            rows: pickRows(parsed.rows, limit),
            csvPath: resolvedOut,
            design: resolvedDesign,
          });
        }

        const args = [...commonArgs, "--inline-result"];
        const envelope = await runner.runJson<SimulationContent>(args, { design: resolvedDesign });
        const content = requireOkContent(envelope, "poietic run");
        const parsed = parseSimulationColumns(content.data.columns);
        return ok({
          rowCount: parsed.rows.length,
          columns: parsed.columns,
          summary: parsed.summary,
          rows: pickRows(parsed.rows, limit),
          timeSettings: {
            startTime: content.data.time_settings.start_time,
            timeStep: content.data.time_settings.time_step,
            finalTime: content.data.time_settings.final_time,
          },
          design: resolvedDesign,
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
