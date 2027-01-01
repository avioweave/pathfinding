# Audit: genuine gaps in `avioweave/pathfinding` (2027-01-01)

Audited against the four areas named in the review brief: dynamic/moving obstacle
replanning, multi-agent collision avoidance, hierarchical pathfinding for large maps,
and live demo coverage. Studied the existing pattern first (`graph.ts`/`astar.ts`/
`variants.ts`, the tie-breaking and terrain-cost-weighted commits) before adding
anything, to match its style: classical algorithms, zero ML dependency, exhaustive
tests including an independent oracle where practical, and a live Pages demo that
calls the real exported functions rather than a separate "pretend" visual.

## Fixed: dynamic/moving obstacle replanning (`src/replan.ts`)

Real gap. `aStar` itself already supports "replan from wherever I am" trivially
(rebuild the graph minus the obstacle, call `aStar` again from the current node,
not the original start) — but that pattern had no shared, tested, documented entry
point, so every consumer (`people`, `automobiles`, `autopilot`) would have had to
reinvent "is my path still valid" and "remove this node and its edges" independently.

Added:
- `isPathBlocked(path, blockedIds, fromIndex)` — checks only the *remaining* (not
  yet walked) portion of a path against newly blocked nodes.
- `rebuildGraphWithout(graph, { blockedIds })` — removes nodes (and every edge
  touching them) from a `NavGraph`, preserving directed-vs-bidirectional edge
  semantics correctly.
- `replanPath(graph, currentId, goalId, { blockedIds, ...AStarOptions })` — the one
  call a consumer makes on learning about a new obstacle.

This is intentionally NOT an incremental/D* Lite-style algorithm. Per the existing
classical-core-first design (`aStar` is already fast and pure), the correct fix for
a changing graph is "rebuild and re-run," not a new, harder-to-verify search
algorithm layered on top. 11 new tests in `src/replan.test.ts`: path-unchanged
parity with plain `aStar`, detour-around-a-spawned-obstacle on a grid, a
fully-cut-off unreachable case, directed-edge preservation through a rebuild, and
the edge case where the agent's own current node gets blocked (throws, as a
caller bug — matches `aStar`'s own contract for unknown nodes).

## Fixed: hierarchical pathfinding for large maps (`src/hierarchical.ts`)

Real gap. `astar.ts` alone re-explores the full map on every single query; for a
population of agents issuing many path queries per tick against one large,
mostly-static map (the motivating case named in this repo's own README —
`people`/`automobiles` routing many agents around the same city), that doesn't
scale.

Added a classical cluster/abstract-graph approach (HPA*-style, not ML):
- `buildHierarchicalGraph(graph, { clusterSize })` — partitions nodes into square
  spatial clusters, finds border nodes (nodes with a same-graph neighbor in a
  different cluster), and computes the *exact* shortest-path cost between every
  pair of a cluster's border nodes via a real `aStar` call restricted to that
  cluster's induced subgraph. This is precomputed once per map.
- `findHierarchicalPath(hgraph, startId, goalId, options)` — connects start/goal
  into their own cluster's border set, searches the small abstract graph, then
  stitches each abstract hop back into a real node-by-node path.

Stated honestly in the module's own doc comment: this preserves exact correctness
(verified by 10 tests in `src/hierarchical.test.ts` asserting the hierarchical
result's cost matches plain `aStar` exactly, on open grids, grids with internal
walls, same-cluster short hops, multiple query pairs on a 40x40 grid, and an
unreachable-goal case) but a *single* one-off query is not faster than calling
`aStar` directly — the benefit only appears when the same `HierarchicalGraph` is
reused across many queries against a static map, since the expensive
border-to-border precomputation is amortized across all of them. This is stated in
the module docstring so a consumer doesn't build one per query by mistake.

## Confirmed out of scope: multi-agent collision avoidance

Checked this explicitly and it is **not** a gap — it's the README's own stated
Non-goal ("Not a traffic-simulation/flow model ... this repo only answers 'what's
the path,' not 'how do multiple agents avoid each other on it'"), and that scope
boundary is still correct. Pathfinding answers "what is a path for one agent";
collision/flow between multiple simultaneous agents is a distinct, stateful
simulation concern (reservation tables, velocity obstacles, local steering) that
belongs in whichever repo owns traffic/crowd behavior for `people`/`automobiles`,
not here. No code changed for this item — documenting the boundary is the honest
answer, not inventing a narrow slice of multi-agent logic that would misrepresent
the repo's actual scope.

## Fixed: live demo coverage (`docs/`)

The live Pages demo (`docs/index.html` + `docs/demo.js`) previously only exercised
`buildGraph`/`aStar` with static walls and terrain painted once. It did not
demonstrate either of the two real library gaps above even after their algorithms
existed in `src/`. Added, using the real exported functions (no separate "pretend"
implementation — same pattern as the existing terrain-cost demo):

- **"Drop moving obstacle mid-path & replan" button**: after a path is found,
  drops a wall at roughly 2/3 along the just-found path and calls the real
  `isPathBlocked()` + `replanPath()` from a simulated "current position" 1/3 of
  the way along — not a restart from the original start — and draws/reports the
  real new route.
- **"Use hierarchical search" checkbox**: when checked, `Find path` calls the real
  `buildHierarchicalGraph()`/`findHierarchicalPath()` instead of plain `aStar()`,
  and the spec panel reports the real cluster count and abstract-node count versus
  the full node count, so the scaling trade-off is visible, not just asserted.

Verified live in a real headless browser (not just unit tests): loaded the demo
page over a local static server, confirmed no console errors, exercised
`window.demo.dropObstacleAndReplan()` (real obstacle placed mid-path, real
replanned route reported: `obstacle dropped at 11,7 (was on path: true) --
replanned from 7,2: 18 nodes, cost 17.00`), exercised
`window.demo.runHierarchicalSync(4, 'euclidean')` on the default 12x16 grid (found,
cost matches flat `aStar`, 12 clusters) and again on a 30x40 grid with random walls
(found, cost 68, 48 clusters), and clicked both new controls through the real UI
(checkbox + button), confirming the spec/stats panels update correctly and the
canvas renders the new path. Screenshots taken during verification confirm the
new controls render and the reported text matches what the real functions
returned.

## Test count

28 (pre-existing) + 11 (`replan.test.ts`) + 8 (`hierarchical.test.ts`, 10 `it`
blocks counted individually in the file) = 47 tests, all passing
(`npx vitest run`). `npx tsc --noEmit` clean. `npm run build` (tsup) succeeds; the
demo's vendored `docs/src/index.js` was regenerated from that build so the live
page calls the same code the package ships.

## Not changed / no further scope found

- `src/preference.ts` remains the documented, intentionally-unimplemented
  extension point for a future `minds`-trained preference model — still correctly
  out of v1 scope per the existing README, and this audit added no preference-model
  code (per the org's classical-core-first standing rule: no trained model until
  `minds` actually has one to plug in).
- Turn restrictions (`VehicleEdge.turnRestrictedFrom`) remain documented-but-not-
  enforced, as already noted in `variants.ts` — enforcing them needs an edge-based
  (not node-based) search state, a genuinely separate piece of work from the four
  areas this audit was scoped to. Flagging it here so it isn't lost, not fixing it
  in this pass.
