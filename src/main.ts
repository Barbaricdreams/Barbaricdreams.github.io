/// <reference types="vite/client" />
import './ui/styles.css';
import { Soundscape } from './audio/soundscape';
import { PlanetScene, type GraphicsQuality, type TimePreset } from './render/planetScene';
import { PlanetState } from './sim/planetState';
import { EVOLUTION_RECIPES } from './sim/synergy';
import type {
  BiomeType,
  BlessingId,
  CosmeticThemeId,
  GameMode,
  PlanetArchetype,
  PlanetSnapshot,
  TilePackId,
  TrialId,
  WeatherMode,
} from './sim/types';
import { exportPostcardPng, HudController } from './ui/hud';

const QUICK_PLACE_STORAGE_KEY = 'orbita_quick_place_v1';
const GRAPHICS_QUALITY_STORAGE_KEY = 'orbita_graphics_quality_v3';
const WEATHER_ORDER: readonly WeatherMode[] = ['auto', 'clear', 'rain', 'aurora'];

const TIME_PRESET_LABELS: Record<TimePreset, string> = {
  auto: 'Auto',
  day: 'Day',
  sunset: 'Sunset',
  night: 'Night',
};

function loadQuickPlacePref(): boolean {
  try {
    return window.localStorage.getItem(QUICK_PLACE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveQuickPlacePref(enabled: boolean): void {
  try {
    window.localStorage.setItem(QUICK_PLACE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function loadGraphicsQualityPref(): GraphicsQuality {
  try {
    const val = window.localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    return val === 'eco' ? 'eco' : 'ultra';
  } catch {
    return 'ultra';
  }
}

function saveGraphicsQualityPref(quality: GraphicsQuality): void {
  try {
    window.localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, quality);
  } catch {
    // Ignore storage errors
  }
}

function computeNightFactor(hour: number): number {
  const rad = ((hour - 12) / 12) * Math.PI;
  const raw = 0.5 - 0.5 * Math.cos(rad);
  return Math.max(0, Math.min(1, raw));
}

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('ORBITA: missing #app mount container');
  }

  const canvasHost = document.createElement('div');
  canvasHost.className = 'orbita-canvas-host';
  app.appendChild(canvasHost);

  const state = new PlanetState({ autoLoad: true });
  const soundscape = new Soundscape();
  let quickPlace = loadQuickPlacePref();
  let graphicsQuality = loadGraphicsQualityPref();
  let ringManualOverride: boolean | null = null;
  let previewTileId: number | null = null;
  let inspectedTileId: number | null = null;
  let targetingPower: 'raincaller' | 'awaken' | null = null;
  let lastPostcardShownTurn = -1;
  let draftTimerId: number | null = null;
  let packDraftTimerId: number | null = null;
  let postcardTimerId: number | null = null;

  const clearPendingModalTimers = (): void => {
    if (draftTimerId !== null) {
      window.clearTimeout(draftTimerId);
      draftTimerId = null;
    }
    if (packDraftTimerId !== null) {
      window.clearTimeout(packDraftTimerId);
      packDraftTimerId = null;
    }
    if (postcardTimerId !== null) {
      window.clearTimeout(postcardTimerId);
      postcardTimerId = null;
    }
  };

  // Unlock iOS Web Audio on first user gesture anywhere in the viewport
  const unlockAudioOnce = (): void => {
    soundscape.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { capture: true, passive: true });
  window.addEventListener('touchstart', unlockAudioOnce, { capture: true, passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { capture: true, passive: true });

  const clearPreview = (): void => {
    previewTileId = null;
    scene.setPreview(null, null, false);
    scene.setSynergyLinks([]);
    hud.hidePreview();
  };

  const clearInspector = (): void => {
    if (inspectedTileId !== null) {
      inspectedTileId = null;
      scene.setInspectedTile(null);
      hud.hideInspector();
    }
  };

  const setTargetingMode = (power: 'raincaller' | 'awaken' | null): void => {
    targetingPower = power;
    hud.setTargetingPower(power);
    if (power !== null) {
      clearPreview();
      clearInspector();
    }
  };

  const openInspectorForTile = (tileId: number): void => {
    clearPreview();
    const info = state.inspectTile(tileId);
    if (!info || !info.biome) {
      clearInspector();
      return;
    }
    inspectedTileId = tileId;
    scene.setInspectedTile(tileId);
    hud.showInspector(info);
    soundscape.playInspect();
    hud.advanceTutorial(3);
  };

  const showPreviewForTile = (tileId: number): void => {
    clearInspector();
    const preview = state.previewTile(tileId);
    if (!preview.valid) {
      clearPreview();
      return;
    }
    previewTileId = tileId;
    scene.setPreview(tileId, preview.biome, preview.valid);
    scene.setSynergyLinks(preview.synergyLinks);
    const pos = scene.projectTileToScreen(tileId);
    hud.showPreview(preview, pos);

    const cell = state.cells[tileId];
    if (preview.tensions && preview.tensions.length > 0) {
      soundscape.playTensionTick();
    } else {
      soundscape.playPreview(cell?.isPentagon ?? false);
    }
    hud.advanceTutorial(1);
  };

  const confirmPreview = (): void => {
    if (previewTileId === null) return;
    const targetId = previewTileId;
    clearPreview();
    state.placeTile(targetId);
  };

  const scene = new PlanetScene(canvasHost, {
    onTileTap: (tileId) => {
      soundscape.unlock();
      if (hud.isTitleOpen()) return;

      if (tileId === null) {
        clearPreview();
        clearInspector();
        return;
      }

      if (targetingPower === 'raincaller') {
        const res = state.triggerRaincaller(tileId);
        setTargetingMode(null);
        if (!res) {
          hud.showToast('Need 3⚡ Aether for Raincaller');
        }
        return;
      }

      if (targetingPower === 'awaken') {
        const res = state.useAwakenSurge(tileId);
        setTargetingMode(null);
        if (!res) {
          hud.showToast('Tap any placed tile (requires 5⚡ Aether)');
        }
        return;
      }

      const snap = state.getSnapshot();
      const tappedTile = snap.tiles[tileId];
      const isSandboxEraser = snap.mode === 'sandbox' && snap.selectedSandboxBiome === null;

      // Tap an already-placed tile -> open Tile Inspector (unless erasing in Zen Sandbox)
      if (tappedTile && tappedTile.biome !== null && !isSandboxEraser) {
        if (inspectedTileId === tileId) {
          clearInspector();
        } else {
          openInspectorForTile(tileId);
        }
        return;
      }

      if (quickPlace) {
        clearPreview();
        clearInspector();
        state.placeTile(tileId);
        return;
      }

      if (previewTileId === tileId) {
        confirmPreview();
      } else {
        showPreviewForTile(tileId);
      }
    },
    onRainOverTile: (tileId) => {
      state.applyRain(tileId);
    },
    onCameraMove: () => {
      if (previewTileId !== null) {
        hud.updatePreviewPosition(scene.projectTileToScreen(previewTileId));
      }
    },
  });

  const hud = new HudController(
    app,
    {
      onSelectHand: (index: number) => {
        state.selectHandSlot(index);
        if (previewTileId !== null) showPreviewForTile(previewTileId);
      },
      onSwapHold: () => {
        state.swapHold();
        if (previewTileId !== null) showPreviewForTile(previewTileId);
      },
      onSelectSandboxBiome: (biome: BiomeType | null) => {
        state.selectSandboxBiome(biome);
        if (previewTileId !== null) showPreviewForTile(previewTileId);
      },
      onUndo: () => {
        clearPreview();
        clearInspector();
        setTargetingMode(null);
        state.undo();
      },
      onToggleMode: (mode: GameMode) => {
        clearPreview();
        clearInspector();
        setTargetingMode(null);
        state.setMode(mode);
        hud.showToast(mode === 'sandbox' ? 'Zen Sandbox Mode' : 'Voyage Mode');
      },
      onConfirmPreview: () => {
        confirmPreview();
      },
      onCancelPreview: () => {
        clearPreview();
      },
      onCycleTimePreset: () => {
        const preset = scene.cycleTimePreset();
        hud.setTimeReadout(scene.getTimeOfDay(), scene.isAutoTime());
        return TIME_PRESET_LABELS[preset];
      },
      onScrubTime: (hour: number) => {
        scene.setTimeOfDay(hour);
      },
      onCycleWeather: () => {
        const current = scene.getWeatherMode();
        const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(current) + 1) % WEATHER_ORDER.length];
        scene.setWeatherMode(next);
        return next;
      },
      onToggleMute: () => soundscape.toggleMute(),
      onFocusTile: (tileId: number) => {
        scene.focusTile(tileId);
      },
      onToggleQuickPlace: (enabled: boolean) => {
        quickPlace = enabled;
        saveQuickPlacePref(enabled);
        clearPreview();
        hud.showToast(enabled ? 'Quick Place enabled' : 'Preview-first enabled');
      },
      onSetGraphicsQuality: (quality: GraphicsQuality) => {
        graphicsQuality = quality;
        saveGraphicsQualityPref(quality);
        scene.setGraphicsQuality(quality);
        hud.setGraphicsQuality(quality);
      },
      onToggleRing: () => {
        const next = !scene.isRingEnabled();
        ringManualOverride = next;
        scene.setRingEnabled(next);
        hud.setRingEnabled(next);
        return next;
      },
      onRenamePlanet: (name: string) => {
        state.setPlanetName(name);
      },
      onSaveToGallery: () => {
        state.saveToGallery();
      },
      onLoadFromGallery: (planetId: string) => {
        clearPendingModalTimers();
        clearPreview();
        clearInspector();
        setTargetingMode(null);
        hud.closeAllModals();
        ringManualOverride = null;
        lastPostcardShownTurn = -1;
        state.loadFromGallery(planetId);
      },
      onDeleteFromGallery: (planetId: string) => {
        state.deleteFromGallery(planetId);
      },
      onGetGallery: () => state.getGallery(),
      onNewPlanet: (archetype?: PlanetArchetype, mode?: GameMode) => {
        clearPendingModalTimers();
        clearPreview();
        clearInspector();
        setTargetingMode(null);
        hud.closeAllModals();
        ringManualOverride = null;
        scene.setAutoRotate(false);
        lastPostcardShownTurn = -1;
        state.newPlanet({
          archetype: archetype ?? state.getSnapshot().archetype,
          mode: mode ?? state.getSnapshot().mode,
          starterTerrain: true,
        });
      },
      onStartTrial: (trialId: TrialId) => {
        clearPendingModalTimers();
        clearPreview();
        clearInspector();
        setTargetingMode(null);
        hud.closeAllModals();
        ringManualOverride = null;
        scene.setAutoRotate(false);
        lastPostcardShownTurn = -1;
        state.startTrial(trialId);
      },
      onContinueVoyage: () => {
        scene.setAutoRotate(false);
        const snap = state.getSnapshot();
        if (snap.pendingBlessingDraft && snap.pendingBlessingDraft.length > 0) {
          hud.openBlessingDraft(snap.era, snap.pendingBlessingDraft);
        } else if (snap.pendingPackDraft && snap.pendingPackDraft.length > 0) {
          hud.openPackDraft(snap.epoch, snap.pendingPackDraft);
        }
      },
      onChooseBlessing: (id: BlessingId) => {
        state.chooseBlessing(id);
      },
      onChooseTilePack: (packId: TilePackId) => {
        state.chooseTilePack(packId);
      },
      onUseFluxReroll: () => {
        clearPreview();
        const ok = state.useFluxReroll();
        if (!ok) {
          hud.showToast('Need 2⚡ Aether & tiles in deck');
        }
      },
      onToggleRaincaller: () => {
        if (targetingPower === 'raincaller') {
          setTargetingMode(null);
        } else {
          const snap = state.getSnapshot();
          if (snap.resources.aether >= 3 || snap.activePower.ready) {
            setTargetingMode('raincaller');
          } else {
            hud.showToast('Need 3⚡ Aether for Raincaller');
          }
        }
      },
      onToggleAwaken: () => {
        if (targetingPower === 'awaken') {
          setTargetingMode(null);
        } else {
          const snap = state.getSnapshot();
          if (snap.resources.aether >= 5) {
            setTargetingMode('awaken');
          } else {
            hud.showToast('Need 5⚡ Aether for Awaken Surge');
          }
        }
      },
      onGetCaptainsLog: () => state.getCaptainsLog(),
      onCloseInspector: () => {
        clearInspector();
      },
      onGetEvolutionRecipes: () => EVOLUTION_RECIPES,
      onGetThemeUnlocks: () => state.getThemeUnlocks(),
      onSelectTheme: (theme: CosmeticThemeId) => state.setCosmeticTheme(theme),
      onExportPostcard: () => {
        const dataUrl = scene.capturePostcardDataUrl();
        void exportPostcardPng(state.getSnapshot(), dataUrl)
          .then(() => {
            hud.showToast('📸 Postcard PNG saved!');
          })
          .catch(() => {
            hud.showToast('Could not export postcard');
          });
      },
      onUiClick: () => {
        soundscape.unlock();
        soundscape.playUiClick();
      },
    },
    soundscape.isMuted(),
    quickPlace,
    graphicsQuality,
    false
  );

  const syncRingForSnapshot = (snapshot: PlanetSnapshot): void => {
    const shouldEnable = ringManualOverride !== null ? ringManualOverride : snapshot.era.era >= 5;
    if (scene.isRingEnabled() !== shouldEnable) {
      scene.setRingEnabled(shouldEnable);
    }
    hud.setRingEnabled(shouldEnable);
  };

  const schedulePendingPackDraft = (): void => {
    if (packDraftTimerId !== null) window.clearTimeout(packDraftTimerId);
    packDraftTimerId = window.setTimeout(() => {
      packDraftTimerId = null;
      const latest = state.getSnapshot();
      if (
        latest.pendingPackDraft &&
        latest.pendingPackDraft.length > 0 &&
        !(latest.pendingBlessingDraft && latest.pendingBlessingDraft.length > 0) &&
        !hud.isTitleOpen()
      ) {
        hud.openPackDraft(latest.epoch, latest.pendingPackDraft);
      }
    }, 360);
  };

  const handleSnapshot = (snapshot: PlanetSnapshot): void => {
    scene.syncSnapshot(snapshot);
    syncRingForSnapshot(snapshot);
    hud.update(snapshot);

    // Refresh inspector if currently inspecting a tile
    if (inspectedTileId !== null) {
      const refreshed = state.inspectTile(inspectedTileId);
      if (refreshed && refreshed.biome) {
        hud.showInspector(refreshed);
      } else {
        clearInspector();
      }
    }

    const ev = snapshot.lastEvent;
    if (!ev) return;

    switch (ev.type) {
      case 'tile_placed': {
        const cell = state.cells[ev.tileId];
        const pos = scene.projectTileToScreen(ev.tileId);
        soundscape.playPlacement(
          ev.biome,
          ev.combo,
          cell ? Math.abs(cell.latitude) : 0.5,
          ev.isPentagon,
          ev.flowMultiplier
        );

        if (ev.points > 0) {
          hud.spawnFloatingPopup(`+${ev.points}`, pos, 'score', 0);
        }

        if (ev.flowMultiplier >= 1.5) {
          const multText = Number.isInteger(ev.flowMultiplier)
            ? `×${ev.flowMultiplier}`
            : `×${ev.flowMultiplier.toFixed(1)}`;
          hud.spawnFloatingPopup(`⚡ ${multText} FLOW!`, pos, 'flow', -30);
        }

        if (ev.evolutions.length > 0) {
          soundscape.playEvolution();
          scene.triggerCameraPunch(0.7);
          hud.spawnFloatingPopup(`✨ ${ev.evolutions[0].label.toUpperCase()}!`, pos, 'evolution', -58);
          hud.showToast(`✨ Evolved: ${ev.evolutions[0].label}`);
        }

        if (snapshot.pendingPackDraft && snapshot.pendingPackDraft.length > 0 && !hud.isTitleOpen()) {
          schedulePendingPackDraft();
        }

        hud.advanceTutorial(2);
        break;
      }
      case 'tile_erased':
      case 'undo':
        soundscape.playUndo();
        break;
      case 'wish_completed': {
        soundscape.playWishComplete();
        scene.triggerWishCelebration(ev.wish.tileId);
        scene.triggerCameraPunch(0.5);
        const pos = scene.projectTileToScreen(ev.wish.tileId);
        hud.spawnFloatingPopup(`✦ +${ev.wish.rewardTiles} TILES!`, pos, 'wish', -22);
        hud.showToast(`✦ Wish Complete! +${ev.wish.rewardTiles} Tiles`);
        break;
      }
      case 'era_up': {
        soundscape.playEraUp(ev.era.era);
        scene.triggerCameraPunch(0.85);
        hud.advanceTutorial(2);
        if (ev.era.era >= 5 && ringManualOverride === null) {
          scene.setRingEnabled(true);
          hud.setRingEnabled(true);
          hud.showToast(`🪐 Era ${ev.era.numeral}: ${ev.era.name} — Planetary Rings Unlocked!`);
        } else {
          hud.showToast(`✦ Era ${ev.era.numeral}: ${ev.era.name}`);
        }
        if (ev.choices.length > 0 && !hud.isTitleOpen()) {
          if (draftTimerId !== null) window.clearTimeout(draftTimerId);
          draftTimerId = window.setTimeout(() => {
            draftTimerId = null;
            const latest = state.getSnapshot();
            if (latest.pendingBlessingDraft && latest.pendingBlessingDraft.length > 0 && !hud.isTitleOpen()) {
              hud.openBlessingDraft(latest.era, latest.pendingBlessingDraft);
            }
          }, 380);
        }
        break;
      }
      case 'blessing_chosen': {
        soundscape.playBlessingDraft();
        hud.showToast(`${ev.blessing.icon} ${ev.blessing.name} active!`);
        if (snapshot.pendingPackDraft && snapshot.pendingPackDraft.length > 0 && !hud.isTitleOpen()) {
          schedulePendingPackDraft();
        }
        break;
      }
      case 'epoch_up': {
        soundscape.playPackDraft();
        scene.triggerCameraPunch(0.5);
        hud.showToast(`✦ Epoch ${ev.epoch} Reached! Draft a Tile Pack`);
        if (ev.choices.length > 0 && !hud.isTitleOpen()) {
          schedulePendingPackDraft();
        }
        break;
      }
      case 'pack_chosen': {
        soundscape.playPackDraft();
        hud.showToast(`${ev.pack.icon} ${ev.pack.name} shuffled (+${ev.pack.biomes.length} tiles)`);
        break;
      }
      case 'trade_route_formed': {
        soundscape.playNetworkFormed('trade');
        scene.triggerCameraPunch(0.55);
        const pos = scene.projectTileToScreen(ev.route.toTileId);
        hud.spawnFloatingPopup(`⛵ TRADE ROUTE! +${ev.bonusScore}`, pos, 'network', -26);
        hud.showToast(`⛵ Sea Trade Route! +${ev.bonusScore} pts & +${ev.bonusTiles} Tiles`);
        break;
      }
      case 'ley_line_formed': {
        soundscape.playNetworkFormed('ley');
        scene.triggerCameraPunch(0.65);
        const pos = scene.projectTileToScreen(ev.leyLine.toTileId);
        hud.spawnFloatingPopup(`✨ LEY LINE! +${ev.bonusScore}`, pos, 'network', -32);
        hud.showToast(`✨ Ley Line Ignited! +10% Score & +${ev.bonusAether}⚡`);
        break;
      }
      case 'perfect_ring': {
        soundscape.playPerfectRing();
        scene.triggerCameraPunch(0.55);
        for (const cid of ev.centerTileIds) {
          scene.triggerPerfectRingEffect(cid);
          const pos = scene.projectTileToScreen(cid);
          hud.spawnFloatingPopup(`✦ PERFECT RING! +${ev.bonusScore}`, pos, 'perfect', -28);
        }
        hud.showToast(`✦ Perfect Ring! +${ev.bonusScore} pts, +${ev.bonusTiles} Tile, +${ev.bonusAether}⚡`);
        break;
      }
      case 'world_event_started': {
        soundscape.playBlessingDraft();
        hud.showToast(`${ev.event.icon} ${ev.event.name}: ${ev.event.description}`);
        break;
      }
      case 'starfall_harvested': {
        soundscape.playStarfallHarvest();
        scene.triggerCameraPunch(0.7);
        scene.triggerAwakenEffect(ev.tileId);
        const pos = scene.projectTileToScreen(ev.tileId);
        hud.spawnFloatingPopup(`☄️ STARFALL! +${ev.bonusScore}`, pos, 'starfall', -34);
        hud.showToast(`☄️ Starfall Harvested! +${ev.bonusScore} pts, +${ev.bonusTiles} Tiles, +${ev.bonusAether}⚡`);
        break;
      }
      case 'power_used': {
        if (ev.powerId === 'flux') {
          soundscape.playFluxReroll();
          hud.showToast('🔄 Flux Reroll — Fresh Hand!');
        } else if (ev.powerId === 'awaken') {
          soundscape.playAwakenSurge();
          scene.triggerCameraPunch(0.7);
          if (ev.tileId !== undefined) {
            scene.triggerAwakenEffect(ev.tileId);
            const pos = scene.projectTileToScreen(ev.tileId);
            hud.spawnFloatingPopup(`☀️ AWAKEN! +${ev.bonusScore ?? 0}`, pos, 'awaken', -24);
          }
          hud.showToast(`☀️ Awaken Surge! +${ev.bonusScore ?? 0} pts`);
        }
        break;
      }
      case 'raincaller_used': {
        soundscape.playRaincaller();
        scene.triggerRaincallerEffect(ev.tileId);
        scene.triggerCameraPunch(0.6);
        const pos = scene.projectTileToScreen(ev.tileId);
        hud.spawnFloatingPopup(`⛈️ RAINCALLER!`, pos, 'rain', -10);
        if (ev.harmonyBonus > 0) {
          hud.spawnFloatingPopup(`+${ev.harmonyBonus}% HARMONY`, pos, 'wish', -42);
        }
        hud.showToast(`⛈️ Raincaller blessed ${ev.affectedTileIds.length} tiles!`);
        break;
      }
      case 'trial_won': {
        soundscape.playTrialVictory();
        scene.triggerCameraPunch(0.9);
        hud.showToast(`🏅 Trial ${ev.trial.numeral} Complete! Gold Medal Earned!`);
        if (lastPostcardShownTurn !== snapshot.turn) {
          lastPostcardShownTurn = snapshot.turn;
          if (postcardTimerId !== null) window.clearTimeout(postcardTimerId);
          postcardTimerId = window.setTimeout(() => {
            postcardTimerId = null;
            const latest = state.getSnapshot();
            if (!hud.isTitleOpen()) {
              hud.openTrialVictory(ev.trial, latest);
            }
          }, 650);
        }
        break;
      }
      case 'theme_changed':
        scene.setCosmeticTheme(ev.theme);
        break;
      case 'wonder_unlocked':
        soundscape.playWonderUnlocked();
        scene.triggerCameraPunch(0.6);
        hud.showToast(`✨ Era Wonder: ${ev.wonder.name}`);
        break;
      case 'planet_completed':
        soundscape.playPlanetComplete();
        if (lastPostcardShownTurn !== snapshot.turn) {
          lastPostcardShownTurn = snapshot.turn;
          if (postcardTimerId !== null) window.clearTimeout(postcardTimerId);
          postcardTimerId = window.setTimeout(() => {
            postcardTimerId = null;
            const latest = state.getSnapshot();
            if (latest.isComplete && !hud.isTitleOpen() && !latest.trialProgress?.completed) {
              hud.openPostcard(latest);
            }
          }, 650);
        }
        break;
      case 'planet_reset':
        clearPendingModalTimers();
        clearPreview();
        clearInspector();
        setTargetingMode(null);
        hud.closeAllModals();
        ringManualOverride = null;
        lastPostcardShownTurn = -1;
        syncRingForSnapshot(snapshot);
        hud.showToast(
          snapshot.activeTrial
            ? `${snapshot.activeTrial.icon} Trial ${snapshot.activeTrial.numeral}: ${snapshot.activeTrial.name}`
            : `New world: ${snapshot.planetName}`
        );
        break;
    }
  };

  // Initial sync + Live-Planet Title Screen over rotating globe
  const initialSnapshot = state.getSnapshot();
  scene.setGraphicsQuality(graphicsQuality);
  scene.syncSnapshot(initialSnapshot);
  syncRingForSnapshot(initialSnapshot);
  scene.setAutoRotate(true);
  hud.update(initialSnapshot);
  hud.setTimeReadout(scene.getTimeOfDay(), scene.isAutoTime());
  hud.openTitleScreen(initialSnapshot, state.hasActiveSave() && !initialSnapshot.isComplete);

  state.subscribe(handleSnapshot);

  // Periodic climate decay + Era-reactive adaptive ambience update (1 Hz)
  window.setInterval(() => {
    state.tickClimate(1.0);
    const snap = state.getSnapshot();
    const hour = scene.getTimeOfDay();
    const oceanRatio = snap.stats.totalTiles > 0 ? snap.stats.biomeCounts.ocean / snap.stats.totalTiles : 0;

    soundscape.updateAmbience({
      nightFactor: computeNightFactor(hour),
      oceanRatio,
      harmony: snap.stats.harmony,
      isRaining: scene.getWeatherMode() === 'rain',
      era: snap.era.era,
      flowMultiplier: snap.flow.multiplier,
    });

    hud.setTimeReadout(hour, scene.isAutoTime());
  }, 1000);

  // Register offline Service Worker in production builds
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Non-fatal in restricted or private contexts
      });
    });
  }
}

bootstrap();
