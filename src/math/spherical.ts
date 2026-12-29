import type { TileCell, Vec3 } from '../sim/types';
import {
  addVec3,
  crossVec3,
  dotVec3,
  lengthVec3,
  normalizeVec3,
  scaleVec3,
  subVec3,
} from './geodesic';

/**
 * Great-circle angular distance (in radians) between two unit vectors.
 */
export function sphericalDistance(a: Vec3, b: Vec3): number {
  const d = Math.max(-1, Math.min(1, dotVec3(a, b)));
  return Math.acos(d);
}

/**
 * Spherical linear interpolation (slerp) between two unit vectors.
 */
export function slerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  const clampedT = Math.max(0, Math.min(1, t));
  const dot = Math.max(-1, Math.min(1, dotVec3(a, b)));

  if (dot > 0.9995) {
    return normalizeVec3({
      x: a.x + (b.x - a.x) * clampedT,
      y: a.y + (b.y - a.y) * clampedT,
      z: a.z + (b.z - a.z) * clampedT,
    });
  }

  const theta = Math.acos(dot);
  const sinTheta = Math.sin(theta);
  const wA = Math.sin((1 - clampedT) * theta) / sinTheta;
  const wB = Math.sin(clampedT * theta) / sinTheta;

  return normalizeVec3({
    x: a.x * wA + b.x * wB,
    y: a.y * wA + b.y * wB,
    z: a.z * wA + b.z * wB,
  });
}

/**
 * Projects a vector onto the tangent plane perpendicular to unit `normal`.
 */
export function projectOntoTangent(vec: Vec3, normal: Vec3): Vec3 {
  const d = dotVec3(vec, normal);
  return subVec3(vec, scaleVec3(normal, d));
}

/**
 * Computes planetary trade wind direction (unit tangent vector) at a surface point,
 * combining zonal flow around the pole axis with a gentle Coriolis curve.
 */
export function tradeWindDirection(surfaceNormal: Vec3): Vec3 {
  const pole: Vec3 = { x: 0, y: 1, z: 0 };
  const zonal = crossVec3(pole, surfaceNormal);
  const zonalLen = lengthVec3(zonal);

  if (zonalLen < 1e-4) {
    return { x: 1, y: 0, z: 0 };
  }

  const east = scaleVec3(zonal, 1 / zonalLen);
  const north = normalizeVec3(crossVec3(surfaceNormal, east));

  // Trade winds blow westward near equator, eastward in mid-latitudes, with slight Coriolis bend
  const lat = surfaceNormal.y;
  const zonalSign = Math.abs(lat) < 0.35 ? -1 : 1;
  const coriolis = -Math.sin(lat * Math.PI) * 0.25;

  return normalizeVec3(addVec3(scaleVec3(east, zonalSign), scaleVec3(north, coriolis)));
}

/**
 * Finds the tile ID whose center is closest to the given unit direction.
 */
export function findNearestTile(cells: readonly TileCell[], direction: Vec3): number {
  const dir = normalizeVec3(direction);
  let bestId = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < cells.length; i++) {
    const d = dotVec3(cells[i].center, dir);
    if (d > bestDot) {
      bestDot = d;
      bestId = cells[i].id;
    }
  }
  return bestId;
}

/**
 * Breadth-first shortest path between `startId` and `goalId` over tiles where
 * `isPassable(id)` is true. `goalId` is always allowed as the final destination
 * so Harbor-to-Harbor pathfinding across Ocean tiles works directly.
 */
export function findTilePath(
  cells: readonly TileCell[],
  startId: number,
  goalId: number,
  isPassable: (tileId: number) => boolean,
): number[] | null {
  if (startId === goalId) return [startId];

  const visited = new Uint8Array(cells.length);
  const parent = new Int32Array(cells.length).fill(-1);
  const queue: number[] = [startId];
  visited[startId] = 1;

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    const neighbors = cells[current].neighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const next = neighbors[i];
      if (visited[next]) continue;
      if (next !== goalId && !isPassable(next)) continue;

      visited[next] = 1;
      parent[next] = current;

      if (next === goalId) {
        const path: number[] = [];
        let node = goalId;
        while (node !== -1) {
          path.push(node);
          node = parent[node];
        }
        path.reverse();
        return path;
      }

      queue.push(next);
    }
  }

  return null;
}

/**
 * Finds the connected component of tiles containing `startId` for which `predicate` holds.
 */
export function findConnectedCluster(
  cells: readonly TileCell[],
  startId: number,
  predicate: (tileId: number) => boolean,
): number[] {
  if (!predicate(startId)) return [];

  const visited = new Uint8Array(cells.length);
  const cluster: number[] = [startId];
  visited[startId] = 1;

  let head = 0;
  while (head < cluster.length) {
    const current = cluster[head++];
    const neighbors = cells[current].neighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const next = neighbors[i];
      if (visited[next]) continue;
      if (!predicate(next)) continue;
      visited[next] = 1;
      cluster.push(next);
    }
  }

  return cluster;
}

/**
 * Returns a map of tileId -> step distance for all tiles within `maxSteps` hops of `startId`.
 */
export function getTilesWithinSteps(
  cells: readonly TileCell[],
  startId: number,
  maxSteps: number,
): Map<number, number> {
  const distances = new Map<number, number>();
  distances.set(startId, 0);
  if (maxSteps <= 0) return distances;

  const queue: number[] = [startId];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    const dist = distances.get(current)!;
    if (dist >= maxSteps) continue;

    const neighbors = cells[current].neighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const next = neighbors[i];
      if (!distances.has(next)) {
        distances.set(next, dist + 1);
        queue.push(next);
      }
    }
  }

  return distances;
}
