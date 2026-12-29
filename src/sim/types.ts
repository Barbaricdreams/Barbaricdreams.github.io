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
  | 'observatory'
  | 'volcano'
  | 'sanctuary';

export const ALL_BIOMES: readonly BiomeType[] = [
  'ocean',
  'meadow',
  'forest',
  'mountain',
  'desert',
  'village',
  'windmill',
  'observatory',
  'volcano',
  'sanctuary',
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
  | 'stargazer_spire'
  | 'caldera_lagoon'
  | 'magma_spire'
  | 'coral_sanctuary'
  | 'sky_temple';

export type DiscoveredEvolution = Exclude<EvolutionState, 'none'>;

export const ALL_EVOLUTIONS: readonly DiscoveredEvolution[] = [
  'deep_reef',
  'wildflower_valley',
  'golden_wheat',
  'ancient_canopy',
  'snow_peak',
  'glacial_spring',
  'emerald_oasis',
  'prosperous_hamlet',
  'harbor',
  'stargazer_spire',
  'caldera_lagoon',
  'magma_spire',
  'coral_sanctuary',
  'sky_temple',
] as const;

export type PlanetArchetype =
  | 'archipelago'
  | 'alpine_fjords'
  | 'sunlit_oasis'
  | 'volcanic_caldera'
  | 'daily';

export interface ArchetypeMeta {
  readonly id: PlanetArchetype;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly accentColor: string;
  readonly icon: string;
  readonly isDaily?: boolean;
}

export type BlessingId =
  | 'archipelago_spirit'
  | 'ley_resonance'
  | 'trade_winds'
  | 'raincallers_grace'
  | 'forest_heart'
  | 'geothermal_bloom'
  | 'starlight_compass'
  | 'abundant_harvest'
  | 'sacred_waters'
  | 'alpine_heritage'
  | 'flow_mastery'
  | 'monsoon_blessing';

export interface PlanetBlessing {
  readonly id: BlessingId;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly accentColor: string;
  readonly tag: string;
}

export type CosmeticThemeId = 'classic' | 'sakura' | 'autumn' | 'biolume';

export interface ThemeUnlockInfo {
  readonly id: CosmeticThemeId;
  readonly name: string;
  readonly description: string;
  readonly requiredStars: number;
  readonly unlocked: boolean;
}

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

export type SynergyLinkKind = 'synergy' | 'evolution' | 'ley';

export interface SynergyLink {
  readonly fromTileId: number;
  readonly toTileId: number;
  readonly points: number;
  readonly kind: SynergyLinkKind;
  readonly label?: string;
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
  readonly synergyLinks: readonly SynergyLink[];
}

export interface EvolutionRecipe {
  readonly id: DiscoveredEvolution;
  readonly name: string;
  readonly baseBiome: BiomeType;
  readonly requirement: string;
  readonly hint: string;
  readonly bonusDescription: string;
}

export interface FlowState {
  readonly level: number;
  readonly multiplier: number;
  readonly streak: number;
  readonly charge: number;
}

export interface ActivePowerState {
  readonly id: 'raincaller';
  readonly name: string;
  readonly charge: number;
  readonly maxCharge: number;
  readonly ready: boolean;
  readonly usesCount: number;
}

export interface EraInfo {
  readonly era: number;
  readonly numeral: 'I' | 'II' | 'III' | 'IV' | 'V';
  readonly name: string;
  readonly nextThreshold: number | null;
}

export interface TileInspection {
  readonly tileId: number;
  readonly biome: BiomeType | null;
  readonly biomeLabel: string;
  readonly evolution: EvolutionState;
  readonly evolutionLabel: string;
  readonly isPentagon: boolean;
  readonly climateZone: ClimateZone;
  readonly temperature: number;
  readonly moisture: number;
  readonly rainBoost: number;
  readonly population: number;
  readonly synergyLinks: readonly SynergyLink[];
  readonly nextEvolutionHint: string | null;
  readonly placedTurn: number;
}

export interface CodexProgress {
  readonly discoveredEvolutions: readonly DiscoveredEvolution[];
  readonly totalEvolutions: number;
  readonly totalStars: number;
  readonly planetsCompleted: number;
  readonly unlockedThemes: readonly CosmeticThemeId[];
  readonly selectedTheme: CosmeticThemeId;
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
  | 'volcano_caldera'
  | 'sanctuary_harmony'
  | 'sky_temple'
  | 'ley_shrine'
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
  readonly population: number;
  readonly wishesCompleted: number;
  readonly comboStreak: number;
  readonly flowMultiplier: number;
  readonly era: number;
  readonly masteryStars: number;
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
  readonly archetype?: PlanetArchetype;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly mode: GameMode;
  readonly stats: PlanetStats;
  readonly tiles: readonly SavedTileEntry[];
  readonly blessings?: readonly BlessingId[];
  readonly masteryStars?: number;
}

export type PlanetEvent =
  | {
      readonly type: 'tile_placed';
      readonly tileId: number;
      readonly biome: BiomeType;
      readonly points: number;
      readonly combo: number;
      readonly flowMultiplier: number;
      readonly evolutions: readonly EvolutionTrigger[];
      readonly isPentagon: boolean;
    }
  | { readonly type: 'tile_erased'; readonly tileId: number }
  | { readonly type: 'wish_completed'; readonly wish: WorldWish }
  | { readonly type: 'wonder_unlocked'; readonly wonder: EraWonder }
  | { readonly type: 'era_up'; readonly era: EraInfo; readonly choices: readonly PlanetBlessing[] }
  | { readonly type: 'blessing_chosen'; readonly blessing: PlanetBlessing }
  | {
      readonly type: 'raincaller_used';
      readonly tileId: number;
      readonly affectedTileIds: readonly number[];
      readonly harmonyBonus: number;
    }
  | { readonly type: 'theme_changed'; readonly theme: CosmeticThemeId }
  | { readonly type: 'planet_completed'; readonly stats: PlanetStats }
  | { readonly type: 'planet_reset'; readonly seed: number; readonly archetype?: PlanetArchetype }
  | { readonly type: 'undo' }
  | { readonly type: 'mode_changed'; readonly mode: GameMode };

export interface PlanetSnapshot {
  readonly seed: number;
  readonly planetName: string;
  readonly archetype: PlanetArchetype;
  readonly dailyDateKey: string | null;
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
  readonly era: EraInfo;
  readonly flow: FlowState;
  readonly blessings: readonly PlanetBlessing[];
  readonly activeBlessings: readonly BlessingId[];
  readonly pendingBlessingDraft: readonly PlanetBlessing[] | null;
  readonly activePower: ActivePowerState;
  readonly codex: CodexProgress;
  readonly selectedTheme: CosmeticThemeId;
  readonly stats: PlanetStats;
  readonly canUndo: boolean;
  readonly isComplete: boolean;
  readonly lastEvent: PlanetEvent | null;
}
