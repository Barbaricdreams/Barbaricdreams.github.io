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

interface AnimatedCrystalPrism {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  spinAngle: number;
  spinSpeed: number;
  bobPhase: number;
  scale: number;
  color: THREE.Color;
}

interface AnimatedAstrolabeRing {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  spinAngle: number;
  spinSpeed: number;
  bobPhase: number;
  scale: number;
  color: THREE.Color;
  tiltX: number;
  tiltZ: number;
}

interface AnimatedMistPuff {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  tangent: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  phase: number;
  scale: number;
}

/**
 * Simple helper to merge an array of BufferGeometries into one non-indexed BufferGeometry.
 * Preserves vertex colors if all input geometries have a `color` attribute.
 */
function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  let hasColor = nonIndexed.length > 0;
  let hasUv = nonIndexed.length > 0;

  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
    if (!g.attributes.color) hasColor = false;
    if (!g.attributes.uv) hasUv = false;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const col = hasColor ? new Float32Array(totalVerts * 3) : null;
  const uv = hasUv ? new Float32Array(totalVerts * 2) : null;
  let offset = 0;

  for (let i = 0; i < nonIndexed.length; i++) {
    const g = nonIndexed[i];
    if (!g.attributes.normal) g.computeVertexNormals();
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    pos.set(pAttr.array as Float32Array, offset * 3);
    norm.set(nAttr.array as Float32Array, offset * 3);
    if (col && g.attributes.color) {
      col.set(g.attributes.color.array as Float32Array, offset * 3);
    }
    if (uv && g.attributes.uv) {
      uv.set(g.attributes.uv.array as Float32Array, offset * 2);
    }
    offset += pAttr.count;
    if (g !== geos[i]) {
      g.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  if (col) merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return merged;
}

function paintGeometry(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const count = geo.attributes.position.count;
  const c = new THREE.Color(hex);
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function createPineGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const tier1 = new THREE.ConeGeometry(0.039 * s, 0.068 * s, 6);
  tier1.translate(0, 0.052 * s, 0);
  const tier2 = new THREE.ConeGeometry(0.031 * s, 0.058 * s, 6);
  tier2.rotateY(Math.PI / 6);
  tier2.translate(0, 0.088 * s, 0);
  const tier3 = new THREE.ConeGeometry(0.022 * s, 0.048 * s, 6);
  tier3.translate(0, 0.12 * s, 0);
  const tier4 = new THREE.ConeGeometry(0.013 * s, 0.036 * s, 5);
  tier4.translate(0, 0.146 * s, 0);
  const merged = mergeGeometries([tier1, tier2, tier3, tier4]);
  tier1.dispose();
  tier2.dispose();
  tier3.dispose();
  tier4.dispose();
  return merged;
}

function createBroadleafGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  // Lush 4-lobe storybook oak canopy
  const main = new THREE.DodecahedronGeometry(0.036 * s, 0);
  main.scale(1.08, 0.92, 1.08);
  main.translate(0, 0.074 * s, 0);
  const lobeA = new THREE.DodecahedronGeometry(0.026 * s, 0);
  lobeA.translate(0.02 * s, 0.063 * s, 0.013 * s);
  const lobeB = new THREE.DodecahedronGeometry(0.024 * s, 0);
  lobeB.translate(-0.018 * s, 0.066 * s, -0.012 * s);
  const lobeC = new THREE.DodecahedronGeometry(0.021 * s, 0);
  lobeC.translate(-0.008 * s, 0.088 * s, 0.012 * s);
  const merged = mergeGeometries([main, lobeA, lobeB, lobeC]);
  main.dispose();
  lobeA.dispose();
  lobeB.dispose();
  lobeC.dispose();
  return merged;
}

function createPalmTrunkGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const parts: THREE.BufferGeometry[] = [];
  // 4 curved, tapered trunk segments leaning gracefully toward +Z
  const segs: [number, number, number, number, number, number][] = [
    // [rTop, rBot, h, yCenter, zOffset, tiltX]
    [0.0082, 0.0112, 0.026, 0.012, 0.002, 0.14],
    [0.0068, 0.0085, 0.026, 0.035, 0.007, 0.28],
    [0.0054, 0.007, 0.026, 0.057, 0.016, 0.42],
    [0.0042, 0.0056, 0.024, 0.077, 0.027, 0.52],
  ];
  for (const [rt, rb, h, yc, zOff, tilt] of segs) {
    const seg = new THREE.CylinderGeometry(rt * s, rb * s, h * s, 5);
    seg.rotateX(tilt);
    seg.translate(0, yc * s, zOff * s);
    parts.push(seg);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createPalmFrondsGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const parts: THREE.BufferGeometry[] = [];
  const crownY = 0.088 * s;
  const crownZ = 0.033 * s;

  // 5 radiating arched palm leaf fronds fanning out from the curved trunk crown
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.25;
    // Inner ascending frond segment
    const inner = new THREE.ConeGeometry(0.011 * s, 0.034 * s, 4);
    inner.scale(1.15, 1.0, 0.24);
    inner.rotateX(Math.PI * 0.36);
    inner.translate(0, 0.008 * s, 0.015 * s);
    inner.rotateY(angle);
    inner.translate(0, crownY, crownZ);
    parts.push(inner);

    // Outer drooping leaf blade
    const outer = new THREE.ConeGeometry(0.01 * s, 0.038 * s, 4);
    outer.scale(1.0, 1.0, 0.2);
    outer.rotateX(Math.PI * 0.68);
    outer.translate(0, -0.002 * s, 0.041 * s);
    outer.rotateY(angle);
    outer.translate(0, crownY, crownZ);
    parts.push(outer);
  }

  // Tiny center crown tuft
  const tuft = new THREE.DodecahedronGeometry(0.009 * s, 0);
  tuft.translate(0, crownY - 0.004 * s, crownZ);
  parts.push(tuft);

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createAlpineCragGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  // Multi-peak clustered jagged alpine crags (main peak + 3 asymmetric flanking spires)
  const mainPeak = new THREE.ConeGeometry(0.036 * s, 0.105 * s, 5);
  mainPeak.translate(0, 0.052 * s, 0);

  const sideA = new THREE.ConeGeometry(0.026 * s, 0.074 * s, 5);
  sideA.rotateZ(-0.14);
  sideA.rotateY(0.7);
  sideA.translate(0.024 * s, 0.036 * s, 0.012 * s);

  const sideB = new THREE.ConeGeometry(0.023 * s, 0.064 * s, 5);
  sideB.rotateZ(0.16);
  sideB.rotateY(2.1);
  sideB.translate(-0.022 * s, 0.031 * s, -0.01 * s);

  const shoulder = new THREE.ConeGeometry(0.02 * s, 0.046 * s, 4);
  shoulder.rotateX(0.18);
  shoulder.translate(-0.005 * s, 0.022 * s, 0.024 * s);

  const merged = mergeGeometries([mainPeak, sideA, sideB, shoulder]);
  mainPeak.dispose();
  sideA.dispose();
  sideB.dispose();
  shoulder.dispose();
  return merged;
}

function createCottageRoofGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  // Pitched roof with slightly wider overhanging eaves + cute stone chimney
  const roof = new THREE.ConeGeometry(0.045 * s, 0.04 * s, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 0.02 * s, 0);

  const chimney = new THREE.BoxGeometry(0.01 * s, 0.024 * s, 0.01 * s);
  chimney.translate(0.014 * s, 0.025 * s, -0.01 * s);

  const merged = mergeGeometries([roof, chimney]);
  roof.dispose();
  chimney.dispose();
  return merged;
}

function createWindmillSailGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const parts: THREE.BufferGeometry[] = [];
  const hub = new THREE.CylinderGeometry(0.009 * s, 0.009 * s, 0.016 * s, 6);
  hub.rotateX(Math.PI / 2);
  parts.push(hub);

  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    // Main timber spar
    const spar = new THREE.BoxGeometry(0.0038 * s, 0.072 * s, 0.004 * s);
    spar.translate(0, 0.036 * s, 0.002 * s);
    spar.rotateZ(angle);
    parts.push(spar);

    // Offset canvas lattice sail panel
    const sail = new THREE.BoxGeometry(0.016 * s, 0.056 * s, 0.0025 * s);
    sail.translate(0.009 * s, 0.042 * s, 0.0045 * s);
    sail.rotateZ(angle);
    parts.push(sail);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createObservatoryDomeGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const dome = new THREE.SphereGeometry(0.04 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const rim = new THREE.TorusGeometry(0.04 * s, 0.0038 * s, 5, 12);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.002 * s, 0);
  const telescope = new THREE.CylinderGeometry(0.0072 * s, 0.01 * s, 0.052 * s, 7);
  telescope.rotateX(Math.PI * 0.28);
  telescope.translate(0, 0.035 * s, 0.026 * s);
  const lensRing = new THREE.TorusGeometry(0.0078 * s, 0.002 * s, 4, 8);
  lensRing.rotateX(Math.PI * 0.78);
  lensRing.translate(0, 0.051 * s, 0.046 * s);
  const merged = mergeGeometries([dome, rim, telescope, lensRing]);
  dome.dispose();
  rim.dispose();
  telescope.dispose();
  lensRing.dispose();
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
    const stalk = new THREE.ConeGeometry(0.006 * s, 0.046 * s, 4);
    stalk.translate(offsets[i][0] * s, 0.023 * s, offsets[i][2] * s);
    parts.push(stalk);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createLighthouseTowerGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  // Classic red-and-white striped octagonal lighthouse with cantilevered gallery deck
  const base = paintGeometry(new THREE.CylinderGeometry(0.024 * s, 0.03 * s, 0.03 * s, 8), '#faf6ee');
  base.translate(0, 0.015 * s, 0);

  const stripe1 = paintGeometry(new THREE.CylinderGeometry(0.021 * s, 0.024 * s, 0.022 * s, 8), '#d94841');
  stripe1.translate(0, 0.041 * s, 0);

  const mid = paintGeometry(new THREE.CylinderGeometry(0.0185 * s, 0.021 * s, 0.024 * s, 8), '#faf6ee');
  mid.translate(0, 0.064 * s, 0);

  const stripe2 = paintGeometry(new THREE.CylinderGeometry(0.0165 * s, 0.0185 * s, 0.018 * s, 8), '#d94841');
  stripe2.translate(0, 0.085 * s, 0);

  const gallery = paintGeometry(new THREE.CylinderGeometry(0.024 * s, 0.02 * s, 0.008 * s, 8), '#434b5c');
  gallery.translate(0, 0.097 * s, 0);

  const cap = paintGeometry(new THREE.ConeGeometry(0.02 * s, 0.024 * s, 8), '#d94841');
  cap.translate(0, 0.129 * s, 0);

  const finial = paintGeometry(new THREE.SphereGeometry(0.0045 * s, 6, 5), '#ffd978');
  finial.translate(0, 0.143 * s, 0);

  const merged = mergeGeometries([base, stripe1, mid, stripe2, gallery, cap, finial]);
  base.dispose();
  stripe1.dispose();
  mid.dispose();
  stripe2.dispose();
  gallery.dispose();
  cap.dispose();
  finial.dispose();
  return merged;
}

function createLighthouseBeamGeometry(): THREE.BufferGeometry {
  const cone = new THREE.ConeGeometry(0.098, 0.54, 10, 1, true);
  cone.rotateX(-Math.PI / 2);
  cone.translate(0, 0, 0.27);
  return cone;
}

function createVolcanoConeGeometry(): THREE.BufferGeometry {
  // Craggy stepped basalt volcano caldera with flanking ridges
  const main = new THREE.CylinderGeometry(0.044, 0.14, 0.17, 7, 1);
  main.translate(0, 0.078, 0);

  const ridgeA = new THREE.ConeGeometry(0.052, 0.115, 5);
  ridgeA.translate(0.055, 0.05, 0.032);

  const ridgeB = new THREE.ConeGeometry(0.046, 0.098, 5);
  ridgeB.translate(-0.058, 0.044, -0.024);

  const merged = mergeGeometries([main, ridgeA, ridgeB]);
  main.dispose();
  ridgeA.dispose();
  ridgeB.dispose();
  return merged;
}

function createLavaRimGeometry(): THREE.BufferGeometry {
  const rim = new THREE.TorusGeometry(0.04, 0.011, 5, 8);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 0.16, 0);
  const pool = new THREE.CylinderGeometry(0.038, 0.034, 0.012, 7);
  pool.translate(0, 0.155, 0);
  const merged = mergeGeometries([rim, pool]);
  rim.dispose();
  pool.dispose();
  return merged;
}

function createLavaVeinsGeometry(): THREE.BufferGeometry {
  // 3 snaking glowing magma ribbons hugging the volcano cone slopes (UV.y = 1 at crater, 0 at base)
  const parts: THREE.BufferGeometry[] = [];
  const angles = [0.2, 2.35, 4.45];

  for (let v = 0; v < angles.length; v++) {
    const baseAngle = angles[v];
    const ribbon = new THREE.PlaneGeometry(0.014, 0.155, 1, 7);
    const pos = ribbon.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i); // -0.007 .. +0.007
      const py = pos.getY(i); // -0.0775 .. +0.0775
      const t = (0.0775 - py) / 0.155; // 0 at crater rim, 1 at base
      const yH = 0.158 * (1 - t) + 0.012;
      const radius = 0.045 + t * 0.094;
      const snake = Math.sin(t * Math.PI * 2.5 + v * 1.9) * 0.24;
      const theta = baseAngle + snake + px * 8.0;
      pos.setXYZ(i, Math.cos(theta) * radius, yH, Math.sin(theta) * radius);
    }
    ribbon.computeVertexNormals();
    parts.push(ribbon);
  }

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createSanctuaryColonnadeGeometry(): THREE.BufferGeometry {
  // Stepped marble 2-tier plinth + 6 classical colonnade pillars + hexagonal entablature ring
  const parts: THREE.BufferGeometry[] = [];

  const step1 = new THREE.CylinderGeometry(0.092, 0.102, 0.016, 6);
  step1.translate(0, 0.008, 0);
  parts.push(step1);

  const step2 = new THREE.CylinderGeometry(0.076, 0.084, 0.014, 6);
  step2.translate(0, 0.022, 0);
  parts.push(step2);

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const r = 0.062;
    const pillar = new THREE.CylinderGeometry(0.0085, 0.01, 0.088, 6);
    pillar.translate(Math.cos(ang) * r, 0.072, Math.sin(ang) * r);
    parts.push(pillar);
  }

  const entablature = new THREE.TorusGeometry(0.062, 0.011, 5, 6);
  entablature.rotateX(Math.PI / 2);
  entablature.translate(0, 0.118, 0);
  parts.push(entablature);

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createCrystalPrismGeometry(): THREE.BufferGeometry {
  // Hovering faceted arcane crystal prism
  const crystal = new THREE.OctahedronGeometry(0.036, 0);
  crystal.scale(0.76, 1.65, 0.76);
  return crystal;
}

function createAstrolabeRingGeometry(): THREE.BufferGeometry {
  // Ornate golden astrolabe ring with 4 cardinal compass studs
  const parts: THREE.BufferGeometry[] = [];
  const ring = new THREE.TorusGeometry(0.078, 0.0085, 6, 18);
  ring.rotateX(Math.PI / 2);
  parts.push(ring);

  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const stud = new THREE.OctahedronGeometry(0.012, 0);
    stud.translate(Math.cos(ang) * 0.078, 0, Math.sin(ang) * 0.078);
    parts.push(stud);
  }

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createArchedBridgeGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  // Tiny arched stone bridge spanning along Z with low stone parapets on left/right
  const parts: THREE.BufferGeometry[] = [];
  const span = 0.095 * s;
  const width = 0.028 * s;

  // 3-segment humped stone deck
  const segs: [number, number, number][] = [
    [-0.03 * s, 0.008 * s, 0.32],
    [0, 0.016 * s, 0],
    [0.03 * s, 0.008 * s, -0.32],
  ];
  for (const [z, y, tilt] of segs) {
    const deck = new THREE.BoxGeometry(width, 0.008 * s, span * 0.38);
    deck.rotateX(tilt);
    deck.translate(0, y, z);
    parts.push(deck);

    // Left & right stone parapets
    for (const side of [-1, 1]) {
      const wall = new THREE.BoxGeometry(0.0045 * s, 0.01 * s, span * 0.36);
      wall.rotateX(tilt);
      wall.translate(side * (width * 0.44), y + 0.007 * s, z);
      parts.push(wall);
    }
  }

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createPlazaWellGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  const parts: THREE.BufferGeometry[] = [];

  const stoneRim = new THREE.CylinderGeometry(0.018 * s, 0.02 * s, 0.016 * s, 7);
  stoneRim.translate(0, 0.008 * s, 0);
  parts.push(stoneRim);

  for (const side of [-1, 1]) {
    const post = new THREE.BoxGeometry(0.0035 * s, 0.024 * s, 0.0035 * s);
    post.translate(side * 0.014 * s, 0.024 * s, 0);
    parts.push(post);
  }

  const canopy = new THREE.ConeGeometry(0.023 * s, 0.016 * s, 4);
  canopy.rotateY(Math.PI / 4);
  canopy.translate(0, 0.041 * s, 0);
  parts.push(canopy);

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createDesertRuinGeometry(): THREE.BufferGeometry {
  const s = STORYBOOK_SCALE;
  // Desert sandstone stepped plinth + tapered obelisk + weathered broken column
  const parts: THREE.BufferGeometry[] = [];

  const step1 = new THREE.BoxGeometry(0.052 * s, 0.012 * s, 0.052 * s);
  step1.translate(0, 0.006 * s, 0);
  parts.push(step1);

  const step2 = new THREE.BoxGeometry(0.036 * s, 0.01 * s, 0.036 * s);
  step2.translate(0, 0.017 * s, 0);
  parts.push(step2);

  const shaft = new THREE.CylinderGeometry(0.007 * s, 0.013 * s, 0.064 * s, 4);
  shaft.rotateY(Math.PI / 4);
  shaft.translate(0, 0.054 * s, 0);
  parts.push(shaft);

  const pyramidion = new THREE.ConeGeometry(0.0095 * s, 0.016 * s, 4);
  pyramidion.rotateY(Math.PI / 4);
  pyramidion.translate(0, 0.094 * s, 0);
  parts.push(pyramidion);

  const brokenCol = new THREE.CylinderGeometry(0.007 * s, 0.008 * s, 0.028 * s, 6);
  brokenCol.rotateZ(0.14);
  brokenCol.translate(0.024 * s, 0.015 * s, 0.018 * s);
  parts.push(brokenCol);

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

function createWaterfallGeometry(): THREE.BufferGeometry {
  // Curved waterfall ribbon flowing down from mountain apex (+Y) outward along +Z
  const geo = new THREE.PlaneGeometry(0.04, 0.165, 2, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); // -0.0825 .. +0.0825
    const t = Math.max(0, Math.min(1, (0.0825 - y) / 0.165)); // 0 at top, 1 at bottom
    const zCurve = 0.022 + Math.pow(t, 0.72) * 0.098;
    const yHeight = 0.145 * (1 - t);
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
  float splashBottom = smoothstep(0.35, 0.0, vUv.y);

  vec3 waterCol = vec3(0.32, 0.86, 1.0);
  vec3 foamCol = vec3(0.95, 1.0, 1.05);
  float foamMask = clamp(pow(flow1 * 0.65 + flow2 * 0.35, 1.55) + splashBottom * 0.8, 0.0, 1.0);
  vec3 col = mix(waterCol, foamCol, foamMask * 0.84);

  float alpha = clamp(edgeFade * (0.7 + foamMask * 0.3), 0.0, 0.96);
  gl_FragColor = vec4(col, alpha);
}
`;

const LAVA_VEIN_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;
}
`;

const LAVA_VEIN_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uNightFactor;
varying vec2 vUv;

void main() {
  // Flowing incandescent magma down volcano slope (vUv.y: 1 at crater -> 0 at base)
  float flow = sin(vUv.y * 16.0 + uTime * 3.6) * 0.5 + 0.5;
  float pulse = 0.78 + 0.22 * sin(uTime * 2.8 + vUv.y * 6.0);
  float edge = sin(vUv.x * 3.14159265);
  float topHot = smoothstep(0.0, 0.85, vUv.y);

  vec3 magmaDark = vec3(1.15, 0.22, 0.04);
  vec3 magmaBright = vec3(2.15, 1.08, 0.22);
  vec3 col = mix(magmaDark, magmaBright, clamp(flow * 0.65 + topHot * 0.55, 0.0, 1.0));
  col *= pulse * (0.85 + uNightFactor * 0.45);

  float alpha = smoothstep(0.05, 0.45, edge) * smoothstep(0.0, 0.14, vUv.y);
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
  private readonly palmTrunkMesh: THREE.InstancedMesh;
  private readonly palmFrondMesh: THREE.InstancedMesh;
  private readonly broadleafMesh: THREE.InstancedMesh;
  private readonly pineMesh: THREE.InstancedMesh;
  private readonly rocksMesh: THREE.InstancedMesh;
  private readonly alpineCragMesh: THREE.InstancedMesh;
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

  // v2 & v3 handcrafted diorama meshes
  private readonly volcanoMesh: THREE.InstancedMesh;
  private readonly lavaMesh: THREE.InstancedMesh;
  private readonly lavaMat: THREE.MeshStandardMaterial;
  private readonly lavaVeinsMesh: THREE.InstancedMesh;
  private readonly lavaVeinsUniforms: { uTime: { value: number }; uNightFactor: { value: number } };
  private readonly sanctuaryArchMesh: THREE.InstancedMesh;
  private readonly crystalPrismMesh: THREE.InstancedMesh;
  private readonly crystalPrismMat: THREE.MeshStandardMaterial;
  private readonly astrolabeRingMesh: THREE.InstancedMesh;
  private readonly astrolabeRingMat: THREE.MeshStandardMaterial;
  private readonly waterfallMesh: THREE.InstancedMesh;
  private readonly waterfallUniforms: { uTime: { value: number } };
  private readonly waterfallMistMesh: THREE.InstancedMesh;
  private readonly bridgeMesh: THREE.InstancedMesh;
  private readonly wellMesh: THREE.InstancedMesh;
  private readonly lanternGlowMesh: THREE.InstancedMesh;
  private readonly lanternGlowMat: THREE.MeshStandardMaterial;
  private readonly desertRuinMesh: THREE.InstancedMesh;
  private readonly lighthouseTowerMesh: THREE.InstancedMesh;

  private windmills: AnimatedWindmill[] = [];
  private observatories: AnimatedObservatory[] = [];
  private lighthouses: AnimatedLighthouse[] = [];
  private crystalPrisms: AnimatedCrystalPrism[] = [];
  private astrolabeRings: AnimatedAstrolabeRing[] = [];
  private mistPuffs: AnimatedMistPuff[] = [];
  private lighthouseWonderUnlocked = false;
  private globalWindFactor = 1.0;

  // Scratch math objects
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly xAxis = new THREE.Vector3(1, 0, 0);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpNorm = new THREE.Vector3();
  private readonly tmpTanU = new THREE.Vector3();
  private readonly tmpTanV = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpSpin = new THREE.Quaternion();
  private readonly tmpTilt = new THREE.Quaternion();
  private readonly tmpTiltZ = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    this.group.name = 'PlanetProps';
    const s = STORYBOOK_SCALE;

    // 1. Trunks
    const trunkGeo = new THREE.CylinderGeometry(0.0058 * s, 0.0095 * s, 0.05 * s, 5);
    trunkGeo.translate(0, 0.025 * s, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.02, flatShading: true });
    this.trunksMesh = this.makeInstanced(trunkGeo, trunkMat, 900, true, true);

    // 2. Curved Palm Trunks
    const palmTrunkGeo = createPalmTrunkGeometry();
    const palmTrunkMat = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.02, flatShading: true });
    this.palmTrunkMesh = this.makeInstanced(palmTrunkGeo, palmTrunkMat, 180, true, true);

    // 3. 5-Frond Arched Palm Crowns (wind-swaying)
    const palmFrondGeo = createPalmFrondsGeometry();
    const palmFoliage = createFoliageMaterial({ swayHeight: 0.095 * s, swayScale: 1.15 });
    this.foliageUniforms.push(palmFoliage.uniforms);
    this.palmFrondMesh = this.makeInstanced(palmFrondGeo, palmFoliage.material, 180, true, true);

    // 4. Broadleaf / Sequoia canopies (wind-swaying)
    const broadleafGeo = createBroadleafGeometry();
    const bf = createFoliageMaterial({ swayHeight: 0.09 * s, swayScale: 1.0 });
    this.foliageUniforms.push(bf.uniforms);
    this.broadleafMesh = this.makeInstanced(broadleafGeo, bf.material, 700, true, true);

    // 5. Layered Pine trees (wind-swaying)
    const pineGeo = createPineGeometry();
    const pf = createFoliageMaterial({ swayHeight: 0.13 * s, swayScale: 0.85 });
    this.foliageUniforms.push(pf.uniforms);
    this.pineMesh = this.makeInstanced(pineGeo, pf.material, 650, true, true);

    // 6. Rocks / Outcrops / Glacial Crystals (wet rocks catch PMREM sheen)
    const rockGeo = new THREE.DodecahedronGeometry(0.03 * s, 0);
    rockGeo.translate(0, 0.015 * s, 0);
    const rockMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.12, flatShading: true });
    this.rocksMesh = this.makeInstanced(rockGeo, rockMat, 420, true, true);

    // 7. Multi-Peak Clustered Alpine Crags
    const cragGeo = createAlpineCragGeometry();
    const cragMat = new THREE.MeshStandardMaterial({ roughness: 0.74, metalness: 0.1, flatShading: true });
    this.alpineCragMesh = this.makeInstanced(cragGeo, cragMat, 180, true, true);

    // 8. Building bodies (cottages, windmill towers, observatory bases)
    const bodyGeo = new THREE.BoxGeometry(0.048 * s, 0.044 * s, 0.044 * s);
    bodyGeo.translate(0, 0.022 * s, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.76, metalness: 0.04, flatShading: true });
    this.bodyMesh = this.makeInstanced(bodyGeo, bodyMat, 450, true, true);

    // 9. Pitched Roofs with overhanging eaves & chimneys
    const roofGeo = createCottageRoofGeometry();
    const roofMat = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.06, flatShading: true });
    this.roofMesh = this.makeInstanced(roofGeo, roofMat, 450, true, true);

    // 10. HDR Emissive Cottage Windows & Lighthouse Glass Lantern Rooms (bloom > 1.1 at night!)
    const winGeo = new THREE.BoxGeometry(0.016 * s, 0.015 * s, 0.048 * s);
    winGeo.translate(0, 0.023 * s, 0);
    this.windowMat = new THREE.MeshStandardMaterial({
      color: '#ffe099',
      emissive: '#ffb038',
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.25,
    });
    this.windowMesh = this.makeInstanced(winGeo, this.windowMat, 420, true, false);

    // 11. Windmill spinning framed lattice sails
    const sailGeo = createWindmillSailGeometry();
    const sailMat = new THREE.MeshStandardMaterial({
      color: '#faf4e6',
      roughness: 0.62,
      metalness: 0.04,
      flatShading: true,
    });
    this.sailMesh = this.makeInstanced(sailGeo, sailMat, 90, false, true);

    // 12. Lighthouse sweeping night beams
    const beamGeo = createLighthouseBeamGeometry();
    this.beamMat = new THREE.MeshBasicMaterial({
      color: '#ffeda8',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beamMesh = this.makeInstanced(beamGeo, this.beamMat, 60, false, false);

    // 13. Observatory rotating polished copper domes (PMREM-reactive!)
    const domeGeo = createObservatoryDomeGeometry();
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#e0a064',
      roughness: 0.24,
      metalness: 0.78,
      flatShading: true,
    });
    this.domeMesh = this.makeInstanced(domeGeo, domeMat, 60, false, true);

    // 14. Golden wheat patches (wind-swaying)
    const wheatGeo = createWheatGeometry();
    const wf = createFoliageMaterial({ swayHeight: 0.045 * s, swayScale: 1.55 });
    this.foliageUniforms.push(wf.uniforms);
    this.wheatMesh = this.makeInstanced(wheatGeo, wf.material, 500, true, false);

    // 15. Wildflowers
    const flowerGeo = new THREE.OctahedronGeometry(0.0125 * s, 0);
    flowerGeo.translate(0, 0.0125 * s, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.64, flatShading: true });
    this.flowerMesh = this.makeInstanced(flowerGeo, flowerMat, 650, true, false);

    // 16. Footpaths, wooden harbor piers, and turquoise oasis pools
    const pathGeo = new THREE.BoxGeometry(0.025 * s, 0.008, 0.072 * s);
    pathGeo.translate(0, 0.004, 0);
    const pathMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.08, flatShading: true });
    this.pathMesh = this.makeInstanced(pathGeo, pathMat, 450, true, false);

    // 17. Craggy Basalt Volcano Cones
    const volcanoGeo = createVolcanoConeGeometry();
    const volcanoMat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      metalness: 0.08,
      flatShading: true,
    });
    this.volcanoMesh = this.makeInstanced(volcanoGeo, volcanoMat, 60, true, true);

    // 18. Volcano HDR Emissive Lava Crater Rims
    const lavaGeo = createLavaRimGeometry();
    this.lavaMat = new THREE.MeshStandardMaterial({
      color: '#ff8533',
      emissive: '#ff521a',
      emissiveIntensity: 1.6,
      roughness: 0.25,
      flatShading: true,
    });
    this.lavaMesh = this.makeInstanced(lavaGeo, this.lavaMat, 60, true, false);

    // 19. Animated Flowing HDR Lava Veins snaking down volcano slopes
    const lavaVeinsGeo = createLavaVeinsGeometry();
    this.lavaVeinsUniforms = {
      uTime: { value: 0 },
      uNightFactor: { value: 0 },
    };
    const lavaVeinsMat = new THREE.ShaderMaterial({
      uniforms: this.lavaVeinsUniforms,
      vertexShader: LAVA_VEIN_VERTEX_SHADER,
      fragmentShader: LAVA_VEIN_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lavaVeinsMesh = this.makeInstanced(lavaVeinsGeo, lavaVeinsMat, 60, false, false);

    // 20. Sanctuary / Sky Temple Stepped Marble Colonnade
    const archGeo = createSanctuaryColonnadeGeometry();
    const archMat = new THREE.MeshStandardMaterial({
      roughness: 0.42,
      metalness: 0.18,
      flatShading: true,
    });
    this.sanctuaryArchMesh = this.makeInstanced(archGeo, archMat, 80, true, true);

    // 21. Hovering Faceted Crystal Prisms (HDR emissive + glossy PMREM reflections)
    const prismGeo = createCrystalPrismGeometry();
    this.crystalPrismMat = new THREE.MeshStandardMaterial({
      color: '#b0fff8',
      emissive: '#64ecff',
      emissiveIntensity: 1.35,
      roughness: 0.12,
      metalness: 0.48,
      flatShading: true,
    });
    this.crystalPrismMesh = this.makeInstanced(prismGeo, this.crystalPrismMat, 90, true, true);

    // 22. Dual Counter-Rotating Golden Astrolabe Rings (metallic gold + HDR glow)
    const astrolabeGeo = createAstrolabeRingGeometry();
    this.astrolabeRingMat = new THREE.MeshStandardMaterial({
      color: '#ffe082',
      emissive: '#ffbe42',
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.85,
      flatShading: true,
    });
    this.astrolabeRingMesh = this.makeInstanced(astrolabeGeo, this.astrolabeRingMat, 160, true, true);

    // 23. Animated Waterfalls cascading down Glacial Springs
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

    // 24. Frothy Waterfall Plunge-Pool Mist Puffs
    const mistGeo = new THREE.DodecahedronGeometry(0.018, 0);
    const mistMat = new THREE.MeshBasicMaterial({
      color: '#e8fbff',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.waterfallMistMesh = this.makeInstanced(mistGeo, mistMat, 144, false, false);

    // 25. Tiny Arched Stone Bridges connecting adjacent Villages & Windmills
    const bridgeGeo = createArchedBridgeGeometry();
    const bridgeMat = new THREE.MeshStandardMaterial({
      roughness: 0.82,
      metalness: 0.05,
      flatShading: true,
    });
    this.bridgeMesh = this.makeInstanced(bridgeGeo, bridgeMat, 180, true, true);

    // 26. Village Stone Plaza Wells
    const wellGeo = createPlazaWellGeometry();
    const wellMat = new THREE.MeshStandardMaterial({
      roughness: 0.78,
      metalness: 0.06,
      flatShading: true,
    });
    this.wellMesh = this.makeInstanced(wellGeo, wellMat, 90, true, true);

    // 27. Warm HDR Glowing Street Lantern Orbs (bloom softly at twilight/night!)
    const lanternGeo = new THREE.OctahedronGeometry(0.0095 * s, 0);
    this.lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffebb0',
      emissive: '#ffaa30',
      emissiveIntensity: 0.4,
      roughness: 0.2,
      metalness: 0.1,
    });
    this.lanternGlowMesh = this.makeInstanced(lanternGeo, this.lanternGlowMat, 320, true, false);

    // 28. Desert Sandstone Obelisks & Stepped Ruins
    const ruinGeo = createDesertRuinGeometry();
    const ruinMat = new THREE.MeshStandardMaterial({
      roughness: 0.82,
      metalness: 0.06,
      flatShading: true,
    });
    this.desertRuinMesh = this.makeInstanced(ruinGeo, ruinMat, 90, true, true);

    // 29. Striped Harbor Lighthouse Towers (uses vertex colors!)
    const lhGeo = createLighthouseTowerGeometry();
    const lhMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.16,
      flatShading: true,
    });
    this.lighthouseTowerMesh = this.makeInstanced(lhGeo, lhMat, 60, false, true);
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
    this.palmTrunkMesh.count = 0;
    this.palmFrondMesh.count = 0;
    this.broadleafMesh.count = 0;
    this.pineMesh.count = 0;
    this.rocksMesh.count = 0;
    this.alpineCragMesh.count = 0;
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
    this.lavaVeinsMesh.count = 0;
    this.sanctuaryArchMesh.count = 0;
    this.crystalPrismMesh.count = 0;
    this.astrolabeRingMesh.count = 0;
    this.waterfallMesh.count = 0;
    this.waterfallMistMesh.count = 0;
    this.bridgeMesh.count = 0;
    this.wellMesh.count = 0;
    this.lanternGlowMesh.count = 0;
    this.desertRuinMesh.count = 0;
    this.lighthouseTowerMesh.count = 0;

    this.windmills = [];
    this.observatories = [];
    this.lighthouses = [];
    this.crystalPrisms = [];
    this.astrolabeRings = [];
    this.mistPuffs = [];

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
          this.tmpScale.set(0.56, 0.52, 0.56);
          this.addInstance(
            this.sanctuaryArchMesh,
            this.tmpPos,
            this.tmpQuat,
            this.tmpScale,
            '#9cb2d6'
          );
        }
        const localN = this.tmpNorm.copy(this.tmpPos).normalize();
        const hoverHeight = activated ? 0.25 : 0.125;
        const hoverPos = this.tmpPos.clone().addScaledVector(localN, hoverHeight);
        const bobPhase = rng() * Math.PI * 2;

        this.crystalPrisms.push({
          position: hoverPos,
          normal: localN.clone(),
          baseQuat: this.tmpQuat.clone(),
          spinAngle: rng() * Math.PI * 2,
          spinSpeed: activated ? 1.5 : 0.65,
          bobPhase,
          scale: activated ? 0.88 : 0.54,
          color: new THREE.Color(activated ? '#ffe28a' : '#80f0ff'),
        });

        this.astrolabeRings.push({
          position: hoverPos.clone(),
          normal: localN.clone(),
          baseQuat: this.tmpQuat.clone(),
          spinAngle: rng() * Math.PI * 2,
          spinSpeed: activated ? 1.35 : 0.55,
          bobPhase,
          scale: activated ? 0.92 : 0.58,
          color: new THREE.Color(activated ? '#ffd978' : '#7ae8ff'),
          tiltX: activated ? 0.34 : 0.14,
          tiltZ: 0.1,
        });
      }

      if (!tile.biome) continue;

      const hasOceanNeighbor = cell.neighbors.some((nbId) => tiles[nbId]?.biome === 'ocean');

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

            // Equatorial coastal forests get curved fronded palm trees along the shore!
            if (isEq && hasOceanNeighbor && !isAncient && t >= treeCount - 2) {
              this.placePalmTree(this.tmpPos, this.tmpQuat, sc * 0.92);
              continue;
            }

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
            const flowerCount = tile.evolution === 'wildflower_valley' ? 9 : 3;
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

            // Equatorial coastal meadows get a solitary graceful shoreline palm
            if (cell.climateZone === 'equatorial' && hasOceanNeighbor) {
              const pAng = rng() * Math.PI * 2;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(pAng) * 0.065,
                Math.sin(pAng) * 0.065,
                pAng,
                this.tmpPos,
                this.tmpQuat
              );
              this.placePalmTree(this.tmpPos, this.tmpQuat, 0.86);
            }
          }
          break;
        }

        case 'mountain': {
          const isSnow = tile.evolution === 'snow_peak';
          const isGlacial = tile.evolution === 'glacial_spring';
          const yaw = rng() * Math.PI * 2;

          // Multi-peak clustered alpine crag silhouette
          this.placeOnTile(cell, surfR - 0.008, 0, 0, yaw, this.tmpPos, this.tmpQuat);
          const cragScale = isSnow ? 1.18 : isGlacial ? 1.04 : 0.96;
          this.tmpScale.set(cragScale, cragScale * (isSnow ? 1.24 : 1.05), cragScale);
          const cragCol = isSnow ? '#e8f4fc' : isGlacial ? '#b4dce8' : '#8b93a2';
          this.addInstance(this.alpineCragMesh, this.tmpPos, this.tmpQuat, this.tmpScale, cragCol);

          // Flanking alpine boulders / glacial crystal shards
          const rockCount = isSnow ? 2 : 3;
          for (let r = 0; r < rockCount; r++) {
            const angle = (r / rockCount) * Math.PI * 2 + rng() * 0.8;
            const dist = 0.062 + rng() * 0.032;
            this.placeOnTile(
              cell,
              surfR - 0.008,
              Math.cos(angle) * dist,
              Math.sin(angle) * dist,
              rng() * Math.PI * 2,
              this.tmpPos,
              this.tmpQuat
            );
            const sc = 0.58 + rng() * 0.36;
            this.tmpScale.set(sc, sc * (0.95 + rng() * 0.45), sc);
            const col = isGlacial ? '#78d8ee' : isSnow ? '#d4e6f5' : '#7b8391';
            this.addInstance(this.rocksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
          }

          // Animated shimmering waterfall + frothy plunge-pool mist on Glacial Springs!
          if (isGlacial) {
            const wfYaw = rng() * Math.PI * 2;
            this.placeOnTile(cell, surfR, 0, 0, wfYaw, this.tmpPos, this.tmpQuat);
            this.tmpScale.set(1.0, 1.0, 1.0);
            this.addInstance(this.waterfallMesh, this.tmpPos, this.tmpQuat, this.tmpScale);

            const localN = this.tmpNorm.copy(this.tmpPos).normalize();
            const forwardZ = new THREE.Vector3(0, 0, 1).applyQuaternion(this.tmpQuat);
            const rightX = new THREE.Vector3(1, 0, 0).applyQuaternion(this.tmpQuat);
            const plungeBase = this.tmpPos
              .clone()
              .addScaledVector(forwardZ, 0.115)
              .addScaledVector(localN, 0.006);

            // 3 billowing frothy mist puffs at the plunge pool
            for (let m = 0; m < 3; m++) {
              const lateral = (m - 1) * 0.018;
              this.mistPuffs.push({
                position: plungeBase.clone().addScaledVector(rightX, lateral),
                normal: localN.clone(),
                tangent: forwardZ.clone(),
                baseQuat: this.tmpQuat.clone(),
                phase: m * 2.1 + rng() * 2.0,
                scale: 0.8 + (m === 1 ? 0.35 : 0.0),
              });
            }
          }
          break;
        }

        case 'desert': {
          if (tile.evolution === 'emerald_oasis') {
            // Shimmering turquoise oasis pool disc in center
            this.placeOnTile(cell, surfR + 0.002, 0, 0, rng() * Math.PI, this.tmpPos, this.tmpQuat);
            this.tmpScale.set(2.4, 0.5, 0.85);
            this.addInstance(this.pathMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#34d8c4');

            // 3 curved fronded palm trees arching gracefully around the oasis
            for (let p = 0; p < 3; p++) {
              const angle = (p / 3) * Math.PI * 2 + 0.4;
              const dist = 0.056;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                angle + Math.PI * 0.18,
                this.tmpPos,
                this.tmpQuat
              );
              this.placePalmTree(this.tmpPos, this.tmpQuat, 0.9 + (p % 2) * 0.16);
            }
          } else {
            // Desert sandstone obelisk & stepped ruins!
            this.placeOnTile(
              cell,
              surfR,
              (rng() - 0.5) * 0.03,
              (rng() - 0.5) * 0.03,
              rng() * Math.PI * 2,
              this.tmpPos,
              this.tmpQuat
            );
            const rSc = 0.86 + rng() * 0.24;
            this.tmpScale.set(rSc, rSc, rSc);
            this.addInstance(this.desertRuinMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#e0b072');

            // Terracotta desert rock outcrops
            for (let r = 0; r < 2; r++) {
              const angle = (r / 2) * Math.PI * 2 + rng() * 1.4;
              const dist = 0.058 + rng() * 0.03;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(angle) * dist,
                Math.sin(angle) * dist,
                rng() * Math.PI * 2,
                this.tmpPos,
                this.tmpQuat
              );
              const sc = 0.56 + rng() * 0.38;
              this.tmpScale.set(sc * 1.15, sc * 0.78, sc);
              const col = rng() < 0.5 ? '#cc814c' : '#d9985f';
              this.addInstance(this.rocksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, col);
            }

            // Equatorial coastal desert gets a curved beach palm
            if (cell.climateZone === 'equatorial' && hasOceanNeighbor) {
              const pAng = rng() * Math.PI * 2;
              this.placeOnTile(
                cell,
                surfR,
                Math.cos(pAng) * 0.068,
                Math.sin(pAng) * 0.068,
                pAng,
                this.tmpPos,
                this.tmpQuat
              );
              this.placePalmTree(this.tmpPos, this.tmpQuat, 0.82);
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
            const dist = isHarbor ? 0.054 : 0.048 + rng() * 0.022;
            this.placeOnTile(
              cell,
              surfR,
              Math.cos(angle) * dist,
              Math.sin(angle) * dist,
              angle + Math.PI * 0.5,
              this.tmpPos,
              this.tmpQuat
            );
            const sc = 0.78 + rng() * 0.22;
            this.tmpScale.set(sc, sc, sc);
            this.addInstance(this.bodyMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#f5ebd6');

            // Warm HDR glowing cottage windows
            this.addInstance(this.windowMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#ffd57a');

            // Pitched roof with eaves & chimney lifted on top of cottage body
            const localN = this.tmpNorm.copy(this.tmpPos).normalize();
            const roofPos = this.tmpPos.clone().addScaledVector(localN, 0.042 * s * sc);
            const roofCol = roofPalette[Math.floor(rng() * roofPalette.length)];
            this.addInstance(this.roofMesh, roofPos, this.tmpQuat, this.tmpScale, roofCol);
          }

          // Center plaza stone well + glowing plaza street lantern (on non-harbor villages)
          if (!isHarbor) {
            this.placeOnTile(cell, surfR, 0, 0, rng() * Math.PI * 2, this.tmpPos, this.tmpQuat);
            this.tmpScale.setScalar(isHamlet ? 0.95 : 0.82);
            this.addInstance(this.wellMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#cfc4b2');

            // Plaza street lantern
            this.placeStreetLantern(cell, surfR, 0.022, -0.02, '#ffcf6e');
          }

          // Harbor: wooden pier toward Ocean + detailed striped Lighthouse tower with glass lantern cap!
          if (isHarbor) {
            for (let k = 0; k < cell.neighbors.length; k++) {
              const nbId = cell.neighbors[k];
              if (tiles[nbId]?.biome === 'ocean') {
                const nbCell = this.cells[nbId];
                this.placePathBetween(cell, nbCell, surfR + 0.004, '#9c6f44', 1.15);
                break;
              }
            }

            // Detailed striped lighthouse tower
            this.placeOnTile(cell, surfR, -0.022, 0.022, 0, this.tmpPos, this.tmpQuat);
            this.tmpScale.setScalar(1.0);
            this.addInstance(this.lighthouseTowerMesh, this.tmpPos, this.tmpQuat, this.tmpScale);

            // Glass lantern room glowing at top of gallery deck
            const localN = this.tmpNorm.copy(this.tmpPos).normalize();
            const lanternPos = this.tmpPos.clone().addScaledVector(localN, 0.098 * s);
            this.tmpScale.set(0.62, 0.72, 0.62);
            this.addInstance(this.windowMesh, lanternPos, this.tmpQuat, this.tmpScale, '#fff2b0');

            this.lighthouses.push({
              position: lanternPos.clone(),
              normal: localN.clone(),
              baseQuat: this.tmpQuat.clone(),
              sweepAngle: rng() * Math.PI * 2,
              speed: 0.95 + rng() * 0.35,
            });
          }

          // Connected village footpaths, arched stone bridges & warm street lanterns!
          for (let k = 0; k < cell.neighbors.length; k++) {
            const nbId = cell.neighbors[k];
            const nbTile = tiles[nbId];
            if (
              nbId > i &&
              nbTile &&
              (nbTile.biome === 'village' || nbTile.biome === 'windmill')
            ) {
              const nbCell = this.cells[nbId];
              this.placePathBetween(cell, nbCell, surfR + 0.003, '#d9c59e', 0.74);
              // Tiny arched stone bridge + glowing street lantern at the settlement crossing!
              this.placeBridgeAndLanternBetween(cell, nbCell, surfR + 0.002);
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
            // Animated glowing lava veins snaking down the cone slopes!
            this.addInstance(this.lavaVeinsMesh, this.tmpPos, this.tmpQuat, this.tmpScale);
          }
          break;
        }

        case 'sanctuary': {
          const isSkyTemple = tile.evolution === 'sky_temple';
          const isCoral = tile.evolution === 'coral_sanctuary';
          const yaw = rng() * Math.PI * 2;
          this.placeOnTile(cell, surfR, 0, 0, yaw, this.tmpPos, this.tmpQuat);

          const archScale = isSkyTemple ? 1.2 : 1.0;
          this.tmpScale.set(archScale, archScale, archScale);
          const archCol = isSkyTemple ? '#ebedff' : isCoral ? '#ffc7d4' : '#e0f0ee';
          this.addInstance(
            this.sanctuaryArchMesh,
            this.tmpPos,
            this.tmpQuat,
            this.tmpScale,
            archCol
          );

          const localN = this.tmpNorm.copy(this.tmpPos).normalize();
          const hoverH = isSkyTemple ? 0.23 : 0.165;
          const hoverPos = this.tmpPos.clone().addScaledVector(localN, hoverH);
          const bobPhase = rng() * Math.PI * 2;

          // Hovering faceted crystal prism
          this.crystalPrisms.push({
            position: hoverPos,
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            spinAngle: rng() * Math.PI * 2,
            spinSpeed: isSkyTemple ? 1.7 : 1.1,
            bobPhase,
            scale: isSkyTemple ? 1.25 : 0.96,
            color: new THREE.Color(isSkyTemple ? '#d4b8ff' : isCoral ? '#ff96bd' : '#72fff2'),
          });

          // Dual counter-rotating golden astrolabe rings!
          this.astrolabeRings.push({
            position: hoverPos.clone(),
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            spinAngle: rng() * Math.PI * 2,
            spinSpeed: isSkyTemple ? 1.55 : 1.1,
            bobPhase,
            scale: isSkyTemple ? 1.22 : 0.95,
            color: new THREE.Color('#ffd978'),
            tiltX: 0.42,
            tiltZ: 0.15,
          });
          this.astrolabeRings.push({
            position: hoverPos.clone(),
            normal: localN.clone(),
            baseQuat: this.tmpQuat.clone(),
            spinAngle: rng() * Math.PI * 2 + 1.5,
            spinSpeed: isSkyTemple ? -2.05 : -1.45,
            bobPhase,
            scale: isSkyTemple ? 0.92 : 0.72,
            color: new THREE.Color(isSkyTemple ? '#ffeaa0' : '#ffcf70'),
            tiltX: -0.45,
            tiltZ: -0.22,
          });
          break;
        }

        default:
          break;
      }
    }

    this.markAllDirty();
    this.updateAnimatedProps(0, 0, 0);
  }

  private placePalmTree(pos: THREE.Vector3, quat: THREE.Quaternion, sc: number): void {
    this.tmpScale.set(sc, sc, sc);
    this.addInstance(this.palmTrunkMesh, pos, quat, this.tmpScale, '#a67b4d');
    this.addInstance(this.palmFrondMesh, pos, quat, this.tmpScale, '#49b86b');
  }

  private placeStreetLantern(
    cell: TileCell,
    surfR: number,
    uOff: number,
    vOff: number,
    glowHex: string
  ): void {
    const s = STORYBOOK_SCALE;
    this.placeOnTile(cell, surfR, uOff, vOff, 0, this.tmpPos, this.tmpQuat);
    // Slender dark iron lamppost
    this.tmpScale.set(0.24, 0.78, 0.24);
    this.addInstance(this.trunksMesh, this.tmpPos, this.tmpQuat, this.tmpScale, '#343a46');

    // Glowing amber lantern orb perched on top
    const localN = this.tmpNorm.copy(this.tmpPos).normalize();
    const headPos = this.tmpPos.clone().addScaledVector(localN, 0.042 * s);
    this.tmpScale.setScalar(1.0);
    this.addInstance(this.lanternGlowMesh, headPos, this.tmpQuat, this.tmpScale, glowHex);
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

  private placeBridgeAndLanternBetween(a: TileCell, b: TileCell, radius: number): void {
    const s = STORYBOOK_SCALE;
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

    this.tmpScale.set(0.92, 0.92, 0.92);
    this.addInstance(this.bridgeMesh, mid, quat, this.tmpScale, '#c7bfb0');

    // Warm street lantern beside the bridge entrance
    const lanternBase = mid
      .clone()
      .addScaledVector(right, 0.022 * s)
      .addScaledVector(dir, 0.028 * s)
      .normalize()
      .multiplyScalar(radius);
    const lanternN = lanternBase.clone().normalize();
    const lanternQuat = new THREE.Quaternion().setFromUnitVectors(this.up, lanternN);

    this.tmpScale.set(0.22, 0.72, 0.22);
    this.addInstance(this.trunksMesh, lanternBase, lanternQuat, this.tmpScale, '#343a46');

    const headPos = lanternBase.clone().addScaledVector(lanternN, 0.039 * s);
    this.tmpScale.setScalar(0.95);
    this.addInstance(this.lanternGlowMesh, headPos, lanternQuat, this.tmpScale, '#ffd070');
  }

  private markAllDirty(): void {
    const meshes = [
      this.trunksMesh,
      this.palmTrunkMesh,
      this.palmFrondMesh,
      this.broadleafMesh,
      this.pineMesh,
      this.rocksMesh,
      this.alpineCragMesh,
      this.bodyMesh,
      this.roofMesh,
      this.windowMesh,
      this.wheatMesh,
      this.flowerMesh,
      this.pathMesh,
      this.volcanoMesh,
      this.lavaMesh,
      this.lavaVeinsMesh,
      this.sanctuaryArchMesh,
      this.waterfallMesh,
      this.bridgeMesh,
      this.wellMesh,
      this.lanternGlowMesh,
      this.desertRuinMesh,
      this.lighthouseTowerMesh,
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

    // Waterfall & lava vein scrolling animations
    this.waterfallUniforms.uTime.value = elapsed;
    this.lavaVeinsUniforms.uTime.value = elapsed;
    this.lavaVeinsUniforms.uNightFactor.value = nightFactor;

    // Warm amber cottage windows & lighthouse lantern rooms bloom brightly at twilight & night (> 1.1 HDR!)
    this.windowMat.emissiveIntensity = 0.22 + nightFactor * 1.75;

    // Warm street lanterns along footpaths glow richly at twilight & night (> 1.1 HDR!)
    this.lanternGlowMat.emissiveIntensity = 0.35 + nightFactor * 2.15;

    // Volcanic lava crater pulses fiercely (> 1.1 HDR!)
    this.lavaMat.emissiveIntensity = 1.35 + Math.sin(elapsed * 3.4) * 0.28 + nightFactor * 0.95;

    // Hovering crystal prisms & golden astrolabe rings radiate HDR arcane glow (> 1.1 HDR!)
    this.crystalPrismMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 2.8) * 0.24 + nightFactor * 0.65;
    this.astrolabeRingMat.emissiveIntensity = 0.95 + Math.sin(elapsed * 2.2 + 1.0) * 0.22 + nightFactor * 0.6;

    // Lighthouse beams shine at night (stronger when Lighthouse Beacons wonder is unlocked)
    const beamPower = this.lighthouseWonderUnlocked ? 0.38 : 0.18;
    this.beamMat.opacity = Math.max(0, nightFactor - 0.15) * beamPower;

    this.updateAnimatedProps(clampedDt, elapsed, nightFactor);
  }

  private updateAnimatedProps(dt: number, elapsed: number, nightFactor: number): void {
    // 1. Spinning Windmill Sails
    const wmCount = Math.min(this.windmills.length, this.sailMesh.instanceMatrix.count);
    this.sailMesh.count = wmCount;
    for (let i = 0; i < wmCount; i++) {
      const wm = this.windmills[i];
      wm.spinAngle += dt * wm.spinSpeed * this.globalWindFactor;
      this.tmpSpin.setFromAxisAngle(this.zAxis, wm.spinAngle);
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

    // 4. Hovering Faceted Crystal Prisms
    const cpCount = Math.min(this.crystalPrisms.length, this.crystalPrismMesh.instanceMatrix.count);
    this.crystalPrismMesh.count = cpCount;
    for (let i = 0; i < cpCount; i++) {
      const cp = this.crystalPrisms[i];
      cp.spinAngle += dt * cp.spinSpeed;
      const bob = Math.sin(elapsed * 2.4 + cp.bobPhase) * 0.016;
      this.tmpPos.copy(cp.position).addScaledVector(cp.normal, bob);
      this.tmpSpin.setFromAxisAngle(cp.normal, cp.spinAngle);
      this.tmpQuat.copy(cp.baseQuat).premultiply(this.tmpSpin);
      this.tmpScale.setScalar(cp.scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.crystalPrismMesh.setMatrixAt(i, this.tmpMat);
      this.crystalPrismMesh.setColorAt(i, cp.color);
    }
    if (cpCount > 0) {
      this.crystalPrismMesh.instanceMatrix.needsUpdate = true;
      if (this.crystalPrismMesh.instanceColor) this.crystalPrismMesh.instanceColor.needsUpdate = true;
    }

    // 5. Dual Counter-Rotating Golden Astrolabe Rings
    const arCount = Math.min(this.astrolabeRings.length, this.astrolabeRingMesh.instanceMatrix.count);
    this.astrolabeRingMesh.count = arCount;
    for (let i = 0; i < arCount; i++) {
      const ar = this.astrolabeRings[i];
      ar.spinAngle += dt * ar.spinSpeed;
      const bob = Math.sin(elapsed * 2.4 + ar.bobPhase) * 0.016;
      this.tmpPos.copy(ar.position).addScaledVector(ar.normal, bob);

      this.tmpSpin.setFromAxisAngle(ar.normal, ar.spinAngle);
      this.tmpTilt.setFromAxisAngle(this.xAxis, ar.tiltX);
      this.tmpTiltZ.setFromAxisAngle(this.zAxis, ar.tiltZ);
      this.tmpQuat
        .copy(ar.baseQuat)
        .multiply(this.tmpTilt)
        .multiply(this.tmpTiltZ)
        .premultiply(this.tmpSpin);

      this.tmpScale.setScalar(ar.scale);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.astrolabeRingMesh.setMatrixAt(i, this.tmpMat);
      this.astrolabeRingMesh.setColorAt(i, ar.color);
    }
    if (arCount > 0) {
      this.astrolabeRingMesh.instanceMatrix.needsUpdate = true;
      if (this.astrolabeRingMesh.instanceColor) this.astrolabeRingMesh.instanceColor.needsUpdate = true;
    }

    // 6. Frothy Waterfall Plunge-Pool Mist Puffs
    const mistCount = Math.min(this.mistPuffs.length, this.waterfallMistMesh.instanceMatrix.count);
    this.waterfallMistMesh.count = mistCount;
    for (let i = 0; i < mistCount; i++) {
      const mp = this.mistPuffs[i];
      const cycle = (elapsed * 1.15 + mp.phase) % 1.0;
      const rise = cycle * 0.032;
      const spread = cycle * 0.014;
      const env = Math.sin(cycle * Math.PI);
      this.tmpPos
        .copy(mp.position)
        .addScaledVector(mp.normal, rise)
        .addScaledVector(mp.tangent, spread);
      this.tmpScale.setScalar(Math.max(0.05, mp.scale * (0.45 + env * 0.85)));
      this.tmpMat.compose(this.tmpPos, mp.baseQuat, this.tmpScale);
      this.waterfallMistMesh.setMatrixAt(i, this.tmpMat);
    }
    if (mistCount > 0) this.waterfallMistMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    const meshes = [
      this.trunksMesh,
      this.palmTrunkMesh,
      this.palmFrondMesh,
      this.broadleafMesh,
      this.pineMesh,
      this.rocksMesh,
      this.alpineCragMesh,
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
      this.lavaVeinsMesh,
      this.sanctuaryArchMesh,
      this.crystalPrismMesh,
      this.astrolabeRingMesh,
      this.waterfallMesh,
      this.waterfallMistMesh,
      this.bridgeMesh,
      this.wellMesh,
      this.lanternGlowMesh,
      this.desertRuinMesh,
      this.lighthouseTowerMesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
