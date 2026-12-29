import { mulberry32, PLANET_GRID } from '../math/geodesic';
import {
  applyRainBoost,
  calculateBiodiversity,
  calculateHarmony,
  decayRainBoost,
  recalculateClimate,
} from './climate';
import { previewPlacement, recalculateEvolutions } from './synergy';
import {
  ALL_BIOMES,
  type BiomeType,
  type EraWonder,
  type EvolutionState,
  type GameMode,
  type PlacementPreview,
  type PlanetEvent,
  type PlanetSnapshot,
  type PlanetStats,
  type SavedPlanet,
  type SavedTileEntry,
  type TileCell,
  type TileState,
  type WorldWish,
} from './types';
import { evaluateWishes, generateWish } from './wishes';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const ACTIVE_STORAGE_KEY = 'orbita_active_planet_v1';
const GALLERY_STORAGE_KEY = 'orbita_gallery_v1';
const INITIAL_VOYAGE_TILES = 36;
const HAND_SIZE = 3;
const MAX_ACTIVE_WISHES = 2;
const MAX_UNDO_DEPTH = 30;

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
  { biome: 'ocean', weight: 19 },
  { biome: 'meadow', weight: 19 },
  { biome: 'forest', weight: 18 },
  { biome: 'village', weight: 13 },
  { biome: 'mountain', weight: 11 },
  { biome: 'windmill', weight: 8 },
  { biome: 'desert', weight: 7 },
  { biome: 'observatory', weight: 5 },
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

function drawWeightedBiome(rng: () => number): BiomeType {
  let roll = rng() * TOTAL_BIOME_WEIGHT;
  for (const entry of BIOME_WEIGHTS) {
    roll -= entry.weight;
    if (roll <= 0) return entry.biome;
  }
  return 'meadow';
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
  turn: number;
  isComplete: boolean;
}

interface PersistedActiveState {
  seed: number;
  planetId: string;
  planetName: string;
  createdAt: number;
  mode: GameMode;
  turn: number;
  score: number;
  wishesCompleted: number;
  comboStreak: number;
  hand: BiomeType[];
  selectedHandIndex: number;
  holdSlot: BiomeType | null;
  deck: BiomeType[];
  wishes: WorldWish[];
  unlockedWonders: string[];
  tiles: SavedTileEntry[];
}

export interface PlanetStateOptions {
  seed?: number;
  mode?: GameMode;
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
  private createdAt = Date.now();
  private rng: () => number = mulberry32(1);
  private mode: GameMode = 'voyage';
  private turn = 0;
  private score = 0;
  private wishesCompleted = 0;
  private comboStreak = 0;
  private wishCounter = 0;
  private isComplete = false;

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

  constructor(options: PlanetStateOptions = {}) {
    this.cells = options.cells ?? PLANET_GRID;
    this.storage =
      options.storage !== undefined
        ? options.storage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;

    if (options.autoLoad && this.loadActivePlanet()) {
      return;
    }

    this.initFreshPlanet(options.seed ?? Math.floor(Date.now() % 1_000_000_000), options.mode ?? 'voyage');
  }

  private initFreshPlanet(seed: number, mode: GameMode): void {
    this.seed = seed >>> 0;
    this.planetId = `planet_${this.seed}_${Date.now()}`;
    this.planetName = generatePlanetName(this.seed);
    this.createdAt = Date.now();
    this.rng = mulberry32(this.seed);
    this.mode = mode;
    this.turn = 0;
    this.score = 0;
    this.wishesCompleted = 0;
    this.comboStreak = 0;
    this.wishCounter = 0;
    this.isComplete = false;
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

    // Build initial Voyage deck of 36 tiles (3 drawn into hand + 33 in deck)
    this.deck = [];
    for (let i = 0; i < INITIAL_VOYAGE_TILES; i++) {
      this.deck.push(drawWeightedBiome(this.rng));
    }
    this.hand = [];
    this.refillHand();

    recalculateClimate(this.cells, this.tiles);

    this.wishes = [];
    const firstWish = generateWish(this.cells, this.tiles, this.wishes, this.rng, ++this.wishCounter);
    if (firstWish) this.wishes.push(firstWish);

    this.lastEvent = { type: 'planet_reset', seed: this.seed };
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
    return previewPlacement(this.cells, this.tiles, tileId, biome, allowOverwrite);
  }

  placeTile(tileId: number, biomeOverride?: BiomeType | null): PlacementPreview | null {
    const biome = biomeOverride !== undefined ? biomeOverride : this.getActiveBiome();
    const allowOverwrite = this.mode === 'sandbox';
    const preview = previewPlacement(this.cells, this.tiles, tileId, biome, allowOverwrite);
    if (!preview.valid) return null;

    this.pushUndoSnapshot();
    this.turn++;

    const tile = this.tiles[tileId];
    if (biome === null) {
      // Sandbox eraser
      tile.biome = null;
      tile.evolution = 'none';
      tile.placedTurn = -1;
      recalculateEvolutions(this.cells, this.tiles);
      recalculateClimate(this.cells, this.tiles);
      this.lastEvent = { type: 'tile_erased', tileId };
      this.saveActivePlanet();
      this.emit();
      return preview;
    }

    tile.biome = biome;
    tile.placedTurn = this.turn;

    // Consume from hand in Voyage mode (only if not using an explicit test override or hand matches)
    if (this.mode === 'voyage' && biomeOverride === undefined && this.hand.length > 0) {
      this.hand.splice(this.selectedHandIndex, 1);
      this.refillHand();
    }

    const evolutions = recalculateEvolutions(this.cells, this.tiles);
    recalculateClimate(this.cells, this.tiles);

    if (preview.synergyPoints > 0 || evolutions.length > 0) {
      this.comboStreak++;
    } else {
      this.comboStreak = 0;
    }

    this.score += preview.totalPoints;

    // Evaluate World Wishes
    const { activeWishes, newlyCompleted } = evaluateWishes(this.cells, this.tiles, this.wishes);
    this.wishes = activeWishes;

    let latestEvent: PlanetEvent = {
      type: 'tile_placed',
      tileId,
      biome,
      points: preview.totalPoints,
      combo: this.comboStreak,
      evolutions,
      isPentagon: this.cells[tileId].isPentagon,
    };

    for (const completedWish of newlyCompleted) {
      this.wishesCompleted++;
      this.score += completedWish.rewardHarmony * 5;
      for (let i = 0; i < completedWish.rewardTiles; i++) {
        this.deck.push(drawWeightedBiome(this.rng));
      }
      this.refillHand();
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

    // Check Era Wonder unlocks
    const harmony = calculateHarmony(this.tiles, this.wishesCompleted);
    for (let i = 0; i < this.wonders.length; i++) {
      const wonder = this.wonders[i];
      if (!wonder.unlocked && harmony >= wonder.threshold) {
        const unlockedWonder: EraWonder = { ...wonder, unlocked: true };
        this.wonders[i] = unlockedWonder;
        latestEvent = { type: 'wonder_unlocked', wonder: unlockedWonder };
      }
    }

    // Check planet completion
    const placedCount = this.countPlacedTiles();
    if (
      !this.isComplete &&
      (placedCount >= this.cells.length || (this.mode === 'voyage' && this.getDeckRemaining() === 0))
    ) {
      this.isComplete = true;
      latestEvent = { type: 'planet_completed', stats: this.computeStats() };
    }

    this.lastEvent = latestEvent;
    this.saveActivePlanet();
    this.emit();
    return preview;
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
    this.turn = prev.turn;
    this.isComplete = prev.isComplete;

    recalculateClimate(this.cells, this.tiles);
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

  newPlanet(options?: { seed?: number; mode?: GameMode }): void {
    const nextSeed = options?.seed ?? Math.floor(Math.random() * 1_000_000_000);
    const nextMode = options?.mode ?? this.mode;
    this.initFreshPlanet(nextSeed, nextMode);
    this.saveActivePlanet();
    this.emit();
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

    return {
      score: this.score,
      harmony: calculateHarmony(this.tiles, this.wishesCompleted),
      tilesPlaced,
      totalTiles: this.cells.length,
      biodiversity: calculateBiodiversity(this.tiles),
      wishesCompleted: this.wishesCompleted,
      comboStreak: this.comboStreak,
      biomeCounts,
      evolutionCounts,
    };
  }

  getSnapshot(): PlanetSnapshot {
    return {
      seed: this.seed,
      planetName: this.planetName,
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

  saveActivePlanet(): void {
    if (!this.storage) return;
    const payload: PersistedActiveState = {
      seed: this.seed,
      planetId: this.planetId,
      planetName: this.planetName,
      createdAt: this.createdAt,
      mode: this.mode,
      turn: this.turn,
      score: this.score,
      wishesCompleted: this.wishesCompleted,
      comboStreak: this.comboStreak,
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
      this.createdAt = parsed.createdAt || Date.now();
      this.rng = mulberry32(this.seed + (parsed.turn ?? 0));
      this.mode = parsed.mode === 'sandbox' ? 'sandbox' : 'voyage';
      this.turn = parsed.turn ?? 0;
      this.score = parsed.score ?? 0;
      this.wishesCompleted = parsed.wishesCompleted ?? 0;
      this.comboStreak = parsed.comboStreak ?? 0;
      this.hand = Array.isArray(parsed.hand) ? parsed.hand.filter(isBiomeType) : [];
      this.selectedHandIndex = Math.max(0, Math.min(parsed.selectedHandIndex ?? 0, Math.max(0, this.hand.length - 1)));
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

      recalculateEvolutions(this.cells, this.tiles);
      recalculateClimate(this.cells, this.tiles);

      const placed = this.countPlacedTiles();
      this.isComplete =
        placed >= this.cells.length || (this.mode === 'voyage' && this.getDeckRemaining() === 0);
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

    const entry: SavedPlanet = {
      id: this.planetId,
      name: this.planetName,
      seed: this.seed,
      createdAt: this.createdAt,
      updatedAt: Date.now(),
      mode: this.mode,
      stats: this.computeStats(),
      tiles: this.tiles
        .filter((t): t is TileState & { biome: BiomeType } => t.biome !== null)
        .map((t) => ({ id: t.id, biome: t.biome, placedTurn: t.placedTurn })),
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
    this.createdAt = saved.createdAt;
    this.rng = mulberry32(this.seed);
    this.mode = 'sandbox';
    this.turn = saved.tiles.length;
    this.score = saved.stats.score;
    this.wishesCompleted = saved.stats.wishesCompleted;
    this.comboStreak = 0;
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

    recalculateEvolutions(this.cells, this.tiles);
    recalculateClimate(this.cells, this.tiles);

    const harmony = calculateHarmony(this.tiles, this.wishesCompleted);
    this.wonders = createInitialWonders().map((w) => ({
      ...w,
      unlocked: harmony >= w.threshold,
    }));

    this.isComplete = false;
    this.lastEvent = { type: 'planet_reset', seed: this.seed };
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
