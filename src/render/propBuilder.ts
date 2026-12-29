import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import type { EraWonder, TileCell, TileState } from '../sim/types';
import { createFoliageMaterial, type FoliageWindUniforms } from './shaders/foliageShader';
import { PLANET_RADIUS, getTileSurfaceHeight } from './tileMeshes';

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

/**
 * Simple helper to merge an array of non-indexed BufferGeometries into one.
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

  for (const g of nonIndexed) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    pos.set(pAttr.array as Float32Array, offset * 3);
    norm.set(nAttr.array as Float32Array, offset * 3);
    offset += pAttr.count;
    if (g !== geos[nonIndexed.indexOf(g)]) {
      g.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

function createPineGeometry(): THREE.BufferGeometry {
  const tier1 = new THREE.ConeGeometry(0.036, 0.068, 6);
  tier1.translate(0, 0.056, 0);
  const tier2 = new THREE.ConeGeometry(0.027, 0.056, 6);
  tier2.translate(0, 0.094, 0);
  const tier3 = new THREE.ConeGeometry(0.017, 0.042, 6);
  tier3.translate(0, 0.126, 0);
  const merged = mergeGeometries([tier1, tier2, tier3]);
  tier1.dispose();
  tier2.dispose();
  tier3.dispose();
  return merged;
}

function createBroadleafGeometry(): THREE.BufferGeometry {
  const main = new THREE.DodecahedronGeometry(0.034, 0);
  main.translate(0, 0.072, 0);
  const lobeA = new THREE.DodecahedronGeometry(0.024, 0);
  lobeA.translate(0.018, 0.062, 0.012);
  const lobeB = new THREE.DodecahedronGeometry(0.022, 0);
  lobeB.translate(-0.016, 0.066, -0.012);
  const merged = mergeGeometries([main, lobeA, lobeB]);
  main.dispose();
  lobeA.dispose();
  lobeB.dispose();
  return merged;
}

function createWindmillSailGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Hub
  const hub = new THREE.CylinderGeometry(0.008, 0.008, 0.014, 6);
  hub.rotateX(Math.PI / 2);
  parts.push(hub);

  // 4 sails radiating in XY plane (hub faces +Z)
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const blade = new THREE.BoxGeometry(0.015, 0.062, 0.003);
    blade.translate(0.005, 0.034, 0.004);
    blade.rotateZ(angle);
    parts.push(blade);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createObservatoryDomeGeometry(): THREE.BufferGeometry {
  const dome = new THREE.SphereGeometry(0.038, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const telescope = new THREE.CylinderGeometry(0.007, 0.009, 0.044, 6);
  telescope.rotateX(Math.PI * 0.28);
  telescope.translate(0, 0.032, 0.024);
  const merged = mergeGeometries([dome, telescope]);
  dome.dispose();
  telescope.dispose();
  return merged;
}

function createWheatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const offsets: [number, number, number][] = [
    [-0.014, 0, -0.008],
    [0.012, 0, -0.01],
    [0, 0, 0.012],
    [-0.006, 0, 0.006],
    [0.01, 0, 0.008],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const stalk = new THREE.ConeGeometry(0.0055, 0.042, 4);
    stalk.translate(offsets[i][0], 0.021, offsets[i][2]);
    parts.push(stalk);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createLighthouseBeamGeometry(): THREE.BufferGeometry {
  // Cone extending along +Z from origin
  const cone = new THREE.ConeGeometry(0.075, 0.42, 10, 1, true);
  cone.rotateX(-Math.PI / 2);
  cone.translate(0, 0, 0.21);
  return cone;
}

export class PropBuilder {
  public readonly group = new THREE.Group();
  public readonly foliageUniforms: FoliageWindUniforms[] = [];

  private readonly cells: readonly TileCell[] = PLANET_GRID;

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

  private windmills: AnimatedWindmill[] = [];
  private observatories: AnimatedObservatory[] = [];
  private lighthouses: AnimatedLighthouse[] = [];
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
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    this.group.name = 'PlanetProps';

    // 1. Trunks
    const trunkGeo = new THREE.CylinderGeometry(0.0055, 0.009, 0.048, 5);
    trunkGeo.translate(0, 0.024, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    this.trunksMesh = this.makeInstanced(trunkGeo, trunkMat, 900);

    // 2. Broadleaf / Sequoia / Palm canopies (wind-swaying)
    const broadleafGeo = createBroadleafGeometry();
    const bf = createFoliageMaterial({ swayHeight: 0.09, swayScale: 1.0 });
    this.foliageUniforms.push(bf.uniforms);
    this.broadleafMesh = this.makeInstanced(broadleafGeo, bf.material, 700);

    // 3. Pine trees (wind-swaying)
    const pineGeo = createPineGeometry();
    const pf = createFoliageMaterial({ swayHeight: 0.13, swayScale: 0.85 });
    this.foliageUniforms.push(pf.uniforms);
    this.pineMesh = this.makeInstanced(pineGeo, pf.material, 650);

    // 4. Rocks / Outcrops / Glacial Crystals
    const rockGeo = new THREE.DodecahedronGeometry(0.028, 0);
    rockGeo.translate(0, 0.014, 0);
    const rockMat = new THREE.MeshStandardMaterial({ roughness: 0.88, flatShading: true });
    this.rocksMesh = this.makeInstanced(rockGeo, rockMat, 400);

    // 5. Building bodies (cottages, windmill towers, lighthouse towers, observatory bases)
    const bodyGeo = new THREE.BoxGeometry(0.046, 0.042, 0.042);
    bodyGeo.translate(0, 0.021, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.78, flatShading: true });
    this.bodyMesh = this.makeInstanced(bodyGeo, bodyMat, 450);

    // 6. Roofs / Caps (pyramid/cone pitched roofs)
    const roofGeo = new THREE.ConeGeometry(0.039, 0.036, 4);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 0.018, 0);
    const roofMat = new THREE.MeshStandardMaterial({ roughness: 0.72, flatShading: true });
    this.roofMesh = this.makeInstanced(roofGeo, roofMat, 450);

    // 7. Emissive night windows & lighthouse lanterns
    const winGeo = new THREE.BoxGeometry(0.014, 0.014, 0.045);
    winGeo.translate(0, 0.022, 0);
    this.windowMat = new THREE.MeshStandardMaterial({
      color: '#ffd685',
      emissive: '#ffaa33',
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    this.windowMesh = this.makeInstanced(winGeo, this.windowMat, 420);

    // 8. Windmill spinning sails
    const sailGeo = createWindmillSailGeometry();
    const sailMat = new THREE.MeshStandardMaterial({
      color: '#faf4e6',
      roughness: 0.65,
      flatShading: true,
    });
    this.sailMesh = this.makeInstanced(sailGeo, sailMat, 90, false);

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
    this.beamMesh = this.makeInstanced(beamGeo, this.beamMat, 60, false);

    // 10. Observatory rotating copper domes
    const domeGeo = createObservatoryDomeGeometry();
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#d99862',
      roughness: 0.36,
      metalness: 0.55,
      flatShading: true,
    });
    this.domeMesh = this.makeInstanced(domeGeo, domeMat, 60, false);

    // 11. Golden wheat patches (wind-swaying)
    const wheatGeo = createWheatGeometry();
    const wf = createFoliageMaterial({ swayHeight: 0.045, swayScale: 1.55 });
    this.foliageUniforms.push(wf.uniforms);
    this.wheatMesh = this.makeInstanced(wheatGeo, wf.material, 500);

    // 12. Wildflowers
    const flowerGeo = new THREE.OctahedronGeometry(0.011, 0);
    flowerGeo.translate(0, 0.011, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true });
    this.flowerMesh = this.makeInstanced(flowerGeo, flowerMat, 650);

    // 13. Footpaths, wooden harbor piers, and turquoise oasis pools
    const pathGeo = new THREE.BoxGeometry(0.022, 0.008, 0.068);
    pathGeo.translate(0, 0.004, 0);
    const pathMat = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true });
    this.pathMesh = this.makeInstanced(pathGeo, pathMat, 450);
  }

  private makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCount: number,
    useInstanceColor = true
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.count = 0;
    mesh.castShadow = false;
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
    colorHex: string
  ): void {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    const idx = mesh.count++;
    this.tmpMat.compose(pos, quat, scale);
    mesh.setMatrixAt(idx, this.tmpMat);
    this.tmpColor.set(colorHex);
    mesh.setColorAt(idx, this.tmpColor);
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

  public syncWorld(tiles: readonly TileState[], wonders: readonly EraWonder[]): void {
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

    this.windmills = [];
    this.observatories = [];
    this.lighthouses = [];

    this.lighthouseWonderUnlocked = wonders.some(
      (w) => w.id === 'lighthouse_beacons' && w.unlocked
    );

    const flowerPalette = ['#ff8fab', '#ffe066', '#b892ff', '#72efdd', '#ffb76b'];

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      if (!tile.biome) continue;

      const cell = this.cells[i];
      const rng = mulberry32(tile.id * 4099 + 17);
      const surfR = PLANET_RADIUS + getTileSurfaceHeight(tile, cell) - 0.002;

      switch (tile.biome) {
        case 'forest': {
          const isAncient = tile.evolution === 'ancient_canopy';
          const isPolar = cell.climateZone === 'polar';
          const isEq = cell.climateZone === 'equatorial';
          const treeCount = isAncient ? 6 : 5;

          for (let t = 0; t < treeCount; t++) {
            const angle = (t / treeCount) * Math.PI * 2 + rng() * 0.6;
            const dist = t === 0 && isAncient ? 0.015 : 0.035 + rng() * 0.068;
            const u = Math.cos(angle) * dist;
            const v = Math.sin(angle) * dist;
            const s = (isAncient && t === 0 ? 1.55 : 0.78 + rng() * 0.45) * (isAncient ? 1.15 : 1.0);

            this.placeOnTile(cell, surfR, u, v, rng() * Math.PI * 2, this.tmpPos, this.tmpQuat);

            // Trunk
            this.tmpScale.set(s, s * (isAncient ? 1.35 : 1.0), s);
            const barkCol = isAncient ? '#6e3d28' : '#7a5234';
            this.addInstance(this.trunksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, barkCol);

            // Canopy
            if (isPolar || (!isEq && !isAncient && rng() < 0.45)) {
              this.tmpScale.set(s, s * 1.1, s);
              const pineCol = isPolar
                ? rng() < 0.6
                  ? '#b8d8d0'
                  : '#457a67'
                : rng() < 0.5
                  ? '#2e7d4b'
                  : '#3c9159';
              this.addInstance(this.pineMesh, this.tmpPos, this.tmpQuat, this.tmpScale, pineCol);
            } else {
              this.tmpScale.set(s * 1.05, s * (isAncient ? 1.35 : 1.0), s * 1.05);
              const leafCol = isAncient
                ? rng() < 0.5
                  ? '#246b42'
                  : '#348752'
                : rng() < 0.5
                  ? '#45a35a'
                  : '#5bb865';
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
              const dist = 0.025 + rng() * 0.072;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                rng() * Math.PI * 2,
                this.tmpPos,
                this.tmpQuat
              );
              const s = 0.9 + rng() * 0.45;
              this.tmpScale.set(s, s, s);
              const col = rng() < 0.5 ? '#f2c94c' : '#e5b53d';
              this.addInstance(this.wheatMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
            }
          } else {
            const flowerCount = tile.evolution === 'wildflower_valley' ? 8 : 3;
            for (let f = 0; f < flowerCount; f++) {
              const angle = (f / flowerCount) * Math.PI * 2 + rng() * 0.7;
              const dist = 0.02 + rng() * 0.078;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                rng() * Math.PI * 2,
                this.tmpPos,
                this.tmpQuat
              );
              const s = 0.7 + rng() * 0.55;
              this.tmpScale.set(s, s, s);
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
            const dist = 0.048 + rng() * 0.042;
            this.placeOnTile(
              cell,
              surfR - 0.008,
              Math.cos(angle) * dist,
              Math.sin(angle) * dist,
              rng() * Math.PI * 2,
              this.tmpPos,
              this.tmpQuat
            );
            const s = 0.75 + rng() * 0.55;
            this.tmpScale.set(s, s * (1.1 + rng() * 0.6), s);
            const col =
              tile.evolution === 'glacial_spring'
                ? '#78d2e8'
                : tile.evolution === 'snow_peak'
                  ? '#dce8f2'
                  : '#8b929e';
            this.addInstance(this.rocksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
          }
          break;
        }

        case 'desert': {
          if (tile.evolution === 'emerald_oasis') {
            // Turquoise oasis pool disc in center
            this.placeOnTile(cell, surfR + 0.002, 0, 0, rng() * Math.PI, this.tmpPos, this.tmpQuat);
            this.tmpScale.set(3.0, 0.5, 1.0);
            this.addInstance(this.pathMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#34d1bf');

            // 3 palm trees around the oasis
            for (let p = 0; p < 3; p++) {
              const angle = (p / 3) * Math.PI * 2 + 0.4;
              const dist = 0.055;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                angle,
                this.tmpPos,
                this.tmpQuat
              );
              this.tmpScale.set(0.75, 1.4, 0.75);
              this.addInstance(this.trunksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#a67b4d');
              this.tmpScale.set(1.1, 0.58, 1.1);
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
              const dist = 0.03 + rng() * 0.055;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                rng() * Math.PI * 2,
                this.tmpPos,
                this.tmpQuat
              );
              const s = 0.65 + rng() * 0.55;
              this.tmpScale.set(s * 1.1, s * 0.85, s);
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
          const roofPalette = ['#d9644a', '#c95744', '#e0814c', '#5b7aa6'];

          for (let c = 0; c < cottageCount; c++) {
            const angle = (c / cottageCount) * Math.PI * 2 + rng() * 0.4;
            const dist = isHarbor ? 0.042 : 0.038 + rng() * 0.024;
            this.placeOnTile(
              cell,
              surfR,
              Math.cos(angle) * dist,
              Math.sin(angle) * dist,
              angle + Math.PI * 0.5,
              this.tmpPos,
              this.tmpQuat
            );
            const s = 0.85 + rng() * 0.28;
            this.tmpScale.set(s, s, s);
            this.addInstance(this.bodyMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#f5ebd6');

            // Glowing window
            this.addInstance(this.windowMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#ffd275');

            // Pitched roof lifted on top of cottage body
            const localN = this.tmpNorm.copy(this.tmpPos).normalize();
            const roofPos = this.tmpPos.clone().addScaledVector(localN, 0.04 * s);
            const roofCol = roofPalette[Math.floor(rng() * roofPalette.length)];
            this.addInstance(this.roofMesh, roofPos, this.tmpQuat, this.tmpScale, roofCol);
          }

          // Harbor: wooden pier toward first Ocean neighbor + Lighthouse with sweeping night beam!
          if (isHarbor) {
            for (let k = 0; k < cell.neighbors.length; k++) {
              const nbId = cell.neighbors[k];
              if (tiles[nbId]?.biome === 'ocean') {
                const nbCell = this.cells[nbId];
                this.placePathBetween(cell, nbCell, surfR + 0.004, '#9c6f44', 1.35);
                break;
              }
            }

            // Lighthouse tower
            this.placeOnTile(cell, surfR, -0.02, 0.02, 0, this.tmpPos, this.tmpQuat);
            this.tmpScale.set(0.55, 2.35, 0.55);
            this.addInstance(this.bodyMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#faf6ee');

            const localN = this.tmpNorm.copy(this.tmpPos).normalize();
            const lanternPos = this.tmpPos.clone().addScaledVector(localN, 0.095);
            this.tmpScale.set(0.65, 0.75, 0.65);
            this.addInstance(this.windowMesh, lanternPos, this.tmpQuat, this.tmpScale, '#fff0a8');

            const capPos = this.tmpPos.clone().addScaledVector(localN, 0.112);
            this.tmpScale.set(0.62, 0.85, 0.62);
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
              this.placePathBetween(cell, this.cells[nbId], surfR + 0.003, '#d9c59e', 0.9);
            }
          }
          break;
        }

        case 'windmill': {
          const yaw = rng() * Math.PI * 2;
          this.placeOnTile(cell, surfR, 0, 0, yaw, this.tmpPos, this.tmpQuat);
          // Timber tower
          this.tmpScale.set(0.82, 2.05, 0.82);
          this.addInstance(this.bodyMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#ede0c8');

          const localN = this.tmpNorm.copy(this.tmpPos).normalize();
          // Window
          this.tmpScale.set(0.75, 0.9, 0.85);
          this.addInstance(this.windowMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#ffd580');

          // Roof cap
          const roofPos = this.tmpPos.clone().addScaledVector(localN, 0.084);
          this.tmpScale.set(0.95, 0.95, 0.95);
          this.addInstance(this.roofMesh, roofPos, this.tmpQuat, this.tmpScale, '#b5563c');

          // Spinning sails mounted near top of tower, facing local +Z
          const hubPos = this.tmpPos.clone().addScaledVector(localN, 0.072);
          const forwardZ = new THREE.Vector3(0, 0, 1).applyQuaternion(this.tmpQuat);
          hubPos.addScaledVector(forwardZ, 0.022);

          this.windmills.push({
            position: hubPos,
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            spinAngle: rng() * Math.PI * 2,
            spinSpeed: 1.6 + tile.moisture * 0.8 + rng() * 0.4,
            scale: 1.0,
          });
          break;
        }

        case 'observatory': {
          const isSpire = tile.evolution === 'stargazer_spire';
          const scale = isSpire ? 1.28 : 1.0;
          this.placeOnTile(cell, surfR, 0, 0, 0, this.tmpPos, this.tmpQuat);

          // Stone base tower
          this.tmpScale.set(1.05 * scale, (isSpire ? 2.1 : 1.45) * scale, 1.05 * scale);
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
            .addScaledVector(localN, (isSpire ? 0.086 : 0.06) * scale);

          this.observatories.push({
            position: domePos,
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            azimuth: rng() * Math.PI * 2,
            speed: isSpire ? 0.55 : 0.32,
            scale,
          });
          break;
        }

        default:
          break;
      }
    }

    this.markAllDirty();
    this.updateAnimatedProps(0, 0);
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
    // Project dir onto tangent plane
    dir.addScaledVector(normal, -dir.dot(normal)).normalize();
    const right = new THREE.Vector3().crossVectors(normal, dir).normalize();

    const basis = new THREE.Matrix4().makeBasis(right, normal, dir);
    const quat = new THREE.Quaternion().setFromRotationMatrix(basis);

    this.tmpScale.set(widthScale, 1.0, 2.2);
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

    // Warm amber cottage windows glow brightly at twilight & night
    this.windowMat.emissiveIntensity = 0.15 + nightFactor * 1.45;

    // Lighthouse beams shine at night (stronger when Lighthouse Beacons wonder is unlocked)
    const beamPower = this.lighthouseWonderUnlocked ? 0.34 : 0.14;
    this.beamMat.opacity = Math.max(0, nightFactor - 0.15) * beamPower;

    this.updateAnimatedProps(clampedDt, nightFactor);
  }

  private updateAnimatedProps(dt: number, nightFactor: number): void {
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
      this.tmpScale.setScalar(this.lighthouseWonderUnlocked ? 1.2 : 0.85);
      this.tmpMat.compose(lh.position, this.tmpQuat, this.tmpScale);
      this.beamMesh.setMatrixAt(i, this.tmpMat);
    }
    if (this.beamMesh.count > 0) this.beamMesh.instanceMatrix.needsUpdate = true;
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
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
