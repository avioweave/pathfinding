// AvioWeave Pathfinding demo. Calls the real exported buildGraph/aStar
// directly (built ESM copied from dist/index.js) and draws exactly what
// they returned -- no separate "pretend" implementation for the visuals.
// window.demo exposes a small API for headless checks.
import { buildGraph, aStar, euclideanHeuristic, zeroHeuristic } from './src/index.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const ctx = canvas.getContext('2d');
const stats = $('stats');
const specOut = $('specOut');

let rows = 12;
let cols = 16;
let cell = 36;
let walls = new Set();
let startId = '0,0';
let goalId = `${cols - 1},${rows - 1}`;
let lastResult = null;
let animTimer = null;

function nodeId(x, y) {
  return `${x},${y}`;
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

/** Builds the real NavGraph from the current grid: 4-directional, unit weight, walls removed as nodes. */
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
    if (present.has(right)) edges.push({ from: node.id, to: right, weight: 1 });
    if (present.has(down)) edges.push({ from: node.id, to: down, weight: 1 });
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
      ctx.fillStyle = walls.has(id) ? '#272b33' : '#12151c';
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
  const result = aStar(graph, startId, goalId, { heuristic });
  lastResult = result;

  const order = result.visitedOrder;
  let i = 0;
  const step = Math.max(1, Math.ceil(order.length / 120)); // keep the animation under ~120 frames
  animTimer = setInterval(() => {
    i = Math.min(order.length, i + step);
    drawGrid(order.slice(0, i), i >= order.length ? result.path : null);
    if (i >= order.length) {
      clearAnim();
      report(result);
    }
  }, 16);
}

function report(result) {
  stats.textContent = result.found
    ? `path found: ${result.path.length} nodes, cost ${result.cost.toFixed(2)}, ${result.visitedCount} nodes settled`
    : `no path: ${result.visitedCount} nodes settled, goal unreachable`;
  specOut.textContent = [
    `buildGraph({ nodes: ${rows * cols - walls.size}, edges: ... })`,
    `aStar(graph, "${startId}", "${goalId}", { heuristic: ${$('heuristicSel').value === 'zero' ? 'zeroHeuristic' : 'euclideanHeuristic'} })`,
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
  } else {
    if (id === startId || id === goalId) return;
    if (walls.has(id)) walls.delete(id);
    else walls.add(id);
  }
  clearAnim();
  drawGrid(null, null);
});

$('gridSize').addEventListener('change', applyGridSize);
$('runBtn').addEventListener('click', runSearch);
$('mazeBtn').addEventListener('click', randomWalls);
$('clearBtn').addEventListener('click', clearWalls);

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
  setGridSize(value) {
    $('gridSize').value = value;
    applyGridSize();
  },
  setWalls(ids) {
    walls = new Set(ids);
    drawGrid(null, null);
  },
  getState() {
    return { rows, cols, startId, goalId, wallCount: walls.size, lastResult };
  },
};
