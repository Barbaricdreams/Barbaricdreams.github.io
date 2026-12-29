import type { ClimateZone, TileCell, Vec3 } from '../sim/types';

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function lengthVec3(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = lengthVec3(v);
  if (len === 0) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Deterministic 32-bit seeded PRNG (Mulberry32).
 * Returns a function yielding uniform floats in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getClimateZone(latitude: number): ClimateZone {
  if (latitude > 0.78) return 'polar';
  if (latitude < 0.32) return 'equatorial';
  return 'temperate';
}

export function computeTangentBasis(normal: Vec3): { tangentU: Vec3; tangentV: Vec3 } {
  const refUp: Vec3 = Math.abs(normal.y) > 0.99 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  const tangentU = normalizeVec3(crossVec3(refUp, normal));
  const tangentV = normalizeVec3(crossVec3(normal, tangentU));
  return { tangentU, tangentV };
}

const PHI = (1 + Math.sqrt(5)) / 2;

const ICOSA_RAW_VERTICES: readonly [number, number, number][] = [
  [-1, PHI, 0],
  [1, PHI, 0],
  [-1, -PHI, 0],
  [1, -PHI, 0],
  [0, -1, PHI],
  [0, 1, PHI],
  [0, -1, -PHI],
  [0, 1, -PHI],
  [PHI, 0, -1],
  [PHI, 0, 1],
  [-PHI, 0, -1],
  [-PHI, 0, 1],
];

const ICOSA_FACES: readonly [number, number, number][] = [
  [0, 11, 5],
  [0, 5, 1],
  [0, 1, 7],
  [0, 7, 10],
  [0, 10, 11],
  [1, 5, 9],
  [5, 11, 4],
  [11, 10, 2],
  [10, 7, 6],
  [7, 1, 8],
  [3, 9, 4],
  [3, 4, 2],
  [3, 2, 6],
  [3, 6, 8],
  [3, 8, 9],
  [4, 9, 5],
  [2, 4, 11],
  [6, 2, 10],
  [8, 6, 7],
  [9, 8, 1],
];

/**
 * Generates a Frequency-N Goldberg Polyhedron (dual of an N-subdivided icosahedron).
 * Default frequency = 4 produces exactly 162 tiles: 12 pentagons + 150 hexagons.
 */
export function createGeodesicGrid(frequency = 4): TileCell[] {
  const baseVerts = ICOSA_RAW_VERTICES.map(([x, y, z]) => normalizeVec3({ x, y, z }));

  // Deduplicated vertices of the subdivided icosahedron
  const vertices: Vec3[] = [];
  const vertexMap = new Map<string, number>();

  const quantizeKey = (v: Vec3): string =>
    `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;

  const getOrAddVertex = (v: Vec3): number => {
    const unit = normalizeVec3(v);
    const key = quantizeKey(unit);
    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;

    // Fallback linear check in case of rounding boundary
    for (let i = 0; i < vertices.length; i++) {
      const u = vertices[i];
      const dx = unit.x - u.x;
      const dy = unit.y - u.y;
      const dz = unit.z - u.z;
      if (dx * dx + dy * dy + dz * dz < 1e-8) {
        vertexMap.set(key, i);
        return i;
      }
    }

    const idx = vertices.length;
    vertices.push(unit);
    vertexMap.set(key, idx);
    return idx;
  };

  // Seed the 12 original icosahedron vertices first so IDs 0..11 are the 12 pentagons
  for (const bv of baseVerts) {
    getOrAddVertex(bv);
  }

  // Subdivide each icosahedral face into frequency^2 triangles
  const triangles: [number, number, number][] = [];

  for (const [ia, ib, ic] of ICOSA_FACES) {
    const A = baseVerts[ia];
    const B = baseVerts[ib];
    const C = baseVerts[ic];

    // Grid[row][col] where row = 0..frequency, col = 0..(frequency - row)
    const grid: number[][] = [];
    for (let row = 0; row <= frequency; row++) {
      const rowIndices: number[] = [];
      for (let col = 0; col <= frequency - row; col++) {
        const wA = (frequency - row - col) / frequency;
        const wB = col / frequency;
        const wC = row / frequency;
        const p: Vec3 = {
          x: A.x * wA + B.x * wB + C.x * wC,
          y: A.y * wA + B.y * wB + C.y * wC,
          z: A.z * wA + B.z * wB + C.z * wC,
        };
        rowIndices.push(getOrAddVertex(p));
      }
      grid.push(rowIndices);
    }

    for (let row = 0; row < frequency; row++) {
      for (let col = 0; col < frequency - row; col++) {
        const v0 = grid[row][col];
        const v1 = grid[row][col + 1];
        const v2 = grid[row + 1][col];
        triangles.push([v0, v1, v2]);

        if (col + 1 < frequency - row) {
          const v3 = grid[row + 1][col + 1];
          triangles.push([v1, v3, v2]);
        }
      }
    }
  }

  // Dual vertices: normalized centroids of each subdivided triangle
  const dualVertices: Vec3[] = triangles.map(([a, b, c]) => {
    const va = vertices[a];
    const vb = vertices[b];
    const vc = vertices[c];
    return normalizeVec3({
      x: va.x + vb.x + vc.x,
      y: va.y + vb.y + vc.y,
      z: va.z + vb.z + vc.z,
    });
  });

  // Map each primal vertex -> incident triangle indices
  const incidentTris: number[][] = Array.from({ length: vertices.length }, () => []);
  for (let triIdx = 0; triIdx < triangles.length; triIdx++) {
    const [a, b, c] = triangles[triIdx];
    incidentTris[a].push(triIdx);
    incidentTris[b].push(triIdx);
    incidentTris[c].push(triIdx);
  }

  // Build TileCell for each primal vertex
  const cells: TileCell[] = [];

  for (let id = 0; id < vertices.length; id++) {
    const center = vertices[id];
    const { tangentU, tangentV } = computeTangentBasis(center);
    const tris = incidentTris[id];

    // Sort incident triangles CCW around outward normal `center`
    const sorted = tris
      .map((triIdx) => {
        const dv = dualVertices[triIdx];
        const angle = Math.atan2(dotVec3(dv, tangentV), dotVec3(dv, tangentU));
        return { triIdx, dv, angle };
      })
      .sort((a, b) => a.angle - b.angle);

    const polyVertices = sorted.map((item) => item.dv);

    // Determine neighbors in exact CCW edge order:
    // Edge k connects sorted[k].triIdx and sorted[(k+1)%n].triIdx;
    // the shared vertex other than `id` is the neighbor tile ID across edge k.
    const neighbors: number[] = [];
    const n = sorted.length;
    for (let k = 0; k < n; k++) {
      const triA = triangles[sorted[k].triIdx];
      const triB = triangles[sorted[(k + 1) % n].triIdx];
      let sharedNeighbor = -1;
      for (const va of triA) {
        if (va !== id && (va === triB[0] || va === triB[1] || va === triB[2])) {
          sharedNeighbor = va;
          break;
        }
      }
      if (sharedNeighbor === -1) {
        throw new Error(`Geodesic topology error: missing shared neighbor for tile ${id}`);
      }
      neighbors.push(sharedNeighbor);
    }

    const latitude = Math.abs(center.y);
    cells.push({
      id,
      isPentagon: n === 5,
      center,
      vertices: polyVertices,
      neighbors,
      latitude,
      climateZone: getClimateZone(latitude),
      tangentU,
      tangentV,
    });
  }

  return cells;
}

/**
 * Canonical Frequency-4 Goldberg polyhedron grid (162 tiles: 12 pentagons + 150 hexagons).
 */
export const PLANET_GRID: readonly TileCell[] = createGeodesicGrid(4);
