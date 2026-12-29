export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type ClimateZone = 'polar' | 'temperate' | 'equatorial';

export interface TileCell {
  readonly id: number;
  readonly isPentagon: boolean;
  readonly center: Vec3;
  readonly vertices: readonly Vec3[];
  readonly neighbors: readonly number[];
  readonly latitude: number;
  readonly climateZone: ClimateZone;
  readonly tangentU: Vec3;
  readonly tangentV: Vec3;
}

export type BiomeType =
  | 'ocean'
  | 'meadow'
  | 'forest'
  | 'mountain'
  | 'desert'
  | 'village'
  | 'windmill'
  | 'observatory';

export const ALL_BIOMES: readonly BiomeType[] = [
  'ocean',
  'meadow',
  'forest',
  'mountain',
  'desert',
  'village',
  'windmill',
  'observatory',
] as const;

export type EvolutionState =
  | 'none'
  | 'deep_reef'
  | 'wildflower_valley'
  | 'golden_wheat'
  | 'ancient_canopy'
  | 'snow_peak'
  | 'glacial_spring'
  | 'emerald_oasis'
  | 'prosperous_hamlet'
  | 'harbor'
  | 'stargazer_spire';

export interface TileState {
  id: number;
  biome: BiomeType | null;
  evolution: EvolutionState;
  temperature: number;
  moisture: number;
  rainBoost: number;
  placedTurn: number;
}

export interface SynergyReason {
  readonly label: string;
  readonly points: number;
}

export interface EvolutionTrigger {
  readonly tileId: number;
  readonly from: EvolutionState;
  readonly to: EvolutionState;
  readonly label: string;
}

export interface PlacementPreview {
  readonly tileId: number;
  readonly biome: BiomeType | null;
  readonly valid: boolean;
  readonly basePoints: number;
  readonly synergyPoints: number;
  readonly leyMultiplier: number;
  readonly totalPoints: number;
  readonly reasons: readonly SynergyReason[];
  readonly triggeredEvolutions: readonly EvolutionTrigger[];
}

export type WorldWishType =
  | 'harbor'
  | 'forest_cluster'
  | 'windmill_meadow'
  | 'oasis'
  | 'snow_peak'
  | 'stargazer'
  | 'prosperous_hamlet'
  | 'deep_reef'
  | 'biome_target';

export interface WorldWish {
  readonly id: string;
  readonly tileId: number;
  readonly type: WorldWishType;
  readonly title: string;
  readonly targetBiome?: BiomeType;
  readonly rewardTiles: number;
  readonly rewardHarmony: number;
  readonly progress: number;
  readonly completed: boolean;
}

export type EraWonderId =
  | 'bird_flocks'
  | 'hot_air_balloons'
  | 'lighthouse_beacons'
  | 'polar_aurora';

export interface EraWonder {
  readonly id: EraWonderId;
  readonly name: string;
  readonly description: string;
  readonly threshold: number;
  readonly unlocked: boolean;
}

export type GameMode = 'voyage' | 'sandbox';
export type WeatherMode = 'auto' | 'clear' | 'rain' | 'aurora';

export interface PlanetStats {
  readonly score: number;
  readonly harmony: number;
  readonly tilesPlaced: number;
  readonly totalTiles: number;
  readonly biodiversity: number;
  readonly wishesCompleted: number;
  readonly comboStreak: number;
  readonly biomeCounts: Readonly<Record<BiomeType, number>>;
  readonly evolutionCounts: Readonly<Partial<Record<EvolutionState, number>>>;
}

export interface SavedTileEntry {
  readonly id: number;
  readonly biome: BiomeType;
  readonly placedTurn: number;
}

export interface SavedPlanet {
  readonly id: string;
  readonly name: string;
  readonly seed: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly mode: GameMode;
  readonly stats: PlanetStats;
  readonly tiles: readonly SavedTileEntry[];
}

export type PlanetEvent =
  | {
      readonly type: 'tile_placed';
      readonly tileId: number;
      readonly biome: BiomeType;
      readonly points: number;
      readonly combo: number;
      readonly evolutions: readonly EvolutionTrigger[];
      readonly isPentagon: boolean;
    }
  | { readonly type: 'tile_erased'; readonly tileId: number }
  | { readonly type: 'wish_completed'; readonly wish: WorldWish }
  | { readonly type: 'wonder_unlocked'; readonly wonder: EraWonder }
  | { readonly type: 'planet_completed'; readonly stats: PlanetStats }
  | { readonly type: 'planet_reset'; readonly seed: number }
  | { readonly type: 'undo' }
  | { readonly type: 'mode_changed'; readonly mode: GameMode };

export interface PlanetSnapshot {
  readonly seed: number;
  readonly planetName: string;
  readonly mode: GameMode;
  readonly turn: number;
  readonly tiles: readonly TileState[];
  readonly hand: readonly BiomeType[];
  readonly selectedHandIndex: number;
  readonly selectedSandboxBiome: BiomeType | null;
  readonly holdSlot: BiomeType | null;
  readonly deckRemaining: number;
  readonly wishes: readonly WorldWish[];
  readonly wonders: readonly EraWonder[];
  readonly stats: PlanetStats;
  readonly canUndo: boolean;
  readonly isComplete: boolean;
  readonly lastEvent: PlanetEvent | null;
}
