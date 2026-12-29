import { mulberry32 } from '../math/geodesic';
import { getTilesWithinSteps } from '../math/spherical';
import type { ArchetypeMeta, BiomeType, PlanetArchetype, TileCell } from './types';

export interface StarterTilePlacement {
  readonly tileId: number;
  readonly biome: BiomeType;
}

export const ARCHETYPES: readonly ArchetypeMeta[] = [
  {
    id: 'archipelago',
    name: 'Archipelago',
    tagline: 'Lagoons & Sunlit Islets',
    description:
      'Turquoise lagoons and lush coastal islets poised for Harbors, Deep Reefs, and Coral Sanctuaries.',
    accentColor: '#38bdf8',
    icon: '🏝️',
  },
  {
    id: 'alpine_fjords',
    name: 'Alpine Fjords',
    tagline: 'Glacial Peaks & Pine Valleys',
    description:
      'Dramatic mountain spines carving into icy fjords with fertile valleys and polar summits.',
    accentColor: '#93c5fd',
    icon: '🏔️',
  },
  {
    id: 'sunlit_oasis',
    name: 'Sunlit Oasis',
    tagline: 'Golden Dunes & Central Spring',
    description:
      'Equatorial desert dunes ringing a primeval spring, ready to bloom into Emerald Oases.',
    accentColor: '#fbbf24',
    icon: '🏜️',
  },
  {
    id: 'volcanic_caldera',
    name: 'Volcanic Caldera',
    tagline: 'Geothermal Ring & Ash Meadows',
    description:
      'Glowing volcanic vents warming fertile ash meadows along a rugged oceanic rim.',
    accentColor: '#fb7185',
    icon: '🌋',
  },
  {
    id: 'daily',
    name: 'Daily Planet',
    tagline: 'Shared Global Seed',
    description:
      'A deterministic planet refreshed every UTC day so every voyager charts the exact same world.',
    accentColor: '#c084fc',
    icon: '✨',
    isDaily: true,
  },
] as const;

export function getArchetypeMeta(id: PlanetArchetype): ArchetypeMeta {
  return ARCHETYPES.find((a) => a.id === id) ?? ARCHETYPES[0];
}

/**
 * Returns the UTC calendar date key in `YYYY-MM-DD` format.
 */
export function getDailyDateKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Deterministic 32-bit FNV-1a hash of the UTC date string for the Daily Planet.
 */
export function getDailySeed(date: Date = new Date()): { seed: number; dateKey: string } {
  const dateKey = getDailyDateKey(date);
  const input = `orbita-v2-daily-${dateKey}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return { seed: hash === 0 ? 1 : hash, dateKey };
}

function pickAnchorTile(
  cells: readonly TileCell[],
  rng: () => number,
  predicate: (cell: TileCell) => boolean,
): TileCell {
  const matching = cells.filter((c) => !c.isPentagon && predicate(c));
  const pool = matching.length > 0 ? matching : cells.filter((c) => !c.isPentagon);
  return pool[Math.floor(rng() * pool.length)];
}

function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

/**
 * Generates 14–18 natural primeval starter tiles tailored to the chosen PlanetArchetype.
 * Leaves Pentagon Ley Shrines dormant (empty) so players can awaken them strategically.
 */
export function generateStarterTerrain(
  cells: readonly TileCell[],
  archetype: PlanetArchetype,
  seed: number,
): StarterTilePlacement[] {
  const rng = mulberry32((seed ^ 0x517cc1b7) >>> 0);

  // Resolve Daily archetype into one of the four geological templates deterministically
  const baseArchetypes: readonly Exclude<PlanetArchetype, 'daily'>[] = [
    'archipelago',
    'alpine_fjords',
    'sunlit_oasis',
    'volcanic_caldera',
  ];
  const resolved: Exclude<PlanetArchetype, 'daily'> =
    archetype === 'daily'
      ? baseArchetypes[Math.floor(rng() * baseArchetypes.length)]
      : archetype;

  const placements = new Map<number, BiomeType>();

  const setTile = (tileId: number, biome: BiomeType): boolean => {
    const cell = cells[tileId];
    if (!cell || cell.isPentagon || placements.has(tileId)) return false;
    placements.set(tileId, biome);
    return true;
  };

  const getRingTiles = (anchorId: number, maxSteps: number): Map<number, number[]> => {
    const dists = getTilesWithinSteps(cells, anchorId, maxSteps);
    const byRing = new Map<number, number[]>();
    for (const [id, d] of dists.entries()) {
      if (cells[id].isPentagon) continue;
      const arr = byRing.get(d) ?? [];
      arr.push(id);
      byRing.set(d, arr);
    }
    for (const arr of byRing.values()) {
      shuffleInPlace(arr, rng);
    }
    return byRing;
  };

  if (resolved === 'archipelago') {
    const anchor = pickAnchorTile(cells, rng, (c) => c.latitude < 0.52);
    const rings = getRingTiles(anchor.id, 3);
    const ring1 = rings.get(1) ?? [];
    const ring2 = rings.get(2) ?? [];
    const ring3 = rings.get(3) ?? [];

    // Central turquoise lagoon
    setTile(anchor.id, 'ocean');
    for (const id of ring1.slice(0, 4)) setTile(id, 'ocean');

    // Coastal sandy/lush islets around the lagoon
    const coast1 = ring1.slice(4);
    if (coast1[0] !== undefined) setTile(coast1[0], 'meadow');
    if (coast1[1] !== undefined) setTile(coast1[1], 'forest');

    const islandPlan: BiomeType[] = [
      'ocean',
      'ocean',
      'meadow',
      'meadow',
      'forest',
      'forest',
      'desert',
      'sanctuary',
      'mountain',
    ];
    let idx = 0;
    for (const id of [...ring2, ...ring3]) {
      if (idx >= islandPlan.length) break;
      if (setTile(id, islandPlan[idx])) idx++;
    }
  } else if (resolved === 'alpine_fjords') {
    const anchor = pickAnchorTile(cells, rng, (c) => c.latitude >= 0.45 && c.latitude <= 0.85);
    const rings = getRingTiles(anchor.id, 3);
    const ring1 = rings.get(1) ?? [];
    const ring2 = rings.get(2) ?? [];
    const ring3 = rings.get(3) ?? [];

    // Dramatic mountain spine
    setTile(anchor.id, 'mountain');
    for (const id of ring1.slice(0, 3)) setTile(id, 'mountain');
    for (const id of ring1.slice(3, 5)) setTile(id, 'forest');
    if (ring1[5] !== undefined) setTile(ring1[5], 'ocean');

    const fjordPlan: BiomeType[] = [
      'mountain',
      'ocean',
      'ocean',
      'ocean',
      'forest',
      'forest',
      'meadow',
      'meadow',
      'sanctuary',
    ];
    let idx = 0;
    for (const id of [...ring2, ...ring3]) {
      if (idx >= fjordPlan.length) break;
      if (setTile(id, fjordPlan[idx])) idx++;
    }
  } else if (resolved === 'sunlit_oasis') {
    const anchor = pickAnchorTile(cells, rng, (c) => c.climateZone === 'equatorial');
    const rings = getRingTiles(anchor.id, 3);
    const ring1 = rings.get(1) ?? [];
    const ring2 = rings.get(2) ?? [];
    const ring3 = rings.get(3) ?? [];

    // Central spring surrounded by golden dunes & groves
    setTile(anchor.id, 'ocean');
    if (ring1[0] !== undefined) setTile(ring1[0], 'ocean');
    if (ring1[1] !== undefined) setTile(ring1[1], 'desert');
    if (ring1[2] !== undefined) setTile(ring1[2], 'desert');
    if (ring1[3] !== undefined) setTile(ring1[3], 'meadow');
    if (ring1[4] !== undefined) setTile(ring1[4], 'desert');
    if (ring1[5] !== undefined) setTile(ring1[5], 'mountain');

    const oasisPlan: BiomeType[] = [
      'desert',
      'desert',
      'desert',
      'meadow',
      'meadow',
      'forest',
      'sanctuary',
      'ocean',
      'mountain',
    ];
    let idx = 0;
    for (const id of [...ring2, ...ring3]) {
      if (idx >= oasisPlan.length) break;
      if (setTile(id, oasisPlan[idx])) idx++;
    }
  } else {
    // volcanic_caldera
    const anchor = pickAnchorTile(cells, rng, (c) => c.latitude < 0.58);
    const rings = getRingTiles(anchor.id, 3);
    const ring1 = rings.get(1) ?? [];
    const ring2 = rings.get(2) ?? [];
    const ring3 = rings.get(3) ?? [];

    // Geothermal volcano core + caldera ocean & fertile ash meadows
    setTile(anchor.id, 'volcano');
    if (ring1[0] !== undefined) setTile(ring1[0], 'ocean');
    if (ring1[1] !== undefined) setTile(ring1[1], 'ocean');
    if (ring1[2] !== undefined) setTile(ring1[2], 'meadow');
    if (ring1[3] !== undefined) setTile(ring1[3], 'meadow');
    if (ring1[4] !== undefined) setTile(ring1[4], 'forest');
    if (ring1[5] !== undefined) setTile(ring1[5], 'mountain');

    const calderaPlan: BiomeType[] = [
      'volcano',
      'ocean',
      'ocean',
      'meadow',
      'forest',
      'forest',
      'desert',
      'mountain',
      'sanctuary',
    ];
    let idx = 0;
    for (const id of [...ring2, ...ring3]) {
      if (idx >= calderaPlan.length) break;
      if (setTile(id, calderaPlan[idx])) idx++;
    }
  }

  // Guarantee count is within 14..18 tiles even near pentagon clusters
  if (placements.size < 14) {
    const fallbackBiomes: BiomeType[] = ['meadow', 'ocean', 'forest', 'mountain'];
    for (let i = 0; i < cells.length && placements.size < 15; i++) {
      if (!cells[i].isPentagon && !placements.has(i)) {
        setTile(i, fallbackBiomes[placements.size % fallbackBiomes.length]);
      }
    }
  }

  return Array.from(placements.entries())
    .slice(0, 18)
    .map(([tileId, biome]) => ({ tileId, biome }));
}
