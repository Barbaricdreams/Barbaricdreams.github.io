import { describe, expect, it } from 'vitest';
import { PLANET_GRID } from '../../math/geodesic';
import { findTilePath } from '../../math/spherical';
import { WORLD_EVENTS, WORLD_EVENT_INTERVAL } from '../events';
import {
  computeGreatLandmarks,
  computeLeyLines,
  computeTradeRoutes,
  getLargestConnectedEndpointCount,
} from '../networks';
import { getEpochThreshold, rollPackChoices, TILE_PACKS } from '../packs';
import { AETHER_POWER_COSTS, PlanetState, type StorageLike } from '../planetState';
import { evaluateTrialProgress, getTrialDefinition, PLANET_TRIALS } from '../trials';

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

describe('ORBITA 4.0 Deep Strategy & Gameplay Systems', () => {
  const cells = PLANET_GRID;
  const hexTile = cells.find((c) => !c.isPentagon && c.climateZone === 'temperate')!;
  const pentagons = cells.filter((c) => c.isPentagon);

  it('defines 6 themed Tile Packs, smooth Epoch curve, and triggers 1-of-2 Epoch Pack Drafting', () => {
    expect(TILE_PACKS.length).toBe(6);
    expect(getEpochThreshold(1)).toBe(160);
    expect(getEpochThreshold(2)).toBe(380);
    expect(getEpochThreshold(3)).toBeGreaterThan(getEpochThreshold(2));

    const choices = rollPackChoices(() => 0.35, 'archipelago', 1);
    expect(choices.length).toBe(2);
    expect(choices[0].id).not.toBe(choices[1].id);

    const state = new PlanetState({ seed: 401, mode: 'voyage', storage: null });
    const snap0 = state.getSnapshot();
    expect(snap0.deckRemaining).toBe(18);
    expect(snap0.epoch).toBe(1);
    expect(snap0.epochGoal).toBe(160);
    expect(snap0.resources.aether).toBe(3);

    // Score past 160 using a Pentagon Observatory + adjacent Sanctuary/Mountain cluster
    const p0 = pentagons[0];
    state.placeTile(p0.neighbors[0], 'mountain');
    state.placeTile(p0.neighbors[1], 'sanctuary');
    state.placeTile(p0.id, 'observatory'); // Ley 2x + Stargazer Spire + Sky Temple!
    state.placeTile(p0.neighbors[2], 'sanctuary');

    const snap1 = state.getSnapshot();
    expect(snap1.stats.score).toBeGreaterThanOrEqual(160);
    expect(snap1.epoch).toBe(2);
    expect(snap1.pendingPackDraft).not.toBeNull();
    expect(snap1.pendingPackDraft!.length).toBe(2);

    const chosenPack = snap1.pendingPackDraft![0];
    const deckBefore = snap1.deckRemaining;
    expect(state.chooseTilePack(chosenPack.id)).toBe(true);

    const snap2 = state.getSnapshot();
    expect(snap2.pendingPackDraft).toBeNull();
    expect(snap2.deckRemaining).toBe(deckBefore + chosenPack.biomes.length);
    expect(snap2.lastEvent?.type).toBe('pack_chosen');
  });

  it('enforces Spatial Tensions (Volcanic Scorch vs Steam Fertility, Village Overcrowding, Desert Arid Heat vs Lush Border, Clear Skies)', () => {
    const state = new PlanetState({ seed: 402, mode: 'sandbox', storage: null });
    const [n0, n1, n2, n3] = hexTile.neighbors;

    // 1. Volcanic Scorch (-10, tension link) when uncooled next to Village
    state.placeTile(n0, 'village');
    const scorchPrev = state.previewTile(hexTile.id, 'volcano');
    expect(scorchPrev.tensions.some((t) => t.label === 'Volcanic Scorch' && t.points === -10)).toBe(true);
    expect(scorchPrev.synergyLinks.some((l) => l.toTileId === n0 && l.kind === 'tension')).toBe(true);

    // Cooling the Volcano with an adjacent Ocean turns Scorch into +18 Steam Fertility!
    state.placeTile(n1, 'ocean');
    const steamPrev = state.previewTile(hexTile.id, 'volcano');
    expect(steamPrev.tensions.length).toBe(0);
    expect(steamPrev.reasons.some((r) => r.label === 'Steam Fertility' && r.points === 18)).toBe(true);

    // 2. Village Overcrowding (-8) when surrounded by 3+ Villages without Meadow/Windmill/Harbor
    const crowdState = new PlanetState({ seed: 403, mode: 'sandbox', storage: null });
    const n4 = hexTile.neighbors[4];
    crowdState.placeTile(n0, 'village');
    crowdState.placeTile(n2, 'village');
    crowdState.placeTile(n4, 'village');
    const crowdPrev = crowdState.previewTile(hexTile.id, 'village');
    expect(crowdPrev.tensions.some((t) => t.label === 'Village Overcrowding' && t.points === -8)).toBe(true);
    expect(crowdPrev.synergyLinks.some((l) => l.kind === 'tension')).toBe(true);

    // Adding a Meadow relieves overcrowding
    crowdState.placeTile(n3, 'meadow');
    const relievedPrev = crowdState.previewTile(hexTile.id, 'village');
    expect(relievedPrev.tensions.length).toBe(0);

    // 3. Desert Arid Heat (-5) next to Forest vs Lush Border (+12) when Emerald Oasis + Clear Skies (+10) next to Observatory
    const desertState = new PlanetState({ seed: 404, mode: 'sandbox', storage: null });
    desertState.placeTile(n0, 'forest');
    desertState.placeTile(n1, 'observatory');
    const dryPrev = desertState.previewTile(hexTile.id, 'desert');
    expect(dryPrev.tensions.some((t) => t.label === 'Arid Heat' && t.points === -5)).toBe(true);
    expect(dryPrev.reasons.some((r) => r.label === 'Clear Skies' && r.points === 10)).toBe(true);

    // Add Ocean beside the Desert -> evolves into Emerald Oasis -> +12 Lush Border, 0 tensions!
    desertState.placeTile(n2, 'ocean');
    const oasisPrev = desertState.previewTile(hexTile.id, 'desert');
    expect(oasisPrev.tensions.length).toBe(0);
    expect(oasisPrev.reasons.some((r) => r.label === 'Lush Border' && r.points === 12)).toBe(true);
  });

  it('triggers Perfect Ring Fit (+45 pts, +1 Deck Tile, +2 Aether) when completing a ring with zero tensions', () => {
    const state = new PlanetState({ seed: 405, mode: 'voyage', storage: null });
    const ring = hexTile.neighbors;

    // Place center tile and all but the last neighbor
    state.placeTile(hexTile.id, 'meadow');
    for (let i = 0; i < ring.length - 1; i++) {
      state.placeTile(ring[i], 'meadow');
    }

    const lastSlot = ring[ring.length - 1];
    const prev = state.previewTile(lastSlot, 'meadow');
    expect(prev.tensions.length).toBe(0);
    expect(prev.perfectRingTileIds).toContain(hexTile.id);
    expect(prev.reasons.some((r) => r.label.includes('Perfect Ring') && r.points === 45)).toBe(true);
    expect(prev.resourceDelta.aether).toBeGreaterThanOrEqual(2);

    const before = state.getSnapshot();
    state.placeTile(lastSlot, 'meadow');
    const after = state.getSnapshot();

    expect(after.deckRemaining).toBe(before.deckRemaining + 1);
    expect(after.resources.aether).toBeGreaterThanOrEqual(before.resources.aether + 2);
    expect(after.captainsLog.perfectRingsCompleted).toBeGreaterThanOrEqual(1);
  });

  it('detects Sea Trade Routes, Planetary Ley Lines (+10% score multiplier), and Great Biome Landmarks', () => {
    const state = new PlanetState({ seed: 406, mode: 'sandbox', storage: null });

    // Build 2 Harbors connected via Ocean tiles
    const h1 = hexTile.id;
    const ocean1 = hexTile.neighbors[0];
    const ocean2 = hexTile.neighbors[1];
    const h2 = cells[ocean1].neighbors.find(
      (id) => id !== h1 && !hexTile.neighbors.includes(id),
    )!;
    const h2Ocean2 = cells[h2].neighbors.find(
      (id) => id !== ocean1 && id !== h1 && !hexTile.neighbors.includes(id),
    )!;

    state.placeTile(ocean1, 'ocean');
    state.placeTile(ocean2, 'ocean');
    state.placeTile(h2Ocean2, 'ocean');
    state.placeTile(h1, 'village'); // Harbor 1
    state.placeTile(h2, 'village'); // Harbor 2

    const snapTrade = state.getSnapshot();
    expect(snapTrade.tiles[h1].evolution).toBe('harbor');
    expect(snapTrade.tiles[h2].evolution).toBe('harbor');
    expect(snapTrade.tradeRoutes.length).toBeGreaterThanOrEqual(1);
    expect(computeTradeRoutes(cells, snapTrade.tiles).length).toBeGreaterThanOrEqual(1);
    expect(getLargestConnectedEndpointCount(snapTrade.tradeRoutes)).toBe(2);

    // Build a Planetary Ley Line linking 2 Pentagons via Sanctuaries
    const pA = pentagons[0].id;
    // Find closest other pentagon
    let bestPath: number[] | null = null;
    for (let i = 1; i < pentagons.length; i++) {
      const path = findTilePath(cells, pA, pentagons[i].id, () => true);
      if (path && (!bestPath || path.length < bestPath.length)) {
        bestPath = path;
      }
    }
    expect(bestPath).not.toBeNull();
    const leyState = new PlanetState({ seed: 407, mode: 'sandbox', storage: null });
    for (const id of bestPath!) {
      leyState.placeTile(id, 'sanctuary');
    }
    const leySnap = leyState.getSnapshot();
    expect(leySnap.leyLines.length).toBeGreaterThanOrEqual(1);
    expect(computeLeyLines(cells, leySnap.tiles).length).toBeGreaterThanOrEqual(1);
    expect(leySnap.resources.aether).toBeGreaterThanOrEqual(4);

    // Great Biome Landmark: 5 contiguous Forests
    const forestState = new PlanetState({ seed: 408, mode: 'sandbox', storage: null });
    forestState.placeTile(hexTile.id, 'forest');
    for (let i = 0; i < 4; i++) {
      forestState.placeTile(hexTile.neighbors[i], 'forest');
    }
    const landmarkSnap = forestState.getSnapshot();
    expect(landmarkSnap.greatLandmarks.some((g) => g.biome === 'forest' && g.size >= 5)).toBe(true);
    expect(computeGreatLandmarks(cells, landmarkSnap.tiles).length).toBeGreaterThanOrEqual(1);
  });

  it('supports all 3 Tactical Aether Powers: Flux Reroll (2), Raincaller (3), and Awaken Surge (5)', () => {
    const state = new PlanetState({ seed: 409, mode: 'voyage', storage: null });

    // Starts with 3 Aether -> can immediately use Flux Reroll (2 Aether)
    expect(state.getSnapshot().resources.aether).toBe(3);
    expect(state.useFluxReroll()).toBe(true);
    expect(state.getSnapshot().resources.aether).toBe(3 - AETHER_POWER_COSTS.flux);
    expect(state.getSnapshot().lastEvent?.type).toBe('power_used');

    // Earn more Aether via Pentagon Observatory + Sanctuary
    const p0 = pentagons[0];
    state.placeTile(p0.id, 'observatory'); // +2 obs, +2 pentagon, +1 evo, +1 stargazer = +6 Aether
    state.placeTile(p0.neighbors[0], 'sanctuary'); // +2 sanc, +2 evo = +4 Aether

    // Use Raincaller via Aether (cost 3, charge is only 2/6)
    const aetherBeforeRain = state.getSnapshot().resources.aether;
    const rainRes = state.triggerRaincaller(p0.id);
    expect(rainRes).not.toBeNull();
    expect(state.getSnapshot().resources.aether).toBe(aetherBeforeRain - AETHER_POWER_COSTS.raincaller);

    // Use Awaken Surge on the placed Pentagon Observatory (cost 5)
    const beforeAwaken = state.getSnapshot();
    const awakenRes = state.useAwakenSurge(p0.id);
    expect(awakenRes).not.toBeNull();
    expect(awakenRes!.bonusScore).toBeGreaterThan(0);
    const afterAwaken = state.getSnapshot();
    expect(afterAwaken.resources.aether).toBe(beforeAwaken.resources.aether - AETHER_POWER_COSTS.awaken);
    expect(afterAwaken.stats.score).toBe(beforeAwaken.stats.score + awakenRes!.bonusScore);
    expect(afterAwaken.lastEvent?.type).toBe('power_used');
  });

  it('handles Celestial World Events: Meteor Shower Starfall Shards, Solar Eclipse 2x, Monsoon +15, and deterministic scheduling', () => {
    expect(WORLD_EVENTS.length).toBe(4);
    const state = new PlanetState({ seed: 410, mode: 'voyage', storage: null });

    // 1. Solar Eclipse doubles Observatory/Sanctuary/Village scoring
    const normalPrev = state.previewTile(hexTile.id, 'observatory');
    state.triggerWorldEventForTest('solar_eclipse');
    const eclipsePrev = state.previewTile(hexTile.id, 'observatory');
    expect(eclipsePrev.totalPoints).toBe(normalPrev.totalPoints * 2);

    // 2. Monsoon Trade Winds adds +15 to Ocean/Windmill/Harbor
    state.triggerWorldEventForTest('monsoon_winds');
    const monsoonPrev = state.previewTile(hexTile.id, 'windmill');
    expect(monsoonPrev.reasons.some((r) => r.label === 'Monsoon Trade Winds' && r.points === 15)).toBe(true);

    // 3. Meteor Shower spawns 2 Starfall Shards; building on one awards +70 pts, +3 Deck Tiles, +3 Aether
    state.triggerWorldEventForTest('meteor_shower');
    const withShards = state.getSnapshot();
    expect(withShards.starfallShards.length).toBe(2);
    const shardTileId = withShards.starfallShards[0].tileId;

    const shardPrev = state.previewTile(shardTileId, 'meadow');
    expect(shardPrev.starfallHarvested).toBe(true);
    expect(shardPrev.reasons.some((r) => r.label === 'Starfall Shard!' && r.points === 70)).toBe(true);

    const deckBefore = withShards.deckRemaining;
    const aetherBefore = withShards.resources.aether;
    state.placeTile(shardTileId, 'meadow');
    const afterShard = state.getSnapshot();
    expect(afterShard.starfallShards.some((s) => s.tileId === shardTileId)).toBe(false);
    expect(afterShard.deckRemaining).toBe(deckBefore + 3);
    expect(afterShard.resources.aether).toBeGreaterThanOrEqual(aetherBefore + 3);

    // 4. Deterministic World Event scheduling at turn 9 in Voyage
    const schedState = new PlanetState({ seed: 411, mode: 'voyage', storage: null });
    let triggeredAtTurn9 = false;
    for (let i = 0; i < WORLD_EVENT_INTERVAL; i++) {
      const empty = schedState.getSnapshot().tiles.find((t) => t.biome === null)!;
      schedState.placeTile(empty.id, 'meadow');
      if (schedState.getSnapshot().activeWorldEvent !== null) {
        triggeredAtTurn9 = true;
      }
    }
    expect(triggeredAtTurn9).toBe(true);
  });

  it('evaluates all 5 Handcrafted Planet Trials win/loss conditions and persists Captain\'s Log medals', () => {
    expect(PLANET_TRIALS.length).toBe(5);
    const storage = createMemoryStorage();

    // Start Trial I (Maritime Republic) and verify custom deck limit & archetype
    const state = new PlanetState({ storage });
    state.startTrial('maritime_republic');
    const t1Snap = state.getSnapshot();
    expect(t1Snap.activeTrial?.id).toBe('maritime_republic');
    expect(t1Snap.deckRemaining).toBe(28);
    expect(t1Snap.trialProgress?.completed).toBe(false);
    expect(t1Snap.trialProgress?.failed).toBe(false);

    // Evaluate each of the 5 Trials' win & loss criteria directly via evaluateTrialProgress
    // Trial I: Maritime Republic (3 connected harbors)
    const t1Win = evaluateTrialProgress(getTrialDefinition('maritime_republic'), {
      cells,
      tiles: t1Snap.tiles,
      tradeRoutes: [
        { id: 'r1', fromTileId: 1, toTileId: 2, tileIds: [1, 10, 2], length: 2 },
        { id: 'r2', fromTileId: 2, toTileId: 3, tileIds: [2, 11, 3], length: 2 },
      ],
      leyLines: [],
      resources: { vitality: 0, prosperity: 0, aether: 3 },
      era: 1,
      deckRemaining: 5,
    });
    expect(t1Win.completed).toBe(true);

    const t1Loss = evaluateTrialProgress(getTrialDefinition('maritime_republic'), {
      cells,
      tiles: t1Snap.tiles,
      tradeRoutes: [],
      leyLines: [],
      resources: { vitality: 0, prosperity: 0, aether: 3 },
      era: 1,
      deckRemaining: 0,
    });
    expect(t1Loss.failed).toBe(true);

    // Trial II: Ring of Fire (3 cooled volcanoes, 0 scorching, Era III)
    const fireState = new PlanetState({ seed: 412, mode: 'sandbox', storage: null });
    const vSpots = cells.filter((c) => !c.isPentagon).slice(0, 3);
    for (const spot of vSpots) {
      fireState.placeTile(spot.id, 'volcano');
      fireState.placeTile(spot.neighbors[0], 'ocean');
    }
    const t2Win = evaluateTrialProgress(getTrialDefinition('ring_of_fire'), {
      cells,
      tiles: fireState.getSnapshot().tiles,
      tradeRoutes: [],
      leyLines: [],
      resources: { vitality: 0, prosperity: 0, aether: 3 },
      era: 3,
      deckRemaining: 4,
    });
    expect(t2Win.completed).toBe(true);

    // Trial III: Starlight Constellation (3 linked pentagons in one Ley Line)
    const t3Win = evaluateTrialProgress(getTrialDefinition('starlight_constellation'), {
      cells,
      tiles: t1Snap.tiles,
      tradeRoutes: [],
      leyLines: [
        { id: 'l1', fromTileId: 0, toTileId: 1, tileIds: [0, 5, 1], length: 2 },
        { id: 'l2', fromTileId: 1, toTileId: 2, tileIds: [1, 6, 2], length: 2 },
      ],
      resources: { vitality: 0, prosperity: 0, aether: 3 },
      era: 1,
      deckRemaining: 6,
    });
    expect(t3Win.completed).toBe(true);

    // Trial IV: Oasis of Life (4 Emerald Oases + 50 Vitality)
    const oasisTiles = t1Snap.tiles.map((t, i) =>
      i < 4 ? { ...t, biome: 'desert' as const, evolution: 'emerald_oasis' as const } : t,
    );
    const t4Win = evaluateTrialProgress(getTrialDefinition('oasis_of_life'), {
      cells,
      tiles: oasisTiles,
      tradeRoutes: [],
      leyLines: [],
      resources: { vitality: 52, prosperity: 10, aether: 5 },
      era: 2,
      deckRemaining: 3,
    });
    expect(t4Win.completed).toBe(true);

    // Trial V: Grand Harmony (Era IV + 45 Vitality, 45 Prosperity, 25 Aether)
    const t5Win = evaluateTrialProgress(getTrialDefinition('grand_harmony'), {
      cells,
      tiles: t1Snap.tiles,
      tradeRoutes: [],
      leyLines: [],
      resources: { vitality: 45, prosperity: 45, aether: 25 },
      era: 4,
      deckRemaining: 2,
    });
    expect(t5Win.completed).toBe(true);

    // End-to-end Trial IV win in PlanetState records medal in persistent Captain's Log
    const liveTrial = new PlanetState({ storage });
    liveTrial.startTrial('oasis_of_life');
    // Place 4 oases + forests to push vitality >= 50
    const emptyIds = liveTrial
      .getSnapshot()
      .tiles.filter((t) => t.biome === null)
      .map((t) => t.id);
    let idx = 0;
    // Build 4 desert+ocean pairs
    for (let k = 0; k < 4; k++) {
      const dId = emptyIds[idx++];
      const nbOcean = cells[dId].neighbors.find((n) => liveTrial.getSnapshot().tiles[n].biome === null);
      if (nbOcean !== undefined) {
        liveTrial.placeTile(nbOcean, 'ocean');
      }
      liveTrial.placeTile(dId, 'desert');
    }
    // Add forests until vitality >= 50 and trial completes
    while (!liveTrial.getSnapshot().isComplete && idx < emptyIds.length) {
      const targetId = emptyIds[idx++];
      if (liveTrial.getSnapshot().tiles[targetId].biome === null) {
        liveTrial.placeTile(targetId, 'forest');
      }
    }
    expect(liveTrial.getSnapshot().trialProgress?.completed).toBe(true);
    expect(liveTrial.getCaptainsLog().completedTrials).toContain('oasis_of_life');

    // Reload fresh PlanetState with same storage -> Captain's Log persists!
    const reloaded = new PlanetState({ storage });
    expect(reloaded.getCaptainsLog().completedTrials).toContain('oasis_of_life');
  });
});
