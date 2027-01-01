// AvioWeave Pathfinding demo. Calls the real exported buildGraph/aStar
// directly (built ESM copied from dist/index.js) and draws exactly what
// they returned -- no separate "pretend" implementation for the visuals.
// window.demo exposes a small API for headless checks.
import {
  buildGraph,
  aStar,
  euclideanHeuristic,
  zeroHeuristic,
  replanPath,
  isPathBlocked,
  buildHierarchicalGraph,
  findHierarchicalPath,
} from './src/index.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const ctx = canvas.getContext('2d');
const stats = $('stats');
const specOut = $('specOut');

let rows = 12;
let cols = 16;
let cell = 36;
let walls = new Set();
// Per-cell terrain cost multiplier, default 1 ("normal"). Road cells are cheaper to
// traverse than off-road; rough terrain is more expensive. This is real edge-weight
// data fed straight into buildGraph()'s `weight` field, not a cosmetic overlay.
const TERRAIN = {
  road: { cost: 0.4, color: '#3b4a5c', label: 'road' },
  normal: { cost: 1, color: '#12151c', label: 'off-road' },
  rough: { cost: 3, color: '#4a3a24', label: 'rough terrain' },
};
let terrain = new Map(); // cellId -> terrain key ('normal' implied when absent)
let startId = '0,0';
let goalId = `${cols - 1},${rows - 1}`;
let lastResult = null;
let lastGraph = null;
let animTimer = null;

function nodeId(x, y) {
  return `${x},${y}`;
}

function terrainCost(id) {
  const key = terrain.get(id) ?? 'normal';
  return TERRAIN[key].cost;
}

function parseGridSize(value) {
  const [r, c] = value.split('x').map(Number);
  return { r, c };
}

function resizeCanvas() {
  cell = Math.max(14, Math.min(40, Math.floor(600 / cols)));
  canvas.width = cols * cell;
  canvas.height = rows * cell;
}

/**
 * Builds the real NavGraph from the current grid: 4-directional, walls removed as
 * nodes (obstacle avoidance -- an impassable cell simply never becomes a node, so
 * aStar() can never route through it), edge weight = average of the two endpoint
 * cells' terrain cost (terrain-cost weighting -- a road edge is cheap, rough terrain
 * is expensive, so the real aStar() naturally prefers roads over cutting cross-country
 * even though both are unobstructed).
 */
function buildCurrentGraph() {
  const nodes = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const id = nodeId(x, y);
      if (!walls.has(id)) nodes.push({ id, x, y });
    }
  }
  const present = new Set(nodes.map((n) => n.id));
  const edges = [];
  for (const node of nodes) {
    const [x, y] = node.id.split(',').map(Number);
    const right = nodeId(x + 1, y);
    const down = nodeId(x, y + 1);
    if (present.has(right)) {
      edges.push({ from: node.id, to: right, weight: (terrainCost(node.id) + terrainCost(right)) / 2 });
    }
    if (present.has(down)) {
      edges.push({ from: node.id, to: down, weight: (terrainCost(node.id) + terrainCost(down)) / 2 });
    }
  }
  return buildGraph({ nodes, edges });
}

function cellRect(id) {
  const [x, y] = id.split(',').map(Number);
  return { px: x * cell, py: y * cell, x, y };
}

function drawGrid(visitedSoFar, path) {
  ctx.fillStyle = '#0b0d11';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const id = nodeId(x, y);
      const px = x * cell;
      const py = y * cell;
      ctx.fillStyle = walls.has(id) ? '#272b33' : TERRAIN[terrain.get(id) ?? 'normal'].color;
      ctx.fillRect(px, py, cell - 1, cell - 1);
    }
  }

  if (visitedSoFar) {
    ctx.fillStyle = '#2b4a63';
    for (const id of visitedSoFar) {
      const { px, py } = cellRect(id);
      ctx.fillRect(px, py, cell - 1, cell - 1);
    }
  }

  if (path) {
    ctx.fillStyle = '#ffd166';
    for (const id of path) {
      const { px, py } = cellRect(id);
      ctx.fillRect(px, py, cell - 1, cell - 1);
    }
  }

  const s = cellRect(startId);
  ctx.fillStyle = '#4caf50';
  ctx.fillRect(s.px, s.py, cell - 1, cell - 1);
  const g = cellRect(goalId);
  ctx.fillStyle = '#ef5350';
  ctx.fillRect(g.px, g.py, cell - 1, cell - 1);

  ctx.strokeStyle = '#1b1f28';
  for (let x = 0; x <= cols; x += 1) {
    ctx.beginPath();
    ctx.moveTo(x * cell, 0);
    ctx.lineTo(x * cell, rows * cell);
    ctx.stroke();
  }
  for (let y = 0; y <= rows; y += 1) {
    ctx.beginPath();
    ctx.moveTo(0, y * cell);
    ctx.lineTo(cols * cell, y * cell);
    ctx.stroke();
  }
}

function clearAnim() {
  if (animTimer) {
    clearInterval(animTimer);
    animTimer = null;
  }
}

/** Runs the real aStar(), then animates its real returned visitedOrder before drawing its real returned path. */
function runSearch() {
  clearAnim();
  if (walls.has(startId)) walls.delete(startId);
  if (walls.has(goalId)) walls.delete(goalId);

  const graph = buildCurrentGraph();
  const heuristic = $('heuristicSel').value === 'zero' ? zeroHeuristic : euclideanHeuristic;
  const useHierarchical = $('hierarchicalChk').checked;
  let result;
  let hierarchicalInfo = null;
  if (useHierarchical) {
    const clusterSize = Math.max(2, Math.round(Math.min(rows, cols) / 4));
    const hgraph = buildHierarchicalGraph(graph, { clusterSize });
    result = findHierarchicalPath(hgraph, startId, goalId, { heuristic });
    hierarchicalInfo = { clusterSize, clusterCount: hgraph.clusters.size, abstractNodeCount: hgraph.abstract.nodes.size };
  } else {
    result = aStar(graph, startId, goalId, { heuristic });
  }
  lastResult = result;
  lastGraph = graph;

  const order = result.visitedOrder;
  let i = 0;
  const step = Math.max(1, Math.ceil(order.length / 120)); // keep the animation under ~120 frames
  animTimer = setInterval(() => {
    i = Math.min(order.length, i + step);
    drawGrid(order.slice(0, i), i >= order.length ? result.path : null);
    if (i >= order.length) {
      clearAnim();
      report(result, hierarchicalInfo);
    }
  }, 16);
}

/**
 * Demonstrates dynamic-obstacle replanning: drops a wall on the middle of
 * the last found path (simulating an obstacle appearing mid-walk), then
 * calls the real `replanPath()` from the agent's simulated current position
 * (one third of the way along) to the same goal, and draws the new route.
 * Uses `isPathBlocked()` first so the report states plainly whether a
 * replan was actually needed.
 */
function dropObstacleAndReplan() {
  if (!lastResult || !lastResult.found || lastResult.path.length < 4) {
    stats.textContent = 'find a path first (need at least a few steps to drop an obstacle on).';
    return;
  }
  clearAnim();
  const path = lastResult.path;
  const currentIndex = Math.floor(path.length / 3);
  const obstacleIndex = Math.floor((path.length * 2) / 3);
  const currentId = path[currentIndex];
  const obstacleId = path[obstacleIndex];
  if (obstacleId === startId || obstacleId === goalId || obstacleIndex <= currentIndex) {
    stats.textContent = 'path too short to demonstrate a mid-walk obstacle; try a bigger grid.';
    return;
  }

  const blocked = new Set([obstacleId]);
  const wasBlocked = isPathBlocked(path, blocked, currentIndex);
  walls.add(obstacleId);

  const graph = buildCurrentGraph();
  const replanned = replanPath(graph, currentId, goalId, { blockedIds: new Set(), heuristic: euclideanHeuristic });
  lastResult = replanned;
  lastGraph = graph;
  drawGrid(null, replanned.path.length ? replanned.path : null);
  stats.textContent = replanned.found
    ? `obstacle dropped at ${obstacleId} (was on path: ${wasBlocked}) -- replanned from ${currentId}: ${replanned.path.length} nodes, cost ${replanned.cost.toFixed(2)}`
    : `obstacle dropped at ${obstacleId} -- replanning from ${currentId} found no path (fully cut off)`;
  specOut.textContent = [
    `// dynamic obstacle demo: wall added at "${obstacleId}" mid-walk`,
    `isPathBlocked(path, new Set(["${obstacleId}"]), ${currentIndex}) -> ${wasBlocked}`,
    `replanPath(graph, "${currentId}", "${goalId}", { blockedIds: new Set() })`,
    `found=${replanned.found}  cost=${replanned.found ? replanned.cost.toFixed(3) : 'Infinity'}`,
  ].join('\n');
}

function report(result, hierarchicalInfo) {
  stats.textContent = result.found
    ? `path found: ${result.path.length} nodes, cost ${result.cost.toFixed(2)}, ${result.visitedCount} nodes settled`
    : `no path: ${result.visitedCount} nodes settled, goal unreachable`;
  specOut.textContent = [
    `buildGraph({ nodes: ${rows * cols - walls.size}, edges: ... })`,
    hierarchicalInfo
      ? `buildHierarchicalGraph(graph, { clusterSize: ${hierarchicalInfo.clusterSize} }) -> ${hierarchicalInfo.clusterCount} clusters, ${hierarchicalInfo.abstractNodeCount} abstract nodes (vs. ${rows * cols - walls.size} full nodes)`
      : '',
    hierarchicalInfo
      ? `findHierarchicalPath(hgraph, "${startId}", "${goalId}", { heuristic: ${$('heuristicSel').value === 'zero' ? 'zeroHeuristic' : 'euclideanHeuristic'} })`
      : `aStar(graph, "${startId}", "${goalId}", { heuristic: ${$('heuristicSel').value === 'zero' ? 'zeroHeuristic' : 'euclideanHeuristic'} })`,
    `found=${result.found}  cost=${result.found ? result.cost.toFixed(3) : 'Infinity'}  visitedCount=${result.visitedCount}`,
    result.found ? `path=[${result.path.join(' -> ')}]` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function applyGridSize() {
  const { r, c } = parseGridSize($('gridSize').value);
  rows = r;
  cols = c;
  walls = new Set();
  terrain = new Map();
  startId = nodeId(0, 0);
  goalId = nodeId(cols - 1, rows - 1);
  resizeCanvas();
  drawGrid(null, null);
  stats.textContent = '';
  specOut.textContent = '';
}

function randomWalls() {
  walls = new Set();
  let seed = 1234567 + rows * 97 + cols; // deterministic per grid size, not Math.random, for reproducible demos
  const next = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return seed / 0xffffffff;
  };
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const id = nodeId(x, y);
      if (id === startId || id === goalId) continue;
      if (next() < 0.28) walls.add(id);
    }
  }
  drawGrid(null, null);
}

function clearWalls() {
  walls = new Set();
  terrain = new Map();
  drawGrid(null, null);
}

/** Lays a cheap "road" strip across the grid plus a patch of expensive rough terrain,
 *  so the default view already demonstrates terrain-cost weighting, not just obstacles. */
function sampleTerrain() {
  terrain = new Map();
  const midRow = Math.floor(rows / 2);
  for (let x = 0; x < cols; x += 1) {
    const id = nodeId(x, midRow);
    if (id !== startId && id !== goalId) terrain.set(id, 'road');
  }
  for (let y = 1; y < Math.min(rows - 1, 4); y += 1) {
    for (let x = Math.floor(cols / 3); x < Math.floor(cols / 3) + 3 && x < cols; x += 1) {
      const id = nodeId(x, y);
      if (id !== startId && id !== goalId && !walls.has(id)) terrain.set(id, 'rough');
    }
  }
  drawGrid(null, null);
}

canvas.addEventListener('click', (event) => {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) / cell);
  const y = Math.floor((event.clientY - rect.top) / cell);
  if (x < 0 || x >= cols || y < 0 || y >= rows) return;
  const id = nodeId(x, y);
  const mode = $('clickMode').value;
  if (mode === 'start') {
    if (id !== goalId) startId = id;
  } else if (mode === 'goal') {
    if (id !== startId) goalId = id;
  } else if (mode === 'wall') {
    if (id === startId || id === goalId) return;
    if (walls.has(id)) walls.delete(id);
    else walls.add(id);
  } else {
    // 'road' or 'rough' terrain brush: paints a cost, does not block traversal.
    if (id === startId || id === goalId) return;
    walls.delete(id);
    terrain.set(id, terrain.get(id) === mode ? 'normal' : mode);
  }
  clearAnim();
  drawGrid(null, null);
});

$('gridSize').addEventListener('change', applyGridSize);
$('runBtn').addEventListener('click', runSearch);
$('mazeBtn').addEventListener('click', randomWalls);
$('clearBtn').addEventListener('click', clearWalls);
$('terrainBtn').addEventListener('click', sampleTerrain);
$('obstacleBtn').addEventListener('click', dropObstacleAndReplan);

applyGridSize();

// Headless-check surface: run a search synchronously (no animation) and return the real result.
window.demo = {
  runSync(heuristicName = 'euclidean') {
    if (walls.has(startId)) walls.delete(startId);
    if (walls.has(goalId)) walls.delete(goalId);
    const graph = buildCurrentGraph();
    const heuristic = heuristicName === 'zero' ? zeroHeuristic : euclideanHeuristic;
    return aStar(graph, startId, goalId, { heuristic });
  },
  runHierarchicalSync(clusterSize, heuristicName = 'euclidean') {
    if (walls.has(startId)) walls.delete(startId);
    if (walls.has(goalId)) walls.delete(goalId);
    const graph = buildCurrentGraph();
    const heuristic = heuristicName === 'zero' ? zeroHeuristic : euclideanHeuristic;
    const hgraph = buildHierarchicalGraph(graph, { clusterSize });
    return { result: findHierarchicalPath(hgraph, startId, goalId, { heuristic }), clusterCount: hgraph.clusters.size };
  },
  dropObstacleAndReplan,
  setGridSize(value) {
    $('gridSize').value = value;
    applyGridSize();
  },
  setWalls(ids) {
    walls = new Set(ids);
    drawGrid(null, null);
  },
  setTerrain(entries) {
    terrain = new Map(entries);
    drawGrid(null, null);
  },
  sampleTerrain,
  getState() {
    return { rows, cols, startId, goalId, wallCount: walls.size, terrain: [...terrain.entries()], lastResult };
  },
};
