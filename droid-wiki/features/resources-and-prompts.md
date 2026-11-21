# Resources and prompts

Beyond the 20 tools, the server registers four MCP resources (in `src/resources.ts`) and one prompt (`src/prompts.ts`). Resources give the agent cheap access to stable reference data; the prompt encodes Stock and Flow domain knowledge as a reusable recipe.

## Resources

| URI | Contents | Availability |
|---|---|---|
| `poietic://metamodel` | Full metamodel as markdown: object types, traits, attributes, edge types | All versions |
| `poietic://builtins` | Formula operators, functions, and built-in variables | poietic-tool v0.8+ |
| `poietic://design/current` | Current design as normalized JSON (same shape as `poietic_get_design`) | All versions |
| `poietic://design/current/diagram.svg` | Current plane rendered as SVG | All versions |

The metamodel and builtins contents are cached on the runner (`src/poietic.ts`), so repeated reads do not re-spawn the CLI. The design resources track the session's current design set by `poietic_use_design`.

The metamodel resource is the schema-discovery path: check attribute names and types there before setting attributes, especially for the v0.9 `Simulation` object whose attributes changed at v0.8 (`start_time`/`time_step`/`final_time` replacing `initial_time`/`time_delta`/`end_time`). The builtins resource answers the "does `max(x, y)` exist?" question before a formula uses it.

## The build_stock_and_flow_model prompt

The prompt takes an optional `subject` argument (for example, "a savings account with compound interest") and returns a user message containing the full modeling recipe. It encodes:

**The workflow order**: bind or create a design, check the metamodel for unfamiliar types, add nodes, connect edges, run `poietic_auto_parameters`, validate until `ok`, then run the simulation. The validate-then-run ordering is stated as a rule because a model with formula errors fails in `poietic_run` anyway, and `poietic_validate` reports the issues in structured form.

**Node roles**: Stock (accumulated quantity; its formula is the initial value), FlowRate (rate of change per unit time; the solver applies `time_step`), Auxiliary (computed helper value), and the optional Simulation settings object with `start_time`, `time_step`, `final_time`, `solver_type`, and `flow_scaling`.

**Edge semantics**: Flow edges connect a FlowRate and a Stock in the direction of material flow - FlowRate to Stock is an inflow, Stock to FlowRate is an outflow. Parameter edges connect a value node to the node whose formula references it, and the prompt includes the caveat that `poietic_auto_parameters` does not wire Parameter edges into or out of GraphicalFunction nodes; those must be connected explicitly after validation flags them.

**Formula syntax**: constants (`100`, `0.02`), expressions over other nodes by name (`account * rate`), and curly-brace quoting for names containing spaces - `{account balance} * {interest rate}`. Name lookup is case-insensitive; spaces and underscores normalize to the same name.

**The net-versus-gross lesson**: a stated growth-rate goal is usually a *net* rate. An investment goal of g% of a stock with d% depreciation yields net growth of (g - d)%; setting g = d freezes the stock. The gross goal must be depreciation plus the desired growth. This came out of the from-prose experiment (`src/test/from-description.mjs`) building models from plain descriptions.

**Mechanical rules**: pass numeric object IDs between tools (duplicate names resolve arbitrarily), prefer `finalTime` over the deprecated `steps`, and re-read the design with `poietic_get_design` after a human saves it in Poietic Playground so the fingerprint guard unblocks writes.

Agents get the prompt automatically when the user asks for the guided recipe; the text is static apart from the subject line, so its content is a stable contract between the server and any MCP client.
