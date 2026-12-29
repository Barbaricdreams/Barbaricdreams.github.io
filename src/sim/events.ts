import type {
  ActiveWorldEvent,
  BiomeType,
  EvolutionState,
  StarfallShard,
  TileCell,
  TileState,
  WorldEventType,
} from './types';

export const WORLD_EVENT_INTERVAL = 9;
export const WORLD_EVENT_DURATION = 4;
export const STARFALL_BONUS_SCORE = 70;
export const STARFALL_BONUS_TILES = 3;
export const STARFALL_BONUS_AETHER = 3;

export interface WorldEventMeta {
  readonly type: WorldEventType;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly accentColor: string;
}

export const WORLD_EVENTS: readonly WorldEventMeta[] = [
  {
    type: 'meteor_shower',
    name: 'Meteor Shower',
    description: 'Starfall Shards land on empty tiles — build on one for +70 pts, +3 Tiles & +3 Aether!',
    icon: '☄️',
    accentColor: '#fbbf24',
  },
  {
    type: 'solar_eclipse',
    name: 'Solar Eclipse',
    description: 'Twilight falls — Observatories, Sanctuaries & Villages score 2× points for 4 turns!',
    icon: '🌑',
    accentColor: '#c084fc',
  },
  {
    type: 'monsoon_winds',
    name: 'Monsoon Trade Winds',
    description: 'Strong ocean winds — Oceans, Windmills & Harbors gain +15 bonus points for 4 turns!',
    icon: '🌊',
    accentColor: '#38bdf8',
  },
  {
    type: 'lantern_festival',
    name: 'Lantern Festival',
    description: 'Sky lanterns rise — completing any World Wish awards double Deck Tiles for 4 turns!',
    icon: '🏮',
    accentColor: '#fb923c',
  },
] as const;

export function getWorldEventMeta(type: WorldEventType): WorldEventMeta {
  return WORLD_EVENTS.find((e) => e.type === type) ?? WORLD_EVENTS[0];
}

export function createActiveWorldEvent(
  type: WorldEventType,
  startedTurn: number,
  duration = WORLD_EVENT_DURATION,
): ActiveWorldEvent {
  const meta = getWorldEventMeta(type);
  return {
    ...meta,
    turnsRemaining: duration,
    duration,
    startedTurn,
  };
}

/**
 * Deterministically selects the next Celestial World Event, avoiding repeating the previous one.
 */
export function pickNextWorldEvent(
  rng: () => number,
  previousType: WorldEventType | null,
  turn: number,
): ActiveWorldEvent {
  const pool = WORLD_EVENTS.filter((e) => e.type !== previousType);
  const chosen = pool[Math.floor(rng() * pool.length)] ?? WORLD_EVENTS[0];
  return createActiveWorldEvent(chosen.type, turn, WORLD_EVENT_DURATION);
}

/**
 * Spawns Starfall Shards on empty tiles (preferring tiles adjacent to existing terrain
 * so the player can meaningfully build toward or directly onto them).
 */
export function spawnStarfallShards(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
  rng: () => number,
  count = 2,
  duration = WORLD_EVENT_DURATION,
): StarfallShard[] {
  const nearFrontier: number[] = [];
  const otherEmpty: number[] = [];

  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].biome !== null) continue;
    const touchesPlaced = cells[i].neighbors.some((nbId) => tiles[nbId].biome !== null);
    if (touchesPlaced) {
      nearFrontier.push(i);
    } else {
      otherEmpty.push(i);
    }
  }

  const pickFrom = (arr: number[], needed: number, out: number[]) => {
    const copy = [...arr];
    while (out.length < needed && copy.length > 0) {
      const idx = Math.floor(rng() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
  };

  const chosenIds: number[] = [];
  pickFrom(nearFrontier, count, chosenIds);
  if (chosenIds.length < count) {
    pickFrom(otherEmpty, count, chosenIds);
  }

  return chosenIds.map((tileId) => ({
    tileId,
    turnsRemaining: duration,
    bonusScore: STARFALL_BONUS_SCORE,
    bonusTiles: STARFALL_BONUS_TILES,
    bonusAether: STARFALL_BONUS_AETHER,
  }));
}

export function isEclipseBoostedBiome(biome: BiomeType): boolean {
  return biome === 'observatory' || biome === 'sanctuary' || biome === 'village';
}

export function isMonsoonBoostedBiome(biome: BiomeType, evolution: EvolutionState): boolean {
  return biome === 'ocean' || biome === 'windmill' || evolution === 'harbor';
}
