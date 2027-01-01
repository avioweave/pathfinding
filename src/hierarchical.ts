/**
 * Hierarchical pathfinding for large maps. Classical, not ML: the technique
 * is the well-known cluster/abstract-graph approach (HPA*-style) — partition
 * the map into clusters, precompute the cost between every pair of cluster
 * "border" nodes once, then answer any number of start/goal queries on that
 * small abstract graph instead of re-searching the full map every time.
 *
 * This is a genuine scaling gap `astar.ts` alone doesn't address: `aStar`
 * is correct and fast for one query, but an NPC/vehicle population issuing
 * many queries per second against one large, mostly-static map (the
 * motivating case: `people`/`automobiles` routing many agents around the
 * same city) re-explores overlapping territory on every single call. A
 * `HierarchicalGraph` amortizes that: build it once per map (or per map
 * change), then each `findHierarchicalPath` call searches a graph with far
 * fewer nodes than the full map.
 *
 * Trade-off, stated honestly: correctness is preserved (every border-to-
 * border abstract edge cost is the *exact* shortest path within its
 * cluster, computed via a real `aStar` call at build time — not an
 * approximation), but abstraction only pays off when clusters are reused
 * across many queries. A single one-off query is strictly slower than
 * calling `aStar` directly (it still does real `aStar` work to build the
 * abstraction, on top of the abstract search). Use this for repeated
 * queries against a large, mostly-static graph; use plain `aStar` for a
 * one-off path.
 *
 * Clustering requires `x`/`y` to mean real spatial position (true for any
 * graph built from `graph.ts`/`variants.ts`) — it partitions the map into
 * square cells of `clusterSize` world units per side. A graph whose
 * coordinates aren't spatially meaningful (e.g. an abstract state graph)
 * isn't a fit for this module; use `aStar` directly.
 */
import type { NavGraph } from './graph.ts';
import { buildGraph } from './graph.ts';
import type { AStarOptions, AStarResult } from './astar.ts';
import { aStar, zeroHeuristic } from './astar.ts';

export interface BuildHierarchicalGraphOptions {
  /** Side length of each square cluster cell, in the same units as node x/y. Larger = fewer, bigger clusters. */
  clusterSize: number;
}

/** A precomputed two-level structure over one base graph: clusters plus the abstract border-to-border graph. */
export interface HierarchicalGraph {
  readonly base: NavGraph;
  readonly clusterSize: number;
  /** clusterId -> member node ids. */
  readonly clusters: ReadonlyMap<string, readonly string[]>;
  /** node id -> clusterId, for every node in `base`. */
  readonly clusterOf: ReadonlyMap<string, string>;
  /** Abstract graph whose nodes are exactly the base graph's border nodes (nodes with a same-cluster or cross-cluster neighbor in a different cluster, or any neighbor at all for single-cluster maps). */
  readonly abstract: NavGraph;
}

function clusterIdFor(node: { x: number; y: number }, clusterSize: number): string {
  return `${Math.floor(node.x / clusterSize)},${Math.floor(node.y / clusterSize)}`;
}

/**
 * Builds a `HierarchicalGraph` from `graph`: partitions nodes into square
 * clusters, finds border nodes (any node with a neighbor in a different
 * cluster), and computes the exact intra-cluster shortest-path cost between
 * every pair of that cluster's border nodes via real `aStar` calls restricted
 * to the cluster's own induced subgraph. The result's `abstract` graph is
 * what `findHierarchicalPath` actually searches.
 */
export function buildHierarchicalGraph(graph: NavGraph, options: BuildHierarchicalGraphOptions): HierarchicalGraph {
  const { clusterSize } = options;
  if (!Number.isFinite(clusterSize) || clusterSize <= 0) {
    throw new RangeError('buildHierarchicalGraph: clusterSize must be a positive finite number');
  }

  const clusterOf = new Map<string, string>();
  const clusters = new Map<string, string[]>();
  for (const node of graph.nodes.values()) {
    const clusterId = clusterIdFor(node, clusterSize);
    clusterOf.set(node.id, clusterId);
    const members = clusters.get(clusterId);
    if (members) members.push(node.id);
    else clusters.set(clusterId, [node.id]);
  }

  // Border nodes: any node with at least one neighbor outside its own cluster.
  const borderNodes = new Set<string>();
  const crossClusterEdges: { from: string; to: string; weight: number }[] = [];
  for (const [fromId, neighbors] of graph.neighbors.entries()) {
    const fromCluster = clusterOf.get(fromId)!;
    for (const neighbor of neighbors) {
      const toCluster = clusterOf.get(neighbor.to)!;
      if (toCluster !== fromCluster) {
        borderNodes.add(fromId);
        borderNodes.add(neighbor.to);
        crossClusterEdges.push({ from: fromId, to: neighbor.to, weight: neighbor.weight });
      }
    }
  }
  // A cluster with no cross-cluster edges at all (isolated, or the whole map
  // is one cluster) still needs its own nodes reachable in the abstract
  // graph: treat every node of a border-free cluster as a border node too,
  // so intra-cluster paths are still computable end to end.
  for (const [clusterId, members] of clusters.entries()) {
    const hasBorder = members.some((id) => borderNodes.has(id));
    if (!hasBorder) {
      for (const id of members) borderNodes.add(id);
    }
    void clusterId;
  }

  // Intra-cluster abstract edges: exact shortest path between every pair of
  // border nodes within the same cluster, via aStar restricted to that
  // cluster's induced subgraph (zeroHeuristic/Dijkstra — the cluster's own
  // coordinates don't need to support the Euclidean admissibility check for
  // this to be correct, and clusters are small so it's cheap).
  const abstractEdges: { from: string; to: string; weight: number }[] = [];
  const abstractNodeIds = new Set<string>();
  for (const [, members] of clusters.entries()) {
    const memberSet = new Set(members);
    const clusterBorders = members.filter((id) => borderNodes.has(id));
    if (clusterBorders.length === 0) continue;
    const subNodes = members.map((id) => graph.nodes.get(id)!);
    const subEdgeSeen = new Set<string>();
    const subEdges: { from: string; to: string; weight: number; bidirectional: boolean }[] = [];
    for (const id of members) {
      for (const neighbor of graph.neighbors.get(id) ?? []) {
        if (!memberSet.has(neighbor.to)) continue;
        const key = `${id}\u0000${neighbor.to}`;
        if (subEdgeSeen.has(key)) continue;
        subEdgeSeen.add(key);
        subEdges.push({ from: id, to: neighbor.to, weight: neighbor.weight, bidirectional: false });
      }
    }
    const subGraph = buildGraph({ nodes: subNodes, edges: subEdges });
    for (let i = 0; i < clusterBorders.length; i += 1) {
      abstractNodeIds.add(clusterBorders[i]!);
      for (let j = i + 1; j < clusterBorders.length; j += 1) {
        const result = aStar(subGraph, clusterBorders[i]!, clusterBorders[j]!, { heuristic: zeroHeuristic });
        if (result.found) {
          abstractEdges.push({ from: clusterBorders[i]!, to: clusterBorders[j]!, weight: result.cost });
        }
      }
    }
  }
  for (const edge of crossClusterEdges) {
    abstractNodeIds.add(edge.from);
    abstractNodeIds.add(edge.to);
    abstractEdges.push(edge);
  }

  const abstract = buildGraph({
    nodes: [...abstractNodeIds].map((id) => graph.nodes.get(id)!),
    edges: abstractEdges.map((e) => ({ ...e, bidirectional: true })),
  });

  return { base: graph, clusterSize, clusters, clusterOf, abstract };
}

export interface HierarchicalPathOptions extends AStarOptions {
  /** How to search within `startId`'s/`goalId`'s own cluster and between abstract border nodes. Defaults to Euclidean (A*). */
  heuristic?: AStarOptions['heuristic'];
}

/**
 * Finds a path from `startId` to `goalId` using `hgraph`'s precomputed
 * abstraction: connects `startId`/`goalId` into their own cluster's border
 * set (via real `aStar` within that cluster), searches the small abstract
 * graph for the border-node route, then stitches each abstract hop back
 * into a real node-by-node path by re-running `aStar` for each hop's two
 * endpoints on the appropriate cluster's induced subgraph (or using the
 * real cross-cluster edge directly when the hop *is* one).
 */
export function findHierarchicalPath(
  hgraph: HierarchicalGraph,
  startId: string,
  goalId: string,
  options?: HierarchicalPathOptions,
): AStarResult {
  const { base, clusterOf, clusters, abstract } = hgraph;
  if (!base.nodes.has(startId)) throw new RangeError(`findHierarchicalPath: unknown start node "${startId}"`);
  if (!base.nodes.has(goalId)) throw new RangeError(`findHierarchicalPath: unknown goal node "${goalId}"`);

  if (startId === goalId) {
    return { found: true, path: [startId], cost: 0, visitedCount: 0, visitedOrder: [] };
  }

  const startCluster = clusterOf.get(startId)!;
  const goalCluster = clusterOf.get(goalId)!;

  // Same cluster: just search the real cluster subgraph directly -- no
  // abstraction benefit for a single-cluster hop, and it avoids a spurious
  // detour through border nodes for a short local trip.
  if (startCluster === goalCluster) {
    const members = new Set(clusters.get(startCluster) ?? []);
    const subNodes = [...members].map((id) => base.nodes.get(id)!);
    const subEdgeSeen = new Set<string>();
    const subEdges: { from: string; to: string; weight: number }[] = [];
    for (const id of members) {
      for (const neighbor of base.neighbors.get(id) ?? []) {
        if (!members.has(neighbor.to)) continue;
        const key = `${id}\u0000${neighbor.to}`;
        if (subEdgeSeen.has(key)) continue;
        subEdgeSeen.add(key);
        subEdges.push({ from: id, to: neighbor.to, weight: neighbor.weight });
      }
    }
    const subGraph = buildGraph({ nodes: subNodes, edges: subEdges.map((e) => ({ ...e, bidirectional: false })) });
    return aStar(subGraph, startId, goalId, options);
  }

  // Cross-cluster: connect start/goal to their own cluster's border nodes
  // with real aStar edges, run the abstract search, then stitch.
  const augmentedEdges: { from: string; to: string; weight: number }[] = [];
  const augmentedNodeIds = new Set<string>([...abstract.nodes.keys(), startId, goalId]);
  for (const [clusterId, target] of [
    [startCluster, startId],
    [goalCluster, goalId],
  ] as const) {
    const members = new Set(clusters.get(clusterId) ?? []);
    const borders = [...abstract.nodes.keys()].filter((id) => members.has(id) && id !== target);
    const subNodes = [...members].map((id) => base.nodes.get(id)!);
    const subEdgeSeen = new Set<string>();
    const subEdges: { from: string; to: string; weight: number }[] = [];
    for (const id of members) {
      for (const neighbor of base.neighbors.get(id) ?? []) {
        if (!members.has(neighbor.to)) continue;
        const key = `${id}\u0000${neighbor.to}`;
        if (subEdgeSeen.has(key)) continue;
        subEdgeSeen.add(key);
        subEdges.push({ from: id, to: neighbor.to, weight: neighbor.weight });
      }
    }
    const subGraph = buildGraph({ nodes: subNodes, edges: subEdges.map((e) => ({ ...e, bidirectional: false })) });
    for (const borderId of borders) {
      const result = aStar(subGraph, target, borderId, { heuristic: zeroHeuristic });
      if (result.found) augmentedEdges.push({ from: target, to: borderId, weight: result.cost });
    }
  }

  const fullAbstract = buildGraph({
    nodes: [...augmentedNodeIds].map((id) => base.nodes.get(id)!),
    edges: [
      ...[...abstract.neighbors.entries()].flatMap(([from, neighbors]) =>
        neighbors.map((n) => ({ from, to: n.to, weight: n.weight, bidirectional: false })),
      ),
      ...augmentedEdges.map((e) => ({ ...e, bidirectional: true })),
    ],
  });

  const abstractResult = aStar(fullAbstract, startId, goalId, options);
  if (!abstractResult.found) {
    return { found: false, path: [], cost: Infinity, visitedCount: abstractResult.visitedCount, visitedOrder: abstractResult.visitedOrder };
  }

  // Stitch: for each consecutive pair of abstract-path nodes, expand into
  // the real node-by-node route within whichever cluster connects them.
  const fullPath: string[] = [abstractResult.path[0]!];
  for (let i = 0; i + 1 < abstractResult.path.length; i += 1) {
    const a = abstractResult.path[i]!;
    const b = abstractResult.path[i + 1]!;
    const sameCluster = clusterOf.get(a) === clusterOf.get(b);
    if (sameCluster) {
      const members = new Set(clusters.get(clusterOf.get(a)!) ?? []);
      const subNodes = [...members].map((id) => base.nodes.get(id)!);
      const subEdgeSeen = new Set<string>();
      const subEdges: { from: string; to: string; weight: number }[] = [];
      for (const id of members) {
        for (const neighbor of base.neighbors.get(id) ?? []) {
          if (!members.has(neighbor.to)) continue;
          const key = `${id}\u0000${neighbor.to}`;
          if (subEdgeSeen.has(key)) continue;
          subEdgeSeen.add(key);
          subEdges.push({ from: id, to: neighbor.to, weight: neighbor.weight });
        }
      }
      const subGraph = buildGraph({ nodes: subNodes, edges: subEdges.map((e) => ({ ...e, bidirectional: false })) });
      const segment = aStar(subGraph, a, b, { heuristic: zeroHeuristic });
      fullPath.push(...segment.path.slice(1));
    } else {
      fullPath.push(b); // direct cross-cluster edge: a single real hop, already adjacent in base.
    }
  }

  return { found: true, path: fullPath, cost: abstractResult.cost, visitedCount: abstractResult.visitedCount, visitedOrder: abstractResult.visitedOrder };
}
