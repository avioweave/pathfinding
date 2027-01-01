/**
 * Dynamic/moving-obstacle replanning — classical, stateless, no new search
 * algorithm. `aStar` is already cheap and pure: the correct way to react to
 * a moving/appearing obstacle is "remove the blocked node(s) from the graph
 * and re-run `aStar` from the agent's current position," not an incremental
 * algorithm (D* Lite, LPA*) layered on top. This module exists so that
 * re-run-on-change pattern has one documented, tested entry point instead
 * of every consumer (`people`, `automobiles`, `autopilot`) re-deriving it.
 *
 * Scope: detects when a previously-found path has been invalidated by newly
 * blocked nodes, and replans from wherever the agent currently is. It does
 * NOT simulate moving obstacles itself (that's sim/consumer state) and does
 * NOT do multi-agent collision avoidance (explicit README non-goal) — it
 * only answers "is my path still valid, and if not, what's the new one."
 */
import type { GraphEdge, GraphNode, NavGraph } from './graph.ts';
import { buildGraph } from './graph.ts';
import type { AStarOptions, AStarResult } from './astar.ts';
import { aStar } from './astar.ts';

/**
 * True if any node from `fromIndex` onward in `path` (inclusive) is in
 * `blockedIds` — i.e. the remaining, not-yet-walked portion of the path is
 * no longer traversable. The already-walked prefix is irrelevant: an agent
 * that already passed through a node doesn't care if it's blocked now.
 */
export function isPathBlocked(path: readonly string[], blockedIds: ReadonlySet<string>, fromIndex = 0): boolean {
  for (let i = fromIndex; i < path.length; i += 1) {
    if (blockedIds.has(path[i]!)) return true;
  }
  return false;
}

export interface RebuildGraphWithoutOptions {
  /** Node ids to remove entirely (hard obstacles), along with every edge touching them. */
  blockedIds: ReadonlySet<string>;
}

/**
 * Removes `blockedIds` from `graph` and returns a fresh `NavGraph` with
 * those nodes (and every edge touching them) gone — the same "obstacle
 * removes the node" rule the live demo's wall brush already uses, exposed
 * here as a reusable, tested function instead of demo-only inline logic.
 */
export function rebuildGraphWithout(graph: NavGraph, options: RebuildGraphWithoutOptions): NavGraph {
  const { blockedIds } = options;
  const nodes: GraphNode[] = [];
  for (const node of graph.nodes.values()) {
    if (!blockedIds.has(node.id)) nodes.push(node);
  }
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  for (const [fromId, neighbors] of graph.neighbors.entries()) {
    if (blockedIds.has(fromId)) continue;
    for (const neighbor of neighbors) {
      if (blockedIds.has(neighbor.to)) continue;
      // Edges are stored directed in both directions for bidirectional links;
      // re-emit each undirected pair once as bidirectional, anything left
      // over (one direction only) as directed.
      const key = `${fromId}\u0000${neighbor.to}`;
      const reverseKey = `${neighbor.to}\u0000${fromId}`;
      if (seen.has(key) || seen.has(reverseKey)) continue;
      const reverseNeighbors = graph.neighbors.get(neighbor.to) ?? [];
      const hasReverse = reverseNeighbors.some((n) => n.to === fromId && n.weight === neighbor.weight);
      seen.add(key);
      if (hasReverse) seen.add(reverseKey);
      edges.push({ from: fromId, to: neighbor.to, weight: neighbor.weight, bidirectional: hasReverse });
    }
  }
  return buildGraph({ nodes, edges });
}

export interface ReplanOptions extends AStarOptions {
  /** Node ids now impassable (a spawned obstacle, a closed road, etc). */
  blockedIds: ReadonlySet<string>;
}

export interface ReplanResult extends AStarResult {
  /** Whether `blockedIds` actually removed anything reachable from the graph passed in. */
  replanned: true;
}

/**
 * Replans from `currentId` to `goalId` on `graph` with `blockedIds` removed.
 * This is the one call a consumer makes every time it learns about a new
 * obstacle: no persistent state, no incremental repair — just "rebuild the
 * graph minus the obstacle, search again from where the agent actually is."
 * Throws `RangeError` (via `aStar`) if `currentId`/`goalId` aren't in the
 * resulting graph — including when the agent's own current node got blocked.
 */
export function replanPath(graph: NavGraph, currentId: string, goalId: string, options: ReplanOptions): ReplanResult {
  const { blockedIds, ...astarOptions } = options;
  const clearedGraph = rebuildGraphWithout(graph, { blockedIds });
  const result = aStar(clearedGraph, currentId, goalId, astarOptions);
  return { ...result, replanned: true };
}
