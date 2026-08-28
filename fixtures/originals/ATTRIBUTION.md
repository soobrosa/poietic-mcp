fixtures/originals/Capital.poietic
===================================

Original input model, committed as a fixture for the Capital rebuild test.

Upstream source
---------------

Comes from the OpenPoiesis examples repository:

- File: <https://github.com/OpenPoiesis/poietic-examples/blob/main/ThinkingInSystems/Capital.poietic>
- Repo: <https://github.com/OpenPoiesis/poietic-examples> ("Demo designs for
  the Poietic toolkit", licensed CC-BY-SA-4.0)
- Author: Stefan Urbanek
- History: added 2023-09-11 (commit "Added stock-flow model Capital ... from
  the book Thinking in Systems (fig.42)"); converted to the poietic JSON file
  format upstream on 2025-05-14 (commit 89d41b8).

Intellectual origin
-------------------

- Title (DesignInfo object): "Economic capital with its reinforcing growth
  loop constrained by a renewable resource"
- Book: Donella Meadows, _Thinking in Systems: A Primer_; upstream README and
  the model's own BibliographicalReference cite "Figure 42-45" (the capital /
  renewable-resource example of chapter 4, the system whose reinforcing
  growth loop runs against a regenerating resource stock).
- License: Creative Commons Attribution-ShareAlike 4.0 International
  (declared in the DesignInfo object; matches the upstream repo LICENSE).

Relationship between this file and upstream
-------------------------------------------

The upstream `main` copy is in the old design format (`format_version: 0.1`,
metamodel `StockAndFlow`, string names as object references, 10 edges). This
committed copy is a conversion to the current format (`format_version: 0.2.0`,
metamodel `StockFlow`, numeric object/snapshot ids, plane history) with all
parameter edges materialized.

Verified equivalent (2026-08-28, semantic comparison of both files):

- All 15 model nodes identical: same types, names, formulas, and graphical
  function points (yield, price, regeneration_rate).
- Upstream's 10 edges (4 Flow, 3 ChartSeries, 3 Parameter) are a strict
  subset of this file's 22; the 12 extra edges are exactly the Parameter
  edges that `poietic edit auto-parameters` wires (upstream relies on running
  that command after import, per the examples repo README).
- Both simulate identically; see `src/test/capital.test.mjs`, which rebuilds
  this model through the MCP tools and asserts the rebuilt simulation
  reproduces this file's output variable by variable.
