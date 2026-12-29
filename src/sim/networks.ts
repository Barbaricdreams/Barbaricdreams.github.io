import { findConnectedCluster, findTilePath } from '../math/spherical';
import type {
  GreatLandmark,
  GreatLandmarkBiome,
  LeyLine,
  TileCell,
  TileState,
  TradeRoute,
} from './types';

interface CandidateEdge {
  from: number;
  to: number;
  path: number[];
  length: number;
}

/**
 * Kruskal minimum spanning forest over candidate shortest paths so connected networks
 * render clean, non-redundant arcs without overlapping duplicates.
 */
function selectSpanningEdges(nodes: readonly number[], edges: CandidateEdge[]): CandidateEdge[] {
  if (edges.length === 0) return [];
  const sorted = [...edges].sort(
    (a, b) => a.length - b.length || a.from - b.from || a.to - b.to,
  );

  const parent = new Map<number, number>();
  for (const n of nodes) parent.set(n, n);

  const find = (x: number): number => {
    let cur = x;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    let node = x;
    while (parent.get(node) !== cur) {
      const next = parent.get(node)!;
      parent.set(node, cur);
      node = next;
    }
    return cur;
  };

  const selected: CandidateEdge[] = [];
  for (const edge of sorted) {
    const ra = find(edge.from);
    const rb = find(edge.to);
    if (ra !== rb) {
      parent.set(ra, rb);
      selected.push(edge);
    }
  }
  return selected;
}

/**
 * Computes active Sea Trade Routes connecting 2+ Harbors across contiguous Ocean tiles.
 */
export function computeTradeRoutes(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
): TradeRoute[] {
  const harbors: number[] = [];
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].evolution === 'harbor') {
      harbors.push(i);
    }
  }
  if (harbors.length < 2) return [];

  const isOcean = (id: number): boolean => tiles[id].biome === 'ocean';
  const candidates: CandidateEdge[] = [];

  for (let i = 0; i < harbors.length; i++) {
    for (let j = i + 1; j < harbors.length; j++) {
      const from = harbors[i];
      const to = harbors[j];
      const path = findTilePath(cells, from, to, isOcean);
      if (path && path.length >= 2) {
        candidates.push({ from, to, path, length: path.length - 1 });
      }
    }
  }

  return selectSpanningEdges(harbors, candidates).map((edge) => ({
    id: `trade_${edge.from}_${edge.to}`,
    fromTileId: edge.from,
    toTileId: edge.to,
    tileIds: edge.path,
    length: edge.length,
  }));
}

/**
 * Computes active Planetary Ley Lines linking 2+ occupied Pentagon Ley Nodes via
 * Sanctuaries, Observatories, or any Evolved tile.
 */
export function computeLeyLines(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
): LeyLine[] {
  const occupiedPentagons: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].isPentagon && tiles[i].biome !== null) {
      occupiedPentagons.push(i);
    }
  }
  if (occupiedPentagons.length < 2) return [];

  const isLeyConduit = (id: number): boolean => {
    const t = tiles[id];
    if (!t || t.biome === null) return false;
    return (
      t.biome === 'sanctuary' ||
      t.biome === 'observatory' ||
      t.evolution !== 'none'
    );
  };

  const candidates: CandidateEdge[] = [];
  for (let i = 0; i < occupiedPentagons.length; i++) {
    for (let j = i + 1; j < occupiedPentagons.length; j++) {
      const from = occupiedPentagons[i];
      const to = occupiedPentagons[j];
      const path = findTilePath(cells, from, to, isLeyConduit);
      if (path && path.length >= 2) {
        candidates.push({ from, to, path, length: path.length - 1 });
      }
    }
  }

  return selectSpanningEdges(occupiedPentagons, candidates).map((edge) => ({
    id: `ley_${edge.from}_${edge.to}`,
    fromTileId: edge.from,
    toTileId: edge.to,
    tileIds: edge.path,
    length: edge.length,
  }));
}

const LANDMARK_NAMES: Readonly<Record<GreatLandmarkBiome, string>> = {
  forest: 'Great Forest',
  mountain: 'Great Mountain Range',
  ocean: 'Great Ocean',
};

const LANDMARK_BIOMES: readonly GreatLandmarkBiome[] = ['forest', 'mountain', 'ocean'];
const LANDMARK_MIN_SIZE = 5;

/**
 * Detects 5+ contiguous clusters of Forest, Mountain, or Ocean as Great Biome Landmarks.
 */
export function computeGreatLandmarks(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
): GreatLandmark[] {
  const visited = new Uint8Array(tiles.length);
  const landmarks: GreatLandmark[] = [];

  for (let i = 0; i < tiles.length; i++) {
    if (visited[i]) continue;
    const biome = tiles[i].biome;
    if (!biome || !(LANDMARK_BIOMES as readonly string[]).includes(biome)) continue;

    const cluster = findConnectedCluster(cells, i, (id) => tiles[id].biome === biome);
    for (const id of cluster) visited[id] = 1;

    if (cluster.length >= LANDMARK_MIN_SIZE) {
      const sorted = [...cluster].sort((a, b) => a - b);
      const lb = biome as GreatLandmarkBiome;
      landmarks.push({
        id: `landmark_${lb}_${sorted[0]}`,
        biome: lb,
        name: LANDMARK_NAMES[lb],
        tileIds: sorted,
        size: sorted.length,
      });
    }
  }

  return landmarks;
}

/**
 * Returns the maximum number of connected endpoints in any single component of a network
 * (e.g., 3 connected Harbors in a Sea Trade Network, or 3 connected Pentagons in a Ley Constellation).
 */
export function getLargestConnectedEndpointCount(
  edges: readonly { readonly fromTileId: number; readonly toTileId: number }[],
): number {
  if (edges.length === 0) return 0;

  const adj = new Map<number, number[]>();
  for (const e of edges) {
    const a = adj.get(e.fromTileId) ?? [];
    a.push(e.toTileId);
    adj.set(e.fromTileId, a);

    const b = adj.get(e.toTileId) ?? [];
    b.push(e.fromTileId);
    adj.set(e.toTileId, b);
  }

  const visited = new Set<number>();
  let maxSize = 0;

  for (const node of adj.keys()) {
    if (visited.has(node)) continue;
    const queue = [node];
    visited.add(node);
    let size = 0;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      size++;
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    if (size > maxSize) maxSize = size;
  }

  return maxSize;
}
