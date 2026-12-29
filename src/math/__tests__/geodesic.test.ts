import { describe, expect, it } from 'vitest';
import {
  createGeodesicGrid,
  crossVec3,
  dotVec3,
  lengthVec3,
  mulberry32,
  PLANET_GRID,
  subVec3,
} from '../geodesic';
import {
  findConnectedCluster,
  findTilePath,
  getTilesWithinSteps,
  slerpVec3,
  sphericalDistance,
  tradeWindDirection,
} from '../spherical';

describe('Frequency-4 Goldberg Polyhedron (Geodesic Grid)', () => {
  const cells = PLANET_GRID;

  it('produces exactly 162 tiles: 12 pentagons and 150 hexagons', () => {
    expect(cells.length).toBe(162);

    const pentagons = cells.filter((c) => c.isPentagon);
    const hexagons = cells.filter((c) => !c.isPentagon);

    expect(pentagons.length).toBe(12);
    expect(hexagons.length).toBe(150);

    for (const p of pentagons) {
      expect(p.vertices.length).toBe(5);
      expect(p.neighbors.length).toBe(5);
    }
    for (const h of hexagons) {
      expect(h.vertices.length).toBe(6);
      expect(h.neighbors.length).toBe(6);
    }
  });

  it('has symmetric adjacency, zero self-loops, and unique neighbors per tile', () => {
    for (const cell of cells) {
      const uniqueNeighbors = new Set(cell.neighbors);
      expect(uniqueNeighbors.size).toBe(cell.neighbors.length);
      expect(uniqueNeighbors.has(cell.id)).toBe(false);

      for (const nbId of cell.neighbors) {
        expect(nbId).toBeGreaterThanOrEqual(0);
        expect(nbId).toBeLessThan(cells.length);
        expect(cells[nbId].neighbors).toContain(cell.id);
      }
    }
  });

  it('places all centers and vertices on the unit sphere with outward CCW winding', () => {
    for (const cell of cells) {
      expect(lengthVec3(cell.center)).toBeCloseTo(1, 5);
      expect(cell.latitude).toBeCloseTo(Math.abs(cell.center.y), 6);

      const n = cell.vertices.length;
      for (let i = 0; i < n; i++) {
        const v0 = cell.vertices[i];
        const v1 = cell.vertices[(i + 1) % n];
        expect(lengthVec3(v0)).toBeCloseTo(1, 5);

        const e0 = subVec3(v0, cell.center);
        const e1 = subVec3(v1, cell.center);
        const outward = dotVec3(crossVec3(e0, e1), cell.center);
        expect(outward).toBeGreaterThan(0);
      }
    }
  });

  it('computes a right-handed orthonormal tangent basis for every tile', () => {
    for (const cell of cells) {
      expect(lengthVec3(cell.tangentU)).toBeCloseTo(1, 5);
      expect(lengthVec3(cell.tangentV)).toBeCloseTo(1, 5);
      expect(dotVec3(cell.tangentU, cell.center)).toBeCloseTo(0, 5);
      expect(dotVec3(cell.tangentV, cell.center)).toBeCloseTo(0, 5);
      expect(dotVec3(cell.tangentU, cell.tangentV)).toBeCloseTo(0, 5);

      const normal = crossVec3(cell.tangentU, cell.tangentV);
      expect(dotVec3(normal, cell.center)).toBeCloseTo(1, 5);
    }
  });

  it('satisfies Euler characteristic V - E + F = 2 for the dual Goldberg polyhedron', () => {
    const F = cells.length; // 162 faces

    // Count unique undirected edges from neighbor graph
    const edgeSet = new Set<string>();
    for (const cell of cells) {
      for (const nb of cell.neighbors) {
        const a = Math.min(cell.id, nb);
        const b = Math.max(cell.id, nb);
        edgeSet.add(`${a}-${b}`);
      }
    }
    const E = edgeSet.size; // 480 edges

    // Count unique dual vertices via quantized coordinates
    const vertexSet = new Set<string>();
    for (const cell of cells) {
      for (const v of cell.vertices) {
        vertexSet.add(`${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`);
      }
    }
    const V = vertexSet.size; // 320 vertices

    expect(F).toBe(162);
    expect(E).toBe(480);
    expect(V).toBe(320);
    expect(V - E + F).toBe(2);
  });

  it('produces deterministic output across createGeodesicGrid(4) calls and mulberry32 seeds', () => {
    const second = createGeodesicGrid(4);
    expect(second.length).toBe(cells.length);
    expect(second[0].center).toEqual(cells[0].center);

    const rngA = mulberry32(42);
    const rngB = mulberry32(42);
    for (let i = 0; i < 20; i++) {
      const a = rngA();
      const b = rngB();
      expect(a).toBe(b);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    }
  });
});

describe('Spherical Math & Graph Helpers', () => {
  const cells = PLANET_GRID;

  it('interpolates along great circles with slerpVec3 and computes sphericalDistance', () => {
    const a = { x: 1, y: 0, z: 0 };
    const b = { x: 0, y: 1, z: 0 };
    expect(sphericalDistance(a, b)).toBeCloseTo(Math.PI / 2, 5);

    const mid = slerpVec3(a, b, 0.5);
    expect(lengthVec3(mid)).toBeCloseTo(1, 5);
    expect(mid.x).toBeCloseTo(Math.SQRT1_2, 5);
    expect(mid.y).toBeCloseTo(Math.SQRT1_2, 5);
    expect(mid.z).toBeCloseTo(0, 5);
  });

  it('computes tangent trade wind vectors orthogonal to surface normals', () => {
    for (const cell of cells.slice(0, 20)) {
      const wind = tradeWindDirection(cell.center);
      expect(lengthVec3(wind)).toBeCloseTo(1, 5);
      expect(dotVec3(wind, cell.center)).toBeCloseTo(0, 4);
    }
  });

  it('finds shortest BFS paths over tile subsets and connected clusters', () => {
    const start = 0;
    const mid = cells[start].neighbors[0];
    const goal = cells[mid].neighbors.find((id) => id !== start && !cells[start].neighbors.includes(id))!;

    const allowed = new Set([mid]);
    const path = findTilePath(cells, start, goal, (id) => allowed.has(id));
    expect(path).toEqual([start, mid, goal]);

    // Blocked path returns null
    const blocked = findTilePath(cells, start, goal, () => false);
    expect(blocked).toBeNull();

    // Cluster detection
    const clusterSet = new Set([start, mid, goal]);
    const cluster = findConnectedCluster(cells, start, (id) => clusterSet.has(id));
    expect(cluster.sort((a, b) => a - b)).toEqual([start, mid, goal].sort((a, b) => a - b));

    // Step distance map
    const steps = getTilesWithinSteps(cells, start, 1);
    expect(steps.get(start)).toBe(0);
    expect(steps.size).toBe(1 + cells[start].neighbors.length);
  });
});
