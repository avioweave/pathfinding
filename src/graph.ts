/**
 * Navigable graph construction from plain node/edge data. No ML, no
 * framework dependency — just data plumbing: given a list of nodes (ids +
 * 2D positions) and a list of edges between them, build an adjacency-list
 * graph that `astar.ts` can search.
 *
 * This is deliberately generic: a road network traced by `avioweave/trace`,
 * a building's room/door graph, a terrain walkability grid, or a hand-built
 * test fixture all fit the same `GraphNode`/`GraphEdge` shape.
 */

/** A single navigable point: an intersection, a door, a grid cell center, etc. */
export interface GraphNode {
  /** Unique id within the graph. */
  id: string;
  /** World-space (or any consistent 2D) x coordinate, used for the default edge weight and heuristics. */
  x: number;
  /** World-space (or any consistent 2D) y/z coordinate. */
  y: number;
}

/** A connection between two existing node ids. */
export interface GraphEdge {
  from: string;
  to: string;
  /** Traversal cost. Defaults to the Euclidean distance between the two nodes when omitted. */
  weight?: number;
  /** When false, the edge is directed (traversable only from -> to). Defaults to true. */
  bidirectional?: boolean;
}

/**
 * A built graph: every node by id, plus each node's outgoing neighbors with
 * resolved (always-defined, always non-negative) edge weights. Read-only —
 * build a new graph rather than mutating one in place.
 */
export interface NavGraph {
  readonly nodes: ReadonlyMap<string, GraphNode>;
  readonly neighbors: ReadonlyMap<string, ReadonlyArray<GraphNeighbor>>;
}

export interface GraphNeighbor {
  readonly to: string;
  readonly weight: number;
}

export interface BuildGraphOptions {
  nodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
}

/** Straight-line distance between two nodes; the default edge weight and the basis for `euclideanHeuristic`. */
export function euclideanDistance(a: GraphNode, b: GraphNode): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Builds a `NavGraph` from plain node/edge input.
 *
 * Validates eagerly: duplicate node ids, edges referencing unknown nodes,
 * and non-finite/negative weights all throw `RangeError` rather than
 * silently producing a broken graph that fails later inside the search.
 */
export function buildGraph(options: BuildGraphOptions): NavGraph {
  const { nodes, edges } = options;

  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new RangeError('buildGraph: nodes must be a non-empty array');
  }

  const nodeMap = new Map<string, GraphNode>();
  for (const node of nodes) {
    if (!node || typeof node.id !== 'string' || node.id.length === 0) {
      throw new RangeError('buildGraph: every node needs a non-empty string id');
    }
    if (nodeMap.has(node.id)) {
      throw new RangeError(`buildGraph: duplicate node id "${node.id}"`);
    }
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
      throw new RangeError(`buildGraph: node "${node.id}" has non-finite coordinates`);
    }
    nodeMap.set(node.id, node);
  }

  const adjacency = new Map<string, GraphNeighbor[]>();
  for (const id of nodeMap.keys()) adjacency.set(id, []);

  const addDirected = (from: string, to: string, weight: number): void => {
    adjacency.get(from)!.push({ to, weight });
  };

  if (!Array.isArray(edges)) {
    throw new RangeError('buildGraph: edges must be an array (use [] for a graph with no edges)');
  }

  for (const edge of edges) {
    if (!edge || typeof edge.from !== 'string' || typeof edge.to !== 'string') {
      throw new RangeError('buildGraph: every edge needs string "from" and "to" node ids');
    }
    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);
    if (!fromNode) throw new RangeError(`buildGraph: edge references unknown node "${edge.from}"`);
    if (!toNode) throw new RangeError(`buildGraph: edge references unknown node "${edge.to}"`);

    const weight = edge.weight ?? euclideanDistance(fromNode, toNode);
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError(`buildGraph: edge "${edge.from}" -> "${edge.to}" has an invalid weight`);
    }

    addDirected(edge.from, edge.to, weight);
    if (edge.bidirectional !== false) addDirected(edge.to, edge.from, weight);
  }

  return { nodes: nodeMap, neighbors: adjacency };
}
