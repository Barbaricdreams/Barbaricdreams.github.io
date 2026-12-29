import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import type {
  BiomeType,
  CosmeticThemeId,
  PlanetEvent,
  PlanetSnapshot,
  SynergyLink,
  WeatherMode,
  WorldEventType,
} from '../sim/types';
import { AgentSystem } from './agents';
import { createStudioEnvironment } from './environment';
import { PropBuilder } from './propBuilder';
import {
  createAtmosphereMaterial,
  createAuroraGeometry,
  createAuroraMaterial,
  createInnerAtmosphereMaterial,
  createStarfieldMaterial,
  createSunCoronaMaterial,
  type AtmosphereUniforms,
  type AuroraUniforms,
  type StarfieldUniforms,
  type SunCoronaUniforms,
} from './shaders/atmosphereShader';
import { createNebulaBackdrop, type NebulaUniforms } from './shaders/nebulaShader';
import { createPlanetaryRing, type PlanetaryRingUniforms } from './shaders/ringShader';
import { getCosmeticTheme } from './themes';
import { PLANET_RADIUS, TileMeshSystem, getTileSurfaceHeight } from './tileMeshes';
import { VfxSystem } from './vfx';

export type TimePreset = 'auto' | 'day' | 'sunset' | 'night';
export type GraphicsQuality = 'ultra' | 'eco';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface PlanetSceneCallbacks {
  onTileTap?: (tileId: number | null) => void;
  onPlacedTileTap?: (tileId: number) => void;
  onTileHover?: (tileId: number | null) => void;
  onRainOverTile?: (tileId: number) => void;
  onCameraMove?: () => void;
}

const MIN_CAMERA_DIST = 3.2;
const MAX_CAMERA_DIST = 16.5;
const MACRO_TILT_START_DIST = 5.8;
const MACRO_MAX_TILT_RAD = THREE.MathUtils.degToRad(32);
const TAP_THRESHOLD_PX = 8;

interface ActivePointer {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  startTime: number;
}

export class PlanetScene {
  private readonly container: HTMLElement;
  private readonly callbacks: PlanetSceneCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly envTexture: THREE.Texture;

  private readonly planetPivot = new THREE.Group();
  private readonly tileMeshes: TileMeshSystem;
  private readonly propBuilder: PropBuilder;
  private readonly agentSystem: AgentSystem;
  private readonly vfxSystem: VfxSystem;

  private readonly atmosphereUniforms: AtmosphereUniforms;
  private readonly innerAtmosphereUniforms: AtmosphereUniforms;
  private readonly auroraUniforms: AuroraUniforms;
  private readonly sunCoronaUniforms: SunCoronaUniforms;
  private readonly starfieldUniforms: StarfieldUniforms;
  private readonly nebulaUniforms: NebulaUniforms;
  private readonly ringUniforms: PlanetaryRingUniforms;

  private readonly atmosphereMesh: THREE.Mesh;
  private readonly innerAtmosphereMesh: THREE.Mesh;
  private readonly auroraMesh: THREE.Mesh;
  private readonly starfield: THREE.Points;
  private readonly nebulaMesh: THREE.Mesh;
  private readonly ringMesh: THREE.Mesh;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunMesh: THREE.Mesh;
  private readonly sunCoronaMesh: THREE.Mesh;
  private readonly moonMesh: THREE.Mesh;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  // Quality & celestial feature toggles
  private graphicsQuality: GraphicsQuality = 'ultra';
  private ringEnabled = false;

  // Camera & trackball state
  private cameraDist: number;
  private targetCameraDist: number;
  private macroTilt = 0;
  private cameraPunchOffset = 0;
  private cameraPunchVel = 0;
  private readonly angularVel = new THREE.Vector2(0, 0); // yaw, pitch rad/s
  private focusTargetQuat: THREE.Quaternion | null = null;
  private autoRotate = false;

  // Pointer tracking for 1-finger trackball + 2-finger pinch + 8px tap threshold
  private readonly pointers = new Map<number, ActivePointer>();
  private pointerMovedBeyondTap = false;
  private wasPinching = false;
  private prevPinchDist = 0;

  // Day/Night, Weather & Theme state
  private timeOfDay = 10.5; // 0..24 solar hours
  private autoTime = true;
  private timePreset: TimePreset = 'auto';
  private weatherMode: WeatherMode = 'auto';
  private currentTheme: CosmeticThemeId = 'classic';
  private themeInitialized = false;
  private auroraWonderUnlocked = false;
  private observatoryAuroraBoost = 0;
  private activeWorldEventType: WorldEventType | null = null;
  private eclipseBlend = 0;
  private readonly sunBaseColor = new THREE.Color(1.45, 1.32, 0.96);
  private readonly sunEclipseColor = new THREE.Color(0.08, 0.05, 0.14);
  private lastSnapshot: PlanetSnapshot | null = null;
  private lastHandledEvent: PlanetEvent | null = null;

  // Animation loop state
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsed = 0;
  private disposed = false;

  // Reusable scratch objects
  private readonly sunDir = new THREE.Vector3(1, 0.5, 0.8).normalize();
  private readonly moonDir = new THREE.Vector3(-1, -0.3, -0.8).normalize();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpNorm = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();
  private readonly tmpQuatX = new THREE.Quaternion();
  private readonly tmpQuatY = new THREE.Quaternion();
  private readonly worldX = new THREE.Vector3(1, 0, 0);
  private readonly worldY = new THREE.Vector3(0, 1, 0);

  constructor(container: HTMLElement, callbacks: PlanetSceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    const aspect = width / height;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    // 1. Renderer — OLED #000000, pixelRatio capped at 2, mobile-tuned PCFSoftShadowMap
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Procedural PMREM Studio Environment & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.envTexture = createStudioEnvironment(this.renderer);
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.72;

    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 160);
    this.cameraDist = this.computeDefaultCameraDist(aspect);
    this.targetCameraDist = this.cameraDist;
    this.camera.position.set(0, 0, this.cameraDist);
    this.camera.lookAt(0, 0, 0);

    // 3. Post-Processing Pipeline (Ultra: Selective UnrealBloom + ACES OutputPass)
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * pixelRatio)),
      Math.max(1, Math.floor(height * pixelRatio)),
      {
        type: THREE.HalfFloatType,
        samples: this.renderer.capabilities.isWebGL2 ? 4 : 0,
      }
    );
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.38, 0.52, 0.84);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // 4. Deep-Space Milky Way Nebula Backdrop + OLED Twinkling Starfield (2 draw calls)
    const nebula = createNebulaBackdrop();
    this.nebulaMesh = nebula.mesh;
    this.nebulaUniforms = nebula.uniforms;
    this.scene.add(this.nebulaMesh);

    const star = this.createStarfield(pixelRatio);
    this.starfield = star.points;
    this.starfieldUniforms = star.uniforms;
    this.scene.add(this.starfield);

    // 5. Lighting + Orbital Sun (with Corona billboard) & Moon (3 draw calls)
    this.hemiLight = new THREE.HemisphereLight('#c4e3ff', '#2a263e', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d6', 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 6.0;
    this.sunLight.shadow.camera.far = 22.0;
    const shadowBound = 2.35;
    this.sunLight.shadow.camera.left = -shadowBound;
    this.sunLight.shadow.camera.right = shadowBound;
    this.sunLight.shadow.camera.top = shadowBound;
    this.sunLight.shadow.camera.bottom = -shadowBound;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.024;
    this.scene.add(this.sunLight);

    this.moonLight = new THREE.DirectionalLight('#7eaaff', 0.62);
    this.scene.add(this.moonLight);

    const sunGeo = new THREE.IcosahedronGeometry(0.4, 2);
    const sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.32, 0.96) });
    this.sunMesh = new THREE.Mesh(sunGeo, sunMat);
    this.scene.add(this.sunMesh);

    const coronaGeo = new THREE.PlaneGeometry(3.2, 3.2);
    const corona = createSunCoronaMaterial();
    this.sunCoronaUniforms = corona.uniforms;
    this.sunCoronaMesh = new THREE.Mesh(coronaGeo, corona.material);
    this.scene.add(this.sunCoronaMesh);

    const moonGeo = new THREE.IcosahedronGeometry(0.2, 2);
    const moonMat = new THREE.MeshStandardMaterial({
      color: '#dce8ff',
      emissive: '#6e8ec9',
      emissiveIntensity: 0.55,
      roughness: 0.85,
      flatShading: true,
    });
    this.moonMesh = new THREE.Mesh(moonGeo, moonMat);
    this.scene.add(this.moonMesh);

    // 6. Planet Pivot + Subsystems
    this.planetPivot.name = 'PlanetPivot';
    this.planetPivot.quaternion.setFromEuler(new THREE.Euler(0.32, -0.45, 0.08));
    this.scene.add(this.planetPivot);

    this.tileMeshes = new TileMeshSystem();
    this.planetPivot.add(this.tileMeshes.group);

    this.propBuilder = new PropBuilder();
    this.planetPivot.add(this.propBuilder.group);

    this.agentSystem = new AgentSystem((tileId) => {
      this.callbacks.onRainOverTile?.(tileId);
    });
    this.planetPivot.add(this.agentSystem.group);

    this.vfxSystem = new VfxSystem();
    this.planetPivot.add(this.vfxSystem.planetGroup);
    this.scene.add(this.vfxSystem.spaceGroup);

    // 7. Dual-Shell Atmosphere (Inner Horizon Haze + Outer Rim Glow), Planetary Ring & Aurora
    const innerAtmoGeo = new THREE.SphereGeometry(PLANET_RADIUS * 1.038, 36, 24);
    const innerAtmo = createInnerAtmosphereMaterial();
    this.innerAtmosphereUniforms = innerAtmo.uniforms;
    this.innerAtmosphereMesh = new THREE.Mesh(innerAtmoGeo, innerAtmo.material);
    this.scene.add(this.innerAtmosphereMesh);

    const atmoGeo = new THREE.SphereGeometry(PLANET_RADIUS * 1.16, 36, 24);
    const atmo = createAtmosphereMaterial();
    this.atmosphereUniforms = atmo.uniforms;
    this.atmosphereMesh = new THREE.Mesh(atmoGeo, atmo.material);
    this.scene.add(this.atmosphereMesh);

    const ring = createPlanetaryRing(PLANET_RADIUS);
    this.ringMesh = ring.mesh;
    this.ringUniforms = ring.uniforms;
    this.ringMesh.visible = false;
    this.planetPivot.add(this.ringMesh);

    const auroraGeo = createAuroraGeometry(PLANET_RADIUS);
    const aurora = createAuroraMaterial();
    this.auroraUniforms = aurora.uniforms;
    this.auroraMesh = new THREE.Mesh(auroraGeo, aurora.material);
    this.planetPivot.add(this.auroraMesh);

    this.bindEvents();
    this.updateCelestials(0);
    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  private createStarfield(pixelRatio: number): {
    points: THREE.Points;
    uniforms: StarfieldUniforms;
  } {
    const count = 1050;
    const rng = mulberry32(202604);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const u = rng();
      const v = rng();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 28 + rng() * 18;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      // Subtle nebula & stellar spectral color tints
      const tintRoll = rng();
      if (tintRoll < 0.2) c.set('#bfd8ff');
      else if (tintRoll < 0.34) c.set('#ffe5bc');
      else if (tintRoll < 0.44) c.set('#e2c9ff');
      else if (tintRoll < 0.52) c.set('#c4fff2');
      else c.set('#ffffff');

      const brightness = 0.5 + rng() * 0.5;
      colors[i * 3] = c.r * brightness;
      colors[i * 3 + 1] = c.g * brightness;
      colors[i * 3 + 2] = c.b * brightness;

      sizes[i] = 1.6 + Math.pow(rng(), 2.2) * 3.8;
      phases[i] = rng() * Math.PI * 2;
      speeds[i] = 1.1 + rng() * 2.8;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aTwinkleSpeed', new THREE.BufferAttribute(speeds, 1));

    const { material, uniforms } = createStarfieldMaterial(pixelRatio);
    return { points: new THREE.Points(geo, material), uniforms };
  }

  // --- Public API ---

  public syncSnapshot(snapshot: PlanetSnapshot): void {
    this.lastSnapshot = snapshot;

    const isNewPlanetReset =
      snapshot.lastEvent?.type === 'planet_reset' && snapshot.lastEvent !== this.lastHandledEvent;
    if (isNewPlanetReset) {
      this.resetForNewWorld();
    }

    if (snapshot.selectedTheme && (!this.themeInitialized || snapshot.selectedTheme !== this.currentTheme)) {
      this.setCosmeticTheme(snapshot.selectedTheme);
    }

    this.tileMeshes.syncTiles(snapshot.tiles, snapshot.wishes);
    this.propBuilder.syncWorld(snapshot.tiles, snapshot.wonders);
    this.agentSystem.syncWorld(snapshot.tiles, snapshot.wonders, snapshot.blessings);

    // Sync v4 Macro-Planet Networks, Starfall Shards, and Celestial World Events
    this.vfxSystem.setTradeRoutes(snapshot.tradeRoutes, snapshot.tiles);
    this.vfxSystem.setLeyLines(snapshot.leyLines, snapshot.tiles);
    this.vfxSystem.setStarfallShards(snapshot.starfallShards, snapshot.tiles);

    const nextEventType = snapshot.activeWorldEvent?.type ?? null;
    if (nextEventType !== this.activeWorldEventType) {
      this.activeWorldEventType = nextEventType;
      this.applyEffectiveWindFactor();
    }
    this.agentSystem.setWorldEventBoost(this.activeWorldEventType);
    this.agentSystem.setTradeRoutes(snapshot.tradeRoutes);

    this.auroraWonderUnlocked = snapshot.wonders.some(
      (w) => w.id === 'polar_aurora' && w.unlocked
    );

    let spires = 0;
    let observatories = 0;
    for (let i = 0; i < snapshot.tiles.length; i++) {
      const t = snapshot.tiles[i];
      if (t.biome === 'observatory') {
        observatories++;
        if (t.evolution === 'stargazer_spire') spires++;
      }
    }
    this.observatoryAuroraBoost = Math.min(0.65, observatories * 0.12 + spires * 0.22);

    // Automatically trigger visual feedback for newly arrived PlanetEvents
    if (snapshot.lastEvent && snapshot.lastEvent !== this.lastHandledEvent) {
      this.lastHandledEvent = snapshot.lastEvent;
      const ev = snapshot.lastEvent;

      if (ev.type === 'tile_placed') {
        const evolvedIds = ev.evolutions.map((e) => e.tileId);
        this.tileMeshes.triggerPlacementBounce(ev.tileId, evolvedIds);
        this.vfxSystem.spawnPlacementBurst(
          ev.tileId,
          ev.biome,
          evolvedIds.length > 0,
          snapshot.tiles
        );
        if (evolvedIds.length > 0) {
          this.triggerCameraPunch(0.28);
        }
      } else if (ev.type === 'wish_completed') {
        this.agentSystem.triggerWishCelebration(ev.wish.tileId);
        this.vfxSystem.spawnShockwave(ev.wish.tileId, '#ffd84d', 4.6, 0.9, snapshot.tiles);
        this.triggerCameraPunch(0.22);
      } else if (ev.type === 'era_up' || ev.type === 'epoch_up') {
        this.triggerCameraPunch(0.36);
      } else if (ev.type === 'raincaller_used') {
        this.triggerRaincallerEffect(ev.tileId);
      } else if (ev.type === 'power_used') {
        if (ev.powerId === 'awaken' && ev.tileId !== undefined) {
          this.triggerAwakenEffect(ev.tileId);
        } else if (ev.powerId === 'raincaller' && ev.tileId !== undefined) {
          this.triggerRaincallerEffect(ev.tileId);
        }
      } else if (ev.type === 'perfect_ring') {
        for (let i = 0; i < ev.centerTileIds.length; i++) {
          this.triggerPerfectRingEffect(ev.centerTileIds[i]);
        }
      } else if (ev.type === 'starfall_harvested') {
        this.triggerAwakenEffect(ev.tileId);
      } else if (ev.type === 'trade_route_formed') {
        this.vfxSystem.spawnShockwave(ev.route.fromTileId, '#ffd84d', 4.6, 0.9, snapshot.tiles);
        this.vfxSystem.spawnShockwave(ev.route.toTileId, '#ffd84d', 4.6, 0.9, snapshot.tiles);
        this.triggerCameraPunch(0.28);
      } else if (ev.type === 'ley_line_formed') {
        this.vfxSystem.spawnShockwave(ev.leyLine.fromTileId, '#c084fc', 5.0, 0.95, snapshot.tiles);
        this.vfxSystem.spawnShockwave(ev.leyLine.toTileId, '#c084fc', 5.0, 0.95, snapshot.tiles);
        this.triggerCameraPunch(0.32);
      } else if (ev.type === 'trial_won') {
        this.triggerCameraPunch(0.4);
      } else if (ev.type === 'theme_changed') {
        this.setCosmeticTheme(ev.theme);
      }
    }
  }

  /**
   * Resets all transient 3D state (tile springs, agents, particles, camera momentum,
   * stuck touch pointers, aurora/ring fade, v4 event/network VFX, and shader clock) for a fresh planet.
   */
  public resetForNewWorld(): void {
    this.tileMeshes.resetForNewWorld();
    this.agentSystem.resetForNewWorld();
    this.vfxSystem.reset();

    this.angularVel.set(0, 0);
    this.focusTargetQuat = null;
    this.cameraPunchOffset = 0;
    this.cameraPunchVel = 0;
    this.pointers.clear();
    this.pointerMovedBeyondTap = false;
    this.wasPinching = false;
    this.prevPinchDist = 0;

    this.auroraWonderUnlocked = false;
    this.observatoryAuroraBoost = 0;
    this.auroraUniforms.uIntensity.value = 0;
    this.ringEnabled = false;
    this.ringUniforms.uOpacity.value = 0;
    this.ringMesh.visible = false;

    this.activeWorldEventType = null;
    this.eclipseBlend = 0;
    this.sunCoronaUniforms.uIntensity.value = 1.0;
    this.sunCoronaMesh.scale.setScalar(1.0);
    (this.sunMesh.material as THREE.MeshBasicMaterial).color.copy(this.sunBaseColor);
    this.applyEffectiveWindFactor();

    this.elapsed = 0;
    this.lastFrameTime = performance.now();
    if (this.autoTime) {
      this.timeOfDay = 10.5;
    }
  }

  public setPreview(tileId: number | null, biome: BiomeType | null, valid = true): void {
    this.tileMeshes.setPreview(tileId, biome, valid);
    if (tileId === null) {
      this.vfxSystem.setSynergyLinks([], null);
    }
  }

  public setSynergyLinks(links: readonly SynergyLink[]): void {
    this.vfxSystem.setSynergyLinks(links, this.lastSnapshot?.tiles ?? null);
  }

  public triggerRaincallerEffect(tileId: number): void {
    this.agentSystem.triggerRaincallerStorm(tileId);
    this.vfxSystem.spawnRaincallerStrike(tileId, this.lastSnapshot?.tiles ?? null);
    this.tileMeshes.triggerPlacementBounce(tileId);
    this.triggerCameraPunch(0.24);
  }

  public triggerAwakenEffect(tileId: number): void {
    this.vfxSystem.triggerAwakenEffect(tileId, this.lastSnapshot?.tiles ?? null);
    this.tileMeshes.triggerPlacementBounce(tileId);
    this.triggerCameraPunch(0.32);
  }

  public triggerPerfectRingEffect(tileId: number): void {
    this.vfxSystem.triggerPerfectRingEffect(tileId, this.lastSnapshot?.tiles ?? null);
    this.triggerCameraPunch(0.26);
  }

  public triggerCameraPunch(strength = 0.25): void {
    this.cameraPunchVel = Math.max(this.cameraPunchVel, strength * 5.2);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const isUltra = quality === 'ultra';
    const targetShadowSize = isUltra ? 1024 : 512;
    if (this.sunLight.shadow.mapSize.x !== targetShadowSize) {
      this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.scene.environmentIntensity = isUltra ? 0.72 : 0.45;
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public setRingEnabled(enabled: boolean): void {
    this.ringEnabled = enabled;
    if (enabled) {
      this.ringMesh.visible = true;
    }
  }

  public isRingEnabled(): boolean {
    return this.ringEnabled;
  }

  public setCosmeticTheme(theme: CosmeticThemeId): void {
    if (this.themeInitialized && this.currentTheme === theme) return;
    this.themeInitialized = true;
    this.currentTheme = theme;
    const palette = getCosmeticTheme(theme);
    this.tileMeshes.setCosmeticTheme(theme);
    this.propBuilder.setCosmeticTheme(theme);
    this.atmosphereUniforms.uDayColor.value.set(palette.atmoDay);
    this.atmosphereUniforms.uSunsetColor.value.set(palette.atmoSunset);
    this.atmosphereUniforms.uNightColor.value.set(palette.atmoNight);
    this.innerAtmosphereUniforms.uDayColor.value.set(palette.atmoDay);
    this.innerAtmosphereUniforms.uSunsetColor.value.set(palette.atmoSunset);
    this.innerAtmosphereUniforms.uNightColor.value.set(palette.atmoNight);
  }

  public setInspectedTile(tileId: number | null): void {
    this.tileMeshes.setInspectedTile(tileId);
  }

  /**
   * Renders a fresh frame synchronously through the active pipeline (composer in Ultra,
   * direct in Eco) before capturing so the exported PNG includes bloom, nebula, and rings.
   */
  public capturePostcardDataUrl(): string {
    this.renderFrame();
    return this.renderer.domElement.toDataURL('image/png');
  }

  public projectTileToScreen(tileId: number): ScreenPoint | null {
    const cell = PLANET_GRID[tileId];
    if (!cell) return null;

    const tile = this.lastSnapshot?.tiles[tileId];
    const surfH = tile ? getTileSurfaceHeight(tile, cell) : 0.03;
    const r = PLANET_RADIUS + surfH + 0.07;

    this.planetPivot.updateMatrixWorld();
    this.tmpVec.set(cell.center.x * r, cell.center.y * r, cell.center.z * r);
    this.tmpVec.applyMatrix4(this.planetPivot.matrixWorld);

    this.tmpNorm
      .set(cell.center.x, cell.center.y, cell.center.z)
      .applyQuaternion(this.planetPivot.quaternion)
      .normalize();

    const toCam = this.camera.position.clone().sub(this.tmpVec).normalize();
    const visible = this.tmpNorm.dot(toCam) > 0.04;

    const projected = this.tmpVec.clone().project(this.camera);
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;

    return {
      x: (projected.x * 0.5 + 0.5) * width,
      y: (-projected.y * 0.5 + 0.5) * height,
      visible,
    };
  }

  public triggerWishCelebration(tileId: number): void {
    this.agentSystem.triggerWishCelebration(tileId);
  }

  public setTimeOfDay(hour: number | null): void {
    if (hour === null) {
      this.autoTime = true;
      this.timePreset = 'auto';
    } else {
      this.autoTime = false;
      this.timeOfDay = ((hour % 24) + 24) % 24;
      if (this.timeOfDay >= 8 && this.timeOfDay < 16.5) this.timePreset = 'day';
      else if (this.timeOfDay >= 16.5 && this.timeOfDay < 20.5) this.timePreset = 'sunset';
      else this.timePreset = 'night';
    }
  }

  public getTimeOfDay(): number {
    return this.timeOfDay;
  }

  public isAutoTime(): boolean {
    return this.autoTime;
  }

  public cycleTimePreset(): TimePreset {
    const order: TimePreset[] = ['auto', 'day', 'sunset', 'night'];
    const next = order[(order.indexOf(this.timePreset) + 1) % order.length];
    this.timePreset = next;

    switch (next) {
      case 'auto':
        this.autoTime = true;
        break;
      case 'day':
        this.autoTime = false;
        this.timeOfDay = 12.0;
        break;
      case 'sunset':
        this.autoTime = false;
        this.timeOfDay = 18.2;
        break;
      case 'night':
        this.autoTime = false;
        this.timeOfDay = 0.5;
        break;
    }
    return next;
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.weatherMode = mode;
    this.agentSystem.setWeatherMode(mode);
    this.applyEffectiveWindFactor();
  }

  private applyEffectiveWindFactor(): void {
    const baseWind =
      this.weatherMode === 'rain' ? 1.85 : this.weatherMode === 'clear' ? 0.75 : 1.0;
    const eventWind = this.activeWorldEventType === 'monsoon_winds' ? 2.25 : 1.0;
    this.propBuilder.setWindFactor(Math.max(baseWind, eventWind));
  }

  public getWeatherMode(): WeatherMode {
    return this.weatherMode;
  }

  public focusTile(tileId: number): void {
    const cell = PLANET_GRID[tileId];
    if (!cell) return;

    const tileNormal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z).normalize();
    const desiredDir = new THREE.Vector3(0, 0.1 + this.macroTilt * 0.22, 1).normalize();
    const targetQ = new THREE.Quaternion().setFromUnitVectors(tileNormal, desiredDir);
    this.focusTargetQuat = targetQ;
    this.angularVel.set(0, 0);
  }

  public setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
  }

  public resize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
    this.starfieldUniforms.uPixelRatio.value = pixelRatio;
  }

  public getDrawCalls(): number {
    return this.renderer.info.render.calls;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.unbindEvents();

    this.tileMeshes.dispose();
    this.propBuilder.dispose();
    this.agentSystem.dispose();
    this.vfxSystem.dispose();

    this.atmosphereMesh.geometry.dispose();
    (this.atmosphereMesh.material as THREE.Material).dispose();
    this.innerAtmosphereMesh.geometry.dispose();
    (this.innerAtmosphereMesh.material as THREE.Material).dispose();
    this.auroraMesh.geometry.dispose();
    (this.auroraMesh.material as THREE.Material).dispose();
    this.ringMesh.geometry.dispose();
    (this.ringMesh.material as THREE.Material).dispose();
    this.nebulaMesh.geometry.dispose();
    (this.nebulaMesh.material as THREE.Material).dispose();
    this.starfield.geometry.dispose();
    (this.starfield.material as THREE.Material).dispose();
    this.sunMesh.geometry.dispose();
    (this.sunMesh.material as THREE.Material).dispose();
    this.sunCoronaMesh.geometry.dispose();
    (this.sunCoronaMesh.material as THREE.Material).dispose();
    this.moonMesh.geometry.dispose();
    (this.moonMesh.material as THREE.Material).dispose();

    this.envTexture.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // --- Input Handling ---

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
    });

    this.focusTargetQuat = null;

    if (this.pointers.size === 1) {
      this.pointerMovedBeyondTap = false;
      this.wasPinching = false;
      this.angularVel.set(0, 0);
    } else if (this.pointers.size === 2) {
      this.wasPinching = true;
      this.pointerMovedBeyondTap = true;
      this.prevPinchDist = this.getPinchDistance();
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    const active = this.pointers.get(e.pointerId);
    if (!active) {
      if (e.pointerType === 'mouse' && this.callbacks.onTileHover) {
        const hitTile = this.raycastTile(e.clientX, e.clientY);
        this.callbacks.onTileHover(hitTile);
      }
      return;
    }

    const dx = e.clientX - active.x;
    const dy = e.clientY - active.y;
    active.x = e.clientX;
    active.y = e.clientY;

    if (this.pointers.size === 1 && !this.wasPinching) {
      const totalDist = Math.hypot(e.clientX - active.startX, e.clientY - active.startY);
      if (totalDist > TAP_THRESHOLD_PX) {
        this.pointerMovedBeyondTap = true;
      }

      if (this.pointerMovedBeyondTap) {
        const sens = 0.0052 * Math.min(this.cameraDist / 5.0, 1.35);
        this.applyTrackballRotation(dx * sens, dy * sens);
        this.angularVel.set(dx * sens * 42, dy * sens * 42);
        this.callbacks.onCameraMove?.();
      }
    } else if (this.pointers.size === 2) {
      const dist = this.getPinchDistance();
      if (this.prevPinchDist > 0) {
        const delta = (this.prevPinchDist - dist) * 0.014;
        this.targetCameraDist = THREE.MathUtils.clamp(
          this.targetCameraDist + delta,
          MIN_CAMERA_DIST,
          MAX_CAMERA_DIST
        );
        this.callbacks.onCameraMove?.();
      }
      this.prevPinchDist = dist;
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const active = this.pointers.get(e.pointerId);
    if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    }
    this.pointers.delete(e.pointerId);

    if (
      active &&
      !this.wasPinching &&
      !this.pointerMovedBeyondTap &&
      this.pointers.size === 0 &&
      performance.now() - active.startTime < 480
    ) {
      const tileId = this.raycastTile(e.clientX, e.clientY);
      this.callbacks.onTileTap?.(tileId);
      if (tileId !== null && this.lastSnapshot?.tiles[tileId]?.biome) {
        this.callbacks.onPlacedTileTap?.(tileId);
      }
    }

    if (this.pointers.size === 0) {
      this.wasPinching = false;
      this.prevPinchDist = 0;
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.targetCameraDist = THREE.MathUtils.clamp(
      this.targetCameraDist + e.deltaY * 0.0028,
      MIN_CAMERA_DIST,
      MAX_CAMERA_DIST
    );
    this.callbacks.onCameraMove?.();
  };

  private readonly onWindowResize = (): void => {
    this.resize();
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('resize', this.onWindowResize);
  }

  private unbindEvents(): void {
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('resize', this.onWindowResize);
  }

  private getPinchDistance(): number {
    const arr = Array.from(this.pointers.values());
    if (arr.length < 2) return 0;
    return Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
  }

  private applyTrackballRotation(deltaYaw: number, deltaPitch: number): void {
    this.tmpQuatY.setFromAxisAngle(this.worldY, deltaYaw);
    this.tmpQuatX.setFromAxisAngle(this.worldX, deltaPitch);
    this.planetPivot.quaternion.premultiply(this.tmpQuatY);
    this.planetPivot.quaternion.premultiply(this.tmpQuatX);
    this.planetPivot.quaternion.normalize();
  }

  private raycastTile(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.tileMeshes.terrainMesh, false);
    if (hits.length === 0) return null;
    return this.tileMeshes.getTileIdFromFaceIndex(hits[0].faceIndex);
  }

  private computeDefaultCameraDist(aspect: number): number {
    const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const fitRadius = 2.08;
    const minAxis = Math.min(Math.max(aspect, 0.35), 1);
    return THREE.MathUtils.clamp(
      Math.max(4.8, fitRadius / (halfFovTan * minAxis)),
      MIN_CAMERA_DIST,
      MAX_CAMERA_DIST
    );
  }

  // --- Frame Update ---

  private renderFrame(): void {
    if (this.graphicsQuality === 'ultra') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private updateCameraPose(dt: number): void {
    const effectiveDist = Math.max(MIN_CAMERA_DIST * 0.85, this.cameraDist - this.cameraPunchOffset);

    // Smooth Macro Diorama Horizon-Tilt when zooming close (cameraDist < 5.8 -> 0..32 deg horizon look)
    const rawT = THREE.MathUtils.clamp(
      (MACRO_TILT_START_DIST - this.cameraDist) / (MACRO_TILT_START_DIST - MIN_CAMERA_DIST),
      0,
      1
    );
    const targetTilt = rawT * rawT * (3 - 2 * rawT);
    const prevTilt = this.macroTilt;
    this.macroTilt = THREE.MathUtils.lerp(this.macroTilt, targetTilt, Math.min(1, dt * 8.5));
    if (Math.abs(this.macroTilt) < 0.0004 && targetTilt === 0) {
      this.macroTilt = 0;
    }

    const tiltRad = this.macroTilt * MACRO_MAX_TILT_RAD;
    const sinTilt = Math.sin(tiltRad);
    const cosHalf = Math.cos(tiltRad * 0.5);

    this.camera.position.set(0, -sinTilt * effectiveDist * 0.38, cosHalf * effectiveDist);
    this.tmpLookTarget.set(
      0,
      sinTilt * PLANET_RADIUS * 0.82,
      sinTilt * PLANET_RADIUS * 0.25
    );
    this.camera.lookAt(this.tmpLookTarget);

    if (Math.abs(this.macroTilt - prevTilt) > 0.0005) {
      this.callbacks.onCameraMove?.();
    }
  }

  private updateCelestials(dt: number): number {
    if (this.autoTime) {
      this.timeOfDay = (this.timeOfDay + dt * 0.065) % 24;
    }

    const sunAngle = ((this.timeOfDay - 12) / 24) * Math.PI * 2;
    const sunX = Math.sin(sunAngle) * 0.85 + 0.28;
    const sunY = Math.cos(sunAngle) * 0.42 + 0.22;
    const sunZ = Math.cos(sunAngle) * 0.92;
    this.sunDir.set(sunX, sunY, sunZ).normalize();
    this.moonDir.copy(this.sunDir).negate().normalize();

    this.sunLight.position.copy(this.sunDir).multiplyScalar(14);
    this.sunMesh.position.copy(this.sunDir).multiplyScalar(13.5);
    this.sunCoronaMesh.position.copy(this.sunMesh.position);
    this.sunCoronaMesh.quaternion.copy(this.camera.quaternion);

    this.moonLight.position.copy(this.moonDir).multiplyScalar(10);
    this.moonMesh.position.copy(this.moonDir).multiplyScalar(5.2);

    const targetEclipse = this.activeWorldEventType === 'solar_eclipse' ? 1.0 : 0.0;
    this.eclipseBlend = THREE.MathUtils.lerp(
      this.eclipseBlend,
      targetEclipse,
      Math.min(1, dt * 2.4)
    );
    if (Math.abs(this.eclipseBlend - targetEclipse) < 0.002) {
      this.eclipseBlend = targetEclipse;
    }

    const facingSun = this.sunDir.z;
    const rawDayFactor = THREE.MathUtils.smoothstep(facingSun, -0.35, 0.35);
    const dayFactor = rawDayFactor * (1.0 - this.eclipseBlend * 0.78);
    const nightFactor = 1.0 - dayFactor;
    const sunsetFactor = Math.exp(-Math.pow((facingSun - 0.02) * 3.6, 2));

    // Rich coral-gold sunsets, luminous cobalt nights & dramatic violet-amber Solar Eclipse
    const sunCol = new THREE.Color('#fff6e5').lerp(new THREE.Color('#ff8748'), sunsetFactor * 0.88);
    if (this.eclipseBlend > 0.001) {
      sunCol.lerp(new THREE.Color('#b08cff'), this.eclipseBlend * 0.55);
    }
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity =
      (0.48 + dayFactor * 1.92 + sunsetFactor * 0.44) * (1.0 - this.eclipseBlend * 0.42);
    this.moonLight.color.set('#7eaaff').lerp(new THREE.Color('#b8a4ff'), nightFactor * 0.4 + this.eclipseBlend * 0.35);
    this.moonLight.intensity = 0.32 + nightFactor * 0.68 + this.eclipseBlend * 0.22;

    this.hemiLight.intensity = 0.46 + dayFactor * 0.46 + sunsetFactor * 0.1;
    this.hemiLight.color
      .set('#c4e3ff')
      .lerp(new THREE.Color('#ffbe98'), sunsetFactor * 0.45)
      .lerp(new THREE.Color('#3b5fa8'), nightFactor * 0.78);
    this.hemiLight.groundColor
      .set('#2a263e')
      .lerp(new THREE.Color('#523244'), sunsetFactor * 0.55)
      .lerp(new THREE.Color('#10172b'), nightFactor * 0.68);

    // Sync shader uniforms + dramatic Solar Eclipse corona rim boost
    (this.sunMesh.material as THREE.MeshBasicMaterial).color
      .copy(this.sunBaseColor)
      .lerp(this.sunEclipseColor, this.eclipseBlend);
    this.sunCoronaMesh.scale.setScalar(1.0 + this.eclipseBlend * 0.48);
    this.sunCoronaUniforms.uTime.value = this.elapsed;
    this.sunCoronaUniforms.uIntensity.value = 1.0 + this.eclipseBlend * 1.2;
    this.sunCoronaUniforms.uHaloColor.value
      .copy(sunCol)
      .lerp(new THREE.Color('#ff8c38'), 0.45)
      .lerp(new THREE.Color('#ffae42'), this.eclipseBlend * 0.65);
    this.starfieldUniforms.uTime.value = this.elapsed;
    this.nebulaUniforms.uTime.value = this.elapsed;

    this.tileMeshes.waterUniforms.uTime.value = this.elapsed;
    this.tileMeshes.waterUniforms.uSunDir.value.copy(this.sunDir);
    this.tileMeshes.waterUniforms.uMoonDir.value.copy(this.moonDir);
    this.tileMeshes.waterUniforms.uSunColor.value.copy(sunCol);
    this.tileMeshes.waterUniforms.uDayFactor.value = dayFactor;
    this.tileMeshes.updateTerrainLighting(this.sunDir, dayFactor, this.elapsed);

    this.atmosphereUniforms.uSunDir.value.copy(this.sunDir);
    this.innerAtmosphereUniforms.uSunDir.value.copy(this.sunDir);

    // Planetary Ring fade + lighting
    const targetRingOpacity = this.ringEnabled ? 1.0 : 0.0;
    const nextRingOpacity = THREE.MathUtils.lerp(
      this.ringUniforms.uOpacity.value,
      targetRingOpacity,
      Math.min(1, dt * 3.5)
    );
    this.ringUniforms.uOpacity.value = Math.abs(nextRingOpacity - targetRingOpacity) < 0.002 ? targetRingOpacity : nextRingOpacity;
    this.ringMesh.visible = this.ringUniforms.uOpacity.value > 0.004;
    if (this.ringMesh.visible) {
      this.ringUniforms.uTime.value = this.elapsed;
      this.ringUniforms.uSunDir.value.copy(this.sunDir);
      this.ringUniforms.uSunColor.value.copy(sunCol);
    }

    this.auroraUniforms.uTime.value = this.elapsed;
    this.auroraUniforms.uSunDir.value.copy(this.sunDir);
    const eclipseAurora = this.eclipseBlend * 0.42;
    const targetAurora = Math.min(
      1.0,
      Math.max(
        eclipseAurora,
        this.weatherMode === 'aurora'
          ? 1.0
          : this.auroraWonderUnlocked
            ? 0.92
            : this.observatoryAuroraBoost * (0.35 + nightFactor * 0.65)
      )
    );
    this.auroraUniforms.uIntensity.value = THREE.MathUtils.lerp(
      this.auroraUniforms.uIntensity.value,
      targetAurora,
      Math.min(1, dt * 3.0)
    );

    return nightFactor;
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.max(0, Math.min((now - this.lastFrameTime) / 1000, 0.05));
    this.lastFrameTime = now;
    this.elapsed += dt;

    // Smooth camera zoom + micro camera punch spring
    if (Math.abs(this.cameraDist - this.targetCameraDist) > 0.001) {
      this.cameraDist = THREE.MathUtils.lerp(
        this.cameraDist,
        this.targetCameraDist,
        Math.min(1, dt * 10)
      );
      this.callbacks.onCameraMove?.();
    }

    if (Math.abs(this.cameraPunchOffset) > 0.0005 || Math.abs(this.cameraPunchVel) > 0.001) {
      const acc = -72 * this.cameraPunchOffset - 12 * this.cameraPunchVel;
      this.cameraPunchVel += acc * dt;
      this.cameraPunchOffset += this.cameraPunchVel * dt;
      if (Math.abs(this.cameraPunchOffset) < 0.0005 && Math.abs(this.cameraPunchVel) < 0.001) {
        this.cameraPunchOffset = 0;
        this.cameraPunchVel = 0;
      }
    }
    this.updateCameraPose(dt);

    // Trackball inertia / focus slerp / gentle turntable
    if (this.focusTargetQuat) {
      this.planetPivot.quaternion.slerp(this.focusTargetQuat, Math.min(1, dt * 6.5));
      if (this.planetPivot.quaternion.angleTo(this.focusTargetQuat) < 0.01) {
        this.focusTargetQuat = null;
      }
      this.callbacks.onCameraMove?.();
    } else if (this.pointers.size === 0) {
      if (this.angularVel.lengthSq() > 1e-5) {
        this.applyTrackballRotation(this.angularVel.x * dt, this.angularVel.y * dt);
        const damping = Math.pow(0.91, dt * 60);
        this.angularVel.multiplyScalar(damping);
        this.callbacks.onCameraMove?.();
      } else if (this.autoRotate) {
        this.applyTrackballRotation(dt * 0.18, 0);
      }
    }

    // Subtle slow starfield & nebula drift
    this.starfield.rotation.y += dt * 0.004;
    this.nebulaMesh.rotation.y += dt * 0.0018;

    const nightFactor = this.updateCelestials(dt);
    this.tileMeshes.update(dt, this.elapsed);
    this.propBuilder.update(dt, this.elapsed, nightFactor);
    this.agentSystem.update(dt, this.elapsed, nightFactor, this.sunDir);
    this.vfxSystem.update(dt, this.elapsed);

    this.renderFrame();
  };
}
