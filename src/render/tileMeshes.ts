import * as THREE from 'three';
import { PLANET_GRID, mulberry32 } from '../math/geodesic';
import type {
  BiomeType,
  CosmeticThemeId,
  EvolutionState,
  TileCell,
  TileState,
  WorldWish,
} from '../sim/types';
import {
  enhanceTerrainMaterial,
  type TerrainShaderUniforms,
} from './shaders/terrainShader';
import { createWaterMaterial, type WaterShaderUniforms } from './shaders/waterShader';
import { COSMETIC_THEMES, getCosmeticTheme, type CosmeticThemePalette } from './themes';

export const PLANET_RADIUS = 1.6;
export const OCEAN_WATER_HEIGHT = 0.012;

interface TileSpring {
  offset: number;
  velocity: number;
  active: boolean;
}

interface TileGeoRange {
  terrainStart: number;
  terrainCount: number;
  waterStart: number;
  waterCount: number;
  edgeNeighbors: number[];
  microHeight: number;
}

const BIOME_BASE_HEIGHT: Record<BiomeType, number> = {
  ocean: -0.028,
  meadow: 0.036,
  forest: 0.042,
  desert: 0.038,
  village: 0.042,
  windmill: 0.046,
  observatory: 0.052,
  mountain: 0.072,
  volcano: 0.068,
  sanctuary: 0.056,
};

const BIOME_PREVIEW_COLORS: Record<BiomeType, string> = {
  ocean: '#38c8bc',
  meadow: '#74cc72',
  forest: '#3e8e57',
  mountain: '#9aa4b2',
  desert: '#e8bd72',
  village: '#e08b5c',
  windmill: '#e8c468',
  observatory: '#9f8ce8',
  volcano: '#f06438',
  sanctuary: '#66e6de',
};

export function getTileSurfaceHeight(tile: TileState, cell: TileCell): number {
  const rng = mulberry32(cell.id * 997 + 31);
  const micro = (rng() - 0.5) * 0.007;

  if (!tile.biome) {
    return 0.004 + (cell.isPentagon ? 0.006 : 0) + micro * 0.35;
  }

  let h = BIOME_BASE_HEIGHT[tile.biome] + micro;
  switch (tile.evolution) {
    case 'snow_peak':
      h += 0.024;
      break;
    case 'glacial_spring':
      h += 0.008;
      break;
    case 'ancient_canopy':
      h += 0.007;
      break;
    case 'stargazer_spire':
      h += 0.014;
      break;
    case 'harbor':
      h -= 0.008;
      break;
    case 'prosperous_hamlet':
      h += 0.005;
      break;
    case 'wildflower_valley':
    case 'golden_wheat':
      h += 0.003;
      break;
    case 'magma_spire':
      h += 0.022;
      break;
    case 'caldera_lagoon':
      h -= 0.008;
      break;
    case 'sky_temple':
      h += 0.02;
      break;
    case 'coral_sanctuary':
      h -= 0.006;
      break;
    default:
      break;
  }

  if (tile.biome === 'ocean') {
    return OCEAN_WATER_HEIGHT;
  }
  return h;
}

function getTileColors(
  tile: TileState,
  cell: TileCell,
  theme: CosmeticThemePalette,
  outTop: THREE.Color,
  outSide: THREE.Color,
  outApex: THREE.Color
): void {
  if (!tile.biome) {
    if (cell.isPentagon) {
      outTop.set(theme.pentagonTop).multiplyScalar(0.84);
      outApex.set(theme.pentagonApex).multiplyScalar(0.95);
      outSide.set(theme.pentagonSide).multiplyScalar(0.76);
    } else {
      // Sculpted starlight cartographer's midnight-slate bedrock
      outTop.set(theme.emptyTop).multiplyScalar(0.74);
      outApex.set(theme.emptyApex).multiplyScalar(0.68);
      outSide.set(theme.emptySide).multiplyScalar(0.62);

      const absLat = Math.abs(cell.center.y);
      if (cell.climateZone === 'polar' || absLat > 0.68) {
        // Subtle polar frost tint near the poles
        const frostAmt = Math.min(1, Math.max(0, (absLat - 0.58) * 1.8));
        outTop.lerp(new THREE.Color('#526b91'), 0.28 + frostAmt * 0.24);
        outApex.lerp(new THREE.Color('#6884ad'), 0.24 + frostAmt * 0.24);
      } else if (cell.climateZone === 'equatorial') {
        // Subtle warm bronze-slate cartographer's tint near the equator
        outTop.lerp(new THREE.Color('#4a4354'), 0.34);
        outApex.lerp(new THREE.Color('#3f3a4a'), 0.28);
      }
    }
    return;
  }

  switch (tile.biome) {
    case 'ocean':
      outTop.set(tile.evolution === 'deep_reef' ? '#124668' : '#1b6480');
      outApex.copy(outTop);
      outSide.set('#10354f');
      break;
    case 'meadow':
      if (tile.evolution === 'golden_wheat') {
        outTop.set('#d9b652');
        outApex.set('#e8c968');
        outSide.set('#967c3a');
      } else if (tile.evolution === 'wildflower_valley') {
        outTop.set(theme.meadowTop).offsetHSL(0, 0.06, 0.04);
        outApex.set(theme.meadowApex).offsetHSL(0, 0.08, 0.05);
        outSide.set(theme.meadowSide);
      } else if (cell.climateZone === 'polar') {
        outTop.set(theme.meadowPolarTop);
        outApex.set(theme.meadowPolarApex);
        outSide.set(theme.meadowPolarSide);
      } else {
        outTop.set(theme.meadowTop);
        outApex.set(theme.meadowApex);
        outSide.set(theme.meadowSide);
      }
      break;
    case 'forest':
      if (tile.evolution === 'ancient_canopy') {
        outTop.set(theme.forestAncientTop);
        outApex.set(theme.forestAncientApex);
        outSide.set(theme.forestAncientSide);
      } else if (cell.climateZone === 'polar') {
        outTop.set('#4c7c6a');
        outApex.set('#5e8f7d');
        outSide.set('#325448');
      } else {
        outTop.set(theme.forestTop);
        outApex.set(theme.forestApex);
        outSide.set(theme.forestSide);
      }
      break;
    case 'mountain':
      if (tile.evolution === 'snow_peak') {
        outTop.set('#a3b1bd');
        outApex.set('#eef6fc');
        outSide.set('#606c78');
      } else if (tile.evolution === 'glacial_spring') {
        outTop.set('#7c98a8');
        outApex.set('#cfe8f5');
        outSide.set('#4e6473');
      } else {
        outTop.set('#828894');
        outApex.set(cell.climateZone === 'polar' ? '#d4e1ea' : '#9ea4b0');
        outSide.set('#555b66');
      }
      break;
    case 'desert':
      if (tile.evolution === 'emerald_oasis') {
        outTop.set('#d4b96a');
        outApex.set('#4bc4b2');
        outSide.set('#9b7f44');
      } else {
        outTop.set('#e5b96f');
        outApex.set('#f0ca84');
        outSide.set('#b08245');
      }
      break;
    case 'village':
      if (tile.evolution === 'harbor') {
        outTop.set('#c4b08b');
        outApex.set('#d4c29e');
        outSide.set('#87775b');
      } else if (tile.evolution === 'prosperous_hamlet') {
        outTop.set(theme.meadowTop).lerp(new THREE.Color('#b5cc72'), 0.25);
        outApex.set(theme.meadowApex).lerp(new THREE.Color('#c8db84'), 0.25);
        outSide.set(theme.meadowSide);
      } else {
        outTop.set(theme.meadowTop).lerp(new THREE.Color('#9ab86c'), 0.2);
        outApex.set(theme.meadowApex).lerp(new THREE.Color('#adc97d'), 0.2);
        outSide.set(theme.meadowSide);
      }
      break;
    case 'windmill':
      outTop.set(theme.meadowTop).lerp(new THREE.Color('#c9c964'), 0.35);
      outApex.set(theme.meadowApex).lerp(new THREE.Color('#dbdb74'), 0.35);
      outSide.set(theme.meadowSide);
      break;
    case 'observatory':
      if (tile.evolution === 'stargazer_spire') {
        outTop.set('#7b76a8');
        outApex.set('#a39cd9');
        outSide.set('#4c4870');
      } else {
        outTop.set('#87849c');
        outApex.set('#9d9ab5');
        outSide.set('#565468');
      }
      break;
    case 'volcano':
      if (tile.evolution === 'caldera_lagoon') {
        // Basalt rim around luminous turquoise geothermal lagoon
        outTop.set('#4c454d');
        outApex.set('#3bd6c6');
        outSide.set('#2e2930');
      } else if (tile.evolution === 'magma_spire') {
        // Incandescent obsidian + blazing lava core
        outTop.set('#4d3538');
        outApex.set('#ff8f2e');
        outSide.set('#2a1d22');
      } else {
        // Volcanic ash basalt + warm magma-crater vertex tinting
        outTop.set('#544446');
        outApex.set('#ff6829');
        outSide.set('#33282b');
      }
      break;
    case 'sanctuary':
      if (tile.evolution === 'sky_temple') {
        // Radiant crystal-floor pearl & celestial violet glow
        outTop.set('#8e9cf2');
        outApex.set('#d8e6ff');
        outSide.set('#4f5799');
      } else if (tile.evolution === 'coral_sanctuary') {
        // Luminous coral reef floor + turquoise crystal
        outTop.set('#54d4c6');
        outApex.set('#ff9bb3');
        outSide.set('#2e7d7d');
      } else {
        // Mystical jade-crystal sanctuary floor glow
        outTop.set('#56bfb8');
        outApex.set('#9efaf2');
        outSide.set('#327578');
      }
      break;
  }

  // Gentle rain darkening & enrichment
  if (tile.rainBoost > 0.02 && tile.biome !== 'ocean') {
    const darken = 1 - Math.min(tile.rainBoost, 1) * 0.16;
    outTop.multiplyScalar(darken);
    outApex.multiplyScalar(darken);
    outSide.multiplyScalar(darken);
  }
}

export class TileMeshSystem {
  public readonly group = new THREE.Group();
  public readonly terrainMesh: THREE.Mesh;
  public readonly terrainUniforms: TerrainShaderUniforms;
  public readonly waterMesh: THREE.Mesh;
  public readonly waterUniforms: WaterShaderUniforms;

  private readonly cells: readonly TileCell[] = PLANET_GRID;
  private readonly pentagonCells: readonly TileCell[] = PLANET_GRID.filter((c) => c.isPentagon);
  private readonly ranges: TileGeoRange[] = [];
  private readonly faceToTileId: Uint16Array;

  private readonly terrainPos: Float32Array;
  private readonly terrainNorm: Float32Array;
  private readonly terrainCol: Float32Array;
  private readonly terrainGeo: THREE.BufferGeometry;

  private readonly waterPos: Float32Array;
  private readonly waterShore: Float32Array;
  private readonly waterDeep: Float32Array;
  private readonly waterGeo: THREE.BufferGeometry;

  private readonly leyMesh: THREE.Mesh;
  private readonly leyMat: THREE.MeshBasicMaterial;
  private readonly leyColors: Float32Array;
  private readonly leyGeo: THREE.BufferGeometry;
  private readonly leyVertsPerPentagon = 60; // outer ring (30) + inner constellation ring (30)

  private readonly ghostMesh: THREE.Mesh;
  private readonly ghostMat: THREE.MeshStandardMaterial;
  private ghostTileId: number | null = null;
  private ghostPulse = 0;

  private readonly inspectMesh: THREE.Mesh;
  private readonly inspectMat: THREE.MeshBasicMaterial;
  private inspectTileId: number | null = null;

  private readonly wishMesh: THREE.InstancedMesh;
  private activeWishes: readonly WorldWish[] = [];

  private readonly springs: TileSpring[] = [];
  private tileStates: readonly TileState[] = [];
  private theme: CosmeticThemePalette = COSMETIC_THEMES.classic;

  // Reusable scratch objects to avoid GC in hot loops
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly tmpAB = new THREE.Vector3();
  private readonly tmpAC = new THREE.Vector3();
  private readonly tmpN = new THREE.Vector3();
  private readonly tmpColTop = new THREE.Color();
  private readonly tmpColSide = new THREE.Color();
  private readonly tmpColApex = new THREE.Color();
  private readonly tmpColEdge = new THREE.Color();
  private readonly tmpColBeach = new THREE.Color();
  private readonly tmpColCliff = new THREE.Color();
  private readonly tmpColLattice = new THREE.Color();
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpScale = new THREE.Vector3();

  constructor() {
    this.group.name = 'PlanetTiles';

    // Precompute vertex counts and edge->neighbor mappings
    let totalTerrainVerts = 0;
    let totalWaterVerts = 0;

    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i];
      const n = cell.vertices.length;
      const rng = mulberry32(cell.id * 997 + 31);
      const microHeight = (rng() - 0.5) * 0.007;

      // Map each polygon edge (v[e], v[(e+1)%n]) to the adjacent neighbor cell ID
      const edgeNeighbors: number[] = [];
      for (let e = 0; e < n; e++) {
        const v0 = cell.vertices[e];
        const v1 = cell.vertices[(e + 1) % n];
        const mx = (v0.x + v1.x) * 0.5;
        const my = (v0.y + v1.y) * 0.5;
        const mz = (v0.z + v1.z) * 0.5;

        let bestNb = cell.neighbors[0];
        let bestDot = -Infinity;
        for (let k = 0; k < cell.neighbors.length; k++) {
          const nb = this.cells[cell.neighbors[k]];
          const d = nb.center.x * mx + nb.center.y * my + nb.center.z * mz;
          if (d > bestDot) {
            bestDot = d;
            bestNb = nb.id;
          }
        }
        edgeNeighbors.push(bestNb);
      }

      const terrainCount = n * 15; // n center tris (3n) + n bevel quads (6n) + n side quads (6n)
      const waterCount = n * 3; // n fan tris

      this.ranges.push({
        terrainStart: totalTerrainVerts,
        terrainCount,
        waterStart: totalWaterVerts,
        waterCount,
        edgeNeighbors,
        microHeight,
      });

      totalTerrainVerts += terrainCount;
      totalWaterVerts += waterCount;
      this.springs.push({ offset: 0, velocity: 0, active: false });
    }

    this.faceToTileId = new Uint16Array(totalTerrainVerts / 3);
    for (let i = 0; i < this.cells.length; i++) {
      const r = this.ranges[i];
      const startFace = r.terrainStart / 3;
      const faceCount = r.terrainCount / 3;
      for (let f = 0; f < faceCount; f++) {
        this.faceToTileId[startFace + f] = i;
      }
    }

    // 1. Merged Terrain Mesh (1 draw call) — real-time shadow casting & receiving
    this.terrainPos = new Float32Array(totalTerrainVerts * 3);
    this.terrainNorm = new Float32Array(totalTerrainVerts * 3);
    this.terrainCol = new Float32Array(totalTerrainVerts * 3);
    this.terrainGeo = new THREE.BufferGeometry();
    this.terrainGeo.setAttribute('position', new THREE.BufferAttribute(this.terrainPos, 3));
    this.terrainGeo.setAttribute('normal', new THREE.BufferAttribute(this.terrainNorm, 3));
    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(this.terrainCol, 3));

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.05,
      flatShading: true,
    });
    const { uniforms: terrainUniforms } = enhanceTerrainMaterial(terrainMat);
    this.terrainUniforms = terrainUniforms;
    this.terrainMesh = new THREE.Mesh(this.terrainGeo, terrainMat);
    this.terrainMesh.castShadow = true;
    this.terrainMesh.receiveShadow = true;
    this.group.add(this.terrainMesh);

    // 2. Merged Ocean Water Cap Mesh (1 draw call)
    this.waterPos = new Float32Array(totalWaterVerts * 3);
    this.waterShore = new Float32Array(totalWaterVerts);
    this.waterDeep = new Float32Array(totalWaterVerts);
    const waterPhase = new Float32Array(totalWaterVerts);
    for (let i = 0; i < this.cells.length; i++) {
      const rng = mulberry32(i * 131 + 7);
      const phase = rng() * Math.PI * 2;
      const r = this.ranges[i];
      for (let v = 0; v < r.waterCount; v++) {
        waterPhase[r.waterStart + v] = phase;
      }
    }

    this.waterGeo = new THREE.BufferGeometry();
    this.waterGeo.setAttribute('position', new THREE.BufferAttribute(this.waterPos, 3));
    this.waterGeo.setAttribute('aShoreFactor', new THREE.BufferAttribute(this.waterShore, 1));
    this.waterGeo.setAttribute('aDeepFactor', new THREE.BufferAttribute(this.waterDeep, 1));
    this.waterGeo.setAttribute('aWavePhase', new THREE.BufferAttribute(waterPhase, 1));

    const { material: waterMat, uniforms: waterUniforms } = createWaterMaterial();
    this.waterUniforms = waterUniforms;
    this.waterMesh = new THREE.Mesh(this.waterGeo, waterMat);
    this.group.add(this.waterMesh);

    // 3. Pentagon Ley Node Geometric Constellation Rings Mesh (1 draw call)
    const { geo: leyGeo, colors: leyColors } = this.buildLeyNodeGeometry();
    this.leyGeo = leyGeo;
    this.leyColors = leyColors;
    this.leyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.leyMesh = new THREE.Mesh(this.leyGeo, this.leyMat);
    this.group.add(this.leyMesh);

    // 4. Ghost Preview Tile Mesh (1 draw call)
    this.ghostMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#ffffff',
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.62,
      roughness: 0.4,
      flatShading: true,
      depthWrite: false,
    });
    this.ghostMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMat);
    this.ghostMesh.visible = false;
    this.group.add(this.ghostMesh);

    // 5. Inspected Tile Highlight Ring Mesh (1 draw call when inspecting)
    this.inspectMat = new THREE.MeshBasicMaterial({
      color: '#8ff7ff',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.inspectMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.inspectMat);
    this.inspectMesh.visible = false;
    this.group.add(this.inspectMesh);

    // 6. World Wish floating crystal beacons (1 draw call, HDR emissive > 1.1 for selective bloom)
    const wishGeo = new THREE.OctahedronGeometry(0.052, 0);
    wishGeo.scale(0.85, 1.38, 0.85);
    const wishMat = new THREE.MeshStandardMaterial({
      color: '#ffe07d',
      emissive: '#ffb838',
      emissiveIntensity: 1.32,
      roughness: 0.18,
      metalness: 0.42,
      flatShading: true,
    });
    this.wishMesh = new THREE.InstancedMesh(wishGeo, wishMat, 12);
    this.wishMesh.count = 0;
    this.wishMesh.frustumCulled = false;
    this.group.add(this.wishMesh);

    // Initialize default empty tiles so mesh is valid immediately
    const initialStates: TileState[] = this.cells.map((c) => ({
      id: c.id,
      biome: null,
      evolution: 'none' as EvolutionState,
      temperature: 0.5,
      moisture: 0.2,
      rainBoost: 0,
      placedTurn: -1,
    }));
    this.syncTiles(initialStates, []);
  }

  public updateTerrainLighting(sunDir: THREE.Vector3, dayFactor: number, time: number): void {
    this.terrainUniforms.uSunDir.value.copy(sunDir);
    this.terrainUniforms.uDayFactor.value = dayFactor;
    this.terrainUniforms.uTime.value = time;
  }

  private buildLeyNodeGeometry(): { geo: THREE.BufferGeometry; colors: Float32Array } {
    const pentagons = this.pentagonCells;
    const vertCount = pentagons.length * this.leyVertsPerPentagon;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);

    const pushRing = (
      cell: TileCell,
      r: number,
      outerInset: number,
      innerInset: number,
      startPtr: number
    ): number => {
      let ptr = startPtr;
      for (let e = 0; e < 5; e++) {
        const v0 = cell.vertices[e];
        const v1 = cell.vertices[(e + 1) % 5];

        const o0x = (cell.center.x * (1 - outerInset) + v0.x * outerInset) * r;
        const o0y = (cell.center.y * (1 - outerInset) + v0.y * outerInset) * r;
        const o0z = (cell.center.z * (1 - outerInset) + v0.z * outerInset) * r;

        const o1x = (cell.center.x * (1 - outerInset) + v1.x * outerInset) * r;
        const o1y = (cell.center.y * (1 - outerInset) + v1.y * outerInset) * r;
        const o1z = (cell.center.z * (1 - outerInset) + v1.z * outerInset) * r;

        const i0x = (cell.center.x * (1 - innerInset) + v0.x * innerInset) * r;
        const i0y = (cell.center.y * (1 - innerInset) + v0.y * innerInset) * r;
        const i0z = (cell.center.z * (1 - innerInset) + v0.z * innerInset) * r;

        const i1x = (cell.center.x * (1 - innerInset) + v1.x * innerInset) * r;
        const i1y = (cell.center.y * (1 - innerInset) + v1.y * innerInset) * r;
        const i1z = (cell.center.z * (1 - innerInset) + v1.z * innerInset) * r;

        const verts = [
          o0x, o0y, o0z,
          o1x, o1y, o1z,
          i1x, i1y, i1z,
          o0x, o0y, o0z,
          i1x, i1y, i1z,
          i0x, i0y, i0z,
        ];
        for (let k = 0; k < verts.length; k++) {
          positions[ptr++] = verts[k];
        }
      }
      return ptr;
    };

    let ptr = 0;
    for (let p = 0; p < pentagons.length; p++) {
      const cell = pentagons[p];
      const r = PLANET_RADIUS + 0.016;
      // Outer pentagon rim + inner concentric constellation rune ring
      ptr = pushRing(cell, r, 0.96, 0.87, ptr);
      ptr = pushRing(cell, r + 0.001, 0.56, 0.48, ptr);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { geo, colors };
  }

  public setCosmeticTheme(themeId: CosmeticThemeId): void {
    this.theme = getCosmeticTheme(themeId);
    this.waterUniforms.uShallowColor.value.set(this.theme.waterShallow);
    this.waterUniforms.uDeepColor.value.set(this.theme.waterDeep);
    this.waterUniforms.uNightColor.value.set(this.theme.waterNight);
    this.waterUniforms.uFoamColor.value.set(this.theme.waterFoam);
    this.waterUniforms.uBiolume.value = this.theme.waterBiolume;

    if (this.tileStates.length === this.cells.length) {
      for (let i = 0; i < this.cells.length; i++) {
        this.writeTileGeometry(i);
      }
      this.terrainGeo.attributes.color.needsUpdate = true;
    }
  }

  public setInspectedTile(tileId: number | null): void {
    this.inspectTileId = tileId;
    if (tileId === null || tileId < 0 || tileId >= this.cells.length) {
      this.inspectMesh.visible = false;
      return;
    }

    const cell = this.cells[tileId];
    const state = this.tileStates[tileId];
    const surfH = state ? getTileSurfaceHeight(state, cell) : 0.04;
    const r = PLANET_RADIUS + surfH + 0.016;
    const n = cell.vertices.length;
    const positions: number[] = [];

    for (let e = 0; e < n; e++) {
      const v0 = cell.vertices[e];
      const v1 = cell.vertices[(e + 1) % n];

      const o0x = (cell.center.x * 0.01 + v0.x * 0.99) * r;
      const o0y = (cell.center.y * 0.01 + v0.y * 0.99) * r;
      const o0z = (cell.center.z * 0.01 + v0.z * 0.99) * r;

      const o1x = (cell.center.x * 0.01 + v1.x * 0.99) * r;
      const o1y = (cell.center.y * 0.01 + v1.y * 0.99) * r;
      const o1z = (cell.center.z * 0.01 + v1.z * 0.99) * r;

      const i0x = (cell.center.x * 0.16 + v0.x * 0.84) * r;
      const i0y = (cell.center.y * 0.16 + v0.y * 0.84) * r;
      const i0z = (cell.center.z * 0.16 + v0.z * 0.84) * r;

      const i1x = (cell.center.x * 0.16 + v1.x * 0.84) * r;
      const i1y = (cell.center.y * 0.16 + v1.y * 0.84) * r;
      const i1z = (cell.center.z * 0.16 + v1.z * 0.84) * r;

      positions.push(
        o0x, o0y, o0z,
        o1x, o1y, o1z,
        i1x, i1y, i1z,
        o0x, o0y, o0z,
        i1x, i1y, i1z,
        i0x, i0y, i0z
      );
    }

    this.inspectMesh.geometry.dispose();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.inspectMesh.geometry = geo;
    this.inspectMesh.visible = true;
  }

  public syncTiles(tiles: readonly TileState[], wishes: readonly WorldWish[]): void {
    this.tileStates = tiles;
    this.activeWishes = wishes.filter((w) => !w.completed);

    for (let i = 0; i < this.cells.length; i++) {
      this.writeTileGeometry(i);
      this.writeWaterGeometry(i);
    }

    this.terrainGeo.attributes.position.needsUpdate = true;
    this.terrainGeo.attributes.normal.needsUpdate = true;
    this.terrainGeo.attributes.color.needsUpdate = true;
    this.terrainGeo.computeBoundingSphere();

    this.waterGeo.attributes.position.needsUpdate = true;
    this.waterGeo.attributes.aShoreFactor.needsUpdate = true;
    this.waterGeo.attributes.aDeepFactor.needsUpdate = true;
    this.waterGeo.computeBoundingSphere();

    this.updateLeyNodeColors(0);

    if (this.inspectTileId !== null) {
      this.setInspectedTile(this.inspectTileId);
    }
  }

  /**
   * Clears all transient visual state (tile bounce springs, preview ghost,
   * inspector ring, and wish beacons) when switching to a new planet.
   */
  public resetForNewWorld(): void {
    for (let i = 0; i < this.springs.length; i++) {
      const sp = this.springs[i];
      sp.offset = 0;
      sp.velocity = 0;
      sp.active = false;
    }
    this.ghostTileId = null;
    this.ghostPulse = 0;
    this.ghostMesh.visible = false;
    this.inspectTileId = null;
    this.inspectMesh.visible = false;
    this.activeWishes = [];
    this.wishMesh.count = 0;
  }

  /**
   * Triggers a bouncy spring animation on the placed tile and a gentle outward ripple
   * on its immediate neighbors.
   */
  public triggerPlacementBounce(tileId: number, evolvedTileIds: readonly number[] = []): void {
    if (tileId < 0 || tileId >= this.springs.length) return;
    const sp = this.springs[tileId];
    sp.offset = -0.055;
    sp.velocity = 1.65;
    sp.active = true;

    const neighbors = this.cells[tileId].neighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const nb = this.springs[neighbors[i]];
      nb.velocity += 0.65;
      nb.active = true;
    }

    for (let i = 0; i < evolvedTileIds.length; i++) {
      const eid = evolvedTileIds[i];
      if (eid !== tileId && eid >= 0 && eid < this.springs.length) {
        const esp = this.springs[eid];
        esp.velocity += 1.05;
        esp.active = true;
      }
    }
  }

  public setPreview(tileId: number | null, biome: BiomeType | null, valid = true): void {
    this.ghostTileId = tileId;
    if (tileId === null || tileId < 0 || tileId >= this.cells.length) {
      this.ghostMesh.visible = false;
      return;
    }

    const cell = this.cells[tileId];
    const colorHex = !valid
      ? '#ff5f6d'
      : biome
        ? BIOME_PREVIEW_COLORS[biome]
        : '#ffffff';

    this.ghostMat.color.set(colorHex);
    this.ghostMat.emissive.set(colorHex);
    this.ghostMat.emissiveIntensity = valid ? 0.52 : 0.65;
    this.ghostMat.opacity = valid ? 0.58 : 0.45;

    // Rebuild lightweight ghost polygon cap
    const n = cell.vertices.length;
    const baseH =
      biome && this.tileStates[tileId]
        ? Math.max(BIOME_BASE_HEIGHT[biome], 0.024) + 0.025
        : 0.045;
    const rTop = PLANET_RADIUS + baseH;
    const rBot = PLANET_RADIUS + baseH - 0.022;

    const positions: number[] = [];
    for (let e = 0; e < n; e++) {
      const v0 = cell.vertices[e];
      const v1 = cell.vertices[(e + 1) % n];

      const t0x = (cell.center.x * 0.08 + v0.x * 0.92) * rTop;
      const t0y = (cell.center.y * 0.08 + v0.y * 0.92) * rTop;
      const t0z = (cell.center.z * 0.08 + v0.z * 0.92) * rTop;

      const t1x = (cell.center.x * 0.08 + v1.x * 0.92) * rTop;
      const t1y = (cell.center.y * 0.08 + v1.y * 0.92) * rTop;
      const t1z = (cell.center.z * 0.08 + v1.z * 0.92) * rTop;

      const cx = cell.center.x * (rTop + 0.006);
      const cy = cell.center.y * (rTop + 0.006);
      const cz = cell.center.z * (rTop + 0.006);

      const b0x = (cell.center.x * 0.04 + v0.x * 0.96) * rBot;
      const b0y = (cell.center.y * 0.04 + v0.y * 0.96) * rBot;
      const b0z = (cell.center.z * 0.04 + v0.z * 0.96) * rBot;

      const b1x = (cell.center.x * 0.04 + v1.x * 0.96) * rBot;
      const b1y = (cell.center.y * 0.04 + v1.y * 0.96) * rBot;
      const b1z = (cell.center.z * 0.04 + v1.z * 0.96) * rBot;

      // Top fan
      positions.push(cx, cy, cz, t0x, t0y, t0z, t1x, t1y, t1z);
      // Side bevel
      positions.push(t0x, t0y, t0z, b0x, b0y, b0z, b1x, b1y, b1z);
      positions.push(t0x, t0y, t0z, b1x, b1y, b1z, t1x, t1y, t1z);
    }

    this.ghostMesh.geometry.dispose();
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    gGeo.computeVertexNormals();
    this.ghostMesh.geometry = gGeo;
    this.ghostMesh.visible = true;
    this.ghostPulse = 0;
  }

  public getTileIdFromFaceIndex(faceIndex: number | null | undefined): number | null {
    if (faceIndex === null || faceIndex === undefined) return null;
    if (faceIndex < 0 || faceIndex >= this.faceToTileId.length) return null;
    return this.faceToTileId[faceIndex];
  }

  public getSpringOffset(tileId: number): number {
    return this.springs[tileId]?.offset ?? 0;
  }

  public update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(dt, 0.05);

    // Update tile placement springs
    let anyTerrainDirty = false;
    let anyWaterDirty = false;

    for (let i = 0; i < this.springs.length; i++) {
      const sp = this.springs[i];
      if (!sp.active) continue;

      const stiffness = 210;
      const damping = 14;
      const acc = -stiffness * sp.offset - damping * sp.velocity;
      sp.velocity += acc * clampedDt;
      sp.offset += sp.velocity * clampedDt;

      if (Math.abs(sp.offset) < 0.0003 && Math.abs(sp.velocity) < 0.001) {
        sp.offset = 0;
        sp.velocity = 0;
        sp.active = false;
      }

      this.writeTileGeometry(i);
      anyTerrainDirty = true;
      if (this.tileStates[i]?.biome === 'ocean') {
        this.writeWaterGeometry(i);
        anyWaterDirty = true;
      }
    }

    if (anyTerrainDirty) {
      this.terrainGeo.attributes.position.needsUpdate = true;
      this.terrainGeo.attributes.normal.needsUpdate = true;
    }
    if (anyWaterDirty) {
      this.waterGeo.attributes.position.needsUpdate = true;
    }

    // Pulse pentagon Ley Node rims gently
    this.updateLeyNodeColors(elapsed);

    // Pulse inspected tile highlight ring
    if (this.inspectMesh.visible) {
      this.inspectMat.opacity = 0.62 + Math.sin(elapsed * 4.5) * 0.28;
    }

    // Animate ghost preview bob
    if (this.ghostMesh.visible && this.ghostTileId !== null) {
      this.ghostPulse += clampedDt * 4.2;
      const cell = this.cells[this.ghostTileId];
      const lift = 0.012 + Math.sin(this.ghostPulse) * 0.008;
      this.ghostMesh.position.set(cell.center.x * lift, cell.center.y * lift, cell.center.z * lift);
    }

    // Animate floating World Wish beacons
    const wishCount = Math.min(this.activeWishes.length, 12);
    this.wishMesh.count = wishCount;
    for (let i = 0; i < wishCount; i++) {
      const wish = this.activeWishes[i];
      const cell = this.cells[wish.tileId];
      const state = this.tileStates[wish.tileId];
      if (!cell || !state) continue;

      const surfH = getTileSurfaceHeight(state, cell);
      const bob = 0.28 + Math.sin(elapsed * 3.1 + i * 1.7) * 0.028;
      const r = PLANET_RADIUS + surfH + bob;

      this.tmpA.set(cell.center.x, cell.center.y, cell.center.z);
      this.tmpQuat.setFromUnitVectors(this.tmpUp, this.tmpA);
      // Spin crystal around local surface normal
      this.tmpB.set(0, 1, 0);
      const spinQ = new THREE.Quaternion().setFromAxisAngle(this.tmpA, elapsed * 1.8 + i);
      this.tmpQuat.premultiply(spinQ);

      const pulse = 0.94 + Math.sin(elapsed * 4.5 + i) * 0.14;
      this.tmpScale.setScalar(pulse);
      this.tmpC.set(cell.center.x * r, cell.center.y * r, cell.center.z * r);
      this.tmpMat4.compose(this.tmpC, this.tmpQuat, this.tmpScale);
      this.wishMesh.setMatrixAt(i, this.tmpMat4);
    }
    if (wishCount > 0) {
      this.wishMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateLeyNodeColors(elapsed: number): void {
    const pentagons = this.pentagonCells;
    let ptr = 0;

    for (let p = 0; p < pentagons.length; p++) {
      const cell = pentagons[p];
      const state = this.tileStates[cell.id];
      const filled = state && state.biome !== null;
      const pulse = 0.58 + Math.sin(elapsed * 2.1 + p * 0.55) * 0.42;
      const innerPulse = 0.52 + Math.sin(elapsed * 2.1 + p * 0.55 + 1.2) * 0.48;

      // Outer pentagon rim: crystalline cyan-starlight when dormant, radiant awakened gold when built
      const rOuter = filled ? 0.72 + 0.38 * pulse : 0.48 + 0.42 * pulse;
      const gOuter = filled ? 0.56 + 0.38 * pulse : 0.86 + 0.24 * pulse;
      const bOuter = filled ? 0.24 + 0.2 * pulse : 1.08;

      for (let v = 0; v < 30; v++) {
        this.leyColors[ptr++] = rOuter;
        this.leyColors[ptr++] = gOuter;
        this.leyColors[ptr++] = bOuter;
      }

      // Inner geometric constellation ring (slightly dimmer when built so props stand out cleanly)
      const innerScale = filled ? 0.45 : 0.85;
      const rInner = (filled ? 0.75 + 0.3 * innerPulse : 0.58 + 0.38 * innerPulse) * innerScale;
      const gInner = (filled ? 0.62 + 0.3 * innerPulse : 0.9 + 0.22 * innerPulse) * innerScale;
      const bInner = (filled ? 0.28 + 0.16 * innerPulse : 1.15) * innerScale;

      for (let v = 0; v < 30; v++) {
        this.leyColors[ptr++] = rInner;
        this.leyColors[ptr++] = gInner;
        this.leyColors[ptr++] = bInner;
      }
    }
    this.leyGeo.attributes.color.needsUpdate = true;
  }

  private writeTri(
    vIdx: number,
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    colA: THREE.Color,
    colB: THREE.Color,
    colC: THREE.Color
  ): number {
    this.tmpA.set(ax, ay, az);
    this.tmpB.set(bx, by, bz);
    this.tmpC.set(cx, cy, cz);
    this.tmpAB.subVectors(this.tmpB, this.tmpA);
    this.tmpAC.subVectors(this.tmpC, this.tmpA);
    this.tmpN.crossVectors(this.tmpAB, this.tmpAC).normalize();

    const p = vIdx * 3;
    this.terrainPos[p] = ax; this.terrainPos[p + 1] = ay; this.terrainPos[p + 2] = az;
    this.terrainPos[p + 3] = bx; this.terrainPos[p + 4] = by; this.terrainPos[p + 5] = bz;
    this.terrainPos[p + 6] = cx; this.terrainPos[p + 7] = cy; this.terrainPos[p + 8] = cz;

    this.terrainNorm[p] = this.tmpN.x; this.terrainNorm[p + 1] = this.tmpN.y; this.terrainNorm[p + 2] = this.tmpN.z;
    this.terrainNorm[p + 3] = this.tmpN.x; this.terrainNorm[p + 4] = this.tmpN.y; this.terrainNorm[p + 5] = this.tmpN.z;
    this.terrainNorm[p + 6] = this.tmpN.x; this.terrainNorm[p + 7] = this.tmpN.y; this.terrainNorm[p + 8] = this.tmpN.z;

    this.terrainCol[p] = colA.r; this.terrainCol[p + 1] = colA.g; this.terrainCol[p + 2] = colA.b;
    this.terrainCol[p + 3] = colB.r; this.terrainCol[p + 4] = colB.g; this.terrainCol[p + 5] = colB.b;
    this.terrainCol[p + 6] = colC.r; this.terrainCol[p + 7] = colC.g; this.terrainCol[p + 8] = colC.b;

    return vIdx + 3;
  }

  private writeTileGeometry(tileId: number): void {
    const cell = this.cells[tileId];
    const state = this.tileStates[tileId];
    const range = this.ranges[tileId];
    const n = cell.vertices.length;

    const springOffset = this.springs[tileId].offset;
    const rawH = state.biome
      ? BIOME_BASE_HEIGHT[state.biome] + range.microHeight
      : 0.004 + (cell.isPentagon ? 0.006 : 0);

    let evoBonus = 0;
    if (state.evolution === 'snow_peak') evoBonus = 0.024;
    else if (state.evolution === 'glacial_spring') evoBonus = 0.008;
    else if (state.evolution === 'ancient_canopy') evoBonus = 0.007;
    else if (state.evolution === 'stargazer_spire') evoBonus = 0.014;
    else if (state.evolution === 'harbor') evoBonus = -0.008;
    else if (state.evolution === 'prosperous_hamlet') evoBonus = 0.005;
    else if (state.evolution === 'wildflower_valley' || state.evolution === 'golden_wheat') evoBonus = 0.003;
    else if (state.evolution === 'magma_spire') evoBonus = 0.022;
    else if (state.evolution === 'caldera_lagoon') evoBonus = -0.008;
    else if (state.evolution === 'sky_temple') evoBonus = 0.02;
    else if (state.evolution === 'coral_sanctuary') evoBonus = -0.006;

    const topH = rawH + evoBonus + springOffset;
    const outerTopR = PLANET_RADIUS + topH - (state.biome === null ? 0.004 : 0.008);
    const innerTopR = PLANET_RADIUS + topH;
    const baseR = PLANET_RADIUS - 0.055;

    // Apex lift creates faceted peaks for mountains/volcanoes, gentle domes for land, and recessed trays for empty cartography
    let apexLift = 0.004;
    if (state.biome === 'mountain') {
      apexLift = state.evolution === 'snow_peak' ? 0.16 : 0.118;
    } else if (state.biome === 'volcano') {
      apexLift =
        state.evolution === 'caldera_lagoon'
          ? -0.01
          : state.evolution === 'magma_spire'
            ? 0.075
            : 0.055;
    } else if (state.biome === 'desert') {
      apexLift = state.evolution === 'emerald_oasis' ? -0.012 : 0.018;
    } else if (state.biome === 'sanctuary') {
      apexLift = state.evolution === 'sky_temple' ? 0.022 : 0.01;
    } else if (state.biome === 'ocean') {
      apexLift = -0.006;
    } else if (state.biome === null) {
      apexLift = cell.isPentagon ? 0.004 : -0.003;
    }

    const apexR = innerTopR + apexLift;
    const cx = cell.center.x * apexR;
    const cy = cell.center.y * apexR;
    const cz = cell.center.z * apexR;

    getTileColors(state, cell, this.theme, this.tmpColTop, this.tmpColSide, this.tmpColApex);

    // Coastal rims: warm sandy beaches on flat land, dramatic rocky sea-cliffs on mountains/volcanoes
    const canHaveBeach =
      state.biome !== null &&
      state.biome !== 'ocean' &&
      state.biome !== 'mountain' &&
      state.biome !== 'volcano';
    const canHaveCliff = state.biome === 'mountain' || state.biome === 'volcano';

    if (canHaveBeach) {
      this.tmpColBeach.set(this.theme.beachSand);
    } else if (canHaveCliff) {
      this.tmpColCliff.set(state.biome === 'volcano' ? '#2c2229' : '#4a5261');
    } else if (state.biome === null) {
      // Crisp embossed silver-slate hex lattice highlight on empty cartographer's tiles
      this.tmpColLattice.set(cell.isPentagon ? '#78a0d8' : '#566d94');
    }

    let vIdx = range.terrainStart;
    const outerInset = 0.985;
    const innerInset =
      state.biome === 'mountain' || state.biome === 'volcano'
        ? 0.72
        : state.biome === null
          ? 0.88
          : 0.84;

    for (let e = 0; e < n; e++) {
      const v0 = cell.vertices[e];
      const v1 = cell.vertices[(e + 1) % n];

      // Check if this edge borders an Ocean tile for handcrafted shoreline beach / rocky cliff rims
      const nbId = range.edgeNeighbors[e];
      const nbIsOceanTile = this.tileStates[nbId]?.biome === 'ocean';
      const nbIsBeach = canHaveBeach && nbIsOceanTile;
      const nbIsCliff = canHaveCliff && nbIsOceanTile;

      if (nbIsBeach) {
        this.tmpColEdge.copy(this.tmpColBeach);
      } else if (nbIsCliff) {
        this.tmpColEdge.copy(this.tmpColCliff);
      } else if (state.biome === null) {
        this.tmpColEdge.copy(this.tmpColLattice);
      } else {
        this.tmpColEdge.copy(this.tmpColTop);
      }

      // Inner bevel ring
      const i0x = (cell.center.x * (1 - innerInset) + v0.x * innerInset) * innerTopR;
      const i0y = (cell.center.y * (1 - innerInset) + v0.y * innerInset) * innerTopR;
      const i0z = (cell.center.z * (1 - innerInset) + v0.z * innerInset) * innerTopR;

      const i1x = (cell.center.x * (1 - innerInset) + v1.x * innerInset) * innerTopR;
      const i1y = (cell.center.y * (1 - innerInset) + v1.y * innerInset) * innerTopR;
      const i1z = (cell.center.z * (1 - innerInset) + v1.z * innerInset) * innerTopR;

      // Outer bevel ring (gentler beach slope, steeper rocky sea-cliff, crisp embossed empty lattice)
      const edgeOuterR = nbIsBeach
        ? outerTopR - 0.005
        : nbIsCliff
          ? outerTopR + 0.003
          : state.biome === null
            ? innerTopR + 0.0025
            : outerTopR;
      const o0x = (cell.center.x * (1 - outerInset) + v0.x * outerInset) * edgeOuterR;
      const o0y = (cell.center.y * (1 - outerInset) + v0.y * outerInset) * edgeOuterR;
      const o0z = (cell.center.z * (1 - outerInset) + v0.z * outerInset) * edgeOuterR;

      const o1x = (cell.center.x * (1 - outerInset) + v1.x * outerInset) * edgeOuterR;
      const o1y = (cell.center.y * (1 - outerInset) + v1.y * outerInset) * edgeOuterR;
      const o1z = (cell.center.z * (1 - outerInset) + v1.z * outerInset) * edgeOuterR;

      // Base skirt ring
      const b0x = (cell.center.x * (1 - outerInset) + v0.x * outerInset) * baseR;
      const b0y = (cell.center.y * (1 - outerInset) + v0.y * outerInset) * baseR;
      const b0z = (cell.center.z * (1 - outerInset) + v0.z * outerInset) * baseR;

      const b1x = (cell.center.x * (1 - outerInset) + v1.x * outerInset) * baseR;
      const b1y = (cell.center.y * (1 - outerInset) + v1.y * outerInset) * baseR;
      const b1z = (cell.center.z * (1 - outerInset) + v1.z * outerInset) * baseR;

      // 1. Center fan triangle (CCW outward)
      vIdx = this.writeTri(
        vIdx,
        cx, cy, cz,
        i0x, i0y, i0z,
        i1x, i1y, i1z,
        this.tmpColApex, this.tmpColTop, this.tmpColTop
      );

      // 2. Bevel quad (inner -> outer: warm beach sand, rocky cliff, or embossed cartographer's lattice)
      vIdx = this.writeTri(
        vIdx,
        i0x, i0y, i0z,
        o0x, o0y, o0z,
        o1x, o1y, o1z,
        this.tmpColTop, this.tmpColEdge, this.tmpColEdge
      );
      vIdx = this.writeTri(
        vIdx,
        i0x, i0y, i0z,
        o1x, o1y, o1z,
        i1x, i1y, i1z,
        this.tmpColTop, this.tmpColEdge, this.tmpColTop
      );

      // 3. Side skirt quad (outer -> base)
      const sideCol = nbIsBeach || nbIsCliff ? this.tmpColEdge : this.tmpColSide;
      vIdx = this.writeTri(
        vIdx,
        o0x, o0y, o0z,
        b0x, b0y, b0z,
        b1x, b1y, b1z,
        sideCol, this.tmpColSide, this.tmpColSide
      );
      vIdx = this.writeTri(
        vIdx,
        o0x, o0y, o0z,
        b1x, b1y, b1z,
        o1x, o1y, o1z,
        sideCol, this.tmpColSide, sideCol
      );
    }
  }

  private writeWaterGeometry(tileId: number): void {
    const cell = this.cells[tileId];
    const state = this.tileStates[tileId];
    const range = this.ranges[tileId];
    const n = cell.vertices.length;

    const isOcean = state.biome === 'ocean';
    const r = isOcean ? PLANET_RADIUS + OCEAN_WATER_HEIGHT + this.springs[tileId].offset * 0.4 : PLANET_RADIUS * 0.9;
    const deepFactor = state.evolution === 'deep_reef' ? 1.0 : 0.15;

    let vIdx = range.waterStart;
    const cx = cell.center.x * r;
    const cy = cell.center.y * r;
    const cz = cell.center.z * r;

    // Precompute per-edge shore flags so corner vertices share continuous values across radial spokes
    const edgeShore: number[] = new Array(n);
    let shoreEdgeCount = 0;
    for (let e = 0; e < n; e++) {
      const nbId = range.edgeNeighbors[e];
      const nbState = this.tileStates[nbId];
      const s = isOcean && nbState && nbState.biome !== 'ocean' ? 1.0 : 0.0;
      edgeShore[e] = s;
      shoreEdgeCount += s;
    }

    const cornerShore: number[] = new Array(n);
    for (let e = 0; e < n; e++) {
      const prevEdge = edgeShore[(e - 1 + n) % n];
      const currEdge = edgeShore[e];
      // 1.0 if both incident edges border land, 0.68 if one borders land, 0.0 if open ocean
      cornerShore[e] =
        prevEdge > 0.5 && currEdge > 0.5
          ? 1.0
          : prevEdge > 0.5 || currEdge > 0.5
            ? 0.68
            : 0.0;
    }
    const centerShore = (shoreEdgeCount / n) * 0.28;

    for (let e = 0; e < n; e++) {
      const v0 = cell.vertices[e];
      const v1 = cell.vertices[(e + 1) % n];

      // Slight radial overlap (1.006) prevents hairline cracks between adjacent ocean tiles
      const p0x = v0.x * r * 1.006;
      const p0y = v0.y * r * 1.006;
      const p0z = v0.z * r * 1.006;

      const p1x = v1.x * r * 1.006;
      const p1y = v1.y * r * 1.006;
      const p1z = v1.z * r * 1.006;

      const p = vIdx * 3;
      this.waterPos[p] = cx; this.waterPos[p + 1] = cy; this.waterPos[p + 2] = cz;
      this.waterPos[p + 3] = p0x; this.waterPos[p + 4] = p0y; this.waterPos[p + 5] = p0z;
      this.waterPos[p + 6] = p1x; this.waterPos[p + 7] = p1y; this.waterPos[p + 8] = p1z;

      this.waterShore[vIdx] = centerShore;
      this.waterShore[vIdx + 1] = cornerShore[e];
      this.waterShore[vIdx + 2] = cornerShore[(e + 1) % n];

      this.waterDeep[vIdx] = deepFactor;
      this.waterDeep[vIdx + 1] = deepFactor;
      this.waterDeep[vIdx + 2] = deepFactor;

      vIdx += 3;
    }
  }

  public dispose(): void {
    this.terrainGeo.dispose();
    (this.terrainMesh.material as THREE.Material).dispose();
    this.waterGeo.dispose();
    (this.waterMesh.material as THREE.Material).dispose();
    this.leyGeo.dispose();
    this.leyMat.dispose();
    this.ghostMesh.geometry.dispose();
    this.ghostMat.dispose();
    this.inspectMesh.geometry.dispose();
    this.inspectMat.dispose();
    this.wishMesh.geometry.dispose();
    (this.wishMesh.material as THREE.Material).dispose();
  }
}
