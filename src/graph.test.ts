import { describe, expect, it } from 'vitest';
import { buildGraph, euclideanDistance } from './graph.ts';

describe('euclideanDistance', () => {
  it('computes straight-line distance', () => {
    expect(euclideanDistance({ id: 'a', x: 0, y: 0 }, { id: 'b', x: 3, y: 4 })).toBe(5);
  });
});

describe('buildGraph', () => {
  const nodes = [
    { id: 'A', x: 0, y: 0 },
    { id: 'B', x: 1, y: 0 },
    { id: 'C', x: 1, y: 1 },
  ];

  it('builds bidirectional adjacency by default, weight defaulting to Euclidean distance', () => {
    const graph = buildGraph({ nodes, edges: [{ from: 'A', to: 'B' }] });
    expect(graph.neighbors.get('A')).toEqual([{ to: 'B', weight: 1 }]);
    expect(graph.neighbors.get('B')).toEqual([{ to: 'A', weight: 1 }]);
  });

  it('respects an explicit weight override', () => {
    const graph = buildGraph({ nodes, edges: [{ from: 'A', to: 'B', weight: 42 }] });
    expect(graph.neighbors.get('A')).toEqual([{ to: 'B', weight: 42 }]);
    expect(graph.neighbors.get('B')).toEqual([{ to: 'A', weight: 42 }]);
  });

  it('builds a directed-only edge when bidirectional is false', () => {
    const graph = buildGraph({ nodes, edges: [{ from: 'A', to: 'B', bidirectional: false }] });
    expect(graph.neighbors.get('A')).toEqual([{ to: 'B', weight: 1 }]);
    expect(graph.neighbors.get('B')).toEqual([]);
  });

  it('includes every node, even ones with no edges', () => {
    const graph = buildGraph({ nodes, edges: [] });
    expect([...graph.nodes.keys()].sort()).toEqual(['A', 'B', 'C']);
    expect(graph.neighbors.get('C')).toEqual([]);
  });

  it('allows multiple edges from the same node', () => {
    const graph = buildGraph({
      nodes,
      edges: [
        { from: 'A', to: 'B' },
        { from: 'A', to: 'C' },
      ],
    });
    expect(graph.neighbors.get('A')).toHaveLength(2);
  });

  it('throws on an empty node list', () => {
    expect(() => buildGraph({ nodes: [], edges: [] })).toThrow(RangeError);
  });

  it('throws on a duplicate node id', () => {
    expect(() =>
      buildGraph({ nodes: [...nodes, { id: 'A', x: 9, y: 9 }], edges: [] }),
    ).toThrow(/duplicate node id/);
  });

  it('throws on a node with a non-finite coordinate', () => {
    expect(() => buildGraph({ nodes: [{ id: 'A', x: NaN, y: 0 }], edges: [] })).toThrow(/non-finite/);
  });

  it('throws on an edge referencing an unknown node', () => {
    expect(() => buildGraph({ nodes, edges: [{ from: 'A', to: 'Z' }] })).toThrow(/unknown node "Z"/);
    expect(() => buildGraph({ nodes, edges: [{ from: 'Z', to: 'A' }] })).toThrow(/unknown node "Z"/);
  });

  it('throws on a negative edge weight', () => {
    expect(() => buildGraph({ nodes, edges: [{ from: 'A', to: 'B', weight: -1 }] })).toThrow(/invalid weight/);
  });

  it('throws when nodes is missing an id', () => {
    expect(() => buildGraph({ nodes: [{ id: '', x: 0, y: 0 }], edges: [] })).toThrow(/non-empty string id/);
  });

  it('throws when edges is not an array', () => {
    // @ts-expect-error intentionally invalid input for the runtime check
    expect(() => buildGraph({ nodes, edges: null })).toThrow(/edges must be an array/);
  });
});
