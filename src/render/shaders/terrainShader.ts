import * as THREE from 'three';

export interface TerrainShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uDayFactor: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
}

/**
 * Enhances a Three.js MeshStandardMaterial via onBeforeCompile while preserving
 * full PBR lighting, PMREM reflections, and real-time PCFSoftShadowMap shadows:
 * - Seamless 3D object-space procedural micro-detail (organic grass mottling,
 *   wind-rippled desert sand, stratified rock cliffs, crystalline snow sparkle)
 * - Subtle hex-bevel & side-wall crevice ambient occlusion darkening
 * - Warm Miyazaki-style golden-hour sunset terminator wrap
 */
export function enhanceTerrainMaterial(
  material: THREE.MeshStandardMaterial
): { uniforms: TerrainShaderUniforms } {
  const uniforms: TerrainShaderUniforms = {
    uSunDir: { value: new THREE.Vector3(1, 0.6, 0.8).normalize() },
    uDayFactor: { value: 1.0 },
    uTime: { value: 0.0 },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uDayFactor = uniforms.uDayFactor;
    shader.uniforms.uTime = uniforms.uTime;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      varying vec3 vTerrainLocalPos;
      varying vec3 vTerrainLocalNormal;
      varying vec3 vTerrainWorldRadial;
      varying vec3 vTerrainWorldPos;
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vTerrainLocalPos = transformed;
      vTerrainLocalNormal = normalize(objectNormal);
      vec4 orbitaTerrainWorldPos = modelMatrix * vec4(transformed, 1.0);
      vTerrainWorldPos = orbitaTerrainWorldPos.xyz;
      vTerrainWorldRadial = normalize(mat3(modelMatrix) * normalize(transformed));
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform vec3 uSunDir;
      uniform float uDayFactor;
      uniform float uTime;

      varying vec3 vTerrainLocalPos;
      varying vec3 vTerrainLocalNormal;
      varying vec3 vTerrainWorldRadial;
      varying vec3 vTerrainWorldPos;

      float orbitaHash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float orbitaNoise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);

        float n000 = orbitaHash31(i + vec3(0.0, 0.0, 0.0));
        float n100 = orbitaHash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = orbitaHash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = orbitaHash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = orbitaHash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = orbitaHash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = orbitaHash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = orbitaHash31(i + vec3(1.0, 1.0, 1.0));

        float nx00 = mix(n000, n100, f.x);
        float nx10 = mix(n010, n110, f.x);
        float nx01 = mix(n001, n101, f.x);
        float nx11 = mix(n011, n111, f.x);

        float nxy0 = mix(nx00, nx10, f.y);
        float nxy1 = mix(nx01, nx11, f.y);

        return mix(nxy0, nxy1, f.z);
      }

      float orbitaFbm3(vec3 p) {
        float v = 0.0;
        v += 0.62 * orbitaNoise3(p);
        v += 0.38 * orbitaNoise3(p * 2.13 + vec3(13.7, 7.1, 19.3));
        return v;
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>

      vec3 orbitaLocalRadial = normalize(vTerrainLocalPos);
      float orbitaElev = length(vTerrainLocalPos) - 1.6;
      float orbitaTopAlign = clamp(dot(normalize(vTerrainLocalNormal), orbitaLocalRadial), 0.0, 1.0);

      // Classify tactile surface type smoothly from vertex albedo & slope
      float orbitaMaxC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
      float orbitaMinC = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
      float orbitaSat = (orbitaMaxC - orbitaMinC) / max(orbitaMaxC, 0.001);

      float orbitaGrassMask = smoothstep(0.02, 0.14, diffuseColor.g - diffuseColor.r)
                            * smoothstep(0.01, 0.12, diffuseColor.g - diffuseColor.b)
                            * smoothstep(0.55, 0.90, orbitaTopAlign);
      float orbitaSandMask = smoothstep(0.32, 0.62, diffuseColor.r)
                           * smoothstep(0.10, 0.28, diffuseColor.r - diffuseColor.b)
                           * smoothstep(0.12, 0.38, orbitaSat)
                           * (1.0 - orbitaGrassMask)
                           * smoothstep(0.55, 0.90, orbitaTopAlign);
      float orbitaSnowMask = smoothstep(0.56, 0.78, orbitaMinC)
                           * smoothstep(0.24, 0.05, orbitaSat);
      float orbitaRockMask = clamp(1.0 - orbitaTopAlign * 0.85 + smoothstep(0.045, 0.085, orbitaElev) * (1.0 - orbitaSnowMask) * 0.5, 0.0, 1.0);

      // Seamless 3D procedural micro-detail anchored in planet-local space (never swims on spin)
      float orbitaMacro = orbitaFbm3(vTerrainLocalPos * 11.5);
      float orbitaFine = orbitaNoise3(vTerrainLocalPos * 34.0);

      // 1) Organic grass mottling (warm sunlit olive vs cool emerald patches)
      float orbitaGrassMod = (orbitaMacro - 0.5) * 0.14 + (orbitaFine - 0.5) * 0.06;
      vec3 orbitaGrassTint = mix(vec3(0.95, 1.02, 0.98), vec3(1.06, 1.01, 0.90), orbitaMacro);

      // 2) Wind-rippled desert sand ridges
      float orbitaRipplePhase = dot(vTerrainLocalPos, vec3(28.0, 12.0, -24.0)) + orbitaMacro * 5.2;
      float orbitaSandRipple = sin(orbitaRipplePhase) * 0.5 + 0.5;
      float orbitaSandMod = (orbitaSandRipple - 0.5) * 0.11 + (orbitaFine - 0.5) * 0.045;

      // 3) Stratified rock & cliff bevel banding along radial elevation
      float orbitaStrata = sin(orbitaElev * 240.0 + orbitaMacro * 6.5) * 0.5 + 0.5;
      float orbitaRockMod = (orbitaStrata - 0.5) * 0.14 + (orbitaFine - 0.5) * 0.06;

      // 4) Tactile micro-grain baseline for all tiles
      float orbitaBaseGrain = (orbitaFine - 0.5) * 0.055;

      float orbitaDetail = orbitaBaseGrain
                         + orbitaGrassMask * orbitaGrassMod
                         + orbitaSandMask * orbitaSandMod
                         + orbitaRockMask * orbitaRockMod;

      diffuseColor.rgb *= mix(vec3(1.0), orbitaGrassTint, orbitaGrassMask * 0.75);
      diffuseColor.rgb *= (1.0 + orbitaDetail);

      // Subtle bevel & hex side-wall crevice ambient occlusion darkening
      float orbitaBevelAO = mix(0.74, 1.0, smoothstep(0.16, 0.92, orbitaTopAlign));
      float orbitaRecessAO = mix(0.89, 1.0, smoothstep(-0.025, 0.032, orbitaElev));
      diffuseColor.rgb *= orbitaBevelAO * orbitaRecessAO;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(
        roughnessFactor + (orbitaFine - 0.5) * 0.09 - orbitaSnowMask * 0.14,
        0.24,
        0.96
      );
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      // Warm Miyazaki-style golden-hour sunset terminator wrap + subtle cobalt night lift
      vec3 orbitaWorldRadial = normalize(vTerrainWorldRadial);
      vec3 orbitaSunDir = normalize(uSunDir);
      float orbitaSunDot = dot(orbitaWorldRadial, orbitaSunDir);

      float orbitaTerminator = exp(-pow((orbitaSunDot + 0.04) * 3.7, 2.0));
      vec3 orbitaSunsetWrap = vec3(1.0, 0.49, 0.24) * diffuseColor.rgb * orbitaTerminator * (0.26 + 0.18 * uDayFactor);
      outgoingLight += orbitaSunsetWrap;

      float orbitaNightWrap = smoothstep(0.12, -0.48, orbitaSunDot);
      outgoingLight += vec3(0.035, 0.068, 0.155) * diffuseColor.rgb * orbitaNightWrap * 0.22;

      // Crystalline snow sparkle glinting subtly with view angle & sun light
      if (orbitaSnowMask > 0.05) {
        vec3 orbitaViewW = normalize(cameraPosition - vTerrainWorldPos);
        vec3 orbitaSparkCell = floor(vTerrainLocalPos * 165.0 + orbitaViewW * 1.45 + vec3(sin(uTime * 0.4) * 0.08));
        float orbitaSparkHash = orbitaHash31(orbitaSparkCell);
        float orbitaSparkle = smoothstep(0.962, 0.998, orbitaSparkHash)
                            * orbitaSnowMask
                            * smoothstep(-0.04, 0.35, orbitaSunDot);
        outgoingLight += vec3(1.12, 1.20, 1.32) * orbitaSparkle * 0.44;
      }

      #include <opaque_fragment>
      `
    );
  };

  material.customProgramCacheKey = () => 'orbita-terrain-v3';
  material.needsUpdate = true;

  return { uniforms };
}
