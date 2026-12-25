/**
 * Prompts: task recipes encoding Stock and Flow domain knowledge.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "build_stock_and_flow_model",
    {
      title: "Build a Stock and Flow model",
      description:
        "Recipe for building a correct Poietic Stock and Flow model with the poietic_* tools: " +
        "node roles, edge semantics, formula syntax, and the validate-then-run ordering.",
      argsSchema: {
        subject: z.string().optional().describe(
          "What the model should represent (e.g. 'a savings account with compound interest').",
        ),
      },
    },
    async ({ subject }: { subject?: string }) => {
      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: buildPromptText(typeof subject === "string" ? subject : ""),
            },
          },
        ],
      };
    },
  );
}

function buildPromptText(subject: string): string {
  const intro = subject
    ? `Build a Poietic Stock and Flow model representing: ${subject}\n\n`
    : "Build a Poietic Stock and Flow model with the poietic_* tools.\n\n";
  return intro + [
    "## Workflow",
    "1. `poietic_use_design` with a design path inside the workspace, or `poietic_new_design` to start fresh.",
    "2. `poietic_metamodel` for any node type you are unsure about (attribute names and types).",
    "3. `poietic_add_node` for each Stock, FlowRate and Auxiliary.",
    "4. `poietic_connect` for Flow and Parameter edges.",
    "5. `poietic_auto_parameters` to wire required parameter edges and drop unused ones.",
    "6. `poietic_validate` - must return ok before simulating.",
    "7. `poietic_run` to simulate and summarize results.",
    "",
    "## Node roles",
    "- **Stock**: an accumulated quantity (e.g. account balance). Formula is its initial value.",
    "- **FlowRate**: a rate of change between stocks per unit simulation time. The solver applies `time_step`.",
    "- **Auxiliary**: a computed constant or helper value (e.g. an interest rate). Formula is a constant or expression.",
    "- **Simulation**: optional unstructured settings object. Its attributes are `start_time`,",
    "  `time_step`, `final_time`, `solver_type` (`euler` or `rk4`), and `flow_scaling`",
    "  (`outflow_first` or `inflow_first`). Use flow scaling when competing flows can exceed a stock.",
    "",
    "## Edge semantics",
    "- **Flow** edges connect a FlowRate to a Stock in the direction of material flow:",
    "  origin FlowRate -> target Stock means the flow adds to the stock (inflow);",
    "  origin Stock -> target FlowRate means the flow removes from the stock (outflow).",
    "- **Parameter** edges connect a value node to the node whose formula references it.",
    "  Run `poietic_auto_parameters` after editing formulas or connections: it connects required",
    "  parameter edges and disconnects unused ones. A model with unwired parameters is not a",
    "  runnable, well-formed model even if a simulation happens to succeed.",
    "  CAVEAT: `poietic_auto_parameters` does NOT wire Parameter edges into or out of",
    "  GraphicalFunction nodes. If the design has graphical functions, validate after",
    "  auto-parameters; for each reported issue, connect the missing edge explicitly",
    "  (e.g. the driving stock into the function, or the function into the formula that",
    "  references it) and validate again.",
    "  Also note: when a source text states a growth-rate goal, decide whether it is net of",
    "  depreciation. An investment goal of g% of the stock with depreciation d% yields net",
    "  growth of (g - d)%; setting g = d freezes the stock.",
    "",
    "## Formula syntax",
    "- A constant: `100`, `0.02`.",
    "- An expression over other nodes by name: `account * rate`.",
    "- Node names may contain spaces. Wrap such names in curly braces in formulas:",
    "  `{account balance} * {interest rate}`.",
    "- Name lookup is case-insensitive; spaces and underscores normalize to the same name.",
    "- Operators: + - * /, parentheses; conditions like `max(x, y)` may be available (check `poietic://features`).",
    "",
    "## Rules",
    "- Always pass string object IDs forward between tools; duplicate names resolve arbitrarily.",
    "- Tools that read or edit design content default to the main composite. Pass `composite` to target",
    "  another composite ID or composite version ID.",
    "- `poietic_set_attributes` and `poietic_unset_attributes` each create one undo history entry per call.",
    "- `poietic_auto_parameters` reports counts, not individual edge IDs; use `poietic_get_design` to inspect",
    "  the resulting edges.",
    "- Prefer `finalTime` and `timeStep` when running. `steps` is deprecated in poietic-tool v0.12.",
    "- The `rk4` solver is supported and fixed in v0.12.",
    "- After the human edits the design in Poietic Playground and saves, the fingerprint guard will",
    "  refuse writes until you re-read the design with `poietic_get_design`.",
  ].join("\n");
}
