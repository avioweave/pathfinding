import { describe, expect, it } from 'vitest';
import {
  buildPedestrianGraph,
  buildVehicleGraph,
  findPedestrianPath,
  findVehiclePath,
} from './variants.ts';

describe('buildPedestrianGraph / findPedestrianPath', () => {
  it('builds a walkable graph (sidewalks + an interior door) and finds a path across it', () => {
    const graph = buildPedestrianGraph({
      nodes: [
        { id: 'sidewalk-1', x: 0, y: 0, surface: 'sidewalk' },
        { id: 'crossing', x: 1, y: 0, surface: 'crossing' },
        { id: 'sidewalk-2', x: 2, y: 0, surface: 'sidewalk' },
        { id: 'door', x: 2, y: 1, surface: 'interior-door' },
      ],
      edges: [
        { from: 'sidewalk-1', to: 'crossing' },
        { from: 'crossing', to: 'sidewalk-2' },
        { from: 'sidewalk-2', to: 'door' },
      ],
    });

    expect(graph.kind).toBe('pedestrian');
    const result = findPedestrianPath(graph, 'sidewalk-1', 'door');
    expect(result.found).toBe(true);
    expect(result.path).toEqual(['sidewalk-1', 'crossing', 'sidewalk-2', 'door']);
  });
});

describe('buildVehicleGraph / findVehiclePath', () => {
  it('treats a plain two-way road as bidirectional', () => {
    const graph = buildVehicleGraph({
      nodes: [
        { id: 'junction-a', x: 0, y: 0, intersection: true },
        { id: 'junction-b', x: 1, y: 0, intersection: true },
      ],
      edges: [{ from: 'junction-a', to: 'junction-b' }],
    });
    expect(graph.kind).toBe('vehicle');
    expect(findVehiclePath(graph, 'junction-a', 'junction-b').found).toBe(true);
    expect(findVehiclePath(graph, 'junction-b', 'junction-a').found).toBe(true);
  });

  it('enforces oneWay: true as directed, overriding a stray bidirectional: true', () => {
    const graph = buildVehicleGraph({
      nodes: [
        { id: 'junction-a', x: 0, y: 0 },
        { id: 'junction-b', x: 1, y: 0 },
      ],
      edges: [{ from: 'junction-a', to: 'junction-b', oneWay: true, bidirectional: true }],
    });
    expect(findVehiclePath(graph, 'junction-a', 'junction-b').found).toBe(true);
    expect(findVehiclePath(graph, 'junction-b', 'junction-a').found).toBe(false);
  });

  it('finds the lower-cost route around a one-way-only shortcut it cannot legally take backwards', () => {
    const graph = buildVehicleGraph({
      nodes: [
        { id: 'start', x: 0, y: 0 },
        { id: 'shortcut-exit', x: 1, y: 0 },
        { id: 'goal', x: 2, y: 0 },
        { id: 'long-way', x: 1, y: 5 },
      ],
      edges: [
        // one-way shortcut only usable start -> shortcut-exit, not reversed
        { from: 'start', to: 'shortcut-exit', oneWay: true, weight: 1 },
        { from: 'shortcut-exit', to: 'goal', oneWay: true, weight: 1 },
        { from: 'goal', to: 'long-way', weight: 10 },
        { from: 'long-way', to: 'start', weight: 10 },
      ],
    });
    // goal -> start has no direct edge (shortcut is one-way), so it must take the long way.
    const result = findVehiclePath(graph, 'goal', 'start');
    expect(result.found).toBe(true);
    expect(result.path).toEqual(['goal', 'long-way', 'start']);
  });
});
