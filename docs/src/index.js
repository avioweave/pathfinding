// src/graph.ts
function euclideanDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function buildGraph(options) {
  const { nodes, edges } = options;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new RangeError("buildGraph: nodes must be a non-empty array");
  }
  const nodeMap = /* @__PURE__ */ new Map();
  for (const node of nodes) {
    if (!node || typeof node.id !== "string" || node.id.length === 0) {
      throw new RangeError("buildGraph: every node needs a non-empty string id");
    }
    if (nodeMap.has(node.id)) {
      throw new RangeError(`buildGraph: duplicate node id "${node.id}"`);
    }
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
      throw new RangeError(`buildGraph: node "${node.id}" has non-finite coordinates`);
    }
    nodeMap.set(node.id, node);
  }
  const adjacency = /* @__PURE__ */ new Map();
  for (const id of nodeMap.keys()) adjacency.set(id, []);
  const addDirected = (from, to, weight) => {
    adjacency.get(from).push({ to, weight });
  };
  if (!Array.isArray(edges)) {
    throw new RangeError("buildGraph: edges must be an array (use [] for a graph with no edges)");
  }
  for (const edge of edges) {
    if (!edge || typeof edge.from !== "string" || typeof edge.to !== "string") {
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

// src/astar.ts
var euclideanHeuristic = (fromId, toId, graph) => {
  const from = graph.nodes.get(fromId);
  const to = graph.nodes.get(toId);
  if (!from || !to) return 0;
  return euclideanDistance(from, to);
};
var zeroHeuristic = () => 0;
var MinHeap = class {
  items = [];
  get size() {
    return this.items.length;
  }
  push(entry) {
    const items = this.items;
    items.push(entry);
    let i = items.length - 1;
    while (i > 0) {
      const parent = i - 1 >> 1;
      if (items[parent].f <= items[i].f) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }
  pop() {
    const items = this.items;
    if (items.length === 0) return void 0;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (; ; ) {
        const left = i * 2 + 1;
        const right = i * 2 + 2;
        let smallest = i;
        if (left < items.length && items[left].f < items[smallest].f) smallest = left;
        if (right < items.length && items[right].f < items[smallest].f) smallest = right;
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
};
function reconstructPath(cameFrom, goalId, startId) {
  const path = [goalId];
  let current = goalId;
  while (current !== startId) {
    const prev = cameFrom.get(current);
    if (prev === void 0) break;
    path.push(prev);
    current = prev;
  }
  path.reverse();
  return path;
}
function aStar(graph, startId, goalId, options) {
  if (!graph.nodes.has(startId)) throw new RangeError(`aStar: unknown start node "${startId}"`);
  if (!graph.nodes.has(goalId)) throw new RangeError(`aStar: unknown goal node "${goalId}"`);
  if (startId === goalId) {
    return { found: true, path: [startId], cost: 0, visitedCount: 0, visitedOrder: [] };
  }
  const heuristic = options?.heuristic ?? euclideanHeuristic;
  const gScore = /* @__PURE__ */ new Map([[startId, 0]]);
  const cameFrom = /* @__PURE__ */ new Map();
  const closed = /* @__PURE__ */ new Set();
  const open = new MinHeap();
  open.push({ id: startId, f: heuristic(startId, goalId, graph) });
  let visitedCount = 0;
  const visitedOrder = [];
  for (let entry = open.pop(); entry !== void 0; entry = open.pop()) {
    const { id } = entry;
    if (closed.has(id)) continue;
    closed.add(id);
    visitedCount += 1;
    visitedOrder.push(id);
    if (id === goalId) {
      return {
        found: true,
        path: reconstructPath(cameFrom, goalId, startId),
        cost: gScore.get(goalId),
        visitedCount,
        visitedOrder
      };
    }
    const currentG = gScore.get(id);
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

// src/variants.ts
function buildPedestrianGraph(options) {
  const graph = buildGraph(options);
  return { ...graph, kind: "pedestrian" };
}
function buildVehicleGraph(options) {
  const normalizedEdges = options.edges.map((edge) => ({
    from: edge.from,
    to: edge.to,
    weight: edge.weight,
    bidirectional: edge.oneWay ? false : edge.bidirectional
  }));
  const graph = buildGraph({ nodes: options.nodes, edges: normalizedEdges });
  return { ...graph, kind: "vehicle" };
}
function findPedestrianPath(graph, startId, goalId, options) {
  return aStar(graph, startId, goalId, options);
}
function findVehiclePath(graph, startId, goalId, options) {
  return aStar(graph, startId, goalId, options);
}

// src/preference.ts
function applyPathPreference(_graph, _model) {
  throw new Error(
    "applyPathPreference is not implemented in @avioweave/pathfinding v1 \u2014 see src/preference.ts for the intended extension point once `minds` has a model to plug in."
  );
}
export {
  aStar,
  applyPathPreference,
  buildGraph,
  buildPedestrianGraph,
  buildVehicleGraph,
  euclideanDistance,
  euclideanHeuristic,
  findPedestrianPath,
  findVehiclePath,
  zeroHeuristic
};
//# sourceMappingURL=index.js.map