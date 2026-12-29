import { findConnectedCluster } from '../math/spherical';
import type {
  BiomeType,
  EvolutionState,
  EvolutionTrigger,
  PlacementPreview,
  SynergyReason,
  TileCell,
  TileState,
} from './types';

export const BIOME_LABELS: Readonly<Record<BiomeType, string>> = {
  ocean: 'Ocean',
  meadow: 'Meadow',
  forest: 'Forest',
  mountain: 'Mountain',
  desert: 'Desert',
  village: 'Village',
  windmill: 'Windmill',
  observatory: 'Observatory',
};

export const EVOLUTION_LABELS: Readonly<Record<EvolutionState, string>> = {
  none: 'Standard',
  deep_reef: 'Deep Reef',
  wildflower_valley: 'Wildflower Valley',
  golden_wheat: 'Golden Wheat',
  ancient_canopy: 'Ancient Canopy',
  snow_peak: 'Snow-Capped Peak',
  glacial_spring: 'Glacial Spring',
  emerald_oasis: 'Emerald Oasis',
  prosperous_hamlet: 'Prosperous Hamlet',
  harbor: 'Harbor',
  stargazer_spire: 'Stargazer Spire',
};

const BASE_POINTS: Readonly<Record<BiomeType, number>> = {
  ocean: 10,
  meadow: 10,
  forest: 10,
  mountain: 10,
  desert: 10,
  village: 12,
  windmill: 12,
  observatory: 15,
};

const ADJACENCY_POINTS: Readonly<Record<BiomeType, Partial<Record<BiomeType, number>>>> = {
  ocean: { ocean: 4, village: 8, desert: 6, meadow: 5, mountain: 4 },
  meadow: { meadow: 5, windmill: 10, village: 8, ocean: 6, forest: 6, mountain: 5 },
  forest: { forest: 8, mountain: 6, meadow: 6, village: 5, ocean: 4 },
  mountain: { mountain: 8, forest: 6, observatory: 8, ocean: 5, meadow: 5 },
  desert: { desert: 4, ocean: 12, mountain: 5, village: 3 },
  village: { meadow: 10, windmill: 12, ocean: 8, forest: 6, village: 6 },
  windmill: { meadow: 12, village: 12, mountain: 6 },
  observatory: { mountain: 14, forest: 6, village: 6, ocean: 4 },
};

const EVOLUTION_TRIGGER_BONUS = 15;

function computePrimaryEvolution(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  tileId: number,
): EvolutionState {
  const tile = tiles[tileId];
  const cell = cells[tileId];
  const biome = tile.biome;
  if (!biome) return 'none';

  const neighbors = cell.neighbors;

  switch (biome) {
    case 'ocean': {
      let oceanNeighbors = 0;
      for (const nbId of neighbors) {
        if (tiles[nbId].biome === 'ocean') oceanNeighbors++;
      }
      return oceanNeighbors >= 4 ? 'deep_reef' : 'none';
    }

    case 'forest': {
      const cluster = findConnectedCluster(cells, tileId, (id) => tiles[id].biome === 'forest');
      return cluster.length >= 3 ? 'ancient_canopy' : 'none';
    }

    case 'mountain': {
      if (cell.climateZone === 'polar') return 'snow_peak';
      const cluster = findConnectedCluster(cells, tileId, (id) => tiles[id].biome === 'mountain');
      if (cluster.length >= 3) return 'snow_peak';

      for (const nbId of neighbors) {
        const nbBiome = tiles[nbId].biome;
        if (nbBiome === 'ocean' || nbBiome === 'meadow') {
          return 'glacial_spring';
        }
      }
      return 'none';
    }

    case 'observatory': {
      if (cell.isPentagon) return 'stargazer_spire';
      for (const nbId of neighbors) {
        if (tiles[nbId].biome === 'mountain') return 'stargazer_spire';
      }
      return 'none';
    }

    default:
      return 'none';
  }
}

function computeSecondaryEvolution(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  primaryEvos: readonly EvolutionState[],
  tileId: number,
): EvolutionState {
  const tile = tiles[tileId];
  const cell = cells[tileId];
  const biome = tile.biome;
  if (!biome) return 'none';

  const neighbors = cell.neighbors;
  const hasWaterSource = (): boolean => {
    for (const nbId of neighbors) {
      if (tiles[nbId].biome === 'ocean') return true;
      if (tiles[nbId].biome === 'mountain' && primaryEvos[nbId] === 'glacial_spring') return true;
    }
    return false;
  };

  switch (biome) {
    case 'meadow': {
      for (const nbId of neighbors) {
        if (tiles[nbId].biome === 'windmill') return 'golden_wheat';
      }
      if (hasWaterSource()) return 'wildflower_valley';
      return 'none';
    }

    case 'desert': {
      return hasWaterSource() ? 'emerald_oasis' : 'none';
    }

    case 'village': {
      let oceanCount = 0;
      let hasWindmill = false;
      let hasMeadow = false;
      for (const nbId of neighbors) {
        const nbBiome = tiles[nbId].biome;
        if (nbBiome === 'ocean') oceanCount++;
        else if (nbBiome === 'windmill') hasWindmill = true;
        else if (nbBiome === 'meadow') hasMeadow = true;
      }
      if (oceanCount >= 2) return 'harbor';
      if (hasWindmill && hasMeadow) return 'prosperous_hamlet';
      return 'none';
    }

    default:
      return primaryEvos[tileId];
  }
}

/**
 * Computes the EvolutionState for every tile in two passes so primary evolutions
 * (like Glacial Spring) immediately irrigate adjacent Meadows and Deserts.
 */
export function computeAllEvolutions(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
): EvolutionState[] {
  const primary: EvolutionState[] = new Array(tiles.length);
  for (let i = 0; i < tiles.length; i++) {
    primary[i] = computePrimaryEvolution(cells, tiles, i);
  }

  const finalEvos: EvolutionState[] = new Array(tiles.length);
  for (let i = 0; i < tiles.length; i++) {
    finalEvos[i] = computeSecondaryEvolution(cells, tiles, primary, i);
  }

  return finalEvos;
}

/**
 * Updates `tile.evolution` in-place on all tiles and returns the list of tiles
 * whose evolution changed to a non-'none' state.
 */
export function recalculateEvolutions(
  cells: readonly TileCell[],
  tiles: TileState[],
): EvolutionTrigger[] {
  const nextEvos = computeAllEvolutions(cells, tiles);
  const triggers: EvolutionTrigger[] = [];

  for (let i = 0; i < tiles.length; i++) {
    const prev = tiles[i].evolution;
    const next = nextEvos[i];
    if (prev !== next) {
      tiles[i].evolution = next;
      if (next !== 'none') {
        triggers.push({
          tileId: i,
          from: prev,
          to: next,
          label: EVOLUTION_LABELS[next],
        });
      }
    }
  }

  return triggers;
}

/**
 * Pure preview calculation for placing `biome` (or erasing if `biome === null`) on `tileId`.
 * Does not mutate `tiles`.
 */
export function previewPlacement(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  tileId: number,
  biome: BiomeType | null,
  allowOverwrite = false,
): PlacementPreview {
  const cell = cells[tileId];
  const target = tiles[tileId];

  if (!cell || !target) {
    return {
      tileId,
      biome,
      valid: false,
      basePoints: 0,
      synergyPoints: 0,
      leyMultiplier: 1,
      totalPoints: 0,
      reasons: [],
      triggeredEvolutions: [],
    };
  }

  // Eraser preview (Sandbox)
  if (biome === null) {
    return {
      tileId,
      biome: null,
      valid: target.biome !== null,
      basePoints: 0,
      synergyPoints: 0,
      leyMultiplier: 1,
      totalPoints: 0,
      reasons: target.biome !== null ? [{ label: 'Terraform Clear', points: 0 }] : [],
      triggeredEvolutions: [],
    };
  }

  if (target.biome !== null && !allowOverwrite) {
    return {
      tileId,
      biome,
      valid: false,
      basePoints: 0,
      synergyPoints: 0,
      leyMultiplier: 1,
      totalPoints: 0,
      reasons: [],
      triggeredEvolutions: [],
    };
  }

  const basePoints = BASE_POINTS[biome];
  const reasons: SynergyReason[] = [{ label: BIOME_LABELS[biome], points: basePoints }];
  let synergyPoints = 0;

  // Adjacency scoring grouped by neighbor biome for clean tooltip display
  const adjTable = ADJACENCY_POINTS[biome];
  const neighborTotals = new Map<BiomeType, number>();

  for (const nbId of cell.neighbors) {
    const nb = tiles[nbId];
    if (!nb.biome) continue;
    let pts = adjTable[nb.biome] ?? 0;
    // Extra bonus when placing Desert next to a Glacial Spring
    if (biome === 'desert' && nb.biome === 'mountain' && nb.evolution === 'glacial_spring') {
      pts += 8;
    }
    if (pts > 0) {
      neighborTotals.set(nb.biome, (neighborTotals.get(nb.biome) ?? 0) + pts);
      synergyPoints += pts;
    }
  }

  for (const [nbBiome, pts] of neighborTotals.entries()) {
    reasons.push({ label: `Near ${BIOME_LABELS[nbBiome]}`, points: pts });
  }

  // Simulate placement on a shallow copy to detect triggered evolutions
  const simTiles: TileState[] = tiles.map((t) =>
    t.id === tileId ? { ...t, biome } : t,
  );
  const nextEvos = computeAllEvolutions(cells, simTiles);
  const triggeredEvolutions: EvolutionTrigger[] = [];

  for (let i = 0; i < tiles.length; i++) {
    const prev = i === tileId ? 'none' : tiles[i].evolution;
    const next = nextEvos[i];
    if (next !== 'none' && next !== prev) {
      const label = EVOLUTION_LABELS[next];
      triggeredEvolutions.push({
        tileId: i,
        from: prev,
        to: next,
        label,
      });
      synergyPoints += EVOLUTION_TRIGGER_BONUS;
      reasons.push({
        label: i === tileId ? `Evolves: ${label}` : `Upgrades: ${label}`,
        points: EVOLUTION_TRIGGER_BONUS,
      });
    }
  }

  const leyMultiplier = cell.isPentagon ? 2 : 1;
  if (cell.isPentagon) {
    reasons.push({ label: 'Ley Node Resonance', points: basePoints + synergyPoints });
  }

  const totalPoints = (basePoints + synergyPoints) * leyMultiplier;

  return {
    tileId,
    biome,
    valid: true,
    basePoints,
    synergyPoints,
    leyMultiplier,
    totalPoints,
    reasons,
    triggeredEvolutions,
  };
}
