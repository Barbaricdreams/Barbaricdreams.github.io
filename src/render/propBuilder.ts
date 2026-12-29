import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import type { CosmeticThemeId, EraWonder, TileCell, TileState } from '../sim/types';
import { createFoliageMaterial, type FoliageWindUniforms } from './shaders/foliageShader';
import { COSMETIC_THEMES, getCosmeticTheme, type CosmeticThemePalette } from './themes';
import { PLANET_RADIUS, getTileSurfaceHeight } from './tileMeshes';

// Chunkier ~1.68x storybook diorama scale for crisp readability at orbital portrait distance
const STORYBOOK_SCALE = 1.68;

interface AnimatedWindmill {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  spinAngle: number;
  spinSpeed: number;
  scale: number;
}

interface AnimatedObservatory {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  azimuth: number;
  speed: number;
  scale: number;
}

interface AnimatedLighthouse {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  sweepAngle: number;
  speed: number;
}

interface AnimatedCrystalRing {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  spinAngle: number;
  spinSpeed: number;
  bobPhase: number;
  scale: number;
  color: THREE.Color;
  tiltAngle: number;
}

/**
 * Simple helper to merge an array of BufferGeometries into one non-indexed BufferGeometry.
 */
function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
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
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    pos.set(pAttr.array as Float32Array, offset * 3);
    norm.set(nAttr.array as Float32Array, offset * 3);
    offset += pAttr.count;
    if (g !== geos[i]) {
      g.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

function createPineGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const tier1 = new THREE.ConeGeometry(0.036 * s, 0.068 * s, 6);
  tier1.translate(0, 0.056 * s, 0);
  const tier2 = new THREE.ConeGeometry(0.027 * s, 0.056 * s, 6);
  tier2.translate(0, 0.094 * s, 0);
  const tier3 = new THREE.ConeGeometry(0.017 * s, 0.042 * s, 6);
  tier3.translate(0, 0.126 * s, 0);
  const merged = mergeGeometries([tier1, tier2, tier3]);
  tier1.dispose();
  tier2.dispose();
  tier3.dispose();
  return merged;
}

function createBroadleafGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const main = new THREE.DodecahedronGeometry(0.035 * s, 0);
  main.translate(0, 0.072 * s, 0);
  const lobeA = new THREE.DodecahedronGeometry(0.025 * s, 0);
  lobeA.translate(0.018 * s, 0.062 * s, 0.012 * s);
  const lobeB = new THREE.DodecahedronGeometry(0.023 * s, 0);
  lobeB.translate(-0.016 * s, 0.066 * s, -0.012 * s);
  const merged = mergeGeometries([main, lobeA, lobeB]);
  main.dispose();
  lobeA.dispose();
  lobeB.dispose();
  return merged;
}

function createWindmillSailGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const parts: THREE.BufferGeometry[] = [];
  const hub = new THREE.CylinderGeometry(0.0085 * s, 0.0085 * s, 0.014 * s, 6);
  hub.rotateX(Math.PI / 2);
  parts.push(hub);

  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const blade = new THREE.BoxGeometry(0.016 * s, 0.064 * s, 0.0035 * s);
    blade.translate(0.005 * s, 0.035 * s, 0.004 * s);
    blade.rotateZ(angle);
    parts.push(blade);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createObservatoryDomeGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const dome = new THREE.SphereGeometry(0.039 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const telescope = new THREE.CylinderGeometry(0.0075 * s, 0.0095 * s, 0.046 * s, 6);
  telescope.rotateX(Math.PI * 0.28);
  telescope.translate(0, 0.033 * s, 0.025 * s);
  const merged = mergeGeometries([dome, telescope]);
  dome.dispose();
  telescope.dispose();
  return merged;
}

function createWheatGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE * 0.92;
  const parts: THREE.BufferGeometry[] = [];
  const offsets: [number, number, number][] = [
    [-0.014, 0, -0.008],
    [0.012, 0, -0.01],
    [0, 0, 0.012],
    [-0.006, 0, 0.006],
    [0.01, 0, 0.008],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const stalk = new THREE.ConeGeometry(0.006 * s, 0.044 * s, 4);
    stalk.translate(offsets[i][0] * s, 0.022 * s, offsets[i][2] * s);
    parts.push(stalk);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createLighthouseBeamGeometry(): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(0.095, 0.52, 10, 1, true);
  cone.rotateX(-Math.PI / 2);
  cone.translate(0, 0, 0.26);
  return cone;
}

function createVolcanoConeGeometry(): THREE.BufferGeometry {
  // Chunky low-poly volcanic cone with flat-top crater rim
  const cone = new THREE.CylinderGeometry(0.042, 0.135, 0.165, 7, 1);
  cone.translate(0, 0.075, 0);
  return cone;
}

function createLavaRimGeometry(): THREE.BufferGeometry {
  const rim = new THREE.TorusGeometry(0.039, 0.011, 5, 8);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.155, 0);
  const pool = new THREE.CylinderGeometry(0.036, 0.032, 0.012, 7);
  pool.translate(0, 0.15, 0);
  const merged = mergeGeometries([rim, pool]);
  rim.dispose();
  pool.dispose();
  return merged;
}

function createSanctuaryArchGeometry(): THREE.BufferGeometry {
  const leftPillar = new THREE.BoxGeometry(0.024, 0.115, 0.024);
  leftPillar.translate(-0.042, 0.057, 0);
  const rightPillar = new THREE.BoxGeometry(0.024, 0.115, 0.024);
  rightPillar.translate(0.042, 0.057, 0);
  const lintel = new THREE.BoxGeometry(0.118, 0.024, 0.03);
  lintel.translate(0, 0.122, 0);
  const plinth = new THREE.CylinderGeometry(0.078, 0.088, 0.02, 6);
  plinth.translate(0, 0.01, 0);

  const merged = mergeGeometries([leftPillar, rightPillar, lintel, plinth]);
  leftPillar.dispose();
  rightPillar.dispose();
  lintel.dispose();
  plinth.dispose();
  return merged;
}

function createCrystalRingGeometry(): THREE.BufferGeometry {
  const ring = new THREE.TorusGeometry(0.068, 0.01, 6, 14);
  ring.rotateX(Math.PI / 2);
  const crystal = new THREE.OctahedronGeometry(0.032, 0);
  crystal.scale(0.8, 1.55, 0.8);
  const merged = mergeGeometries([ring, crystal]);
  ring.dispose();
  crystal.dispose();
  return merged;
}

function createWaterfallGeometry(): THREE.BufferGeometry {
  // Curved waterfall ribbon flowing down from mountain apex (+Y) outward along +Z
  const geo = new THREE.PlaneGeometry(0.036, 0.16, 2, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); // -0.08 .. +0.08
    const t = (0.08 - y) / 0.16; // 0 at top, 1 at bottom
    // Cascade outward in Z as it falls
    const zCurve = 0.022 + Math.pow(t, 0.72) * 0.095;
    const yHeight = 0.14 * (1 - t);
    pos.setY(i, yHeight);
    pos.setZ(i, zCurve);
  }
  geo.computeVertexNormals();
  return geo;
}

const WATERFALL_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;
}
`;

const WATERFALL_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

void main() {
  // Scroll foam streaks downward along vUv.y (top=1, bottom=0)
  float flow1 = sin((vUv.y * 18.0 + uTime * 7.5) + sin(vUv.x * 12.0)) * 0.5 + 0.5;
  float flow2 = cos((vUv.y * 28.0 + uTime * 11.2) - vUv.x * 9.0) * 0.5 + 0.5;
  float edgeFade = sin(vUv.x * 3.14159265);
  float splashBottom = smoothstep(0.32, 0.0, vUv.y);

  vec3 waterCol = vec3(0.32, 0.85, 0.98);
  vec3 foamCol = vec3(0.92, 0.99, 1.0);
  float foamMask = clamp(pow(flow1 * 0.65 + flow2 * 0.35, 1.6) + splashBottom * 0.75, 0.0, 1.0);
  vec3 col = mix(waterCol, foamCol, foamMask * 0.82);

  float alpha = clamp(edgeFade * (0.68 + foamMask * 0.32), 0.0, 0.96);
  gl_FragColor = vec4(col, alpha);
}
`;

export class PropBuilder {
  public readonly group = new THREE.Group();
  public readonly foliageUniforms: FoliageWindUniforms[] = [];

  private readonly cells: readonly TileCell[] = PLANET_GRID;
  private theme: CosmeticThemePalette = COSMETIC_THEMES.classic;
  private lastTiles: readonly TileState[] = [];
  private lastWonders: readonly EraWonder[] = [];

  private readonly trunksMesh: THREE.InstancedMesh;
  private readonly broadleafMesh: THREE.InstancedMesh;
  private readonly pineMesh: THREE.InstancedMesh;
  private readonly rocksMesh: THREE.InstancedMesh;
  private readonly bodyMesh: THREE.InstancedMesh;
  private readonly roofMesh: THREE.InstancedMesh;
  private readonly windowMesh: THREE.InstancedMesh;
  private readonly windowMat: THREE.MeshStandardMaterial;
  private readonly sailMesh: THREE.InstancedMesh;
  private readonly beamMesh: THREE.InstancedMesh;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly domeMesh: THREE.InstancedMesh;
  private readonly wheatMesh: THREE.InstancedMesh;
  private readonly flowerMesh: THREE.InstancedMesh;
  private readonly pathMesh: THREE.InstancedMesh;

  // v2 procedural meshes
  private readonly volcanoMesh: THREE.InstancedMesh;
  private readonly lavaMesh: THREE.InstancedMesh;
  private readonly lavaMat: THREE.MeshStandardMaterial;
  private readonly sanctuaryArchMesh: THREE.InstancedMesh;
  private readonly crystalRingMesh: THREE.InstancedMesh;
  private readonly crystalRingMat: THREE.MeshStandardMaterial;
  private readonly waterfallMesh: THREE.InstancedMesh;
  private readonly waterfallUniforms: { uTime: { value: number } };

  private windmills: AnimatedWindmill[] = [];
  private observatories: AnimatedObservatory[] = [];
  private lighthouses: AnimatedLighthouse[] = [];
  private crystalRings: AnimatedCrystalRing[] = [];
  private lighthouseWonderUnlocked = false;
  private globalWindFactor = 1.0;

  // Scratch math objects
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpNorm = new THREE.Vector3();
  private readonly tmpTanU = new THREE.Vector3();
  private readonly tmpTanV = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpSpin = new THREE.Quaternion();
  private readonly tmpTilt = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    this.group.name = 'PlanetProps';
    const s = STORYBOOK_SCALE;

    // 1. Trunks
    const trunkGeo = new THREE.CylinderGeometry(0.0058 * s, 0.0095 * s, 0.05 * s, 5);
    trunkGeo.translate(0, 0.025 * s, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    this.trunksMesh = this.makeInstanced(trunkGeo, trunkMat, 900, true, true);

    // 2. Broadleaf / Sequoia / Palm canopies (wind-swaying)
    const broadleafGeo = createBroadleafGeometry();
    const bf = createFoliageMaterial({ swayHeight: 0.09 * s, swayScale: 1.0 });
    this.foliageUniforms.push(bf.uniforms);
    this.broadleafMesh = this.makeInstanced(broadleafGeo, bf.material, 700, true, true);

    // 3. Pine trees (wind-swaying)
    const pineGeo = createPineGeometry();
    const pf = createFoliageMaterial({ swayHeight: 0.13 * s, swayScale: 0.85 });
    this.foliageUniforms.push(pf.uniforms);
    this.pineMesh = this.makeInstanced(pineGeo, pf.material, 650, true, true);

    // 4. Rocks / Outcrops / Glacial Crystals
    const rockGeo = new THREE.DodecahedronGeometry(0.03 * s, 0);
    rockGeo.translate(0, 0.015 * s, 0);
    const rockMat = new THREE.MeshStandardMaterial({ roughness: 0.88, flatShading: true });
    this.rocksMesh = this.makeInstanced(rockGeo, rockMat, 420, true, true);

    // 5. Building bodies (cottages, windmill towers, lighthouse towers, observatory bases)
    const bodyGeo = new THREE.BoxGeometry(0.048 * s, 0.044 * s, 0.044 * s);
    bodyGeo.translate(0, 0.022 * s, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.78, flatShading: true });
    this.bodyMesh = this.makeInstanced(bodyGeo, bodyMat, 450, true, true);

    // 6. Roofs / Caps (pyramid/cone pitched roofs)
    const roofGeo = new THREE.ConeGeometry(0.042 * s, 0.038 * s, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 0.019 * s, 0);
    const roofMat = new THREE.MeshStandardMaterial({ roughness: 0.72, flatShading: true });
    this.roofMesh = this.makeInstanced(roofGeo, roofMat, 450, true, true);

    // 7. Emissive night windows & lighthouse lanterns
    const winGeo = new THREE.BoxGeometry(0.015 * s, 0.015 * s, 0.047 * s);
    winGeo.translate(0, 0.023 * s, 0);
    this.windowMat = new THREE.MeshStandardMaterial({
      color: '#ffd685',
      emissive: '#ffaa33',
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    this.windowMesh = this.makeInstanced(winGeo, this.windowMat, 420, true, false);

    // 8. Windmill spinning sails
    const sailGeo = createWindmillSailGeometry();
    const sailMat = new THREE.MeshStandardMaterial({
      color: '#faf4e6',
      roughness: 0.65,
      flatShading: true,
    });
    this.sailMesh = this.makeInstanced(sailGeo, sailMat, 90, false, true);

    // 9. Lighthouse sweeping night beams
    const beamGeo = createLighthouseBeamGeometry();
    this.beamMat = new THREE.MeshBasicMaterial({
      color: '#ffe89c',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beamMesh = this.makeInstanced(beamGeo, this.beamMat, 60, false, false);

    // 10. Observatory rotating copper domes
    const domeGeo = createObservatoryDomeGeometry();
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#d99862',
      roughness: 0.36,
      metalness: 0.55,
      flatShading: true,
    });
    this.domeMesh = this.makeInstanced(domeGeo, domeMat, 60, false, true);

    // 11. Golden wheat patches (wind-swaying)
    const wheatGeo = createWheatGeometry();
    const wf = createFoliageMaterial({ swayHeight: 0.045 * s, swayScale: 1.55 });
    this.foliageUniforms.push(wf.uniforms);
    this.wheatMesh = this.makeInstanced(wheatGeo, wf.material, 500, true, false);

    // 12. Wildflowers
    const flowerGeo = new THREE.OctahedronGeometry(0.0125 * s, 0);
    flowerGeo.translate(0, 0.0125 * s, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.68, flatShading: true });
    this.flowerMesh = this.makeInstanced(flowerGeo, flowerMat, 650, true, false);

    // 13. Footpaths, wooden harbor piers, and turquoise oasis pools
    const pathGeo = new THREE.BoxGeometry(0.025 * s, 0.008, 0.072 * s);
    pathGeo.translate(0, 0.004, 0);
    const pathMat = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true });
    this.pathMesh = this.makeInstanced(pathGeo, pathMat, 450, true, false);

    // 14. Volcano Cones (castShadow + receiveShadow)
    const volcanoGeo = createVolcanoConeGeometry();
    const volcanoMat = new THREE.MeshStandardMaterial({
      roughness: 0.92,
      metalness: 0.05,
      flatShading: true,
    });
    this.volcanoMesh = this.makeInstanced(volcanoGeo, volcanoMat, 60, true, true);

    // 15. Volcano Emissive Lava Crater Rims
    const lavaGeo = createLavaRimGeometry();
    this.lavaMat = new THREE.MeshStandardMaterial({
      color: '#ff7a2e',
      emissive: '#ff521a',
      emissiveIntensity: 1.35,
      roughness: 0.3,
      flatShading: true,
    });
    this.lavaMesh = this.makeInstanced(lavaGeo, this.lavaMat, 60, true, false);

    // 16. Sanctuary / Ley Shrine Stone Arches
    const archGeo = createSanctuaryArchGeometry();
    const archMat = new THREE.MeshStandardMaterial({
      roughness: 0.62,
      metalness: 0.14,
      flatShading: true,
    });
    this.sanctuaryArchMesh = this.makeInstanced(archGeo, archMat, 80, true, true);

    // 17. Floating Rotating Crystal Rings (Sanctuaries, Sky Temples, Illuminated Pentagon Ley Shrines)
    const ringGeo = createCrystalRingGeometry();
    this.crystalRingMat = new THREE.MeshStandardMaterial({
      color: '#9efaf2',
      emissive: '#5ce6ff',
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.35,
      flatShading: true,
    });
    this.crystalRingMesh = this.makeInstanced(ringGeo, this.crystalRingMat, 90, true, true);

    // 18. Animated Waterfalls cascading down Glacial Springs
    const waterfallGeo = createWaterfallGeometry();
    this.waterfallUniforms = { uTime: { value: 0 } };
    const waterfallMat = new THREE.ShaderMaterial({
      uniforms: this.waterfallUniforms,
      vertexShader: WATERFALL_VERTEX_SHADER,
      fragmentShader: WATERFALL_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.waterfallMesh = this.makeInstanced(waterfallGeo, waterfallMat, 48, false, false);
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number,
    useInstanceColor = true,
    castShadow = false
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.count = 0;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (useInstanceColor) {
      mesh.setColorAt(0, new THREE.Color(0xffffff));
      if (mesh.instanceColor) {
        (mesh.instanceColor.array as Float32Array).fill(1);
      }
    }
    this.group.add(mesh);
    return mesh;
  }

  private addInstance(
    mesh: THREE.InstancedMesh,
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    scale: THREE.Vector3,
    colorHex?: string
  ): void {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    const idx = mesh.count++;
    this.tmpMat.compose(pos, quat, scale);
    mesh.setMatrixAt(idx, this.tmpMat);
    if (colorHex && mesh.instanceColor) {
      this.tmpColor.set(colorHex);
      mesh.setColorAt(idx, this.tmpColor);
    }
  }

  private placeOnTile(
    cell: TileCell,
    surfaceR: number,
    uOff: number,
    vOff: number,
    yaw: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): void {
    this.tmpNorm.set(cell.center.x, cell.center.y, cell.center.z);
    this.tmpTanU.set(cell.tangentU.x, cell.tangentU.y, cell.tangentU.z);
    this.tmpTanV.set(cell.tangentV.x, cell.tangentV.y, cell.tangentV.z);

    outPos
      .copy(this.tmpNorm)
      .multiplyScalar(surfaceR)
      .addScaledVector(this.tmpTanU, uOff)
      .addScaledVector(this.tmpTanV, vOff)
      .normalize()
      .multiplyScalar(surfaceR);

    const localNormal = this.tmpNorm.copy(outPos).normalize();
    outQuat.setFromUnitVectors(this.up, localNormal);
    this.tmpSpin.setFromAxisAngle(localNormal, yaw);
    outQuat.premultiply(this.tmpSpin);
  }

  public setCosmeticTheme(themeId: CosmeticThemeId): void {
    this.theme = getCosmeticTheme(themeId);
    if (this.lastTiles.length > 0) {
      this.syncWorld(this.lastTiles, this.lastWonders);
    }
  }

  public syncWorld(tiles: readonly TileState[], wonders: readonly EraWonder[]): void {
    this.lastTiles = tiles;
    this.lastWonders = wonders;

    this.trunksMesh.count = 0;
    this.broadleafMesh.count = 0;
    this.pineMesh.count = 0;
    this.rocksMesh.count = 0;
    this.bodyMesh.count = 0;
    this.roofMesh.count = 0;
    this.windowMesh.count = 0;
    this.sailMesh.count = 0;
    this.beamMesh.count = 0;
    this.domeMesh.count = 0;
    this.wheatMesh.count = 0;
    this.flowerMesh.count = 0;
    this.pathMesh.count = 0;
    this.volcanoMesh.count = 0;
    this.lavaMesh.count = 0;
    this.sanctuaryArchMesh.count = 0;
    this.crystalRingMesh.count = 0;
    this.waterfallMesh.count = 0;

    this.windmills = [];
    this.observatories = [];
    this.lighthouses = [];
    this.crystalRings = [];

    this.lighthouseWonderUnlocked = wonders.some(
      (w) => w.id === 'lighthouse_beacons' && w.unlocked
    );

    const s = STORYBOOK_SCALE;
    const flowerPalette = this.theme.flowerPalette;
    const roofPalette = this.theme.roofPalette;

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const cell = this.cells[i];
      const rng = mulberry32(tile.id * 4099 + 17);
      const surfR = PLANET_RADIUS + getTileSurfaceHeight(tile, cell) - 0.002;

      // Illuminated Pentagon Ley Shrines on every pentagon tile
      if (cell.isPentagon) {
        const activated = tile.biome !== null;
        this.placeOnTile(cell, surfR, 0, 0, rng() * Math.PI * 2, this.tmpPos, this.tmpQuat);
        if (!activated) {
          // Dormant ancient ley ring stone plinth + soft floating cyan crystal
          this.tmpScale.set(0.62, 0.55, 0.62);
          this.addInstance(
            this.sanctuaryArchMesh,
            this.tmpPos,
            this.tmpQuat,
            this.tmpScale,
            '#8fa4c4'
          );
        }
        const localN = this.tmpNorm.copy(this.tmpPos).normalize();
        const hoverHeight = activated ? 0.24 : 0.12;
        this.crystalRings.push({
          position: this.tmpPos.clone().addScaledVector(localN, hoverHeight),
          normal: localN.clone(),
          baseQuat: this.tmpQuat.clone(),
          spinAngle: rng() * Math.PI * 2,
          spinSpeed: activated ? 1.45 : 0.55,
          bobPhase: rng() * Math.PI * 2,
          scale: activated ? 0.92 : 0.56,
          color: new THREE.Color(activated ? '#ffd978' : '#7ae8ff'),
          tiltAngle: activated ? 0.22 : 0.08,
        });
      }

      if (!tile.biome) continue;

      switch (tile.biome) {
        case 'forest': {
          const isAncient = tile.evolution === 'ancient_canopy';
          const isPolar = cell.climateZone === 'polar';
          const isEq = cell.climateZone === 'equatorial';
          const treeCount = isAncient ? 5 : 4;

          for (let t = 0; t < treeCount; t++) {
            const angle = (t / treeCount) * Math.PI * 2 + rng() * 0.55;
            const dist = t === 0 && isAncient ? 0.012 : 0.042 + rng() * 0.056;
            const u = Math.cos(angle) * dist;
            const v = Math.sin(angle) * dist;
            const sc = (isAncient && t === 0 ? 1.38 : 0.72 + rng() * 0.36) * (isAncient ? 1.1 : 1.0);

            this.placeOnTile(cell, surfR, u, v, rng() * Math.PI * 2, this.tmpPos, this.tmpQuat);

            // Trunk
            this.tmpScale.set(sc, sc * (isAncient ? 1.28 : 1.0), sc);
            const barkCol = isAncient ? '#6e3d28' : '#7a5234';
            this.addInstance(this.trunksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, barkCol);

            // Canopy
            if (isPolar || (!isEq && !isAncient && rng() < 0.45)) {
              this.tmpScale.set(sc, sc * 1.08, sc);
              const pinePair = isPolar ? this.theme.polarPineColors : this.theme.pineColors;
              const pineCol = rng() < 0.55 ? pinePair[0] : pinePair[1];
              this.addInstance(this.pineMesh, this.tmpPos, this.tmpQuat, this.tmpScale, pineCol);
            } else {
              this.tmpScale.set(sc * 1.04, sc * (isAncient ? 1.25 : 1.0), sc * 1.04);
              const leafPair = isAncient ? this.theme.ancientLeafColors : this.theme.broadleafColors;
              const leafCol = rng() < 0.5 ? leafPair[0] : leafPair[1];
              this.addInstance(
                this.broadleafMesh,
                this.tmpPos,
                this.tmpQuat,
                this.tmpScale,
                leafCol
              );
            }
          }
          break;
        }

        case 'meadow': {
          if (tile.evolution === 'golden_wheat') {
            for (let w = 0; w < 6; w++) {
              const angle = (w / 6) * Math.PI * 2 + rng() * 0.5;
              const dist = 0.025 + rng() * 0.068;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                rng() * Math.PI * 2,
                this.tmpPos,
                this.tmpQuat
              );
              const sc = 0.85 + rng() * 0.4;
              this.tmpScale.set(sc, sc, sc);
              const col = rng() < 0.5 ? '#f2c94c' : '#e5b53d';
              this.addInstance(this.wheatMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
            }
          } else {
            const flowerCount = tile.evolution === 'wildflower_valley' ? 8 : 3;
            for (let f = 0; f < flowerCount; f++) {
              const angle = (f / flowerCount) * Math.PI * 2 + rng() * 0.7;
              const dist = 0.02 + rng() * 0.075;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                rng() * Math.PI * 2,
                this.tmpPos,
                this.tmpQuat
              );
              const sc = 0.68 + rng() * 0.48;
              this.tmpScale.set(sc, sc, sc);
              const col = flowerPalette[Math.floor(rng() * flowerPalette.length)];
              this.addInstance(this.flowerMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
            }
          }
          break;
        }

        case 'mountain': {
          const rockCount = tile.evolution === 'snow_peak' ? 3 : 4;
          for (let r = 0; r < rockCount; r++) {
            const angle = (r / rockCount) * Math.PI * 2 + rng() * 0.8;
            const dist = 0.052 + rng() * 0.04;
            this.placeOnTile(
              cell,
              surfR - 0.008,
              Math.cos(angle) * dist,
              Math.sin(angle) * dist,
              rng() * Math.PI * 2,
              this.tmpPos,
              this.tmpQuat
            );
            const sc = 0.68 + rng() * 0.46;
            this.tmpScale.set(sc, sc * (1.05 + rng() * 0.55), sc);
            const col =
              tile.evolution === 'glacial_spring'
                ? '#78d2e8'
                : tile.evolution === 'snow_peak'
                  ? '#e2eef7'
                  : '#8b929e';
            this.addInstance(this.rocksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
          }

          // Animated shimmering waterfall cascading down Glacial Springs!
          if (tile.evolution === 'glacial_spring') {
            const yaw = rng() * Math.PI * 2;
            this.placeOnTile(cell, surfR, 0, 0, yaw, this.tmpPos, this.tmpQuat);
            this.tmpScale.set(1.0, 1.0, 1.0);
            this.addInstance(this.waterfallMesh, this.tmpPos, this.tmpQuat, this.tmpScale);
          }
          break;
        }

        case 'desert': {
          if (tile.evolution === 'emerald_oasis') {
            // Turquoise oasis pool disc in center
            this.placeOnTile(cell, surfR + 0.002, 0, 0, rng() * Math.PI, this.tmpPos, this.tmpQuat);
            this.tmpScale.set(2.4, 0.5, 0.85);
            this.addInstance(this.pathMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#34d1bf');

            // 3 palm trees around the oasis
            for (let p = 0; p < 3; p++) {
              const angle = (p / 3) * Math.PI * 2 + 0.4;
              const dist = 0.058;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                angle,
                this.tmpPos,
                this.tmpQuat
              );
              this.tmpScale.set(0.68, 1.25, 0.68);
              this.addInstance(this.trunksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#a67b4d');
              this.tmpScale.set(0.95, 0.52, 0.95);
              this.addInstance(
                this.broadleafMesh,
                this.tmpPos,
                this.tmpQuat,
                this.tmpScale,
                '#49b86b'
              );
            }
          } else {
            // Terracotta desert rock outcrops
            for (let r = 0; r < 3; r++) {
              const angle = (r / 3) * Math.PI * 2 + rng();
              const dist = 0.035 + rng() * 0.052;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                rng() * Math.PI * 2,
                this.tmpPos,
                this.tmpQuat
              );
              const sc = 0.62 + rng() * 0.48;
              this.tmpScale.set(sc * 1.1, sc * 0.82, sc);
              const col = rng() < 0.5 ? '#cc814c' : '#d9985f';
              this.addInstance(this.rocksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
            }
          }
          break;
        }

        case 'village': {
          const isHarbor = tile.evolution === 'harbor';
          const isHamlet = tile.evolution === 'prosperous_hamlet';
          const cottageCount = isHamlet ? 3 : 2;

          for (let c = 0; c < cottageCount; c++) {
            const angle = (c / cottageCount) * Math.PI * 2 + rng() * 0.4;
            const dist = isHarbor ? 0.05 : 0.044 + rng() * 0.022;
            this.placeOnTile(
              cell,
              surfR,
              Math.cos(angle) * dist,
              Math.sin(angle) * dist,
              angle + Math.PI * 0.5,
              this.tmpPos,
              this.tmpQuat
            );
            const sc = 0.78 + rng() * 0.24;
            this.tmpScale.set(sc, sc, sc);
            this.addInstance(this.bodyMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#f5ebd6');

            // Glowing window
            this.addInstance(this.windowMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#ffd275');

            // Pitched roof lifted on top of cottage body
            const localN = this.tmpNorm.copy(this.tmpPos).normalize();
            const roofPos = this.tmpPos.clone().addScaledVector(localN, 0.042 * s * sc);
            const roofCol = roofPalette[Math.floor(rng() * roofPalette.length)];
            this.addInstance(this.roofMesh, roofPos, this.tmpQuat, this.tmpScale, roofCol);
          }

          // Harbor: wooden pier toward first Ocean neighbor + Lighthouse with sweeping night beam!
          if (isHarbor) {
            for (let k = 0; k < cell.neighbors.length; k++) {
              const nbId = cell.neighbors[k];
              if (tiles[nbId]?.biome === 'ocean') {
                const nbCell = this.cells[nbId];
                this.placePathBetween(cell, nbCell, surfR + 0.004, '#9c6f44', 1.1);
                break;
              }
            }

            // Lighthouse tower
            this.placeOnTile(cell, surfR, -0.024, 0.024, 0, this.tmpPos, this.tmpQuat);
            this.tmpScale.set(0.52, 2.05, 0.52);
            this.addInstance(this.bodyMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#faf6ee');

            const localN = this.tmpNorm.copy(this.tmpPos).normalize();
            const lanternPos = this.tmpPos.clone().addScaledVector(localN, 0.088 * s);
            this.tmpScale.set(0.6, 0.68, 0.6);
            this.addInstance(this.windowMesh, lanternPos, this.tmpQuat, this.tmpScale, '#fff0a8');

            const capPos = this.tmpPos.clone().addScaledVector(localN, 0.104 * s);
            this.tmpScale.set(0.58, 0.78, 0.58);
            this.addInstance(this.roofMesh, capPos, this.tmpQuat, this.tmpScale, '#d94841');

            this.lighthouses.push({
              position: lanternPos.clone(),
              normal: localN.clone(),
              baseQuat: this.tmpQuat.clone(),
              sweepAngle: rng() * Math.PI * 2,
              speed: 0.95 + rng() * 0.35,
            });
          }

          // Connected village footpaths to adjacent Villages & Windmills
          for (let k = 0; k < cell.neighbors.length; k++) {
            const nbId = cell.neighbors[k];
            const nbTile = tiles[nbId];
            if (
              nbId > i &&
              nbTile &&
              (nbTile.biome === 'village' || nbTile.biome === 'windmill')
            ) {
              this.placePathBetween(cell, this.cells[nbId], surfR + 0.003, '#d9c59e', 0.72);
            }
          }
          break;
        }

        case 'windmill': {
          const yaw = rng() * Math.PI * 2;
          this.placeOnTile(cell, surfR, 0, 0, yaw, this.tmpPos, this.tmpQuat);
          // Timber tower
          this.tmpScale.set(0.75, 1.8, 0.75);
          this.addInstance(this.bodyMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#ede0c8');

          const localN = this.tmpNorm.copy(this.tmpPos).normalize();
          this.tmpScale.set(0.68, 0.8, 0.78);
          this.addInstance(this.windowMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#ffd580');

          const roofPos = this.tmpPos.clone().addScaledVector(localN, 0.078 * s);
          this.tmpScale.set(0.86, 0.86, 0.86);
          this.addInstance(this.roofMesh, roofPos, this.tmpQuat, this.tmpScale, '#b5563c');

          const hubPos = this.tmpPos.clone().addScaledVector(localN, 0.066 * s);
          const forwardZ = new THREE.Vector3(0, 0, 1).applyQuaternion(this.tmpQuat);
          hubPos.addScaledVector(forwardZ, 0.022 * s);

          this.windmills.push({
            position: hubPos,
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            spinAngle: rng() * Math.PI * 2,
            spinSpeed: 1.6 + tile.moisture * 0.8 + rng() * 0.4,
            scale: 0.94,
          });
          break;
        }

        case 'observatory': {
          const isSpire = tile.evolution === 'stargazer_spire';
          const sc = isSpire ? 1.15 : 0.92;
          this.placeOnTile(cell, surfR, 0, 0, 0, this.tmpPos, this.tmpQuat);

          this.tmpScale.set(0.95 * sc, (isSpire ? 1.85 : 1.32) * sc, 0.95 * sc);
          this.addInstance(
            this.bodyMesh,
            this.tmpPos,
            this.tmpQuat,
            this.tmpScale,
            isSpire ? '#d6d4eb' : '#d9d7e0'
          );

          const localN = this.tmpNorm.copy(this.tmpPos).normalize();
          const domePos = this.tmpPos
            .clone()
            .addScaledVector(localN, (isSpire ? 0.08 : 0.056) * s * sc);

          this.observatories.push({
            position: domePos,
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            azimuth: rng() * Math.PI * 2,
            speed: isSpire ? 0.55 : 0.32,
            scale: sc,
          });
          break;
        }

        case 'volcano': {
          const isSpire = tile.evolution === 'magma_spire';
          const isLagoon = tile.evolution === 'caldera_lagoon';
          const yaw = rng() * Math.PI * 2;
          this.placeOnTile(cell, surfR - 0.012, 0, 0, yaw, this.tmpPos, this.tmpQuat);

          if (isLagoon) {
            // Wider low caldera ring with glowing turquoise geothermal pool
            this.tmpScale.set(1.12, 0.58, 1.12);
            this.addInstance(this.volcanoMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#4a434a');
            this.tmpScale.set(1.42, 0.58, 1.42);
            this.addInstance(this.lavaMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#3ce8d8');
          } else {
            const hScale = isSpire ? 1.42 : 1.05;
            this.tmpScale.set(1.04, hScale, 1.04);
            this.addInstance(
              this.volcanoMesh,
              this.tmpPos,
              this.tmpQuat,
              this.tmpScale,
              isSpire ? '#362930' : '#4a3d40'
            );
            this.tmpScale.set(1.04, hScale, 1.04);
            this.addInstance(
              this.lavaMesh,
              this.tmpPos,
              this.tmpQuat,
              this.tmpScale,
              isSpire ? '#ffaa33' : '#ff6324'
            );
          }
          break;
        }

        case 'sanctuary': {
          const isSkyTemple = tile.evolution === 'sky_temple';
          const isCoral = tile.evolution === 'coral_sanctuary';
          const yaw = rng() * Math.PI * 2;
          this.placeOnTile(cell, surfR, 0, 0, yaw, this.tmpPos, this.tmpQuat);

          const archScale = isSkyTemple ? 1.25 : 1.02;
          this.tmpScale.set(archScale, archScale, archScale);
          const archCol = isSkyTemple ? '#e6e8ff' : isCoral ? '#ffbfcc' : '#d8ebe8';
          this.addInstance(
            this.sanctuaryArchMesh,
            this.tmpPos,
            this.tmpQuat,
            this.tmpScale,
            archCol
          );

          const localN = this.tmpNorm.copy(this.tmpPos).normalize();
          const hoverH = isSkyTemple ? 0.22 : 0.145;
          this.crystalRings.push({
            position: this.tmpPos.clone().addScaledVector(localN, hoverH),
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            spinAngle: rng() * Math.PI * 2,
            spinSpeed: isSkyTemple ? 1.65 : 1.05,
            bobPhase: rng() * Math.PI * 2,
            scale: isSkyTemple ? 1.28 : 0.96,
            color: new THREE.Color(isSkyTemple ? '#c8a8ff' : isCoral ? '#ff8fb8' : '#6ef7ea'),
            tiltAngle: isSkyTemple ? 0.34 : 0.18,
          });

          // Extra upper halo ring for Sky Temple!
          if (isSkyTemple) {
            this.crystalRings.push({
              position: this.tmpPos.clone().addScaledVector(localN, hoverH + 0.08),
              normal: localN.clone(),
              baseQuat: this.tmpQuat.clone(),
              spinAngle: rng() * Math.PI * 2 + 1.5,
              spinSpeed: -2.1,
              bobPhase: rng() * Math.PI * 2 + 1.0,
              scale: 0.78,
              color: new THREE.Color('#ffe88a'),
              tiltAngle: -0.32,
            });
          }
          break;
        }

        default:
          break;
      }
    }

    this.markAllDirty();
    this.updateAnimatedProps(0, 0, 0);
  }

  private placePathBetween(
    a: TileCell,
    b: TileCell,
    radius: number,
    colorHex: string,
    widthScale: number
  ): void {
    const mid = new THREE.Vector3(
      a.center.x + b.center.x,
      a.center.y + b.center.y,
      a.center.z + b.center.z
    )
      .normalize()
      .multiplyScalar(radius);

    const normal = mid.clone().normalize();
    const dir = new THREE.Vector3(
      b.center.x - a.center.x,
      b.center.y - a.center.y,
      b.center.z - a.center.z
    );
    dir.addScaledVector(normal, -dir.dot(normal)).normalize();
    const right = new THREE.Vector3().crossVectors(normal, dir).normalize();

    const basis = new THREE.Matrix4().makeBasis(right, normal, dir);
    const quat = new THREE.Quaternion().setFromRotationMatrix(basis);

    this.tmpScale.set(widthScale, 1.0, 1.55);
    this.addInstance(this.pathMesh, mid, quat, this.tmpScale, colorHex);
  }

  private markAllDirty(): void {
    const meshes = [
      this.trunksMesh,
      this.broadleafMesh,
      this.pineMesh,
      this.rocksMesh,
      this.bodyMesh,
      this.roofMesh,
      this.windowMesh,
      this.wheatMesh,
      this.flowerMesh,
      this.pathMesh,
      this.volcanoMesh,
      this.lavaMesh,
      this.sanctuaryArchMesh,
      this.waterfallMesh,
    ];
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  public setWindFactor(wind: number): void {
    this.globalWindFactor = wind;
  }

  public update(dt: number, elapsed: number, nightFactor: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // Update wind sway foliage shaders
    for (let i = 0; i < this.foliageUniforms.length; i++) {
      this.foliageUniforms[i].uTime.value = elapsed;
      this.foliageUniforms[i].uWindStrength.value = this.globalWindFactor;
    }

    // Waterfall scrolling animation
    this.waterfallUniforms.uTime.value = elapsed;

    // Warm amber cottage windows glow brightly at twilight & night
    this.windowMat.emissiveIntensity = 0.18 + nightFactor * 1.55;

    // Volcanic lava crater pulses fiercely, especially at night!
    this.lavaMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 3.4) * 0.25 + nightFactor * 0.85;

    // Crystal rings pulse with gentle arcane luminance
    this.crystalRingMat.emissiveIntensity = 0.78 + Math.sin(elapsed * 2.8) * 0.22 + nightFactor * 0.55;

    // Lighthouse beams shine at night (stronger when Lighthouse Beacons wonder is unlocked)
    const beamPower = this.lighthouseWonderUnlocked ? 0.36 : 0.16;
    this.beamMat.opacity = Math.max(0, nightFactor - 0.15) * beamPower;

    this.updateAnimatedProps(clampedDt, elapsed, nightFactor);
  }

  private updateAnimatedProps(dt: number, elapsed: number, nightFactor: number): void {
    // 1. Spinning Windmill Sails
    const wmCount = Math.min(this.windmills.length, this.sailMesh.instanceMatrix.count);
    this.sailMesh.count = wmCount;
    const zAxis = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < wmCount; i++) {
      const wm = this.windmills[i];
      wm.spinAngle += dt * wm.spinSpeed * this.globalWindFactor;
      this.tmpSpin.setFromAxisAngle(zAxis, wm.spinAngle);
      this.tmpQuat.copy(wm.baseQuat).multiply(this.tmpSpin);
      this.tmpScale.setScalar(wm.scale);
      this.tmpMat.compose(wm.position, this.tmpQuat, this.tmpScale);
      this.sailMesh.setMatrixAt(i, this.tmpMat);
    }
    if (wmCount > 0) this.sailMesh.instanceMatrix.needsUpdate = true;

    // 2. Rotating Observatory Domes
    const obsCount = Math.min(this.observatories.length, this.domeMesh.instanceMatrix.count);
    this.domeMesh.count = obsCount;
    for (let i = 0; i < obsCount; i++) {
      const obs = this.observatories[i];
      obs.azimuth += dt * obs.speed * (0.6 + nightFactor * 0.9);
      this.tmpSpin.setFromAxisAngle(obs.normal, obs.azimuth);
      this.tmpQuat.copy(obs.baseQuat).premultiply(this.tmpSpin);
      this.tmpScale.setScalar(obs.scale);
      this.tmpMat.compose(obs.position, this.tmpQuat, this.tmpScale);
      this.domeMesh.setMatrixAt(i, this.tmpMat);
    }
    if (obsCount > 0) this.domeMesh.instanceMatrix.needsUpdate = true;

    // 3. Sweeping Lighthouse Beams
    const lhCount = Math.min(this.lighthouses.length, this.beamMesh.instanceMatrix.count);
    this.beamMesh.count = nightFactor > 0.12 ? lhCount : 0;
    for (let i = 0; i < this.beamMesh.count; i++) {
      const lh = this.lighthouses[i];
      lh.sweepAngle += dt * lh.speed;
      this.tmpSpin.setFromAxisAngle(lh.normal, lh.sweepAngle);
      this.tmpQuat.copy(lh.baseQuat).premultiply(this.tmpSpin);
      this.tmpScale.setScalar(this.lighthouseWonderUnlocked ? 1.25 : 0.9);
      this.tmpMat.compose(lh.position, this.tmpQuat, this.tmpScale);
      this.beamMesh.setMatrixAt(i, this.tmpMat);
    }
    if (this.beamMesh.count > 0) this.beamMesh.instanceMatrix.needsUpdate = true;

    // 4. Floating Rotating Crystal Rings (Sanctuaries, Sky Temples, Pentagon Ley Shrines)
    const crCount = Math.min(this.crystalRings.length, this.crystalRingMesh.instanceMatrix.count);
    this.crystalRingMesh.count = crCount;
    const xAxis = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < crCount; i++) {
      const cr = this.crystalRings[i];
      cr.spinAngle += dt * cr.spinSpeed;
      const bob = Math.sin(elapsed * 2.4 + cr.bobPhase) * 0.018;
      this.tmpPos.copy(cr.position).addScaledVector(cr.normal, bob);

      this.tmpSpin.setFromAxisAngle(cr.normal, cr.spinAngle);
      this.tmpTilt.setFromAxisAngle(xAxis, cr.tiltAngle);
      this.tmpQuat.copy(cr.baseQuat).multiply(this.tmpTilt).premultiply(this.tmpSpin);

      this.tmpScale.setScalar(cr.scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.crystalRingMesh.setMatrixAt(i, this.tmpMat);
      this.crystalRingMesh.setColorAt(i, cr.color);
    }
    if (crCount > 0) {
      this.crystalRingMesh.instanceMatrix.needsUpdate = true;
      if (this.crystalRingMesh.instanceColor) this.crystalRingMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    const meshes = [
      this.trunksMesh,
      this.broadleafMesh,
      this.pineMesh,
      this.rocksMesh,
      this.bodyMesh,
      this.roofMesh,
      this.windowMesh,
      this.sailMesh,
      this.beamMesh,
      this.domeMesh,
      this.wheatMesh,
      this.flowerMesh,
      this.pathMesh,
      this.volcanoMesh,
      this.lavaMesh,
      this.sanctuaryArchMesh,
      this.crystalRingMesh,
      this.waterfallMesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
