/**
 * Exchange tools: SVG/DOT export, plane import/export.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { PoieticError } from "../errors.js";
import { ok, toolError } from "./common.js";

function assertInWorkspace(runner: PoieticRunner, p: string): string {
  const resolved = path.resolve(p);
  const rel = path.relative(runner.workspace, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new PoieticError(`Path is outside the allowed workspace (${runner.workspace}): ${resolved}`);
  }
  return resolved;
}

const designArg = {
  design: z.string().optional().describe("Path to the design file. Defaults to the current design (poietic_use_design) or POIETIC_DESIGN."),
};

export function registerExchangeTools(server: McpServer, runner: PoieticRunner): void {
  server.registerTool(
    "poietic_export_svg",
    {
      title: "Export design as SVG",
      description:
        "Export the current plane as an SVG diagram. Note: pictograms require a pictogram collection " +
        "file (from the Diagramming package); without it the diagram renders with plain shapes.",
      inputSchema: {
        outputPath: z.string().describe("SVG output path (inside the workspace)."),
        plane: z.string().optional().describe("Plane name or ID (default: current plane)."),
        zoom: z.number().optional().describe("Zoom level in % (default 100)."),
        pictogramScale: z.number().optional().describe("Pictogram scale (default 0.5)."),
        pictograms: z.string().optional().describe("Path to a pictogram collection file."),
        ...designArg,
      },
    },
    async ({ outputPath, plane, zoom, pictogramScale, pictograms, design }) => {
      try {
        const resolvedOut = assertInWorkspace(runner, outputPath);
        const args = ["export-svg", "-o", resolvedOut];
        if (plane !== undefined) args.push("--plane", plane);
        if (zoom !== undefined) args.push("--zoom", String(zoom));
        if (pictogramScale !== undefined) args.push("--pictogram-scale", String(pictogramScale));
        if (pictograms !== undefined) args.push("--pictograms", pictograms);
        const result = await runner.run(args, { design });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic export-svg failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ svgPath: resolvedOut, detail: result.stderr.trim() });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_write_dot",
    {
      title: "Write Graphviz DOT",
      description:
        "Write the design graph as a Graphviz DOT file (no pictogram dependency). " +
        "Omit outputPath to receive the DOT source in the response.",
      inputSchema: {
        outputPath: z.string().optional().describe("DOT output path (inside the workspace). Omit to get the DOT source as text."),
        labels: z.array(z.string()).optional().describe("Attribute names to use as node labels (e.g. [\"name\"])."),
        ...designArg,
      },
    },
    async ({ outputPath, labels, design }) => {
      try {
        const args = ["write-dot"];
        let resolvedOut: string | undefined;
        if (outputPath) {
          resolvedOut = assertInWorkspace(runner, outputPath);
          args.push("-o", resolvedOut);
        } else {
          args.push("-o", "-");
        }
        for (const label of labels ?? []) args.push("-l", label);
        const result = await runner.run(args, { design });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic write-dot failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        if (resolvedOut) {
          return ok({ dotPath: resolvedOut });
        }
        return { content: [{ type: "text", text: result.stdout }] };
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_export_plane",
    {
      title: "Export Poietic plane",
      description: "Export the current (or given) plane as a poietic design file for later import.",
      inputSchema: {
        outputPath: z.string().describe("Output .poietic path (inside the workspace)."),
        plane: z.string().optional().describe("Plane to export (default: current plane)."),
        ...designArg,
      },
    },
    async ({ outputPath, plane, design }) => {
      try {
        const resolvedOut = assertInWorkspace(runner, outputPath);
        const args = ["export", "-o", resolvedOut];
        if (plane !== undefined) args.push("--plane", plane);
        const result = await runner.run(args, { design });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic export failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ exported: resolvedOut });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_import_plane",
    {
      title: "Import Poietic plane",
      description:
        "Import a plane from another poietic design file into the current design. " +
        "identity mode: 'require' (default; object IDs must match), 'auto', or 'new' (re-identify objects).",
      inputSchema: {
        file: z.string().describe("Path to the poietic design to import from (inside the workspace)."),
        plane: z.string().optional().describe("Target plane ID or name."),
        identity: z.enum(["auto", "new", "require"]).optional().describe("Object identity mode (default: require)."),
        ...designArg,
      },
    },
    async ({ file, plane, identity, design }) => {
      try {
        const resolvedFile = assertInWorkspace(runner, file);
        await fs.access(resolvedFile);
        const args = ["import", resolvedFile];
        if (plane !== undefined) args.push("--plane", plane);
        if (identity !== undefined) args.push("--identity", identity);
        const result = await runner.run(args, { design, write: true });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic import failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ imported: resolvedFile, detail: result.stderr.trim() });
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
