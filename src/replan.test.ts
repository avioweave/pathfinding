import { describe, expect, it } from 'vitest';
import { buildGraph } from './graph.ts';
import { aStar } from './astar.ts';
import { isPathBlocked, rebuildGraphWithout, replanPath } from './replan.ts';

/** 4-directional 5x5 grid, unit weight, no walls -- simple deterministic fixture. */
function gridGraph() {
  const nodes = [];
  for (let y = 0; y < 5; y += 1) {
    for (let x = 0; x < 5; x += 1) nodes.push({ id: `${x},${y}`, x, y });
  }
  const edges = [];
  for (let y = 0; y < 5; y += 1) {
    for (let x = 0; x < 5; x += 1) {
      if (x + 1 < 5) edges.push({ from: `${x},${y}`, to: `${x + 1},${y}`, weight: 1 });
      if (y + 1 < 5) edges.push({ from: `${x},${y}`, to: `${x},${y + 1}`, weight: 1 });
    }
  }
  return buildGraph({ nodes, edges });
}

describe('isPathBlocked', () => {
  it('is false when no remaining node is blocked', () => {
    const path = ['0,0', '1,0', '2,0'];
    expect(isPathBlocked(path, new Set(['9,9']))).toBe(false);
  });

  it('is true when a not-yet-walked node is blocked', () => {
    const path = ['0,0', '1,0', '2,0'];
    expect(isPathBlocked(path, new Set(['2,0']))).toBe(true);
  });

  it('ignores blocks on the already-walked prefix when fromIndex is past them', () => {
    const path = ['0,0', '1,0', '2,0'];
    // '0,0' is blocked but already behind the agent (fromIndex = 1) -- irrelevant.
    expect(isPathBlocked(path, new Set(['0,0']), 1)).toBe(false);
  });
});

describe('rebuildGraphWithout', () => {
  it('removes the blocked node and every edge touching it', () => {
    const graph = gridGraph();
    const cleared = rebuildGraphWithout(graph, { blockedIds: new Set(['2,2']) });
    expect(cleared.nodes.has('2,2')).toBe(false);
    expect(cleared.neighbors.get('2,1')!.some((n) => n.to === '2,2')).toBe(false);
    expect(cleared.neighbors.get('1,2')!.some((n) => n.to === '2,2')).toBe(false);
    // Unrelated parts of the graph are untouched.
    expect(cleared.nodes.has('0,0')).toBe(true);
    expect(aStar(cleared, '0,0', '4,4').found).toBe(true);
  });

  it('preserves directed-only edges as directed after clearing unrelated nodes', () => {
    const graph = buildGraph({
      nodes: [
        { id: 'A', x: 0, y: 0 },
        { id: 'B', x: 1, y: 0 },
        { id: 'C', x: 2, y: 0 },
      ],
      edges: [
        { from: 'A', to: 'B', bidirectional: false },
        { from: 'B', to: 'C' },
      ],
    });
    const cleared = rebuildGraphWithout(graph, { blockedIds: new Set() });
    expect(aStar(cleared, 'A', 'B').found).toBe(true);
    expect(aStar(cleared, 'B', 'A').found).toBe(false); // still one-way
    expect(aStar(cleared, 'B', 'C').found).toBe(true);
    expect(aStar(cleared, 'C', 'B').found).toBe(true); // still bidirectional
  });
});

describe('replanPath', () => {
  it('finds the same result as plain aStar when nothing is blocked', () => {
    const graph = gridGraph();
    const direct = aStar(graph, '0,0', '4,4');
    const replanned = replanPath(graph, '0,0', '4,4', { blockedIds: new Set() });
    expect(replanned.found).toBe(true);
    expect(replanned.cost).toBeCloseTo(direct.cost, 10);
    expect(replanned.replanned).toBe(true);
  });

  it('routes around an obstacle that spawns on the original path', () => {
    const graph = gridGraph();
    const original = aStar(graph, '0,0', '4,0', { heuristic: () => 0 });
    expect(original.path).toEqual(['0,0', '1,0', '2,0', '3,0', '4,0']);

    // An obstacle spawns at '2,0', squarely on the original path.
    const blocked = new Set(['2,0']);
    expect(isPathBlocked(original.path, blocked)).toBe(true);

    const replanned = replanPath(graph, '1,0', '4,0', { blockedIds: blocked, heuristic: () => 0 });
    expect(replanned.found).toBe(true);
    expect(replanned.path).not.toContain('2,0');
    // Detour exists (down and around) on this 5x5 grid.
    expect(replanned.path[0]).toBe('1,0');
    expect(replanned.path[replanned.path.length - 1]).toBe('4,0');
  });

  it('reports no path when the obstacle fully cuts off the goal', () => {
    const nodes = [
      { id: 'A', x: 0, y: 0 },
      { id: 'B', x: 1, y: 0 },
      { id: 'Goal', x: 2, y: 0 },
    ];
    const edges = [
      { from: 'A', to: 'B' },
      { from: 'B', to: 'Goal' },
    ];
    const graph = buildGraph({ nodes, edges });
    const replanned = replanPath(graph, 'A', 'Goal', { blockedIds: new Set(['B']) });
    expect(replanned.found).toBe(false);
    expect(replanned.cost).toBe(Infinity);
    expect(replanned.replanned).toBe(true);
  });

  it('throws when the agent is replanning from a node that is itself now blocked', () => {
    const graph = gridGraph();
    expect(() => replanPath(graph, '2,2', '4,4', { blockedIds: new Set(['2,2']) })).toThrow(RangeError);
  });
});
