# AvioWeave Pathfinding

Ground-agent wayfinding for the AvioWeave sim — "how to find a path via GPS," generalized beyond
cars to any agent that needs to get from A to B over the sim's road/trail/terrain graph.

## Why this repo exists

Lewis (2026-12-31), listing concrete small-model-worthy tasks: *"how to find a path via gps."*
Multiple consumers need this independently: NPCs walking between buildings, AI ground vehicles
(`automobiles`, `heavy-equipment`), and AI aircraft taxi/ground-ops (`autopilot`) — better as one
shared library than reimplemented per repo, same shape as `foundation` and `rigging`.

## Scope — classical graph search first, learned preference second

1. **Graph construction** (`src/graph.ts`) — build a navigable graph from the sim's road network
   (`trace`), building footprints/doors (`buildings`, `interiors`), and terrain walkability
   (`terrain`/`surfaces` slope and material). This is data plumbing, not ML.
2. **Core search** (`src/astar.ts`) — standard A*/Dijkstra over that graph. Correct, fast,
   debuggable, zero ML dependency. This alone is enough for "an NPC can walk to work."
3. **Multi-agent variants** (`src/variants.ts`) — pedestrian graph (sidewalks, building
   interiors via `interiors`) vs. vehicle graph (roads, turn restrictions) vs. aircraft ground
   graph (taxiways) as distinct graph *types* sharing the same `astar.ts` core.
4. **Path preference model** (`src/preference.ts`, optional, built on `minds`) — a small net that
   biases edge weights per-agent (e.g. this NPC prefers the scenic riverside route, this driver
   avoids unpaved roads) so not every agent of the same type takes the literal shortest path.
   Explicitly optional and additive: correctness never depends on this layer existing.

## Consumers / dependents

- `people` — NPC walking between home/work/shops.
- `automobiles`, `heavy-equipment` — AI-driven vehicles routing on roads.
- `autopilot` — ground-ops taxi routing, and en-route legs between the sim's known waypoints.
- `minds` — houses the optional preference net described in (4).

## Non-goals

- Not a traffic-simulation/flow model (vehicle-vehicle interaction, congestion) — that's a
  separate concern for whichever repo owns traffic behavior; this repo only answers "what's the
  path," not "how do multiple agents avoid each other on it."

## Status

v1 shipped (2026-12-31): `src/graph.ts` (`buildGraph`), `src/astar.ts` (`aStar`, admissible
`euclideanHeuristic`, `zeroHeuristic`/Dijkstra fallback), `src/variants.ts`
(`buildPedestrianGraph`/`buildVehicleGraph` sharing the `astar.ts` core), and `src/preference.ts`
(types + a documented, intentionally unimplemented extension point for item 4 above). 26 unit
tests pass, including a hand-built known-answer graph and a cross-check against an independent BFS
oracle on a 6x6 grid. Live demo: <https://avioweave.github.io/pathfinding/> (plain canvas, builds a
real grid graph and runs the real `aStar()` on click). See `avioweave/avioweave` tracker.
