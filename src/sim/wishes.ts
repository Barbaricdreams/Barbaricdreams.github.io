import { findConnectedCluster } from '../math/spherical';
import { hasBlessing } from './blessings';
import { BIOME_LABELS } from './synergy';
import type { BiomeType, BlessingId, TileCell, TileState, WorldWish } from './types';

function hasEmptyNeighbor(cells: readonly TileCell[], tiles: readonly TileState[], tileId: number): boolean {
  return cells[tileId].neighbors.some((nbId) => tiles[nbId].biome === null);
}

function countNeighborBiome(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  tileId: number,
  biome: BiomeType,
): number {
  let count = 0;
  for (const nbId of cells[tileId].neighbors) {
    if (tiles[nbId].biome === biome) count++;
  }
  return count;
}

/**
 * Computes effective reward tiles for a completed wish, factoring in the Abundant Harvest blessing.
 */
export function getWishRewardTiles(wish: WorldWish, blessings: readonly BlessingId[] = []): number {
  return wish.rewardTiles + (hasBlessing(blessings, 'abundant_harvest') ? 3 : 0);
}

/**
 * Evaluates all active wishes against current tile states, computing progress and
 * returning newly completed wishes alongside remaining active wishes.
 */
export function evaluateWishes(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  wishes: readonly WorldWish[],
): { activeWishes: WorldWish[]; newlyCompleted: WorldWish[] } {
  const activeWishes: WorldWish[] = [];
  const newlyCompleted: WorldWish[] = [];

  for (const wish of wishes) {
    if (wish.completed) continue;

    const tile = tiles[wish.tileId];
    let progress = 0;
    let completed = false;

    switch (wish.type) {
      case 'harbor': {
        if (tile.biome === 'village' && tile.evolution === 'harbor') {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'village') {
          const oceans = countNeighborBiome(cells, tiles, wish.tileId, 'ocean');
          progress = Math.min(0.9, oceans / 2);
        }
        break;
      }

      case 'forest_cluster': {
        if (tile.biome === 'forest') {
          const size = findConnectedCluster(cells, wish.tileId, (id) => tiles[id].biome === 'forest').length;
          progress = Math.min(1, size / 4);
          completed = size >= 4;
        }
        break;
      }

      case 'windmill_meadow': {
        if (tile.biome === 'meadow') {
          const hasWindmill = countNeighborBiome(cells, tiles, wish.tileId, 'windmill') > 0;
          progress = hasWindmill ? 1 : 0.35;
          completed = hasWindmill;
        }
        break;
      }

      case 'oasis': {
        if (tile.biome === 'desert' && tile.evolution === 'emerald_oasis') {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'desert') {
          progress = 0.3;
        }
        break;
      }

      case 'prosperous_hamlet': {
        if (tile.biome === 'village' && tile.evolution === 'prosperous_hamlet') {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'village') {
          const hasWindmill = countNeighborBiome(cells, tiles, wish.tileId, 'windmill') > 0 ? 1 : 0;
          const hasMeadow = countNeighborBiome(cells, tiles, wish.tileId, 'meadow') > 0 ? 1 : 0;
          progress = (hasWindmill + hasMeadow) * 0.45;
        }
        break;
      }

      case 'snow_peak': {
        if (tile.biome === 'mountain' && tile.evolution === 'snow_peak') {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'mountain') {
          const size = findConnectedCluster(cells, wish.tileId, (id) => tiles[id].biome === 'mountain').length;
          progress = Math.min(0.9, size / 3);
        }
        break;
      }

      case 'deep_reef': {
        if (tile.biome === 'ocean' && tile.evolution === 'deep_reef') {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'ocean') {
          const oceans = countNeighborBiome(cells, tiles, wish.tileId, 'ocean');
          progress = Math.min(0.9, oceans / 4);
        }
        break;
      }

      case 'stargazer': {
        if (tile.biome === 'observatory' && tile.evolution === 'stargazer_spire') {
          progress = 1;
          completed = true;
        }
        break;
      }

      case 'volcano_caldera': {
        if (tile.biome === 'volcano' && tile.evolution === 'caldera_lagoon') {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'volcano') {
          const oceans = countNeighborBiome(cells, tiles, wish.tileId, 'ocean');
          progress = Math.min(0.9, oceans / 2);
        }
        break;
      }

      case 'sanctuary_harmony': {
        if (
          tile.biome === 'sanctuary' &&
          (tile.evolution === 'coral_sanctuary' || tile.evolution === 'sky_temple')
        ) {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'sanctuary') {
          progress = 0.4;
        }
        break;
      }

      case 'sky_temple': {
        if (tile.biome === 'sanctuary' && tile.evolution === 'sky_temple') {
          progress = 1;
          completed = true;
        } else if (tile.biome === 'sanctuary') {
          progress = 0.4;
        }
        break;
      }

      case 'ley_shrine': {
        if (tile.biome !== null) {
          progress = 1;
          completed = true;
        }
        break;
      }

      case 'biome_target': {
        if (wish.targetBiome && tile.biome === wish.targetBiome) {
          progress = 1;
          completed = true;
        }
        break;
      }
    }

    const updated: WorldWish = { ...wish, progress, completed };
    if (completed) {
      newlyCompleted.push(updated);
    } else {
      const stillPossible = isWishStillPossible(cells, tiles, updated);
      if (stillPossible) {
        activeWishes.push(updated);
      }
    }
  }

  return { activeWishes, newlyCompleted };
}

function isWishStillPossible(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  wish: WorldWish,
): boolean {
  const tile = tiles[wish.tileId];
  switch (wish.type) {
    case 'harbor':
    case 'prosperous_hamlet':
      return tile.biome === 'village' && hasEmptyNeighbor(cells, tiles, wish.tileId);
    case 'forest_cluster':
      return tile.biome === 'forest';
    case 'windmill_meadow':
      return tile.biome === 'meadow' && hasEmptyNeighbor(cells, tiles, wish.tileId);
    case 'oasis':
      return tile.biome === 'desert' && hasEmptyNeighbor(cells, tiles, wish.tileId);
    case 'snow_peak':
      return tile.biome === 'mountain';
    case 'deep_reef':
      return tile.biome === 'ocean' && hasEmptyNeighbor(cells, tiles, wish.tileId);
    case 'stargazer':
      return tile.biome === null || tile.biome === 'observatory';
    case 'volcano_caldera':
      return tile.biome === 'volcano' && hasEmptyNeighbor(cells, tiles, wish.tileId);
    case 'sanctuary_harmony':
    case 'sky_temple':
      return tile.biome === 'sanctuary' && hasEmptyNeighbor(cells, tiles, wish.tileId);
    case 'ley_shrine':
    case 'biome_target':
      return tile.biome === null;
  }
}

/**
 * Generates a single context-aware, achievable World Wish for the current planet state.
 */
export function generateWish(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  existingWishes: readonly WorldWish[],
  rng: () => number,
  wishCounter: number,
): WorldWish | null {
  const occupiedWishTiles = new Set(existingWishes.map((w) => w.tileId));
  const candidates: Omit<WorldWish, 'id'>[] = [];
  let placedCount = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].biome !== null) placedCount++;
  }

  for (let i = 0; i < tiles.length; i++) {
    if (occupiedWishTiles.has(i)) continue;
    const tile = tiles[i];
    const cell = cells[i];

    if (tile.biome === 'village' && tile.evolution !== 'harbor') {
      const oceans = countNeighborBiome(cells, tiles, i, 'ocean');
      const empties = cell.neighbors.filter((nb) => tiles[nb].biome === null).length;
      if (oceans + empties >= 2 && empties >= 1) {
        candidates.push({
          tileId: i,
          type: 'harbor',
          title: 'Give this Village a Harbor',
          targetBiome: 'ocean',
          rewardTiles: 5,
          rewardHarmony: 8,
          progress: Math.min(0.9, oceans / 2),
          completed: false,
        });
      }
    }

    if (tile.biome === 'forest') {
      const cluster = findConnectedCluster(cells, i, (id) => tiles[id].biome === 'forest');
      if (cluster.length < 4 && hasEmptyNeighbor(cells, tiles, i)) {
        candidates.push({
          tileId: i,
          type: 'forest_cluster',
          title: 'Grow a 4-tile Forest',
          targetBiome: 'forest',
          rewardTiles: 5,
          rewardHarmony: 8,
          progress: cluster.length / 4,
          completed: false,
        });
      }
    }

    if (tile.biome === 'meadow' && tile.evolution !== 'golden_wheat' && hasEmptyNeighbor(cells, tiles, i)) {
      candidates.push({
        tileId: i,
        type: 'windmill_meadow',
        title: 'Build a Windmill beside this Meadow',
        targetBiome: 'windmill',
        rewardTiles: 4,
        rewardHarmony: 8,
        progress: 0.35,
        completed: false,
      });
    }

    if (tile.biome === 'desert' && tile.evolution !== 'emerald_oasis' && hasEmptyNeighbor(cells, tiles, i)) {
      candidates.push({
        tileId: i,
        type: 'oasis',
        title: 'Irrigate an Emerald Oasis',
        targetBiome: 'ocean',
        rewardTiles: 5,
        rewardHarmony: 8,
        progress: 0.3,
        completed: false,
      });
    }

    if (tile.biome === 'mountain' && tile.evolution !== 'snow_peak' && hasEmptyNeighbor(cells, tiles, i)) {
      const cluster = findConnectedCluster(cells, i, (id) => tiles[id].biome === 'mountain');
      candidates.push({
        tileId: i,
        type: 'snow_peak',
        title: 'Raise a Snow-Capped Peak',
        targetBiome: 'mountain',
        rewardTiles: 5,
        rewardHarmony: 8,
        progress: Math.min(0.9, cluster.length / 3),
        completed: false,
      });
    }

    if (tile.biome === 'volcano' && tile.evolution !== 'caldera_lagoon' && hasEmptyNeighbor(cells, tiles, i)) {
      const oceans = countNeighborBiome(cells, tiles, i, 'ocean');
      const empties = cell.neighbors.filter((nb) => tiles[nb].biome === null).length;
      if (oceans + empties >= 2) {
        candidates.push({
          tileId: i,
          type: 'volcano_caldera',
          title: 'Cool this Volcano into a Caldera Lagoon',
          targetBiome: 'ocean',
          rewardTiles: 5,
          rewardHarmony: 9,
          progress: Math.min(0.9, oceans / 2),
          completed: false,
        });
      }
    }

    if (tile.biome === 'sanctuary' && tile.evolution === 'none' && hasEmptyNeighbor(cells, tiles, i)) {
      candidates.push({
        tileId: i,
        type: 'sanctuary_harmony',
        title: 'Awaken this Sanctuary beside Ocean or Mountain',
        targetBiome: 'mountain',
        rewardTiles: 5,
        rewardHarmony: 10,
        progress: 0.4,
        completed: false,
      });
    }

    if (placedCount >= 8 && tile.biome === null && cell.isPentagon) {
      const hasAdjacentPlaced = cell.neighbors.some((nb) => tiles[nb].biome !== null);
      if (hasAdjacentPlaced) {
        candidates.push({
          tileId: i,
          type: 'ley_shrine',
          title: 'Awaken this Dormant Ley Shrine',
          rewardTiles: 5,
          rewardHarmony: 10,
          progress: 0,
          completed: false,
        });
      } else {
        candidates.push({
          tileId: i,
          type: 'stargazer',
          title: 'Crown this Ley Node with an Observatory',
          targetBiome: 'observatory',
          rewardTiles: 6,
          rewardHarmony: 10,
          progress: 0,
          completed: false,
        });
      }
    }
  }

  // Fallback for fresh/mostly empty planets: suggest a cozy biome on an empty tile
  if (candidates.length === 0) {
    const emptyTiles: number[] = [];
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i].biome === null && !occupiedWishTiles.has(i)) {
        emptyTiles.push(i);
      }
    }
    if (emptyTiles.length === 0) return null;

    const chosenId = emptyTiles[Math.floor(rng() * emptyTiles.length)];
    const zone = cells[chosenId].climateZone;
    const biomePool: BiomeType[] =
      zone === 'polar'
        ? ['mountain', 'forest', 'ocean']
        : zone === 'equatorial'
          ? ['ocean', 'desert', 'meadow', 'volcano']
          : ['meadow', 'forest', 'village', 'ocean', 'sanctuary'];
    const targetBiome = biomePool[Math.floor(rng() * biomePool.length)];

    candidates.push({
      tileId: chosenId,
      type: 'biome_target',
      title: `Place ${BIOME_LABELS[targetBiome]} here`,
      targetBiome,
      rewardTiles: 4,
      rewardHarmony: 6,
      progress: 0,
      completed: false,
    });
  }

  const picked = candidates[Math.floor(rng() * candidates.length)];
  return {
    ...picked,
    id: `wish_${wishCounter}_${picked.tileId}`,
  };
}
