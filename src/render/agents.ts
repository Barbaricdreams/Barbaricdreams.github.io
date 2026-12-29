import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import { findNearestTile, findTilePath, slerpVec3, tradeWindDirection } from '../math/spherical';
import type {
  EraWonder,
  PlanetBlessing,
  TileCell,
  TileState,
  TradeRoute,
  Vec3,
  WeatherMode,
  WorldEventType,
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

interface LanternCartAgent {
  fromTileId: number;
  toTileId: number;
  t: number;
  direction: 1 | -1;
  speed: number;
  dir: THREE.Vector3;
  heading: THREE.Vector3;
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

interface SnowFlakeAgent {
  tileId: number;
  uOff: number;
  vOff: number;
  phase: number;
  speed: number;
  scale: number;
}

interface PollenMoteAgent {
  originDir: THREE.Vector3;
  tanU: THREE.Vector3;
  tanV: THREE.Vector3;
  baseRadius: number;
  phase: number;
  speed: number;
  radiusSpread: number;
}

function mergeSimpleGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  let offset = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    const g = nonIndexed[i];
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array as Float32Array, offset * 3);
    norm.set(g.attributes.normal.array as Float32Array, offset * 3);
    offset += g.attributes.position.count;
    if (g !== geos[i]) g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

function createSailboatGeometry(): THREE.BufferGeometry {
  // Handcrafted sailboat with tapered hull, pointed bow, mast, and curved billowing sail
  const hullMid = new THREE.BoxGeometry(0.028, 0.014, 0.05);
  hullMid.translate(0, 0.007, -0.004);

  const bow = new THREE.ConeGeometry(0.016, 0.028, 4);
  bow.rotateX(Math.PI / 2);
  bow.rotateZ(Math.PI / 4);
  bow.scale(1.0, 0.56, 1.0);
  bow.translate(0, 0.008, 0.032);

  const mast = new THREE.CylinderGeometry(0.0022, 0.0028, 0.072, 5);
  mast.translate(0, 0.044, 0.004);

  // Curved billowing mainsail (PlaneGeometry bent outward along +X/+Z like a wind-filled canvas)
  const mainSail = new THREE.PlaneGeometry(0.036, 0.058, 3, 4);
  const sp = mainSail.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i); // -0.018 .. 0.018
    const y = sp.getY(i); // -0.029 .. 0.029
    const u = (x + 0.018) / 0.036; // 0..1
    const v = (y + 0.029) / 0.058; // 0 bottom .. 1 top
    // Taper sail width toward the top
    const widthTaper = 1.0 - v * 0.62;
    const zCoord = (x * widthTaper) * 1.15 - 0.006;
    // Wind-filled belly bulge
    const bulge = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.014;
    sp.setXYZ(i, bulge, 0.046 + y, zCoord);
  }
  mainSail.computeVertexNormals();

  // Small forward jib sail
  const jib = new THREE.ConeGeometry(0.012, 0.042, 3);
  jib.scale(0.35, 1.0, 1.0);
  jib.rotateX(-0.18);
  jib.translate(0.003, 0.038, 0.022);

  const merged = mergeSimpleGeos([hullMid, bow, mast, mainSail, jib]);
  hullMid.dispose();
  bow.dispose();
  mast.dispose();
  mainSail.dispose();
  jib.dispose();
  return merged;
}

function createBirdGeometry(): THREE.BufferGeometry {
  // Sleek low-poly bird with slender body + dual articulated swept wings (facing +Z)
  // Outer vertices (|x| > 0.006) are animated up/down by the vertex wing-flap shader!
  const positions = new Float32Array([
    // Slender body wedge
    0, 0.003, 0.024,
    -0.005, 0, -0.016,
    0.005, 0, -0.016,

    // Left inner wing
    -0.003, 0.001, 0.014,
    -0.022, 0.004, 0.002,
    -0.003, 0, -0.01,

    // Left outer wingtip
    -0.022, 0.004, 0.002,
    -0.042, 0.009, -0.012,
    -0.003, 0, -0.01,

    // Right inner wing
    0.003, 0.001, 0.014,
    0.003, 0, -0.01,
    0.022, 0.004, 0.002,

    // Right outer wingtip
    0.022, 0.004, 0.002,
    0.003, 0, -0.01,
    0.042, 0.009, -0.012,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function createCartBodyGeometry(): THREE.BufferGeometry {
  // Miniature wooden wagon cart with canopy frame facing +Z
  const bed = new THREE.BoxGeometry(0.02, 0.012, 0.032);
  bed.translate(0, 0.01, 0);
  const canopy = new THREE.CylinderGeometry(0.01, 0.01, 0.024, 6, 1, false, 0, Math.PI);
  canopy.rotateZ(Math.PI / 2);
  canopy.rotateY(Math.PI / 2);
  canopy.translate(0, 0.016, -0.002);

  const merged = mergeSimpleGeos([bed, canopy]);
  bed.dispose();
  canopy.dispose();
  return merged;
}

function createBalloonGeometry(): THREE.BufferGeometry {
  const env = new THREE.SphereGeometry(0.042, 8, 6);
  env.scale(0.92, 1.16, 0.92);
  env.translate(0, 0.064, 0);
  const basket = new THREE.BoxGeometry(0.018, 0.015, 0.018);
  basket.translate(0, 0.0075, 0);

  const merged = mergeSimpleGeos([env, basket]);
  env.dispose();
  basket.dispose();
  return merged;
}

function createDolphinGeometry(): THREE.BufferGeometry {
  const body = new THREE.ConeGeometry(0.015, 0.062, 5);
  body.rotateX(Math.PI / 2);
  const tail = new THREE.ConeGeometry(0.016, 0.022, 3);
  tail.rotateX(-Math.PI / 2);
  tail.scale(1.4, 0.4, 1.0);
  tail.translate(0, 0, -0.032);

  const merged = mergeSimpleGeos([body, tail]);
  body.dispose();
  tail.dispose();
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
  private readonly birdFlapUniforms = { uTime: { value: 0 } };
  private readonly birdPhaseAttr: THREE.InstancedBufferAttribute;
  private readonly boatMesh: THREE.InstancedMesh;
  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly balloonMesh: THREE.InstancedMesh;
  private readonly balloonMat: THREE.MeshStandardMaterial;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly fireflyMesh: THREE.InstancedMesh;
  private readonly emberMesh: THREE.InstancedMesh;
  private readonly dolphinMesh: THREE.InstancedMesh;

  // v3 micro-life meshes
  private readonly cartBodyMesh: THREE.InstancedMesh;
  private readonly cartLanternMesh: THREE.InstancedMesh;
  private readonly cartLanternMat: THREE.MeshStandardMaterial;
  private readonly snowMesh: THREE.InstancedMesh;
  private readonly pollenMesh: THREE.InstancedMesh;
  private readonly pollenMat: THREE.MeshBasicMaterial;

  private clouds: CloudAgent[] = [];
  private storms: RaincallerStorm[] = [];
  private birds: BirdAgent[] = [];
  private boats: SailboatAgent[] = [];
  private carts: LanternCartAgent[] = [];
  private balloons: BalloonAgent[] = [];
  private smoke: SmokeParticle[] = [];
  private embers: EmberParticle[] = [];
  private dolphins: LeapingDolphin[] = [];
  private ripples: RippleEffect[] = [];
  private fireflies: FireflyAgent[] = [];
  private snowflakes: SnowFlakeAgent[] = [];
  private pollenMotes: PollenMoteAgent[] = [];

  private villageTileIds: number[] = [];
  private canopyTileIds: number[] = [];
  private harborTileIds: number[] = [];
  private deepReefTileIds: number[] = [];
  private coralSanctuaryTileIds: number[] = [];
  private volcanoTileIds: number[] = [];
  private meadowTileIds: number[] = [];
  private wildflowerTileIds: number[] = [];
  private polarSnowTileIds: number[] = [];

  private smokeSpawnTimer = 0;
  private emberSpawnTimer = 0;
  private whaleTimer = 0;
  private dolphinTimer = 0;
  private birdWonderUnlocked = false;
  private balloonWonderUnlocked = false;
  private forestHeartActive = false;
  private activeWorldEvent: WorldEventType | null = null;
  private activeTradeRoutes: readonly TradeRoute[] = [];

  // Scratch objects (zero per-frame GC!)
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly fallbackRef = new THREE.Vector3(1, 0, 0);
  private readonly defaultSunDir = new THREE.Vector3(0.7, 0.5, 0.5).normalize();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpPos2 = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpSunsetColor = new THREE.Color('#ff9d76');
  private readonly tmpNightCloudColor = new THREE.Color('#5a6a94');
  private readonly tmpDayCloudColor = new THREE.Color('#f7f9fc');
  private readonly tmpRainCloudColor = new THREE.Color('#8e9db2');

  constructor(onRainOverTile?: (tileId: number) => void) {
    this.group.name = 'PlanetAgents';
    this.onRainOverTile = onRainOverTile;

    // 1. Multi-lobe sunset-tinted billowy clouds
    const puffGeo = new THREE.IcosahedronGeometry(0.052, 1);
    const puffMat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
      transparent: true,
      opacity: 0.88,
    });
    this.cloudMesh = this.makeInstanced(puffGeo, puffMat, 192);

    // 2. Rain streaks
    const rainGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 0.095, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#a4e0ff',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.rainMesh = this.makeInstanced(rainGeo, rainMat, 180);

    // 3. Wing-Flapping Bird Flocks (vertex-animated dual-wing flap via onBeforeCompile!)
    const birdGeo = createBirdGeometry();
    const maxBirds = 64;
    const phaseArr = new Float32Array(maxBirds);
    for (let i = 0; i < maxBirds; i++) phaseArr[i] = i * 1.37;
    this.birdPhaseAttr = new THREE.InstancedBufferAttribute(phaseArr, 1);
    birdGeo.setAttribute('aFlapPhase', this.birdPhaseAttr);

    const birdMat = new THREE.MeshStandardMaterial({
      color: '#fffcf5',
      emissive: '#fff4d6',
      emissiveIntensity: 0.22,
      roughness: 0.5,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    birdMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.birdFlapUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aFlapPhase;
          uniform float uTime;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wingDist = max(0.0, abs(transformed.x) - 0.005);
          float flapWave = sin(uTime * 13.5 + aFlapPhase);
          transformed.y += flapWave * wingDist * 0.92;
          transformed.x *= (1.0 - abs(flapWave) * 0.08 * step(0.006, abs(transformed.x)));`
        );
    };
    this.birdMesh = this.makeInstanced(birdGeo, birdMat, maxBirds);

    // 4. Pathfinding Sailboats with curved billowing sails
    const boatGeo = createSailboatGeometry();
    const boatMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.48,
      metalness: 0.08,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    this.boatMesh = this.makeInstanced(boatGeo, boatMat, 24);

    // 5. Silky Multi-Ring Sailboat Wakes & Ocean Ripples
    const rippleGeo = new THREE.RingGeometry(0.016, 0.026, 16);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: '#e8faff',
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rippleMesh = this.makeInstanced(rippleGeo, rippleMat, 120);

    // 6. Hot Air Balloons (with warm HDR night burner glow)
    const balloonGeo = createBalloonGeometry();
    this.balloonMat = new THREE.MeshStandardMaterial({
      roughness: 0.58,
      emissive: '#ff9e44',
      emissiveIntensity: 0.14,
      flatShading: true,
    });
    this.balloonMesh = this.makeInstanced(balloonGeo, this.balloonMat, 18);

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
      roughness: 0.3,
      metalness: 0.18,
      flatShading: true,
    });
    this.dolphinMesh = this.makeInstanced(dolphinGeo, dolphinMat, 24);

    // 11. Tiny Lantern Carts gliding along connected village footpaths
    const cartGeo = createCartBodyGeometry();
    const cartMat = new THREE.MeshStandardMaterial({
      color: '#b8834d',
      roughness: 0.8,
      flatShading: true,
    });
    this.cartBodyMesh = this.makeInstanced(cartGeo, cartMat, 24);

    const cartLanternGeo = new THREE.OctahedronGeometry(0.0085, 0);
    this.cartLanternMat = new THREE.MeshStandardMaterial({
      color: '#ffefad',
      emissive: '#ffaa30',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    this.cartLanternMesh = this.makeInstanced(cartLanternGeo, this.cartLanternMat, 24);

    // 12. Gentle Polar Snow Flurries
    const snowGeo = new THREE.OctahedronGeometry(0.0085, 0);
    const snowMat = new THREE.MeshBasicMaterial({
      color: '#eef8ff',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.snowMesh = this.makeInstanced(snowGeo, snowMat, 96);

    // 13. Sunlit Golden Pollen Motes over Wildflower Valleys
    const pollenGeo = new THREE.OctahedronGeometry(0.0075, 0);
    this.pollenMat = new THREE.MeshBasicMaterial({
      color: '#ffe888',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pollenMesh = this.makeInstanced(pollenGeo, this.pollenMat, 80);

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

      // 6-lobe billowy cumulus cluster
      const puffs: [number, number, number, number][] = [
        [0, 0, 0.014, 1.12],
        [0.048, 0.014, -0.002, 0.86],
        [-0.046, -0.012, -0.003, 0.82],
        [0.014, 0.038, 0.003, 0.76],
        [-0.018, -0.034, -0.005, 0.7],
        [0.022, -0.022, 0.006, 0.68],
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

  public setWorldEventBoost(eventType: WorldEventType | null): void {
    if (this.activeWorldEvent === eventType) return;
    const prevFestival = this.activeWorldEvent === 'lantern_festival';
    this.activeWorldEvent = eventType;
    const nextFestival = eventType === 'lantern_festival';
    if (prevFestival !== nextFestival) {
      this.reconcileBalloons();
    }
  }

  public setTradeRoutes(routes: readonly TradeRoute[]): void {
    this.activeTradeRoutes = routes;
    this.reconcileBoats();
  }

  /**
   * Clears all world-specific agents, particles, wakes, storms, and timers
   * so nothing from a previous planet leaks onto a new world.
   */
  public resetForNewWorld(): void {
    this.activeWorldEvent = null;
    this.activeTradeRoutes = [];
    this.storms = [];
    this.birds = [];
    this.boats = [];
    this.carts = [];
    this.balloons = [];
    this.smoke = [];
    this.embers = [];
    this.dolphins = [];
    this.ripples = [];
    this.fireflies = [];
    this.snowflakes = [];
    this.pollenMotes = [];

    this.smokeSpawnTimer = 0;
    this.emberSpawnTimer = 0;
    this.whaleTimer = 0;
    this.dolphinTimer = 0;

    this.rainMesh.count = 0;
    this.birdMesh.count = 0;
    this.boatMesh.count = 0;
    this.rippleMesh.count = 0;
    this.balloonMesh.count = 0;
    this.smokeMesh.count = 0;
    this.fireflyMesh.count = 0;
    this.emberMesh.count = 0;
    this.dolphinMesh.count = 0;
    this.cartBodyMesh.count = 0;
    this.cartLanternMesh.count = 0;
    this.snowMesh.count = 0;
    this.pollenMesh.count = 0;

    this.initClouds();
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
    this.wildflowerTileIds = [];
    this.polarSnowTileIds = [];

    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const cell = this.cells[i];

      if (
        t.evolution === 'snow_peak' ||
        t.evolution === 'glacial_spring' ||
        (t.biome !== null && cell.climateZone === 'polar' && t.biome !== 'ocean' && t.biome !== 'volcano')
      ) {
        this.polarSnowTileIds.push(i);
      }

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
        if (t.evolution === 'wildflower_valley') {
          this.wildflowerTileIds.push(i);
        }
      }
    }

    this.reconcileBirds();
    this.reconcileBoats();
    this.reconcileLanternCarts();
    this.reconcileBalloons();
    this.reconcileAmbientFireflies();
    this.reconcileSnowFlurries();
    this.reconcilePollenMotes();
  }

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

      const phase = rng() * Math.PI * 2;
      const idx = this.birds.length;
      if (idx < this.birdPhaseAttr.count) {
        this.birdPhaseAttr.setX(idx, phase);
      }

      this.birds.push({
        dir,
        vel,
        homeTileId,
        altitude: PLANET_RADIUS + 0.2 + rng() * 0.08,
        phase,
        migrateTimer: 6 + rng() * 10,
      });
    }
    this.birdPhaseAttr.needsUpdate = true;
  }

  private reconcileBoats(): void {
    const tradeBonus = this.activeTradeRoutes.length * 2;
    const targetCount = Math.min(20, this.harborTileIds.length * 2 + tradeBonus);
    while (this.boats.length > targetCount) this.boats.pop();
    const sailPalette = ['#fffaf0', '#ff8570', '#ffd166', '#72efdd', '#9cb4ff'];
    const tradeSailPalette = ['#ffe066', '#ffb703', '#fff5cc', '#ff9f43'];

    while (this.boats.length < targetCount) {
      const idx = this.boats.length;
      const isTradeBoat =
        this.activeTradeRoutes.length > 0 &&
        (idx >= this.harborTileIds.length * 2 || idx % 2 === 1);

      let path: number[] | null = null;
      if (isTradeBoat) {
        const route = this.activeTradeRoutes[idx % this.activeTradeRoutes.length];
        const oceanOnly = route.tileIds.filter((id) => this.tiles[id]?.biome === 'ocean');
        const base = oceanOnly.length >= 2 ? oceanOnly : [...route.tileIds];
        if (base.length >= 2) {
          path = [...base, ...base.slice(0, -1).reverse()];
        }
      }

      if (!path && this.harborTileIds.length > 0) {
        const harborA = this.harborTileIds[idx % this.harborTileIds.length];
        path = this.computeBoatRoute(harborA);
      }

      if (!path || path.length < 2) break;

      const startCell = this.cells[path[0]];
      const nextCell = this.cells[path[1]];
      if (!startCell || !nextCell) break;

      const dir = new THREE.Vector3(startCell.center.x, startCell.center.y, startCell.center.z);
      const heading = new THREE.Vector3(
        nextCell.center.x - startCell.center.x,
        nextCell.center.y - startCell.center.y,
        nextCell.center.z - startCell.center.z
      ).normalize();

      this.boats.push({
        path,
        segIndex: isTradeBoat ? Math.floor(Math.random() * Math.max(1, path.length - 1)) : 0,
        segT: Math.random() * 0.5,
        speed: isTradeBoat ? 0.56 + Math.random() * 0.2 : 0.42 + Math.random() * 0.18,
        dir,
        heading,
        wakeTimer: 0,
        color: isTradeBoat
          ? tradeSailPalette[idx % tradeSailPalette.length]
          : sailPalette[idx % sailPalette.length],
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

  private reconcileLanternCarts(): void {
    // Find connected Village <-> Village / Windmill footpath edges
    const edges: [number, number][] = [];
    for (let i = 0; i < this.villageTileIds.length; i++) {
      const vId = this.villageTileIds[i];
      const cell = this.cells[vId];
      for (let k = 0; k < cell.neighbors.length; k++) {
        const nbId = cell.neighbors[k];
        const nbTile = this.tiles[nbId];
        if (nbId > vId && nbTile && (nbTile.biome === 'village' || nbTile.biome === 'windmill')) {
          edges.push([vId, nbId]);
        }
      }
    }

    const maxCarts = Math.min(20, edges.length);
    const rng = mulberry32(edges.length * 613 + 29);
    const nextCarts: LanternCartAgent[] = [];

    for (let i = 0; i < maxCarts; i++) {
      const [fromTileId, toTileId] = edges[i];
      const a = this.cells[fromTileId];
      const b = this.cells[toTileId];
      const existing = this.carts[i];
      const t = existing ? existing.t : rng();
      const dir = new THREE.Vector3(a.center.x, a.center.y, a.center.z);
      const heading = new THREE.Vector3(
        b.center.x - a.center.x,
        b.center.y - a.center.y,
        b.center.z - a.center.z
      ).normalize();

      nextCarts.push({
        fromTileId,
        toTileId,
        t,
        direction: existing ? existing.direction : rng() < 0.5 ? 1 : -1,
        speed: 0.22 + rng() * 0.1,
        dir,
        heading,
      });
    }

    this.carts = nextCarts;
  }

  private reconcileBalloons(): void {
    const isFestival = this.activeWorldEvent === 'lantern_festival';
    const baseTarget = this.balloonWonderUnlocked
      ? Math.min(8, Math.max(2, this.villageTileIds.length))
      : this.villageTileIds.length >= 4
        ? 2
        : 0;
    const targetCount = isFestival
      ? Math.min(16, Math.max(8, baseTarget + 6))
      : baseTarget;

    while (this.balloons.length > targetCount) this.balloons.pop();
    const palette = isFestival
      ? ['#ffd166', '#ff9f43', '#ff6b6b', '#ffeaa7', '#f97316', '#f472b6']
      : ['#ff6b6b', '#ffd166', '#4ecdc4', '#a78bfa', '#f97316', '#ec4899'];

    while (this.balloons.length < targetCount) {
      const idx = this.balloons.length;
      const vId =
        this.villageTileIds.length > 0
          ? this.villageTileIds[idx % this.villageTileIds.length]
          : idx * 11;
      const cell = this.cells[vId % this.cells.length];
      this.balloons.push({
        dir: new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z),
        altitude: PLANET_RADIUS + 0.27 + (idx % 4) * 0.042,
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

  private reconcileSnowFlurries(): void {
    this.snowflakes = [];
    if (this.polarSnowTileIds.length === 0) return;
    const count = Math.min(92, this.polarSnowTileIds.length * 6);
    const rng = mulberry32(this.polarSnowTileIds.length * 911 + 43);

    for (let i = 0; i < count; i++) {
      const tileId = this.polarSnowTileIds[i % this.polarSnowTileIds.length];
      this.snowflakes.push({
        tileId,
        uOff: (rng() - 0.5) * 0.15,
        vOff: (rng() - 0.5) * 0.15,
        phase: rng(),
        speed: 0.28 + rng() * 0.22,
        scale: 0.65 + rng() * 0.55,
      });
    }
  }

  private reconcilePollenMotes(): void {
    this.pollenMotes = [];
    if (this.wildflowerTileIds.length === 0) return;
    const count = Math.min(76, this.wildflowerTileIds.length * 8);
    const rng = mulberry32(this.wildflowerTileIds.length * 733 + 11);

    for (let i = 0; i < count; i++) {
      const tileId = this.wildflowerTileIds[i % this.wildflowerTileIds.length];
      const cell = this.cells[tileId];
      const tile = this.tiles[tileId];
      const baseRadius = PLANET_RADIUS + (tile ? getTileSurfaceHeight(tile, cell) : 0.04) + 0.03;

      this.pollenMotes.push({
        originDir: new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z),
        tanU: new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z),
        tanV: new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z),
        baseRadius,
        phase: rng() * Math.PI * 2,
        speed: 0.65 + rng() * 0.6,
        radiusSpread: 0.025 + rng() * 0.065,
      });
    }
  }

  public update(dt: number, elapsed: number, nightFactor: number, sunDir?: THREE.Vector3): void {
    const clampedDt = Math.min(dt, 0.05);
    const activeSun = sunDir ?? this.defaultSunDir;
    const isFestival = this.activeWorldEvent === 'lantern_festival';

    this.birdFlapUniforms.uTime.value = elapsed;
    this.balloonMat.emissiveIntensity = isFestival
      ? Math.max(1.05, 0.55 + nightFactor * 1.1)
      : 0.1 + nightFactor * 0.85;
    this.cartLanternMat.emissiveIntensity = isFestival
      ? Math.max(1.35, 0.75 + nightFactor * 2.1)
      : 0.45 + nightFactor * 2.1;

    this.updateCloudsAndRain(clampedDt, elapsed, activeSun);
    this.updateBirds(clampedDt, elapsed);
    this.updateBoats(clampedDt);
    this.updateLanternCarts(clampedDt, elapsed);
    this.updateRipplesAndWhales(clampedDt);
    this.updateDolphins(clampedDt);
    this.updateBalloons(clampedDt, elapsed);
    this.updateChimneySmoke(clampedDt);
    this.updateVolcanoEmbers(clampedDt, nightFactor);
    this.updateFireflies(
      clampedDt,
      elapsed,
      isFestival ? Math.max(nightFactor, 0.68) : nightFactor
    );
    this.updateSnowFlurries(elapsed);
    this.updatePollenMotes(elapsed, nightFactor);
  }

  private updateCloudsAndRain(dt: number, elapsed: number, sunDir: THREE.Vector3): void {
    let puffIdx = 0;
    let rainIdx = 0;
    const isMonsoon = this.activeWorldEvent === 'monsoon_winds';
    const forceRain = this.weatherMode === 'rain';
    const forceClear = this.weatherMode === 'clear';

    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const windVec: Vec3 = tradeWindDirection({ x: c.dir.x, y: c.dir.y, z: c.dir.z });
      const speedMult = isMonsoon ? 2.0 : forceRain ? 1.5 : 1.0;

      c.dir.x += windVec.x * c.speed * speedMult * dt;
      c.dir.y += windVec.y * c.speed * speedMult * dt;
      c.dir.z += windVec.z * c.speed * speedMult * dt;
      c.dir.normalize();

      const tileId = findNearestTile(this.cells, { x: c.dir.x, y: c.dir.y, z: c.dir.z });
      const tile = this.tiles[tileId];
      if (tile?.biome === 'ocean') {
        c.moisture = Math.min(1.0, c.moisture + dt * (isMonsoon ? 0.42 : 0.25));
      }

      const overMountain = tile?.biome === 'mountain';
      c.isRaining =
        !forceClear &&
        (forceRain ||
          (isMonsoon && c.moisture > 0.28) ||
          (overMountain && c.moisture > 0.35));

      if (c.isRaining) {
        c.moisture = Math.max(0.15, c.moisture - dt * 0.14);
        c.rainCooldown -= dt;
        if (c.rainCooldown <= 0 && this.onRainOverTile && tile?.biome) {
          this.onRainOverTile(tileId);
          c.rainCooldown = 0.65;
        }
      }

      const ref = Math.abs(c.dir.y) > 0.92 ? this.fallbackRef : this.up;
      this.tmpRight.crossVectors(ref, c.dir).normalize();
      this.tmpFwd.crossVectors(c.dir, this.tmpRight).normalize();
      this.tmpQuat.setFromUnitVectors(this.up, c.dir);

      // Sunset terminator tinting: clouds along the day/night boundary catch warm coral-gold light!
      const sunDot = c.dir.dot(sunDir);
      const sunsetBand = Math.exp(-Math.pow((sunDot - 0.04) / 0.26, 2));
      const nightBand = Math.max(0, Math.min(1, (-sunDot - 0.08) * 2.2));

      this.tmpColor.copy(c.isRaining ? this.tmpRainCloudColor : this.tmpDayCloudColor);
      if (sunsetBand > 0.02) {
        this.tmpColor.lerp(this.tmpSunsetColor, sunsetBand * (c.isRaining ? 0.35 : 0.68));
      }
      if (nightBand > 0.02) {
        this.tmpColor.lerp(this.tmpNightCloudColor, nightBand * 0.72);
      }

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
        this.cloudMesh.setColorAt(puffIdx, this.tmpColor);
        puffIdx++;
      }

      if (c.isRaining) {
        const streakCount = isMonsoon ? 9 : forceRain ? 8 : 5;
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

      const ref = Math.abs(st.dir.y) > 0.92 ? this.fallbackRef : this.up;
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
        this.tmpColor.set('#5a7199');
        this.cloudMesh.setColorAt(puffIdx, this.tmpColor);
        puffIdx++;
      }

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
      const basis = this.tmpMat.makeBasis(right, b.dir, fwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      this.tmpScale.setScalar(1.0);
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
      const basis = this.tmpMat.makeBasis(right, boat.dir, fwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      this.tmpScale.setScalar(1.0);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.boatMesh.setMatrixAt(i, this.tmpMat);
      this.tmpColor.set(boat.color);
      this.boatMesh.setColorAt(i, this.tmpColor);

      // Silky multi-ring trailing wakes behind each sailboat!
      boat.wakeTimer -= dt;
      if (boat.wakeTimer <= 0 && this.ripples.length < 110) {
        boat.wakeTimer = 0.28;
        const wakeOrigin = boat.dir.clone().addScaledVector(fwd, -0.014).normalize();
        this.ripples.push({
          dir: wakeOrigin,
          age: 0,
          maxAge: 1.75,
          maxScale: 2.3,
          radius: PLANET_RADIUS + OCEAN_WATER_HEIGHT + 0.006,
        });
      }
    }

    if (count > 0) {
      this.boatMesh.instanceMatrix.needsUpdate = true;
      if (this.boatMesh.instanceColor) this.boatMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateLanternCarts(dt: number, elapsed: number): void {
    const count = Math.min(this.carts.length, this.cartBodyMesh.instanceMatrix.count);
    this.cartBodyMesh.count = count;
    this.cartLanternMesh.count = count;

    for (let i = 0; i < count; i++) {
      const cart = this.carts[i];
      cart.t += dt * cart.speed * cart.direction;
      if (cart.t >= 0.92) {
        cart.t = 0.92;
        cart.direction = -1;
      } else if (cart.t <= 0.08) {
        cart.t = 0.08;
        cart.direction = 1;
      }

      const a = this.cells[cart.fromTileId];
      const b = this.cells[cart.toTileId];
      const tA = this.tiles[cart.fromTileId];
      const tB = this.tiles[cart.toTileId];
      if (!a || !b || !tA || !tB) continue;

      const interp = slerpVec3(a.center, b.center, cart.t);
      cart.dir.set(interp.x, interp.y, interp.z).normalize();

      const hA = getTileSurfaceHeight(tA, a);
      const hB = getTileSurfaceHeight(tB, b);
      // Slight arch lift near midpoint where the arched stone bridge sits!
      const bridgeLift = Math.sin(cart.t * Math.PI) * 0.012;
      const r = PLANET_RADIUS + hA * (1 - cart.t) + hB * cart.t + 0.005 + bridgeLift;
      this.tmpPos.copy(cart.dir).multiplyScalar(r);

      const sign = cart.direction;
      this.tmpFwd.set(
        (b.center.x - a.center.x) * sign,
        (b.center.y - a.center.y) * sign,
        (b.center.z - a.center.z) * sign
      );
      this.tmpFwd.addScaledVector(cart.dir, -this.tmpFwd.dot(cart.dir)).normalize();
      this.tmpRight.crossVectors(cart.dir, this.tmpFwd).normalize();

      const basis = this.tmpMat.makeBasis(this.tmpRight, cart.dir, this.tmpFwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      // Gentle wagon bob
      const bob = Math.abs(Math.sin(elapsed * 9.0 + i * 2.1)) * 0.002;
      this.tmpPos.addScaledVector(cart.dir, bob);
      this.tmpScale.setScalar(1.0);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.cartBodyMesh.setMatrixAt(i, this.tmpMat);

      // Glowing lantern orb perched at front of cart
      this.tmpPos2
        .copy(this.tmpPos)
        .addScaledVector(cart.dir, 0.022)
        .addScaledVector(this.tmpFwd, 0.014);
      this.tmpScale.setScalar(0.95);
      this.tmpMat.compose(this.tmpPos2, this.tmpQuat, this.tmpScale);
      this.cartLanternMesh.setMatrixAt(i, this.tmpMat);
    }

    if (count > 0) {
      this.cartBodyMesh.instanceMatrix.needsUpdate = true;
      this.cartLanternMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateRipplesAndWhales(dt: number): void {
    if (this.deepReefTileIds.length > 0) {
      this.whaleTimer -= dt;
      if (this.whaleTimer <= 0 && this.ripples.length < 110) {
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
    const maxCount = this.rippleMesh.instanceMatrix.count;
    for (let i = 0; i < this.ripples.length; i++) {
      const rp = this.ripples[i];
      rp.age += dt;
      if (rp.age >= rp.maxAge) continue;

      if (writeIdx < maxCount) {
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
    }

    this.ripples.length = writeIdx;
    this.rippleMesh.count = writeIdx;
    if (writeIdx > 0) this.rippleMesh.instanceMatrix.needsUpdate = true;
  }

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

        if (this.ripples.length < 110) {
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

      this.tmpDir
        .copy(d.originDir)
        .addScaledVector(d.tangentDir, along / waterR)
        .normalize();
      this.tmpPos.copy(this.tmpDir).multiplyScalar(waterR + height);

      const pitchSlope = (Math.cos(t * Math.PI) * (d.arcHeight * Math.PI)) / d.arcLength;
      this.tmpFwd
        .copy(d.tangentDir)
        .addScaledVector(this.tmpDir, pitchSlope)
        .normalize();
      this.tmpRight.crossVectors(this.tmpDir, this.tmpFwd).normalize();
      const localUp = this.tmpPos2.crossVectors(this.tmpFwd, this.tmpRight).normalize();

      const basis = this.tmpMat.makeBasis(this.tmpRight, localUp, this.tmpFwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      if (t > 0.88 && !d.splashedEnd && this.ripples.length < 110) {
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
        this.dolphins[writeIdx] = d;
        writeIdx++;
      }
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
    const windMult = this.activeWorldEvent === 'monsoon_winds' ? 1.8 : 1.0;

    for (let i = 0; i < count; i++) {
      const b = this.balloons[i];
      const wind = tradeWindDirection({ x: b.dir.x, y: b.dir.y, z: b.dir.z });
      b.dir.x += wind.x * b.speed * windMult * dt;
      b.dir.y += wind.y * b.speed * windMult * dt;
      b.dir.z += wind.z * b.speed * windMult * dt;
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

    const smokeWind = this.activeWorldEvent === 'monsoon_winds' ? 0.042 : 0.02;
    let writeIdx = 0;
    for (let i = 0; i < this.smoke.length; i++) {
      const s = this.smoke[i];
      s.age += dt;
      if (s.age >= s.maxAge) continue;

      const t = s.age / s.maxAge;
      const wind = tradeWindDirection({ x: s.normal.x, y: s.normal.y, z: s.normal.z });
      s.pos.addScaledVector(s.normal, 0.045 * dt);
      s.pos.x += wind.x * smokeWind * dt;
      s.pos.y += wind.y * smokeWind * dt;
      s.pos.z += wind.z * smokeWind * dt;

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
        this.embers[writeIdx] = e;
        writeIdx++;
      }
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

  private updateSnowFlurries(elapsed: number): void {
    const count = Math.min(this.snowflakes.length, this.snowMesh.instanceMatrix.count);
    this.snowMesh.count = count;
    if (count === 0) return;

    for (let i = 0; i < count; i++) {
      const sf = this.snowflakes[i];
      const cell = this.cells[sf.tileId];
      const tile = this.tiles[sf.tileId];
      if (!cell || !tile) continue;

      const cycle = (sf.phase + elapsed * sf.speed) % 1.0;
      const surfH = getTileSurfaceHeight(tile, cell);
      const altitude = PLANET_RADIUS + surfH + 0.02 + (1 - cycle) * 0.28;

      const swirlU = sf.uOff + Math.sin(elapsed * 1.6 + sf.phase * 12.0) * 0.024;
      const swirlV = sf.vOff + Math.cos(elapsed * 1.3 + sf.phase * 10.0) * 0.024;

      this.tmpPos
        .set(cell.center.x, cell.center.y, cell.center.z)
        .multiplyScalar(altitude)
        .addScaledVector(
          this.tmpRight.set(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z),
          swirlU
        )
        .addScaledVector(
          this.tmpFwd.set(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z),
          swirlV
        );

      const env = Math.sin(cycle * Math.PI);
      this.tmpQuat.setFromAxisAngle(this.up, elapsed * 1.8 + sf.phase * 6.0);
      this.tmpScale.setScalar(Math.max(0.05, sf.scale * env));
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.snowMesh.setMatrixAt(i, this.tmpMat);
    }

    this.snowMesh.instanceMatrix.needsUpdate = true;
  }

  private updatePollenMotes(elapsed: number, nightFactor: number): void {
    const dayVisibility = Math.max(0, 1 - nightFactor * 1.35);
    const count =
      dayVisibility > 0.05
        ? Math.min(this.pollenMotes.length, this.pollenMesh.instanceMatrix.count)
        : 0;
    this.pollenMesh.count = count;
    this.pollenMat.opacity = dayVisibility * 0.85;
    if (count === 0) return;

    for (let i = 0; i < count; i++) {
      const pm = this.pollenMotes[i];
      const ang = elapsed * pm.speed + pm.phase;
      const u = Math.cos(ang) * pm.radiusSpread;
      const v = Math.sin(ang * 0.85 + pm.phase) * pm.radiusSpread;
      const lift = 0.02 + (Math.sin(elapsed * 1.4 + pm.phase) * 0.5 + 0.5) * 0.065;

      this.tmpPos
        .copy(pm.originDir)
        .multiplyScalar(pm.baseRadius + lift)
        .addScaledVector(pm.tanU, u)
        .addScaledVector(pm.tanV, v);

      const pulse = 0.55 + Math.sin(elapsed * 3.2 + pm.phase) * 0.45;
      this.tmpQuat.identity();
      this.tmpScale.setScalar(pulse * dayVisibility);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.pollenMesh.setMatrixAt(i, this.tmpMat);
    }

    this.pollenMesh.instanceMatrix.needsUpdate = true;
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
      this.cartBodyMesh,
      this.cartLanternMesh,
      this.snowMesh,
      this.pollenMesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
