/**
 * Path preference layer — DOCUMENTED EXTENSION POINT, NOT IMPLEMENTED in v1.
 *
 * Per `README.md` item 4: an optional, additive layer built on `minds` that
 * biases per-agent edge weights so not every agent of the same type takes
 * the literal shortest path (e.g. this NPC prefers the scenic riverside
 * route, this driver avoids unpaved roads). Correctness of `astar.ts` never
 * depends on this file — it only ever adjusts the weight `aStar` sees, never
 * the search algorithm itself.
 *
 * Intended shape for whoever (likely this repo, consuming `minds`) builds
 * it: a `PathPreferenceModel` wraps a base `NavGraph` and exposes a
 * `Heuristic`-compatible weight adjustment, so a preference-aware path is
 * just `aStar(preferredGraph, start, goal)` with no changes to `astar.ts`.
 * The two plausible integration points, in increasing order of cost:
 *
 * 1. Rescale each edge's weight once via `preferenceWeight` before calling
 *    `buildGraph`/`buildPedestrianGraph`/`buildVehicleGraph` — cheapest,
 *    works today with zero new code, but the bias is baked in at build time
 *    (one graph per agent "profile" rather than per literal agent).
 * 2. A live per-agent multiplier applied inside `aStar`'s relax step — would
 *    need a small, optional hook added to `AStarOptions` (e.g.
 *    `edgeWeight?: (fromId, toId, baseWeight) => number`); not added in v1
 *    to keep the search core's surface area minimal until `minds` actually
 *    has a model to plug in.
 */
import type { NavGraph } from './graph.ts';

/**
 * What a future `minds`-trained preference net is expected to provide:
 * given an edge and its base weight, return the weight this agent should
 * actually perceive (same units, >= 0; a model that returns 0 or negative
 * values is a bug in the model, not in this layer).
 */
export interface PathPreferenceModel {
  /** Returns the perceived weight for the edge `fromId` -> `toId`, given its graph-computed `baseWeight`. */
  preferenceWeight(fromId: string, toId: string, baseWeight: number, graph: NavGraph): number;
}

/**
 * Not implemented in pathfinding v1. Reserved so the function (and its
 * eventual signature) is discoverable from this module without a breaking
 * rename later; calling it is always a mistake today.
 */
export function applyPathPreference(_graph: NavGraph, _model: PathPreferenceModel): never {
  throw new Error(
    'applyPathPreference is not implemented in @avioweave/pathfinding v1 — ' +
      'see src/preference.ts for the intended extension point once `minds` has a model to plug in.',
  );
}
