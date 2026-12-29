import { describe, expect, it } from 'vitest';
import { PLANET_GRID } from '../../math/geodesic';
import { PlanetState, type StorageLike } from '../planetState';
import { previewPlacement } from '../synergy';
import type { BiomeType } from '../types';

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

describe('Synergy, Evolutions, Climate, Wishes & Persistence', () => {
  const cells = PLANET_GRID;
  const hexTile = cells.find((c) => !c.isPentagon && c.climateZone === 'temperate')!;
  const pentagonTile = cells.find((c) => c.isPentagon)!;
  const polarTile = cells.find((c) => c.climateZone === 'polar')!;
  const equatorialTile = cells.find((c) => c.climateZone === 'equatorial')!;

  it('triggers Village -> Harbor (2+ Ocean) and Prosperous Hamlet (Windmill + Meadow)', () => {
    const state = new PlanetState({ seed: 101, mode: 'sandbox', storage: null });
    const [n0, n1] = hexTile.neighbors;

    state.placeTile(n0, 'ocean');
    state.placeTile(n1, 'ocean');

    const preview = state.previewTile(hexTile.id, 'village');
    expect(preview.valid).toBe(true);
    expect(preview.triggeredEvolutions.some((e) => e.to === 'harbor')).toBe(true);

    state.placeTile(hexTile.id, 'village');
    expect(state.getSnapshot().tiles[hexTile.id].evolution).toBe('harbor');

    // Separate village for Prosperous Hamlet
    const otherHex = cells.find(
      (c) =>
        !c.isPentagon &&
        c.id !== hexTile.id &&
        !hexTile.neighbors.includes(c.id) &&
        c.neighbors.every((nb) => nb !== hexTile.id && !hexTile.neighbors.includes(nb)),
    )!;
    state.placeTile(otherHex.neighbors[0], 'windmill');
    state.placeTile(otherHex.neighbors[1], 'meadow');
    state.placeTile(otherHex.id, 'village');

    const snap = state.getSnapshot();
    expect(snap.tiles[otherHex.id].evolution).toBe('prosperous_hamlet');
    expect(snap.tiles[otherHex.neighbors[1]].evolution).toBe('golden_wheat');
  });

  it('triggers Forest -> Ancient Canopy (3+ connected Forests)', () => {
    const state = new PlanetState({ seed: 102, mode: 'sandbox', storage: null });
    const [n0, n1] = hexTile.neighbors;

    state.placeTile(hexTile.id, 'forest');
    state.placeTile(n0, 'forest');
    expect(state.getSnapshot().tiles[hexTile.id].evolution).toBe('none');

    state.placeTile(n1, 'forest');
    const snap = state.getSnapshot();
    expect(snap.tiles[hexTile.id].evolution).toBe('ancient_canopy');
    expect(snap.tiles[n0].evolution).toBe('ancient_canopy');
    expect(snap.tiles[n1].evolution).toBe('ancient_canopy');
  });

  it('triggers Mountain -> Snow Peak (Polar or 3+ cluster) and Glacial Spring -> Emerald Oasis & Wildflower Valley', () => {
    const state = new PlanetState({ seed: 103, mode: 'sandbox', storage: null });

    // Polar mountain immediately becomes snow_peak
    state.placeTile(polarTile.id, 'mountain');
    expect(state.getSnapshot().tiles[polarTile.id].evolution).toBe('snow_peak');

    // Temperate mountain adjacent to meadow becomes glacial_spring, which irrigates meadow & desert
    const [mNb, dNb] = hexTile.neighbors;
    state.placeTile(mNb, 'meadow');
    state.placeTile(dNb, 'desert');
    state.placeTile(hexTile.id, 'mountain');

    const snap = state.getSnapshot();
    expect(snap.tiles[hexTile.id].evolution).toBe('glacial_spring');
    expect(snap.tiles[mNb].evolution).toBe('wildflower_valley');
    expect(snap.tiles[dNb].evolution).toBe('emerald_oasis');
  });

  it('triggers Ocean -> Deep Reef (4+ Ocean neighbors)', () => {
    const state = new PlanetState({ seed: 104, mode: 'sandbox', storage: null });
    for (let i = 0; i < 4; i++) {
      state.placeTile(hexTile.neighbors[i], 'ocean');
    }
    state.placeTile(hexTile.id, 'ocean');
    expect(state.getSnapshot().tiles[hexTile.id].evolution).toBe('deep_reef');
  });

  it('applies Pentagon Ley Node 2x Resonance and Observatory -> Stargazer Spire', () => {
    const state = new PlanetState({ seed: 105, mode: 'sandbox', storage: null });

    const preview = state.previewTile(pentagonTile.id, 'observatory');
    expect(preview.leyMultiplier).toBe(2);
    expect(preview.triggeredEvolutions.some((e) => e.to === 'stargazer_spire')).toBe(true);
    expect(preview.totalPoints).toBe((preview.basePoints + preview.synergyPoints) * 2);

    state.placeTile(pentagonTile.id, 'observatory');
    expect(state.getSnapshot().tiles[pentagonTile.id].evolution).toBe('stargazer_spire');
  });

  it('computes previewPlacement without mutating tile state', () => {
    const state = new PlanetState({ seed: 106, mode: 'sandbox', storage: null });
    const before = state.getSnapshot().tiles;
    const preview = previewPlacement(cells, before, hexTile.id, 'forest', false);
    expect(preview.valid).toBe(true);
    expect(before[hexTile.id].biome).toBeNull();
  });

  it('simulates micro-climate temperature, moisture propagation, and rainBoost decay', () => {
    const state = new PlanetState({ seed: 107, mode: 'sandbox', storage: null });
    const snap0 = state.getSnapshot();
    expect(snap0.tiles[equatorialTile.id].temperature).toBeGreaterThan(
      snap0.tiles[polarTile.id].temperature,
    );

    const dryMoisture = snap0.tiles[hexTile.id].moisture;
    state.placeTile(hexTile.neighbors[0], 'ocean');
    const irrigatedMoisture = state.getSnapshot().tiles[hexTile.id].moisture;
    expect(irrigatedMoisture).toBeGreaterThan(dryMoisture);

    state.applyRain(hexTile.id, 0.8);
    expect(state.getSnapshot().tiles[hexTile.id].rainBoost).toBeCloseTo(0.8, 3);
    state.tickClimate(5);
    expect(state.getSnapshot().tiles[hexTile.id].rainBoost).toBeLessThan(0.8);
  });

  it('supports Voyage hand/hold/undo, Wish completion with deck refill, and Sandbox eraser', () => {
    const state = new PlanetState({ seed: 108, mode: 'voyage', storage: null });
    const initial = state.getSnapshot();
    expect(initial.hand.length).toBe(3);
    expect(initial.deckRemaining).toBe(18);
    expect(initial.wishes.length).toBeGreaterThanOrEqual(1);

    // Hold swap keeps total remaining tiles constant
    const heldBiome = initial.hand[0];
    expect(state.swapHold()).toBe(true);
    const afterHold = state.getSnapshot();
    expect(afterHold.holdSlot).toBe(heldBiome);
    expect(afterHold.deckRemaining).toBe(18);

    // Complete initial biome_target wish -> awards extra tiles to deck
    const wish = afterHold.wishes[0];
    expect(wish.type).toBe('biome_target');
    const deckBefore = afterHold.deckRemaining;
    state.placeTile(wish.tileId, wish.targetBiome as BiomeType);

    const afterWish = state.getSnapshot();
    expect(afterWish.stats.wishesCompleted).toBe(1);
    expect(afterWish.deckRemaining).toBe(deckBefore + wish.rewardTiles);

    // Undo restores previous state cleanly
    expect(afterWish.canUndo).toBe(true);
    expect(state.undo()).toBe(true);
    const afterUndo = state.getSnapshot();
    expect(afterUndo.tiles[wish.tileId].biome).toBeNull();
    expect(afterUndo.stats.wishesCompleted).toBe(0);

    // Sandbox eraser removes placed tile
    state.setMode('sandbox');
    state.placeTile(hexTile.id, 'meadow');
    expect(state.getSnapshot().tiles[hexTile.id].biome).toBe('meadow');
    state.selectSandboxBiome(null);
    state.placeTile(hexTile.id);
    expect(state.getSnapshot().tiles[hexTile.id].biome).toBeNull();
  });

  it('round-trips active planet and Solar System Gallery through storage', () => {
    const storage = createMemoryStorage();
    const state = new PlanetState({ seed: 2026, mode: 'sandbox', storage });

    state.setPlanetName('Aurelia Test');
    state.placeTile(pentagonTile.id, 'observatory');
    state.placeTile(hexTile.id, 'forest');
    state.saveToGallery();

    // Reload active planet in a fresh PlanetState instance
    const reloaded = new PlanetState({ storage, autoLoad: true });
    const reloadedSnap = reloaded.getSnapshot();
    expect(reloadedSnap.planetName).toBe('Aurelia Test');
    expect(reloadedSnap.tiles[pentagonTile.id].biome).toBe('observatory');
    expect(reloadedSnap.tiles[pentagonTile.id].evolution).toBe('stargazer_spire');
    expect(reloadedSnap.tiles[hexTile.id].biome).toBe('forest');

    // Gallery load & delete
    const gallery = reloaded.getGallery();
    expect(gallery.length).toBe(1);
    expect(gallery[0].name).toBe('Aurelia Test');

    reloaded.newPlanet({ seed: 9999 });
    expect(reloaded.getSnapshot().tiles[pentagonTile.id].biome).toBeNull();

    expect(reloaded.loadFromGallery(gallery[0].id)).toBe(true);
    expect(reloaded.getSnapshot().tiles[pentagonTile.id].biome).toBe('observatory');

    reloaded.deleteFromGallery(gallery[0].id);
    expect(reloaded.getGallery().length).toBe(0);
  });
});
