/**
 * Standard A* search over a `NavGraph` (see `graph.ts`). Degrades to
 * Dijkstra when given a heuristic that always returns 0. Correct, fast,
 * debuggable, zero ML dependency — this alone is enough for "can an agent
 * walk/drive from A to B."
 */
import type { NavGraph } from './graph.ts';
import { euclideanDistance } from './graph.ts';

/** Estimated remaining cost from `fromId` to `toId`. Must never overestimate the true cost to stay admissible. */
export type Heuristic = (fromId: string, toId: string, graph: NavGraph) => number;

/** Admissible for any graph whose edge weights are >= the straight-line distance between their endpoints (true for `buildGraph`'s default weights). */
export const euclideanHeuristic: Heuristic = (fromId, toId, graph) => {
  const from = graph.nodes.get(fromId);
  const to = graph.nodes.get(toId);
  if (!from || !to) return 0;
  return euclideanDistance(from, to);
};

/** Always 0: admissible for any graph, but makes `aStar` behave exactly like Dijkstra (explores more nodes). */
export const zeroHeuristic: Heuristic = () => 0;

export interface AStarOptions {
  /** Defaults to `euclideanHeuristic`. */
  heuristic?: Heuristic;
}

export interface AStarResult {
  found: boolean;
  /** Node ids from start to goal inclusive; empty when `found` is false. */
  path: string[];
  /** Total path cost; `Infinity` when `found` is false. */
  cost: number;
  /** Nodes popped off the open set (settled), exposed for tests/diagnostics — not part of the path contract. */
  visitedCount: number;
  /** Node ids in the exact order they were settled (closed), for visualization/diagnostics. `visitedOrder.length === visitedCount`. */
  visitedOrder: string[];
}

interface OpenEntry {
  id: string;
  f: number;
}

/** Binary min-heap keyed by `f`, local to this module — no external dependency for the priority queue. */
class MinHeap {
  private readonly items: OpenEntry[] = [];

  get size(): number {
    return this.items.length;
  }

  push(entry: OpenEntry): void {
    const items = this.items;
    items.push(entry);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent]!.f <= items[i]!.f) break;
      [items[parent], items[i]] = [items[i]!, items[parent]!];
      i = parent;
    }
  }

  pop(): OpenEntry | undefined {
    const items = this.items;
    if (items.length === 0) return undefined;
    const top = items[0]!;
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = i * 2 + 2;
        let smallest = i;
        if (left < items.length && items[left]!.f < items[smallest]!.f) smallest = left;
        if (right < items.length && items[right]!.f < items[smallest]!.f) smallest = right;
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i]!, items[smallest]!];
        i = smallest;
      }
    }
    return top;
  }
}

function reconstructPath(cameFrom: ReadonlyMap<string, string>, goalId: string, startId: string): string[] {
  const path = [goalId];
  let current = goalId;
  while (current !== startId) {
    const prev = cameFrom.get(current);
    if (prev === undefined) break;
    path.push(prev);
    current = prev;
  }
  path.reverse();
  return path;
}

/**
 * Finds the lowest-cost path from `startId` to `goalId` over `graph`.
 *
 * Throws `RangeError` if either id isn't in the graph (a caller bug, not a
 * "no path" case). An unreachable goal is reported via
 * `{ found: false, path: [], cost: Infinity }`, not an exception.
 */
export function aStar(graph: NavGraph, startId: string, goalId: string, options?: AStarOptions): AStarResult {
  if (!graph.nodes.has(startId)) throw new RangeError(`aStar: unknown start node "${startId}"`);
  if (!graph.nodes.has(goalId)) throw new RangeError(`aStar: unknown goal node "${goalId}"`);

  if (startId === goalId) {
    return { found: true, path: [startId], cost: 0, visitedCount: 0, visitedOrder: [] };
  }

  const heuristic = options?.heuristic ?? euclideanHeuristic;

  const gScore = new Map<string, number>([[startId, 0]]);
  const cameFrom = new Map<string, string>();
  const closed = new Set<string>();
  const open = new MinHeap();
  open.push({ id: startId, f: heuristic(startId, goalId, graph) });

  let visitedCount = 0;
  const visitedOrder: string[] = [];

  for (let entry = open.pop(); entry !== undefined; entry = open.pop()) {
    const { id } = entry;
    if (closed.has(id)) continue; // stale heap entry superseded by a better gScore
    closed.add(id);
    visitedCount += 1;
    visitedOrder.push(id);

    if (id === goalId) {
      return {
        found: true,
        path: reconstructPath(cameFrom, goalId, startId),
        cost: gScore.get(goalId)!,
        visitedCount,
        visitedOrder,
      };
    }

    const currentG = gScore.get(id)!;
    for (const neighbor of graph.neighbors.get(id) ?? []) {
      if (closed.has(neighbor.to)) continue;
      const tentativeG = currentG + neighbor.weight;
      if (tentativeG < (gScore.get(neighbor.to) ?? Infinity)) {
        cameFrom.set(neighbor.to, id);
        gScore.set(neighbor.to, tentativeG);
        open.push({ id: neighbor.to, f: tentativeG + heuristic(neighbor.to, goalId, graph) });
      }
    }
  }

  return { found: false, path: [], cost: Infinity, visitedCount, visitedOrder };
}
