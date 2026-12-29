import type { BiomeType, PlanetArchetype, TilePack, TilePackId } from './types';

export const TILE_PACKS: readonly TilePack[] = [
  {
    id: 'coastal_fleet',
    name: 'Coastal Fleet',
    subtitle: 'Harbors, Trade Lanes & Lagoons',
    icon: '⛵',
    accentColor: '#38bdf8',
    biomes: ['ocean', 'ocean', 'ocean', 'village', 'village', 'windmill', 'sanctuary'],
  },
  {
    id: 'alpine_timber',
    name: 'Alpine Timber',
    subtitle: 'Ancient Canopies & Snow Peaks',
    icon: '🌲',
    accentColor: '#34d399',
    biomes: ['forest', 'forest', 'forest', 'mountain', 'mountain', 'observatory', 'meadow'],
  },
  {
    id: 'golden_harvest',
    name: 'Golden Harvest',
    subtitle: 'Prosperous Hamlets & Wheat Fields',
    icon: '🌾',
    accentColor: '#fbbf24',
    biomes: ['meadow', 'meadow', 'meadow', 'windmill', 'windmill', 'village', 'village', 'forest'],
  },
  {
    id: 'astral_mystic',
    name: 'Astral Mystic',
    subtitle: 'Ley Lines, Spires & Sky Temples',
    icon: '🔭',
    accentColor: '#c084fc',
    biomes: ['observatory', 'observatory', 'sanctuary', 'sanctuary', 'mountain', 'ocean', 'forest'],
  },
  {
    id: 'volcanic_forge',
    name: 'Volcanic Forge',
    subtitle: 'Cooled Calderas & Steam Fertility',
    icon: '🌋',
    accentColor: '#fb7185',
    biomes: ['volcano', 'volcano', 'ocean', 'ocean', 'mountain', 'meadow', 'forest'],
  },
  {
    id: 'oasis_nomads',
    name: 'Oasis Nomads',
    subtitle: 'Emerald Oases & Clear Desert Skies',
    icon: '🌴',
    accentColor: '#f59e0b',
    biomes: ['desert', 'desert', 'desert', 'ocean', 'ocean', 'mountain', 'meadow', 'observatory'],
  },
] as const;

const PACK_MAP: Readonly<Record<TilePackId, TilePack>> = Object.fromEntries(
  TILE_PACKS.map((p) => [p.id, p]),
) as Record<TilePackId, TilePack>;

const ARCHETYPE_FAVORED_PACK: Readonly<Record<PlanetArchetype, TilePackId>> = {
  archipelago: 'coastal_fleet',
  alpine_fjords: 'alpine_timber',
  sunlit_oasis: 'oasis_nomads',
  volcanic_caldera: 'volcanic_forge',
  daily: 'golden_harvest',
};

export function getTilePack(id: TilePackId): TilePack {
  return PACK_MAP[id];
}

/**
 * Smooth quadratic Epoch score threshold curve:
 * Epoch 1 -> 160, Epoch 2 -> 380, Epoch 3 -> 660, Epoch 4 -> 1000, Epoch 5 -> 1400...
 */
export function getEpochThreshold(epoch: number): number {
  const e = Math.max(1, Math.floor(epoch));
  return 160 + (e - 1) * 220 + ((e - 1) * (e - 2) * 30);
}

/**
 * Rolls 2 distinct themed Tile Packs for the Epoch Draft.
 * On Epoch 1, slightly favors including an archetype-aligned pack alongside a contrasting option.
 */
export function rollPackChoices(
  rng: () => number,
  archetype: PlanetArchetype,
  epoch: number,
): TilePack[] {
  const pool = [...TILE_PACKS];
  const chosen: TilePack[] = [];

  if (epoch === 1 && rng() < 0.65) {
    const favoredId = ARCHETYPE_FAVORED_PACK[archetype];
    const favoredIdx = pool.findIndex((p) => p.id === favoredId);
    if (favoredIdx >= 0) {
      chosen.push(pool.splice(favoredIdx, 1)[0]);
    }
  }

  while (chosen.length < 2 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }

  return chosen;
}

/**
 * Builds a balanced 18-tile starter deck for Voyage mode tailored lightly to the archetype.
 */
export function buildStarterVoyageDeck(
  rng: () => number,
  archetype: PlanetArchetype,
): BiomeType[] {
  const base: BiomeType[] = [
    'ocean',
    'ocean',
    'ocean',
    'meadow',
    'meadow',
    'meadow',
    'forest',
    'forest',
    'forest',
    'village',
    'village',
    'mountain',
    'mountain',
    'windmill',
    'observatory',
    'sanctuary',
  ];

  // 2 archetype-flavored starter cards -> total 18 tiles
  if (archetype === 'volcanic_caldera') {
    base.push('volcano', 'ocean');
  } else if (archetype === 'sunlit_oasis') {
    base.push('desert', 'ocean');
  } else if (archetype === 'alpine_fjords') {
    base.push('mountain', 'forest');
  } else {
    base.push('village', 'meadow');
  }

  // Deterministic Fisher-Yates shuffle
  for (let i = base.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }

  return base;
}
