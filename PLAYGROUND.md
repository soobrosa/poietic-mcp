# Working with Poietic Playground (human + agent handoff)

This server is built for a workflow where a human designs in
[Poietic Playground](https://github.com/OpenPoiesis/poietic-playground) and an
agent edits the **same `.poietic` file** through the `poietic_*` tools. There
is no IPC with the app and no reload-on-change: the design file is the only
channel.

## The handoff loop

1. Agent binds the design: `poietic_use_design`.
2. Agent edits: add nodes, connect edges, set formulas.
3. Agent validates and simulates: `poietic_validate`, `poietic_run`.
4. Human opens (or reopens) the file in the playground to see the result.
5. Human edits and saves in the playground.
6. Agent's next write is **refused** by the fingerprint guard with a message
   to re-read. The agent calls `poietic_get_design`, sees the human's changes,
   and continues.

## The clobber hazard

Every CLI invocation is a whole-file read-modify-write. Without a guard, an
agent write between two playground saves would silently discard the human's
manual edits - and a playground save would discard agent edits made since the
agent's last read. The fingerprint guard (content hash recorded at bind/write
time, checked before every write) converts that silent loss into a detected
conflict. It cannot merge; the losing side must re-apply.

Rules of thumb:

- **Agent:** if a write fails with a fingerprint conflict, re-read
  (`poietic_get_design`), diff mentally against what you planned, and re-apply.
  Never retry the write blind.
- **Human:** if the playground shows stale state, close and reopen the file -
  the agent may have written since you opened it.
- **Both:** keep one side quiescent while the other works on a design. The
  guard catches accidents; it works best when they are rare.

## Agent model-building recipe

See the `build_stock_and_flow_model` prompt for the full recipe. Short
version:

- **Stock** accumulates (initial value in `formula`), **FlowRate** moves
  material between stocks, **Auxiliary** holds constants and helpers.
- **Flow** edges connect FlowRate <-> Stock in the direction of flow.
- **Parameter** edges connect value nodes into the formulas that use them;
  run `poietic_auto_parameters` after formula/connection edits so required
  edges exist and stale ones are gone.
- Always `poietic_validate` before `poietic_run`; thread numeric object IDs,
  not names.

## Undo semantics

Each tool call is one upstream transaction (one undo entry). Note that
`poietic_set_attributes` with N attributes creates N entries - one `undo`
reverses only the last attribute. Undo/redo here is the design's own plane
history, shared with the playground's undo.
