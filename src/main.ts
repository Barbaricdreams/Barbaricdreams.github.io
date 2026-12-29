/// <reference types="vite/client" />
import './ui/styles.css';
import { Soundscape } from './audio/soundscape';
import { PlanetScene, type TimePreset } from './render/planetScene';
import { PlanetState } from './sim/planetState';
import type { BiomeType, GameMode, PlanetSnapshot, WeatherMode } from './sim/types';
import { HudController } from './ui/hud';

const QUICK_PLACE_STORAGE_KEY = 'orbita_quick_place_v1';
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

function computeNightFactor(hour: number): number {
  // 12:00 = 0 (brightest day), 0:00 / 24:00 = 1 (deepest night)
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
  let previewTileId: number | null = null;
  let lastPostcardShownTurn = -1;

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
    hud.hidePreview();
  };

  const showPreviewForTile = (tileId: number): void => {
    const preview = state.previewTile(tileId);
    if (!preview.valid) {
      clearPreview();
      return;
    }
    previewTileId = tileId;
    scene.setPreview(tileId, preview.biome, preview.valid);
    const pos = scene.projectTileToScreen(tileId);
    hud.showPreview(preview, pos);

    const cell = state.cells[tileId];
    soundscape.playPreview(cell?.isPentagon ?? false);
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
      if (tileId === null) {
        clearPreview();
        return;
      }

      if (quickPlace) {
        clearPreview();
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
        state.undo();
      },
      onToggleMode: (mode: GameMode) => {
        clearPreview();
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
      onRenamePlanet: (name: string) => {
        state.setPlanetName(name);
      },
      onSaveToGallery: () => {
        state.saveToGallery();
      },
      onLoadFromGallery: (planetId: string) => {
        clearPreview();
        state.loadFromGallery(planetId);
      },
      onDeleteFromGallery: (planetId: string) => {
        state.deleteFromGallery(planetId);
      },
      onGetGallery: () => state.getGallery(),
      onNewPlanet: () => {
        clearPreview();
        lastPostcardShownTurn = -1;
        state.newPlanet({ mode: state.getSnapshot().mode });
      },
      onUiClick: () => {
        soundscape.unlock();
        soundscape.playUiClick();
      },
    },
    soundscape.isMuted(),
    quickPlace
  );

  const handleSnapshot = (snapshot: PlanetSnapshot): void => {
    scene.syncSnapshot(snapshot);
    hud.update(snapshot);

    const ev = snapshot.lastEvent;
    if (!ev) return;

    switch (ev.type) {
      case 'tile_placed': {
        const cell = state.cells[ev.tileId];
        soundscape.playPlacement(
          ev.biome,
          ev.combo,
          cell ? Math.abs(cell.latitude) : 0.5,
          ev.isPentagon
        );
        if (ev.evolutions.length > 0) {
          soundscape.playEvolution();
          hud.showToast(`✨ Evolved: ${ev.evolutions[0].label}`);
        }
        break;
      }
      case 'tile_erased':
      case 'undo':
        soundscape.playUndo();
        break;
      case 'wish_completed':
        soundscape.playWishComplete();
        scene.triggerWishCelebration(ev.wish.tileId);
        hud.showToast(`✦ Wish Complete! +${ev.wish.rewardTiles} Tiles`);
        break;
      case 'wonder_unlocked':
        soundscape.playWonderUnlocked();
        hud.showToast(`✨ Era Wonder: ${ev.wonder.name}`);
        break;
      case 'planet_completed':
        soundscape.playPlanetComplete();
        if (lastPostcardShownTurn !== snapshot.turn) {
          lastPostcardShownTurn = snapshot.turn;
          window.setTimeout(() => {
            hud.openPostcard(state.getSnapshot());
          }, 650);
        }
        break;
      case 'planet_reset':
        clearPreview();
        hud.showToast(`New world: ${snapshot.planetName}`);
        break;
    }
  };

  // Initial sync
  const initialSnapshot = state.getSnapshot();
  scene.syncSnapshot(initialSnapshot);
  hud.update(initialSnapshot);
  hud.setTimeReadout(scene.getTimeOfDay(), scene.isAutoTime());

  state.subscribe(handleSnapshot);

  // Periodic climate decay + adaptive ambience update (1 Hz)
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
