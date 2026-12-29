import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import type {
  BiomeType,
  PlanetEvent,
  PlanetSnapshot,
  WeatherMode,
} from '../sim/types';
import { AgentSystem } from './agents';
import { PropBuilder } from './propBuilder';
import {
  createAtmosphereMaterial,
  createAuroraGeometry,
  createAuroraMaterial,
  type AtmosphereUniforms,
  type AuroraUniforms,
} from './shaders/atmosphereShader';
import { PLANET_RADIUS, TileMeshSystem, getTileSurfaceHeight } from './tileMeshes';

export type TimePreset = 'auto' | 'day' | 'sunset' | 'night';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface PlanetSceneCallbacks {
  onTileTap?: (tileId: number | null) => void;
  onTileHover?: (tileId: number | null) => void;
  onRainOverTile?: (tileId: number) => void;
  onCameraMove?: () => void;
}

const MIN_CAMERA_DIST = 3.2;
const MAX_CAMERA_DIST = 16.5;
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

  private readonly planetPivot = new THREE.Group();
  private readonly tileMeshes: TileMeshSystem;
  private readonly propBuilder: PropBuilder;
  private readonly agentSystem: AgentSystem;

  private readonly atmosphereUniforms: AtmosphereUniforms;
  private readonly auroraUniforms: AuroraUniforms;
  private readonly atmosphereMesh: THREE.Mesh;
  private readonly auroraMesh: THREE.Mesh;
  private readonly starfield: THREE.Points;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly moonLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunMesh: THREE.Mesh;
  private readonly moonMesh: THREE.Mesh;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  // Camera & trackball state
  private cameraDist: number;
  private targetCameraDist: number;
  private readonly angularVel = new THREE.Vector2(0, 0); // yaw, pitch rad/s
  private focusTargetQuat: THREE.Quaternion | null = null;
  private autoRotate = false;

  // Pointer tracking for 1-finger trackball + 2-finger pinch + 8px tap threshold
  private readonly pointers = new Map<number, ActivePointer>();
  private pointerMovedBeyondTap = false;
  private wasPinching = false;
  private prevPinchDist = 0;

  // Day/Night & Weather state
  private timeOfDay = 10.5; // 0..24 solar hours
  private autoTime = true;
  private timePreset: TimePreset = 'auto';
  private weatherMode: WeatherMode = 'auto';
  private auroraWonderUnlocked = false;
  private observatoryAuroraBoost = 0;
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

    // 1. Renderer — OLED #000000, pixelRatio capped at 2 for iPhone 14 Pro Max 60fps
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // 2. Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 140);
    // Scale default distance for narrow portrait aspects (e.g. 430x932) so planet + atmosphere fit cleanly
    this.cameraDist = this.computeDefaultCameraDist(aspect);
    this.targetCameraDist = this.cameraDist;
    this.camera.position.set(0, 0, this.cameraDist);
    this.camera.lookAt(0, 0, 0);

    // 3. OLED Starfield (1 draw call)
    this.starfield = this.createStarfield();
    this.scene.add(this.starfield);

    // 4. Lighting + Orbital Sun & Moon (2 draw calls)
    this.hemiLight = new THREE.HemisphereLight('#b5dcff', '#2b2540', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d6', 2.2);
    this.scene.add(this.sunLight);

    this.moonLight = new THREE.DirectionalLight('#8bb5ff', 0.55);
    this.scene.add(this.moonLight);

    const sunGeo = new THREE.IcosahedronGeometry(0.4, 2);
    const sunMat = new THREE.MeshBasicMaterial({ color: '#ffe8a8' });
    this.sunMesh = new THREE.Mesh(sunGeo, sunMat);
    this.scene.add(this.sunMesh);

    const moonGeo = new THREE.IcosahedronGeometry(0.18, 2);
    const moonMat = new THREE.MeshStandardMaterial({
      color: '#dce8ff',
      emissive: '#6e8ec9',
      emissiveIntensity: 0.45,
      roughness: 0.85,
      flatShading: true,
    });
    this.moonMesh = new THREE.Mesh(moonGeo, moonMat);
    this.scene.add(this.moonMesh);

    // 5. Planet Pivot + Subsystems
    this.planetPivot.name = 'PlanetPivot';
    // Gentle initial tilt so the north pole and equator are both visible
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

    // 6. Atmosphere Rim Glow + Polar Aurora Borealis (2 draw calls)
    const atmoGeo = new THREE.SphereGeometry(PLANET_RADIUS * 1.16, 36, 24);
    const atmo = createAtmosphereMaterial();
    this.atmosphereUniforms = atmo.uniforms;
    this.atmosphereMesh = new THREE.Mesh(atmoGeo, atmo.material);
    this.scene.add(this.atmosphereMesh);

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

  private createStarfield(): THREE.Points {
    const count = 900;
    const rng = mulberry32(202604);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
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

      const tintRoll = rng();
      if (tintRoll < 0.2) c.set('#bfd8ff');
      else if (tintRoll < 0.36) c.set('#ffe5bc');
      else c.set('#ffffff');

      const brightness = 0.45 + rng() * 0.55;
      colors[i * 3] = c.r * brightness;
      colors[i * 3 + 1] = c.g * brightness;
      colors[i * 3 + 2] = c.b * brightness;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      sizeAttenuation: true,
      depthWrite: false,
    });

    return new THREE.Points(geo, mat);
  }

  // --- Public API ---

  public syncSnapshot(snapshot: PlanetSnapshot): void {
    this.lastSnapshot = snapshot;
    this.tileMeshes.syncTiles(snapshot.tiles, snapshot.wishes);
    this.propBuilder.syncWorld(snapshot.tiles, snapshot.wishes ? snapshot.wonders : []);
    this.agentSystem.syncWorld(snapshot.tiles, snapshot.wonders);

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
      if (snapshot.lastEvent.type === 'tile_placed') {
        const evolvedIds = snapshot.lastEvent.evolutions.map((e) => e.tileId);
        this.tileMeshes.triggerPlacementBounce(snapshot.lastEvent.tileId, evolvedIds);
      } else if (snapshot.lastEvent.type === 'wish_completed') {
        this.agentSystem.triggerWishCelebration(snapshot.lastEvent.wish.tileId);
      }
    }
  }

  public setPreview(tileId: number | null, biome: BiomeType | null, valid = true): void {
    this.tileMeshes.setPreview(tileId, biome, valid);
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
    this.propBuilder.setWindFactor(mode === 'rain' ? 1.85 : mode === 'clear' ? 0.75 : 1.0);
  }

  public getWeatherMode(): WeatherMode {
    return this.weatherMode;
  }

  public focusTile(tileId: number): void {
    const cell = PLANET_GRID[tileId];
    if (!cell) return;

    const tileNormal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z).normalize();
    const desiredDir = new THREE.Vector3(0, 0.1, 1).normalize();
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
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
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

    this.atmosphereMesh.geometry.dispose();
    (this.atmosphereMesh.material as THREE.Material).dispose();
    this.auroraMesh.geometry.dispose();
    (this.auroraMesh.material as THREE.Material).dispose();
    this.starfield.geometry.dispose();
    (this.starfield.material as THREE.Material).dispose();
    this.sunMesh.geometry.dispose();
    (this.sunMesh.material as THREE.Material).dispose();
    this.moonMesh.geometry.dispose();
    (this.moonMesh.material as THREE.Material).dispose();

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
      // Desktop hover raycast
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

  private updateCelestials(dt: number): number {
    if (this.autoTime) {
      // Gentle orbital cycle: ~1.1 solar hours per minute (full day-night in ~21 minutes, subtle and cozy)
      this.timeOfDay = (this.timeOfDay + dt * 0.065) % 24;
    }

    // Map 12:00 noon -> sun in front-upper-right toward camera (+Z), 0:00 midnight -> sun behind planet (-Z)
    const sunAngle = ((this.timeOfDay - 12) / 24) * Math.PI * 2;
    const sunX = Math.sin(sunAngle) * 0.85 + 0.28;
    const sunY = Math.cos(sunAngle) * 0.42 + 0.22;
    const sunZ = Math.cos(sunAngle) * 0.92;
    this.sunDir.set(sunX, sunY, sunZ).normalize();
    this.moonDir.copy(this.sunDir).negate().normalize();

    this.sunLight.position.copy(this.sunDir).multiplyScalar(14);
    this.sunMesh.position.copy(this.sunDir).multiplyScalar(13.5);

    this.moonLight.position.copy(this.moonDir).multiplyScalar(10);
    this.moonMesh.position.copy(this.moonDir).multiplyScalar(5.2);

    // Day/night factor relative to camera-facing hemisphere (+Z)
    const facingSun = this.sunDir.z; // +1 at noon, -1 at midnight
    const dayFactor = THREE.MathUtils.smoothstep(facingSun, -0.35, 0.35);
    const nightFactor = 1.0 - dayFactor;
    const sunsetFactor = Math.exp(-Math.pow((facingSun - 0.02) * 3.8, 2));

    // Warm golden sunset light tint
    const sunCol = new THREE.Color('#fff5e0').lerp(new THREE.Color('#ff9659'), sunsetFactor * 0.82);
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = 0.55 + dayFactor * 1.85 + sunsetFactor * 0.35;
    this.moonLight.intensity = 0.28 + nightFactor * 0.58;

    this.hemiLight.intensity = 0.48 + dayFactor * 0.45;
    this.hemiLight.color.set('#b7ddff').lerp(new THREE.Color('#4a66a8'), nightFactor * 0.72);
    this.hemiLight.groundColor.set('#2b263d').lerp(new THREE.Color('#141a2e'), nightFactor * 0.6);

    // Sync shader uniforms
    this.tileMeshes.waterUniforms.uTime.value = this.elapsed;
    this.tileMeshes.waterUniforms.uSunDir.value.copy(this.sunDir);
    this.tileMeshes.waterUniforms.uMoonDir.value.copy(this.moonDir);
    this.tileMeshes.waterUniforms.uSunColor.value.copy(sunCol);
    this.tileMeshes.waterUniforms.uDayFactor.value = dayFactor;

    this.atmosphereUniforms.uSunDir.value.copy(this.sunDir);

    this.auroraUniforms.uTime.value = this.elapsed;
    this.auroraUniforms.uSunDir.value.copy(this.sunDir);
    const targetAurora =
      this.weatherMode === 'aurora'
        ? 1.0
        : this.auroraWonderUnlocked
          ? 0.92
          : this.observatoryAuroraBoost * (0.35 + nightFactor * 0.65);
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

    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.elapsed += dt;

    // Smooth camera zoom
    if (Math.abs(this.cameraDist - this.targetCameraDist) > 0.001) {
      this.cameraDist = THREE.MathUtils.lerp(
        this.cameraDist,
        this.targetCameraDist,
        Math.min(1, dt * 10)
      );
      this.camera.position.z = this.cameraDist;
    }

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

    // Subtle slow starfield drift
    this.starfield.rotation.y += dt * 0.004;

    const nightFactor = this.updateCelestials(dt);
    this.tileMeshes.update(dt, this.elapsed);
    this.propBuilder.update(dt, this.elapsed, nightFactor);
    this.agentSystem.update(dt, this.elapsed, nightFactor);

    this.renderer.render(this.scene, this.camera);
  };
}
