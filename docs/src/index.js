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

// src/replan.ts
function isPathBlocked(path, blockedIds, fromIndex = 0) {
  for (let i = fromIndex; i < path.length; i += 1) {
    if (blockedIds.has(path[i])) return true;
  }
  return false;
}
function rebuildGraphWithout(graph, options) {
  const { blockedIds } = options;
  const nodes = [];
  for (const node of graph.nodes.values()) {
    if (!blockedIds.has(node.id)) nodes.push(node);
  }
  const edges = [];
  const seen = /* @__PURE__ */ new Set();
  for (const [fromId, neighbors] of graph.neighbors.entries()) {
    if (blockedIds.has(fromId)) continue;
    for (const neighbor of neighbors) {
      if (blockedIds.has(neighbor.to)) continue;
      const key = `${fromId}\0${neighbor.to}`;
      const reverseKey = `${neighbor.to}\0${fromId}`;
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
function replanPath(graph, currentId, goalId, options) {
  const { blockedIds, ...astarOptions } = options;
  const clearedGraph = rebuildGraphWithout(graph, { blockedIds });
  const result = aStar(clearedGraph, currentId, goalId, astarOptions);
  return { ...result, replanned: true };
}

// src/hierarchical.ts
function clusterIdFor(node, clusterSize) {
  return `${Math.floor(node.x / clusterSize)},${Math.floor(node.y / clusterSize)}`;
}
function buildHierarchicalGraph(graph, options) {
  const { clusterSize } = options;
  if (!Number.isFinite(clusterSize) || clusterSize <= 0) {
    throw new RangeError("buildHierarchicalGraph: clusterSize must be a positive finite number");
  }
  const clusterOf = /* @__PURE__ */ new Map();
  const clusters = /* @__PURE__ */ new Map();
  for (const node of graph.nodes.values()) {
    const clusterId = clusterIdFor(node, clusterSize);
    clusterOf.set(node.id, clusterId);
    const members = clusters.get(clusterId);
    if (members) members.push(node.id);
    else clusters.set(clusterId, [node.id]);
  }
  const borderNodes = /* @__PURE__ */ new Set();
  const crossClusterEdges = [];
  for (const [fromId, neighbors] of graph.neighbors.entries()) {
    const fromCluster = clusterOf.get(fromId);
    for (const neighbor of neighbors) {
      const toCluster = clusterOf.get(neighbor.to);
      if (toCluster !== fromCluster) {
        borderNodes.add(fromId);
        borderNodes.add(neighbor.to);
        crossClusterEdges.push({ from: fromId, to: neighbor.to, weight: neighbor.weight });
      }
    }
  }
  for (const [clusterId, members] of clusters.entries()) {
    const hasBorder = members.some((id) => borderNodes.has(id));
    if (!hasBorder) {
      for (const id of members) borderNodes.add(id);
    }
    void clusterId;
  }
  const abstractEdges = [];
  const abstractNodeIds = /* @__PURE__ */ new Set();
  for (const [, members] of clusters.entries()) {
    const memberSet = new Set(members);
    const clusterBorders = members.filter((id) => borderNodes.has(id));
    if (clusterBorders.length === 0) continue;
    const subNodes = members.map((id) => graph.nodes.get(id));
    const subEdgeSeen = /* @__PURE__ */ new Set();
    const subEdges = [];
    for (const id of members) {
      for (const neighbor of graph.neighbors.get(id) ?? []) {
        if (!memberSet.has(neighbor.to)) continue;
        const key = `${id}\0${neighbor.to}`;
        if (subEdgeSeen.has(key)) continue;
        subEdgeSeen.add(key);
        subEdges.push({ from: id, to: neighbor.to, weight: neighbor.weight, bidirectional: false });
      }
    }
    const subGraph = buildGraph({ nodes: subNodes, edges: subEdges });
    for (let i = 0; i < clusterBorders.length; i += 1) {
      abstractNodeIds.add(clusterBorders[i]);
      for (let j = i + 1; j < clusterBorders.length; j += 1) {
        const result = aStar(subGraph, clusterBorders[i], clusterBorders[j], { heuristic: zeroHeuristic });
        if (result.found) {
          abstractEdges.push({ from: clusterBorders[i], to: clusterBorders[j], weight: result.cost });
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
    nodes: [...abstractNodeIds].map((id) => graph.nodes.get(id)),
    edges: abstractEdges.map((e) => ({ ...e, bidirectional: true }))
  });
  return { base: graph, clusterSize, clusters, clusterOf, abstract };
}
function findHierarchicalPath(hgraph, startId, goalId, options) {
  const { base, clusterOf, clusters, abstract } = hgraph;
  if (!base.nodes.has(startId)) throw new RangeError(`findHierarchicalPath: unknown start node "${startId}"`);
  if (!base.nodes.has(goalId)) throw new RangeError(`findHierarchicalPath: unknown goal node "${goalId}"`);
  if (startId === goalId) {
    return { found: true, path: [startId], cost: 0, visitedCount: 0, visitedOrder: [] };
  }
  const startCluster = clusterOf.get(startId);
  const goalCluster = clusterOf.get(goalId);
  if (startCluster === goalCluster) {
    const members = new Set(clusters.get(startCluster) ?? []);
    const subNodes = [...members].map((id) => base.nodes.get(id));
    const subEdgeSeen = /* @__PURE__ */ new Set();
    const subEdges = [];
    for (const id of members) {
      for (const neighbor of base.neighbors.get(id) ?? []) {
        if (!members.has(neighbor.to)) continue;
        const key = `${id}\0${neighbor.to}`;
        if (subEdgeSeen.has(key)) continue;
        subEdgeSeen.add(key);
        subEdges.push({ from: id, to: neighbor.to, weight: neighbor.weight });
      }
    }
    const subGraph = buildGraph({ nodes: subNodes, edges: subEdges.map((e) => ({ ...e, bidirectional: false })) });
    return aStar(subGraph, startId, goalId, options);
  }
  const augmentedEdges = [];
  const augmentedNodeIds = /* @__PURE__ */ new Set([...abstract.nodes.keys(), startId, goalId]);
  for (const [clusterId, target] of [
    [startCluster, startId],
    [goalCluster, goalId]
  ]) {
    const members = new Set(clusters.get(clusterId) ?? []);
    const borders = [...abstract.nodes.keys()].filter((id) => members.has(id) && id !== target);
    const subNodes = [...members].map((id) => base.nodes.get(id));
    const subEdgeSeen = /* @__PURE__ */ new Set();
    const subEdges = [];
    for (const id of members) {
      for (const neighbor of base.neighbors.get(id) ?? []) {
        if (!members.has(neighbor.to)) continue;
        const key = `${id}\0${neighbor.to}`;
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
    nodes: [...augmentedNodeIds].map((id) => base.nodes.get(id)),
    edges: [
      ...[...abstract.neighbors.entries()].flatMap(
        ([from, neighbors]) => neighbors.map((n) => ({ from, to: n.to, weight: n.weight, bidirectional: false }))
      ),
      ...augmentedEdges.map((e) => ({ ...e, bidirectional: true }))
    ]
  });
  const abstractResult = aStar(fullAbstract, startId, goalId, options);
  if (!abstractResult.found) {
    return { found: false, path: [], cost: Infinity, visitedCount: abstractResult.visitedCount, visitedOrder: abstractResult.visitedOrder };
  }
  const fullPath = [abstractResult.path[0]];
  for (let i = 0; i + 1 < abstractResult.path.length; i += 1) {
    const a = abstractResult.path[i];
    const b = abstractResult.path[i + 1];
    const sameCluster = clusterOf.get(a) === clusterOf.get(b);
    if (sameCluster) {
      const members = new Set(clusters.get(clusterOf.get(a)) ?? []);
      const subNodes = [...members].map((id) => base.nodes.get(id));
      const subEdgeSeen = /* @__PURE__ */ new Set();
      const subEdges = [];
      for (const id of members) {
        for (const neighbor of base.neighbors.get(id) ?? []) {
          if (!members.has(neighbor.to)) continue;
          const key = `${id}\0${neighbor.to}`;
          if (subEdgeSeen.has(key)) continue;
          subEdgeSeen.add(key);
          subEdges.push({ from: id, to: neighbor.to, weight: neighbor.weight });
        }
      }
      const subGraph = buildGraph({ nodes: subNodes, edges: subEdges.map((e) => ({ ...e, bidirectional: false })) });
      const segment = aStar(subGraph, a, b, { heuristic: zeroHeuristic });
      fullPath.push(...segment.path.slice(1));
    } else {
      fullPath.push(b);
    }
  }
  return { found: true, path: fullPath, cost: abstractResult.cost, visitedCount: abstractResult.visitedCount, visitedOrder: abstractResult.visitedOrder };
}
export {
  aStar,
  applyPathPreference,
  buildGraph,
  buildHierarchicalGraph,
  buildPedestrianGraph,
  buildVehicleGraph,
  euclideanDistance,
  euclideanHeuristic,
  findHierarchicalPath,
  findPedestrianPath,
  findVehiclePath,
  isPathBlocked,
  rebuildGraphWithout,
  replanPath,
  zeroHeuristic
};
//# sourceMappingURL=index.js.map