import { findConnectedCluster, getTilesWithinSteps } from '../math/spherical';
import { hasBlessing } from './blessings';
import {
  isEclipseBoostedBiome,
  isMonsoonBoostedBiome,
  STARFALL_BONUS_AETHER,
  STARFALL_BONUS_SCORE,
} from './events';
import type {
  ActiveWorldEvent,
  BiomeType,
  BlessingId,
  EvolutionRecipe,
  EvolutionState,
  EvolutionTrigger,
  PlacementPreview,
  ResourcePool,
  StarfallShard,
  SynergyLink,
  SynergyReason,
  TileCell,
  TileState,
} from './types';

export interface PreviewWorldContext {
  readonly activeWorldEvent?: ActiveWorldEvent | null;
  readonly starfallShards?: readonly StarfallShard[];
}

export const PERFECT_RING_BONUS_SCORE = 45;
export const PERFECT_RING_BONUS_TILES = 1;
export const PERFECT_RING_BONUS_AETHER = 2;

export const BIOME_LABELS: Readonly<Record<BiomeType, string>> = {
  ocean: 'Ocean',
  meadow: 'Meadow',
  forest: 'Forest',
  mountain: 'Mountain',
  desert: 'Desert',
  village: 'Village',
  windmill: 'Windmill',
  observatory: 'Observatory',
  volcano: 'Volcano',
  sanctuary: 'Sanctuary',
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
  caldera_lagoon: 'Caldera Lagoon',
  magma_spire: 'Magma Spire',
  coral_sanctuary: 'Coral Sanctuary',
  sky_temple: 'Sky Temple',
};

export const EVOLUTION_RECIPES: readonly EvolutionRecipe[] = [
  {
    id: 'deep_reef',
    name: 'Deep Reef',
    baseBiome: 'ocean',
    requirement: 'Surrounded by 4+ Ocean tiles',
    hint: 'Place 4+ Ocean tiles around an Ocean to form a Deep Reef.',
    bonusDescription: 'Spawns thriving marine life and boosts biodiversity.',
  },
  {
    id: 'wildflower_valley',
    name: 'Wildflower Valley',
    baseBiome: 'meadow',
    requirement: 'Adjacent to Ocean or Glacial Spring',
    hint: 'Place an Ocean or Glacial Spring beside a Meadow to bloom a Wildflower Valley.',
    bonusDescription: 'Blooming meadows brighten the landscape and boost Harmony.',
  },
  {
    id: 'golden_wheat',
    name: 'Golden Wheat',
    baseBiome: 'meadow',
    requirement: 'Adjacent to a Windmill',
    hint: 'Build a Windmill beside a Meadow to harvest Golden Wheat.',
    bonusDescription: 'Sustains growing populations and empowers nearby Villages.',
  },
  {
    id: 'ancient_canopy',
    name: 'Ancient Canopy',
    baseBiome: 'forest',
    requirement: 'Connected cluster of 3+ Forests',
    hint: 'Connect 3+ Forest tiles together to raise an Ancient Canopy.',
    bonusDescription: 'Shelters migratory bird flocks and raises biodiversity.',
  },
  {
    id: 'snow_peak',
    name: 'Snow-Capped Peak',
    baseBiome: 'mountain',
    requirement: 'Polar zone or 3+ connected Mountains',
    hint: 'Place a Mountain in the Polar zone or link 3+ Mountains for a Snow-Capped Peak.',
    bonusDescription: 'Towering alpine summits anchor polar and highland climate.',
  },
  {
    id: 'glacial_spring',
    name: 'Glacial Spring',
    baseBiome: 'mountain',
    requirement: 'Adjacent to Ocean or Meadow',
    hint: 'Place a Mountain beside an Ocean or Meadow to awaken a Glacial Spring.',
    bonusDescription: 'Cascading waterfalls irrigate adjacent Meadows and Deserts.',
  },
  {
    id: 'emerald_oasis',
    name: 'Emerald Oasis',
    baseBiome: 'desert',
    requirement: 'Adjacent to Ocean or Glacial Spring',
    hint: 'Bring Ocean or a Glacial Spring beside a Desert to bloom an Emerald Oasis.',
    bonusDescription: 'Transforms arid dunes into a lush life-giving jewel.',
  },
  {
    id: 'prosperous_hamlet',
    name: 'Prosperous Hamlet',
    baseBiome: 'village',
    requirement: 'Adjacent to both Windmill and Meadow',
    hint: 'Surround a Village with a Windmill and a Meadow for a Prosperous Hamlet.',
    bonusDescription: 'Thriving settlements dramatically expand planetary population.',
  },
  {
    id: 'harbor',
    name: 'Harbor',
    baseBiome: 'village',
    requirement: 'Adjacent to 2+ Ocean tiles',
    hint: 'Place a Village beside 2+ Ocean tiles to build a bustling Harbor.',
    bonusDescription: 'Launches sailboats and illuminates night waters with lighthouses.',
  },
  {
    id: 'stargazer_spire',
    name: 'Stargazer Spire',
    baseBiome: 'observatory',
    requirement: 'On a Pentagon Ley Node or beside a Mountain',
    hint: 'Build an Observatory on a Pentagon Ley Node or beside a Mountain.',
    bonusDescription: 'Channels starlight for major Harmony and score multipliers.',
  },
  {
    id: 'caldera_lagoon',
    name: 'Caldera Lagoon',
    baseBiome: 'volcano',
    requirement: 'Adjacent to 2+ Ocean tiles',
    hint: 'Surround a Volcano with 2+ Ocean tiles to cool a steam-ringed Caldera Lagoon.',
    bonusDescription: 'Geothermal turquoise lagoons warm and enrich nearby coasts.',
  },
  {
    id: 'magma_spire',
    name: 'Magma Spire',
    baseBiome: 'volcano',
    requirement: 'Placed on a Pentagon Ley Node',
    hint: 'Place a Volcano on a Pentagon Ley Node to awaken a towering Magma Spire.',
    bonusDescription: 'Radiates intense volcanic warmth and arcane resonance.',
  },
  {
    id: 'coral_sanctuary',
    name: 'Coral Sanctuary',
    baseBiome: 'sanctuary',
    requirement: 'Adjacent to an Ocean tile',
    hint: 'Place a Sanctuary beside an Ocean to awaken a Coral Sanctuary.',
    bonusDescription: 'Summons leaping dolphins and boosts planetary Harmony.',
  },
  {
    id: 'sky_temple',
    name: 'Sky Temple',
    baseBiome: 'sanctuary',
    requirement: 'Adjacent to an Observatory or Mountain',
    hint: 'Place a Sanctuary beside an Observatory or Mountain to raise a Sky Temple.',
    bonusDescription: 'Floats a glowing crystal ring above the world for immense Harmony.',
  },
] as const;

const BASE_POINTS: Readonly<Record<BiomeType, number>> = {
  ocean: 10,
  meadow: 10,
  forest: 10,
  mountain: 10,
  desert: 10,
  village: 12,
  windmill: 12,
  observatory: 15,
  volcano: 14,
  sanctuary: 15,
};

const ADJACENCY_POINTS: Readonly<Record<BiomeType, Partial<Record<BiomeType, number>>>> = {
  ocean: { ocean: 4, village: 8, desert: 6, meadow: 5, mountain: 4, volcano: 8, sanctuary: 10 },
  meadow: { meadow: 5, windmill: 10, village: 8, ocean: 6, forest: 6, mountain: 5, volcano: 15, sanctuary: 8 },
  forest: { forest: 8, mountain: 6, meadow: 6, village: 5, ocean: 4, sanctuary: 10 },
  mountain: { mountain: 8, forest: 6, observatory: 8, ocean: 5, meadow: 5, volcano: 8, sanctuary: 10 },
  desert: { desert: 4, ocean: 12, mountain: 5, village: 3, volcano: 6, sanctuary: 8 },
  village: { meadow: 10, windmill: 12, ocean: 8, forest: 6, village: 6, sanctuary: 10 },
  windmill: { meadow: 12, village: 12, mountain: 6, sanctuary: 6 },
  observatory: { mountain: 14, forest: 6, village: 6, ocean: 4, sanctuary: 14, volcano: 8 },
  volcano: { meadow: 15, ocean: 10, mountain: 8, desert: 6, sanctuary: 8 },
  sanctuary: { ocean: 12, forest: 10, mountain: 10, observatory: 14, meadow: 8, village: 8, volcano: 8, sanctuary: 10 },
};

const EVOLUTION_TRIGGER_BONUS = 15;

function isWaterLikeNeighbor(
  tile: TileState,
  blessings: readonly BlessingId[],
): boolean {
  if (tile.biome === 'ocean') return true;
  if (hasBlessing(blessings, 'sacred_waters') && tile.biome === 'sanctuary') return true;
  return false;
}

function hasWindmillInfluence(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  tileId: number,
  blessings: readonly BlessingId[],
): boolean {
  const maxSteps = hasBlessing(blessings, 'trade_winds') ? 2 : 1;
  const dists = getTilesWithinSteps(cells, tileId, maxSteps);
  for (const [id, d] of dists.entries()) {
    if (d > 0 && tiles[id].biome === 'windmill') return true;
  }
  return false;
}

function computePrimaryEvolution(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  tileId: number,
  blessings: readonly BlessingId[],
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
        if (isWaterLikeNeighbor(tiles[nbId], blessings)) oceanNeighbors++;
      }
      return oceanNeighbors >= 4 ? 'deep_reef' : 'none';
    }

    case 'forest': {
      const needed = hasBlessing(blessings, 'forest_heart') ? 2 : 3;
      const cluster = findConnectedCluster(cells, tileId, (id) => tiles[id].biome === 'forest');
      return cluster.length >= needed ? 'ancient_canopy' : 'none';
    }

    case 'mountain': {
      if (cell.climateZone === 'polar') return 'snow_peak';
      const snowNeeded = hasBlessing(blessings, 'alpine_heritage') ? 2 : 3;
      const cluster = findConnectedCluster(cells, tileId, (id) => tiles[id].biome === 'mountain');
      if (cluster.length >= snowNeeded) return 'snow_peak';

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

    case 'volcano': {
      if (cell.isPentagon) return 'magma_spire';
      let waterCount = 0;
      for (const nbId of neighbors) {
        if (isWaterLikeNeighbor(tiles[nbId], blessings)) waterCount++;
      }
      return waterCount >= 2 ? 'caldera_lagoon' : 'none';
    }

    case 'sanctuary': {
      for (const nbId of neighbors) {
        const nbBiome = tiles[nbId].biome;
        if (nbBiome === 'observatory' || nbBiome === 'mountain') {
          return 'sky_temple';
        }
      }
      for (const nbId of neighbors) {
        if (tiles[nbId].biome === 'ocean') {
          return 'coral_sanctuary';
        }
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
  blessings: readonly BlessingId[],
): EvolutionState {
  const tile = tiles[tileId];
  const cell = cells[tileId];
  const biome = tile.biome;
  if (!biome) return 'none';

  const neighbors = cell.neighbors;
  const raincallersGrace = hasBlessing(blessings, 'raincallers_grace');

  const hasWaterSource = (): boolean => {
    for (const nbId of neighbors) {
      if (isWaterLikeNeighbor(tiles[nbId], blessings)) return true;
      if (tiles[nbId].biome === 'mountain' && (raincallersGrace || primaryEvos[nbId] === 'glacial_spring')) {
        return true;
      }
    }
    return false;
  };

  switch (biome) {
    case 'meadow': {
      if (hasWindmillInfluence(cells, tiles, tileId, blessings)) return 'golden_wheat';
      if (hasWaterSource()) return 'wildflower_valley';
      return 'none';
    }

    case 'desert': {
      return hasWaterSource() ? 'emerald_oasis' : 'none';
    }

    case 'village': {
      let oceanCount = 0;
      let hasMeadow = false;
      for (const nbId of neighbors) {
        const nb = tiles[nbId];
        if (isWaterLikeNeighbor(nb, blessings)) oceanCount++;
        if (nb.biome === 'meadow') hasMeadow = true;
      }
      const harborThreshold = hasBlessing(blessings, 'archipelago_spirit') ? 1 : 2;
      if (oceanCount >= harborThreshold) return 'harbor';
      const hasWindmill = hasWindmillInfluence(cells, tiles, tileId, blessings);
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
  blessings: readonly BlessingId[] = [],
): EvolutionState[] {
  const primary: EvolutionState[] = new Array(tiles.length);
  for (let i = 0; i < tiles.length; i++) {
    primary[i] = computePrimaryEvolution(cells, tiles, i, blessings);
  }

  const finalEvos: EvolutionState[] = new Array(tiles.length);
  for (let i = 0; i < tiles.length; i++) {
    finalEvos[i] = computeSecondaryEvolution(cells, tiles, primary, i, blessings);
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
  blessings: readonly BlessingId[] = [],
): EvolutionTrigger[] {
  const nextEvos = computeAllEvolutions(cells, tiles, blessings);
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
 * Returns an actionable next-evolution hint for a tile, used in the Tile Inspector.
 */
export function getEvolutionHint(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  tileId: number,
  blessings: readonly BlessingId[] = [],
): string | null {
  const tile = tiles[tileId];
  const cell = cells[tileId];
  if (!tile || !cell || !tile.biome) return null;

  if (tile.evolution !== 'none') {
    // Allow hint if a mountain is glacial_spring and can still become snow_peak, or meadow wildflower -> golden_wheat
    if (tile.biome === 'meadow' && tile.evolution === 'wildflower_valley') {
      return 'Place a Windmill nearby to upgrade into Golden Wheat.';
    }
    return null;
  }

  switch (tile.biome) {
    case 'ocean': {
      const oceans = cell.neighbors.filter((nb) => isWaterLikeNeighbor(tiles[nb], blessings)).length;
      const rem = Math.max(1, 4 - oceans);
      return `Add ${rem} more adjacent Ocean${rem > 1 ? 's' : ''} to evolve into a Deep Reef.`;
    }
    case 'meadow':
      return 'Place a Windmill nearby for Golden Wheat, or Ocean / Glacial Spring for Wildflower Valley.';
    case 'forest': {
      const needed = hasBlessing(blessings, 'forest_heart') ? 2 : 3;
      const size = findConnectedCluster(cells, tileId, (id) => tiles[id].biome === 'forest').length;
      const rem = Math.max(1, needed - size);
      return `Connect ${rem} more Forest tile${rem > 1 ? 's' : ''} to grow an Ancient Canopy.`;
    }
    case 'mountain': {
      const needed = hasBlessing(blessings, 'alpine_heritage') ? 2 : 3;
      return `Link ${needed} Mountains for a Snow-Capped Peak, or add Ocean/Meadow for a Glacial Spring.`;
    }
    case 'desert':
      return hasBlessing(blessings, 'raincallers_grace')
        ? 'Place an Ocean or Mountain beside this Desert to bloom an Emerald Oasis.'
        : 'Place an Ocean or Glacial Spring beside this Desert to bloom an Emerald Oasis.';
    case 'village': {
      const harborNeed = hasBlessing(blessings, 'archipelago_spirit') ? 1 : 2;
      return `Add ${harborNeed} Ocean${harborNeed > 1 ? 's' : ''} for a Harbor, or Windmill + Meadow for a Prosperous Hamlet.`;
    }
    case 'windmill':
      return 'Place beside Meadows & Villages to evolve Golden Wheat and Prosperous Hamlets.';
    case 'observatory':
      return 'Place a Mountain beside this Observatory (or build on a Pentagon Ley Node) for a Stargazer Spire.';
    case 'volcano': {
      const oceans = cell.neighbors.filter((nb) => isWaterLikeNeighbor(tiles[nb], blessings)).length;
      const rem = Math.max(1, 2 - oceans);
      return `Add ${rem} more adjacent Ocean${rem > 1 ? 's' : ''} for a Caldera Lagoon (or build on a Pentagon for Magma Spire).`;
    }
    case 'sanctuary':
      return 'Place beside an Observatory or Mountain for a Sky Temple, or beside Ocean for a Coral Sanctuary.';
  }
}

/**
 * Computes the active synergy links radiating from an already-placed tile (for Tile Inspector).
 */
export function getTileSynergyLinks(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  tileId: number,
  blessings: readonly BlessingId[] = [],
): SynergyLink[] {
  const tile = tiles[tileId];
  const cell = cells[tileId];
  if (!tile || !cell || !tile.biome) return [];

  const links: SynergyLink[] = [];
  const adjTable = ADJACENCY_POINTS[tile.biome];

  for (const nbId of cell.neighbors) {
    const nb = tiles[nbId];
    if (!nb.biome) continue;
    const pts = adjTable[nb.biome] ?? 0;
    if (pts > 0) {
      links.push({
        fromTileId: tileId,
        toTileId: nbId,
        points: pts,
        kind: cell.isPentagon ? 'ley' : tile.evolution !== 'none' ? 'evolution' : 'synergy',
        label: BIOME_LABELS[nb.biome],
      });
    }
  }

  if (hasBlessing(blessings, 'trade_winds')) {
    const dists = getTilesWithinSteps(cells, tileId, 2);
    for (const [otherId, dist] of dists.entries()) {
      if (dist !== 2) continue;
      const other = tiles[otherId];
      if (!other.biome) continue;
      if (
        (tile.biome === 'windmill' && (other.biome === 'meadow' || other.biome === 'village')) ||
        ((tile.biome === 'meadow' || tile.biome === 'village') && other.biome === 'windmill')
      ) {
        links.push({
          fromTileId: tileId,
          toTileId: otherId,
          points: 8,
          kind: 'synergy',
          label: 'Trade Winds',
        });
      }
    }
  }

  return links;
}

const EMPTY_RESOURCES: ResourcePool = { vitality: 0, prosperity: 0, aether: 0 };

function isVolcanoCooled(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  evos: readonly EvolutionState[],
  volcanoId: number,
  blessings: readonly BlessingId[],
): boolean {
  const tile = tiles[volcanoId];
  if (tile && tile.rainBoost > 0.25) return true;
  for (const nbId of cells[volcanoId].neighbors) {
    const nb = tiles[nbId];
    if (isWaterLikeNeighbor(nb, blessings) || evos[nbId] === 'glacial_spring') {
      return true;
    }
  }
  return false;
}

function isVillageOvercrowded(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  evos: readonly EvolutionState[],
  villageId: number,
): boolean {
  if (tiles[villageId].biome !== 'village') return false;
  if (evos[villageId] === 'harbor') return false;

  let adjacentVillages = 0;
  let hasRelief = false;
  for (const nbId of cells[villageId].neighbors) {
    const nb = tiles[nbId];
    if (nb.biome === 'village') adjacentVillages++;
    if (nb.biome === 'meadow' || nb.biome === 'windmill' || evos[nbId] === 'harbor') {
      hasRelief = true;
    }
  }
  return adjacentVillages >= 3 && !hasRelief;
}

function computeResourceDelta(
  cell: TileCell,
  biome: BiomeType,
  triggeredEvolutions: readonly EvolutionTrigger[],
  perfectRingCount: number,
  starfallHarvested: boolean,
): ResourcePool {
  let vitality = 0;
  let prosperity = 0;
  let aether = 0;

  switch (biome) {
    case 'forest':
      vitality += 4;
      break;
    case 'meadow':
      vitality += 3;
      prosperity += 1;
      break;
    case 'sanctuary':
      vitality += 3;
      aether += 2;
      break;
    case 'ocean':
      vitality += 1;
      prosperity += 1;
      break;
    case 'village':
      prosperity += 4;
      break;
    case 'windmill':
      prosperity += 4;
      break;
    case 'observatory':
      aether += 2;
      break;
    case 'volcano':
      aether += 1;
      break;
    case 'mountain':
      vitality += 1;
      break;
    case 'desert':
      prosperity += 1;
      break;
  }

  if (cell.isPentagon) {
    aether += 2;
  }

  for (const evo of triggeredEvolutions) {
    aether += 1;
    switch (evo.to) {
      case 'emerald_oasis':
        vitality += 5;
        break;
      case 'ancient_canopy':
        vitality += 4;
        break;
      case 'wildflower_valley':
      case 'glacial_spring':
      case 'coral_sanctuary':
        vitality += 3;
        break;
      case 'harbor':
      case 'prosperous_hamlet':
        prosperity += 5;
        break;
      case 'golden_wheat':
        prosperity += 3;
        break;
      case 'stargazer_spire':
      case 'sky_temple':
      case 'magma_spire':
        aether += 1;
        break;
      default:
        break;
    }
  }

  if (perfectRingCount > 0) {
    aether += perfectRingCount * PERFECT_RING_BONUS_AETHER;
  }

  if (starfallHarvested) {
    aether += STARFALL_BONUS_AETHER;
  }

  return { vitality, prosperity, aether };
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
  blessings: readonly BlessingId[] = [],
  worldContext?: PreviewWorldContext,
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
      tensions: [],
      perfectRingTileIds: [],
      resourceDelta: EMPTY_RESOURCES,
      starfallHarvested: false,
      triggeredEvolutions: [],
      synergyLinks: [],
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
      tensions: [],
      perfectRingTileIds: [],
      resourceDelta: EMPTY_RESOURCES,
      starfallHarvested: false,
      triggeredEvolutions: [],
      synergyLinks: [],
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
      tensions: [],
      perfectRingTileIds: [],
      resourceDelta: EMPTY_RESOURCES,
      starfallHarvested: false,
      triggeredEvolutions: [],
      synergyLinks: [],
    };
  }

  const basePoints = BASE_POINTS[biome];
  const reasons: SynergyReason[] = [{ label: BIOME_LABELS[biome], points: basePoints }];
  const tensions: SynergyReason[] = [];
  let synergyPoints = 0;

  const linkMap = new Map<number, SynergyLink>();
  const linkRank: Record<SynergyLink['kind'], number> = {
    synergy: 1,
    evolution: 2,
    ley: 3,
    tension: 4,
  };
  const addLink = (toTileId: number, points: number, kind: SynergyLink['kind'], label?: string) => {
    const existing = linkMap.get(toTileId);
    if (!existing) {
      linkMap.set(toTileId, { fromTileId: tileId, toTileId, points, kind, label });
    } else {
      const nextKind = linkRank[kind] > linkRank[existing.kind] ? kind : existing.kind;
      linkMap.set(toTileId, {
        fromTileId: tileId,
        toTileId,
        points: existing.points + points,
        kind: nextKind,
        label: kind === 'tension' ? label ?? existing.label : label ?? existing.label,
      });
    }
  };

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

    // Sacred Waters blessing: Sanctuary <-> Water-dependent biomes bonus
    if (
      hasBlessing(blessings, 'sacred_waters') &&
      ((biome === 'sanctuary' && (nb.biome === 'village' || nb.biome === 'desert' || nb.biome === 'volcano' || nb.biome === 'ocean')) ||
        (nb.biome === 'sanctuary' && (biome === 'village' || biome === 'desert' || biome === 'volcano' || biome === 'ocean')))
    ) {
      pts += 12;
    }

    // Starlight Compass: Observatory gains +10 per adjacent evolved tile
    if (
      hasBlessing(blessings, 'starlight_compass') &&
      biome === 'observatory' &&
      nb.evolution !== 'none'
    ) {
      pts += 10;
    }

    if (pts > 0) {
      neighborTotals.set(nb.biome, (neighborTotals.get(nb.biome) ?? 0) + pts);
      synergyPoints += pts;
      addLink(nbId, pts, cell.isPentagon ? 'ley' : 'synergy', `Near ${BIOME_LABELS[nb.biome]}`);
    }
  }

  for (const [nbBiome, pts] of neighborTotals.entries()) {
    reasons.push({ label: `Near ${BIOME_LABELS[nbBiome]}`, points: pts });
  }

  // Trade Winds blessing: 2-step Windmill aura for Meadows & Villages
  if (hasBlessing(blessings, 'trade_winds')) {
    const dists = getTilesWithinSteps(cells, tileId, 2);
    let tradeBonus = 0;
    for (const [otherId, dist] of dists.entries()) {
      if (dist !== 2) continue;
      const other = tiles[otherId];
      if (!other.biome) continue;
      if (
        (biome === 'windmill' && (other.biome === 'meadow' || other.biome === 'village')) ||
        ((biome === 'meadow' || biome === 'village') && other.biome === 'windmill')
      ) {
        tradeBonus += 8;
        addLink(otherId, 8, 'synergy', 'Trade Winds');
      }
    }
    if (tradeBonus > 0) {
      synergyPoints += tradeBonus;
      reasons.push({ label: 'Trade Winds Aura', points: tradeBonus });
    }
  }

  // Geothermal Bloom blessing: Volcano adjacent to Desert
  if (hasBlessing(blessings, 'geothermal_bloom') && biome === 'volcano') {
    const adjacentDeserts = cell.neighbors.filter((nbId) => tiles[nbId].biome === 'desert');
    if (adjacentDeserts.length > 0) {
      const geoBonus = 25 * adjacentDeserts.length;
      synergyPoints += geoBonus;
      reasons.push({ label: 'Geothermal Bloom', points: geoBonus });
      for (const dId of adjacentDeserts) {
        addLink(dId, 25, 'evolution', 'Geothermal Bloom');
      }
    }
  }

  // Simulate placement on a shallow copy to detect triggered evolutions & post-placement tensions
  const simTiles: TileState[] = tiles.map((t) => {
    if (t.id === tileId) return { ...t, biome };
    if (
      hasBlessing(blessings, 'geothermal_bloom') &&
      biome === 'volcano' &&
      t.biome === 'desert' &&
      cell.neighbors.includes(t.id)
    ) {
      return { ...t, biome: 'meadow' };
    }
    return t;
  });

  const nextEvos = computeAllEvolutions(cells, simTiles, blessings);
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

      let evoBonus = EVOLUTION_TRIGGER_BONUS;
      if (next === 'harbor' && hasBlessing(blessings, 'archipelago_spirit')) {
        evoBonus += 20;
      } else if (next === 'snow_peak' && hasBlessing(blessings, 'alpine_heritage')) {
        evoBonus += 15;
      }

      synergyPoints += evoBonus;
      reasons.push({
        label: i === tileId ? `Evolves: ${label}` : `Upgrades: ${label}`,
        points: evoBonus,
      });

      if (i !== tileId) {
        addLink(i, evoBonus, 'evolution', label);
      } else {
        // Elevate existing neighbor links to evolution color when target tile itself evolves
        for (const [toId, existing] of linkMap.entries()) {
          if (existing.kind === 'synergy') {
            linkMap.set(toId, { ...existing, kind: 'evolution' });
          }
        }
      }
    }
  }

  // --- ORBITA 4.0 Spatial Tensions & Resolutions ---
  // 1. Volcanic Scorch (-10) vs Cooled Steam Fertility (+18)
  if (biome === 'volcano') {
    const cooled = isVolcanoCooled(cells, simTiles, nextEvos, tileId, blessings);
    let scorchCount = 0;
    let steamCount = 0;
    for (const nbId of cell.neighbors) {
      const nb = simTiles[nbId];
      if (nb.biome === 'village' || nb.biome === 'forest') {
        if (cooled) {
          steamCount++;
          addLink(nbId, 18, 'synergy', 'Steam Fertility');
        } else {
          scorchCount++;
          addLink(nbId, -10, 'tension', 'Volcanic Scorch');
        }
      }
    }
    if (steamCount > 0) {
      const pts = steamCount * 18;
      synergyPoints += pts;
      reasons.push({ label: 'Steam Fertility', points: pts });
    }
    if (scorchCount > 0) {
      const pen = scorchCount * -10;
      synergyPoints += pen;
      tensions.push({ label: 'Volcanic Scorch', points: pen });
      reasons.push({ label: 'Volcanic Scorch', points: pen });
    }
  } else if (biome === 'village' || biome === 'forest') {
    let scorchCount = 0;
    let steamCount = 0;
    for (const nbId of cell.neighbors) {
      if (simTiles[nbId].biome === 'volcano') {
        const cooled = isVolcanoCooled(cells, simTiles, nextEvos, nbId, blessings);
        if (cooled) {
          steamCount++;
          addLink(nbId, 18, 'synergy', 'Steam Fertility');
        } else {
          scorchCount++;
          addLink(nbId, -10, 'tension', 'Volcanic Scorch');
        }
      }
    }
    if (steamCount > 0) {
      const pts = steamCount * 18;
      synergyPoints += pts;
      reasons.push({ label: 'Steam Fertility', points: pts });
    }
    if (scorchCount > 0) {
      const pen = scorchCount * -10;
      synergyPoints += pen;
      tensions.push({ label: 'Volcanic Scorch', points: pen });
      reasons.push({ label: 'Volcanic Scorch', points: pen });
    }
  }

  // 2. Village Overcrowding (-8 when surrounded by 3+ Villages without Meadow/Windmill/Harbor)
  if (biome === 'village') {
    let overcrowded = false;
    if (isVillageOvercrowded(cells, simTiles, nextEvos, tileId)) {
      overcrowded = true;
      for (const nbId of cell.neighbors) {
        if (simTiles[nbId].biome === 'village') {
          addLink(nbId, -8, 'tension', 'Village Overcrowding');
        }
      }
    } else {
      // Check if placing this village tips an adjacent village into overcrowding
      for (const nbId of cell.neighbors) {
        if (
          simTiles[nbId].biome === 'village' &&
          isVillageOvercrowded(cells, simTiles, nextEvos, nbId)
        ) {
          overcrowded = true;
          addLink(nbId, -8, 'tension', 'Village Overcrowding');
        }
      }
    }
    if (overcrowded) {
      synergyPoints -= 8;
      tensions.push({ label: 'Village Overcrowding', points: -8 });
      reasons.push({ label: 'Village Overcrowding', points: -8 });
    }
  }

  // 3. Desert Arid Heat (-5) vs Lush Border (+12 if Emerald Oasis)
  if (biome === 'desert') {
    const isOasis = nextEvos[tileId] === 'emerald_oasis';
    let dryCount = 0;
    let lushCount = 0;
    for (const nbId of cell.neighbors) {
      if (simTiles[nbId].biome === 'forest') {
        if (isOasis) {
          lushCount++;
          addLink(nbId, 12, 'synergy', 'Lush Border');
        } else {
          dryCount++;
          addLink(nbId, -5, 'tension', 'Arid Heat');
        }
      }
    }
    if (lushCount > 0) {
      const pts = lushCount * 12;
      synergyPoints += pts;
      reasons.push({ label: 'Lush Border', points: pts });
    }
    if (dryCount > 0) {
      const pen = dryCount * -5;
      synergyPoints += pen;
      tensions.push({ label: 'Arid Heat', points: pen });
      reasons.push({ label: 'Arid Heat', points: pen });
    }
  } else if (biome === 'forest') {
    let dryCount = 0;
    let lushCount = 0;
    for (const nbId of cell.neighbors) {
      if (simTiles[nbId].biome === 'desert') {
        if (nextEvos[nbId] === 'emerald_oasis') {
          lushCount++;
          addLink(nbId, 12, 'synergy', 'Lush Border');
        } else {
          dryCount++;
          addLink(nbId, -5, 'tension', 'Arid Heat');
        }
      }
    }
    if (lushCount > 0) {
      const pts = lushCount * 12;
      synergyPoints += pts;
      reasons.push({ label: 'Lush Border', points: pts });
    }
    if (dryCount > 0) {
      const pen = dryCount * -5;
      synergyPoints += pen;
      tensions.push({ label: 'Arid Heat', points: pen });
      reasons.push({ label: 'Arid Heat', points: pen });
    }
  }

  // 4. Desert Clear Skies (+10 next to Observatory)
  if (biome === 'desert' || biome === 'observatory') {
    const partnerBiome: BiomeType = biome === 'desert' ? 'observatory' : 'desert';
    let clearSkiesCount = 0;
    for (const nbId of cell.neighbors) {
      if (simTiles[nbId].biome === partnerBiome) {
        clearSkiesCount++;
        addLink(nbId, 10, 'synergy', 'Clear Skies');
      }
    }
    if (clearSkiesCount > 0) {
      const pts = clearSkiesCount * 10;
      synergyPoints += pts;
      reasons.push({ label: 'Clear Skies', points: pts });
    }
  }

  // --- Perfect Ring Fit Detection (Zero tensions + completes all 5/6 neighbors of any occupied tile) ---
  const perfectRingTileIds: number[] = [];
  if (tensions.length === 0 && target.biome === null) {
    // Check if tileId itself now has all neighbors filled
    if (cell.neighbors.every((nbId) => simTiles[nbId].biome !== null)) {
      perfectRingTileIds.push(tileId);
    }
    // Check if any occupied neighbor just had its final open ring slot filled by tileId
    for (const nbId of cell.neighbors) {
      if (tiles[nbId].biome === null) continue;
      if (cells[nbId].neighbors.every((n2) => simTiles[n2].biome !== null)) {
        perfectRingTileIds.push(nbId);
      }
    }
    if (perfectRingTileIds.length > 0) {
      const ringBonus = perfectRingTileIds.length * PERFECT_RING_BONUS_SCORE;
      synergyPoints += ringBonus;
      reasons.push({
        label:
          perfectRingTileIds.length > 1
            ? `Perfect Ring ×${perfectRingTileIds.length}!`
            : 'Perfect Ring!',
        points: ringBonus,
      });
    }
  }

  // --- Celestial World Event Bonuses ---
  const activeEvent = worldContext?.activeWorldEvent ?? null;
  if (
    activeEvent?.type === 'monsoon_winds' &&
    isMonsoonBoostedBiome(biome, nextEvos[tileId])
  ) {
    synergyPoints += 15;
    reasons.push({ label: 'Monsoon Trade Winds', points: 15 });
  }

  const leyMultiplier = cell.isPentagon ? (hasBlessing(blessings, 'ley_resonance') ? 3 : 2) : 1;
  if (cell.isPentagon) {
    const leyBonus = Math.max(0, basePoints + synergyPoints) * (leyMultiplier - 1);
    reasons.push({
      label: leyMultiplier === 3 ? 'Ley Resonance (3×)' : 'Ley Node Resonance',
      points: leyBonus,
    });
    // Ensure pentagon arcs glow violet unless they are a tension warning
    for (const nbId of cell.neighbors) {
      if (tiles[nbId].biome !== null) {
        const existing = linkMap.get(nbId);
        if (!existing || existing.kind !== 'tension') {
          addLink(nbId, 0, 'ley', 'Ley Node');
        }
      }
    }
  }

  let totalPoints = Math.max(0, (basePoints + synergyPoints) * leyMultiplier);

  // Solar Eclipse: 2× points for Observatory, Sanctuary, Village
  if (activeEvent?.type === 'solar_eclipse' && isEclipseBoostedBiome(biome)) {
    const eclipseBonus = totalPoints;
    totalPoints *= 2;
    reasons.push({ label: 'Solar Eclipse (2×)', points: eclipseBonus });
  }

  // Starfall Shard harvest check
  const starfallHarvested = Boolean(
    worldContext?.starfallShards?.some((s) => s.tileId === tileId),
  );
  if (starfallHarvested) {
    totalPoints += STARFALL_BONUS_SCORE;
    reasons.push({ label: 'Starfall Shard!', points: STARFALL_BONUS_SCORE });
  }

  const resourceDelta = computeResourceDelta(
    cell,
    biome,
    triggeredEvolutions,
    perfectRingTileIds.length,
    starfallHarvested,
  );

  return {
    tileId,
    biome,
    valid: true,
    basePoints,
    synergyPoints,
    leyMultiplier,
    totalPoints,
    reasons,
    tensions,
    perfectRingTileIds,
    resourceDelta,
    starfallHarvested,
    triggeredEvolutions,
    synergyLinks: Array.from(linkMap.values()),
  };
}
