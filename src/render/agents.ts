import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import { findNearestTile, findTilePath, slerpVec3, tradeWindDirection } from '../math/spherical';
import type {
  EraWonder,
  PlanetBlessing,
  TileCell,
  TileState,
  Vec3,
  WeatherMode,
} from '../sim/types';
import { OCEAN_WATER_HEIGHT, PLANET_RADIUS, getTileSurfaceHeight } from './tileMeshes';

interface CloudAgent {
  dir: THREE.Vector3;
  altitude: number;
  speed: number;
  scale: number;
  moisture: number;
  isRaining: boolean;
  rainCooldown: number;
  puffOffsets: [number, number, number, number][]; // u, v, h, scale
}

interface RaincallerStorm {
  dir: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface BirdAgent {
  dir: THREE.Vector3;
  vel: THREE.Vector3;
  homeTileId: number;
  altitude: number;
  phase: number;
  migrateTimer: number;
}

interface SailboatAgent {
  path: number[];
  segIndex: number;
  segT: number;
  speed: number;
  dir: THREE.Vector3;
  heading: THREE.Vector3;
  wakeTimer: number;
  color: string;
}

interface BalloonAgent {
  dir: THREE.Vector3;
  altitude: number;
  speed: number;
  phase: number;
  color: string;
}

interface SmokeParticle {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface EmberParticle {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  color: THREE.Color;
}

interface LeapingDolphin {
  originDir: THREE.Vector3;
  tangentDir: THREE.Vector3;
  age: number;
  maxAge: number;
  arcLength: number;
  arcHeight: number;
  scale: number;
  color: THREE.Color;
  splashedEnd: boolean;
}

interface RippleEffect {
  dir: THREE.Vector3;
  age: number;
  maxAge: number;
  maxScale: number;
  radius: number;
}

interface FireflyAgent {
  originDir: THREE.Vector3;
  altitude: number;
  phase: number;
  speed: number;
  burst: boolean;
  age: number;
  maxAge: number;
  vel: THREE.Vector3;
}

function createSailboatGeometry(): THREE.BufferGeometry {
  // ~1.55x bigger, crisper storybook sailboat
  const hull = new THREE.BoxGeometry(0.028, 0.015, 0.068);
  hull.translate(0, 0.0075, 0);
  const sail = new THREE.ConeGeometry(0.025, 0.066, 3);
  sail.translate(0, 0.044, 0.003);

  const g1 = hull.toNonIndexed();
  const g2 = sail.toNonIndexed();
  hull.dispose();
  sail.dispose();

  const count = g1.attributes.position.count + g2.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const norm = new Float32Array(count * 3);

  pos.set(g1.attributes.position.array as Float32Array, 0);
  pos.set(g2.attributes.position.array as Float32Array, g1.attributes.position.count * 3);
  norm.set(g1.attributes.normal.array as Float32Array, 0);
  norm.set(g2.attributes.normal.array as Float32Array, g1.attributes.normal.count * 3);

  g1.dispose();
  g2.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

function createBirdGeometry(): THREE.BufferGeometry {
  // ~1.5x bigger crisp low-poly V-wing silhouette facing +Z
  const positions = new Float32Array([
    // Left wing
    0, 0, 0.022,
    -0.036, 0.011, -0.009,
    0, 0, -0.015,
    // Right wing
    0, 0, 0.022,
    0, 0, -0.015,
    0.036, 0.011, -0.009,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function createBalloonGeometry(): THREE.BufferGeometry {
  // ~1.45x bigger storybook hot air balloon
  const env = new THREE.SphereGeometry(0.042, 8, 6);
  env.scale(0.92, 1.16, 0.92);
  env.translate(0, 0.064, 0);
  const basket = new THREE.BoxGeometry(0.018, 0.015, 0.018);
  basket.translate(0, 0.0075, 0);

  const g1 = env.toNonIndexed();
  const g2 = basket.toNonIndexed();
  env.dispose();
  basket.dispose();

  const count = g1.attributes.position.count + g2.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const norm = new Float32Array(count * 3);
  pos.set(g1.attributes.position.array as Float32Array, 0);
  pos.set(g2.attributes.position.array as Float32Array, g1.attributes.position.count * 3);
  norm.set(g1.attributes.normal.array as Float32Array, 0);
  norm.set(g2.attributes.normal.array as Float32Array, g1.attributes.normal.count * 3);

  g1.dispose();
  g2.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

function createDolphinGeometry(): THREE.BufferGeometry {
  // Sleek low-poly leaping dolphin/whale silhouette facing +Z
  const body = new THREE.ConeGeometry(0.015, 0.062, 5);
  body.rotateX(Math.PI / 2);
  const tail = new THREE.ConeGeometry(0.016, 0.022, 3);
  tail.rotateX(-Math.PI / 2);
  tail.scale(1.4, 0.4, 1.0);
  tail.translate(0, 0, -0.032);

  const g1 = body.toNonIndexed();
  const g2 = tail.toNonIndexed();
  body.dispose();
  tail.dispose();

  const count = g1.attributes.position.count + g2.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const norm = new Float32Array(count * 3);
  pos.set(g1.attributes.position.array as Float32Array, 0);
  pos.set(g2.attributes.position.array as Float32Array, g1.attributes.position.count * 3);
  norm.set(g1.attributes.normal.array as Float32Array, 0);
  norm.set(g2.attributes.normal.array as Float32Array, g1.attributes.normal.count * 3);

  g1.dispose();
  g2.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

export class AgentSystem {
  public readonly group = new THREE.Group();

  private readonly cells: readonly TileCell[] = PLANET_GRID;
  private tiles: readonly TileState[] = [];
  private weatherMode: WeatherMode = 'auto';
  private onRainOverTile?: (tileId: number) => void;

  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly rainMesh: THREE.InstancedMesh;
  private readonly birdMesh: THREE.InstancedMesh;
  private readonly boatMesh: THREE.InstancedMesh;
  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly balloonMesh: THREE.InstancedMesh;
  private readonly balloonMat: THREE.MeshStandardMaterial;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly fireflyMesh: THREE.InstancedMesh;
  private readonly emberMesh: THREE.InstancedMesh;
  private readonly dolphinMesh: THREE.InstancedMesh;

  private clouds: CloudAgent[] = [];
  private storms: RaincallerStorm[] = [];
  private birds: BirdAgent[] = [];
  private boats: SailboatAgent[] = [];
  private balloons: BalloonAgent[] = [];
  private smoke: SmokeParticle[] = [];
  private embers: EmberParticle[] = [];
  private dolphins: LeapingDolphin[] = [];
  private ripples: RippleEffect[] = [];
  private fireflies: FireflyAgent[] = [];

  private villageTileIds: number[] = [];
  private canopyTileIds: number[] = [];
  private harborTileIds: number[] = [];
  private deepReefTileIds: number[] = [];
  private coralSanctuaryTileIds: number[] = [];
  private volcanoTileIds: number[] = [];
  private meadowTileIds: number[] = [];

  private smokeSpawnTimer = 0;
  private emberSpawnTimer = 0;
  private whaleTimer = 0;
  private dolphinTimer = 0;
  private birdWonderUnlocked = false;
  private balloonWonderUnlocked = false;
  private forestHeartActive = false;

  // Scratch objects
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();

  constructor(onRainOverTile?: (tileId: number) => void) {
    this.group.name = 'PlanetAgents';
    this.onRainOverTile = onRainOverTile;

    // 1. Clouds (fluffy instanced puff clusters + Raincaller storm clouds)
    const puffGeo = new THREE.DodecahedronGeometry(0.056, 0);
    const puffMat = new THREE.MeshStandardMaterial({
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
      transparent: true,
      opacity: 0.88,
    });
    this.cloudMesh = this.makeInstanced(puffGeo, puffMat, 128);

    // 2. Rain streaks
    const rainGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.095, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#a4e0ff',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.rainMesh = this.makeInstanced(rainGeo, rainMat, 180);

    // 3. Flapping Bird Flocks (supports doubled flocks with forest_heart blessing)
    const birdGeo = createBirdGeometry();
    const birdMat = new THREE.MeshStandardMaterial({
      color: '#fffcf5',
      emissive: '#fff4d6',
      emissiveIntensity: 0.2,
      roughness: 0.55,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    this.birdMesh = this.makeInstanced(birdGeo, birdMat, 64);

    // 4. Pathfinding Sailboats (with colored sails!)
    const boatGeo = createSailboatGeometry();
    const boatMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.55,
      flatShading: true,
    });
    this.boatMesh = this.makeInstanced(boatGeo, boatMat, 16);

    // 5. Sailboat Wake Rings & Deep-Ocean Whale / Dolphin Ripples
    const rippleGeo = new THREE.RingGeometry(0.018, 0.029, 14);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: '#e8faff',
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rippleMesh = this.makeInstanced(rippleGeo, rippleMat, 80);

    // 6. Hot Air Balloons (with warm night burner glow)
    const balloonGeo = createBalloonGeometry();
    this.balloonMat = new THREE.MeshStandardMaterial({
      roughness: 0.62,
      emissive: '#ff9e44',
      emissiveIntensity: 0.12,
      flatShading: true,
    });
    this.balloonMesh = this.makeInstanced(balloonGeo, this.balloonMat, 12);

    // 7. Chimney Smoke Wisps
    const smokeGeo = new THREE.DodecahedronGeometry(0.014, 0);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: '#e5e9f0',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.smokeMesh = this.makeInstanced(smokeGeo, smokeMat, 64);

    // 8. Night Fireflies & Wish Celebration Sparkles
    const fireflyGeo = new THREE.OctahedronGeometry(0.012, 0);
    const fireflyMat = new THREE.MeshBasicMaterial({
      color: '#ffe878',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflyMesh = this.makeInstanced(fireflyGeo, fireflyMat, 120);

    // 9. Volcano Rising Ember Sparks
    const emberGeo = new THREE.OctahedronGeometry(0.013, 0);
    const emberMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberMesh = this.makeInstanced(emberGeo, emberMat, 96);

    // 10. Coral Sanctuary Leaping Dolphins & Whales
    const dolphinGeo = createDolphinGeometry();
    const dolphinMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.35,
      metalness: 0.15,
      flatShading: true,
    });
    this.dolphinMesh = this.makeInstanced(dolphinGeo, dolphinMat, 24);

    this.cloudMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.balloonMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.boatMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.emberMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.dolphinMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.initClouds();
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  private initClouds(): void {
    const rng = mulberry32(4207);
    this.clouds = [];
    for (let i = 0; i < 12; i++) {
      const theta = rng() * Math.PI * 2;
      const y = (rng() - 0.5) * 1.6;
      const r = Math.sqrt(Math.max(0.05, 1 - y * y));
      const dir = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r).normalize();

      const puffs: [number, number, number, number][] = [
        [0, 0, 0.01, 1.05],
        [0.048, 0.012, -0.005, 0.8],
        [-0.044, -0.01, -0.005, 0.78],
        [0.012, 0.036, 0.0, 0.7],
      ];

      this.clouds.push({
        dir,
        altitude: PLANET_RADIUS + 0.36 + rng() * 0.09,
        speed: 0.085 + rng() * 0.055,
        scale: 0.78 + rng() * 0.45,
        moisture: 0.4 + rng() * 0.4,
        isRaining: false,
        rainCooldown: 0,
        puffOffsets: puffs,
      });
    }
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.weatherMode = mode;
  }

  public syncWorld(
    tiles: readonly TileState[],
    wonders: readonly EraWonder[],
    blessings: readonly PlanetBlessing[] = []
  ): void {
    this.tiles = tiles;
    this.birdWonderUnlocked = wonders.some((w) => w.id === 'bird_flocks' && w.unlocked);
    this.balloonWonderUnlocked = wonders.some((w) => w.id === 'hot_air_balloons' && w.unlocked);
    this.forestHeartActive = blessings.some((b) => b.id === 'forest_heart');

    this.villageTileIds = [];
    this.canopyTileIds = [];
    this.harborTileIds = [];
    this.deepReefTileIds = [];
    this.coralSanctuaryTileIds = [];
    this.volcanoTileIds = [];
    this.meadowTileIds = [];

    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t.biome === 'village') {
        this.villageTileIds.push(i);
        if (t.evolution === 'harbor') this.harborTileIds.push(i);
      } else if (t.biome === 'forest' && t.evolution === 'ancient_canopy') {
        this.canopyTileIds.push(i);
      } else if (t.biome === 'ocean' && t.evolution === 'deep_reef') {
        this.deepReefTileIds.push(i);
      } else if (t.biome === 'sanctuary' && t.evolution === 'coral_sanctuary') {
        this.coralSanctuaryTileIds.push(i);
      } else if (t.biome === 'volcano' && t.evolution !== 'caldera_lagoon') {
        this.volcanoTileIds.push(i);
      } else if (t.biome === 'meadow') {
        this.meadowTileIds.push(i);
      }
    }

    this.reconcileBirds();
    this.reconcileBoats();
    this.reconcileBalloons();
    this.reconcileAmbientFireflies();
  }

  /**
   * Summons a dramatic Raincaller storm cloud + intense rain burst directly over a tile!
   */
  public triggerRaincallerStorm(tileId: number): void {
    const cell = this.cells[tileId];
    if (!cell) return;
    if (this.storms.length >= 4) this.storms.shift();
    this.storms.push({
      dir: new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z).normalize(),
      age: 0,
      maxAge: 4.2,
    });
  }

  /**
   * Releases a celebratory burst of golden fireflies over a tile (e.g. World Wish completed).
   */
  public triggerWishCelebration(tileId: number): void {
    const cell = this.cells[tileId];
    if (!cell) return;
    const rng = mulberry32(tileId * 77 + Math.floor(performance.now()));
    const normal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z);
    const u = new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z);
    const v = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z);

    for (let i = 0; i < 24; i++) {
      const angle = rng() * Math.PI * 2;
      const spread = 0.08 + rng() * 0.24;
      const vel = new THREE.Vector3()
        .addScaledVector(u, Math.cos(angle) * spread)
        .addScaledVector(v, Math.sin(angle) * spread)
        .addScaledVector(normal, 0.16 + rng() * 0.26);

      this.fireflies.push({
        originDir: normal.clone(),
        altitude: PLANET_RADIUS + 0.09,
        phase: rng() * Math.PI * 2,
        speed: 1.5 + rng(),
        burst: true,
        age: 0,
        maxAge: 1.6 + rng() * 0.9,
        vel,
      });
    }
  }

  private reconcileBirds(): void {
    const baseCount =
      this.canopyTileIds.length > 0
        ? Math.min(28, this.canopyTileIds.length * 4 + (this.birdWonderUnlocked ? 10 : 0))
        : this.birdWonderUnlocked
          ? 12
          : 0;

    // Double bird flocks when the Forest Heart blessing is active!
    const targetCount = Math.min(60, this.forestHeartActive ? baseCount * 2 : baseCount);

    while (this.birds.length > targetCount) this.birds.pop();

    const rng = mulberry32(this.birds.length * 313 + 91);
    while (this.birds.length < targetCount) {
      const homeTileId =
        this.canopyTileIds.length > 0
          ? this.canopyTileIds[this.birds.length % this.canopyTileIds.length]
          : Math.floor(rng() * this.cells.length);
      const cell = this.cells[homeTileId];
      const dir = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z)
        .addScaledVector(
          new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z),
          (rng() - 0.5) * 0.2
        )
        .normalize();
      const vel = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z)
        .multiplyScalar(0.24)
        .normalize();

      this.birds.push({
        dir,
        vel,
        homeTileId,
        altitude: PLANET_RADIUS + 0.2 + rng() * 0.08,
        phase: rng() * Math.PI * 2,
        migrateTimer: 6 + rng() * 10,
      });
    }
  }

  private reconcileBoats(): void {
    const targetCount = Math.min(10, this.harborTileIds.length * 2);
    while (this.boats.length > targetCount) this.boats.pop();
    const sailPalette = ['#fffaf0', '#ff8570', '#ffd166', '#72efdd', '#9cb4ff'];

    while (this.boats.length < targetCount) {
      const harborA = this.harborTileIds[this.boats.length % this.harborTileIds.length];
      const path = this.computeBoatRoute(harborA);
      if (!path || path.length < 2) break;

      const startCell = this.cells[path[0]];
      const nextCell = this.cells[path[1]];
      const dir = new THREE.Vector3(startCell.center.x, startCell.center.y, startCell.center.z);
      const heading = new THREE.Vector3(
        nextCell.center.x - startCell.center.x,
        nextCell.center.y - startCell.center.y,
        nextCell.center.z - startCell.center.z
      ).normalize();

      this.boats.push({
        path,
        segIndex: 0,
        segT: Math.random() * 0.5,
        speed: 0.42 + Math.random() * 0.18,
        dir,
        heading,
        wakeTimer: 0,
        color: sailPalette[this.boats.length % sailPalette.length],
      });
    }
  }

  private computeBoatRoute(startHarborId: number): number[] | null {
    const isOcean = (id: number) => this.tiles[id]?.biome === 'ocean';

    if (this.harborTileIds.length >= 2) {
      const candidates = this.harborTileIds.filter((id) => id !== startHarborId);
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      const route = findTilePath(this.cells, startHarborId, target, isOcean);
      if (route && route.length >= 2) {
        const oceanOnly = route.filter((id) => isOcean(id));
        if (oceanOnly.length >= 2) {
          return [...oceanOnly, ...oceanOnly.slice(0, -1).reverse()];
        }
        return [...route, ...route.slice(0, -1).reverse()];
      }
    }

    const adjacentOceans = this.cells[startHarborId].neighbors.filter((id) => isOcean(id));
    if (adjacentOceans.length === 0) return null;
    const first = adjacentOceans[0];
    const loop = [first];
    const secondRing = this.cells[first].neighbors.filter(
      (id) => isOcean(id) && id !== first
    );
    if (secondRing.length > 0) {
      loop.push(secondRing[0]);
      if (secondRing.length > 1) loop.push(secondRing[1]);
    } else if (adjacentOceans.length > 1) {
      loop.push(adjacentOceans[1]);
    } else {
      loop.push(startHarborId);
    }
    return loop;
  }

  private reconcileBalloons(): void {
    const targetCount = this.balloonWonderUnlocked
      ? Math.min(8, Math.max(2, this.villageTileIds.length))
      : this.villageTileIds.length >= 4
        ? 2
        : 0;

    while (this.balloons.length > targetCount) this.balloons.pop();
    const palette = ['#ff6b6b', '#ffd166', '#4ecdc4', '#a78bfa', '#f97316', '#ec4899'];

    while (this.balloons.length < targetCount) {
      const idx = this.balloons.length;
      const vId =
        this.villageTileIds.length > 0
          ? this.villageTileIds[idx % this.villageTileIds.length]
          : idx * 7;
      const cell = this.cells[vId % this.cells.length];
      this.balloons.push({
        dir: new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z),
        altitude: PLANET_RADIUS + 0.28 + (idx % 3) * 0.045,
        speed: 0.045 + (idx % 4) * 0.012,
        phase: idx * 1.4,
        color: palette[idx % palette.length],
      });
    }
  }

  private reconcileAmbientFireflies(): void {
    const bursts = this.fireflies.filter((f) => f.burst);
    const sources = [...this.meadowTileIds, ...this.canopyTileIds];
    const maxAmbient = Math.min(45, sources.length * 2);
    const rng = mulberry32(sources.length * 521 + 19);

    const ambient: FireflyAgent[] = [];
    for (let i = 0; i < maxAmbient; i++) {
      const tileId = sources[i % sources.length];
      const cell = this.cells[tileId];
      const dir = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z)
        .addScaledVector(
          new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z),
          (rng() - 0.5) * 0.14
        )
        .addScaledVector(
          new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z),
          (rng() - 0.5) * 0.14
        )
        .normalize();

      ambient.push({
        originDir: dir,
        altitude: PLANET_RADIUS + 0.085 + rng() * 0.05,
        phase: rng() * Math.PI * 2,
        speed: 0.9 + rng() * 0.9,
        burst: false,
        age: 0,
        maxAge: 999,
        vel: new THREE.Vector3(),
      });
    }

    this.fireflies = [...ambient, ...bursts];
  }

  public update(dt: number, elapsed: number, nightFactor: number): void {
    const clampedDt = Math.min(dt, 0.05);

    this.balloonMat.emissiveIntensity = 0.08 + nightFactor * 0.55;

    this.updateCloudsAndRain(clampedDt, elapsed);
    this.updateBirds(clampedDt, elapsed);
    this.updateBoats(clampedDt);
    this.updateRipplesAndWhales(clampedDt);
    this.updateDolphins(clampedDt);
    this.updateBalloons(clampedDt, elapsed);
    this.updateChimneySmoke(clampedDt);
    this.updateVolcanoEmbers(clampedDt, nightFactor);
    this.updateFireflies(clampedDt, elapsed, nightFactor);
  }

  private updateCloudsAndRain(dt: number, elapsed: number): void {
    let puffIdx = 0;
    let rainIdx = 0;
    const forceRain = this.weatherMode === 'rain';
    const forceClear = this.weatherMode === 'clear';

    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const windVec: Vec3 = tradeWindDirection({ x: c.dir.x, y: c.dir.y, z: c.dir.z });
      const speedMult = forceRain ? 1.5 : 1.0;

      c.dir.x += windVec.x * c.speed * speedMult * dt;
      c.dir.y += windVec.y * c.speed * speedMult * dt;
      c.dir.z += windVec.z * c.speed * speedMult * dt;
      c.dir.normalize();

      const tileId = findNearestTile(this.cells, { x: c.dir.x, y: c.dir.y, z: c.dir.z });
      const tile = this.tiles[tileId];
      if (tile?.biome === 'ocean') {
        c.moisture = Math.min(1.0, c.moisture + dt * 0.25);
      }

      const overMountain = tile?.biome === 'mountain';
      c.isRaining = !forceClear && (forceRain || (overMountain && c.moisture > 0.35));

      if (c.isRaining) {
        c.moisture = Math.max(0.15, c.moisture - dt * 0.14);
        c.rainCooldown -= dt;
        if (c.rainCooldown <= 0 && this.onRainOverTile && tile?.biome) {
          this.onRainOverTile(tileId);
          c.rainCooldown = 0.65;
        }
      }

      const ref = Math.abs(c.dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : this.up;
      this.tmpRight.crossVectors(ref, c.dir).normalize();
      this.tmpFwd.crossVectors(c.dir, this.tmpRight).normalize();
      this.tmpQuat.setFromUnitVectors(this.up, c.dir);

      const tint = c.isRaining ? '#98a6b8' : '#f7f9fc';
      const cloudScale = c.scale * (0.85 + c.moisture * 0.35) * (forceClear ? 0.55 : 1.0);

      for (let p = 0; p < c.puffOffsets.length; p++) {
        if (puffIdx >= this.cloudMesh.instanceMatrix.count) break;
        const [u, v, h, ps] = c.puffOffsets[p];
        const r = c.altitude + h;
        this.tmpPos
          .copy(c.dir)
          .multiplyScalar(r)
          .addScaledVector(this.tmpRight, u * cloudScale)
          .addScaledVector(this.tmpFwd, v * cloudScale);
        this.tmpScale.set(ps * cloudScale, ps * cloudScale * 0.62, ps * cloudScale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.cloudMesh.setMatrixAt(puffIdx, this.tmpMat);
        this.tmpColor.set(tint);
        this.cloudMesh.setColorAt(puffIdx, this.tmpColor);
        puffIdx++;
      }

      if (c.isRaining) {
        const streakCount = forceRain ? 8 : 5;
        for (let s = 0; s < streakCount; s++) {
          if (rainIdx >= this.rainMesh.instanceMatrix.count) break;
          const phase = (elapsed * 3.4 + i * 0.37 + s * 0.21) % 1.0;
          const r = c.altitude - 0.04 - phase * 0.25;
          const ang = s * 2.1 + i;
          const spread = 0.045 * cloudScale;
          this.tmpPos
            .copy(c.dir)
            .multiplyScalar(r)
            .addScaledVector(this.tmpRight, Math.cos(ang) * spread)
            .addScaledVector(this.tmpFwd, Math.sin(ang) * spread);
          this.tmpScale.set(1, 0.75 + phase * 0.4, 1);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.rainMesh.setMatrixAt(rainIdx, this.tmpMat);
          rainIdx++;
        }
      }
    }

    // Active Raincaller Storm Clouds + dramatic rain bursts
    let stormWrite = 0;
    const stormPuffs: [number, number, number, number][] = [
      [0, 0, 0.02, 1.55],
      [0.075, 0.02, 0.0, 1.2],
      [-0.07, -0.025, 0.0, 1.15],
      [0.02, 0.068, -0.005, 1.05],
      [-0.03, -0.065, -0.005, 1.05],
    ];

    for (let i = 0; i < this.storms.length; i++) {
      const st = this.storms[i];
      st.age += dt;
      if (st.age >= st.maxAge) continue;

      const t = st.age / st.maxAge;
      const env = Math.min(1, t * 4.5) * Math.min(1, (1 - t) * 3.5);
      const altitude = PLANET_RADIUS + 0.36;

      const ref = Math.abs(st.dir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : this.up;
      this.tmpRight.crossVectors(ref, st.dir).normalize();
      this.tmpFwd.crossVectors(st.dir, this.tmpRight).normalize();
      this.tmpQuat.setFromUnitVectors(this.up, st.dir);

      for (let p = 0; p < stormPuffs.length; p++) {
        if (puffIdx >= this.cloudMesh.instanceMatrix.count) break;
        const [u, v, h, ps] = stormPuffs[p];
        this.tmpPos
          .copy(st.dir)
          .multiplyScalar(altitude + h)
          .addScaledVector(this.tmpRight, u * env)
          .addScaledVector(this.tmpFwd, v * env);
        this.tmpScale.set(ps * env, ps * env * 0.65, ps * env);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.cloudMesh.setMatrixAt(puffIdx, this.tmpMat);
        // Dramatic slate-indigo storm cloud tint
        this.tmpColor.set('#5a7199');
        this.cloudMesh.setColorAt(puffIdx, this.tmpColor);
        puffIdx++;
      }

      // Dense dramatic rain streaks pouring over target + neighbors
      for (let s = 0; s < 18; s++) {
        if (rainIdx >= this.rainMesh.instanceMatrix.count) break;
        const phase = (elapsed * 4.8 + s * 0.19 + i * 0.5) % 1.0;
        const r = altitude - 0.03 - phase * 0.3;
        const ang = s * 1.618 * Math.PI * 2;
        const spread = (0.02 + (s % 5) * 0.028) * env;
        this.tmpPos
          .copy(st.dir)
          .multiplyScalar(r)
          .addScaledVector(this.tmpRight, Math.cos(ang) * spread)
          .addScaledVector(this.tmpFwd, Math.sin(ang) * spread);
        this.tmpScale.set(1.2, (0.9 + phase * 0.5) * env, 1.2);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.rainMesh.setMatrixAt(rainIdx, this.tmpMat);
        rainIdx++;
      }

      this.storms[stormWrite++] = st;
    }
    this.storms.length = stormWrite;

    this.cloudMesh.count = puffIdx;
    this.cloudMesh.instanceMatrix.needsUpdate = true;
    if (this.cloudMesh.instanceColor) this.cloudMesh.instanceColor.needsUpdate = true;

    this.rainMesh.count = rainIdx;
    if (rainIdx > 0) this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  private updateBirds(dt: number, elapsed: number): void {
    const count = Math.min(this.birds.length, this.birdMesh.instanceMatrix.count);
    this.birdMesh.count = count;

    for (let i = 0; i < count; i++) {
      const b = this.birds[i];
      b.migrateTimer -= dt;
      if (b.migrateTimer <= 0 && this.canopyTileIds.length > 1) {
        b.homeTileId = this.canopyTileIds[Math.floor(Math.random() * this.canopyTileIds.length)];
        b.migrateTimer = 8 + Math.random() * 10;
      }

      const homeCell = this.cells[b.homeTileId] ?? this.cells[0];
      const target = this.tmpDir.set(homeCell.center.x, homeCell.center.y, homeCell.center.z);

      const toHome = target.clone().sub(b.dir);
      toHome.addScaledVector(b.dir, -toHome.dot(b.dir));
      const orbitTangent = new THREE.Vector3().crossVectors(b.dir, toHome);

      b.vel.addScaledVector(toHome, 1.45 * dt);
      b.vel.addScaledVector(orbitTangent, 0.75 * dt);
      b.vel.addScaledVector(b.dir, -b.vel.dot(b.dir));
      if (b.vel.lengthSq() > 1e-6) {
        b.vel.normalize().multiplyScalar(0.26);
      }

      b.dir.addScaledVector(b.vel, dt).normalize();

      const r = b.altitude + Math.sin(elapsed * 2.5 + b.phase) * 0.015;
      this.tmpPos.copy(b.dir).multiplyScalar(r);

      const fwd = this.tmpFwd.copy(b.vel).normalize();
      const right = this.tmpRight.crossVectors(b.dir, fwd).normalize();
      const basis = new THREE.Matrix4().makeBasis(right, b.dir, fwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      const flap = 0.45 + Math.abs(Math.sin(elapsed * 13.0 + b.phase)) * 1.15;
      this.tmpScale.set(1.0, flap, 1.0);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.birdMesh.setMatrixAt(i, this.tmpMat);
    }

    if (count > 0) this.birdMesh.instanceMatrix.needsUpdate = true;
  }

  private updateBoats(dt: number): void {
    const count = Math.min(this.boats.length, this.boatMesh.instanceMatrix.count);
    this.boatMesh.count = count;

    for (let i = 0; i < count; i++) {
      const boat = this.boats[i];
      if (boat.path.length < 2) continue;

      boat.segT += dt * boat.speed;
      while (boat.segT >= 1.0) {
        boat.segT -= 1.0;
        boat.segIndex = (boat.segIndex + 1) % boat.path.length;
      }

      const fromCell = this.cells[boat.path[boat.segIndex]];
      const toCell = this.cells[boat.path[(boat.segIndex + 1) % boat.path.length]];
      const nextDir = slerpVec3(fromCell.center, toCell.center, boat.segT);

      const prevDir = boat.dir.clone();
      boat.dir.set(nextDir.x, nextDir.y, nextDir.z);

      const moveDelta = boat.dir.clone().sub(prevDir);
      moveDelta.addScaledVector(boat.dir, -moveDelta.dot(boat.dir));
      if (moveDelta.lengthSq() > 1e-8) {
        boat.heading.lerp(moveDelta.normalize(), Math.min(1, dt * 6)).normalize();
      }

      const r = PLANET_RADIUS + OCEAN_WATER_HEIGHT + 0.005;
      this.tmpPos.copy(boat.dir).multiplyScalar(r);

      const fwd = this.tmpFwd.copy(boat.heading);
      fwd.addScaledVector(boat.dir, -fwd.dot(boat.dir)).normalize();
      const right = this.tmpRight.crossVectors(boat.dir, fwd).normalize();
      const basis = new THREE.Matrix4().makeBasis(right, boat.dir, fwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      this.tmpScale.setScalar(1.0);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.boatMesh.setMatrixAt(i, this.tmpMat);
      this.tmpColor.set(boat.color);
      this.boatMesh.setColorAt(i, this.tmpColor);

      boat.wakeTimer -= dt;
      if (boat.wakeTimer <= 0 && this.ripples.length < 75) {
        boat.wakeTimer = 0.55;
        this.ripples.push({
          dir: boat.dir.clone(),
          age: 0,
          maxAge: 1.5,
          maxScale: 2.0,
          radius: PLANET_RADIUS + OCEAN_WATER_HEIGHT + 0.006,
        });
      }
    }

    if (count > 0) {
      this.boatMesh.instanceMatrix.needsUpdate = true;
      if (this.boatMesh.instanceColor) this.boatMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateRipplesAndWhales(dt: number): void {
    if (this.deepReefTileIds.length > 0) {
      this.whaleTimer -= dt;
      if (this.whaleTimer <= 0 && this.ripples.length < 72) {
        this.whaleTimer = 2.6 + Math.random() * 2.5;
        const tileId =
          this.deepReefTileIds[Math.floor(Math.random() * this.deepReefTileIds.length)];
        const cell = this.cells[tileId];
        const dir = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z);
        this.ripples.push({
          dir,
          age: 0,
          maxAge: 2.8,
          maxScale: 4.5,
          radius: PLANET_RADIUS + OCEAN_WATER_HEIGHT + 0.006,
        });
      }
    }

    let writeIdx = 0;
    for (let i = 0; i < this.ripples.length; i++) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.maxAge) continue;

      const t = rp.age / rp.maxAge;
      const scale = 0.35 + t * rp.maxScale;
      this.tmpPos.copy(rp.dir).multiplyScalar(rp.radius);
      this.tmpQuat.setFromUnitVectors(this.up, rp.dir);
      const fade = 1 - t * t;
      this.tmpScale.set(scale, scale, scale * fade);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.rippleMesh.setMatrixAt(writeIdx, this.tmpMat);

      this.ripples[writeIdx] = rp;
      writeIdx++;
    }

    this.ripples.length = writeIdx;
    this.rippleMesh.count = writeIdx;
    if (writeIdx > 0) this.rippleMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Coral Sanctuary leaping dolphin & whale arcs around coastal ocean neighbors.
   */
  private updateDolphins(dt: number): void {
    const sources =
      this.coralSanctuaryTileIds.length > 0 ? this.coralSanctuaryTileIds : this.deepReefTileIds;

    if (sources.length > 0) {
      this.dolphinTimer -= dt;
      const spawnInterval = this.coralSanctuaryTileIds.length > 0 ? 1.15 : 2.8;
      if (this.dolphinTimer <= 0 && this.dolphins.length < 18) {
        this.dolphinTimer = spawnInterval + Math.random() * 1.1;
        const srcId = sources[Math.floor(Math.random() * sources.length)];
        const srcCell = this.cells[srcId];

        // Prefer an adjacent ocean tile for Coral Sanctuary leaps
        let oceanId = srcId;
        if (this.tiles[srcId]?.biome !== 'ocean') {
          const oceans = srcCell.neighbors.filter((nb) => this.tiles[nb]?.biome === 'ocean');
          if (oceans.length > 0) {
            oceanId = oceans[Math.floor(Math.random() * oceans.length)];
          }
        }

        const cell = this.cells[oceanId];
        const normal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z).normalize();
        const angle = Math.random() * Math.PI * 2;
        const tanU = new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z);
        const tanV = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z);
        const tangentDir = new THREE.Vector3()
          .addScaledVector(tanU, Math.cos(angle))
          .addScaledVector(tanV, Math.sin(angle))
          .normalize();

        const isWhale = Math.random() < 0.25;
        this.dolphins.push({
          originDir: normal.clone(),
          tangentDir,
          age: 0,
          maxAge: isWhale ? 1.65 : 1.15,
          arcLength: isWhale ? 0.16 : 0.13,
          arcHeight: isWhale ? 0.085 : 0.068,
          scale: isWhale ? 1.45 : 0.95,
          color: new THREE.Color(isWhale ? '#5280b8' : '#74c8e8'),
          splashedEnd: false,
        });

        // Entry splash ripple
        if (this.ripples.length < 75) {
          this.ripples.push({
            dir: normal.clone(),
            age: 0,
            maxAge: 1.4,
            maxScale: 2.5,
            radius: PLANET_RADIUS + OCEAN_WATER_HEIGHT + 0.006,
          });
        }
      }
    }

    let writeIdx = 0;
    const maxCount = this.dolphinMesh.instanceMatrix.count;
    const waterR = PLANET_RADIUS + OCEAN_WATER_HEIGHT;

    for (let i = 0; i < this.dolphins.length; i++) {
      const d = this.dolphins[i];
      d.age += dt;
      if (d.age >= d.maxAge) continue;

      const t = d.age / d.maxAge;
      const along = (t - 0.5) * d.arcLength;
      const height = Math.sin(t * Math.PI) * d.arcHeight;

      // Compute position along curved parabolic arc over the sphere
      this.tmpDir
        .copy(d.originDir)
        .addScaledVector(d.tangentDir, along / waterR)
        .normalize();
      this.tmpPos.copy(this.tmpDir).multiplyScalar(waterR + height);

      // Derivative for smooth pitch nose-up -> nose-down during leap
      const pitchSlope = Math.cos(t * Math.PI) * (d.arcHeight * Math.PI) / d.arcLength;
      this.tmpFwd
        .copy(d.tangentDir)
        .addScaledVector(this.tmpDir, pitchSlope)
        .normalize();
      this.tmpRight.crossVectors(this.tmpDir, this.tmpFwd).normalize();
      const localUp = new THREE.Vector3().crossVectors(this.tmpFwd, this.tmpRight).normalize();

      const basis = new THREE.Matrix4().makeBasis(this.tmpRight, localUp, this.tmpFwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      if (t > 0.88 && !d.splashedEnd && this.ripples.length < 75) {
        d.splashedEnd = true;
        this.ripples.push({
          dir: this.tmpDir.clone(),
          age: 0,
          maxAge: 1.4,
          maxScale: 2.6,
          radius: waterR + 0.006,
        });
      }

      if (writeIdx < maxCount) {
        this.tmpScale.setScalar(d.scale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.dolphinMesh.setMatrixAt(writeIdx, this.tmpMat);
        this.dolphinMesh.setColorAt(writeIdx, d.color);
        writeIdx++;
      }

      this.dolphins[writeIdx - 1] = d;
    }

    this.dolphins.length = writeIdx;
    this.dolphinMesh.count = writeIdx;
    if (writeIdx > 0) {
      this.dolphinMesh.instanceMatrix.needsUpdate = true;
      if (this.dolphinMesh.instanceColor) this.dolphinMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateBalloons(dt: number, elapsed: number): void {
    const count = Math.min(this.balloons.length, this.balloonMesh.instanceMatrix.count);
    this.balloonMesh.count = count;

    for (let i = 0; i < count; i++) {
      const b = this.balloons[i];
      const wind = tradeWindDirection({ x: b.dir.x, y: b.dir.y, z: b.dir.z });
      b.dir.x += wind.x * b.speed * dt;
      b.dir.y += wind.y * b.speed * dt;
      b.dir.z += wind.z * b.speed * dt;
      b.dir.normalize();

      const r = b.altitude + Math.sin(elapsed * 1.6 + b.phase) * 0.025;
      this.tmpPos.copy(b.dir).multiplyScalar(r);
      this.tmpQuat.setFromUnitVectors(this.up, b.dir);
      this.tmpScale.setScalar(1.0);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.balloonMesh.setMatrixAt(i, this.tmpMat);
      this.tmpColor.set(b.color);
      this.balloonMesh.setColorAt(i, this.tmpColor);
    }

    if (count > 0) {
      this.balloonMesh.instanceMatrix.needsUpdate = true;
      if (this.balloonMesh.instanceColor) this.balloonMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateChimneySmoke(dt: number): void {
    if (this.villageTileIds.length > 0) {
      this.smokeSpawnTimer -= dt;
      if (this.smokeSpawnTimer <= 0 && this.smoke.length < 60) {
        this.smokeSpawnTimer = 0.28;
        const vId = this.villageTileIds[Math.floor(Math.random() * this.villageTileIds.length)];
        const cell = this.cells[vId];
        const tile = this.tiles[vId];
        if (cell && tile) {
          const r = PLANET_RADIUS + getTileSurfaceHeight(tile, cell) + 0.095;
          const normal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z);
          this.smoke.push({
            pos: normal.clone().multiplyScalar(r),
            normal,
            age: 0,
            maxAge: 2.2,
          });
        }
      }
    }

    let writeIdx = 0;
    for (let i = 0; i < this.smoke.length; i++) {
      const s = this.smoke[i];
      s.age += dt;
      if (s.age >= s.maxAge) continue;

      const t = s.age / s.maxAge;
      const wind = tradeWindDirection({ x: s.normal.x, y: s.normal.y, z: s.normal.z });
      s.pos.addScaledVector(s.normal, 0.045 * dt);
      s.pos.x += wind.x * 0.02 * dt;
      s.pos.y += wind.y * 0.02 * dt;
      s.pos.z += wind.z * 0.02 * dt;

      const scale = (0.45 + t * 1.15) * (1 - t);
      this.tmpQuat.identity();
      this.tmpScale.setScalar(Math.max(0.01, scale));
      this.tmpMat.compose(s.pos, this.tmpQuat, this.tmpScale);
      this.smokeMesh.setMatrixAt(writeIdx, this.tmpMat);

      this.smoke[writeIdx] = s;
      writeIdx++;
    }

    this.smoke.length = writeIdx;
    this.smokeMesh.count = writeIdx;
    if (writeIdx > 0) this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Volcano rising ember sparks drifting upward from craters.
   */
  private updateVolcanoEmbers(dt: number, nightFactor: number): void {
    if (this.volcanoTileIds.length > 0) {
      this.emberSpawnTimer -= dt;
      if (this.emberSpawnTimer <= 0 && this.embers.length < 90) {
        this.emberSpawnTimer = 0.09;
        const vId = this.volcanoTileIds[Math.floor(Math.random() * this.volcanoTileIds.length)];
        const cell = this.cells[vId];
        const tile = this.tiles[vId];
        if (cell && tile) {
          const isSpire = tile.evolution === 'magma_spire';
          const craterH = getTileSurfaceHeight(tile, cell) + (isSpire ? 0.21 : 0.155);
          const normal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z);
          const tanU = new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z);
          const tanV = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z);
          const ang = Math.random() * Math.PI * 2;
          const jitter = Math.random() * 0.025;

          const pos = normal
            .clone()
            .multiplyScalar(PLANET_RADIUS + craterH)
            .addScaledVector(tanU, Math.cos(ang) * jitter)
            .addScaledVector(tanV, Math.sin(ang) * jitter);

          const vel = normal
            .clone()
            .multiplyScalar(0.11 + Math.random() * 0.09)
            .addScaledVector(tanU, (Math.random() - 0.5) * 0.06)
            .addScaledVector(tanV, (Math.random() - 0.5) * 0.06);

          const emberPalette = ['#ff5a1f', '#ff922b', '#ffd43b'];
          this.embers.push({
            pos,
            normal,
            vel,
            age: 0,
            maxAge: 1.2 + Math.random() * 0.9,
            color: new THREE.Color(emberPalette[Math.floor(Math.random() * emberPalette.length)]),
          });
        }
      }
    }

    let writeIdx = 0;
    const maxCount = this.emberMesh.instanceMatrix.count;
    const nightBoost = 0.85 + nightFactor * 0.5;

    for (let i = 0; i < this.embers.length; i++) {
      const e = this.embers[i];
      e.age += dt;
      if (e.age >= e.maxAge) continue;

      const t = e.age / e.maxAge;
      const wind = tradeWindDirection({ x: e.normal.x, y: e.normal.y, z: e.normal.z });
      e.pos.addScaledVector(e.vel, dt);
      e.pos.x += wind.x * 0.03 * dt;
      e.pos.y += wind.y * 0.03 * dt;
      e.pos.z += wind.z * 0.03 * dt;

      if (writeIdx < maxCount) {
        const sc = (1 - t * t) * nightBoost;
        this.tmpQuat.setFromAxisAngle(e.normal, e.age * 4.0);
        this.tmpScale.setScalar(Math.max(0.01, sc));
        this.tmpMat.compose(e.pos, this.tmpQuat, this.tmpScale);
        this.emberMesh.setMatrixAt(writeIdx, this.tmpMat);
        this.emberMesh.setColorAt(writeIdx, e.color);
        writeIdx++;
      }

      this.embers[writeIdx - 1] = e;
    }

    this.embers.length = writeIdx;
    this.emberMesh.count = writeIdx;
    if (writeIdx > 0) {
      this.emberMesh.instanceMatrix.needsUpdate = true;
      if (this.emberMesh.instanceColor) this.emberMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateFireflies(dt: number, elapsed: number, nightFactor: number): void {
    let writeIdx = 0;
    const maxCount = this.fireflyMesh.instanceMatrix.count;

    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      if (f.burst) {
        f.age += dt;
        if (f.age >= f.maxAge) continue;
        if (writeIdx < maxCount) {
          const t = f.age / f.maxAge;
          this.tmpPos
            .copy(f.originDir)
            .multiplyScalar(f.altitude)
            .addScaledVector(f.vel, f.age);
          const scale = (1 - t) * 1.45;
          this.tmpQuat.identity();
          this.tmpScale.setScalar(scale);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.fireflyMesh.setMatrixAt(writeIdx, this.tmpMat);
          writeIdx++;
        }
      } else if (nightFactor > 0.18 && writeIdx < maxCount) {
        const pulse = Math.sin(elapsed * 3.5 * f.speed + f.phase) * 0.5 + 0.5;
        const scale = pulse * nightFactor * 0.9;
        const hover = Math.sin(elapsed * 1.8 + f.phase) * 0.018;
        this.tmpPos.copy(f.originDir).multiplyScalar(f.altitude + hover);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(scale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.fireflyMesh.setMatrixAt(writeIdx, this.tmpMat);
        writeIdx++;
      }
    }

    this.fireflies = this.fireflies.filter((f) => !f.burst || f.age < f.maxAge);

    this.fireflyMesh.count = writeIdx;
    if (writeIdx > 0) this.fireflyMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    const meshes = [
      this.cloudMesh,
      this.rainMesh,
      this.birdMesh,
      this.boatMesh,
      this.rippleMesh,
      this.balloonMesh,
      this.smokeMesh,
      this.fireflyMesh,
      this.emberMesh,
      this.dolphinMesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
