import { describe, expect, it } from 'vitest';
import { buildGraph } from './graph.ts';
import { aStar, euclideanHeuristic, zeroHeuristic } from './astar.ts';

/**
 * Hand-built known-answer fixture:
 *
 *        1          1
 *   A ------- B ------- C
 *    \                 /
 *  1.414(D)          1(E)
 *      \    1    1   /
 *       D ------- E
 *
 * A-B-C costs 1 + 1 = 2. A-D-E-C costs sqrt(2) + 1 + 1 ~= 3.414. The
 * straight-line A->C distance is exactly 2, so A-B-C is both the shortest
 * path and the one a straight-line heuristic cannot improve on.
 */
function knownAnswerGraph() {
  return buildGraph({
    nodes: [
      { id: 'A', x: 0, y: 0 },
      { id: 'B', x: 1, y: 0 },
      { id: 'C', x: 2, y: 0 },
      { id: 'D', x: 1, y: 1 },
      { id: 'E', x: 2, y: 1 },
    ],
    edges: [
      { from: 'A', to: 'B' },
      { from: 'B', to: 'C' },
      { from: 'A', to: 'D' },
      { from: 'D', to: 'E' },
      { from: 'E', to: 'C' },
      { from: 'B', to: 'D' },
    ],
  });
}

describe('aStar known-answer test', () => {
  it('finds the shortest A -> C path and its exact cost', () => {
    const graph = knownAnswerGraph();
    const result = aStar(graph, 'A', 'C');
    expect(result.found).toBe(true);
    expect(result.path).toEqual(['A', 'B', 'C']);
    expect(result.cost).toBeCloseTo(2, 10);
    expect(result.visitedOrder).toHaveLength(result.visitedCount);
    expect(result.visitedOrder[result.visitedOrder.length - 1]).toBe('C');
  });

  it('matches Dijkstra (zero heuristic) on cost and path for the same fixture', () => {
    const graph = knownAnswerGraph();
    const withHeuristic = aStar(graph, 'A', 'C', { heuristic: euclideanHeuristic });
    const dijkstra = aStar(graph, 'A', 'C', { heuristic: zeroHeuristic });
    expect(withHeuristic.cost).toBeCloseTo(dijkstra.cost, 10);
    expect(withHeuristic.path).toEqual(dijkstra.path);
  });

  it('the admissible heuristic visits no more nodes than Dijkstra on this fixture', () => {
    const graph = knownAnswerGraph();
    const withHeuristic = aStar(graph, 'A', 'C', { heuristic: euclideanHeuristic });
    const dijkstra = aStar(graph, 'A', 'C', { heuristic: zeroHeuristic });
    expect(withHeuristic.visitedCount).toBeLessThanOrEqual(dijkstra.visitedCount);
  });
});

describe('aStar edge cases', () => {
  it('returns a trivial zero-cost path when start equals goal', () => {
    const graph = knownAnswerGraph();
    const result = aStar(graph, 'A', 'A');
    expect(result).toEqual({ found: true, path: ['A'], cost: 0, visitedCount: 0, visitedOrder: [] });
  });

  it('reports an unreachable goal as not found, with Infinity cost and an empty path', () => {
    const graph = buildGraph({
      nodes: [
        { id: 'A', x: 0, y: 0 },
        { id: 'B', x: 1, y: 0 },
        { id: 'Island', x: 100, y: 100 },
      ],
      edges: [{ from: 'A', to: 'B' }],
    });
    const result = aStar(graph, 'A', 'Island');
    expect(result.found).toBe(false);
    expect(result.path).toEqual([]);
    expect(result.cost).toBe(Infinity);
  });

  it('throws RangeError for an unknown start or goal node', () => {
    const graph = knownAnswerGraph();
    expect(() => aStar(graph, 'Nowhere', 'C')).toThrow(RangeError);
    expect(() => aStar(graph, 'A', 'Nowhere')).toThrow(RangeError);
  });

  it('respects directed (one-way) edges', () => {
    const graph = buildGraph({
      nodes: [
        { id: 'A', x: 0, y: 0 },
        { id: 'B', x: 1, y: 0 },
      ],
      edges: [{ from: 'A', to: 'B', bidirectional: false }],
    });
    expect(aStar(graph, 'A', 'B').found).toBe(true);
    expect(aStar(graph, 'B', 'A').found).toBe(false);
  });
});

describe('aStar tie-breaking', () => {
  /**
   * Diamond graph with two equal-cost paths A->B->D and A->C->D (cost 2 each,
   * heuristic exactly 2 for both B and C so f-scores tie throughout).
   *        B
   *       / \
   *      A   D
   *       \ /
   *        C
   */
  function diamondGraph(firstBranch: 'B' | 'C') {
    const nodes = [
      { id: 'A', x: 0, y: 0 },
      { id: 'B', x: 1, y: 1 },
      { id: 'C', x: 1, y: -1 },
      { id: 'D', x: 2, y: 0 },
    ];
    const bEdges = [
      { from: 'A', to: 'B', weight: Math.SQRT2 },
      { from: 'B', to: 'D', weight: Math.SQRT2 },
    ];
    const cEdges = [
      { from: 'A', to: 'C', weight: Math.SQRT2 },
      { from: 'C', to: 'D', weight: Math.SQRT2 },
    ];
    // Edge insertion order is the only difference between the two fixtures.
    const edges = firstBranch === 'B' ? [...bEdges, ...cEdges] : [...cEdges, ...bEdges];
    return buildGraph({ nodes, edges });
  }

  it('is deterministic: re-running the same tied graph always returns the same path', () => {
    const graph = diamondGraph('B');
    const first = aStar(graph, 'A', 'D', { heuristic: zeroHeuristic });
    for (let i = 0; i < 5; i += 1) {
      const again = aStar(graph, 'A', 'D', { heuristic: zeroHeuristic });
      expect(again.path).toEqual(first.path);
      expect(again.cost).toBeCloseTo(first.cost, 10);
    }
  });

  it('both tied branches are equally optimal regardless of which wins the tie', () => {
    const viaB = aStar(diamondGraph('B'), 'A', 'D', { heuristic: zeroHeuristic });
    const viaC = aStar(diamondGraph('C'), 'A', 'D', { heuristic: zeroHeuristic });
    expect(viaB.found).toBe(true);
    expect(viaC.found).toBe(true);
    expect(viaB.cost).toBeCloseTo(viaC.cost, 10);
    expect(viaB.cost).toBeCloseTo(2 * Math.SQRT2, 10);
    // Tie-break follows edge-exploration order: whichever branch is adjacency-listed
    // first for A is the one settled first, deterministically, on each fixture.
    expect(viaB.path).toEqual(['A', 'B', 'D']);
    expect(viaC.path).toEqual(['A', 'C', 'D']);
  });
});

describe('aStar on a larger grid, cross-checked brute-force', () => {
  /** 6x6 grid, 4-directional, a couple of walls, weight 1 per step. */
  function buildGridGraph() {
    const size = 6;
    const walls = new Set(['2,0', '2,1', '2,2', '2,3']); // a wall with a gap at row 4-5
    const nodes = [];
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const id = `${x},${y}`;
        if (!walls.has(id)) nodes.push({ id, x, y });
      }
    }
    const edges = [];
    for (const node of nodes) {
      const [xStr, yStr] = node.id.split(',');
      const x = Number(xStr);
      const y = Number(yStr);
      const right = `${x + 1},${y}`;
      const down = `${x},${y + 1}`;
      if (nodes.some((n) => n.id === right)) edges.push({ from: node.id, to: right, weight: 1 });
      if (nodes.some((n) => n.id === down)) edges.push({ from: node.id, to: down, weight: 1 });
    }
    return buildGraph({ nodes, edges });
  }

  /** Plain BFS shortest-hop-count, used as an independent oracle (unit weights only). */
  function bfsDistance(graph: ReturnType<typeof buildGridGraph>, startId: string, goalId: string): number {
    const queue = [startId];
    const dist = new Map([[startId, 0]]);
    let head = 0;
    while (head < queue.length) {
      const current = queue[head++]!;
      if (current === goalId) return dist.get(current)!;
      for (const neighbor of graph.neighbors.get(current) ?? []) {
        if (!dist.has(neighbor.to)) {
          dist.set(neighbor.to, dist.get(current)! + 1);
          queue.push(neighbor.to);
        }
      }
    }
    return Infinity;
  }

  it('matches an independent BFS oracle for every reachable pair sampled', () => {
    const graph = buildGridGraph();
    const ids = [...graph.nodes.keys()];
    const start = '0,0';
    for (const goal of ['5,5', '5,0', '0,5', '3,3']) {
      expect(ids).toContain(goal);
      const expected = bfsDistance(graph, start, goal);
      const result = aStar(graph, start, goal, { heuristic: euclideanHeuristic });
      expect(result.found).toBe(expected !== Infinity);
      if (result.found) expect(result.cost).toBeCloseTo(expected, 10);
    }
  });
});
