import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import type { BiomeType, SynergyLink, TileCell, TileState } from '../sim/types';
import { PLANET_RADIUS, getTileSurfaceHeight } from './tileMeshes';

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  normal: THREE.Vector3;
  age: number;
  maxAge: number;
  baseScale: number;
  color: THREE.Color;
  gravity: number;
}

interface ShockwaveRing {
  dir: THREE.Vector3;
  radius: number;
  age: number;
  maxAge: number;
  maxScale: number;
  color: THREE.Color;
}

interface ShootingStar {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  length: number;
}

const SYNERGY_ARC_VERTEX_SHADER = /* glsl */ `
attribute vec3 aColor;
varying vec2 vUv;
varying vec3 vColor;

void main() {
  vUv = uv;
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SYNERGY_ARC_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec3 vColor;

void main() {
  // Soft tapered edges across ribbon width (vUv.y in 0..1)
  float crossFade = sin(vUv.y * 3.14159265);
  crossFade = pow(max(crossFade, 0.0), 0.75);

  // Soft fade at arc endpoints
  float endFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);

  // Flowing energy pulses streaming from source to neighbor
  float pulse1 = sin((vUv.x * 14.0 - uTime * 5.2)) * 0.5 + 0.5;
  float pulse2 = sin((vUv.x * 26.0 - uTime * 8.0)) * 0.5 + 0.5;
  float glow = 0.55 + 0.55 * pow(pulse1, 2.2) + 0.35 * pow(pulse2, 3.0);

  vec3 col = vColor * (0.95 + glow * 0.55);
  float alpha = clamp(crossFade * endFade * (0.58 + 0.42 * glow), 0.0, 1.0);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const BIOME_PARTICLE_COLORS: Record<BiomeType, readonly string[]> = {
  ocean: ['#45e0d4', '#b8f8ff', '#2696c9'],
  meadow: ['#7fe078', '#ffe066', '#a5f086'],
  forest: ['#3db564', '#66d17a', '#26824b'],
  mountain: ['#c8d6e5', '#eaf4fc', '#8c98a8'],
  desert: ['#f5cc7a', '#e0a458', '#ffe3a8'],
  village: ['#f5c17d', '#e67855', '#ffe6a3'],
  windmill: ['#f7dc79', '#ffffff', '#b8e685'],
  observatory: ['#a89cff', '#e0d9ff', '#6be6ff'],
  volcano: ['#ff6b2b', '#ffbe3b', '#ff3b1f'],
  sanctuary: ['#6ef7e8', '#c494ff', '#ffffff'],
};

const EVOLUTION_GOLD_COLORS = ['#ffe169', '#fff5b8', '#ffae33', '#ffffff'];

const ARC_KIND_COLORS = {
  synergy: new THREE.Color('#4df2a6'),
  evolution: new THREE.Color('#ffd84d'),
  ley: new THREE.Color('#c084fc'),
};

export class VfxSystem {
  /** Attached to planetPivot (rotates with planet). */
  public readonly planetGroup = new THREE.Group();
  /** Attached to scene root (space backdrop, does not rotate with planet). */
  public readonly spaceGroup = new THREE.Group();

  private readonly cells: readonly TileCell[] = PLANET_GRID;

  // 1. 3D Curved Synergy Arcs (1 draw call)
  private readonly arcMesh: THREE.Mesh;
  private readonly arcUniforms: { uTime: { value: number } };

  // 2. Pooled Placement Particle Bursts (1 draw call)
  private readonly particleMesh: THREE.InstancedMesh;
  private particles: BurstParticle[] = [];

  // 3. Expanding Tangent-Aligned Surface Shockwave Rings (1 draw call)
  private readonly shockwaveMesh: THREE.InstancedMesh;
  private shockwaves: ShockwaveRing[] = [];

  // 4. Periodic Shooting Stars in deep space (1 draw call)
  private readonly shootingStarMesh: THREE.InstancedMesh;
  private shootingStars: ShootingStar[] = [];
  private nextShootingStarTimer = 2.8;

  // Reusable scratch objects
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpP0 = new THREE.Vector3();
  private readonly tmpP1 = new THREE.Vector3();
  private readonly tmpP2 = new THREE.Vector3();
  private readonly tmpPt = new THREE.Vector3();
  private readonly tmpNext = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpRad = new THREE.Vector3();

  constructor() {
    this.planetGroup.name = 'PlanetVfx';
    this.spaceGroup.name = 'SpaceVfx';

    // 1. 3D Curved Synergy Arcs
    this.arcUniforms = { uTime: { value: 0 } };
    const arcMat = new THREE.ShaderMaterial({
      uniforms: this.arcUniforms,
      vertexShader: SYNERGY_ARC_VERTEX_SHADER,
      fragmentShader: SYNERGY_ARC_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.arcMesh = new THREE.Mesh(new THREE.BufferGeometry(), arcMat);
    this.arcMesh.visible = false;
    this.arcMesh.frustumCulled = false;
    this.planetGroup.add(this.arcMesh);

    // 2. Pooled Particle Bursts
    const partGeo = new THREE.OctahedronGeometry(0.017, 0);
    const partMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, 220);
    this.particleMesh.count = 0;
    this.particleMesh.frustumCulled = false;
    this.particleMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.planetGroup.add(this.particleMesh);

    // 3. Expanding Surface Shockwave Rings
    const ringGeo = new THREE.RingGeometry(0.042, 0.056, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shockwaveMesh = new THREE.InstancedMesh(ringGeo, ringMat, 24);
    this.shockwaveMesh.count = 0;
    this.shockwaveMesh.frustumCulled = false;
    this.shockwaveMesh.setColorAt(0, new THREE.Color(0xffffff));
    this.planetGroup.add(this.shockwaveMesh);

    // 4. Periodic Shooting Stars
    const starGeo = new THREE.ConeGeometry(0.032, 1.35, 5);
    starGeo.rotateX(Math.PI / 2); // Tip points along +Z
    const starMat = new THREE.MeshBasicMaterial({
      color: '#dff4ff',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shootingStarMesh = new THREE.InstancedMesh(starGeo, starMat, 6);
    this.shootingStarMesh.count = 0;
    this.shootingStarMesh.frustumCulled = false;
    this.spaceGroup.add(this.shootingStarMesh);
  }

  /**
   * Builds curved 3D glowing Bezier energy arcs connecting previewed tile to synergistic neighbors.
   */
  public setSynergyLinks(
    links: readonly SynergyLink[],
    tiles: readonly TileState[] | null = null
  ): void {
    if (!links || links.length === 0) {
      this.arcMesh.visible = false;
      return;
    }

    const segments = 16;
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    for (let l = 0; l < links.length; l++) {
      const link = links[l];
      const cellA = this.cells[link.fromTileId];
      const cellB = this.cells[link.toTileId];
      if (!cellA || !cellB || link.fromTileId === link.toTileId) continue;

      const hA = tiles?.[cellA.id] ? getTileSurfaceHeight(tiles[cellA.id], cellA) : 0.04;
      const hB = tiles?.[cellB.id] ? getTileSurfaceHeight(tiles[cellB.id], cellB) : 0.04;
      const rA = PLANET_RADIUS + hA + 0.035;
      const rB = PLANET_RADIUS + hB + 0.035;

      this.tmpP0.set(cellA.center.x * rA, cellA.center.y * rA, cellA.center.z * rA);
      this.tmpP2.set(cellB.center.x * rB, cellB.center.y * rB, cellB.center.z * rB);

      const chordDist = this.tmpP0.distanceTo(this.tmpP2);
      const archLift = Math.min(0.42, 0.16 + chordDist * 0.28);
      this.tmpP1
        .copy(this.tmpP0)
        .add(this.tmpP2)
        .normalize()
        .multiplyScalar(PLANET_RADIUS + Math.max(hA, hB) + archLift);

      const arcColor = ARC_KIND_COLORS[link.kind] ?? ARC_KIND_COLORS.synergy;
      const halfWidth = link.kind === 'evolution' ? 0.022 : link.kind === 'ley' ? 0.02 : 0.016;

      // Build 2 crossed ribbon planes per arc so it looks volumetric from every camera angle
      for (let plane = 0; plane < 2; plane++) {
        for (let s = 0; s <= segments; s++) {
          const t = s / segments;
          const omt = 1 - t;

          // Quadratic Bezier point
          this.tmpPt
            .set(0, 0, 0)
            .addScaledVector(this.tmpP0, omt * omt)
            .addScaledVector(this.tmpP1, 2 * omt * t)
            .addScaledVector(this.tmpP2, t * t);

          // Derivative / tangent
          this.tmpTan
            .set(0, 0, 0)
            .addScaledVector(this.tmpP0, -2 * omt)
            .addScaledVector(this.tmpP1, 2 * (1 - 2 * t))
            .addScaledVector(this.tmpP2, 2 * t)
            .normalize();

          this.tmpRad.copy(this.tmpPt).normalize();
          if (plane === 0) {
            this.tmpSide.crossVectors(this.tmpTan, this.tmpRad).normalize();
          } else {
            // Vertical ribbon aligned with radial outward direction
            this.tmpSide.copy(this.tmpRad);
          }

          const widthTaper = halfWidth * (0.65 + 0.55 * Math.sin(t * Math.PI));

          // Left vertex
          this.tmpNext.copy(this.tmpPt).addScaledVector(this.tmpSide, -widthTaper);
          positions.push(this.tmpNext.x, this.tmpNext.y, this.tmpNext.z);
          uvs.push(t, 0);
          colors.push(arcColor.r, arcColor.g, arcColor.b);

          // Right vertex
          this.tmpNext.copy(this.tmpPt).addScaledVector(this.tmpSide, widthTaper);
          positions.push(this.tmpNext.x, this.tmpNext.y, this.tmpNext.z);
          uvs.push(t, 1);
          colors.push(arcColor.r, arcColor.g, arcColor.b);

          if (s < segments) {
            const a = vertOffset + s * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            indices.push(a, b, c, b, d, c);
          }
        }
        vertOffset += (segments + 1) * 2;
      }
    }

    if (positions.length === 0) {
      this.arcMesh.visible = false;
      return;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);

    this.arcMesh.geometry.dispose();
    this.arcMesh.geometry = geo;
    this.arcMesh.visible = true;
  }

  /**
   * Spawns a biome-themed 3D particle burst + tangent surface shockwave ring.
   */
  public spawnPlacementBurst(
    tileId: number,
    biome: BiomeType,
    isEvolution = false,
    tiles: readonly TileState[] | null = null
  ): void {
    const cell = this.cells[tileId];
    if (!cell) return;

    const surfH = tiles?.[tileId] ? getTileSurfaceHeight(tiles[tileId], cell) : 0.045;
    const baseR = PLANET_RADIUS + surfH + 0.025;
    const normal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z);
    const u = new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z);
    const v = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z);
    const rng = mulberry32(tileId * 1337 + Math.floor(performance.now() * 10));

    const palette = BIOME_PARTICLE_COLORS[biome] ?? BIOME_PARTICLE_COLORS.meadow;
    const count = isEvolution ? 24 : 18;

    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 218) this.particles.shift();
      const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const radialSpeed = 0.24 + rng() * 0.26;
      const liftSpeed = 0.28 + rng() * 0.32;

      const vel = new THREE.Vector3()
        .addScaledVector(u, Math.cos(angle) * radialSpeed)
        .addScaledVector(v, Math.sin(angle) * radialSpeed)
        .addScaledVector(normal, liftSpeed);

      const pos = normal
        .clone()
        .multiplyScalar(baseR)
        .addScaledVector(u, Math.cos(angle) * 0.03)
        .addScaledVector(v, Math.sin(angle) * 0.03);

      const hex = palette[Math.floor(rng() * palette.length)];
      this.particles.push({
        pos,
        vel,
        normal: normal.clone(),
        age: 0,
        maxAge: 0.65 + rng() * 0.45,
        baseScale: 0.75 + rng() * 0.65,
        color: new THREE.Color(hex),
        gravity: 0.75,
      });
    }

    // Shockwave ring on placement
    this.spawnShockwave(tileId, palette[0], isEvolution ? 4.4 : 3.1, isEvolution ? 0.85 : 0.6, tiles);

    // Extra golden starbursts + outer ring when an Evolution triggers!
    if (isEvolution) {
      for (let i = 0; i < 16; i++) {
        if (this.particles.length >= 218) this.particles.shift();
        const angle = (i / 16) * Math.PI * 2 + rng() * 0.2;
        const radialSpeed = 0.34 + rng() * 0.22;
        const liftSpeed = 0.42 + rng() * 0.32;
        const vel = new THREE.Vector3()
          .addScaledVector(u, Math.cos(angle) * radialSpeed)
          .addScaledVector(v, Math.sin(angle) * radialSpeed)
          .addScaledVector(normal, liftSpeed);

        const hex = EVOLUTION_GOLD_COLORS[i % EVOLUTION_GOLD_COLORS.length];
        this.particles.push({
          pos: normal.clone().multiplyScalar(baseR + 0.02),
          vel,
          normal: normal.clone(),
          age: 0,
          maxAge: 0.9 + rng() * 0.4,
          baseScale: 1.05 + rng() * 0.55,
          color: new THREE.Color(hex),
          gravity: 0.45,
        });
      }
      this.spawnShockwave(tileId, '#ffd84d', 5.2, 0.95, tiles);
    }
  }

  /**
   * Spawns a dramatic cyan-sapphire rainstorm burst + dual shockwave for the Raincaller power.
   */
  public spawnRaincallerStrike(
    tileId: number,
    tiles: readonly TileState[] | null = null
  ): void {
    const cell = this.cells[tileId];
    if (!cell) return;

    this.spawnShockwave(tileId, '#5ce6ff', 5.6, 1.05, tiles);
    this.spawnShockwave(tileId, '#a8f2ff', 3.6, 0.75, tiles);

    const surfH = tiles?.[tileId] ? getTileSurfaceHeight(tiles[tileId], cell) : 0.045;
    const baseR = PLANET_RADIUS + surfH + 0.04;
    const normal = new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z);
    const u = new THREE.Vector3(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z);
    const v = new THREE.Vector3(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z);
    const rng = mulberry32(tileId * 911 + Math.floor(performance.now()));

    const rainPalette = ['#5ce6ff', '#a8f2ff', '#4df2b8', '#ffffff'];
    for (let i = 0; i < 28; i++) {
      if (this.particles.length >= 218) this.particles.shift();
      const angle = rng() * Math.PI * 2;
      const spread = 0.04 + rng() * 0.16;
      const vel = new THREE.Vector3()
        .addScaledVector(u, Math.cos(angle) * (0.28 + rng() * 0.25))
        .addScaledVector(v, Math.sin(angle) * (0.28 + rng() * 0.25))
        .addScaledVector(normal, 0.35 + rng() * 0.28);

      const pos = normal
        .clone()
        .multiplyScalar(baseR)
        .addScaledVector(u, Math.cos(angle) * spread)
        .addScaledVector(v, Math.sin(angle) * spread);

      this.particles.push({
        pos,
        vel,
        normal: normal.clone(),
        age: 0,
        maxAge: 0.8 + rng() * 0.45,
        baseScale: 0.9 + rng() * 0.5,
        color: new THREE.Color(rainPalette[i % rainPalette.length]),
        gravity: 0.6,
      });
    }
  }

  public spawnShockwave(
    tileId: number,
    colorHex: string,
    maxScale = 3.4,
    duration = 0.7,
    tiles: readonly TileState[] | null = null
  ): void {
    const cell = this.cells[tileId];
    if (!cell) return;
    if (this.shockwaves.length >= 24) this.shockwaves.shift();

    const surfH = tiles?.[tileId] ? getTileSurfaceHeight(tiles[tileId], cell) : 0.04;
    this.shockwaves.push({
      dir: new THREE.Vector3(cell.center.x, cell.center.y, cell.center.z).normalize(),
      radius: PLANET_RADIUS + surfH + 0.018,
      age: 0,
      maxAge: duration,
      maxScale,
      color: new THREE.Color(colorHex),
    });
  }

  public resetForNewWorld(): void {
    this.particles = [];
    this.shockwaves = [];
    this.particleMesh.count = 0;
    this.shockwaveMesh.count = 0;
    this.arcMesh.visible = false;
  }

  public update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.arcUniforms.uTime.value = elapsed;

    this.updateParticles(clampedDt);
    this.updateShockwaves(clampedDt);
    this.updateShootingStars(clampedDt);
  }

  private updateParticles(dt: number): void {
    let writeIdx = 0;
    const maxCount = this.particleMesh.instanceMatrix.count;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) continue;

      // Radial gravity pulling gently toward planet surface
      p.vel.addScaledVector(p.normal, -p.gravity * dt);
      p.pos.addScaledVector(p.vel, dt);

      const t = p.age / p.maxAge;
      const scale = p.baseScale * (1 - t * t);

      if (writeIdx < maxCount) {
        this.tmpQuat.setFromAxisAngle(p.normal, p.age * 5.5 + i);
        this.tmpScale.setScalar(Math.max(0.01, scale));
        this.tmpMat.compose(p.pos, this.tmpQuat, this.tmpScale);
        this.particleMesh.setMatrixAt(writeIdx, this.tmpMat);
        this.particleMesh.setColorAt(writeIdx, p.color);
        writeIdx++;
      }
      this.particles[writeIdx - 1] = p;
    }

    this.particles.length = writeIdx;
    this.particleMesh.count = writeIdx;
    if (writeIdx > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateShockwaves(dt: number): void {
    let writeIdx = 0;
    const maxCount = this.shockwaveMesh.instanceMatrix.count;

    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) continue;

      const t = sw.age / sw.maxAge;
      const eased = 1 - Math.pow(1 - t, 3);
      const scale = 0.6 + eased * sw.maxScale;
      const fade = Math.max(0, 1 - t * t);

      if (writeIdx < maxCount) {
        this.tmpPos.copy(sw.dir).multiplyScalar(sw.radius + eased * 0.015);
        this.tmpQuat.setFromUnitVectors(this.up, sw.dir);
        this.tmpScale.set(scale, 1.0, scale);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.shockwaveMesh.setMatrixAt(writeIdx, this.tmpMat);
        this.tmpColor.copy(sw.color).multiplyScalar(fade);
        this.shockwaveMesh.setColorAt(writeIdx, this.tmpColor);
        writeIdx++;
      }
      this.shockwaves[writeIdx - 1] = sw;
    }

    this.shockwaves.length = writeIdx;
    this.shockwaveMesh.count = writeIdx;
    if (writeIdx > 0) {
      this.shockwaveMesh.instanceMatrix.needsUpdate = true;
      if (this.shockwaveMesh.instanceColor) this.shockwaveMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateShootingStars(dt: number): void {
    this.nextShootingStarTimer -= dt;
    if (this.nextShootingStarTimer <= 0 && this.shootingStars.length < 4) {
      this.nextShootingStarTimer = 3.2 + Math.random() * 4.5;
      // Spawn behind the planet in deep OLED space
      const startX = (Math.random() - 0.5) * 26;
      const startY = 4 + Math.random() * 14;
      const startZ = -18 - Math.random() * 14;
      const dirX = (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 10);
      const dirY = -(7 + Math.random() * 7);
      const dirZ = (Math.random() - 0.5) * 4;

      this.shootingStars.push({
        pos: new THREE.Vector3(startX, startY, startZ),
        vel: new THREE.Vector3(dirX, dirY, dirZ),
        age: 0,
        maxAge: 0.75 + Math.random() * 0.45,
        length: 1.0 + Math.random() * 0.85,
      });
    }

    let writeIdx = 0;
    const maxCount = this.shootingStarMesh.instanceMatrix.count;
    const zAxis = new THREE.Vector3(0, 0, 1);

    for (let i = 0; i < this.shootingStars.length; i++) {
      const st = this.shootingStars[i];
      st.age += dt;
      if (st.age >= st.maxAge) continue;

      st.pos.addScaledVector(st.vel, dt);
      const t = st.age / st.maxAge;
      const env = Math.sin(t * Math.PI); // smooth fade in & out

      if (writeIdx < maxCount) {
        this.tmpTan.copy(st.vel).normalize();
        this.tmpQuat.setFromUnitVectors(zAxis, this.tmpTan);
        this.tmpScale.set(env * 0.9, env * 0.9, st.length * env);
        this.tmpMat.compose(st.pos, this.tmpQuat, this.tmpScale);
        this.shootingStarMesh.setMatrixAt(writeIdx, this.tmpMat);
        writeIdx++;
      }
      this.shootingStars[writeIdx - 1] = st;
    }

    this.shootingStars.length = writeIdx;
    this.shootingStarMesh.count = writeIdx;
    if (writeIdx > 0) {
      this.shootingStarMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.arcMesh.geometry.dispose();
    (this.arcMesh.material as THREE.Material).dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.shockwaveMesh.geometry.dispose();
    (this.shockwaveMesh.material as THREE.Material).dispose();
    this.shootingStarMesh.geometry.dispose();
    (this.shootingStarMesh.material as THREE.Material).dispose();
  }
}
