import { describe, expect, it } from 'vitest';
import { buildGraph } from './graph.ts';
import { aStar } from './astar.ts';
import { buildHierarchicalGraph, findHierarchicalPath } from './hierarchical.ts';

/** size x size grid, 4-directional, unit weight, optional wall set. */
function gridGraph(size: number, walls: ReadonlySet<string> = new Set()) {
  const nodes = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const id = `${x},${y}`;
      if (!walls.has(id)) nodes.push({ id, x, y });
    }
  }
  const present = new Set(nodes.map((n) => n.id));
  const edges = [];
  for (const node of nodes) {
    const [xStr, yStr] = node.id.split(',');
    const x = Number(xStr);
    const y = Number(yStr);
    const right = `${x + 1},${y}`;
    const down = `${x},${y + 1}`;
    if (present.has(right)) edges.push({ from: node.id, to: right, weight: 1 });
    if (present.has(down)) edges.push({ from: node.id, to: down, weight: 1 });
  }
  return buildGraph({ nodes, edges });
}

describe('buildHierarchicalGraph', () => {
  it('partitions a grid into clusters sized by clusterSize', () => {
    const graph = gridGraph(12);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 4 });
    // 12x12 at cluster size 4 -> a 3x3 arrangement of clusters.
    expect(hgraph.clusters.size).toBe(9);
    for (const members of hgraph.clusters.values()) {
      expect(members.length).toBeGreaterThan(0);
      expect(members.length).toBeLessThanOrEqual(16);
    }
  });

  it('every base node is assigned to exactly one cluster', () => {
    const graph = gridGraph(10);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 3 });
    expect(hgraph.clusterOf.size).toBe(graph.nodes.size);
    for (const id of graph.nodes.keys()) {
      expect(hgraph.clusters.get(hgraph.clusterOf.get(id)!)).toContain(id);
    }
  });
});

describe('findHierarchicalPath', () => {
  it('matches plain aStar cost exactly on an open grid', () => {
    const graph = gridGraph(16);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 4 });
    const flat = aStar(graph, '0,0', '15,15');
    const hier = findHierarchicalPath(hgraph, '0,0', '15,15');
    expect(hier.found).toBe(true);
    expect(hier.cost).toBeCloseTo(flat.cost, 10);
  });

  it('matches plain aStar cost on a grid with an internal wall', () => {
    const walls = new Set<string>();
    for (let y = 0; y < 14; y += 1) walls.add(`8,${y}`); // vertical wall with a gap at y=14,15
    const graph = gridGraph(16, walls);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 4 });
    const flat = aStar(graph, '0,0', '15,15');
    const hier = findHierarchicalPath(hgraph, '0,0', '15,15');
    expect(flat.found).toBe(true);
    expect(hier.found).toBe(true);
    expect(hier.cost).toBeCloseTo(flat.cost, 10);
  });

  it('returns a contiguous, valid path whose every consecutive pair is a real edge', () => {
    const graph = gridGraph(16);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 4 });
    const hier = findHierarchicalPath(hgraph, '2,2', '13,11');
    expect(hier.found).toBe(true);
    expect(hier.path[0]).toBe('2,2');
    expect(hier.path[hier.path.length - 1]).toBe('13,11');
    for (let i = 0; i + 1 < hier.path.length; i += 1) {
      const a = hier.path[i]!;
      const b = hier.path[i + 1]!;
      expect(graph.neighbors.get(a)!.some((n) => n.to === b)).toBe(true);
    }
  });

  it('handles start and goal in the same cluster without detouring through the abstract graph', () => {
    const graph = gridGraph(16);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 4 });
    const flat = aStar(graph, '0,0', '1,1');
    const hier = findHierarchicalPath(hgraph, '0,0', '1,1');
    expect(hier.found).toBe(true);
    expect(hier.cost).toBeCloseTo(flat.cost, 10);
  });

  it('reports no path when the goal is genuinely unreachable', () => {
    const walls = new Set<string>();
    for (let y = 0; y < 16; y += 1) walls.add(`8,${y}`); // solid wall, no gap
    const graph = gridGraph(16, walls);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 4 });
    const hier = findHierarchicalPath(hgraph, '0,0', '15,15');
    expect(hier.found).toBe(false);
    expect(hier.cost).toBe(Infinity);
  });

  it('a built HierarchicalGraph answers many queries on a large grid', () => {
    const graph = gridGraph(40);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 5 });
    const pairs: [string, string][] = [
      ['0,0', '39,39'],
      ['0,39', '39,0'],
      ['20,20', '5,5'],
      ['10,30', '30,10'],
    ];
    for (const [start, goal] of pairs) {
      const flat = aStar(graph, start, goal);
      const hier = findHierarchicalPath(hgraph, start, goal);
      expect(hier.found).toBe(true);
      expect(hier.cost).toBeCloseTo(flat.cost, 10);
    }
  });

  it('throws RangeError for an unknown start or goal node', () => {
    const graph = gridGraph(8);
    const hgraph = buildHierarchicalGraph(graph, { clusterSize: 4 });
    expect(() => findHierarchicalPath(hgraph, 'nowhere', '7,7')).toThrow(RangeError);
    expect(() => findHierarchicalPath(hgraph, '0,0', 'nowhere')).toThrow(RangeError);
  });

  it('throws RangeError for a non-positive clusterSize', () => {
    const graph = gridGraph(8);
    expect(() => buildHierarchicalGraph(graph, { clusterSize: 0 })).toThrow(RangeError);
    expect(() => buildHierarchicalGraph(graph, { clusterSize: -1 })).toThrow(RangeError);
  });
});
