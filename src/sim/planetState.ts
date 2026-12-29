import { mulberry32, PLANET_GRID } from '../math/geodesic';
import { getTilesWithinSteps } from '../math/spherical';
import { generateStarterTerrain, getDailySeed } from './archetypes';
import { getBlessing, hasBlessing, rollBlessingChoices } from './blessings';
import {
  applyRainBoost,
  calculateBiodiversity,
  calculateHarmony,
  calculatePopulation,
  calculateTilePopulation,
  decayRainBoost,
  recalculateClimate,
} from './climate';
import {
  createActiveWorldEvent,
  isMonsoonBoostedBiome,
  pickNextWorldEvent,
  spawnStarfallShards,
  STARFALL_BONUS_AETHER,
  STARFALL_BONUS_SCORE,
  STARFALL_BONUS_TILES,
  WORLD_EVENT_DURATION,
  WORLD_EVENT_INTERVAL,
} from './events';
import {
  computeGreatLandmarks,
  computeLeyLines,
  computeTradeRoutes,
} from './networks';
import {
  buildStarterVoyageDeck,
  getEpochThreshold,
  getTilePack,
  rollPackChoices,
} from './packs';
import {
  BIOME_LABELS,
  EVOLUTION_LABELS,
  getEvolutionHint,
  getTileSynergyLinks,
  PERFECT_RING_BONUS_AETHER,
  PERFECT_RING_BONUS_SCORE,
  PERFECT_RING_BONUS_TILES,
  previewPlacement,
  recalculateEvolutions,
} from './synergy';
import {
  buildTrialDeck,
  evaluateTrialProgress,
  getTrialDefinition,
} from './trials';
import {
  ALL_BIOMES,
  ALL_EVOLUTIONS,
  type ActivePowerState,
  type ActiveWorldEvent,
  type AetherPowerId,
  type BiomeType,
  type BlessingId,
  type CaptainsLog,
  type CodexProgress,
  type CosmeticThemeId,
  type DiscoveredEvolution,
  type EraInfo,
  type EraWonder,
  type EvolutionState,
  type FlowState,
  type GameMode,
  type GreatLandmark,
  type LeyLine,
  type PlacementPreview,
  type PlanetArchetype,
  type PlanetBlessing,
  type PlanetEvent,
  type PlanetSnapshot,
  type PlanetStats,
  type ResourcePool,
  type SavedPlanet,
  type SavedTileEntry,
  type StarfallShard,
  type ThemeUnlockInfo,
  type TileCell,
  type TileInspection,
  type TilePack,
  type TilePackId,
  type TileState,
  type TradeRoute,
  type TrialDefinition,
  type TrialId,
  type TrialProgress,
  type WorldEventType,
  type WorldWish,
} from './types';
import { evaluateWishes, generateWish, getWishRewardTiles } from './wishes';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const AETHER_POWER_COSTS: Readonly<Record<AetherPowerId, number>> = {
  flux: 2,
  raincaller: 3,
  awaken: 5,
};

const ACTIVE_STORAGE_KEY = 'orbita_active_planet_v1';
const GALLERY_STORAGE_KEY = 'orbita_gallery_v1';
const META_STORAGE_KEY = 'orbita_meta_v2';
const CAPTAINS_LOG_STORAGE_KEY = 'orbita_captains_log_v4';
const INITIAL_VOYAGE_TILES = 18;
const STARTING_AETHER = 3;
const HAND_SIZE = 3;
const MAX_ACTIVE_WISHES = 2;
const MAX_UNDO_DEPTH = 30;

const FLOW_MULTIPLIERS = [1.0, 1.5, 2.0, 3.0, 5.0] as const;

const ERA_DEFS: readonly EraInfo[] = [
  { era: 1, numeral: 'I', name: 'Dawn Era', nextThreshold: 20 },
  { era: 2, numeral: 'II', name: 'Verdant Era', nextThreshold: 45 },
  { era: 3, numeral: 'III', name: 'Golden Era', nextThreshold: 70 },
  { era: 4, numeral: 'IV', name: 'Astral Era', nextThreshold: 95 },
  { era: 5, numeral: 'V', name: 'Eternal Era', nextThreshold: null },
] as const;

const THEME_DEFS: readonly Omit<ThemeUnlockInfo, 'unlocked'>[] = [
  {
    id: 'classic',
    name: 'Storybook Classic',
    description: 'Sunlit emerald meadows, turquoise lagoons, and warm terracotta roofs.',
    requiredStars: 0,
  },
  {
    id: 'sakura',
    name: 'Sakura Spring',
    description: 'Blossom-pink canopies, pastel coastal waters, and soft dawn skies.',
    requiredStars: 1,
  },
  {
    id: 'autumn',
    name: 'Autumn Amber',
    description: 'Crimson maples, golden harvest fields, and crisp amber twilight.',
    requiredStars: 3,
  },
  {
    id: 'biolume',
    name: 'Starlight Biolume',
    description: 'Luminous cyan reefs, glowing astral flora, and deep cosmic contrast.',
    requiredStars: 6,
  },
] as const;

const PLANET_NAME_PREFIXES = [
  'Aurelia',
  'Solara',
  'Vespera',
  'Celestia',
  'Elysium',
  'Lumina',
  'Verdant',
  'Halcyon',
  'Thalassa',
  'Zephyria',
  'Sylva',
  'Oakhaven',
] as const;

const PLANET_NAME_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'IX', 'Prime'] as const;

const BIOME_WEIGHTS: readonly { biome: BiomeType; weight: number }[] = [
  { biome: 'ocean', weight: 17 },
  { biome: 'meadow', weight: 17 },
  { biome: 'forest', weight: 16 },
  { biome: 'village', weight: 12 },
  { biome: 'mountain', weight: 10 },
  { biome: 'windmill', weight: 8 },
  { biome: 'desert', weight: 6 },
  { biome: 'observatory', weight: 5 },
  { biome: 'volcano', weight: 5 },
  { biome: 'sanctuary', weight: 4 },
];

const TOTAL_BIOME_WEIGHT = BIOME_WEIGHTS.reduce((sum, entry) => sum + entry.weight, 0);

function createInitialWonders(): EraWonder[] {
  return [
    {
      id: 'bird_flocks',
      name: 'Migratory Bird Flocks',
      description: 'Flocks of songbirds wheel above Ancient Canopies.',
      threshold: 25,
      unlocked: false,
    },
    {
      id: 'hot_air_balloons',
      name: 'Hot Air Balloons',
      description: 'Striped balloons launch from Villages and drift on trade winds.',
      threshold: 50,
      unlocked: false,
    },
    {
      id: 'lighthouse_beacons',
      name: 'Lighthouse Beacons',
      description: 'Harbor lighthouses sweep golden beams across night waters.',
      threshold: 75,
      unlocked: false,
    },
    {
      id: 'polar_aurora',
      name: 'Polar Aurora Borealis',
      description: 'Luminous emerald ribbons shimmer across the polar night sky.',
      threshold: 100,
      unlocked: false,
    },
  ];
}

export function generatePlanetName(seed: number): string {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const prefix = PLANET_NAME_PREFIXES[Math.floor(rng() * PLANET_NAME_PREFIXES.length)];
  const numeral = PLANET_NAME_NUMERALS[Math.floor(rng() * PLANET_NAME_NUMERALS.length)];
  return `${prefix} ${numeral}`;
}

export function calculateMasteryStars(harmony: number, score: number): number {
  if (harmony >= 85 || score >= 1400) return 3;
  if (harmony >= 55 || score >= 750) return 2;
  if (harmony >= 25 || score >= 300) return 1;
  return 0;
}

function drawWeightedBiome(rng: () => number): BiomeType {
  let roll = rng() * TOTAL_BIOME_WEIGHT;
  for (const entry of BIOME_WEIGHTS) {
    roll -= entry.weight;
    if (roll <= 0) return entry.biome;
  }
  return 'meadow';
}

function computeFlowState(flowPoints: number, comboStreak: number): FlowState {
  let level = 0;
  let charge = 0;
  if (flowPoints >= 8) {
    level = 4;
    charge = 1;
  } else if (flowPoints >= 5) {
    level = 3;
    charge = (flowPoints - 5) / 3;
  } else if (flowPoints >= 3) {
    level = 2;
    charge = (flowPoints - 3) / 2;
  } else if (flowPoints >= 1) {
    level = 1;
    charge = (flowPoints - 1) / 2;
  }
  return {
    level,
    multiplier: FLOW_MULTIPLIERS[level],
    streak: comboStreak,
    charge,
  };
}

interface PersistedMetaState {
  discoveredEvolutions: DiscoveredEvolution[];
  totalStars: number;
  planetsCompleted: number;
  selectedTheme: CosmeticThemeId;
}

interface UndoEntry {
  tiles: TileState[];
  hand: BiomeType[];
  selectedHandIndex: number;
  holdSlot: BiomeType | null;
  deck: BiomeType[];
  wishes: WorldWish[];
  wonders: EraWonder[];
  score: number;
  wishesCompleted: number;
  comboStreak: number;
  flowPoints: number;
  era: number;
  epoch: number;
  epochGoal: number;
  epochPrevGoal: number;
  pendingPackDraft: TilePack[] | null;
  resources: ResourcePool;
  rewardedTradeRouteIds: string[];
  rewardedLeyLineIds: string[];
  rewardedLandmarkIds: string[];
  activeWorldEvent: ActiveWorldEvent | null;
  lastWorldEventType: WorldEventType | null;
  starfallShards: StarfallShard[];
  ownedBlessings: BlessingId[];
  pendingBlessingDraft: PlanetBlessing[] | null;
  raincallerCharge: number;
  raincallerUses: number;
  raincallerHarmonyBonus: number;
  turn: number;
  isComplete: boolean;
}

interface PersistedActiveState {
  seed: number;
  planetId: string;
  planetName: string;
  archetype?: PlanetArchetype;
  dailyDateKey?: string | null;
  createdAt: number;
  mode: GameMode;
  turn: number;
  score: number;
  wishesCompleted: number;
  comboStreak: number;
  flowPoints?: number;
  era?: number;
  epoch?: number;
  epochGoal?: number;
  epochPrevGoal?: number;
  pendingPackDraft?: TilePackId[] | null;
  resources?: ResourcePool;
  rewardedTradeRouteIds?: string[];
  rewardedLeyLineIds?: string[];
  rewardedLandmarkIds?: string[];
  activeWorldEvent?: ActiveWorldEvent | null;
  lastWorldEventType?: WorldEventType | null;
  starfallShards?: StarfallShard[];
  activeTrialId?: TrialId | null;
  ownedBlessings?: BlessingId[];
  pendingBlessingDraft?: BlessingId[] | null;
  raincallerCharge?: number;
  raincallerUses?: number;
  raincallerHarmonyBonus?: number;
  hand: BiomeType[];
  selectedHandIndex: number;
  holdSlot: BiomeType | null;
  deck: BiomeType[];
  wishes: WorldWish[];
  unlockedWonders: string[];
  tiles: SavedTileEntry[];
}

function createEmptyCaptainsLog(): CaptainsLog {
  return {
    bestScoresByArchetype: {},
    highestScore: 0,
    longestTradeRoute: 0,
    highestFlow: 1,
    perfectRingsCompleted: 0,
    completedTrials: [],
    totalVoyages: 0,
  };
}

export interface PlanetStateOptions {
  seed?: number;
  mode?: GameMode;
  archetype?: PlanetArchetype;
  starterTerrain?: boolean;
  trialId?: TrialId;
  cells?: readonly TileCell[];
  storage?: StorageLike | null;
  autoLoad?: boolean;
}

export type PlanetListener = (snapshot: PlanetSnapshot) => void;

export class PlanetState {
  readonly cells: readonly TileCell[];
  private readonly storage: StorageLike | null;
  private readonly listeners = new Set<PlanetListener>();

  private seed = 1;
  private planetId = '';
  private planetName = '';
  private archetype: PlanetArchetype = 'archipelago';
  private dailyDateKey: string | null = null;
  private createdAt = Date.now();
  private rng: () => number = mulberry32(1);
  private mode: GameMode = 'voyage';
  private turn = 0;
  private score = 0;
  private wishesCompleted = 0;
  private comboStreak = 0;
  private flowPoints = 0;
  private era = 1;
  private ownedBlessings: BlessingId[] = [];
  private pendingBlessingDraft: PlanetBlessing[] | null = null;
  private raincallerCharge = 0;
  private raincallerUses = 0;
  private raincallerHarmonyBonus = 0;
  private wishCounter = 0;
  private isComplete = false;
  private completionRecorded = false;

  // ORBITA 4.0 core gameplay state
  private epoch = 1;
  private epochGoal = getEpochThreshold(1);
  private epochPrevGoal = 0;
  private pendingPackDraft: TilePack[] | null = null;
  private resources: ResourcePool = { vitality: 0, prosperity: 0, aether: STARTING_AETHER };
  private tradeRoutes: TradeRoute[] = [];
  private leyLines: LeyLine[] = [];
  private greatLandmarks: GreatLandmark[] = [];
  private rewardedTradeRouteIds = new Set<string>();
  private rewardedLeyLineIds = new Set<string>();
  private rewardedLandmarkIds = new Set<string>();
  private activeWorldEvent: ActiveWorldEvent | null = null;
  private lastWorldEventType: WorldEventType | null = null;
  private starfallShards: StarfallShard[] = [];
  private activeTrial: TrialDefinition | null = null;

  private tiles: TileState[] = [];
  private hand: BiomeType[] = [];
  private selectedHandIndex = 0;
  private selectedSandboxBiome: BiomeType | null = 'meadow';
  private holdSlot: BiomeType | null = null;
  private deck: BiomeType[] = [];
  private wishes: WorldWish[] = [];
  private wonders: EraWonder[] = createInitialWonders();
  private undoStack: UndoEntry[] = [];
  private lastEvent: PlanetEvent | null = null;

  // Persistent meta progression (Codex, Mastery Stars, Cosmetic Themes, Captain's Log)
  private discoveredEvolutions = new Set<DiscoveredEvolution>();
  private totalStars = 0;
  private planetsCompleted = 0;
  private selectedTheme: CosmeticThemeId = 'classic';
  private captainsLog: CaptainsLog = createEmptyCaptainsLog();

  constructor(options: PlanetStateOptions = {}) {
    this.cells = options.cells ?? PLANET_GRID;
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;

    this.loadMetaProgress();
    this.loadCaptainsLog();

    if (options.autoLoad && this.loadActivePlanet()) {
      return;
    }

    if (options.trialId) {
      const trial = getTrialDefinition(options.trialId);
      this.initFreshPlanet({
        seed: options.seed ?? trial.seed,
        mode: 'voyage',
        archetype: trial.archetype,
        starterTerrain: true,
        trial,
      });
      return;
    }

    const useStarter =
      options.starterTerrain !== undefined
        ? options.starterTerrain
        : options.archetype !== undefined;

    this.initFreshPlanet({
      seed: options.seed,
      mode: options.mode ?? 'voyage',
      archetype: options.archetype ?? 'archipelago',
      starterTerrain: useStarter,
      trial: null,
    });
  }

  private initFreshPlanet(config: {
    seed?: number;
    mode: GameMode;
    archetype: PlanetArchetype;
    starterTerrain: boolean;
    trial?: TrialDefinition | null;
  }): void {
    let resolvedSeed = config.seed;
    let dateKey: string | null = null;

    if (config.archetype === 'daily') {
      const daily = getDailySeed();
      dateKey = daily.dateKey;
      if (resolvedSeed === undefined) {
        resolvedSeed = daily.seed;
      }
    }

    if (resolvedSeed === undefined) {
      resolvedSeed = Math.floor(Date.now() % 1_000_000_000);
    }

    this.seed = resolvedSeed >>> 0;
    this.archetype = config.archetype;
    this.dailyDateKey = dateKey;
    this.activeTrial = config.trial ?? null;
    this.planetId = `planet_${this.seed}_${Date.now()}`;
    this.planetName = this.activeTrial
      ? `Trial ${this.activeTrial.numeral}: ${this.activeTrial.name}`
      : config.archetype === 'daily' && dateKey
        ? `Daily ${dateKey}`
        : generatePlanetName(this.seed);
    this.createdAt = Date.now();
    this.rng = mulberry32(this.seed);
    this.mode = config.mode;
    this.turn = 0;
    this.score = 0;
    this.wishesCompleted = 0;
    this.comboStreak = 0;
    this.flowPoints = 0;
    this.era = 1;
    this.epoch = 1;
    this.epochPrevGoal = 0;
    this.epochGoal = getEpochThreshold(1);
    this.pendingPackDraft = null;
    this.resources = { vitality: 0, prosperity: 0, aether: STARTING_AETHER };
    this.tradeRoutes = [];
    this.leyLines = [];
    this.greatLandmarks = [];
    this.rewardedTradeRouteIds.clear();
    this.rewardedLeyLineIds.clear();
    this.rewardedLandmarkIds.clear();
    this.activeWorldEvent = null;
    this.lastWorldEventType = null;
    this.starfallShards = [];
    this.ownedBlessings = [];
    this.pendingBlessingDraft = null;
    this.raincallerCharge = 0;
    this.raincallerUses = 0;
    this.raincallerHarmonyBonus = 0;
    this.wishCounter = 0;
    this.isComplete = false;
    this.completionRecorded = false;
    this.selectedHandIndex = 0;
    this.selectedSandboxBiome = 'meadow';
    this.holdSlot = null;
    this.undoStack = [];
    this.wonders = createInitialWonders();

    this.tiles = this.cells.map((cell) => ({
      id: cell.id,
      biome: null,
      evolution: 'none',
      temperature: 0.5,
      moisture: 0.2,
      rainBoost: 0,
      placedTurn: -1,
    }));

    // Optional procedural primeval starter terrain (14-18 sculpted natural tiles)
    if (config.starterTerrain) {
      const starters = generateStarterTerrain(this.cells, this.archetype, this.seed);
      for (const s of starters) {
        const tile = this.tiles[s.tileId];
        if (tile) {
          tile.biome = s.biome;
          tile.placedTurn = 0;
        }
      }
      recalculateEvolutions(this.cells, this.tiles, this.ownedBlessings);
    }

    // Build initial Voyage deck (18 starter tiles, or custom Trial deck)
    this.deck = this.activeTrial
      ? buildTrialDeck(this.activeTrial, this.rng)
      : buildStarterVoyageDeck(this.rng, this.archetype);
    if (!this.activeTrial && this.deck.length < INITIAL_VOYAGE_TILES) {
      while (this.deck.length < INITIAL_VOYAGE_TILES) {
        this.deck.push(drawWeightedBiome(this.rng));
      }
    }
    this.hand = [];
    this.refillHand();

    recalculateClimate(this.cells, this.tiles);

    // Precompute initial macro networks and mark starter landmarks as already seen
    this.recomputeNetworks(false);
    for (const r of this.tradeRoutes) this.rewardedTradeRouteIds.add(r.id);
    for (const l of this.leyLines) this.rewardedLeyLineIds.add(l.id);
    for (const m of this.greatLandmarks) this.rewardedLandmarkIds.add(m.id);

    this.wishes = [];
    const firstWish = generateWish(this.cells, this.tiles, this.wishes, this.rng, ++this.wishCounter);
    if (firstWish) this.wishes.push(firstWish);

    this.lastEvent = { type: 'planet_reset', seed: this.seed, archetype: this.archetype };
  }

  private refillHand(): void {
    while (this.hand.length < HAND_SIZE && this.deck.length > 0) {
      const next = this.deck.shift();
      if (next) this.hand.push(next);
    }
    if (this.hand.length > 0 && this.selectedHandIndex >= this.hand.length) {
      this.selectedHandIndex = this.hand.length - 1;
    }
  }

  private pushUndoSnapshot(): void {
    this.undoStack.push({
      tiles: this.tiles.map((t) => ({ ...t })),
      hand: [...this.hand],
      selectedHandIndex: this.selectedHandIndex,
      holdSlot: this.holdSlot,
      deck: [...this.deck],
      wishes: this.wishes.map((w) => ({ ...w })),
      wonders: this.wonders.map((w) => ({ ...w })),
      score: this.score,
      wishesCompleted: this.wishesCompleted,
      comboStreak: this.comboStreak,
      flowPoints: this.flowPoints,
      era: this.era,
      epoch: this.epoch,
      epochGoal: this.epochGoal,
      epochPrevGoal: this.epochPrevGoal,
      pendingPackDraft: this.pendingPackDraft ? [...this.pendingPackDraft] : null,
      resources: { ...this.resources },
      rewardedTradeRouteIds: Array.from(this.rewardedTradeRouteIds),
      rewardedLeyLineIds: Array.from(this.rewardedLeyLineIds),
      rewardedLandmarkIds: Array.from(this.rewardedLandmarkIds),
      activeWorldEvent: this.activeWorldEvent ? { ...this.activeWorldEvent } : null,
      lastWorldEventType: this.lastWorldEventType,
      starfallShards: this.starfallShards.map((s) => ({ ...s })),
      ownedBlessings: [...this.ownedBlessings],
      pendingBlessingDraft: this.pendingBlessingDraft ? [...this.pendingBlessingDraft] : null,
      raincallerCharge: this.raincallerCharge,
      raincallerUses: this.raincallerUses,
      raincallerHarmonyBonus: this.raincallerHarmonyBonus,
      turn: this.turn,
      isComplete: this.isComplete,
    });
    if (this.undoStack.length > MAX_UNDO_DEPTH) {
      this.undoStack.shift();
    }
  }

  getActiveBiome(): BiomeType | null {
    if (this.mode === 'sandbox') {
      return this.selectedSandboxBiome;
    }
    return this.hand[this.selectedHandIndex] ?? null;
  }

  selectHandSlot(index: number): void {
    if (index < 0 || index >= this.hand.length) return;
    if (this.selectedHandIndex === index) return;
    this.selectedHandIndex = index;
    this.lastEvent = null;
    this.emit();
  }

  selectSandboxBiome(biome: BiomeType | null): void {
    this.selectedSandboxBiome = biome;
    this.lastEvent = null;
    this.emit();
  }

  swapHold(): boolean {
    if (this.mode !== 'voyage') return false;
    if (this.hand.length === 0 && this.holdSlot === null) return false;

    if (this.holdSlot === null) {
      const removed = this.hand.splice(this.selectedHandIndex, 1)[0];
      if (!removed) return false;
      this.holdSlot = removed;
      this.refillHand();
    } else if (this.hand.length === 0) {
      this.hand.push(this.holdSlot);
      this.holdSlot = null;
      this.selectedHandIndex = 0;
    } else {
      const current = this.hand[this.selectedHandIndex];
      this.hand[this.selectedHandIndex] = this.holdSlot;
      this.holdSlot = current;
    }

    this.lastEvent = null;
    this.saveActivePlanet();
    this.emit();
    return true;
  }

  setMode(mode: GameMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (mode === 'voyage') {
      const placed = this.countPlacedTiles();
      this.isComplete = placed >= this.cells.length || this.getDeckRemaining() === 0;
    } else {
      this.isComplete = false;
    }
    this.lastEvent = { type: 'mode_changed', mode };
    this.saveActivePlanet();
    this.emit();
  }

  setPlanetName(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.planetName = trimmed.slice(0, 32);
    this.lastEvent = null;
    this.saveActivePlanet();
    this.emit();
  }

  previewTile(tileId: number, biomeOverride?: BiomeType | null): PlacementPreview {
    const biome = biomeOverride !== undefined ? biomeOverride : this.getActiveBiome();
    const allowOverwrite = this.mode === 'sandbox';
    return previewPlacement(
      this.cells,
      this.tiles,
      tileId,
      biome,
      allowOverwrite,
      this.ownedBlessings,
      {
        activeWorldEvent: this.activeWorldEvent,
        starfallShards: this.starfallShards,
      },
    );
  }

  inspectTile(tileId: number): TileInspection | null {
    const cell = this.cells[tileId];
    const tile = this.tiles[tileId];
    if (!cell || !tile) return null;

    return {
      tileId,
      biome: tile.biome,
      biomeLabel: tile.biome ? BIOME_LABELS[tile.biome] : 'Uncharted Tile',
      evolution: tile.evolution,
      evolutionLabel: EVOLUTION_LABELS[tile.evolution],
      isPentagon: cell.isPentagon,
      climateZone: cell.climateZone,
      temperature: tile.temperature,
      moisture: tile.moisture,
      rainBoost: tile.rainBoost,
      population: calculateTilePopulation(tile),
      synergyLinks: getTileSynergyLinks(this.cells, this.tiles, tileId, this.ownedBlessings),
      nextEvolutionHint: getEvolutionHint(this.cells, this.tiles, tileId, this.ownedBlessings),
      placedTurn: tile.placedTurn,
    };
  }

  private addBonusDeckTiles(count: number): void {
    if (count <= 0 || this.activeTrial !== null) return;
    for (let i = 0; i < count; i++) {
      this.deck.push(drawWeightedBiome(this.rng));
    }
    this.refillHand();
  }

  private recomputeNetworks(awardRewards: boolean): PlanetEvent | null {
    this.tradeRoutes = computeTradeRoutes(this.cells, this.tiles);
    this.leyLines = computeLeyLines(this.cells, this.tiles);
    this.greatLandmarks = computeGreatLandmarks(this.cells, this.tiles);

    if (!awardRewards) return null;

    let networkEvent: PlanetEvent | null = null;

    for (const route of this.tradeRoutes) {
      if (!this.rewardedTradeRouteIds.has(route.id)) {
        this.rewardedTradeRouteIds.add(route.id);
        const bonusScore = 40 + route.length * 10;
        const bonusTiles = this.activeTrial ? 0 : 2;
        this.score += bonusScore;
        this.resources = {
          ...this.resources,
          prosperity: this.resources.prosperity + 6,
        };
        this.addBonusDeckTiles(bonusTiles);
        if (route.length > this.captainsLog.longestTradeRoute) {
          this.captainsLog = { ...this.captainsLog, longestTradeRoute: route.length };
          this.saveCaptainsLog();
        }
        networkEvent = {
          type: 'trade_route_formed',
          route,
          bonusScore,
          bonusTiles,
        };
      }
    }

    for (const ley of this.leyLines) {
      if (!this.rewardedLeyLineIds.has(ley.id)) {
        this.rewardedLeyLineIds.add(ley.id);
        const bonusScore = 60;
        const bonusAether = 4;
        this.score += bonusScore;
        this.resources = {
          ...this.resources,
          aether: this.resources.aether + bonusAether,
        };
        networkEvent = {
          type: 'ley_line_formed',
          leyLine: ley,
          bonusScore,
          bonusAether,
        };
      }
    }

    for (const landmark of this.greatLandmarks) {
      if (!this.rewardedLandmarkIds.has(landmark.id)) {
        this.rewardedLandmarkIds.add(landmark.id);
        this.score += 50;
        this.addBonusDeckTiles(2);
      }
    }

    return networkEvent;
  }

  private checkEpochAdvance(): PlanetEvent | null {
    if (this.mode !== 'voyage' || this.activeTrial !== null) return null;
    if (this.pendingPackDraft !== null) return null;
    if (this.score < this.epochGoal) return null;

    this.epochPrevGoal = this.epochGoal;
    this.epoch++;
    this.epochGoal = getEpochThreshold(this.epoch);
    const choices = rollPackChoices(this.rng, this.archetype, this.epoch - 1);
    this.pendingPackDraft = choices;
    return {
      type: 'epoch_up',
      epoch: this.epoch,
      nextGoal: this.epochGoal,
      choices,
    };
  }

  placeTile(tileId: number, biomeOverride?: BiomeType | null): PlacementPreview | null {
    if (this.mode === 'voyage' && this.isComplete && biomeOverride === undefined) {
      return null;
    }
    const biome = biomeOverride !== undefined ? biomeOverride : this.getActiveBiome();
    const allowOverwrite = this.mode === 'sandbox';
    const preview = previewPlacement(
      this.cells,
      this.tiles,
      tileId,
      biome,
      allowOverwrite,
      this.ownedBlessings,
      {
        activeWorldEvent: this.activeWorldEvent,
        starfallShards: this.starfallShards,
      },
    );
    if (!preview.valid) return null;

    this.pushUndoSnapshot();
    this.turn++;

    const tile = this.tiles[tileId];
    if (biome === null) {
      // Sandbox eraser
      tile.biome = null;
      tile.evolution = 'none';
      tile.placedTurn = -1;
      recalculateEvolutions(this.cells, this.tiles, this.ownedBlessings);
      recalculateClimate(this.cells, this.tiles);
      this.recomputeNetworks(false);
      this.lastEvent = { type: 'tile_erased', tileId };
      this.saveActivePlanet();
      this.emit();
      return preview;
    }

    tile.biome = biome;
    tile.placedTurn = this.turn;

    // Geothermal Bloom blessing: Volcano turns adjacent Deserts into Meadows
    if (biome === 'volcano' && hasBlessing(this.ownedBlessings, 'geothermal_bloom')) {
      for (const nbId of this.cells[tileId].neighbors) {
        if (this.tiles[nbId].biome === 'desert') {
          this.tiles[nbId].biome = 'meadow';
        }
      }
    }

    // Consume from hand in Voyage mode (only if not using an explicit test override)
    if (this.mode === 'voyage' && biomeOverride === undefined && this.hand.length > 0) {
      this.hand.splice(this.selectedHandIndex, 1);
      this.refillHand();
    }

    // Ley Resonance blessing: Pentagon tiles grant +2 bonus deck tiles
    if (this.cells[tileId].isPentagon && hasBlessing(this.ownedBlessings, 'ley_resonance')) {
      this.addBonusDeckTiles(2);
    }

    const evolutions = recalculateEvolutions(this.cells, this.tiles, this.ownedBlessings);

    // Monsoon Trade Winds: boosted coastal/wind tiles get instant moisture
    if (
      this.activeWorldEvent?.type === 'monsoon_winds' &&
      isMonsoonBoostedBiome(biome, tile.evolution)
    ) {
      applyRainBoost(this.tiles, tileId, 0.7);
    }

    recalculateClimate(this.cells, this.tiles);

    // Record newly triggered evolutions in the persistent Evolution Codex
    let codexUpdated = false;
    for (const evo of evolutions) {
      if (evo.to !== 'none' && !this.discoveredEvolutions.has(evo.to)) {
        this.discoveredEvolutions.add(evo.to);
        codexUpdated = true;
      }
    }
    if (codexUpdated) {
      this.saveMetaProgress();
    }

    // Update Flow Combo multiplier
    const isSynergistic =
      preview.tensions.length === 0 &&
      (preview.totalPoints >= 25 || evolutions.length > 0 || preview.synergyPoints >= 10);
    if (isSynergistic) {
      this.comboStreak++;
      const step = hasBlessing(this.ownedBlessings, 'flow_mastery') ? 2 : 1;
      this.flowPoints = Math.min(10, this.flowPoints + step);
    } else {
      this.comboStreak = 0;
      if (hasBlessing(this.ownedBlessings, 'flow_mastery') && this.flowPoints >= 1) {
        this.flowPoints = 1;
      } else {
        this.flowPoints = 0;
      }
    }

    const flow = computeFlowState(this.flowPoints, this.comboStreak);
    // Permanent +10% Score Multiplier per active Ley Line
    const leyLineScoreMultiplier = 1 + this.leyLines.length * 0.1;
    const awardedPoints = Math.round(preview.totalPoints * flow.multiplier * leyLineScoreMultiplier);
    this.score += awardedPoints;

    // Accumulate Living Resources (Vitality, Prosperity, Aether)
    this.resources = {
      vitality: this.resources.vitality + preview.resourceDelta.vitality,
      prosperity: this.resources.prosperity + preview.resourceDelta.prosperity,
      aether: this.resources.aether + preview.resourceDelta.aether,
    };

    // Charge Raincaller active power
    const maxCharge = this.getRaincallerMaxCharge();
    if (this.raincallerCharge < maxCharge) {
      this.raincallerCharge = Math.min(maxCharge, this.raincallerCharge + 1);
    }

    let latestEvent: PlanetEvent = {
      type: 'tile_placed',
      tileId,
      biome,
      points: awardedPoints,
      combo: this.comboStreak,
      flowMultiplier: flow.multiplier,
      evolutions,
      isPentagon: this.cells[tileId].isPentagon,
    };

    // Handle Perfect Ring Fit bonus tiles & log
    if (preview.perfectRingTileIds.length > 0) {
      const ringCount = preview.perfectRingTileIds.length;
      const bonusTiles = ringCount * PERFECT_RING_BONUS_TILES;
      const bonusAether = ringCount * PERFECT_RING_BONUS_AETHER;
      const bonusScore = ringCount * PERFECT_RING_BONUS_SCORE;
      this.addBonusDeckTiles(bonusTiles);
      this.captainsLog = {
        ...this.captainsLog,
        perfectRingsCompleted: this.captainsLog.perfectRingsCompleted + ringCount,
      };
      this.saveCaptainsLog();
      latestEvent = {
        type: 'perfect_ring',
        centerTileIds: preview.perfectRingTileIds,
        bonusScore,
        bonusTiles,
        bonusAether,
      };
    }

    // Handle Starfall Shard harvesting
    if (preview.starfallHarvested) {
      this.starfallShards = this.starfallShards.filter((s) => s.tileId !== tileId);
      const bonusTiles = this.activeTrial ? 0 : STARFALL_BONUS_TILES;
      this.addBonusDeckTiles(bonusTiles);
      latestEvent = {
        type: 'starfall_harvested',
        tileId,
        bonusScore: STARFALL_BONUS_SCORE,
        bonusTiles,
        bonusAether: STARFALL_BONUS_AETHER,
      };
    }

    // Recompute Macro Networks (Trade Routes, Ley Lines, Great Landmarks)
    const networkEvent = this.recomputeNetworks(true);
    if (networkEvent) {
      latestEvent = networkEvent;
    }

    // Evaluate World Wishes (Lantern Festival doubles reward tiles!)
    const { activeWishes, newlyCompleted } = evaluateWishes(this.cells, this.tiles, this.wishes);
    this.wishes = activeWishes;

    const wishTileMultiplier = this.activeWorldEvent?.type === 'lantern_festival' ? 2 : 1;
    for (const completedWish of newlyCompleted) {
      this.wishesCompleted++;
      this.score += completedWish.rewardHarmony * 5;
      const rewardTiles =
        getWishRewardTiles(completedWish, this.ownedBlessings) * wishTileMultiplier;
      this.addBonusDeckTiles(rewardTiles);
      latestEvent = { type: 'wish_completed', wish: completedWish };
    }

    // Spawn a fresh World Wish if room
    if (
      this.wishes.length < MAX_ACTIVE_WISHES &&
      (this.wishes.length === 0 || this.turn % 3 === 0 || newlyCompleted.length > 0)
    ) {
      const nextWish = generateWish(this.cells, this.tiles, this.wishes, this.rng, ++this.wishCounter);
      if (nextWish) this.wishes.push(nextWish);
    }

    // Tick down active Celestial World Event & Starfall Shards, and schedule next event every ~9 turns
    if (this.activeWorldEvent) {
      const nextRemaining = this.activeWorldEvent.turnsRemaining - 1;
      if (nextRemaining <= 0) {
        this.activeWorldEvent = null;
      } else {
        this.activeWorldEvent = { ...this.activeWorldEvent, turnsRemaining: nextRemaining };
      }
    }
    if (this.starfallShards.length > 0) {
      this.starfallShards = this.starfallShards
        .map((s) => ({ ...s, turnsRemaining: s.turnsRemaining - 1 }))
        .filter((s) => s.turnsRemaining > 0 && this.tiles[s.tileId].biome === null);
    }

    if (
      this.mode === 'voyage' &&
      this.activeWorldEvent === null &&
      this.turn > 0 &&
      this.turn % WORLD_EVENT_INTERVAL === 0
    ) {
      const nextEvent = pickNextWorldEvent(this.rng, this.lastWorldEventType, this.turn);
      this.activeWorldEvent = nextEvent;
      this.lastWorldEventType = nextEvent.type;
      let spawnedShards: StarfallShard[] = [];
      if (nextEvent.type === 'meteor_shower') {
        spawnedShards = spawnStarfallShards(
          this.cells,
          this.tiles,
          this.rng,
          2,
          WORLD_EVENT_DURATION,
        );
        this.starfallShards = spawnedShards;
      }
      latestEvent = {
        type: 'world_event_started',
        event: nextEvent,
        shards: spawnedShards,
      };
    }

    // Check Era Wonder unlocks & Era I-V progression
    const harmony = calculateHarmony(this.tiles, this.wishesCompleted, this.raincallerHarmonyBonus);
    for (let i = 0; i < this.wonders.length; i++) {
      const wonder = this.wonders[i];
      if (!wonder.unlocked && harmony >= wonder.threshold) {
        const unlockedWonder: EraWonder = { ...wonder, unlocked: true };
        this.wonders[i] = unlockedWonder;
        latestEvent = { type: 'wonder_unlocked', wonder: unlockedWonder };
      }
    }

    // Era Up + 1-of-3 Planet Blessing Draft
    const currentEraDef = this.getEraInfo();
    if (
      currentEraDef.nextThreshold !== null &&
      this.pendingBlessingDraft === null &&
      (harmony >= currentEraDef.nextThreshold ||
        (this.mode === 'voyage' && this.turn > 0 && this.turn >= this.era * 12))
    ) {
      this.era = Math.min(5, this.era + 1);
      const choices = rollBlessingChoices(this.ownedBlessings, this.rng, 3);
      if (choices.length > 0) {
        this.pendingBlessingDraft = choices;
        latestEvent = { type: 'era_up', era: this.getEraInfo(), choices };
      }
    }

    // Epoch Goal Bar -> 1-of-2 Tile Pack Draft (Voyage mode)
    const epochEvent = this.checkEpochAdvance();
    if (epochEvent) {
      latestEvent = epochEvent;
    }

    // Update Captain's Log live records (highestFlow, highestScore)
    this.updateCaptainsLogLive(flow.multiplier);

    // Check Planet Trial victory / failure first if a Trial is active
    if (this.activeTrial && !this.isComplete) {
      const progress = this.computeTrialProgress();
      if (progress?.completed) {
        this.isComplete = true;
        const finalStats = this.computeStats();
        this.recordCompletionRewards(finalStats);
        if (!this.captainsLog.completedTrials.includes(this.activeTrial.id)) {
          this.captainsLog = {
            ...this.captainsLog,
            completedTrials: [...this.captainsLog.completedTrials, this.activeTrial.id],
          };
          this.saveCaptainsLog();
        }
        latestEvent = { type: 'trial_won', trial: this.activeTrial, stats: finalStats };
      } else if (progress?.failed) {
        this.isComplete = true;
        const finalStats = this.computeStats();
        latestEvent = { type: 'planet_completed', stats: finalStats };
      }
    }

    // Check standard Voyage planet completion (don't end on empty deck if a Pack Draft is waiting, but always end if all 162 tiles are filled!)
    const placedCount = this.countPlacedTiles();
    if (
      !this.isComplete &&
      !this.activeTrial &&
      (placedCount >= this.cells.length ||
        (this.mode === 'voyage' && this.pendingPackDraft === null && this.getDeckRemaining() === 0))
    ) {
      this.isComplete = true;
      const finalStats = this.computeStats();
      this.recordCompletionRewards(finalStats);
      latestEvent = { type: 'planet_completed', stats: finalStats };
    }

    this.lastEvent = latestEvent;
    this.saveActivePlanet();
    this.emit();
    return preview;
  }

  /**
   * Selects 1 of the 2 pending Epoch Tile Packs and shuffles its biomes into the Voyage deck.
   */
  chooseTilePack(packId: TilePackId): boolean {
    if (!this.pendingPackDraft) return false;
    const chosen = this.pendingPackDraft.find((p) => p.id === packId);
    if (!chosen) return false;

    const additions = [...chosen.biomes];
    for (let i = additions.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = additions[i];
      additions[i] = additions[j];
      additions[j] = tmp;
    }

    this.deck.push(...additions);
    this.refillHand();
    this.pendingPackDraft = null;

    this.lastEvent = { type: 'pack_chosen', pack: chosen };
    this.saveActivePlanet();
    this.emit();
    return true;
  }

  /**
   * Selects 1 of the 3 pending Era Blessings and immediately applies its effects.
   */
  chooseBlessing(id: BlessingId): boolean {
    if (!this.pendingBlessingDraft) return false;
    const chosen = this.pendingBlessingDraft.find((b) => b.id === id);
    if (!chosen) return false;

    if (!this.ownedBlessings.includes(id)) {
      this.ownedBlessings.push(id);
    }
    this.pendingBlessingDraft = null;

    // Immediately re-evaluate evolutions, climate & networks with the new blessing
    const evolutions = recalculateEvolutions(this.cells, this.tiles, this.ownedBlessings);
    let codexUpdated = false;
    for (const evo of evolutions) {
      if (evo.to !== 'none' && !this.discoveredEvolutions.has(evo.to)) {
        this.discoveredEvolutions.add(evo.to);
        codexUpdated = true;
      }
    }
    if (codexUpdated) this.saveMetaProgress();

    recalculateClimate(this.cells, this.tiles);
    this.recomputeNetworks(true);

    // Clamp raincaller charge if Monsoon Blessing lowered maxCharge
    const maxCharge = this.getRaincallerMaxCharge();
    if (this.raincallerCharge > maxCharge) {
      this.raincallerCharge = maxCharge;
    }

    this.lastEvent = { type: 'blessing_chosen', blessing: chosen };
    this.saveActivePlanet();
    this.emit();
    return true;
  }

  /**
   * Tactical Aether Power 1 — Flux Reroll (2 Aether):
   * Cycles all cards in hand back into the deck, shuffles, and draws fresh cards.
   */
  useFluxReroll(): boolean {
    if (this.mode !== 'voyage' || this.isComplete) return false;
    if (this.deck.length === 0 || this.hand.length === 0) return false;

    const cost = AETHER_POWER_COSTS.flux;
    if (this.resources.aether < cost) return false;

    this.pushUndoSnapshot();
    this.resources = { ...this.resources, aether: this.resources.aether - cost };

    const returned = [...this.hand];
    this.hand = [];
    this.deck.push(...returned);
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = this.deck[i];
      this.deck[i] = this.deck[j];
      this.deck[j] = tmp;
    }
    this.refillHand();

    this.lastEvent = {
      type: 'power_used',
      powerId: 'flux',
      aetherCost: cost,
    };
    this.saveActivePlanet();
    this.emit();
    return true;
  }

  /**
   * Tactical Aether Power 2 — Raincaller (3 Aether, or free when charged / in Sandbox):
   * Summons rain over `tileId` + surrounding ring, irrigating soil, cooling Volcanoes,
   * and awarding Vitality, Harmony & Score.
   */
  triggerRaincaller(
    tileId: number,
  ): { affectedTileIds: number[]; harmonyBonus: number } | null {
    const cell = this.cells[tileId];
    if (!cell) return null;

    const maxCharge = this.getRaincallerMaxCharge();
    const hasFreeCharge = this.raincallerCharge >= maxCharge;
    const cost = AETHER_POWER_COSTS.raincaller;
    const canPayAether = this.resources.aether >= cost;

    if (this.mode !== 'sandbox' && !hasFreeCharge && !canPayAether) {
      return null;
    }

    this.pushUndoSnapshot();

    if (this.mode !== 'sandbox') {
      if (hasFreeCharge) {
        this.raincallerCharge = 0;
      } else {
        this.resources = { ...this.resources, aether: this.resources.aether - cost };
      }
    } else {
      this.raincallerCharge = 0;
    }

    const radius = hasBlessing(this.ownedBlessings, 'monsoon_blessing') ? 2 : 1;
    const dists = getTilesWithinSteps(this.cells, tileId, radius);
    const affectedTileIds = Array.from(dists.keys());

    for (const id of affectedTileIds) {
      applyRainBoost(this.tiles, id, 1.0);
    }

    recalculateClimate(this.cells, this.tiles);

    const harmonyBonus = radius === 2 ? 6 : 5;
    this.raincallerHarmonyBonus = Math.min(20, this.raincallerHarmonyBonus + harmonyBonus);
    this.score += harmonyBonus * 10;
    this.resources = {
      ...this.resources,
      vitality: this.resources.vitality + 3,
    };
    this.raincallerUses++;

    this.checkEpochAdvance();

    this.lastEvent = {
      type: 'raincaller_used',
      tileId,
      affectedTileIds,
      harmonyBonus,
    };
    this.saveActivePlanet();
    this.emit();
    return { affectedTileIds, harmonyBonus };
  }

  /**
   * Tactical Aether Power 3 — Awaken Surge (5 Aether, or free in Sandbox):
   * Targets any placed tile to rescore all its active synergies a second time and boost Flow!
   */
  useAwakenSurge(
    tileId: number,
  ): { bonusScore: number; affectedTileIds: number[] } | null {
    const cell = this.cells[tileId];
    const tile = this.tiles[tileId];
    if (!cell || !tile || tile.biome === null) return null;

    const cost = AETHER_POWER_COSTS.awaken;
    if (this.mode !== 'sandbox' && this.resources.aether < cost) return null;

    this.pushUndoSnapshot();

    const paidCost = this.mode === 'sandbox' ? 0 : cost;
    if (paidCost > 0) {
      this.resources = { ...this.resources, aether: this.resources.aether - paidCost };
    }

    const links = getTileSynergyLinks(this.cells, this.tiles, tileId, this.ownedBlessings);
    const linkPoints = links.reduce((sum, l) => sum + Math.max(0, l.points), 0);
    const evoOrLeyBoost = cell.isPentagon || tile.evolution !== 'none' ? 2 : 1;
    const rawBonus = (20 + linkPoints) * evoOrLeyBoost;

    // Boost Flow!
    this.comboStreak++;
    this.flowPoints = Math.min(10, this.flowPoints + 2);
    const flow = computeFlowState(this.flowPoints, this.comboStreak);
    const leyLineScoreMultiplier = 1 + this.leyLines.length * 0.1;
    const bonusScore = Math.round(rawBonus * flow.multiplier * leyLineScoreMultiplier);
    this.score += bonusScore;

    const affectedTileIds = [tileId, ...links.map((l) => l.toTileId)];

    this.updateCaptainsLogLive(flow.multiplier);
    this.checkEpochAdvance();

    this.lastEvent = {
      type: 'power_used',
      powerId: 'awaken',
      tileId,
      aetherCost: paidCost,
      bonusScore,
      affectedTileIds,
    };
    this.saveActivePlanet();
    this.emit();
    return { bonusScore, affectedTileIds };
  }

  /**
   * Starts one of the 5 handcrafted Planet Trials with its custom archetype, seed, and deck limit.
   */
  startTrial(trialId: TrialId): void {
    const trial = getTrialDefinition(trialId);
    this.initFreshPlanet({
      seed: trial.seed,
      mode: 'voyage',
      archetype: trial.archetype,
      starterTerrain: true,
      trial,
    });
    this.saveActivePlanet();
    this.emit();
  }

  getCaptainsLog(): CaptainsLog {
    return {
      ...this.captainsLog,
      bestScoresByArchetype: { ...this.captainsLog.bestScoresByArchetype },
      completedTrials: [...this.captainsLog.completedTrials],
    };
  }

  /**
   * Helper for deterministic testing / debugging of Celestial World Events.
   */
  triggerWorldEventForTest(type: WorldEventType): void {
    const event = createActiveWorldEvent(type, this.turn, WORLD_EVENT_DURATION);
    this.activeWorldEvent = event;
    this.lastWorldEventType = type;
    if (type === 'meteor_shower') {
      this.starfallShards = spawnStarfallShards(
        this.cells,
        this.tiles,
        this.rng,
        2,
        WORLD_EVENT_DURATION,
      );
    } else {
      this.starfallShards = [];
    }
    this.lastEvent = {
      type: 'world_event_started',
      event,
      shards: [...this.starfallShards],
    };
    this.emit();
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;

    this.tiles = prev.tiles;
    this.hand = prev.hand;
    this.selectedHandIndex = prev.selectedHandIndex;
    this.holdSlot = prev.holdSlot;
    this.deck = prev.deck;
    this.wishes = prev.wishes;
    this.wonders = prev.wonders;
    this.score = prev.score;
    this.wishesCompleted = prev.wishesCompleted;
    this.comboStreak = prev.comboStreak;
    this.flowPoints = prev.flowPoints;
    this.era = prev.era;
    this.epoch = prev.epoch;
    this.epochGoal = prev.epochGoal;
    this.epochPrevGoal = prev.epochPrevGoal;
    this.pendingPackDraft = prev.pendingPackDraft;
    this.resources = { ...prev.resources };
    this.rewardedTradeRouteIds = new Set(prev.rewardedTradeRouteIds);
    this.rewardedLeyLineIds = new Set(prev.rewardedLeyLineIds);
    this.rewardedLandmarkIds = new Set(prev.rewardedLandmarkIds);
    this.activeWorldEvent = prev.activeWorldEvent;
    this.lastWorldEventType = prev.lastWorldEventType;
    this.starfallShards = prev.starfallShards;
    this.ownedBlessings = prev.ownedBlessings;
    this.pendingBlessingDraft = prev.pendingBlessingDraft;
    this.raincallerCharge = prev.raincallerCharge;
    this.raincallerUses = prev.raincallerUses;
    this.raincallerHarmonyBonus = prev.raincallerHarmonyBonus;
    this.turn = prev.turn;
    this.isComplete = prev.isComplete;

    recalculateClimate(this.cells, this.tiles);
    this.recomputeNetworks(false);
    this.lastEvent = { type: 'undo' };
    this.saveActivePlanet();
    this.emit();
    return true;
  }

  applyRain(tileId: number, amount = 0.65): void {
    applyRainBoost(this.tiles, tileId, amount);
    recalculateClimate(this.cells, this.tiles);
  }

  tickClimate(dtSeconds: number): void {
    if (decayRainBoost(this.tiles, dtSeconds)) {
      recalculateClimate(this.cells, this.tiles);
    }
  }

  newPlanet(options?: {
    seed?: number;
    mode?: GameMode;
    archetype?: PlanetArchetype;
    starterTerrain?: boolean;
  }): void {
    const nextArchetype = options?.archetype ?? 'archipelago';
    const nextMode = options?.mode ?? this.mode;
    const useStarter =
      options?.starterTerrain !== undefined
        ? options.starterTerrain
        : options?.archetype !== undefined;

    this.initFreshPlanet({
      seed: options?.seed ?? (nextArchetype === 'daily' ? undefined : Math.floor(Math.random() * 1_000_000_000)),
      mode: nextMode,
      archetype: nextArchetype,
      starterTerrain: useStarter,
      trial: null,
    });
    this.saveActivePlanet();
    this.emit();
  }

  getThemeUnlocks(): ThemeUnlockInfo[] {
    return THEME_DEFS.map((def) => ({
      ...def,
      unlocked: this.totalStars >= def.requiredStars,
    }));
  }

  setCosmeticTheme(theme: CosmeticThemeId): boolean {
    const info = this.getThemeUnlocks().find((t) => t.id === theme);
    if (!info || !info.unlocked) return false;
    this.selectedTheme = theme;
    this.saveMetaProgress();
    this.lastEvent = { type: 'theme_changed', theme };
    this.emit();
    return true;
  }

  hasActiveSave(): boolean {
    if (!this.storage) return false;
    try {
      return Boolean(this.storage.getItem(ACTIVE_STORAGE_KEY));
    } catch {
      return false;
    }
  }

  private getRaincallerMaxCharge(): number {
    return hasBlessing(this.ownedBlessings, 'monsoon_blessing') ? 4 : 6;
  }

  private getEraInfo(): EraInfo {
    const idx = Math.max(0, Math.min(ERA_DEFS.length - 1, this.era - 1));
    return ERA_DEFS[idx];
  }

  private getActivePowerState(): ActivePowerState {
    const maxCharge = this.getRaincallerMaxCharge();
    return {
      id: 'raincaller',
      name: 'Raincaller',
      charge: Math.min(this.raincallerCharge, maxCharge),
      maxCharge,
      ready: this.raincallerCharge >= maxCharge || this.mode === 'sandbox',
      usesCount: this.raincallerUses,
    };
  }

  private getCodexProgress(): CodexProgress {
    const unlockedThemes = this.getThemeUnlocks()
      .filter((t) => t.unlocked)
      .map((t) => t.id);

    return {
      discoveredEvolutions: Array.from(this.discoveredEvolutions),
      totalEvolutions: ALL_EVOLUTIONS.length,
      totalStars: this.totalStars,
      planetsCompleted: this.planetsCompleted,
      unlockedThemes,
      selectedTheme: this.selectedTheme,
    };
  }

  private computeTrialProgress(): TrialProgress | null {
    if (!this.activeTrial) return null;
    return evaluateTrialProgress(this.activeTrial, {
      cells: this.cells,
      tiles: this.tiles,
      tradeRoutes: this.tradeRoutes,
      leyLines: this.leyLines,
      resources: this.resources,
      era: this.era,
      deckRemaining: this.getDeckRemaining(),
    });
  }

  private updateCaptainsLogLive(flowMultiplier: number): void {
    let changed = false;
    let highestScore = this.captainsLog.highestScore;
    let highestFlow = this.captainsLog.highestFlow;
    const bestScores = { ...this.captainsLog.bestScoresByArchetype };

    if (this.score > highestScore) {
      highestScore = this.score;
      changed = true;
    }
    if (this.mode === 'voyage' && this.score > (bestScores[this.archetype] ?? 0)) {
      bestScores[this.archetype] = this.score;
      changed = true;
    }
    if (flowMultiplier > highestFlow) {
      highestFlow = flowMultiplier;
      changed = true;
    }

    if (changed) {
      this.captainsLog = {
        ...this.captainsLog,
        highestScore,
        highestFlow,
        bestScoresByArchetype: bestScores,
      };
      this.saveCaptainsLog();
    }
  }

  private recordCompletionRewards(stats: PlanetStats): void {
    if (this.completionRecorded) return;
    this.completionRecorded = true;
    const earned = Math.max(1, stats.masteryStars);
    this.totalStars += earned;
    this.planetsCompleted++;
    this.saveMetaProgress();

    const bestScores = { ...this.captainsLog.bestScoresByArchetype };
    if (stats.score > (bestScores[this.archetype] ?? 0)) {
      bestScores[this.archetype] = stats.score;
    }
    this.captainsLog = {
      ...this.captainsLog,
      bestScoresByArchetype: bestScores,
      highestScore: Math.max(this.captainsLog.highestScore, stats.score),
      totalVoyages: this.captainsLog.totalVoyages + 1,
    };
    this.saveCaptainsLog();
  }

  private countPlacedTiles(): number {
    let count = 0;
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i].biome !== null) count++;
    }
    return count;
  }

  private getDeckRemaining(): number {
    return this.deck.length + this.hand.length + (this.holdSlot !== null ? 1 : 0);
  }

  private computeStats(): PlanetStats {
    const biomeCounts: Record<BiomeType, number> = {
      ocean: 0,
      meadow: 0,
      forest: 0,
      mountain: 0,
      desert: 0,
      village: 0,
      windmill: 0,
      observatory: 0,
      volcano: 0,
      sanctuary: 0,
    };
    const evolutionCounts: Partial<Record<EvolutionState, number>> = {};
    let tilesPlaced = 0;

    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (t.biome !== null) {
        tilesPlaced++;
        biomeCounts[t.biome]++;
      }
      if (t.evolution !== 'none') {
        evolutionCounts[t.evolution] = (evolutionCounts[t.evolution] ?? 0) + 1;
      }
    }

    const harmony = calculateHarmony(this.tiles, this.wishesCompleted, this.raincallerHarmonyBonus);
    const flow = computeFlowState(this.flowPoints, this.comboStreak);

    return {
      score: this.score,
      harmony,
      tilesPlaced,
      totalTiles: this.cells.length,
      biodiversity: calculateBiodiversity(this.tiles),
      population: calculatePopulation(this.tiles),
      wishesCompleted: this.wishesCompleted,
      comboStreak: this.comboStreak,
      flowMultiplier: flow.multiplier,
      era: this.era,
      masteryStars: calculateMasteryStars(harmony, this.score),
      biomeCounts,
      evolutionCounts,
    };
  }

  getSnapshot(): PlanetSnapshot {
    const flow = computeFlowState(this.flowPoints, this.comboStreak);
    const blessings = this.ownedBlessings.map((id) => getBlessing(id));

    return {
      seed: this.seed,
      planetName: this.planetName,
      archetype: this.archetype,
      dailyDateKey: this.dailyDateKey,
      mode: this.mode,
      turn: this.turn,
      tiles: this.tiles.map((t) => ({ ...t })),
      hand: [...this.hand],
      selectedHandIndex: this.selectedHandIndex,
      selectedSandboxBiome: this.selectedSandboxBiome,
      holdSlot: this.holdSlot,
      deckRemaining: this.getDeckRemaining(),
      wishes: this.wishes.map((w) => ({ ...w })),
      wonders: this.wonders.map((w) => ({ ...w })),
      era: this.getEraInfo(),
      epoch: this.epoch,
      epochGoal: this.epochGoal,
      epochPrevGoal: this.epochPrevGoal,
      pendingPackDraft: this.pendingPackDraft ? [...this.pendingPackDraft] : null,
      resources: { ...this.resources },
      tradeRoutes: this.tradeRoutes.map((r) => ({ ...r, tileIds: [...r.tileIds] })),
      leyLines: this.leyLines.map((l) => ({ ...l, tileIds: [...l.tileIds] })),
      greatLandmarks: this.greatLandmarks.map((g) => ({ ...g, tileIds: [...g.tileIds] })),
      activeWorldEvent: this.activeWorldEvent ? { ...this.activeWorldEvent } : null,
      starfallShards: this.starfallShards.map((s) => ({ ...s })),
      activeTrial: this.activeTrial,
      trialProgress: this.computeTrialProgress(),
      captainsLog: this.getCaptainsLog(),
      flow,
      blessings,
      activeBlessings: [...this.ownedBlessings],
      pendingBlessingDraft: this.pendingBlessingDraft ? [...this.pendingBlessingDraft] : null,
      activePower: this.getActivePowerState(),
      codex: this.getCodexProgress(),
      selectedTheme: this.selectedTheme,
      stats: this.computeStats(),
      canUndo: this.undoStack.length > 0,
      isComplete: this.isComplete,
      lastEvent: this.lastEvent,
    };
  }

  subscribe(listener: PlanetListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private saveMetaProgress(): void {
    if (!this.storage) return;
    const payload: PersistedMetaState = {
      discoveredEvolutions: Array.from(this.discoveredEvolutions),
      totalStars: this.totalStars,
      planetsCompleted: this.planetsCompleted,
      selectedTheme: this.selectedTheme,
    };
    try {
      this.storage.setItem(META_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }

  private loadMetaProgress(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(META_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedMetaState>;
      if (Array.isArray(parsed.discoveredEvolutions)) {
        for (const evo of parsed.discoveredEvolutions) {
          if ((ALL_EVOLUTIONS as readonly string[]).includes(evo)) {
            this.discoveredEvolutions.add(evo as DiscoveredEvolution);
          }
        }
      }
      if (typeof parsed.totalStars === 'number' && Number.isFinite(parsed.totalStars)) {
        this.totalStars = Math.max(0, Math.floor(parsed.totalStars));
      }
      if (typeof parsed.planetsCompleted === 'number' && Number.isFinite(parsed.planetsCompleted)) {
        this.planetsCompleted = Math.max(0, Math.floor(parsed.planetsCompleted));
      }
      if (
        parsed.selectedTheme === 'classic' ||
        parsed.selectedTheme === 'sakura' ||
        parsed.selectedTheme === 'autumn' ||
        parsed.selectedTheme === 'biolume'
      ) {
        this.selectedTheme = parsed.selectedTheme;
      }
    } catch {
      // Ignore malformed storage
    }
  }

  private saveCaptainsLog(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(CAPTAINS_LOG_STORAGE_KEY, JSON.stringify(this.captainsLog));
    } catch {
      // Ignore quota errors
    }
  }

  private loadCaptainsLog(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(CAPTAINS_LOG_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<CaptainsLog>;
      this.captainsLog = {
        bestScoresByArchetype:
          parsed.bestScoresByArchetype && typeof parsed.bestScoresByArchetype === 'object'
            ? { ...parsed.bestScoresByArchetype }
            : {},
        highestScore:
          typeof parsed.highestScore === 'number' && Number.isFinite(parsed.highestScore)
            ? Math.max(0, Math.floor(parsed.highestScore))
            : 0,
        longestTradeRoute:
          typeof parsed.longestTradeRoute === 'number' && Number.isFinite(parsed.longestTradeRoute)
            ? Math.max(0, Math.floor(parsed.longestTradeRoute))
            : 0,
        highestFlow:
          typeof parsed.highestFlow === 'number' && Number.isFinite(parsed.highestFlow)
            ? Math.max(1, parsed.highestFlow)
            : 1,
        perfectRingsCompleted:
          typeof parsed.perfectRingsCompleted === 'number' &&
          Number.isFinite(parsed.perfectRingsCompleted)
            ? Math.max(0, Math.floor(parsed.perfectRingsCompleted))
            : 0,
        completedTrials: Array.isArray(parsed.completedTrials)
          ? [...parsed.completedTrials]
          : [],
        totalVoyages:
          typeof parsed.totalVoyages === 'number' && Number.isFinite(parsed.totalVoyages)
            ? Math.max(0, Math.floor(parsed.totalVoyages))
            : 0,
      };
    } catch {
      this.captainsLog = createEmptyCaptainsLog();
    }
  }

  saveActivePlanet(): void {
    if (!this.storage) return;
    const payload: PersistedActiveState = {
      seed: this.seed,
      planetId: this.planetId,
      planetName: this.planetName,
      archetype: this.archetype,
      dailyDateKey: this.dailyDateKey,
      createdAt: this.createdAt,
      mode: this.mode,
      turn: this.turn,
      score: this.score,
      wishesCompleted: this.wishesCompleted,
      comboStreak: this.comboStreak,
      flowPoints: this.flowPoints,
      era: this.era,
      epoch: this.epoch,
      epochGoal: this.epochGoal,
      epochPrevGoal: this.epochPrevGoal,
      pendingPackDraft: this.pendingPackDraft ? this.pendingPackDraft.map((p) => p.id) : null,
      resources: { ...this.resources },
      rewardedTradeRouteIds: Array.from(this.rewardedTradeRouteIds),
      rewardedLeyLineIds: Array.from(this.rewardedLeyLineIds),
      rewardedLandmarkIds: Array.from(this.rewardedLandmarkIds),
      activeWorldEvent: this.activeWorldEvent ? { ...this.activeWorldEvent } : null,
      lastWorldEventType: this.lastWorldEventType,
      starfallShards: this.starfallShards.map((s) => ({ ...s })),
      activeTrialId: this.activeTrial ? this.activeTrial.id : null,
      ownedBlessings: [...this.ownedBlessings],
      pendingBlessingDraft: this.pendingBlessingDraft
        ? this.pendingBlessingDraft.map((b) => b.id)
        : null,
      raincallerCharge: this.raincallerCharge,
      raincallerUses: this.raincallerUses,
      raincallerHarmonyBonus: this.raincallerHarmonyBonus,
      hand: [...this.hand],
      selectedHandIndex: this.selectedHandIndex,
      holdSlot: this.holdSlot,
      deck: [...this.deck],
      wishes: this.wishes,
      unlockedWonders: this.wonders.filter((w) => w.unlocked).map((w) => w.id),
      tiles: this.tiles
        .filter((t): t is TileState & { biome: BiomeType } => t.biome !== null)
        .map((t) => ({ id: t.id, biome: t.biome, placedTurn: t.placedTurn })),
    };

    try {
      this.storage.setItem(ACTIVE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors in restricted storage environments
    }
  }

  loadActivePlanet(): boolean {
    if (!this.storage) return false;
    try {
      const raw = this.storage.getItem(ACTIVE_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as PersistedActiveState;
      if (!parsed || !Array.isArray(parsed.tiles)) return false;

      this.seed = (parsed.seed ?? 1) >>> 0;
      this.planetId = parsed.planetId || `planet_${this.seed}`;
      this.planetName = parsed.planetName || generatePlanetName(this.seed);
      this.archetype = parsed.archetype ?? 'archipelago';
      this.dailyDateKey = parsed.dailyDateKey ?? null;
      this.createdAt = parsed.createdAt || Date.now();
      this.rng = mulberry32(this.seed + (parsed.turn ?? 0));
      this.mode = parsed.mode === 'sandbox' ? 'sandbox' : 'voyage';
      this.turn = parsed.turn ?? 0;
      this.score = parsed.score ?? 0;
      this.wishesCompleted = parsed.wishesCompleted ?? 0;
      this.comboStreak = parsed.comboStreak ?? 0;
      this.flowPoints = parsed.flowPoints ?? 0;
      this.era = Math.max(1, Math.min(5, parsed.era ?? 1));
      this.epoch = Math.max(1, parsed.epoch ?? 1);
      this.epochGoal = parsed.epochGoal ?? getEpochThreshold(this.epoch);
      this.epochPrevGoal = parsed.epochPrevGoal ?? (this.epoch > 1 ? getEpochThreshold(this.epoch - 1) : 0);
      this.pendingPackDraft = Array.isArray(parsed.pendingPackDraft)
        ? parsed.pendingPackDraft
            .map((id) => getTilePack(id))
            .filter((p): p is TilePack => Boolean(p))
        : null;
      if (this.pendingPackDraft && this.pendingPackDraft.length === 0) {
        this.pendingPackDraft = null;
      }
      this.resources = parsed.resources
        ? {
            vitality: parsed.resources.vitality ?? 0,
            prosperity: parsed.resources.prosperity ?? 0,
            aether: parsed.resources.aether ?? STARTING_AETHER,
          }
        : { vitality: 0, prosperity: 0, aether: STARTING_AETHER };
      this.rewardedTradeRouteIds = new Set(parsed.rewardedTradeRouteIds ?? []);
      this.rewardedLeyLineIds = new Set(parsed.rewardedLeyLineIds ?? []);
      this.rewardedLandmarkIds = new Set(parsed.rewardedLandmarkIds ?? []);
      this.activeWorldEvent = parsed.activeWorldEvent ?? null;
      this.lastWorldEventType = parsed.lastWorldEventType ?? null;
      this.starfallShards = Array.isArray(parsed.starfallShards) ? parsed.starfallShards : [];
      this.activeTrial = parsed.activeTrialId ? getTrialDefinition(parsed.activeTrialId) : null;

      this.ownedBlessings = Array.isArray(parsed.ownedBlessings)
        ? parsed.ownedBlessings.filter((b): b is BlessingId => Boolean(getBlessing(b)))
        : [];
      this.pendingBlessingDraft = Array.isArray(parsed.pendingBlessingDraft)
        ? parsed.pendingBlessingDraft
            .map((id) => getBlessing(id))
            .filter((b): b is PlanetBlessing => Boolean(b))
        : null;
      if (this.pendingBlessingDraft && this.pendingBlessingDraft.length === 0) {
        this.pendingBlessingDraft = null;
      }
      this.raincallerCharge = parsed.raincallerCharge ?? 0;
      this.raincallerUses = parsed.raincallerUses ?? 0;
      this.raincallerHarmonyBonus = parsed.raincallerHarmonyBonus ?? 0;

      this.hand = Array.isArray(parsed.hand) ? parsed.hand.filter(isBiomeType) : [];
      this.selectedHandIndex = Math.max(
        0,
        Math.min(parsed.selectedHandIndex ?? 0, Math.max(0, this.hand.length - 1)),
      );
      this.holdSlot = parsed.holdSlot && isBiomeType(parsed.holdSlot) ? parsed.holdSlot : null;
      this.deck = Array.isArray(parsed.deck) ? parsed.deck.filter(isBiomeType) : [];
      this.wishes = Array.isArray(parsed.wishes) ? parsed.wishes : [];
      this.undoStack = [];

      const unlockedSet = new Set(parsed.unlockedWonders ?? []);
      this.wonders = createInitialWonders().map((w) => ({
        ...w,
        unlocked: unlockedSet.has(w.id),
      }));

      this.tiles = this.cells.map((cell) => ({
        id: cell.id,
        biome: null,
        evolution: 'none',
        temperature: 0.5,
        moisture: 0.2,
        rainBoost: 0,
        placedTurn: -1,
      }));

      for (const entry of parsed.tiles) {
        if (entry.id >= 0 && entry.id < this.tiles.length && isBiomeType(entry.biome)) {
          this.tiles[entry.id].biome = entry.biome;
          this.tiles[entry.id].placedTurn = entry.placedTurn ?? 0;
        }
      }

      recalculateEvolutions(this.cells, this.tiles, this.ownedBlessings);
      recalculateClimate(this.cells, this.tiles);
      this.recomputeNetworks(false);

      const placed = this.countPlacedTiles();
      const trialProg = this.computeTrialProgress();
      this.isComplete =
        placed >= this.cells.length ||
        Boolean(trialProg?.completed || trialProg?.failed) ||
        (this.mode === 'voyage' && this.pendingPackDraft === null && this.getDeckRemaining() === 0);
      this.completionRecorded = this.isComplete;
      this.lastEvent = null;
      return true;
    } catch {
      return false;
    }
  }

  saveToGallery(customName?: string): SavedPlanet {
    if (customName && customName.trim()) {
      this.planetName = customName.trim().slice(0, 32);
    }

    const stats = this.computeStats();
    const entry: SavedPlanet = {
      id: this.planetId,
      name: this.planetName,
      seed: this.seed,
      archetype: this.archetype,
      createdAt: this.createdAt,
      updatedAt: Date.now(),
      mode: this.mode,
      stats,
      tiles: this.tiles
        .filter((t): t is TileState & { biome: BiomeType } => t.biome !== null)
        .map((t) => ({ id: t.id, biome: t.biome, placedTurn: t.placedTurn })),
      blessings: [...this.ownedBlessings],
      masteryStars: stats.masteryStars,
    };

    if (this.storage) {
      const gallery = this.getGallery().filter((p) => p.id !== entry.id);
      gallery.unshift(entry);
      try {
        this.storage.setItem(GALLERY_STORAGE_KEY, JSON.stringify(gallery.slice(0, 24)));
      } catch {
        // Ignore quota errors
      }
    }

    return entry;
  }

  getGallery(): SavedPlanet[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(GALLERY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SavedPlanet[]) : [];
    } catch {
      return [];
    }
  }

  loadFromGallery(planetId: string): boolean {
    const saved = this.getGallery().find((p) => p.id === planetId);
    if (!saved) return false;

    this.seed = saved.seed >>> 0;
    this.planetId = saved.id;
    this.planetName = saved.name;
    this.archetype = saved.archetype ?? 'archipelago';
    this.dailyDateKey = null;
    this.createdAt = saved.createdAt;
    this.rng = mulberry32(this.seed);
    this.mode = 'sandbox';
    this.turn = saved.tiles.length;
    this.score = saved.stats.score;
    this.wishesCompleted = saved.stats.wishesCompleted;
    this.comboStreak = 0;
    this.flowPoints = 0;
    this.era = saved.stats.era ?? 1;
    this.epoch = 1;
    this.epochPrevGoal = 0;
    this.epochGoal = getEpochThreshold(1);
    this.pendingPackDraft = null;
    this.resources = { vitality: 0, prosperity: 0, aether: STARTING_AETHER };
    this.activeWorldEvent = null;
    this.lastWorldEventType = null;
    this.starfallShards = [];
    this.activeTrial = null;
    this.ownedBlessings = Array.isArray(saved.blessings) ? [...saved.blessings] : [];
    this.pendingBlessingDraft = null;
    this.raincallerCharge = 0;
    this.raincallerUses = 0;
    this.raincallerHarmonyBonus = 0;
    this.undoStack = [];
    this.wishes = [];
    this.holdSlot = null;
    this.deck = [];
    this.hand = [];

    this.tiles = this.cells.map((cell) => ({
      id: cell.id,
      biome: null,
      evolution: 'none',
      temperature: 0.5,
      moisture: 0.2,
      rainBoost: 0,
      placedTurn: -1,
    }));

    for (const entry of saved.tiles) {
      if (entry.id >= 0 && entry.id < this.tiles.length && isBiomeType(entry.biome)) {
        this.tiles[entry.id].biome = entry.biome;
        this.tiles[entry.id].placedTurn = entry.placedTurn;
      }
    }

    recalculateEvolutions(this.cells, this.tiles, this.ownedBlessings);
    recalculateClimate(this.cells, this.tiles);
    this.recomputeNetworks(false);

    const harmony = calculateHarmony(this.tiles, this.wishesCompleted);
    this.wonders = createInitialWonders().map((w) => ({
      ...w,
      unlocked: harmony >= w.threshold,
    }));

    this.isComplete = false;
    this.completionRecorded = false;
    this.lastEvent = { type: 'planet_reset', seed: this.seed, archetype: this.archetype };
    this.saveActivePlanet();
    this.emit();
    return true;
  }

  deleteFromGallery(planetId: string): void {
    if (!this.storage) return;
    const next = this.getGallery().filter((p) => p.id !== planetId);
    try {
      this.storage.setItem(GALLERY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
}

function isBiomeType(value: unknown): value is BiomeType {
  return typeof value === 'string' && (ALL_BIOMES as readonly string[]).includes(value);
}
