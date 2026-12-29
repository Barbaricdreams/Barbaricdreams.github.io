import { ARCHETYPES, getArchetypeMeta, getDailyDateKey } from '../sim/archetypes';
import { PLANET_TRIALS } from '../sim/trials';
import {
  ALL_BIOMES,
  type AetherPowerId,
  type BiomeType,
  type BlessingId,
  type CaptainsLog,
  type CodexProgress,
  type CosmeticThemeId,
  type EraInfo,
  type EvolutionRecipe,
  type GameMode,
  type PlacementPreview,
  type PlanetArchetype,
  type PlanetBlessing,
  type PlanetSnapshot,
  type SavedPlanet,
  type ThemeUnlockInfo,
  type TileInspection,
  type TilePack,
  type TilePackId,
  type TrialDefinition,
  type TrialId,
  type WeatherMode,
} from '../sim/types';

export interface ScreenPosition {
  x: number;
  y: number;
  visible: boolean;
}

export type FloatingPopupVariant =
  | 'score'
  | 'evolution'
  | 'flow'
  | 'wish'
  | 'rain'
  | 'perfect'
  | 'network'
  | 'starfall'
  | 'awaken';
export type GraphicsQuality = 'ultra' | 'eco';
export type TitleTab = 'voyage' | 'trials' | 'sandbox';

const POWER_COSTS: Readonly<Record<AetherPowerId, number>> = {
  flux: 2,
  raincaller: 3,
  awaken: 5,
};

export interface HudCallbacks {
  onSelectHand: (index: number) => void;
  onSwapHold: () => void;
  onSelectSandboxBiome: (biome: BiomeType | null) => void;
  onUndo: () => void;
  onToggleMode: (mode: GameMode) => void;
  onConfirmPreview: () => void;
  onCancelPreview: () => void;
  onCycleTimePreset: () => string;
  onScrubTime: (hour: number) => void;
  onCycleWeather: () => WeatherMode;
  onToggleMute: () => boolean;
  onFocusTile: (tileId: number) => void;
  onToggleQuickPlace: (enabled: boolean) => void;
  onSetGraphicsQuality: (quality: GraphicsQuality) => void;
  onToggleRing: () => boolean;
  onRenamePlanet: (name: string) => void;
  onSaveToGallery: () => void;
  onLoadFromGallery: (planetId: string) => void;
  onDeleteFromGallery: (planetId: string) => void;
  onGetGallery: () => readonly SavedPlanet[];
  onNewPlanet: (archetype?: PlanetArchetype, mode?: GameMode) => void;
  onStartTrial: (trialId: TrialId) => void;
  onContinueVoyage: () => void;
  onChooseBlessing: (id: BlessingId) => void;
  onChooseTilePack: (packId: TilePackId) => void;
  onUseFluxReroll: () => void;
  onToggleRaincaller: () => void;
  onToggleAwaken: () => void;
  onGetCaptainsLog: () => CaptainsLog;
  onCloseInspector: () => void;
  onGetEvolutionRecipes: () => readonly EvolutionRecipe[];
  onGetThemeUnlocks: () => readonly ThemeUnlockInfo[];
  onSelectTheme: (theme: CosmeticThemeId) => boolean;
  onExportPostcard: () => void;
  onUiClick?: () => void;
}

const TUTORIAL_STORAGE_KEY = 'orbita_tutorial_done_v2';

const BIOME_META: Record<BiomeType, { label: string; color: string }> = {
  ocean: { label: 'Ocean', color: '#38bdf8' },
  meadow: { label: 'Meadow', color: '#6ee7b7' },
  forest: { label: 'Forest', color: '#34d399' },
  mountain: { label: 'Mountain', color: '#cbd5e1' },
  desert: { label: 'Desert', color: '#f5b971' },
  village: { label: 'Village', color: '#f28482' },
  windmill: { label: 'Windmill', color: '#f5c469' },
  observatory: { label: 'Observatory', color: '#b892ff' },
  volcano: { label: 'Volcano', color: '#fb7185' },
  sanctuary: { label: 'Sanctuary', color: '#2dd4bf' },
};

const THEME_SWATCHES: Record<CosmeticThemeId, readonly [string, string, string]> = {
  classic: ['#38bdf8', '#52b788', '#f5c469'],
  sakura: ['#60a5fa', '#f9a8d4', '#fde68a'],
  autumn: ['#38bdf8', '#ea580c', '#facc15'],
  biolume: ['#06b6d4', '#2dd4bf', '#c084fc'],
};

function getBiomeIconSvg(biome: BiomeType | 'eraser'): string {
  switch (biome) {
    case 'ocean':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#0e4f70"/>
        <path d="M5 17c2.5-2 5-2 7.5 0s5 2 7.5 0 5-2 7 0" stroke="#7dd3fc" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M7 22c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0 4.4-1.6 6.2 0" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="11" cy="10" r="2.2" fill="#bae6fd" opacity="0.7"/>
      </svg>`;
    case 'meadow':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#2d6a4f"/>
        <path d="M5 21c4-5 9-6 14-3 3 1.8 6 1.5 8.5-.5V25c-3 3-7 4-11.5 4S7.5 27 5 23.5V21z" fill="#52b788"/>
        <circle cx="11" cy="17" r="1.8" fill="#fde68a"/>
        <circle cx="17" cy="15" r="1.6" fill="#fbcfe8"/>
        <circle cx="22" cy="18" r="1.8" fill="#fde68a"/>
      </svg>`;
    case 'forest':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#1b4332"/>
        <polygon points="16,5 9,17 23,17" fill="#40916c"/>
        <polygon points="16,10 8,22 24,22" fill="#52b788"/>
        <rect x="14.2" y="21.5" width="3.6" height="5" rx="1" fill="#9c6644"/>
      </svg>`;
    case 'mountain':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#334155"/>
        <polygon points="16,6 6,24 26,24" fill="#94a3b8"/>
        <polygon points="16,6 11.5,14 14.5,12.8 16,14.5 18,12.5 20.5,14" fill="#f8fafc"/>
        <polygon points="22,12 16,24 27,24" fill="#64748b" opacity="0.8"/>
      </svg>`;
    case 'desert':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#9c5a32"/>
        <circle cx="22" cy="10" r="3.2" fill="#fde68a"/>
        <path d="M4 21c4-4 9-5 14-1.5 3.5 2.2 7 2 10 .5v4c-3 3-7 4-12 4S7 26.5 4 23v-2z" fill="#e9a96b"/>
        <path d="M6 24c4-2.5 8-2.5 13 0" stroke="#f7d098" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'village':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#3b3348"/>
        <polygon points="16,7 7,15.5 25,15.5" fill="#e07a5f"/>
        <rect x="9.5" y="15" width="13" height="9.5" rx="1.5" fill="#f4ede1"/>
        <rect x="14.2" y="18.5" width="3.6" height="6" rx="0.8" fill="#8d5b4c"/>
        <rect x="11" y="17.2" width="2.4" height="2.4" rx="0.5" fill="#f5c469"/>
        <rect x="18.6" y="17.2" width="2.4" height="2.4" rx="0.5" fill="#f5c469"/>
      </svg>`;
    case 'windmill':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#3d352e"/>
        <polygon points="13,25 14.5,12 17.5,12 19,25" fill="#d4a373"/>
        <line x1="16" y1="12" x2="8.5" y2="6.5" stroke="#fef3c7" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="16" y1="12" x2="23.5" y2="17.5" stroke="#fef3c7" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="16" y1="12" x2="21.5" y2="5.5" stroke="#fde68a" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="16" y1="12" x2="10.5" y2="18.5" stroke="#fde68a" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="16" cy="12" r="2.2" fill="#e07a5f"/>
      </svg>`;
    case 'observatory':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#231942"/>
        <path d="M9 19a7 7 0 0 1 14 0v5H9v-5z" fill="#c08497"/>
        <path d="M16 12v7" stroke="#231942" stroke-width="2.4"/>
        <line x1="16" y1="14" x2="23" y2="8" stroke="#f5c469" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="9.5" cy="9.5" r="1.4" fill="#fef3c7"/>
        <circle cx="24" cy="13" r="1.1" fill="#e0c3fc"/>
      </svg>`;
    case 'volcano':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#2b1720"/>
        <polygon points="12.5,11 19.5,11 26,25 6,25" fill="#573d47"/>
        <path d="M12.5 11h7l-1.3 4.2-2.2-1.8-2.2 2.4L12.5 11z" fill="#fb7185"/>
        <ellipse cx="16" cy="11" rx="3.5" ry="1.4" fill="#fde047"/>
        <circle cx="13.5" cy="7.5" r="1.2" fill="#fb923c"/>
        <circle cx="18.8" cy="6.6" r="1.4" fill="#fde047"/>
        <circle cx="16" cy="5.2" r="1" fill="#fb7185"/>
      </svg>`;
    case 'sanctuary':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#12313b"/>
        <ellipse cx="16" cy="13" rx="8.5" ry="3.2" stroke="#5eead4" stroke-width="1.6" opacity="0.85"/>
        <polygon points="16,5 21,15 16,25 11,15" fill="#2dd4bf"/>
        <polygon points="16,5 19,15 16,25" fill="#99f6e4" opacity="0.65"/>
        <circle cx="16" cy="15" r="2.2" fill="#fef9c3"/>
      </svg>`;
    case 'eraser':
      return `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#3a232a"/>
        <path d="M11 22l9-9a2.5 2.5 0 0 0 0-3.5l-1.5-1.5a2.5 2.5 0 0 0-3.5 0l-9 9a2.5 2.5 0 0 0 0 3.5l1.5 1.5H11z" fill="#f2707a"/>
        <path d="M10 23h13" stroke="#fda4af" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
  }
}

const ICONS = {
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  audioOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  audioOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  codex: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  gallery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-24 12 12)"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
};

const WEATHER_LABELS: Record<WeatherMode, string> = {
  auto: 'Auto',
  clear: 'Clear',
  rain: 'Rain',
  aurora: 'Aurora',
};

const TUTORIAL_STEPS: readonly string[] = [
  'Spin the globe & tap any empty tile to preview 3D Synergy Arcs.',
  'Watch the glowing arcs connect neighbors — tap Place Tile to build!',
  'Tap any placed tile to inspect evolution hints, or charge Raincaller!',
];

function attachDialogLightDismissFallback(dialog: HTMLDialogElement): void {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  let pressedOutside = false;
  const isOutside = (e: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e)) {
      dialog.close();
    }
    pressedOutside = false;
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadTutorialDone(): boolean {
  try {
    return window.localStorage.getItem(TUTORIAL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveTutorialDone(): void {
  try {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  // Title overlay
  private titleOverlayEl!: HTMLElement;
  private selectedArchetype: PlanetArchetype = 'archipelago';
  private selectedTrial: TrialId = 'maritime_republic';
  private titleTab: TitleTab = 'voyage';
  private titleHasSave = false;
  private titleOpen = false;

  // Top bar elements
  private harmonyFillEl!: SVGCircleElement;
  private harmonyValueEl!: HTMLElement;
  private eraBadgeEl!: HTMLElement;
  private scoreValueEl!: HTMLElement;
  private deckLabelEl!: HTMLElement;
  private deckValueEl!: HTMLElement;
  private modeBtn!: HTMLButtonElement;
  private timeBtn!: HTMLButtonElement;
  private audioBtn!: HTMLButtonElement;
  private codexBadgeEl!: HTMLElement;
  private v4StripEl!: HTMLElement;
  private epochWrapEl!: HTMLButtonElement;
  private epochLabelEl!: HTMLElement;
  private epochNumbersEl!: HTMLElement;
  private epochFillEl!: HTMLElement;
  private resVitalityEl!: HTMLElement;
  private resProsperityEl!: HTMLElement;
  private resAetherEl!: HTMLElement;
  private worldEventBannerEl!: HTMLElement;
  private trialTrackerEl!: HTMLElement;
  private wishStripEl!: HTMLElement;
  private blessingStripEl!: HTMLElement;
  private raincallerBannerEl!: HTMLElement;
  private toastEl!: HTMLElement;

  // Floating layers
  private popupsLayerEl!: HTMLElement;
  private previewBadgeEl!: HTMLElement;
  private previewVisible = false;
  private inspectorCardEl!: HTMLElement;
  private tutorialPillEl!: HTMLElement;
  private tutorialStep = 0; // 0, 1, 2; 3 = done

  // Bottom dock & Photo Studio
  private dockPanelEl!: HTMLElement;
  private photoBarEl!: HTMLElement;

  // Modals
  private draftDialog!: HTMLDialogElement;
  private packDraftDialog!: HTMLDialogElement;
  private captainsLogDialog!: HTMLDialogElement;
  private codexDialog!: HTMLDialogElement;
  private postcardDialog!: HTMLDialogElement;
  private galleryDialog!: HTMLDialogElement;
  private settingsDialog!: HTMLDialogElement;

  private lastSnapshot: PlanetSnapshot | null = null;
  private muted = false;
  private quickPlace = false;
  private graphicsQuality: GraphicsQuality = 'ultra';
  private ringEnabled = false;
  private targetingPower: 'raincaller' | 'awaken' | null = null;
  private currentWeather: WeatherMode = 'auto';
  private currentTimeLabel = 'Auto';
  private currentTimeHour = 10.5;
  private toastTimer: number | null = null;

  constructor(
    container: HTMLElement,
    callbacks: HudCallbacks,
    initialMuted: boolean,
    initialQuickPlace: boolean,
    initialGraphicsQuality: GraphicsQuality = 'ultra',
    initialRingEnabled = false
  ) {
    this.callbacks = callbacks;
    this.muted = initialMuted;
    this.quickPlace = initialQuickPlace;
    this.graphicsQuality = initialGraphicsQuality;
    this.ringEnabled = initialRingEnabled;
    this.tutorialStep = loadTutorialDone() ? 3 : 0;

    this.root = document.createElement('div');
    this.root.className = 'orbita-hud';
    container.appendChild(this.root);

    this.buildDom();
  }

  private buildDom(): void {
    const circumference = 2 * Math.PI * 14.5;

    this.root.innerHTML = `
      <section class="title-overlay" data-ref="title-overlay" aria-label="ORBITA Title Screen"></section>

      <div class="hud-top-stack">
        <header class="hud-top-bar glass-surface hud-interactive" aria-label="Planet status">
          <div class="hud-metrics">
            <button type="button" class="harmony-ring-btn" data-action="open-postcard" aria-label="Open Planet Postcard">
              <svg class="harmony-ring-svg" viewBox="0 0 36 36" aria-hidden="true">
                <circle class="harmony-ring-track" cx="18" cy="18" r="14.5"></circle>
                <circle class="harmony-ring-fill" cx="18" cy="18" r="14.5"
                  stroke-dasharray="${circumference.toFixed(2)}"
                  stroke-dashoffset="${circumference.toFixed(2)}"></circle>
              </svg>
              <span class="harmony-ring-value">0%</span>
            </button>
            <span class="hud-era-badge" data-ref="era-badge" title="Current Era">Era I</span>
            <div class="hud-stat">
              <span class="hud-stat-label">Score</span>
              <span class="hud-stat-value" data-ref="score">0</span>
            </div>
            <div class="hud-stat">
              <span class="hud-stat-label" data-ref="deck-label">Deck</span>
              <span class="hud-stat-value" data-ref="deck-value">18</span>
            </div>
          </div>

          <div class="hud-actions">
            <button type="button" class="mode-pill-btn" data-action="toggle-mode" aria-label="Switch game mode">Voyage</button>
            <button type="button" class="icon-btn" data-action="cycle-time" aria-label="Cycle time of day" title="Time: Auto">${ICONS.sun}</button>
            <button type="button" class="icon-btn" data-action="toggle-audio" aria-label="Toggle sound">${this.muted ? ICONS.audioOff : ICONS.audioOn}</button>
            <button type="button" class="icon-btn" data-action="open-codex" aria-label="Open Evolution Codex" title="Evolution Codex">
              ${ICONS.codex}
              <span class="icon-btn-badge" data-ref="codex-badge">0</span>
            </button>
            <button type="button" class="icon-btn" data-action="open-gallery" aria-label="Open Solar System Gallery" title="Solar System Gallery">${ICONS.gallery}</button>
            <button type="button" class="icon-btn" data-action="open-settings" aria-label="Open Settings and Themes" title="Settings & Themes">${ICONS.settings}</button>
          </div>
        </header>

        <div class="hud-v4-strip hud-interactive" data-ref="v4-strip" aria-label="Epoch progress and living resources">
          <button type="button" class="epoch-progress-wrap" data-ref="epoch-wrap" data-action="open-pack-draft" aria-label="Epoch Goal Progress">
            <div class="epoch-progress-head">
              <span class="epoch-label" data-ref="epoch-label">Epoch 1</span>
              <span class="epoch-numbers" data-ref="epoch-numbers">0 / 160</span>
            </div>
            <div class="epoch-bar-track">
              <div class="epoch-bar-fill" data-ref="epoch-fill" style="width:0%"></div>
            </div>
          </button>
          <div class="resource-pips" aria-label="Living Resources">
            <span class="resource-pip is-vitality" title="Vitality"><span class="resource-pip-dot" aria-hidden="true"></span><span data-ref="res-vitality">0</span></span>
            <span class="resource-pip is-prosperity" title="Prosperity"><span class="resource-pip-dot" aria-hidden="true"></span><span data-ref="res-prosperity">0</span></span>
            <span class="resource-pip is-aether" title="Aether (Power Fuel)"><span class="resource-pip-dot" aria-hidden="true"></span>⚡<span data-ref="res-aether">0</span></span>
          </div>
        </div>

        <div class="world-event-banner hud-interactive" data-ref="world-event-banner" role="status"></div>
        <div class="trial-tracker-pill hud-interactive" data-ref="trial-tracker" role="status"></div>
        <div class="wish-strip hud-interactive" data-ref="wish-strip" aria-label="World Wishes"></div>
        <div class="blessing-chip-strip hud-interactive" data-ref="blessing-strip" aria-label="Active Planet Blessings"></div>
        <div class="raincaller-banner hud-interactive" data-ref="raincaller-banner" role="status">
          <span data-ref="targeting-banner-text">⛈️ Tap any tile to summon Raincaller</span>
          <button type="button" class="raincaller-cancel-btn" data-action="cancel-targeting">Cancel</button>
        </div>
      </div>

      <div class="hud-toast" data-ref="toast" role="status" aria-live="polite"></div>
      <div class="floating-popups-layer" data-ref="popups-layer" aria-hidden="true"></div>
      <div class="preview-badge" data-ref="preview-badge" aria-live="polite"></div>

      <aside class="inspector-card glass-surface" data-ref="inspector-card" aria-label="Tile Inspector"></aside>
      <div class="tutorial-pill hud-interactive" data-ref="tutorial-pill" role="status"></div>

      <div class="hud-bottom-dock">
        <div class="dock-panel glass-surface hud-interactive" data-ref="dock-panel"></div>
      </div>

      <div class="photo-bar glass-surface hud-interactive" data-ref="photo-bar" aria-label="Photo Mode Studio"></div>

      <dialog class="orbita-dialog" data-ref="draft-dialog" closedby="none" aria-labelledby="draft-title"></dialog>
      <dialog class="orbita-dialog" data-ref="pack-draft-dialog" closedby="none" aria-labelledby="pack-draft-title"></dialog>
      <dialog class="orbita-dialog" data-ref="captains-log-dialog" closedby="any" aria-labelledby="captains-log-title"></dialog>
      <dialog class="orbita-dialog" data-ref="codex-dialog" closedby="any" aria-labelledby="codex-title"></dialog>
      <dialog class="orbita-dialog" data-ref="postcard-dialog" closedby="any" aria-labelledby="postcard-title"></dialog>
      <dialog class="orbita-dialog" data-ref="gallery-dialog" closedby="any" aria-labelledby="gallery-title"></dialog>
      <dialog class="orbita-dialog" data-ref="settings-dialog" closedby="any" aria-labelledby="settings-title"></dialog>
    `;

    this.titleOverlayEl = this.root.querySelector('[data-ref="title-overlay"]') as HTMLElement;
    this.harmonyFillEl = this.root.querySelector('.harmony-ring-fill') as SVGCircleElement;
    this.harmonyValueEl = this.root.querySelector('.harmony-ring-value') as HTMLElement;
    this.eraBadgeEl = this.root.querySelector('[data-ref="era-badge"]') as HTMLElement;
    this.scoreValueEl = this.root.querySelector('[data-ref="score"]') as HTMLElement;
    this.deckLabelEl = this.root.querySelector('[data-ref="deck-label"]') as HTMLElement;
    this.deckValueEl = this.root.querySelector('[data-ref="deck-value"]') as HTMLElement;
    this.modeBtn = this.root.querySelector('[data-action="toggle-mode"]') as HTMLButtonElement;
    this.timeBtn = this.root.querySelector('[data-action="cycle-time"]') as HTMLButtonElement;
    this.audioBtn = this.root.querySelector('[data-action="toggle-audio"]') as HTMLButtonElement;
    this.codexBadgeEl = this.root.querySelector('[data-ref="codex-badge"]') as HTMLElement;
    this.v4StripEl = this.root.querySelector('[data-ref="v4-strip"]') as HTMLElement;
    this.epochWrapEl = this.root.querySelector('[data-ref="epoch-wrap"]') as HTMLButtonElement;
    this.epochLabelEl = this.root.querySelector('[data-ref="epoch-label"]') as HTMLElement;
    this.epochNumbersEl = this.root.querySelector('[data-ref="epoch-numbers"]') as HTMLElement;
    this.epochFillEl = this.root.querySelector('[data-ref="epoch-fill"]') as HTMLElement;
    this.resVitalityEl = this.root.querySelector('[data-ref="res-vitality"]') as HTMLElement;
    this.resProsperityEl = this.root.querySelector('[data-ref="res-prosperity"]') as HTMLElement;
    this.resAetherEl = this.root.querySelector('[data-ref="res-aether"]') as HTMLElement;
    this.worldEventBannerEl = this.root.querySelector('[data-ref="world-event-banner"]') as HTMLElement;
    this.trialTrackerEl = this.root.querySelector('[data-ref="trial-tracker"]') as HTMLElement;
    this.wishStripEl = this.root.querySelector('[data-ref="wish-strip"]') as HTMLElement;
    this.blessingStripEl = this.root.querySelector('[data-ref="blessing-strip"]') as HTMLElement;
    this.raincallerBannerEl = this.root.querySelector('[data-ref="raincaller-banner"]') as HTMLElement;
    this.toastEl = this.root.querySelector('[data-ref="toast"]') as HTMLElement;
    this.popupsLayerEl = this.root.querySelector('[data-ref="popups-layer"]') as HTMLElement;
    this.previewBadgeEl = this.root.querySelector('[data-ref="preview-badge"]') as HTMLElement;
    this.inspectorCardEl = this.root.querySelector('[data-ref="inspector-card"]') as HTMLElement;
    this.tutorialPillEl = this.root.querySelector('[data-ref="tutorial-pill"]') as HTMLElement;
    this.dockPanelEl = this.root.querySelector('[data-ref="dock-panel"]') as HTMLElement;
    this.photoBarEl = this.root.querySelector('[data-ref="photo-bar"]') as HTMLElement;
    this.photoBarEl.inert = true;

    this.draftDialog = this.root.querySelector('[data-ref="draft-dialog"]') as HTMLDialogElement;
    this.packDraftDialog = this.root.querySelector('[data-ref="pack-draft-dialog"]') as HTMLDialogElement;
    this.captainsLogDialog = this.root.querySelector('[data-ref="captains-log-dialog"]') as HTMLDialogElement;
    this.codexDialog = this.root.querySelector('[data-ref="codex-dialog"]') as HTMLDialogElement;
    this.postcardDialog = this.root.querySelector('[data-ref="postcard-dialog"]') as HTMLDialogElement;
    this.galleryDialog = this.root.querySelector('[data-ref="gallery-dialog"]') as HTMLDialogElement;
    this.settingsDialog = this.root.querySelector('[data-ref="settings-dialog"]') as HTMLDialogElement;

    // Prevent Esc from dismissing mandatory Era Blessing Draft or Epoch Pack Draft while choices remain
    this.draftDialog.addEventListener('cancel', (e) => {
      if (this.lastSnapshot?.pendingBlessingDraft?.length) {
        e.preventDefault();
      }
    });
    this.packDraftDialog.addEventListener('cancel', (e) => {
      if (this.lastSnapshot?.pendingPackDraft?.length) {
        e.preventDefault();
      }
    });

    attachDialogLightDismissFallback(this.captainsLogDialog);
    attachDialogLightDismissFallback(this.codexDialog);
    attachDialogLightDismissFallback(this.postcardDialog);
    attachDialogLightDismissFallback(this.galleryDialog);
    attachDialogLightDismissFallback(this.settingsDialog);

    this.bindStaticEvents();
    this.renderPhotoBar();
    this.renderTutorial();
  }

  private bindStaticEvents(): void {
    this.root.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      switch (action) {
        case 'title-tab': {
          const tab = target.dataset.tab as TitleTab | undefined;
          if (tab && tab !== this.titleTab) {
            this.callbacks.onUiClick?.();
            this.titleTab = tab;
            if (this.lastSnapshot) {
              this.renderTitleOverlay(this.lastSnapshot, this.titleHasSave);
            }
          }
          break;
        }
        case 'title-continue': {
          this.callbacks.onUiClick?.();
          this.closeTitleScreen();
          this.callbacks.onContinueVoyage();
          break;
        }
        case 'title-pick-archetype': {
          const arch = target.dataset.archetype as PlanetArchetype | undefined;
          if (arch) {
            this.callbacks.onUiClick?.();
            this.selectedArchetype = arch;
            if (this.lastSnapshot) {
              this.renderTitleOverlay(this.lastSnapshot, this.titleHasSave);
            }
          }
          break;
        }
        case 'title-pick-trial': {
          const trialId = target.dataset.trialId as TrialId | undefined;
          if (trialId) {
            this.callbacks.onUiClick?.();
            this.selectedTrial = trialId;
            if (this.lastSnapshot) {
              this.renderTitleOverlay(this.lastSnapshot, this.titleHasSave);
            }
          }
          break;
        }
        case 'title-start-voyage': {
          this.callbacks.onUiClick?.();
          this.closeTitleScreen();
          this.callbacks.onNewPlanet(this.selectedArchetype, 'voyage');
          break;
        }
        case 'title-start-trial': {
          this.callbacks.onUiClick?.();
          this.closeTitleScreen();
          this.callbacks.onStartTrial(this.selectedTrial);
          break;
        }
        case 'title-start-zen': {
          this.callbacks.onUiClick?.();
          this.closeTitleScreen();
          this.callbacks.onNewPlanet(this.selectedArchetype, 'sandbox');
          break;
        }
        case 'open-captains-log': {
          this.callbacks.onUiClick?.();
          if (this.lastSnapshot) {
            this.openCaptainsLog(this.callbacks.onGetCaptainsLog(), this.lastSnapshot);
          }
          break;
        }
        case 'open-pack-draft': {
          if (this.lastSnapshot?.pendingPackDraft?.length) {
            this.callbacks.onUiClick?.();
            this.openPackDraft(this.lastSnapshot.epoch, this.lastSnapshot.pendingPackDraft);
          }
          break;
        }
        case 'toggle-mode': {
          const nextMode: GameMode = this.lastSnapshot?.mode === 'sandbox' ? 'voyage' : 'sandbox';
          this.callbacks.onUiClick?.();
          this.callbacks.onToggleMode(nextMode);
          break;
        }
        case 'cycle-time': {
          this.callbacks.onUiClick?.();
          this.currentTimeLabel = this.callbacks.onCycleTimePreset();
          this.updateTimeIcon();
          this.showToast(`Time: ${this.currentTimeLabel}`);
          break;
        }
        case 'toggle-audio': {
          this.muted = this.callbacks.onToggleMute();
          this.updateAudioButton();
          break;
        }
        case 'open-codex': {
          this.callbacks.onUiClick?.();
          if (this.lastSnapshot) {
            this.openCodex(this.lastSnapshot.codex, this.callbacks.onGetEvolutionRecipes());
          }
          break;
        }
        case 'open-postcard': {
          this.callbacks.onUiClick?.();
          if (this.lastSnapshot) this.openPostcard(this.lastSnapshot);
          break;
        }
        case 'open-gallery': {
          this.callbacks.onUiClick?.();
          this.openGallery(this.callbacks.onGetGallery());
          break;
        }
        case 'open-settings': {
          this.callbacks.onUiClick?.();
          this.openSettings();
          break;
        }
        case 'select-hand': {
          const idx = Number(target.dataset.index);
          if (!Number.isNaN(idx)) {
            this.callbacks.onUiClick?.();
            this.callbacks.onSelectHand(idx);
          }
          break;
        }
        case 'swap-hold': {
          this.callbacks.onUiClick?.();
          this.callbacks.onSwapHold();
          break;
        }
        case 'use-flux': {
          this.callbacks.onUseFluxReroll();
          break;
        }
        case 'toggle-raincaller': {
          this.callbacks.onUiClick?.();
          this.callbacks.onToggleRaincaller();
          break;
        }
        case 'toggle-awaken': {
          this.callbacks.onUiClick?.();
          this.callbacks.onToggleAwaken();
          break;
        }
        case 'cancel-targeting': {
          this.callbacks.onUiClick?.();
          if (this.targetingPower === 'raincaller') {
            this.callbacks.onToggleRaincaller();
          } else if (this.targetingPower === 'awaken') {
            this.callbacks.onToggleAwaken();
          }
          break;
        }
        case 'select-sandbox': {
          const biome = target.dataset.biome;
          this.callbacks.onUiClick?.();
          this.callbacks.onSelectSandboxBiome(biome === 'eraser' ? null : (biome as BiomeType));
          break;
        }
        case 'undo': {
          this.callbacks.onUndo();
          break;
        }
        case 'confirm-preview': {
          this.callbacks.onConfirmPreview();
          break;
        }
        case 'cancel-preview': {
          this.callbacks.onUiClick?.();
          this.callbacks.onCancelPreview();
          break;
        }
        case 'close-inspector': {
          this.callbacks.onUiClick?.();
          this.hideInspector();
          this.callbacks.onCloseInspector();
          break;
        }
        case 'skip-tutorial': {
          this.callbacks.onUiClick?.();
          this.tutorialStep = 3;
          saveTutorialDone();
          this.renderTutorial();
          break;
        }
        case 'blessing-info': {
          const msg = target.dataset.desc;
          if (msg) this.showToast(msg);
          break;
        }
        case 'focus-wish':
        case 'focus-starfall': {
          const tileId = Number(target.dataset.tileId);
          if (!Number.isNaN(tileId)) {
            this.callbacks.onUiClick?.();
            this.callbacks.onFocusTile(tileId);
          }
          break;
        }
        case 'cycle-weather': {
          this.callbacks.onUiClick?.();
          this.currentWeather = this.callbacks.onCycleWeather();
          this.renderDock();
          this.renderPhotoBar();
          this.showToast(`Weather: ${WEATHER_LABELS[this.currentWeather]}`);
          break;
        }
        case 'toggle-ring': {
          this.callbacks.onUiClick?.();
          this.ringEnabled = this.callbacks.onToggleRing();
          this.renderDock();
          this.renderPhotoBar();
          this.showToast(this.ringEnabled ? '🪐 Planetary Rings On' : '🪐 Planetary Rings Off');
          break;
        }
        case 'enter-photo': {
          this.callbacks.onUiClick?.();
          this.setPhotoMode(true);
          break;
        }
        case 'exit-photo': {
          this.callbacks.onUiClick?.();
          this.setPhotoMode(false);
          break;
        }
        case 'export-postcard': {
          this.callbacks.onUiClick?.();
          this.callbacks.onExportPostcard();
          break;
        }
      }
    });

    this.root.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.dataset.action === 'scrub-time') {
        const hour = Number(target.value);
        this.currentTimeHour = hour;
        this.currentTimeLabel = `${Math.floor(hour).toString().padStart(2, '0')}:00`;
        this.root.querySelectorAll<HTMLElement>('[data-ref="time-readout"]').forEach((label) => {
          label.textContent = this.currentTimeLabel;
        });
        this.root.querySelectorAll<HTMLInputElement>('[data-action="scrub-time"]').forEach((slider) => {
          if (slider !== target) slider.value = hour.toFixed(1);
        });
        this.callbacks.onScrubTime(hour);
      }
    });
  }

  public isTitleOpen(): boolean {
    return this.titleOpen;
  }

  public openTitleScreen(snapshot: PlanetSnapshot, hasActiveSave: boolean, initialTab?: TitleTab): void {
    this.lastSnapshot = snapshot;
    this.selectedArchetype = snapshot.archetype ?? 'archipelago';
    this.titleHasSave = hasActiveSave;
    if (initialTab) this.titleTab = initialTab;
    this.titleOpen = true;
    this.titleOverlayEl.inert = false;
    this.root.classList.add('is-title-open');
    this.renderTitleOverlay(snapshot, hasActiveSave);
    this.titleOverlayEl.classList.add('is-visible');
  }

  public closeTitleScreen(): void {
    this.titleOpen = false;
    this.titleOverlayEl.inert = true;
    this.root.classList.remove('is-title-open');
    this.titleOverlayEl.classList.remove('is-visible');
    this.renderTutorial();
  }

  public closeAllModals(): void {
    if (this.draftDialog.open) this.draftDialog.close();
    if (this.packDraftDialog.open) this.packDraftDialog.close();
    if (this.captainsLogDialog.open) this.captainsLogDialog.close();
    if (this.codexDialog.open) this.codexDialog.close();
    if (this.postcardDialog.open) this.postcardDialog.close();
    if (this.galleryDialog.open) this.galleryDialog.close();
    if (this.settingsDialog.open) this.settingsDialog.close();
    this.setPhotoMode(false);
    this.popupsLayerEl.innerHTML = '';
  }

  private renderTitleOverlay(snapshot: PlanetSnapshot, hasActiveSave: boolean): void {
    const dailyKey = getDailyDateKey();
    const selectedMeta = getArchetypeMeta(this.selectedArchetype);
    const canContinue = hasActiveSave && !snapshot.isComplete;
    const log = snapshot.captainsLog;
    const completedSet = new Set(log.completedTrials);

    const continueHtml = canContinue
      ? `<button type="button" class="title-continue-btn" data-action="title-continue">
          <span class="title-continue-main">
            <span class="title-continue-label">▶ Continue ${snapshot.activeTrial ? `Trial ${snapshot.activeTrial.numeral}` : 'Voyage'}</span>
            <span class="title-continue-meta">${escapeHtml(snapshot.planetName)} · Epoch ${snapshot.epoch} · ${Math.round(snapshot.stats.harmony)}% Harmony</span>
          </span>
          <span aria-hidden="true">→</span>
        </button>`
      : '';

    const tabsHtml = `
      <div class="title-tabs" role="tablist" aria-label="Game Modes">
        <button type="button" class="title-tab-btn ${this.titleTab === 'voyage' ? 'is-active' : ''}"
          role="tab" aria-selected="${this.titleTab === 'voyage'}" data-action="title-tab" data-tab="voyage">
          Voyage
        </button>
        <button type="button" class="title-tab-btn ${this.titleTab === 'trials' ? 'is-active' : ''}"
          role="tab" aria-selected="${this.titleTab === 'trials'}" data-action="title-tab" data-tab="trials">
          Trials <span class="title-tab-badge">${log.completedTrials.length}/5</span>
        </button>
        <button type="button" class="title-tab-btn ${this.titleTab === 'sandbox' ? 'is-active' : ''}"
          role="tab" aria-selected="${this.titleTab === 'sandbox'}" data-action="title-tab" data-tab="sandbox">
          Sandbox
        </button>
      </div>
    `;

    const archetypeStripHtml = ARCHETYPES.map((arch) => {
      const isSelected = arch.id === this.selectedArchetype;
      return `<button type="button" class="archetype-card ${isSelected ? 'is-selected' : ''}"
        style="--arch-accent:${arch.accentColor}"
        data-action="title-pick-archetype" data-archetype="${arch.id}"
        aria-pressed="${isSelected}">
        <span class="archetype-card-top">
          <span class="archetype-icon" aria-hidden="true">${arch.icon}</span>
          ${arch.isDaily ? `<span class="archetype-daily-badge">Daily</span>` : ''}
        </span>
        <span class="archetype-name">${escapeHtml(arch.name)}</span>
        <span class="archetype-tagline">${escapeHtml(arch.tagline)}</span>
      </button>`;
    }).join('');

    let tabBodyHtml = '';
    if (this.titleTab === 'voyage') {
      tabBodyHtml = `
        <div class="title-section-row">
          <span class="title-section-label">Choose Planet Archetype</span>
          <span class="title-daily-chip">Daily · ${escapeHtml(dailyKey)}</span>
        </div>
        <div class="archetype-strip" role="listbox" aria-label="Planet Archetypes">
          ${archetypeStripHtml}
        </div>
        <div class="setting-desc" style="padding: 0 2px;">${escapeHtml(selectedMeta.description)}</div>
        <div class="title-actions-row">
          <button type="button" class="btn-primary" data-action="title-start-voyage">
            Launch ${escapeHtml(selectedMeta.name)}
          </button>
        </div>
      `;
    } else if (this.titleTab === 'trials') {
      const selectedTrialDef =
        PLANET_TRIALS.find((t) => t.id === this.selectedTrial) ?? PLANET_TRIALS[0];
      const trialsHtml = PLANET_TRIALS.map((trial) => {
        const isSelected = trial.id === this.selectedTrial;
        const won = completedSet.has(trial.id);
        return `<button type="button" class="trial-card ${isSelected ? 'is-selected' : ''}"
          style="--trial-accent:${trial.accentColor}"
          data-action="title-pick-trial" data-trial-id="${trial.id}" aria-pressed="${isSelected}">
          <span class="trial-card-icon" aria-hidden="true">${trial.icon}</span>
          <span class="trial-card-body">
            <span class="trial-card-top">
              <span class="trial-card-name">Trial ${trial.numeral} · ${escapeHtml(trial.name)}</span>
              <span class="trial-card-meta">
                <span class="trial-limit-chip">${trial.deckLimit} tiles</span>
                ${won ? `<span class="trial-medal-badge">🏅 Gold</span>` : ''}
              </span>
            </span>
            <span class="trial-card-goal">${escapeHtml(trial.goalSummary)}</span>
          </span>
        </button>`;
      }).join('');

      tabBodyHtml = `
        <div class="title-section-row">
          <span class="title-section-label">5 Handcrafted Planet Trials</span>
          <span class="title-daily-chip">🏅 ${log.completedTrials.length}/5 Gold</span>
        </div>
        <div class="trials-list" role="listbox" aria-label="Planet Trials">
          ${trialsHtml}
        </div>
        <div class="title-actions-row">
          <button type="button" class="btn-primary" data-action="title-start-trial">
            Begin Trial ${selectedTrialDef.numeral}: ${escapeHtml(selectedTrialDef.name)}
          </button>
        </div>
      `;
    } else {
      tabBodyHtml = `
        <div class="title-section-row">
          <span class="title-section-label">Zen Sandbox Starter World</span>
          <span class="title-daily-chip">Unlimited Tiles</span>
        </div>
        <div class="archetype-strip" role="listbox" aria-label="Sandbox Archetypes">
          ${archetypeStripHtml}
        </div>
        <div class="setting-desc" style="padding: 0 2px;">Sculpt freely with all 10 biomes, Photo Mode Studio, planetary rings & weather controls.</div>
        <div class="title-actions-row">
          <button type="button" class="btn-primary" data-action="title-start-zen">
            Open ${escapeHtml(selectedMeta.name)} Sandbox
          </button>
        </div>
      `;
    }

    this.titleOverlayEl.innerHTML = `
      <div class="title-hero">
        <span class="title-badge">✦ ORBITA 4.0</span>
        <h1 class="title-logo">ORBITA</h1>
        <p class="title-subtitle">Living Pocket Planet</p>
      </div>

      <div class="title-card glass-surface hud-interactive">
        ${continueHtml}
        ${tabsHtml}
        ${tabBodyHtml}
        <div class="title-meta-footer">
          <button type="button" class="title-log-btn" data-action="open-captains-log">
            🧭 Captain's Log
          </button>
          <span>★ ${snapshot.codex.totalStars} Stars</span>
          <span>•</span>
          <span>${snapshot.codex.discoveredEvolutions.length}/${snapshot.codex.totalEvolutions} Evo</span>
        </div>
      </div>
    `;
  }

  public advanceTutorial(completedStep: 1 | 2 | 3): void {
    if (this.tutorialStep >= 3) return;
    if (completedStep === 1 && this.tutorialStep === 0) {
      this.tutorialStep = 1;
    } else if (completedStep === 2 && this.tutorialStep <= 1) {
      this.tutorialStep = 2;
    } else if (completedStep === 3 && this.tutorialStep <= 2) {
      this.tutorialStep = 3;
      saveTutorialDone();
    }
    this.renderTutorial();
  }

  private renderTutorial(): void {
    if (this.tutorialStep >= 3 || this.titleOpen) {
      this.tutorialPillEl.classList.remove('is-visible');
      return;
    }
    const text = TUTORIAL_STEPS[this.tutorialStep];
    this.tutorialPillEl.innerHTML = `
      <div class="tutorial-text-wrap">
        <span class="tutorial-step-badge">${this.tutorialStep + 1}/3</span>
        <span class="tutorial-copy">${escapeHtml(text)}</span>
      </div>
      <button type="button" class="tutorial-skip-btn" data-action="skip-tutorial">Skip</button>
    `;
    this.tutorialPillEl.classList.add('is-visible');
  }

  public spawnFloatingPopup(
    text: string,
    pos: ScreenPosition | null,
    variant: FloatingPopupVariant = 'score',
    offsetY = 0
  ): void {
    if (!pos || !pos.visible) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const x = Math.max(76, Math.min(vw - 76, pos.x));
    const y = Math.max(120, Math.min(vh - 160, pos.y + offsetY));

    const el = document.createElement('div');
    el.className = `floating-popup is-${variant}`;
    el.textContent = text;
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    this.popupsLayerEl.appendChild(el);

    const remove = (): void => {
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    el.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, 1300);
  }

  public setTargetingPower(power: 'raincaller' | 'awaken' | null): void {
    this.targetingPower = power;
    const textEl = this.raincallerBannerEl.querySelector<HTMLElement>('[data-ref="targeting-banner-text"]');
    if (textEl) {
      textEl.textContent =
        power === 'awaken'
          ? '☀️ Tap any placed tile for Awaken Surge (5⚡)'
          : '⛈️ Tap any tile to summon Raincaller (3⚡)';
    }
    this.raincallerBannerEl.classList.toggle('is-visible', power !== null);
    this.raincallerBannerEl.classList.toggle('is-awaken', power === 'awaken');
    this.renderDock();
  }

  public setRaincallerTargeting(active: boolean): void {
    this.setTargetingPower(active ? 'raincaller' : null);
  }

  public showInspector(info: TileInspection): void {
    if (!info.biome) {
      this.hideInspector();
      return;
    }

    const tempPct = Math.max(0, Math.min(100, Math.round(info.temperature * 100)));
    const moistPct = Math.max(0, Math.min(100, Math.round(info.moisture * 100)));
    const zoneLabel = info.climateZone.charAt(0).toUpperCase() + info.climateZone.slice(1);
    const evoPill =
      info.evolution !== 'none'
        ? `<span class="inspector-evo-pill">✨ ${escapeHtml(info.evolutionLabel)}</span>`
        : '';
    const leyPill = info.isPentagon ? `<span class="preview-ley-tag">Ley Node</span>` : '';
    const hintText = info.nextEvolutionHint
      ? `💡 ${escapeHtml(info.nextEvolutionHint)}`
      : info.evolution !== 'none'
        ? `✨ Fully evolved ${escapeHtml(info.evolutionLabel)} thriving on your planet.`
        : `✦ Connect complementary biomes around this tile to unlock synergies.`;

    this.inspectorCardEl.innerHTML = `
      <div class="inspector-header">
        <div class="inspector-title-group">
          <span class="inspector-icon">${getBiomeIconSvg(info.biome)}</span>
          <div class="inspector-names">
            <div class="inspector-name-row">
              <span class="inspector-biome-name">${escapeHtml(info.biomeLabel)}</span>
              ${evoPill}
              ${leyPill}
            </div>
            <span class="inspector-sub">${zoneLabel} Zone · Pop ${info.population} · ${info.synergyLinks.length} Synergy Links</span>
          </div>
        </div>
        <button type="button" class="dialog-close-btn" data-action="close-inspector" aria-label="Close inspector">✕</button>
      </div>
      <div class="inspector-bars">
        <div class="climate-bar-item">
          <div class="climate-bar-head"><span>Temperature</span><span>${tempPct}%</span></div>
          <div class="climate-bar-track"><div class="climate-bar-fill is-temp" style="width:${tempPct}%"></div></div>
        </div>
        <div class="climate-bar-item">
          <div class="climate-bar-head"><span>Moisture</span><span>${moistPct}%</span></div>
          <div class="climate-bar-track"><div class="climate-bar-fill is-moisture" style="width:${moistPct}%"></div></div>
        </div>
      </div>
      <div class="inspector-hint">${hintText}</div>
    `;
    this.inspectorCardEl.classList.add('is-visible');
  }

  public hideInspector(): void {
    this.inspectorCardEl.classList.remove('is-visible');
  }

  private updateAudioButton(): void {
    this.audioBtn.innerHTML = this.muted ? ICONS.audioOff : ICONS.audioOn;
    this.audioBtn.classList.toggle('is-active', !this.muted);
    this.audioBtn.setAttribute('aria-label', this.muted ? 'Unmute sound' : 'Mute sound');
  }

  private updateTimeIcon(): void {
    const isNight = this.currentTimeLabel.toLowerCase() === 'night';
    this.timeBtn.innerHTML = isNight ? ICONS.moon : ICONS.sun;
    this.timeBtn.title = `Time: ${this.currentTimeLabel}`;
  }

  public setPhotoMode(enabled: boolean): void {
    this.photoBarEl.inert = !enabled;
    this.root.classList.toggle('is-photo-mode', enabled);
    if (enabled) {
      this.renderPhotoBar();
    }
  }

  public setRingEnabled(enabled: boolean): void {
    if (this.ringEnabled === enabled) return;
    this.ringEnabled = enabled;
    this.renderDock();
    this.renderPhotoBar();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
  }

  private renderPhotoBar(): void {
    this.photoBarEl.innerHTML = `
      <div class="photo-studio-slider-row">
        <span class="time-scrubber-label" data-ref="time-readout">${escapeHtml(this.currentTimeLabel)}</span>
        <input type="range" class="time-scrubber" min="0" max="24" step="0.1"
          value="${this.currentTimeHour.toFixed(1)}"
          data-action="scrub-time" aria-label="Sun angle and time of day" />
      </div>
      <div class="photo-studio-actions">
        <button type="button" class="photo-action-btn" data-action="cycle-weather" aria-label="Cycle weather">
          ☁ ${WEATHER_LABELS[this.currentWeather]}
        </button>
        <button type="button" class="photo-action-btn ${this.ringEnabled ? 'is-active' : ''}" data-action="toggle-ring" aria-pressed="${this.ringEnabled}" aria-label="Toggle Planetary Ring">
          🪐 Ring
        </button>
        <button type="button" class="photo-action-btn is-primary" data-action="export-postcard">
          📸 Save Postcard
        </button>
        <button type="button" class="photo-action-btn" data-action="exit-photo" aria-label="Exit Photo Mode">
          Done
        </button>
      </div>
    `;
  }

  public setTimeReadout(hour: number, isAuto: boolean): void {
    this.currentTimeHour = hour;
    this.currentTimeLabel = isAuto ? 'Auto' : `${Math.floor(hour).toString().padStart(2, '0')}:00`;
    this.root.querySelectorAll<HTMLInputElement>('[data-action="scrub-time"]').forEach((slider) => {
      if (document.activeElement !== slider) {
        slider.value = hour.toFixed(1);
      }
    });
    this.root.querySelectorAll<HTMLElement>('[data-ref="time-readout"]').forEach((label) => {
      label.textContent = this.currentTimeLabel;
    });
  }

  public showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 2800);
  }

  public update(snapshot: PlanetSnapshot): void {
    this.lastSnapshot = snapshot;

    // Harmony ring
    const harmony = Math.max(0, Math.min(100, Math.round(snapshot.stats.harmony)));
    const circumference = 2 * Math.PI * 14.5;
    const offset = circumference * (1 - harmony / 100);
    this.harmonyFillEl.style.strokeDashoffset = offset.toFixed(2);
    this.harmonyValueEl.textContent = `${harmony}%`;

    // Era badge
    this.eraBadgeEl.textContent = `Era ${snapshot.era.numeral}`;
    this.eraBadgeEl.title = `Era ${snapshot.era.numeral}: ${snapshot.era.name}`;

    // Score & deck/tiles
    this.scoreValueEl.textContent = snapshot.stats.score.toLocaleString();
    if (snapshot.mode === 'voyage') {
      this.deckLabelEl.textContent = 'Deck';
      this.deckValueEl.textContent = String(snapshot.deckRemaining);
      this.deckValueEl.classList.toggle('is-low', snapshot.deckRemaining <= 5);
    } else {
      this.deckLabelEl.textContent = 'Tiles';
      this.deckValueEl.textContent = `${snapshot.stats.tilesPlaced}/${snapshot.stats.totalTiles}`;
      this.deckValueEl.classList.remove('is-low');
    }

    // Codex count badge
    this.codexBadgeEl.textContent = String(snapshot.codex.discoveredEvolutions.length);

    // Mode pill
    const isSandbox = snapshot.mode === 'sandbox';
    this.modeBtn.textContent = snapshot.activeTrial ? `Trial ${snapshot.activeTrial.numeral}` : isSandbox ? 'Zen' : 'Voyage';
    this.modeBtn.classList.toggle('is-sandbox', isSandbox);

    // v4 Epoch Goal Bar + 3 Living Resource Pips
    const showV4Strip = snapshot.mode === 'voyage';
    this.v4StripEl.style.display = showV4Strip ? 'flex' : 'none';
    if (showV4Strip) {
      const span = Math.max(1, snapshot.epochGoal - snapshot.epochPrevGoal);
      const rawPct = ((snapshot.stats.score - snapshot.epochPrevGoal) / span) * 100;
      const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
      const hasPendingPack = Boolean(snapshot.pendingPackDraft && snapshot.pendingPackDraft.length > 0);
      this.epochLabelEl.textContent = hasPendingPack
        ? `✦ Draft Ready!`
        : `Epoch ${snapshot.epoch}`;
      this.epochNumbersEl.textContent = `${snapshot.stats.score} / ${snapshot.epochGoal}`;
      this.epochFillEl.style.width = `${hasPendingPack ? 100 : pct}%`;
      this.epochWrapEl.classList.toggle('is-close', pct >= 78 || hasPendingPack);
      this.epochWrapEl.classList.toggle('is-clickable', hasPendingPack);

      this.resVitalityEl.textContent = String(snapshot.resources.vitality);
      this.resProsperityEl.textContent = String(snapshot.resources.prosperity);
      this.resAetherEl.textContent = String(snapshot.resources.aether);
    }

    this.updateAudioButton();
    this.renderWorldEvent(snapshot);
    this.renderTrialTracker(snapshot);
    this.renderWishes(snapshot);
    this.renderBlessingChips(snapshot);
    this.renderDock();
  }

  private renderWorldEvent(snapshot: PlanetSnapshot): void {
    const ev = snapshot.activeWorldEvent;
    if (!ev || snapshot.mode !== 'voyage') {
      this.worldEventBannerEl.classList.remove('is-visible');
      this.worldEventBannerEl.innerHTML = '';
      return;
    }

    const firstShard = snapshot.starfallShards[0];
    const focusBtn = firstShard
      ? `<button type="button" class="event-focus-btn" data-action="focus-starfall" data-tile-id="${firstShard.tileId}">☄️ Focus</button>`
      : '';

    this.worldEventBannerEl.style.setProperty('--event-accent', ev.accentColor);
    this.worldEventBannerEl.innerHTML = `
      <div class="world-event-left">
        <span aria-hidden="true">${ev.icon}</span>
        <span class="world-event-name">${escapeHtml(ev.name)}</span>
        <span class="world-event-desc">${escapeHtml(ev.description)}</span>
      </div>
      <div class="world-event-right">
        ${focusBtn}
        <span class="world-event-turns">${ev.turnsRemaining}t</span>
      </div>
    `;
    this.worldEventBannerEl.classList.add('is-visible');
  }

  private renderTrialTracker(snapshot: PlanetSnapshot): void {
    const trial = snapshot.activeTrial;
    const prog = snapshot.trialProgress;
    if (!trial || !prog || snapshot.mode !== 'voyage') {
      this.trialTrackerEl.classList.remove('is-visible');
      this.trialTrackerEl.innerHTML = '';
      return;
    }

    const objsHtml = prog.objectives
      .map(
        (obj) =>
          `<span class="trial-obj-chip ${obj.met ? 'is-met' : ''}">${obj.met ? '✓ ' : ''}${escapeHtml(obj.label)} ${obj.current}/${obj.target}</span>`
      )
      .join('');

    this.trialTrackerEl.innerHTML = `
      <div class="trial-tracker-head">
        <span>${trial.icon} Trial ${trial.numeral}: ${escapeHtml(trial.name)}</span>
        <span>${prog.completed ? '🏅 Complete!' : `${snapshot.deckRemaining} tiles left`}</span>
      </div>
      <div class="trial-tracker-objs">${objsHtml}</div>
    `;
    this.trialTrackerEl.classList.add('is-visible');
  }

  private renderWishes(snapshot: PlanetSnapshot): void {
    if (snapshot.mode !== 'voyage' || snapshot.wishes.length === 0) {
      this.wishStripEl.innerHTML = '';
      return;
    }

    const activeWishes = snapshot.wishes.filter((w) => !w.completed).slice(0, 2);
    this.wishStripEl.innerHTML = activeWishes
      .map(
        (wish) => `
        <button type="button" class="wish-pill" data-action="focus-wish" data-tile-id="${wish.tileId}">
          <span class="wish-star" aria-hidden="true">✦</span>
          <span>${escapeHtml(wish.title)}</span>
          <span class="wish-reward">+${wish.rewardTiles}</span>
        </button>`
      )
      .join('');
  }

  private renderBlessingChips(snapshot: PlanetSnapshot): void {
    if (snapshot.blessings.length === 0) {
      this.blessingStripEl.innerHTML = '';
      return;
    }
    this.blessingStripEl.innerHTML = snapshot.blessings
      .map(
        (b) => `<button type="button" class="blessing-mini-chip" data-action="blessing-info"
          data-desc="${escapeHtml(`${b.icon} ${b.name}: ${b.description}`)}"
          title="${escapeHtml(b.description)}">
          <span aria-hidden="true">${b.icon}</span>
          <span>${escapeHtml(b.name)}</span>
        </button>`
      )
      .join('');
  }

  private renderDock(): void {
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;

    if (snapshot.mode === 'voyage') {
      const flow = snapshot.flow;
      const isHot = flow.multiplier > 1.0;
      const flowPct = Math.round(Math.max(0, Math.min(1, flow.charge)) * 100);
      const multLabel = Number.isInteger(flow.multiplier)
        ? `×${flow.multiplier}`
        : `×${flow.multiplier.toFixed(1)}`;

      const aether = snapshot.resources.aether;
      const canFlux = aether >= POWER_COSTS.flux && snapshot.deckRemaining > 0;
      const canRain = aether >= POWER_COSTS.raincaller || snapshot.activePower.ready;
      const canAwaken = aether >= POWER_COSTS.awaken;
      const rainTargeting = this.targetingPower === 'raincaller';
      const awakenTargeting = this.targetingPower === 'awaken';

      const handCards = [0, 1, 2]
        .map((idx) => {
          const biome = snapshot.hand[idx];
          if (!biome) {
            return `<div class="tile-card is-hand-card is-empty" aria-hidden="true">
              <span class="tile-card-sub">Empty</span>
            </div>`;
          }
          const selected = idx === snapshot.selectedHandIndex;
          return `<button type="button" class="tile-card is-hand-card ${selected ? 'is-selected' : ''}"
            style="--card-accent:${BIOME_META[biome].color}"
            data-action="select-hand" data-index="${idx}"
            aria-pressed="${selected}">
            <span class="tile-card-icon">${getBiomeIconSvg(biome)}</span>
            <span class="tile-card-label">${BIOME_META[biome].label}</span>
          </button>`;
        })
        .join('');

      const holdHtml = snapshot.holdSlot
        ? `<button type="button" class="tile-card hold-card" style="--card-accent:${BIOME_META[snapshot.holdSlot].color}" data-action="swap-hold" aria-label="Swap with held ${BIOME_META[snapshot.holdSlot].label}">
            <span class="tile-card-icon">${getBiomeIconSvg(snapshot.holdSlot)}</span>
            <span class="tile-card-sub">Hold</span>
          </button>`
        : `<button type="button" class="tile-card hold-card is-empty" data-action="swap-hold" aria-label="Store selected tile in hold slot">
            <span class="tile-card-sub">Hold</span>
          </button>`;

      this.dockPanelEl.innerHTML = `
        <div class="voyage-power-bar">
          <div class="flow-pill ${isHot ? 'is-hot' : ''}" aria-label="Flow combo multiplier ${multLabel}">
            <span>⚡ ${multLabel}</span>
            <span class="flow-meter"><span class="flow-meter-fill" style="width:${flowPct}%"></span></span>
          </div>
          <div class="aether-powers-group" role="group" aria-label="Aether Powers">
            <button type="button" class="aether-power-btn ${canFlux ? 'is-affordable' : ''}"
              data-action="use-flux" ${canFlux ? '' : 'disabled'}
              title="Flux Reroll (2 Aether): Refresh all 3 cards in hand">
              <span>🔄 Flux</span><span class="power-cost-tag">${POWER_COSTS.flux}⚡</span>
            </button>
            <button type="button" class="aether-power-btn is-rain ${canRain ? 'is-affordable' : ''} ${rainTargeting ? 'is-targeting' : ''}"
              data-action="toggle-raincaller" ${canRain || rainTargeting ? '' : 'disabled'}
              aria-pressed="${rainTargeting}"
              title="Raincaller (3 Aether): Irrigate tiles & cool Volcanoes">
              <span>⛈️ Rain</span><span class="power-cost-tag">${snapshot.activePower.ready && aether < POWER_COSTS.raincaller ? 'Free' : `${POWER_COSTS.raincaller}⚡`}</span>
            </button>
            <button type="button" class="aether-power-btn is-awaken ${canAwaken ? 'is-affordable' : ''} ${awakenTargeting ? 'is-targeting' : ''}"
              data-action="toggle-awaken" ${canAwaken || awakenTargeting ? '' : 'disabled'}
              aria-pressed="${awakenTargeting}"
              title="Awaken Surge (5 Aether): Double-score a placed tile's synergies">
              <span>☀️ Awaken</span><span class="power-cost-tag">${POWER_COSTS.awaken}⚡</span>
            </button>
          </div>
        </div>
        <div class="voyage-row">
          ${handCards}
          ${holdHtml}
          <button type="button" class="dock-undo-btn" data-action="undo" ${snapshot.canUndo ? '' : 'disabled'} aria-label="Undo last move">
            ${ICONS.undo}
            <span>Undo</span>
          </button>
        </div>
      `;
    } else {
      const paletteItems = ALL_BIOMES.map((biome) => {
        const selected = snapshot.selectedSandboxBiome === biome;
        return `<button type="button" class="tile-card ${selected ? 'is-selected' : ''}"
          style="--card-accent:${BIOME_META[biome].color}"
          data-action="select-sandbox" data-biome="${biome}" aria-pressed="${selected}">
          <span class="tile-card-icon">${getBiomeIconSvg(biome)}</span>
          <span class="tile-card-label">${BIOME_META[biome].label}</span>
        </button>`;
      }).join('');

      const eraserSelected = snapshot.selectedSandboxBiome === null;
      const eraserItem = `<button type="button" class="tile-card is-eraser ${eraserSelected ? 'is-selected' : ''}"
        data-action="select-sandbox" data-biome="eraser" aria-pressed="${eraserSelected}">
        <span class="tile-card-icon">${getBiomeIconSvg('eraser')}</span>
        <span class="tile-card-label">Erase</span>
      </button>`;

      this.dockPanelEl.innerHTML = `
        <div class="sandbox-tools-bar">
          <div class="time-scrubber-wrap">
            <span class="time-scrubber-label" data-ref="time-readout">${escapeHtml(this.currentTimeLabel)}</span>
            <input type="range" class="time-scrubber" min="0" max="24" step="0.1"
              value="${this.currentTimeHour.toFixed(1)}"
              data-action="scrub-time" aria-label="Time of day" />
          </div>
          <button type="button" class="sandbox-chip-btn" data-action="cycle-weather" aria-label="Cycle weather">
            ☁ ${WEATHER_LABELS[this.currentWeather]}
          </button>
          <button type="button" class="sandbox-chip-btn ${this.ringEnabled ? 'is-active' : ''}" data-action="toggle-ring" aria-pressed="${this.ringEnabled}" aria-label="Toggle Planetary Ring" title="Planetary Ring">
            🪐
          </button>
          <button type="button" class="sandbox-chip-btn" data-action="enter-photo" aria-label="Enter Photo Mode Studio" title="Photo Mode Studio">
            ${ICONS.camera}
          </button>
          <button type="button" class="sandbox-chip-btn" data-action="undo" ${snapshot.canUndo ? '' : 'disabled'} aria-label="Undo">
            ${ICONS.undo}
          </button>
        </div>
        <div class="sandbox-palette" role="listbox" aria-label="Biome palette">
          ${paletteItems}
          ${eraserItem}
        </div>
      `;
    }
  }

  public showPreview(preview: PlacementPreview, pos: ScreenPosition | null): void {
    this.hideInspector();
    const isErase = preview.biome === null;
    const title = isErase ? 'Erase Tile' : BIOME_META[preview.biome!].label;
    const icon = getBiomeIconSvg(isErase ? 'eraser' : preview.biome!);

    const tensionChipsHtml = (preview.tensions ?? [])
      .slice(0, 3)
      .map(
        (t) =>
          `<span class="preview-chip is-tension">⚠ ${escapeHtml(t.label)} ${t.points}</span>`
      )
      .join('');

    const positiveReasons = preview.reasons.filter((r) => r.points >= 0);
    const reasonsHtml = positiveReasons
      .slice(0, 4)
      .map((r) => {
        const isSpecial =
          r.label.toLowerCase().includes('steam') ||
          r.label.toLowerCase().includes('clear') ||
          r.label.toLowerCase().includes('lush');
        return `<span class="preview-chip ${isSpecial ? 'is-bonus' : ''}">${escapeHtml(r.label)} +${r.points}</span>`;
      })
      .join('');

    const combinedChips = `${tensionChipsHtml}${reasonsHtml}`;

    const evoHtml = preview.triggeredEvolutions
      .slice(0, 2)
      .map((evo) => `<div class="preview-evo">✨ Evolves to ${escapeHtml(evo.label)}</div>`)
      .join('');

    const perfectRingHtml =
      !isErase && preview.perfectRingTileIds && preview.perfectRingTileIds.length > 0
        ? `<div class="preview-perfect-ring">✦ PERFECT RING! +${45 * preview.perfectRingTileIds.length} & +${preview.perfectRingTileIds.length} Tile</div>`
        : '';

    const starfallHtml =
      !isErase && preview.starfallHarvested
        ? `<div class="preview-starfall">☄️ STARFALL HARVEST! +70 · +3 Tiles · +3⚡</div>`
        : '';

    const resDelta = preview.resourceDelta;
    const resParts: string[] = [];
    if (!isErase && resDelta) {
      if (resDelta.vitality > 0) resParts.push(`<span class="preview-res-chip is-vitality">+${resDelta.vitality} Vitality</span>`);
      if (resDelta.prosperity > 0) resParts.push(`<span class="preview-res-chip is-prosperity">+${resDelta.prosperity} Prosperity</span>`);
      if (resDelta.aether > 0) resParts.push(`<span class="preview-res-chip is-aether">+${resDelta.aether}⚡ Aether</span>`);
    }
    const resRowHtml = resParts.length > 0 ? `<div class="preview-res-row">${resParts.join(' · ')}</div>` : '';

    const scoreSign = preview.totalPoints >= 0 ? `+${preview.totalPoints}` : String(preview.totalPoints);
    const scoreBadge = isErase ? '' : `<span class="preview-score">${scoreSign}</span>`;
    const leyTag =
      !isErase && preview.leyMultiplier > 1
        ? `<span class="preview-ley-tag">${preview.leyMultiplier}× Ley</span>`
        : '';

    this.previewBadgeEl.innerHTML = `
      <div class="preview-header">
        <div class="preview-title-wrap">
          <span class="preview-biome-dot">${icon}</span>
          <span>${escapeHtml(title)}</span>
          ${leyTag}
        </div>
        ${scoreBadge}
      </div>
      ${combinedChips ? `<div class="preview-reasons">${combinedChips}</div>` : ''}
      ${perfectRingHtml}
      ${starfallHtml}
      ${evoHtml}
      ${resRowHtml}
      <div class="preview-actions">
        <button type="button" class="preview-btn-confirm ${isErase ? 'is-erase' : ''}" data-action="confirm-preview">
          ${isErase ? 'Erase' : 'Place Tile'}
        </button>
        <button type="button" class="preview-btn-cancel" data-action="cancel-preview">Cancel</button>
      </div>
    `;

    this.previewVisible = true;
    this.updatePreviewPosition(pos);
  }

  public updatePreviewPosition(pos: ScreenPosition | null): void {
    if (!this.previewVisible || !pos || !pos.visible) {
      this.previewBadgeEl.classList.remove('is-visible');
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const clampedX = Math.max(155, Math.min(vw - 155, pos.x));
    const clampedY = Math.max(175, Math.min(vh - 170, pos.y - 24));

    this.previewBadgeEl.style.left = `${clampedX.toFixed(1)}px`;
    this.previewBadgeEl.style.top = `${clampedY.toFixed(1)}px`;
    this.previewBadgeEl.classList.add('is-visible');
  }

  public hidePreview(): void {
    this.previewVisible = false;
    this.previewBadgeEl.classList.remove('is-visible');
  }

  public openBlessingDraft(era: EraInfo, choices: readonly PlanetBlessing[]): void {
    if (choices.length === 0) return;

    const cardsHtml = choices
      .map(
        (b, idx) => `<button type="button" class="blessing-tarot-card"
          style="--relic-accent:${b.accentColor}"
          data-draft-choice="${b.id}" ${idx === 0 ? 'autofocus' : ''}>
          <span class="blessing-tarot-icon" aria-hidden="true">${b.icon}</span>
          <span class="blessing-tarot-content">
            <span class="blessing-tarot-top">
              <span class="blessing-tarot-name">${escapeHtml(b.name)}</span>
              <span class="blessing-tarot-tag">${escapeHtml(b.tag)}</span>
            </span>
            <span class="blessing-tarot-desc">${escapeHtml(b.description)}</span>
          </span>
        </button>`
      )
      .join('');

    this.draftDialog.innerHTML = `
      <div class="draft-header-wrap">
        <span class="draft-era-kicker">✦ ERA ${era.numeral} REACHED</span>
        <h1 id="draft-title" class="dialog-title">${escapeHtml(era.name)}</h1>
        <p class="draft-sub">Choose 1 of 3 Planet Blessings to shape your world</p>
      </div>
      <div class="dialog-body">
        <div class="blessing-cards-stack">${cardsHtml}</div>
      </div>
    `;

    this.draftDialog.onclick = (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-draft-choice]');
      if (!btn) return;
      const choiceId = btn.dataset.draftChoice as BlessingId | undefined;
      if (!choiceId) return;
      this.draftDialog.close();
      this.callbacks.onChooseBlessing(choiceId);
    };

    if (!this.draftDialog.open) {
      this.draftDialog.showModal();
    }
  }

  public openPackDraft(epoch: number, choices: readonly TilePack[]): void {
    if (choices.length === 0) return;

    const cardsHtml = choices
      .map((pack, idx) => {
        const counts = new Map<BiomeType, number>();
        for (const b of pack.biomes) {
          counts.set(b, (counts.get(b) ?? 0) + 1);
        }
        const biomePills = Array.from(counts.entries())
          .map(
            ([b, count]) =>
              `<span class="pack-biome-pill" title="${BIOME_META[b].label}">${getBiomeIconSvg(b)}<span>×${count}</span></span>`
          )
          .join('');

        return `<button type="button" class="pack-choice-card"
          style="--pack-accent:${pack.accentColor}"
          data-pack-choice="${pack.id}" ${idx === 0 ? 'autofocus' : ''}>
          <div class="pack-card-top">
            <span class="pack-card-icon" aria-hidden="true">${pack.icon}</span>
            <span class="pack-count-badge">+${pack.biomes.length} Tiles</span>
          </div>
          <div class="pack-card-name">${escapeHtml(pack.name)}</div>
          <div class="pack-card-sub">${escapeHtml(pack.subtitle)}</div>
          <div class="pack-biome-list">${biomePills}</div>
        </button>`;
      })
      .join('');

    this.packDraftDialog.innerHTML = `
      <div class="draft-header-wrap">
        <span class="draft-era-kicker">✦ EPOCH ${epoch} UNLOCKED</span>
        <h1 id="pack-draft-title" class="dialog-title">Draft a Tile Pack</h1>
        <p class="draft-sub">Choose 1 of 2 themed packs to shuffle into your deck</p>
      </div>
      <div class="dialog-body">
        <div class="pack-cards-grid">${cardsHtml}</div>
      </div>
    `;

    this.packDraftDialog.onclick = (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-pack-choice]');
      if (!btn) return;
      const packId = btn.dataset.packChoice as TilePackId | undefined;
      if (!packId) return;
      this.packDraftDialog.close();
      this.callbacks.onChooseTilePack(packId);
    };

    if (!this.packDraftDialog.open) {
      this.packDraftDialog.showModal();
    }
  }

  public openCaptainsLog(log: CaptainsLog, snapshot: PlanetSnapshot): void {
    const completedSet = new Set(log.completedTrials);

    const medalsHtml = PLANET_TRIALS.map((t) => {
      const earned = completedSet.has(t.id);
      return `<div class="log-medal-slot ${earned ? 'is-earned' : ''}" title="Trial ${t.numeral}: ${escapeHtml(t.name)}">
        <span class="log-medal-icon" aria-hidden="true">${earned ? '🏅' : t.icon}</span>
        <span class="log-medal-num">${t.numeral}</span>
      </div>`;
    }).join('');

    const archRowsHtml = ARCHETYPES.map((arch) => {
      const best = log.bestScoresByArchetype[arch.id] ?? 0;
      return `<div class="log-arch-row">
        <span class="log-arch-name"><span aria-hidden="true">${arch.icon}</span>${escapeHtml(arch.name)}</span>
        <span class="log-arch-score">${best > 0 ? best.toLocaleString() : '—'}</span>
      </div>`;
    }).join('');

    const flowStr = Number.isInteger(log.highestFlow)
      ? `×${log.highestFlow}`
      : `×${log.highestFlow.toFixed(1)}`;

    this.captainsLogDialog.innerHTML = `
      <div class="dialog-header">
        <h1 id="captains-log-title" class="dialog-title">🧭 Captain's Log</h1>
        <form method="dialog">
          <button type="submit" class="dialog-close-btn" aria-label="Close">✕</button>
        </form>
      </div>
      <div class="dialog-body">
        <div class="guide-section-title">Trial Gold Medals (${log.completedTrials.length} / ${PLANET_TRIALS.length})</div>
        <div class="log-medals-row">${medalsHtml}</div>

        <div class="guide-section-title">Voyage Records</div>
        <div class="postcard-grid">
          <div class="postcard-stat">
            <div class="postcard-stat-val">${log.highestScore.toLocaleString()}</div>
            <div class="postcard-stat-lbl">Best Score</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${log.longestTradeRoute > 0 ? `${log.longestTradeRoute} tiles` : '—'}</div>
            <div class="postcard-stat-lbl">Longest Trade Route</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${flowStr}</div>
            <div class="postcard-stat-lbl">Highest Flow</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${snapshot.codex.discoveredEvolutions.length}/${snapshot.codex.totalEvolutions}</div>
            <div class="postcard-stat-lbl">Evolutions</div>
          </div>
        </div>

        <div class="guide-section-title">Best Scores by Archetype</div>
        <div class="log-arch-list">${archRowsHtml}</div>
      </div>
    `;

    if (!this.captainsLogDialog.open) {
      this.captainsLogDialog.showModal();
    }
  }

  public openTrialVictory(trial: TrialDefinition, snapshot: PlanetSnapshot): void {
    const idx = PLANET_TRIALS.findIndex((t) => t.id === trial.id);
    const nextTrial = idx >= 0 && idx + 1 < PLANET_TRIALS.length ? PLANET_TRIALS[idx + 1] : null;

    this.postcardDialog.innerHTML = `
      <div class="draft-header-wrap">
        <span class="draft-era-kicker">🏅 GOLD MEDAL EARNED</span>
        <h1 id="postcard-title" class="dialog-title">Trial ${trial.numeral} Complete!</h1>
        <p class="draft-sub">${trial.icon} ${escapeHtml(trial.name)} — ${escapeHtml(trial.goalSummary)}</p>
      </div>
      <div class="dialog-body">
        <div class="postcard-grid">
          <div class="postcard-stat">
            <div class="postcard-stat-val">${snapshot.stats.score.toLocaleString()}</div>
            <div class="postcard-stat-lbl">Final Score</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${Math.round(snapshot.stats.harmony)}%</div>
            <div class="postcard-stat-lbl">Harmony</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${snapshot.deckRemaining}</div>
            <div class="postcard-stat-lbl">Tiles Spared</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${snapshot.captainsLog.completedTrials.length}/5</div>
            <div class="postcard-stat-lbl">Gold Medals</div>
          </div>
        </div>

        ${
          nextTrial
            ? `<button type="button" class="btn-primary" data-trial-next="${nextTrial.id}">
                Next: Trial ${nextTrial.numeral} — ${escapeHtml(nextTrial.name)} →
              </button>`
            : `<button type="button" class="btn-primary" data-trial-action="open-log">
                🏆 View Captain's Log (All Medals)
              </button>`
        }
        <div class="modal-btn-row">
          <button type="button" class="btn-secondary" data-trial-action="export-png">📸 Save Postcard</button>
          <button type="button" class="btn-secondary" data-trial-action="open-trials">All Trials</button>
        </div>
      </div>
    `;

    this.postcardDialog.onclick = (e) => {
      const nextBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-trial-next]');
      if (nextBtn && nextBtn.dataset.trialNext) {
        const nextId = nextBtn.dataset.trialNext as TrialId;
        this.postcardDialog.close();
        this.callbacks.onStartTrial(nextId);
        return;
      }
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-trial-action]');
      if (!btn) return;
      const act = btn.dataset.trialAction;
      if (act === 'export-png') {
        this.callbacks.onExportPostcard();
      } else if (act === 'open-trials') {
        this.postcardDialog.close();
        if (this.lastSnapshot) this.openTitleScreen(this.lastSnapshot, false, 'trials');
      } else if (act === 'open-log') {
        this.postcardDialog.close();
        if (this.lastSnapshot) this.openCaptainsLog(this.callbacks.onGetCaptainsLog(), this.lastSnapshot);
      }
    };

    if (!this.postcardDialog.open) {
      this.postcardDialog.showModal();
    }
  }

  public openCodex(codex: CodexProgress, recipes: readonly EvolutionRecipe[]): void {
    const discovered = new Set(codex.discoveredEvolutions);
    const cardsHtml = recipes
      .map((recipe) => {
        const unlocked = discovered.has(recipe.id);
        return `<div class="codex-card ${unlocked ? '' : 'is-locked'}">
          <div class="codex-card-top">
            <span class="codex-card-icon">${getBiomeIconSvg(recipe.baseBiome)}</span>
            <span class="codex-card-name">${unlocked ? escapeHtml(recipe.name) : '???'}</span>
          </div>
          <div class="codex-card-req">${escapeHtml(unlocked ? recipe.requirement : recipe.hint)}</div>
          ${unlocked ? `<div class="codex-card-bonus">${escapeHtml(recipe.bonusDescription)}</div>` : ''}
        </div>`;
      })
      .join('');

    this.codexDialog.innerHTML = `
      <div class="dialog-header">
        <h1 id="codex-title" class="dialog-title">Evolution Codex</h1>
        <form method="dialog">
          <button type="submit" class="dialog-close-btn" aria-label="Close">✕</button>
        </form>
      </div>
      <div class="dialog-body">
        <div class="codex-summary-bar">
          <span>✨ ${codex.discoveredEvolutions.length} / ${codex.totalEvolutions} Discovered</span>
          <span style="color:var(--accent-gold)">★ ${codex.totalStars} Stars</span>
        </div>
        <div class="codex-grid">${cardsHtml}</div>
      </div>
    `;

    if (!this.codexDialog.open) {
      this.codexDialog.showModal();
    }
  }

  public openPostcard(snapshot: PlanetSnapshot): void {
    const maxBiomeCount = Math.max(1, ...ALL_BIOMES.map((b) => snapshot.stats.biomeCounts[b] || 0));
    const barsHtml = ALL_BIOMES.filter((b) => (snapshot.stats.biomeCounts[b] || 0) > 0)
      .map((b) => {
        const count = snapshot.stats.biomeCounts[b] || 0;
        const pct = Math.round((count / maxBiomeCount) * 100);
        return `<div class="biome-bar-row">
          <span>${BIOME_META[b].label}</span>
          <div class="biome-bar-track">
            <div class="biome-bar-fill" style="width:${pct}%; background:${BIOME_META[b].color}"></div>
          </div>
          <span>${count}</span>
        </div>`;
      })
      .join('');

    const stars = Math.max(0, Math.min(3, snapshot.stats.masteryStars));
    const starsHtml = [1, 2, 3]
      .map((n) => `<span class="postcard-star ${n <= stars ? 'is-earned' : 'is-empty'}">★</span>`)
      .join('');

    const archMeta = getArchetypeMeta(snapshot.archetype);
    const blessingsHtml = snapshot.blessings
      .map((b) => `<li class="guide-item">${b.icon} <strong>${escapeHtml(b.name)}</strong> — ${escapeHtml(b.description)}</li>`)
      .join('');

    const wondersHtml = snapshot.wonders
      .map(
        (w) =>
          `<li class="guide-item">${w.unlocked ? '✨' : '○'} <strong>${escapeHtml(w.name)}</strong> (${w.threshold}% Harmony) — ${escapeHtml(w.description)}</li>`
      )
      .join('');

    this.postcardDialog.innerHTML = `
      <div class="dialog-header">
        <h1 id="postcard-title" class="dialog-title">${snapshot.isComplete ? 'Planet Complete' : 'Planet Postcard'}</h1>
        <form method="dialog">
          <button type="submit" class="dialog-close-btn" aria-label="Close">✕</button>
        </form>
      </div>
      <div class="dialog-body">
        <div class="postcard-stars" aria-label="${stars} out of 3 Mastery Stars">${starsHtml}</div>
        <div class="setting-desc" style="text-align:center;">
          ${archMeta.icon} ${escapeHtml(archMeta.name)} · Era ${snapshot.era.numeral} (${escapeHtml(snapshot.era.name)})
        </div>
        <input type="text" class="postcard-name-input" data-ref="planet-name-input"
          value="${escapeHtml(snapshot.planetName)}" maxlength="28" aria-label="Planet name" />

        <div class="postcard-grid">
          <div class="postcard-stat">
            <div class="postcard-stat-val">${Math.round(snapshot.stats.harmony)}%</div>
            <div class="postcard-stat-lbl">Harmony</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${snapshot.stats.score.toLocaleString()}</div>
            <div class="postcard-stat-lbl">Score</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${snapshot.stats.population.toLocaleString()}</div>
            <div class="postcard-stat-lbl">Population</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${Math.round(snapshot.stats.biodiversity)}%</div>
            <div class="postcard-stat-lbl">Biodiversity</div>
          </div>
        </div>

        ${blessingsHtml ? `<div class="guide-section-title">Planet Blessings</div><ul class="guide-list">${blessingsHtml}</ul>` : ''}
        ${barsHtml ? `<div class="guide-section-title">Biomes</div><div class="biome-bars">${barsHtml}</div>` : ''}
        ${wondersHtml ? `<div class="guide-section-title">Era Wonders</div><ul class="guide-list">${wondersHtml}</ul>` : ''}

        <button type="button" class="btn-primary" data-modal-action="export-png">📸 Save Postcard PNG</button>
        <div class="modal-btn-row">
          <button type="button" class="btn-secondary" data-modal-action="save-gallery">Save to Gallery</button>
          <button type="button" class="btn-secondary" data-modal-action="continue-zen">Zen Sandbox</button>
        </div>
        <button type="button" class="btn-secondary" data-modal-action="new-planet">Choose New Planet</button>
      </div>
    `;

    const nameInput = this.postcardDialog.querySelector<HTMLInputElement>('[data-ref="planet-name-input"]');
    nameInput?.addEventListener('change', () => {
      const trimmed = nameInput.value.trim();
      if (trimmed) this.callbacks.onRenamePlanet(trimmed);
    });

    this.postcardDialog.onclick = (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-modal-action]');
      if (!btn) return;
      const action = btn.dataset.modalAction;
      if (nameInput && nameInput.value.trim()) {
        this.callbacks.onRenamePlanet(nameInput.value.trim());
      }
      if (action === 'export-png') {
        this.callbacks.onExportPostcard();
      } else if (action === 'save-gallery') {
        this.callbacks.onSaveToGallery();
        this.showToast('Saved to Solar System Gallery');
      } else if (action === 'continue-zen') {
        this.callbacks.onToggleMode('sandbox');
        this.postcardDialog.close();
      } else if (action === 'new-planet') {
        this.postcardDialog.close();
        if (this.lastSnapshot) this.openTitleScreen(this.lastSnapshot, !this.lastSnapshot.isComplete);
      }
    };

    if (!this.postcardDialog.open) {
      this.postcardDialog.showModal();
    }
  }

  public openGallery(planets: readonly SavedPlanet[]): void {
    const cardsHtml =
      planets.length === 0
        ? `<div class="gallery-empty">No saved planets yet. Save your current world to revisit it anytime!</div>`
        : planets
            .map((p) => {
              const date = new Date(p.updatedAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              });
              const stars = '★'.repeat(Math.max(0, Math.min(3, p.masteryStars ?? p.stats.masteryStars ?? 0)));
              return `<div class="gallery-card">
                <div class="gallery-card-top">
                  <span class="gallery-card-name">${escapeHtml(p.name)} ${stars ? `<span style="color:var(--accent-gold);font-size:12px;">${stars}</span>` : ''}</span>
                  <span class="gallery-card-meta">${date} · ${p.mode === 'sandbox' ? 'Zen' : 'Voyage'}</span>
                </div>
                <div class="gallery-card-meta">
                  Harmony ${Math.round(p.stats.harmony)}% · Score ${p.stats.score.toLocaleString()} · ${p.stats.tilesPlaced}/${p.stats.totalTiles} tiles
                </div>
                <div class="gallery-card-actions">
                  <button type="button" class="btn-primary" data-gallery-load="${escapeHtml(p.id)}">Visit Planet</button>
                  <button type="button" class="btn-danger" data-gallery-delete="${escapeHtml(p.id)}">Delete</button>
                </div>
              </div>`;
            })
            .join('');

    this.galleryDialog.innerHTML = `
      <div class="dialog-header">
        <h1 id="gallery-title" class="dialog-title">Solar System Gallery</h1>
        <form method="dialog">
          <button type="submit" class="dialog-close-btn" aria-label="Close">✕</button>
        </form>
      </div>
      <div class="dialog-body">
        <div class="modal-btn-row">
          <button type="button" class="btn-primary" data-gallery-save="1">Save Current Planet</button>
          <button type="button" class="btn-secondary" data-gallery-new="1">New Planet</button>
        </div>
        <div class="gallery-list">${cardsHtml}</div>
      </div>
    `;

    this.galleryDialog.onclick = (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(
        '[data-gallery-load], [data-gallery-delete], [data-gallery-save], [data-gallery-new]'
      );
      if (!el) return;

      if (el.dataset.galleryLoad) {
        this.callbacks.onLoadFromGallery(el.dataset.galleryLoad);
        this.galleryDialog.close();
        this.showToast('Planet loaded');
      } else if (el.dataset.galleryDelete) {
        this.callbacks.onDeleteFromGallery(el.dataset.galleryDelete);
        this.openGallery(this.callbacks.onGetGallery());
      } else if (el.dataset.gallerySave) {
        this.callbacks.onSaveToGallery();
        this.openGallery(this.callbacks.onGetGallery());
        this.showToast('Planet saved to Gallery');
      } else if (el.dataset.galleryNew) {
        this.galleryDialog.close();
        if (this.lastSnapshot) this.openTitleScreen(this.lastSnapshot, !this.lastSnapshot.isComplete);
      }
    };

    if (!this.galleryDialog.open) {
      this.galleryDialog.showModal();
    }
  }

  public openSettings(): void {
    const themes = this.callbacks.onGetThemeUnlocks();
    const activeTheme = this.lastSnapshot?.selectedTheme ?? 'classic';
    const totalStars = this.lastSnapshot?.codex.totalStars ?? 0;

    const themesHtml = themes
      .map((t) => {
        const isActive = t.id === activeTheme;
        const swatches = THEME_SWATCHES[t.id]
          .map((c) => `<span class="theme-swatch" style="background:${c}"></span>`)
          .join('');
        const status = isActive
          ? '✦ Active'
          : t.unlocked
            ? 'Unlocked'
            : `🔒 ★ ${t.requiredStars} Stars`;
        return `<button type="button" class="theme-card ${isActive ? 'is-active' : ''} ${t.unlocked ? '' : 'is-locked'}"
          data-theme-pick="${t.id}" ${t.unlocked ? '' : 'disabled'}>
          <span class="theme-swatches">${swatches}</span>
          <span class="theme-name">${escapeHtml(t.name)}</span>
          <span class="theme-status">${status}</span>
        </button>`;
      })
      .join('');

    this.settingsDialog.innerHTML = `
      <div class="dialog-header">
        <h1 id="settings-title" class="dialog-title">Settings & Themes</h1>
        <form method="dialog">
          <button type="submit" class="dialog-close-btn" aria-label="Close">✕</button>
        </form>
      </div>
      <div class="dialog-body">
        <div class="guide-section-title">Cosmetic Themes (★ ${totalStars} Earned)</div>
        <div class="theme-grid">${themesHtml}</div>

        <div class="setting-row">
          <div class="setting-text">
            <span class="setting-name">Graphics Quality</span>
            <span class="setting-desc">Ultra enables Selective Bloom, PMREM reflections & soft shadows. Eco maximizes battery.</span>
          </div>
          <div class="quality-segmented" role="group" aria-label="Graphics Quality">
            <button type="button" class="quality-seg-btn ${this.graphicsQuality === 'ultra' ? 'is-active' : ''}"
              data-quality="ultra" aria-pressed="${this.graphicsQuality === 'ultra'}">Ultra</button>
            <button type="button" class="quality-seg-btn ${this.graphicsQuality === 'eco' ? 'is-active' : ''}"
              data-quality="eco" aria-pressed="${this.graphicsQuality === 'eco'}">Eco</button>
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-text">
            <span class="setting-name">Quick Place</span>
            <span class="setting-desc">Place tiles immediately on single tap instead of previewing first.</span>
          </div>
          <button type="button" class="toggle-switch" role="switch"
            aria-checked="${this.quickPlace}" data-setting="quick-place" aria-label="Toggle Quick Place"></button>
        </div>

        <div class="setting-row">
          <div class="setting-text">
            <span class="setting-name">Soundscape</span>
            <span class="setting-desc">Era-reactive pentatonic chords, biome foley & ocean ambience.</span>
          </div>
          <button type="button" class="toggle-switch" role="switch"
            aria-checked="${!this.muted}" data-setting="sound" aria-label="Toggle Soundscape"></button>
        </div>

        <div class="guide-section-title">Controls & Strategy</div>
        <ul class="guide-list">
          <li class="guide-item"><strong>Tap Empty Tile:</strong> Preview 3D Synergy & coral Tension arcs; surround any tile cleanly for a <strong>Perfect Ring (+45)</strong>!</li>
          <li class="guide-item"><strong>Aether Powers:</strong> Spend ⚡ Aether on <strong>Flux (2⚡)</strong>, <strong>Raincaller (3⚡)</strong>, or <strong>Awaken Surge (5⚡)</strong>.</li>
          <li class="guide-item"><strong>Macro Networks:</strong> Connect 2+ Harbors across Ocean for <strong>Sea Trade Routes</strong> or link Pentagon Ley Nodes for <strong>Ley Lines</strong>.</li>
          <li class="guide-item"><strong>Pinch Close:</strong> Smoothly tilts the horizon into 32° Macro Diorama view.</li>
        </ul>

        <div class="modal-btn-row">
          <button type="button" class="btn-primary" data-setting="enter-photo">📸 Photo Studio</button>
          <button type="button" class="btn-secondary" data-setting="open-log">🧭 Captain's Log</button>
        </div>
        <div class="modal-btn-row">
          <button type="button" class="btn-secondary" data-setting="open-title">Title & Trials</button>
          <button type="button" class="btn-secondary" data-setting="new-planet">Quick Reset</button>
        </div>
      </div>
    `;

    this.settingsDialog.onclick = (e) => {
      const themeBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-theme-pick]');
      if (themeBtn) {
        const themeId = themeBtn.dataset.themePick as CosmeticThemeId | undefined;
        if (themeId && this.callbacks.onSelectTheme(themeId)) {
          this.showToast(`Theme switched`);
          this.openSettings();
        }
        return;
      }

      const qualityBtn = (e.target as HTMLElement).closest<HTMLElement>('[data-quality]');
      if (qualityBtn) {
        const q = qualityBtn.dataset.quality as GraphicsQuality | undefined;
        if (q && q !== this.graphicsQuality) {
          this.graphicsQuality = q;
          this.callbacks.onSetGraphicsQuality(q);
          this.showToast(q === 'ultra' ? '✦ Graphics: Ultra (Bloom + Reflections)' : '🍃 Graphics: Eco (Battery Saver)');
          this.openSettings();
        }
        return;
      }

      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-setting]');
      if (!btn) return;
      const setting = btn.dataset.setting;
      if (setting === 'quick-place') {
        this.quickPlace = !this.quickPlace;
        btn.setAttribute('aria-checked', String(this.quickPlace));
        this.callbacks.onToggleQuickPlace(this.quickPlace);
      } else if (setting === 'sound') {
        this.muted = this.callbacks.onToggleMute();
        btn.setAttribute('aria-checked', String(!this.muted));
        this.updateAudioButton();
      } else if (setting === 'enter-photo') {
        this.settingsDialog.close();
        this.setPhotoMode(true);
      } else if (setting === 'open-log') {
        this.settingsDialog.close();
        if (this.lastSnapshot) {
          this.openCaptainsLog(this.callbacks.onGetCaptainsLog(), this.lastSnapshot);
        }
      } else if (setting === 'open-title') {
        this.settingsDialog.close();
        if (this.lastSnapshot) this.openTitleScreen(this.lastSnapshot, !this.lastSnapshot.isComplete);
      } else if (setting === 'new-planet') {
        this.callbacks.onNewPlanet();
        this.settingsDialog.close();
      }
    };

    if (!this.settingsDialog.open) {
      this.settingsDialog.showModal();
    }
  }
}

/**
 * Composites the live WebGL bloomed planet image into a framed ORBITA 3.0 postcard and triggers a PNG download.
 */
export async function exportPostcardPng(snapshot: PlanetSnapshot, planetImageDataUrl: string): Promise<void> {
  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Deep OLED space mat
  ctx.fillStyle = '#03050a';
  ctx.fillRect(0, 0, width, height);

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load planet snapshot'));
    img.src = planetImageDataUrl;
  });

  // Framed viewport inset with rounded corners
  const framePad = 36;
  const frameX = framePad;
  const frameY = framePad;
  const frameW = width - framePad * 2;
  const frameH = height - framePad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(frameX, frameY, frameW, frameH, 36);
  ctx.clip();

  // Draw planet canvas centered with aspect cover inside the frame
  const imgAspect = img.width / Math.max(1, img.height);
  const targetAspect = frameW / frameH;
  let drawW = frameW;
  let drawH = frameH;
  let offsetX = frameX;
  let offsetY = frameY;
  if (imgAspect > targetAspect) {
    drawH = frameH;
    drawW = frameH * imgAspect;
    offsetX = frameX + (frameW - drawW) * 0.5;
  } else {
    drawW = frameW;
    drawH = frameW / imgAspect;
    offsetY = frameY + (frameH - drawH) * 0.5;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  // Top & bottom atmospheric gradient vignettes for crisp typography
  const topGrad = ctx.createLinearGradient(0, frameY, 0, frameY + 270);
  topGrad.addColorStop(0, 'rgba(3, 5, 10, 0.84)');
  topGrad.addColorStop(1, 'rgba(3, 5, 10, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(frameX, frameY, frameW, 270);

  const botGrad = ctx.createLinearGradient(0, frameY + frameH - 340, 0, frameY + frameH);
  botGrad.addColorStop(0, 'rgba(3, 5, 10, 0)');
  botGrad.addColorStop(1, 'rgba(3, 5, 10, 0.92)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(frameX, frameY + frameH - 340, frameW, 340);
  ctx.restore();

  // Jewel hairline frame border
  ctx.strokeStyle = 'rgba(245, 196, 105, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(frameX, frameY, frameW, frameH, 36);
  ctx.stroke();

  // Header
  ctx.textAlign = 'center';
  const stars = Math.max(0, Math.min(3, snapshot.stats.masteryStars));
  const starStr = '★'.repeat(stars) + '☆'.repeat(3 - stars);

  ctx.fillStyle = '#f5c469';
  ctx.font = '700 28px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(starStr, width / 2, frameY + 64);

  ctx.fillStyle = '#f8f5ee';
  ctx.font = '800 56px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(snapshot.planetName, width / 2, frameY + 132);

  const arch = getArchetypeMeta(snapshot.archetype);
  ctx.fillStyle = 'rgba(248, 245, 238, 0.78)';
  ctx.font = '600 23px -apple-system, BlinkMacSystemFont, sans-serif';
  const subText = snapshot.dailyDateKey
    ? `${arch.name} (${snapshot.dailyDateKey})  ·  Era ${snapshot.era.numeral} — ${snapshot.era.name}`
    : `${arch.name}  ·  Era ${snapshot.era.numeral} — ${snapshot.era.name}`;
  ctx.fillText(subText, width / 2, frameY + 174);

  // Bottom glass stats card
  const cardX = frameX + 40;
  const cardY = frameY + frameH - 216;
  const cardW = frameW - 80;
  const cardH = 140;
  ctx.fillStyle = 'rgba(12, 17, 30, 0.8)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.stroke();

  const cols = [
    { label: 'SCORE', value: snapshot.stats.score.toLocaleString() },
    { label: 'HARMONY', value: `${Math.round(snapshot.stats.harmony)}%` },
    { label: 'ERA', value: snapshot.era.numeral },
    { label: 'POPULATION', value: snapshot.stats.population.toLocaleString() },
  ];

  cols.forEach((col, i) => {
    const cx = cardX + (cardW / cols.length) * (i + 0.5);
    ctx.fillStyle = i === 1 ? '#f5c469' : '#f8f5ee';
    ctx.font = '800 34px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(col.value, cx, cardY + 68);

    ctx.fillStyle = 'rgba(248, 245, 238, 0.56)';
    ctx.font = '700 16px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(col.label, cx, cardY + 104);
  });

  // Subtle ORBITA footer
  ctx.fillStyle = 'rgba(245, 196, 105, 0.72)';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('✦   O R B I T A   3 . 0   ·   L I V I N G   P O C K E T   P L A N E T   ✦', width / 2, frameY + frameH - 32);

  const slug = snapshot.planetName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'planet';
  const link = document.createElement('a');
  link.download = `orbita-${slug}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
