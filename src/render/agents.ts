import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import { findNearestTile, findTilePath, slerpVec3, tradeWindDirection } from '../math/spherical';
import type { EraWonder, TileCell, TileState, Vec3, WeatherMode } from '../sim/types';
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
  const hull = new THREE.BoxGeometry(0.018, 0.01, 0.044);
  hull.translate(0, 0.005, 0);
  const sail = new THREE.ConeGeometry(0.016, 0.042, 3);
  sail.translate(0, 0.028, 0.002);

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
  // Crisp low-poly V-wing silhouette facing +Z
  const positions = new Float32Array([
    // Left wing
    0, 0, 0.014,
    -0.024, 0.007, -0.006,
    0, 0, -0.01,
    // Right wing
    0, 0, 0.014,
    0, 0, -0.01,
    0.024, 0.007, -0.006,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function createBalloonGeometry(): THREE.BufferGeometry {
  const env = new THREE.SphereGeometry(0.028, 8, 6);
  env.scale(0.92, 1.15, 0.92);
  env.translate(0, 0.044, 0);
  const basket = new THREE.BoxGeometry(0.012, 0.01, 0.012);
  basket.translate(0, 0.005, 0);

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
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly fireflyMesh: THREE.InstancedMesh;

  private clouds: CloudAgent[] = [];
  private birds: BirdAgent[] = [];
  private boats: SailboatAgent[] = [];
  private balloons: BalloonAgent[] = [];
  private smoke: SmokeParticle[] = [];
  private ripples: RippleEffect[] = [];
  private fireflies: FireflyAgent[] = [];

  private villageTileIds: number[] = [];
  private canopyTileIds: number[] = [];
  private harborTileIds: number[] = [];
  private deepReefTileIds: number[] = [];
  private meadowTileIds: number[] = [];

  private smokeSpawnTimer = 0;
  private whaleTimer = 0;
  private birdWonderUnlocked = false;
  private balloonWonderUnlocked = false;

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

    // 1. Clouds (fluffy instanced puff clusters)
    const puffGeo = new THREE.DodecahedronGeometry(0.052, 0);
    const puffMat = new THREE.MeshStandardMaterial({
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
      transparent: true,
      opacity: 0.88,
    });
    this.cloudMesh = this.makeInstanced(puffGeo, puffMat, 96);

    // 2. Rain streaks
    const rainGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 0.085, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#9fd8ff',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.rainMesh = this.makeInstanced(rainGeo, rainMat, 120);

    // 3. Flapping Bird Flocks
    const birdGeo = createBirdGeometry();
    const birdMat = new THREE.MeshStandardMaterial({
      color: '#fdf9f0',
      roughness: 0.6,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    this.birdMesh = this.makeInstanced(birdGeo, birdMat, 48);

    // 4. Pathfinding Sailboats
    const boatGeo = createSailboatGeometry();
    const boatMat = new THREE.MeshStandardMaterial({
      color: '#fffaf0',
      roughness: 0.55,
      flatShading: true,
    });
    this.boatMesh = this.makeInstanced(boatGeo, boatMat, 16);

    // 5. Sailboat Wake Rings & Deep-Ocean Whale Ripples
    const rippleGeo = new THREE.RingGeometry(0.016, 0.025, 14);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: '#e8faff',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rippleMesh = this.makeInstanced(rippleGeo, rippleMat, 80);

    // 6. Hot Air Balloons
    const balloonGeo = createBalloonGeometry();
    const balloonMat = new THREE.MeshStandardMaterial({
      roughness: 0.65,
      flatShading: true,
    });
    this.balloonMesh = this.makeInstanced(balloonGeo, balloonMat, 12);

    // 7. Chimney Smoke Wisps
    const smokeGeo = new THREE.DodecahedronGeometry(0.012, 0);
    const smokeMat = new THREE.MeshBasicMaterial({
      color: '#e5e9f0',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.smokeMesh = this.makeInstanced(smokeGeo, smokeMat, 64);

    // 8. Night Fireflies & Wish Celebration Sparkles
    const fireflyGeo = new THREE.OctahedronGeometry(0.01, 0);
    const fireflyMat = new THREE.MeshBasicMaterial({
      color: '#ffe878',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflyMesh = this.makeInstanced(fireflyGeo, fireflyMat, 120);

    this.cloudMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.balloonMesh.setColorAt(0, new THREE.Color(0xffffff));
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
        altitude: PLANET_RADIUS + 0.34 + rng() * 0.09,
        speed: 0.085 + rng() * 0.055,
        scale: 0.75 + rng() * 0.45,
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

  public syncWorld(tiles: readonly TileState[], wonders: readonly EraWonder[]): void {
    this.tiles = tiles;
    this.birdWonderUnlocked = wonders.some((w) => w.id === 'bird_flocks' && w.unlocked);
    this.balloonWonderUnlocked = wonders.some((w) => w.id === 'hot_air_balloons' && w.unlocked);

    this.villageTileIds = [];
    this.canopyTileIds = [];
    this.harborTileIds = [];
    this.deepReefTileIds = [];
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
   * Releases a celebratory burst of golden fireflies over a tile (e.g. World Wish completed).
   */
  public triggerWishCelebration(tileId: number): void {
    const cell = this.cells[tileId];
    if (!cell) return;
    const rng = mulberry32(tileId * 77 + Math.floor(performance.now()));
    const normal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z);
    const u = new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z);
    const v = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z);

    for (let i = 0; i < 22; i++) {
      const angle = rng() * Math.PI * 2;
      const spread = 0.08 + rng() * 0.22;
      const vel = new THREE.Vector3()
        .addScaledVector(u, Math.cos(angle) * spread)
        .addScaledVector(v, Math.sin(angle) * spread)
        .addScaledVector(normal, 0.14 + rng() * 0.24);

      this.fireflies.push({
        originDir: normal.clone(),
        altitude: PLANET_RADIUS + 0.08,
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
    const targetCount =
      this.canopyTileIds.length > 0
        ? Math.min(28, this.canopyTileIds.length * 4 + (this.birdWonderUnlocked ? 10 : 0))
        : this.birdWonderUnlocked
          ? 12
          : 0;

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
          (rng() - 0.5) * 0.18
        )
        .normalize();
      const vel = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z)
        .multiplyScalar(0.24)
        .normalize();

      this.birds.push({
        dir,
        vel,
        homeTileId,
        altitude: PLANET_RADIUS + 0.17 + rng() * 0.07,
        phase: rng() * Math.PI * 2,
        migrateTimer: 6 + rng() * 10,
      });
    }
  }

  private reconcileBoats(): void {
    const targetCount = Math.min(10, this.harborTileIds.length * 2);
    while (this.boats.length > targetCount) this.boats.pop();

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
      });
    }
  }

  private computeBoatRoute(startHarborId: number): number[] | null {
    const isOcean = (id: number) => this.tiles[id]?.biome === 'ocean';

    // Try finding a route to another Harbor across Ocean tiles
    if (this.harborTileIds.length >= 2) {
      const candidates = this.harborTileIds.filter((id) => id !== startHarborId);
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      const route = findTilePath(this.cells, startHarborId, target, isOcean);
      if (route && route.length >= 2) {
        // Strip land harbor endpoints to sail right between coastal ocean tiles if possible
        const oceanOnly = route.filter((id) => isOcean(id));
        if (oceanOnly.length >= 2) {
          return [...oceanOnly, ...oceanOnly.slice(0, -1).reverse()];
        }
        return [...route, ...route.slice(0, -1).reverse()];
      }
    }

    // Fallback: patrol adjacent ocean cove around this harbor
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
        altitude: PLANET_RADIUS + 0.25 + (idx % 3) * 0.04,
        speed: 0.045 + (idx % 4) * 0.012,
        phase: idx * 1.4,
        color: palette[idx % palette.length],
      });
    }
  }

  private reconcileAmbientFireflies(): void {
    // Keep burst fireflies intact, refresh ambient fireflies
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
        altitude: PLANET_RADIUS + 0.075 + rng() * 0.05,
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

    this.updateCloudsAndRain(clampedDt, elapsed);
    this.updateBirds(clampedDt, elapsed);
    this.updateBoats(clampedDt);
    this.updateRipplesAndWhales(clampedDt);
    this.updateBalloons(clampedDt, elapsed);
    this.updateChimneySmoke(clampedDt);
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

      // Inspect tile underneath cloud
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

      // Build tangent frame for cloud puffs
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

      // Emit rain streaks directly below raining clouds
      if (c.isRaining) {
        const streakCount = forceRain ? 8 : 5;
        for (let s = 0; s < streakCount; s++) {
          if (rainIdx >= this.rainMesh.instanceMatrix.count) break;
          const phase = (elapsed * 3.4 + i * 0.37 + s * 0.21) % 1.0;
          const r = c.altitude - 0.04 - phase * 0.24;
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

      // Gentle orbit force around home canopy in tangent plane
      const toHome = target.clone().sub(b.dir);
      // Tangent projection
      toHome.addScaledVector(b.dir, -toHome.dot(b.dir));
      const orbitTangent = new THREE.Vector3().crossVectors(b.dir, toHome);

      b.vel.addScaledVector(toHome, 1.45 * dt);
      b.vel.addScaledVector(orbitTangent, 0.75 * dt);
      // Keep velocity tangent to sphere
      b.vel.addScaledVector(b.dir, -b.vel.dot(b.dir));
      if (b.vel.lengthSq() > 1e-6) {
        b.vel.normalize().multiplyScalar(0.26);
      }

      b.dir.addScaledVector(b.vel, dt).normalize();

      const r = b.altitude + Math.sin(elapsed * 2.5 + b.phase) * 0.014;
      this.tmpPos.copy(b.dir).multiplyScalar(r);

      const fwd = this.tmpFwd.copy(b.vel).normalize();
      const right = this.tmpRight.crossVectors(b.dir, fwd).normalize();
      const basis = new THREE.Matrix4().makeBasis(right, b.dir, fwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      // Wing flap oscillation
      const flap = 0.45 + Math.abs(Math.sin(elapsed * 13.0 + b.phase)) * 1.1;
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

      const r = PLANET_RADIUS + OCEAN_WATER_HEIGHT + 0.004;
      this.tmpPos.copy(boat.dir).multiplyScalar(r);

      const fwd = this.tmpFwd.copy(boat.heading);
      fwd.addScaledVector(boat.dir, -fwd.dot(boat.dir)).normalize();
      const right = this.tmpRight.crossVectors(boat.dir, fwd).normalize();
      const basis = new THREE.Matrix4().makeBasis(right, boat.dir, fwd);
      this.tmpQuat.setFromRotationMatrix(basis);

      this.tmpScale.setScalar(1.0);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.boatMesh.setMatrixAt(i, this.tmpMat);

      // Spawn wake rings behind sailboat
      boat.wakeTimer -= dt;
      if (boat.wakeTimer <= 0 && this.ripples.length < 75) {
        boat.wakeTimer = 0.55;
        this.ripples.push({
          dir: boat.dir.clone(),
          age: 0,
          maxAge: 1.5,
          maxScale: 1.9,
          radius: PLANET_RADIUS + OCEAN_WATER_HEIGHT + 0.005,
        });
      }
    }

    if (count > 0) this.boatMesh.instanceMatrix.needsUpdate = true;
  }

  private updateRipplesAndWhales(dt: number): void {
    // Periodic deep-ocean whale breach ripples on deep_reef tiles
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
          maxScale: 4.2,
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
      // Fade via slight scale taper at very end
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
          const r = PLANET_RADIUS + getTileSurfaceHeight(tile, cell) + 0.065;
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
      s.pos.addScaledVector(s.normal, 0.042 * dt);
      s.pos.x += wind.x * 0.018 * dt;
      s.pos.y += wind.y * 0.018 * dt;
      s.pos.z += wind.z * 0.018 * dt;

      const scale = (0.45 + t * 1.1) * (1 - t);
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
          const scale = (1 - t) * 1.4;
          this.tmpQuat.identity();
          this.tmpScale.setScalar(scale);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.fireflyMesh.setMatrixAt(writeIdx, this.tmpMat);
          writeIdx++;
        }
        this.fireflies[writeIdx - 1 >= 0 ? i : i] = f;
      } else if (nightFactor > 0.18 && writeIdx < maxCount) {
        const pulse = Math.sin(elapsed * 3.5 * f.speed + f.phase) * 0.5 + 0.5;
        const scale = pulse * nightFactor * 0.85;
        const hover = Math.sin(elapsed * 1.8 + f.phase) * 0.018;
        this.tmpPos.copy(f.originDir).multiplyScalar(f.altitude + hover);
        this.tmpQuat.identity();
        this.tmpScale.setScalar(scale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.fireflyMesh.setMatrixAt(writeIdx, this.tmpMat);
        writeIdx++;
      }
    }

    // Prune expired burst fireflies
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
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
