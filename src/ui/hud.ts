import {
  ALL_BIOMES,
  type BiomeType,
  type GameMode,
  type PlacementPreview,
  type PlanetSnapshot,
  type SavedPlanet,
  type WeatherMode,
} from '../sim/types';

export interface ScreenPosition {
  x: number;
  y: number;
  visible: boolean;
}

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
  onRenamePlanet: (name: string) => void;
  onSaveToGallery: () => void;
  onLoadFromGallery: (planetId: string) => void;
  onDeleteFromGallery: (planetId: string) => void;
  onGetGallery: () => readonly SavedPlanet[];
  onNewPlanet: () => void;
  onUiClick?: () => void;
}

const BIOME_META: Record<BiomeType, { label: string; color: string }> = {
  ocean: { label: 'Ocean', color: '#38bdf8' },
  meadow: { label: 'Meadow', color: '#6ee7b7' },
  forest: { label: 'Forest', color: '#34d399' },
  mountain: { label: 'Mountain', color: '#cbd5e1' },
  desert: { label: 'Desert', color: '#f5b971' },
  village: { label: 'Village', color: '#f28482' },
  windmill: { label: 'Windmill', color: '#f5c469' },
  observatory: { label: 'Observatory', color: '#b892ff' },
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

function attachDialogLightDismissFallback(dialog: HTMLDialogElement): void {
  // Progressive enhancement fallback for browsers without native <dialog closedby="any"> (e.g., Safari)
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

export class HudController {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  // Top bar elements
  private harmonyFillEl!: SVGCircleElement;
  private harmonyValueEl!: HTMLElement;
  private scoreValueEl!: HTMLElement;
  private deckLabelEl!: HTMLElement;
  private deckValueEl!: HTMLElement;
  private modeBtn!: HTMLButtonElement;
  private timeBtn!: HTMLButtonElement;
  private audioBtn!: HTMLButtonElement;
  private wishStripEl!: HTMLElement;
  private toastEl!: HTMLElement;

  // Preview badge elements
  private previewBadgeEl!: HTMLElement;
  private previewVisible = false;

  // Bottom dock
  private dockPanelEl!: HTMLElement;

  // Modals
  private postcardDialog!: HTMLDialogElement;
  private galleryDialog!: HTMLDialogElement;
  private settingsDialog!: HTMLDialogElement;

  private lastSnapshot: PlanetSnapshot | null = null;
  private muted = false;
  private quickPlace = false;
  private currentWeather: WeatherMode = 'auto';
  private currentTimeLabel = 'Auto';
  private currentTimeHour = 10.5;
  private toastTimer: number | null = null;

  constructor(container: HTMLElement, callbacks: HudCallbacks, initialMuted: boolean, initialQuickPlace: boolean) {
    this.callbacks = callbacks;
    this.muted = initialMuted;
    this.quickPlace = initialQuickPlace;

    this.root = document.createElement('div');
    this.root.className = 'orbita-hud';
    container.appendChild(this.root);

    this.buildDom();
  }

  private buildDom(): void {
    const circumference = 2 * Math.PI * 15;

    this.root.innerHTML = `
      <div class="hud-top-stack">
        <header class="hud-top-bar glass-surface hud-interactive" aria-label="Planet status">
          <div class="hud-metrics">
            <button type="button" class="harmony-ring-btn" data-action="open-postcard" aria-label="Open Planet Postcard">
              <svg class="harmony-ring-svg" viewBox="0 0 38 38" aria-hidden="true">
                <circle class="harmony-ring-track" cx="19" cy="19" r="15"></circle>
                <circle class="harmony-ring-fill" cx="19" cy="19" r="15"
                  stroke-dasharray="${circumference.toFixed(2)}"
                  stroke-dashoffset="${circumference.toFixed(2)}"></circle>
              </svg>
              <span class="harmony-ring-value">0%</span>
            </button>
            <div class="hud-stat">
              <span class="hud-stat-label">Score</span>
              <span class="hud-stat-value" data-ref="score">0</span>
            </div>
            <div class="hud-stat">
              <span class="hud-stat-label" data-ref="deck-label">Deck</span>
              <span class="hud-stat-value" data-ref="deck-value">36</span>
            </div>
          </div>

          <div class="hud-actions">
            <button type="button" class="mode-pill-btn" data-action="toggle-mode" aria-label="Switch game mode">Voyage</button>
            <button type="button" class="icon-btn" data-action="cycle-time" aria-label="Cycle time of day" title="Time: Auto">${ICONS.sun}</button>
            <button type="button" class="icon-btn" data-action="toggle-audio" aria-label="Toggle sound">${this.muted ? ICONS.audioOff : ICONS.audioOn}</button>
            <button type="button" class="icon-btn" data-action="open-gallery" aria-label="Open Solar System Gallery" title="Solar System Gallery">${ICONS.gallery}</button>
            <button type="button" class="icon-btn" data-action="open-settings" aria-label="Open Settings and Guide" title="Settings & Guide">${ICONS.settings}</button>
          </div>
        </header>

        <div class="wish-strip hud-interactive" data-ref="wish-strip" aria-label="World Wishes"></div>
      </div>

      <div class="hud-toast" data-ref="toast" role="status" aria-live="polite"></div>

      <div class="preview-badge" data-ref="preview-badge" aria-live="polite"></div>

      <div class="hud-bottom-dock">
        <div class="dock-panel glass-surface hud-interactive" data-ref="dock-panel"></div>
      </div>

      <button type="button" class="photo-exit-btn hud-interactive" data-action="exit-photo">Exit Photo</button>

      <dialog class="orbita-dialog" data-ref="postcard-dialog" closedby="any" aria-labelledby="postcard-title"></dialog>
      <dialog class="orbita-dialog" data-ref="gallery-dialog" closedby="any" aria-labelledby="gallery-title"></dialog>
      <dialog class="orbita-dialog" data-ref="settings-dialog" closedby="any" aria-labelledby="settings-title"></dialog>
    `;

    this.harmonyFillEl = this.root.querySelector('.harmony-ring-fill') as SVGCircleElement;
    this.harmonyValueEl = this.root.querySelector('.harmony-ring-value') as HTMLElement;
    this.scoreValueEl = this.root.querySelector('[data-ref="score"]') as HTMLElement;
    this.deckLabelEl = this.root.querySelector('[data-ref="deck-label"]') as HTMLElement;
    this.deckValueEl = this.root.querySelector('[data-ref="deck-value"]') as HTMLElement;
    this.modeBtn = this.root.querySelector('[data-action="toggle-mode"]') as HTMLButtonElement;
    this.timeBtn = this.root.querySelector('[data-action="cycle-time"]') as HTMLButtonElement;
    this.audioBtn = this.root.querySelector('[data-action="toggle-audio"]') as HTMLButtonElement;
    this.wishStripEl = this.root.querySelector('[data-ref="wish-strip"]') as HTMLElement;
    this.toastEl = this.root.querySelector('[data-ref="toast"]') as HTMLElement;
    this.previewBadgeEl = this.root.querySelector('[data-ref="preview-badge"]') as HTMLElement;
    this.dockPanelEl = this.root.querySelector('[data-ref="dock-panel"]') as HTMLElement;

    this.postcardDialog = this.root.querySelector('[data-ref="postcard-dialog"]') as HTMLDialogElement;
    this.galleryDialog = this.root.querySelector('[data-ref="gallery-dialog"]') as HTMLDialogElement;
    this.settingsDialog = this.root.querySelector('[data-ref="settings-dialog"]') as HTMLDialogElement;

    attachDialogLightDismissFallback(this.postcardDialog);
    attachDialogLightDismissFallback(this.galleryDialog);
    attachDialogLightDismissFallback(this.settingsDialog);

    this.bindStaticEvents();
  }

  private bindStaticEvents(): void {
    this.root.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      switch (action) {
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
        case 'focus-wish': {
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
          this.showToast(`Weather: ${WEATHER_LABELS[this.currentWeather]}`);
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
      }
    });

    // Range slider for time scrubber in Zen Sandbox
    this.root.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement;
      if (target.dataset.action === 'scrub-time') {
        const hour = Number(target.value);
        this.currentTimeHour = hour;
        this.currentTimeLabel = `${Math.floor(hour).toString().padStart(2, '0')}:00`;
        const label = this.dockPanelEl.querySelector<HTMLElement>('[data-ref="time-readout"]');
        if (label) label.textContent = this.currentTimeLabel;
        this.callbacks.onScrubTime(hour);
      }
    });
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
    this.root.classList.toggle('is-photo-mode', enabled);
  }

  public setTimeReadout(hour: number, isAuto: boolean): void {
    this.currentTimeHour = hour;
    this.currentTimeLabel = isAuto ? 'Auto' : `${Math.floor(hour).toString().padStart(2, '0')}:00`;
    const slider = this.dockPanelEl.querySelector<HTMLInputElement>('[data-action="scrub-time"]');
    const label = this.dockPanelEl.querySelector<HTMLElement>('[data-ref="time-readout"]');
    if (slider && document.activeElement !== slider) {
      slider.value = hour.toFixed(1);
    }
    if (label) {
      label.textContent = this.currentTimeLabel;
    }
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
    const circumference = 2 * Math.PI * 15;
    const offset = circumference * (1 - harmony / 100);
    this.harmonyFillEl.style.strokeDashoffset = offset.toFixed(2);
    this.harmonyValueEl.textContent = `${harmony}%`;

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

    // Mode pill
    const isSandbox = snapshot.mode === 'sandbox';
    this.modeBtn.textContent = isSandbox ? 'Zen' : 'Voyage';
    this.modeBtn.classList.toggle('is-sandbox', isSandbox);

    this.updateAudioButton();
    this.renderWishes(snapshot);
    this.renderDock();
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

  private renderDock(): void {
    const snapshot = this.lastSnapshot;
    if (!snapshot) return;

    if (snapshot.mode === 'voyage') {
      const handCards = [0, 1, 2]
        .map((idx) => {
          const biome = snapshot.hand[idx];
          if (!biome) {
            return `<div class="tile-card is-empty" aria-hidden="true">
              <span class="tile-card-sub">Empty</span>
            </div>`;
          }
          const selected = idx === snapshot.selectedHandIndex;
          return `<button type="button" class="tile-card ${selected ? 'is-selected' : ''}"
            data-action="select-hand" data-index="${idx}"
            aria-pressed="${selected}">
            <span class="tile-card-icon">${getBiomeIconSvg(biome)}</span>
            <span class="tile-card-label">${BIOME_META[biome].label}</span>
          </button>`;
        })
        .join('');

      const holdHtml = snapshot.holdSlot
        ? `<button type="button" class="tile-card hold-card" data-action="swap-hold" aria-label="Swap with held ${BIOME_META[snapshot.holdSlot].label}">
            <span class="tile-card-icon">${getBiomeIconSvg(snapshot.holdSlot)}</span>
            <span class="tile-card-sub">Hold</span>
          </button>`
        : `<button type="button" class="tile-card hold-card is-empty" data-action="swap-hold" aria-label="Store selected tile in hold slot">
            <span class="tile-card-sub">Hold</span>
          </button>`;

      this.dockPanelEl.innerHTML = `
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
          <button type="button" class="sandbox-chip-btn" data-action="enter-photo" aria-label="Enter Photo Mode">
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
    const isErase = preview.biome === null;
    const title = isErase ? 'Erase Tile' : BIOME_META[preview.biome!].label;
    const icon = getBiomeIconSvg(isErase ? 'eraser' : preview.biome!);

    const reasonsHtml = preview.reasons
      .slice(0, 4)
      .map(
        (r) =>
          `<span class="preview-chip">${escapeHtml(r.label)} ${r.points >= 0 ? `+${r.points}` : r.points}</span>`
      )
      .join('');

    const evoHtml = preview.triggeredEvolutions
      .slice(0, 2)
      .map((evo) => `<div class="preview-evo">✨ Evolves to ${escapeHtml(evo.label)}</div>`)
      .join('');

    const scoreBadge = isErase
      ? ''
      : `<span class="preview-score">+${preview.totalPoints}</span>`;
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
      ${reasonsHtml ? `<div class="preview-reasons">${reasonsHtml}</div>` : ''}
      ${evoHtml}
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
    const clampedY = Math.max(175, Math.min(vh - 155, pos.y - 26));

    this.previewBadgeEl.style.left = `${clampedX.toFixed(1)}px`;
    this.previewBadgeEl.style.top = `${clampedY.toFixed(1)}px`;
    this.previewBadgeEl.classList.add('is-visible');
  }

  public hidePreview(): void {
    this.previewVisible = false;
    this.previewBadgeEl.classList.remove('is-visible');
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

    const wondersHtml = snapshot.wishes
      ? snapshot.wonders
          .map(
            (w) =>
              `<li class="guide-item">${w.unlocked ? '✨' : '○'} <strong>${escapeHtml(w.name)}</strong> (${w.threshold}% Harmony) — ${escapeHtml(w.description)}</li>`
          )
          .join('')
      : '';

    this.postcardDialog.innerHTML = `
      <div class="dialog-header">
        <h1 id="postcard-title" class="dialog-title">${snapshot.isComplete ? 'Planet Complete' : 'Planet Postcard'}</h1>
        <form method="dialog">
          <button type="submit" class="dialog-close-btn" aria-label="Close">✕</button>
        </form>
      </div>
      <div class="dialog-body">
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
            <div class="postcard-stat-val">${Math.round(snapshot.stats.biodiversity)}%</div>
            <div class="postcard-stat-lbl">Biodiversity</div>
          </div>
          <div class="postcard-stat">
            <div class="postcard-stat-val">${snapshot.stats.tilesPlaced}/${snapshot.stats.totalTiles}</div>
            <div class="postcard-stat-lbl">Tiles Placed</div>
          </div>
        </div>

        ${barsHtml ? `<div class="guide-section-title">Biomes</div><div class="biome-bars">${barsHtml}</div>` : ''}
        ${wondersHtml ? `<div class="guide-section-title">Era Wonders</div><ul class="guide-list">${wondersHtml}</ul>` : ''}

        <div class="modal-btn-row">
          <button type="button" class="btn-primary" data-modal-action="save-gallery">Save to Gallery</button>
          <button type="button" class="btn-secondary" data-modal-action="continue-zen">Zen Sandbox</button>
        </div>
        <button type="button" class="btn-secondary" data-modal-action="new-planet">Start New Planet</button>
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
      if (action === 'save-gallery') {
        this.callbacks.onSaveToGallery();
        this.showToast('Saved to Solar System Gallery');
      } else if (action === 'continue-zen') {
        this.callbacks.onToggleMode('sandbox');
        this.postcardDialog.close();
      } else if (action === 'new-planet') {
        this.callbacks.onNewPlanet();
        this.postcardDialog.close();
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
              return `<div class="gallery-card">
                <div class="gallery-card-top">
                  <span class="gallery-card-name">${escapeHtml(p.name)}</span>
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
        this.callbacks.onNewPlanet();
        this.galleryDialog.close();
      }
    };

    if (!this.galleryDialog.open) {
      this.galleryDialog.showModal();
    }
  }

  public openSettings(): void {
    this.settingsDialog.innerHTML = `
      <div class="dialog-header">
        <h1 id="settings-title" class="dialog-title">Settings & Guide</h1>
        <form method="dialog">
          <button type="submit" class="dialog-close-btn" aria-label="Close">✕</button>
        </form>
      </div>
      <div class="dialog-body">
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
            <span class="setting-desc">Procedural kalimba plucks & adaptive ocean ambience.</span>
          </div>
          <button type="button" class="toggle-switch" role="switch"
            aria-checked="${!this.muted}" data-setting="sound" aria-label="Toggle Soundscape"></button>
        </div>

        <div class="guide-section-title">Controls</div>
        <ul class="guide-list">
          <li class="guide-item"><strong>1-Finger Drag:</strong> Spin the planet freely in any direction.</li>
          <li class="guide-item"><strong>2-Finger Pinch / Scroll:</strong> Zoom between Orbital and Diorama view.</li>
          <li class="guide-item"><strong>Tap Tile:</strong> Preview synergies & evolutions, tap again or press Place to build.</li>
        </ul>

        <div class="guide-section-title">Dynamic Evolutions</div>
        <ul class="guide-list">
          <li class="guide-item"><strong>Harbor:</strong> Place a Village beside 2+ Oceans to launch Sailboats & Lighthouses.</li>
          <li class="guide-item"><strong>Ancient Canopy:</strong> Connect 3+ Forests to summon circling Bird Flocks.</li>
          <li class="guide-item"><strong>Golden Wheat:</strong> Place a Windmill beside Meadows & Villages.</li>
          <li class="guide-item"><strong>Emerald Oasis:</strong> Place a Desert beside an Ocean or Glacial Spring.</li>
          <li class="guide-item"><strong>Stargazer Spire:</strong> Place an Observatory on a glowing Pentagon Ley Node for 2× Resonance.</li>
        </ul>

        <button type="button" class="btn-secondary" data-setting="new-planet">Start New Planet</button>
      </div>
    `;

    this.settingsDialog.onclick = (e) => {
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
