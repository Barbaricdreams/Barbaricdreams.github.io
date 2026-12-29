import { describe, expect, it } from 'vitest';
import { PLANET_GRID } from '../../math/geodesic';
import { getTilesWithinSteps } from '../../math/spherical';
import {
  ARCHETYPES,
  generateStarterTerrain,
  getDailySeed,
} from '../archetypes';
import { BLESSINGS, rollBlessingChoices } from '../blessings';
import { PlanetState, type StorageLike } from '../planetState';
import {
  EVOLUTION_RECIPES,
  getEvolutionHint,
  previewPlacement,
} from '../synergy';
import { ALL_BIOMES, ALL_EVOLUTIONS, type PlanetArchetype } from '../types';
import { getWishRewardTiles } from '../wishes';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe('ORBITA 2.0 Simulation Systems', () => {
  const cells = PLANET_GRID;
  const hexTile = cells.find((c) => !c.isPentagon && c.climateZone === 'temperate')!;
  const pentagonTile = cells.find((c) => c.isPentagon)!;
  const polarTile = cells.find((c) => c.climateZone === 'polar' && !c.isPentagon)!;

  it('defines 10 biomes, 14 evolutions, 5 archetypes, and 12 blessings', () => {
    expect(ALL_BIOMES.length).toBe(10);
    expect(ALL_EVOLUTIONS.length).toBe(14);
    expect(EVOLUTION_RECIPES.length).toBe(14);
    expect(ARCHETYPES.length).toBe(5);
    expect(BLESSINGS.length).toBe(12);
  });

  it('generates 14-18 starter tiles for all 5 Planet Archetypes while keeping Pentagon Ley Shrines dormant', () => {
    const archetypes: PlanetArchetype[] = [
      'archipelago',
      'alpine_fjords',
      'sunlit_oasis',
      'volcanic_caldera',
      'daily',
    ];

    for (const arch of archetypes) {
      const starter = generateStarterTerrain(cells, arch, 4242);
      expect(starter.length).toBeGreaterThanOrEqual(14);
      expect(starter.length).toBeLessThanOrEqual(18);
      // All starter tile IDs must be unique and non-pentagon
      const ids = new Set(starter.map((s) => s.tileId));
      expect(ids.size).toBe(starter.length);
      for (const s of starter) {
        expect(cells[s.tileId].isPentagon).toBe(false);
      }
    }

    // PlanetState with archetype populates starter terrain
    const state = new PlanetState({ archetype: 'volcanic_caldera', seed: 777, storage: null });
    const snap = state.getSnapshot();
    expect(snap.archetype).toBe('volcanic_caldera');
    expect(snap.stats.tilesPlaced).toBeGreaterThanOrEqual(14);
    expect(snap.stats.tilesPlaced).toBeLessThanOrEqual(18);
    expect(snap.stats.biomeCounts.volcano).toBeGreaterThanOrEqual(1);
  });

  it('produces deterministic UTC Daily Seeds', () => {
    const d1 = new Date('2026-12-29T02:00:00Z');
    const d2 = new Date('2026-12-29T23:59:59Z');
    const d3 = new Date('2026-12-30T00:00:01Z');

    const s1 = getDailySeed(d1);
    const s2 = getDailySeed(d2);
    const s3 = getDailySeed(d3);

    expect(s1.dateKey).toBe('2026-12-29');
    expect(s1.seed).toBe(s2.seed);
    expect(s1.dateKey).toBe(s2.dateKey);
    expect(s3.dateKey).toBe('2026-12-30');
    expect(s3.seed).not.toBe(s1.seed);
  });

  it('triggers Volcano & Sanctuary evolutions (Caldera Lagoon, Magma Spire, Coral Sanctuary, Sky Temple)', () => {
    const state = new PlanetState({ seed: 201, mode: 'sandbox', storage: null });

    // Volcano + 2 Oceans -> Caldera Lagoon
    state.placeTile(hexTile.neighbors[0], 'ocean');
    state.placeTile(hexTile.neighbors[1], 'ocean');
    const calderaPrev = state.previewTile(hexTile.id, 'volcano');
    expect(calderaPrev.triggeredEvolutions.some((e) => e.to === 'caldera_lagoon')).toBe(true);
    expect(calderaPrev.synergyLinks.length).toBeGreaterThanOrEqual(2);
    state.placeTile(hexTile.id, 'volcano');
    expect(state.getSnapshot().tiles[hexTile.id].evolution).toBe('caldera_lagoon');

    // Volcano on Pentagon -> Magma Spire
    state.placeTile(pentagonTile.id, 'volcano');
    expect(state.getSnapshot().tiles[pentagonTile.id].evolution).toBe('magma_spire');

    // Sanctuary beside Ocean -> Coral Sanctuary
    const otherHex = cells.find(
      (c) =>
        !c.isPentagon &&
        c.id !== hexTile.id &&
        !hexTile.neighbors.includes(c.id) &&
        c.neighbors.every((nb) => nb !== hexTile.id && !hexTile.neighbors.includes(nb) && nb !== pentagonTile.id),
    )!;
    state.placeTile(otherHex.neighbors[0], 'ocean');
    state.placeTile(otherHex.id, 'sanctuary');
    expect(state.getSnapshot().tiles[otherHex.id].evolution).toBe('coral_sanctuary');

    // Adding an Observatory beside Sanctuary upgrades it to Sky Temple
    state.placeTile(otherHex.neighbors[1], 'observatory');
    expect(state.getSnapshot().tiles[otherHex.id].evolution).toBe('sky_temple');
  });

  it('applies Volcano geothermal warmth and computes rich Population & Sanctuary Harmony', () => {
    const state = new PlanetState({ seed: 202, mode: 'sandbox', storage: null });
    const polarNeighbor = polarTile.neighbors[0];
    const coldTemp = state.getSnapshot().tiles[polarTile.id].temperature;

    state.placeTile(polarNeighbor, 'volcano');
    const warmedTemp = state.getSnapshot().tiles[polarTile.id].temperature;
    expect(warmedTemp).toBeGreaterThan(coldTemp);

    const harmonyBefore = state.getSnapshot().stats.harmony;
    state.placeTile(hexTile.id, 'sanctuary');
    expect(state.getSnapshot().stats.harmony).toBeGreaterThan(harmonyBefore);

    state.placeTile(hexTile.neighbors[0], 'village');
    expect(state.getSnapshot().stats.population).toBeGreaterThanOrEqual(70);
  });

  it('applies Planet Blessing modifiers cleanly to synergy & evolutions', () => {
    const emptyState = new PlanetState({ seed: 203, mode: 'sandbox', storage: null });
    const tiles = emptyState.getSnapshot().tiles.map((t) => ({ ...t }));

    // 1. Archipelago Spirit: 1-Ocean Harbor + +20 bonus
    tiles[hexTile.neighbors[0]].biome = 'ocean';
    const noBlessingHarbor = previewPlacement(cells, tiles, hexTile.id, 'village', false, []);
    const spiritHarbor = previewPlacement(cells, tiles, hexTile.id, 'village', false, ['archipelago_spirit']);
    expect(noBlessingHarbor.triggeredEvolutions.some((e) => e.to === 'harbor')).toBe(false);
    expect(spiritHarbor.triggeredEvolutions.some((e) => e.to === 'harbor')).toBe(true);
    expect(spiritHarbor.totalPoints).toBeGreaterThanOrEqual(noBlessingHarbor.totalPoints + 35);

    // 2. Ley Resonance: 3x Pentagon multiplier
    const normalLey = previewPlacement(cells, tiles, pentagonTile.id, 'observatory', false, []);
    const boostedLey = previewPlacement(cells, tiles, pentagonTile.id, 'observatory', false, ['ley_resonance']);
    expect(normalLey.leyMultiplier).toBe(2);
    expect(boostedLey.leyMultiplier).toBe(3);

    // 3. Forest Heart: 2 connected Forests -> Ancient Canopy
    const forestTiles = emptyState.getSnapshot().tiles.map((t) => ({ ...t }));
    forestTiles[hexTile.neighbors[0]].biome = 'forest';
    const normalForest = previewPlacement(cells, forestTiles, hexTile.id, 'forest', false, []);
    const heartForest = previewPlacement(cells, forestTiles, hexTile.id, 'forest', false, ['forest_heart']);
    expect(normalForest.triggeredEvolutions.some((e) => e.to === 'ancient_canopy')).toBe(false);
    expect(heartForest.triggeredEvolutions.some((e) => e.to === 'ancient_canopy')).toBe(true);

    // 4. Trade Winds: 2-step Windmill aura boosts Meadow -> Golden Wheat
    const dists = getTilesWithinSteps(cells, hexTile.id, 2);
    const ring2Id = Array.from(dists.entries()).find(([, d]) => d === 2)![0];
    const windTiles = emptyState.getSnapshot().tiles.map((t) => ({ ...t }));
    windTiles[ring2Id].biome = 'windmill';
    const tradePrev = previewPlacement(cells, windTiles, hexTile.id, 'meadow', false, ['trade_winds']);
    expect(tradePrev.triggeredEvolutions.some((e) => e.to === 'golden_wheat')).toBe(true);
    expect(tradePrev.synergyLinks.some((l) => l.toTileId === ring2Id)).toBe(true);

    // 5. Raincaller's Grace: Mountain irrigates Desert without Ocean
    const desertTiles = emptyState.getSnapshot().tiles.map((t) => ({ ...t }));
    desertTiles[hexTile.neighbors[0]].biome = 'mountain';
    const gracePrev = previewPlacement(cells, desertTiles, hexTile.id, 'desert', false, ['raincallers_grace']);
    expect(gracePrev.triggeredEvolutions.some((e) => e.to === 'emerald_oasis')).toBe(true);

    // 6. Geothermal Bloom: Volcano next to Desert grants +25 bonus
    const geoTiles = emptyState.getSnapshot().tiles.map((t) => ({ ...t }));
    geoTiles[hexTile.neighbors[0]].biome = 'desert';
    const geoPrev = previewPlacement(cells, geoTiles, hexTile.id, 'volcano', false, ['geothermal_bloom']);
    expect(geoPrev.reasons.some((r) => r.label === 'Geothermal Bloom' && r.points === 25)).toBe(true);

    // 7. Abundant Harvest: +3 extra deck tiles on wish completion
    const mockWish = {
      id: 'w1',
      tileId: 0,
      type: 'harbor' as const,
      title: 'Test',
      rewardTiles: 5,
      rewardHarmony: 8,
      progress: 1,
      completed: true,
    };
    expect(getWishRewardTiles(mockWish, [])).toBe(5);
    expect(getWishRewardTiles(mockWish, ['abundant_harvest'])).toBe(8);

    // 8. rollBlessingChoices returns 3 unique unowned blessings
    const rolled = rollBlessingChoices(['archipelago_spirit', 'ley_resonance'], () => 0.42, 3);
    expect(rolled.length).toBe(3);
    expect(rolled.every((b) => b.id !== 'archipelago_spirit' && b.id !== 'ley_resonance')).toBe(true);
  });

  it('escalates Flow Combo multiplier, triggers Era Blessing Draft, and charges Raincaller power', () => {
    const state = new PlanetState({ seed: 204, mode: 'voyage', storage: null });

    // Build a synergistic cluster to escalate Flow and charge Raincaller (6 placements)
    const ring = hexTile.neighbors;
    state.placeTile(hexTile.id, 'ocean');
    state.placeTile(ring[0], 'ocean');
    state.placeTile(ring[1], 'village'); // Harbor evolution -> high synergy!
    state.placeTile(ring[2], 'meadow');
    state.placeTile(ring[3], 'windmill'); // Golden wheat + Prosperous/synergy
    state.placeTile(ring[4], 'forest');

    const snap = state.getSnapshot();
    expect(snap.flow.multiplier).toBeGreaterThan(1.0);
    expect(snap.activePower.charge).toBe(6);
    expect(snap.activePower.ready).toBe(true);

    // Fire Raincaller on hexTile
    const rainResult = state.triggerRaincaller(hexTile.id);
    expect(rainResult).not.toBeNull();
    expect(rainResult!.affectedTileIds.length).toBe(1 + hexTile.neighbors.length);
    const afterRain = state.getSnapshot();
    expect(afterRain.activePower.charge).toBe(0);
    expect(afterRain.activePower.usesCount).toBe(1);
    expect(afterRain.tiles[hexTile.id].rainBoost).toBeCloseTo(1.0, 2);

    // Push Harmony past 20% to trigger Era II + 1-of-3 Blessing Draft
    state.placeTile(ring[5], 'sanctuary');
    state.placeTile(pentagonTile.id, 'observatory');
    const eraSnap = state.getSnapshot();
    expect(eraSnap.era.era).toBeGreaterThanOrEqual(2);
    expect(eraSnap.pendingBlessingDraft).not.toBeNull();
    expect(eraSnap.pendingBlessingDraft!.length).toBe(3);

    const chosenId = eraSnap.pendingBlessingDraft![0].id;
    expect(state.chooseBlessing(chosenId)).toBe(true);
    const afterDraft = state.getSnapshot();
    expect(afterDraft.pendingBlessingDraft).toBeNull();
    expect(afterDraft.activeBlessings).toContain(chosenId);
  });

  it('supports Tile Inspector with nextEvolutionHint and persists Codex & Theme Unlocks', () => {
    const storage = createMemoryStorage();
    const state = new PlanetState({ seed: 205, mode: 'sandbox', storage });

    state.placeTile(hexTile.id, 'village');
    const inspection = state.inspectTile(hexTile.id);
    expect(inspection).not.toBeNull();
    expect(inspection!.biome).toBe('village');
    expect(inspection!.population).toBe(70);
    expect(inspection!.nextEvolutionHint).toContain('Harbor');
    expect(getEvolutionHint(cells, state.getSnapshot().tiles, hexTile.id)).toContain('Harbor');

    // Trigger Harbor evolution and verify Codex persistence
    state.placeTile(hexTile.neighbors[0], 'ocean');
    state.placeTile(hexTile.neighbors[1], 'ocean');
    expect(state.getSnapshot().codex.discoveredEvolutions).toContain('harbor');

    // Verify Classic theme is unlocked while higher-star themes start locked
    expect(state.setCosmeticTheme('classic')).toBe(true);
    expect(state.setCosmeticTheme('biolume')).toBe(false);

    // Reload a fresh PlanetState with the same storage -> Codex persists!
    const reloaded = new PlanetState({ seed: 206, mode: 'sandbox', storage });
    expect(reloaded.getSnapshot().codex.discoveredEvolutions).toContain('harbor');
  });

  it('completely resets all 162 tiles, deck, era, flow, blessings, wonders, and active save when starting a new world after completion', () => {
    const storage = createMemoryStorage();
    const state = new PlanetState({
      seed: 301,
      mode: 'voyage',
      archetype: 'archipelago',
      starterTerrain: true,
      storage,
    });

    // Play through the entire Voyage deck until planet completion
    let safety = 0;
    while (!state.getSnapshot().isComplete && safety < 250) {
      safety++;
      const snap = state.getSnapshot();
      if (snap.pendingPackDraft && snap.pendingPackDraft.length > 0) {
        state.chooseTilePack(snap.pendingPackDraft[0].id);
      }
      if (snap.pendingBlessingDraft && snap.pendingBlessingDraft.length > 0) {
        state.chooseBlessing(snap.pendingBlessingDraft[0].id);
      }
      if (snap.activePower.ready) {
        state.triggerRaincaller(hexTile.id);
      }
      const emptyTile = snap.tiles.find((t) => t.biome === null);
      if (!emptyTile) break;
      if (snap.hand.length === 0 && snap.holdSlot !== null) {
        state.swapHold();
      }
      const placed = state.placeTile(emptyTile.id);
      if (!placed) break;
    }

    const completed = state.getSnapshot();
    expect(completed.isComplete).toBe(true);
    expect(completed.stats.tilesPlaced).toBeGreaterThan(25);
    expect(completed.stats.score).toBeGreaterThan(0);
    expect(completed.codex.planetsCompleted).toBe(1);
    expect(completed.codex.totalStars).toBeGreaterThanOrEqual(1);

    // Attempting to place another tile on a completed Voyage world is blocked
    const extraEmpty = completed.tiles.find((t) => t.biome === null);
    if (extraEmpty) {
      expect(state.placeTile(extraEmpty.id)).toBeNull();
    }

    // Start a brand-new Voyage world with a different archetype & seed
    state.newPlanet({
      seed: 999,
      mode: 'voyage',
      archetype: 'sunlit_oasis',
      starterTerrain: true,
    });

    const fresh = state.getSnapshot();
    expect(fresh.isComplete).toBe(false);
    expect(fresh.archetype).toBe('sunlit_oasis');
    expect(fresh.turn).toBe(0);
    expect(fresh.stats.score).toBe(0);
    expect(fresh.era.era).toBe(1);
    expect(fresh.epoch).toBe(1);
    expect(fresh.pendingPackDraft).toBeNull();
    expect(fresh.resources).toEqual({ vitality: 0, prosperity: 0, aether: 3 });
    expect(fresh.activeWorldEvent).toBeNull();
    expect(fresh.starfallShards).toEqual([]);
    expect(fresh.activeTrial).toBeNull();
    expect(fresh.flow.level).toBe(0);
    expect(fresh.flow.multiplier).toBe(1.0);
    expect(fresh.flow.streak).toBe(0);
    expect(fresh.activeBlessings).toEqual([]);
    expect(fresh.pendingBlessingDraft).toBeNull();
    expect(fresh.wonders.every((w) => !w.unlocked)).toBe(true);
    expect(fresh.activePower.charge).toBe(0);
    expect(fresh.activePower.usesCount).toBe(0);
    expect(fresh.activePower.ready).toBe(false);
    expect(fresh.deckRemaining).toBe(18);
    expect(fresh.hand.length).toBe(3);
    expect(fresh.holdSlot).toBeNull();
    expect(fresh.canUndo).toBe(false);
    expect(fresh.lastEvent?.type).toBe('planet_reset');

    // Only fresh starter terrain (14-18 tiles) exists; all other tiles are completely reset
    expect(fresh.stats.tilesPlaced).toBeGreaterThanOrEqual(14);
    expect(fresh.stats.tilesPlaced).toBeLessThanOrEqual(18);
    expect(fresh.tiles.filter((t) => t.biome === null).length).toBe(162 - fresh.stats.tilesPlaced);
    expect(fresh.tiles.every((t) => t.rainBoost === 0)).toBe(true);

    // Meta progression persists across resets
    expect(fresh.codex.planetsCompleted).toBe(1);
    expect(fresh.codex.totalStars).toBeGreaterThanOrEqual(1);

    // Persisted active save was overwritten with the fresh world (not the old completed world)
    const reloaded = new PlanetState({ autoLoad: true, storage });
    const reloadedSnap = reloaded.getSnapshot();
    expect(reloadedSnap.isComplete).toBe(false);
    expect(reloadedSnap.archetype).toBe('sunlit_oasis');
    expect(reloadedSnap.stats.tilesPlaced).toBe(fresh.stats.tilesPlaced);
    expect(reloadedSnap.deckRemaining).toBe(18);

    // Blank reset (starterTerrain: false) clears all 162 tiles
    state.newPlanet({
      seed: 1001,
      mode: 'sandbox',
      archetype: 'archipelago',
      starterTerrain: false,
    });
    const blank = state.getSnapshot();
    expect(blank.stats.tilesPlaced).toBe(0);
    expect(blank.tiles.every((t) => t.biome === null && t.evolution === 'none' && t.placedTurn === -1)).toBe(true);
  });
});
