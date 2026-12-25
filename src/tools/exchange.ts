/**
 * Exchange tools: SVG/DOT output and design extract/import.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { PoieticRunner } from "../poietic.js";
import { PoieticError } from "../errors.js";
import { requireOkContent } from "../parse/result.js";
import {
  assertInWorkspace,
  compositeArg,
  designArg,
  ok,
  pushComposite,
  requireDesign,
  text,
  toolError,
} from "./common.js";

export function registerExchangeTools(server: McpServer, runner: PoieticRunner): void {
  server.registerTool(
    "poietic_export_svg",
    {
      title: "Export design as SVG",
      description:
        "Export the selected composite as an SVG diagram. Note: pictograms require a pictogram " +
        "collection file (from the Diagramming package); without it the diagram renders with plain shapes.",
      inputSchema: {
        outputPath: z.string().describe("SVG output path (inside the workspace)."),
        zoom: z.number().optional().describe("Zoom level in % (default 100)."),
        pictogramScale: z.number().optional().describe("Pictogram scale (default 0.5)."),
        pictograms: z.string().optional().describe("Path to a pictogram collection file."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ outputPath, zoom, pictogramScale, pictograms, design, composite }) => {
      try {
        const resolvedDesign = requireDesign(runner, design);
        const resolvedOut = assertInWorkspace(runner, outputPath);
        const args = ["export-svg", "-o", resolvedOut];
        if (zoom !== undefined) args.push("--zoom", String(zoom));
        if (pictogramScale !== undefined) args.push("--pictogram-scale", String(pictogramScale));
        if (pictograms !== undefined) args.push("--pictograms", pictograms);
        pushComposite(args, composite);
        const envelope = await runner.runJson<{ path: string; format: string }>(args, {
          design: resolvedDesign,
        });
        const content = requireOkContent(envelope, "poietic export-svg");
        return ok({ svgPath: content.data.path, format: content.data.format });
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
        "Write the selected composite as a Graphviz DOT file (no pictogram dependency). " +
        "Omit outputPath to receive the DOT source in the response.",
      inputSchema: {
        outputPath: z.string().optional().describe("DOT output path (inside the workspace). Omit to get the DOT source as text."),
        labels: z.array(z.string()).optional().describe("Attribute names to use as node labels (e.g. [\"name\"])."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ outputPath, labels, design, composite }) => {
      try {
        const resolvedDesign = requireDesign(runner, design);
        const args = ["write-dot"];
        for (const label of labels ?? []) args.push("-l", label);
        pushComposite(args, composite);

        if (outputPath) {
          const resolvedOut = assertInWorkspace(runner, outputPath);
          const envelope = await runner.runJson<{ path: string; format: string }>(
            [...args, "-o", resolvedOut],
            { design: resolvedDesign },
          );
          const content = requireOkContent(envelope, "poietic write-dot");
          return ok({ dotPath: content.data.path, format: content.data.format });
        }

        // `write-dot --json` requires a file. Use a temporary one to keep the
        // same structured result path, then return the source inline.
        const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "poietic-mcp-dot-"));
        const tmpPath = path.join(tmpDir, "output.dot");
        try {
          const envelope = await runner.runJson<{ path: string; format: string }>(
            [...args, "-o", tmpPath],
            { design: resolvedDesign },
          );
          requireOkContent(envelope, "poietic write-dot");
          const dot = await fs.readFile(tmpPath, "utf8");
          return text(dot);
        } finally {
          await fs.rm(tmpDir, { recursive: true, force: true });
        }
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_extract",
    {
      title: "Extract Poietic design content",
      description:
        "Extract the selected composite version as a content-only design document for later import. " +
        "The extracted document contains object content (not roots, history or other composites). " +
        "Returns the written path.",
      inputSchema: {
        outputPath: z.string().describe("Output .poietic path (inside the workspace)."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ outputPath, design, composite }) => {
      try {
        const resolvedDesign = requireDesign(runner, design);
        const resolvedOut = assertInWorkspace(runner, outputPath);
        const args = ["extract", "-o", resolvedOut];
        pushComposite(args, composite);
        const result = await runner.run(args, { design: resolvedDesign });
        if (result.code !== 0) {
          throw new PoieticError(result.stderr.trim() || "poietic extract failed", {
            stderr: result.stderr,
            exitCode: result.code,
          });
        }
        return ok({ extracted: resolvedOut });
      } catch (err) {
        return toolError(err);
      }
    },
  );

  server.registerTool(
    "poietic_import",
    {
      title: "Import Poietic design content",
      description:
        "Import a design or an extracted design fragment into a composite version. " +
        "identity mode: 'auto' (default; preserve available object IDs, create new ones for conflicts), " +
        "'require' (object IDs must be available), or 'new' (re-identify objects). " +
        "The optional composite selects the target composite or version to base the import on.",
      inputSchema: {
        file: z.string().describe("Path to the poietic design to import from (inside the workspace)."),
        identity: z.enum(["auto", "new", "require"]).optional().describe("Object identity mode (default: auto)."),
        ...designArg,
        ...compositeArg,
      },
    },
    async ({ file, identity, design, composite }) => {
      try {
        const resolvedDesign = requireDesign(runner, design);
        const resolvedFile = assertInWorkspace(runner, file);
        await fs.access(resolvedFile);
        const args = ["import", resolvedFile];
        if (identity !== undefined) args.push("--identity", identity);
        pushComposite(args, composite);
        const envelope = await runner.runJson<{ composite_version_id: string }>(args, {
          design: resolvedDesign,
          write: true,
        });
        const content = requireOkContent(envelope, "poietic import");
        return ok({
          imported: resolvedFile,
          compositeVersionId: content.data.composite_version_id,
          design: resolvedDesign,
        });
      } catch (err) {
        return toolError(err);
      }
    },
  );
}
