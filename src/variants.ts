/**
 * Multi-agent graph *types* — pedestrian vs. vehicle — that all share the
 * same `astar.ts` search core. The distinction lives entirely in how each
 * graph is built (what nodes/edges mean, what rules apply to constructing
 * them), not in a separate search algorithm per agent kind.
 *
 * Aircraft ground-ops (taxiway) graphs belong here too once `autopilot`
 * needs them; the shape is the same `NavGraph` with taxiway-specific node
 * metadata, so no new search code would be required.
 */
import type { BuildGraphOptions, GraphEdge, GraphNode, NavGraph } from './graph.ts';
import { buildGraph } from './graph.ts';
import type { AStarOptions, AStarResult } from './astar.ts';
import { aStar } from './astar.ts';

export type AgentGraphKind = 'pedestrian' | 'vehicle';

/** Pedestrian-specific node metadata: sidewalks, crossings, building-interior doors (`interiors`). */
export interface PedestrianNode extends GraphNode {
  surface?: 'sidewalk' | 'crossing' | 'interior-door' | 'trail';
}

export type PedestrianEdge = GraphEdge;

/** Vehicle-specific node metadata: intersections, turn restrictions anchor here once edge-based A* lands. */
export interface VehicleNode extends GraphNode {
  intersection?: boolean;
}

export interface VehicleEdge extends GraphEdge {
  /**
   * One-way road segment: forces the edge directed `from` -> `to` regardless
   * of `bidirectional`. Use this instead of `bidirectional: false` so intent
   * reads clearly in vehicle-graph data.
   */
  oneWay?: boolean;
  /**
   * Node ids this edge may not be *entered from* (a turn restriction, e.g.
   * "no left turn from Main St onto this segment"). Documented for forward
   * compatibility; v1's node-based `aStar` does not enforce it — full
   * enforcement needs an edge-based (not node-based) search state. Track
   * this as a known v2 follow-up rather than silently ignoring the data.
   */
  turnRestrictedFrom?: readonly string[];
}

export interface PedestrianGraph extends NavGraph {
  readonly kind: 'pedestrian';
}

export interface VehicleGraph extends NavGraph {
  readonly kind: 'vehicle';
}

export interface BuildPedestrianGraphOptions {
  nodes: readonly PedestrianNode[];
  edges: readonly PedestrianEdge[];
}

export interface BuildVehicleGraphOptions {
  nodes: readonly VehicleNode[];
  edges: readonly VehicleEdge[];
}

export function buildPedestrianGraph(options: BuildPedestrianGraphOptions): PedestrianGraph {
  const graph = buildGraph(options as BuildGraphOptions);
  return { ...graph, kind: 'pedestrian' };
}

/** `oneWay: true` edges are built directed `from` -> `to`; `turnRestrictedFrom` is carried as data only (see `VehicleEdge`). */
export function buildVehicleGraph(options: BuildVehicleGraphOptions): VehicleGraph {
  const normalizedEdges: GraphEdge[] = options.edges.map((edge) => ({
    from: edge.from,
    to: edge.to,
    weight: edge.weight,
    bidirectional: edge.oneWay ? false : edge.bidirectional,
  }));
  const graph = buildGraph({ nodes: options.nodes, edges: normalizedEdges });
  return { ...graph, kind: 'vehicle' };
}

export function findPedestrianPath(
  graph: PedestrianGraph,
  startId: string,
  goalId: string,
  options?: AStarOptions,
): AStarResult {
  return aStar(graph, startId, goalId, options);
}

export function findVehiclePath(
  graph: VehicleGraph,
  startId: string,
  goalId: string,
  options?: AStarOptions,
): AStarResult {
  return aStar(graph, startId, goalId, options);
}
