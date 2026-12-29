import { ALL_BIOMES, type BiomeType, type EvolutionState, type TileCell, type TileState } from './types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Computes base temperature in [0, 1] from latitude (|y| in [0, 1]).
 * Equator (0) -> 1.0, Poles (1) -> 0.05.
 */
export function computeBaseTemperature(latitude: number): number {
  return clamp01(1 - Math.pow(clamp01(latitude), 1.15) * 0.95);
}

/**
 * Recalculates temperature and moisture across all tiles based on latitude,
 * biome modifiers, Volcano geothermal warmth, Ocean/Glacial Spring/Caldera Lagoon irrigation,
 * and active rainBoost.
 */
export function recalculateClimate(cells: readonly TileCell[], tiles: TileState[]): void {
  const n = tiles.length;
  const waterSpread = new Float32Array(n);
  const heatSpread = new Float32Array(n);

  // Seed direct water sources (Ocean, Glacial Spring, Caldera Lagoon) and geothermal heat (Volcano)
  for (let i = 0; i < n; i++) {
    const t = tiles[i];

    if (t.biome === 'volcano') {
      const coreHeat = t.evolution === 'magma_spire' ? 0.45 : 0.35;
      if (coreHeat > heatSpread[i]) heatSpread[i] = coreHeat;
      const nbHeat = t.evolution === 'magma_spire' ? 0.24 : 0.18;
      const n1 = cells[i].neighbors;
      for (let j = 0; j < n1.length; j++) {
        const nb1 = n1[j];
        if (nbHeat > heatSpread[nb1]) heatSpread[nb1] = nbHeat;
      }
    }

    const isOcean = t.biome === 'ocean';
    const isSpring = t.biome === 'mountain' && t.evolution === 'glacial_spring';
    const isCaldera = t.biome === 'volcano' && t.evolution === 'caldera_lagoon';
    if (!isOcean && !isSpring && !isCaldera) continue;

    const sourceStrength = isOcean ? 1.0 : isCaldera ? 0.9 : 0.85;
    if (sourceStrength > waterSpread[i]) waterSpread[i] = sourceStrength;

    const hop1Strength = isOcean ? 0.58 : 0.52;
    const hop2Strength = isOcean ? 0.26 : 0.22;

    const n1 = cells[i].neighbors;
    for (let j = 0; j < n1.length; j++) {
      const nb1 = n1[j];
      if (hop1Strength > waterSpread[nb1]) waterSpread[nb1] = hop1Strength;

      const n2 = cells[nb1].neighbors;
      for (let k = 0; k < n2.length; k++) {
        const nb2 = n2[k];
        if (hop2Strength > waterSpread[nb2]) waterSpread[nb2] = hop2Strength;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const t = tiles[i];
    const cell = cells[i];

    let temp = computeBaseTemperature(cell.latitude) + heatSpread[i];
    if (t.biome === 'mountain') temp -= 0.18;
    else if (t.biome === 'desert') temp += 0.12;
    else if (t.biome === 'ocean') temp += 0.04;
    else if (t.biome === 'forest') temp -= 0.03;
    else if (t.biome === 'sanctuary') temp += 0.02;

    let moisture = 0.2 + waterSpread[i] * 0.72;
    if (t.biome === 'ocean') moisture = 1.0;
    else if (t.biome === 'forest') moisture += 0.14;
    else if (t.biome === 'meadow') moisture += 0.06;
    else if (t.biome === 'sanctuary') moisture += 0.12;
    else if (t.biome === 'volcano' && t.evolution !== 'caldera_lagoon') moisture -= 0.12;
    else if (t.biome === 'desert' && t.evolution !== 'emerald_oasis') moisture -= 0.25;

    moisture += t.rainBoost * 0.35;

    t.temperature = clamp01(temp);
    t.moisture = clamp01(moisture);
  }
}

/**
 * Applies a temporary rain moisture boost to a tile (e.g. when a rain cloud or Raincaller passes over).
 */
export function applyRainBoost(tiles: TileState[], tileId: number, amount = 0.65): void {
  const tile = tiles[tileId];
  if (!tile) return;
  tile.rainBoost = clamp01(Math.max(tile.rainBoost, amount));
}

/**
 * Linearly decays rainBoost on all tiles.
 * Returns true if any tile's rainBoost changed.
 */
export function decayRainBoost(tiles: TileState[], dtSeconds: number, decayRate = 0.08): boolean {
  let changed = false;
  const delta = Math.max(0, dtSeconds) * decayRate;
  if (delta <= 0) return false;

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    if (tile.rainBoost > 0) {
      tile.rainBoost = Math.max(0, tile.rainBoost - delta);
      changed = true;
    }
  }
  return changed;
}

/**
 * Computes population contributed by a single tile for Tile Inspector and planetary stats.
 */
export function calculateTilePopulation(tile: TileState): number {
  if (!tile.biome) return 0;
  switch (tile.biome) {
    case 'village':
      if (tile.evolution === 'prosperous_hamlet') return 180;
      if (tile.evolution === 'harbor') return 160;
      return 70;
    case 'windmill':
      return 25;
    case 'observatory':
      return tile.evolution === 'stargazer_spire' ? 60 : 30;
    case 'sanctuary':
      if (tile.evolution === 'sky_temple') return 85;
      if (tile.evolution === 'coral_sanctuary') return 65;
      return 35;
    case 'meadow':
      if (tile.evolution === 'golden_wheat') return 30;
      if (tile.evolution === 'wildflower_valley') return 15;
      return 8;
    case 'desert':
      return tile.evolution === 'emerald_oasis' ? 45 : 0;
    case 'forest':
      return tile.evolution === 'ancient_canopy' ? 18 : 6;
    case 'volcano':
      return tile.evolution === 'caldera_lagoon' ? 20 : 0;
    default:
      return 0;
  }
}

/**
 * Computes total planetary population across all placed tiles.
 */
export function calculatePopulation(tiles: readonly TileState[]): number {
  let total = 0;
  for (let i = 0; i < tiles.length; i++) {
    total += calculateTilePopulation(tiles[i]);
  }
  return total;
}

/**
 * Computes planetary biodiversity (0..100) from distinct biomes and evolutions present.
 */
export function calculateBiodiversity(tiles: readonly TileState[]): number {
  const biomes = new Set<BiomeType>();
  const evolutions = new Set<EvolutionState>();
  let placed = 0;

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.biome !== null) {
      placed++;
      biomes.add(t.biome);
    }
    if (t.evolution !== 'none') {
      evolutions.add(t.evolution);
    }
  }

  if (placed === 0) return 0;

  const biomeRatio = biomes.size / ALL_BIOMES.length; // up to 55 pts
  const evoRatio = Math.min(1, evolutions.size / 7); // up to 45 pts
  return Math.round(clamp01(biomeRatio * 0.55 + evoRatio * 0.45) * 100);
}

/**
 * Computes overall Planetary Harmony (0..100), driving Era progression and Era Wonders.
 * Factors in Sanctuary harmony boosts, Volcano evolutions, Stargazer Spires, biodiversity,
 * wishes completed, and bonus harmony from Raincaller activations.
 */
export function calculateHarmony(
  tiles: readonly TileState[],
  wishesCompleted: number,
  bonusHarmony = 0,
): number {
  let placed = 0;
  let evolvedCount = 0;
  let spireCount = 0;
  let sanctuaryBonus = 0;

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.biome !== null) placed++;
    if (t.evolution !== 'none') evolvedCount++;
    if (t.evolution === 'stargazer_spire' || t.evolution === 'magma_spire') spireCount++;
    if (t.biome === 'sanctuary') {
      sanctuaryBonus += t.evolution === 'sky_temple' ? 6 : t.evolution === 'coral_sanctuary' ? 5 : 3;
    }
  }

  if (placed === 0) return 0;

  const biodiversity = calculateBiodiversity(tiles);
  const coverageScore = Math.min(26, (placed / tiles.length) * 36);
  const evolutionScore = Math.min(34, evolvedCount * 2.4);
  const spireScore = Math.min(15, spireCount * 5);
  const sanctuaryScore = Math.min(14, sanctuaryBonus);
  const bioScore = biodiversity * 0.18;
  const wishScore = Math.min(32, wishesCompleted * 8);

  return Math.min(
    100,
    Math.round(
      coverageScore + evolutionScore + spireScore + sanctuaryScore + bioScore + wishScore + bonusHarmony,
    ),
  );
}
