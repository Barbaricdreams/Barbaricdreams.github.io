import * as THREE from 'three';

export interface WaterShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uMoonDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uMoonColor: THREE.IUniform<THREE.Color>;
  uDayFactor: THREE.IUniform<number>;
  uShallowColor: THREE.IUniform<THREE.Color>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uNightColor: THREE.IUniform<THREE.Color>;
  uFoamColor: THREE.IUniform<THREE.Color>;
  uBiolume: THREE.IUniform<number>;
}

const WATER_VERTEX_SHADER = /* glsl */ `
attribute float aShoreFactor;
attribute float aDeepFactor;
attribute float aWavePhase;

uniform float uTime;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vShoreFactor;
varying float vDeepFactor;
varying float vWaveHeight;

void main() {
  vShoreFactor = aShoreFactor;
  vDeepFactor = aDeepFactor;

  vec3 radial = normalize(position);
  float w1 = sin(position.x * 14.0 + position.z * 11.0 + uTime * 1.85 + aWavePhase);
  float w2 = cos(position.y * 16.0 - position.x * 9.0 + uTime * 1.38 + aWavePhase * 0.7);
  float w3 = sin((position.x - position.z) * 22.0 + uTime * 2.4 + aWavePhase * 1.3);
  float wave = w1 * 0.5 + w2 * 0.35 + w3 * 0.15;
  vWaveHeight = wave;

  // Dampen vertical displacement right at shoreline edges so water stays flush with land
  float amp = mix(0.0062, 0.0014, aShoreFactor);
  vec3 displaced = position + radial * (wave * amp);

  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * radial);

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uSunColor;
uniform vec3 uMoonColor;
uniform float uDayFactor;
uniform vec3 uShallowColor;
uniform vec3 uDeepColor;
uniform vec3 uNightColor;
uniform vec3 uFoamColor;
uniform float uBiolume;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vShoreFactor;
varying float vDeepFactor;
varying float vWaveHeight;

void main() {
  vec3 baseNormal = normalize(vWorldNormal);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);

  // Build local tangent frame for animated multi-octave micro-wave normal perturbation
  vec3 refAxis = abs(baseNormal.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(refAxis, baseNormal));
  vec3 bitangent = cross(baseNormal, tangent);

  vec3 p = vWorldPos * 19.0;
  float nx = sin(p.x + p.z * 0.8 + uTime * 2.2) * 0.52
           + cos(p.y * 1.45 - p.x * 0.9 - uTime * 1.55) * 0.34
           + sin(p.z * 2.4 + p.x * 1.9 + uTime * 3.1) * 0.14;
  float ny = cos(p.z * 1.2 - p.y * 0.7 + uTime * 1.85) * 0.52
           + sin(p.x * 1.35 + p.y * 1.1 + uTime * 1.25) * 0.34
           + cos(p.x * 2.2 - p.z * 2.1 - uTime * 2.8) * 0.14;
  vec3 N = normalize(baseNormal + (tangent * nx + bitangent * ny) * 0.105);

  vec3 sunDir = normalize(uSunDir);
  vec3 moonDir = normalize(uMoonDir);

  float sunDot = dot(baseNormal, sunDir);
  float localDay = smoothstep(-0.22, 0.32, sunDot);
  float sunsetBand = exp(-pow((sunDot - 0.02) * 5.0, 2.0));

  // Richer depth gradient: luminous turquoise shallows -> vibrant mid-teal -> deep sapphire reef
  float depthMix = clamp(vDeepFactor * 0.82 + (1.0 - vShoreFactor) * 0.32, 0.0, 1.0);
  vec3 midOcean = mix(uShallowColor, uDeepColor, 0.45);
  vec3 dayWater = depthMix < 0.5
    ? mix(uShallowColor, midOcean, depthMix * 2.0)
    : mix(midOcean, uDeepColor, (depthMix - 0.5) * 2.0);

  // Subtle subsurface turquoise glow near shores and wave crests
  float caustic = sin(p.x * 1.7 + uTime * 1.9) * cos(p.z * 1.6 - uTime * 1.6) * 0.5 + 0.5;
  dayWater += uShallowColor * (vShoreFactor * 0.11 + caustic * 0.05 * vShoreFactor);
  dayWater += vec3(0.05, 0.085, 0.075) * vWaveHeight;

  vec3 waterColor = mix(uNightColor, dayWater, localDay * 0.85 + uDayFactor * 0.15);

  // Subtle diffuse wrap lighting from sun & moon
  float sunDiff = max(dot(N, sunDir) * 0.65 + 0.35, 0.0);
  float moonDiff = max(dot(N, moonDir), 0.0) * 0.24;
  waterColor *= (0.48 + 0.58 * sunDiff * localDay + moonDiff);

  // Fresnel sky reflection
  float fresnel = pow(1.0 - max(dot(N, viewDir), 0.0), 3.0);
  vec3 skyReflectDay = vec3(0.58, 0.87, 1.0);
  vec3 skyReflectSunset = vec3(1.0, 0.58, 0.40);
  vec3 skyReflectNight = vec3(0.14, 0.26, 0.50);
  vec3 skyReflect = mix(skyReflectNight, skyReflectDay, localDay);
  skyReflect = mix(skyReflect, skyReflectSunset, sunsetBand * 0.68);
  waterColor = mix(waterColor, skyReflect, fresnel * 0.48);

  // Crisp sun & moon specular glint + sparkling sunlit wavelets
  vec3 halfSun = normalize(sunDir + viewDir);
  float sunSpec = pow(max(dot(N, halfSun), 0.0), 72.0) * smoothstep(-0.08, 0.18, sunDot);
  // Shimmering micro-sparkles across sun-facing wave facets
  float sparkleGrid = sin(vWorldPos.x * 58.0 + uTime * 3.8)
                    * cos(vWorldPos.y * 54.0 - uTime * 3.2)
                    * sin(vWorldPos.z * 62.0 + uTime * 2.9);
  float sparkle = pow(max(sparkleGrid, 0.0), 6.0) * pow(max(dot(N, halfSun), 0.0), 14.0) * localDay;

  vec3 halfMoon = normalize(moonDir + viewDir);
  float moonSpec = pow(max(dot(N, halfMoon), 0.0), 42.0)
                 * smoothstep(-0.05, 0.2, dot(baseNormal, moonDir))
                 * (1.0 - localDay * 0.7);

  waterColor += uSunColor * (sunSpec * 0.98 + sparkle * 1.45);
  waterColor += uMoonColor * moonSpec * 0.48;

  // Optional bioluminescent shoreline shimmer (strong in Biolume theme or faint on night shores)
  float bioWave = sin(uTime * 2.8 + (vWorldPos.x * 22.0 - vWorldPos.z * 19.0)) * 0.5 + 0.5;
  float bioGlow = smoothstep(0.45, 0.9, vShoreFactor) * bioWave * (1.0 - localDay * 0.65) * (0.08 + uBiolume * 0.85);
  waterColor += vec3(0.18, 0.92, 0.95) * bioGlow;

  // Tight dual-band animated shoreline foam hugging land edges smoothly
  float shorePhase = (vWorldPos.x + vWorldPos.y * 1.2 + vWorldPos.z) * 18.0;
  float foamWave1 = sin(uTime * 2.7 + shorePhase) * 0.5 + 0.5;
  float foamWave2 = sin(uTime * 1.9 - shorePhase * 0.75 + 1.4) * 0.5 + 0.5;
  float foamEdge = smoothstep(0.70 - foamWave1 * 0.11, 0.93, vShoreFactor);
  float foamRing = smoothstep(0.56, 0.67, vShoreFactor)
                 * (1.0 - smoothstep(0.69, 0.80, vShoreFactor))
                 * (foamWave1 * 0.65 + foamWave2 * 0.35) * 0.44;
  float foamMask = clamp(foamEdge * 0.86 + foamRing, 0.0, 1.0);
  vec3 foamLit = uFoamColor * mix(0.44, 1.02, localDay);
  waterColor = mix(waterColor, foamLit, foamMask * 0.80);

  gl_FragColor = vec4(waterColor, 0.96);
}
`;

export function createWaterMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: WaterShaderUniforms;
} {
  const uniforms: WaterShaderUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(1, 0.6, 0.8).normalize() },
    uMoonDir: { value: new THREE.Vector3(-1, -0.4, -0.8).normalize() },
    uSunColor: { value: new THREE.Color('#fff1d0') },
    uMoonColor: { value: new THREE.Color('#a7c7ff') },
    uDayFactor: { value: 1.0 },
    uShallowColor: { value: new THREE.Color('#34c9bc') },
    uDeepColor: { value: new THREE.Color('#145e8e') },
    uNightColor: { value: new THREE.Color('#0c213d') },
    uFoamColor: { value: new THREE.Color('#f4fcff') },
    uBiolume: { value: 0.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
  });

  return { material, uniforms };
}
