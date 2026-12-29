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
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying float vShoreFactor;
varying float vDeepFactor;
varying float vWaveHeight;

void main() {
  vShoreFactor = aShoreFactor;
  vDeepFactor = aDeepFactor;
  vLocalPos = position;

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
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying float vShoreFactor;
varying float vDeepFactor;
varying float vWaveHeight;

// Smooth dual-layer underwater caustic web anchored in planet-local 3D space
float waterCaustics(vec3 p, float t) {
  vec3 a = p * 1.35 + vec3(t * 0.75, -t * 0.55, t * 0.62);
  vec3 b = p * 1.75 + vec3(-t * 0.64, t * 0.48, -t * 0.72);
  float c1 = sin(a.x + sin(a.y * 1.2 + a.z)) + cos(a.z + cos(a.x * 1.1 - a.y));
  float c2 = sin(b.y - cos(b.z * 1.3 + b.x)) + cos(b.x + sin(b.y * 1.15 - b.z));
  float ridge1 = 1.0 - abs(c1) * 0.5;
  float ridge2 = 1.0 - abs(c2) * 0.5;
  return pow(clamp(ridge1 * ridge2, 0.0, 1.0), 3.0);
}

void main() {
  vec3 baseNormal = normalize(vWorldNormal);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);

  // Build local tangent frame for animated multi-octave micro-wave normal perturbation
  vec3 refAxis = abs(baseNormal.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(refAxis, baseNormal));
  vec3 bitangent = cross(baseNormal, tangent);

  vec3 p = vLocalPos * 19.0;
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
  float sunsetBand = exp(-pow((sunDot - 0.02) * 4.8, 2.0));

  // Richer cerulean-to-sapphire depth ramp with subtle organic reef variation
  float reefVar = sin(vLocalPos.x * 7.5 + vLocalPos.z * 6.2) * cos(vLocalPos.y * 8.1 - vLocalPos.x * 5.4) * 0.5 + 0.5;
  float depthMix = clamp(vDeepFactor * 0.88 + (1.0 - vShoreFactor) * 0.34 + (reefVar - 0.5) * 0.10, 0.0, 1.0);

  vec3 sunlitShallow = mix(uShallowColor, vec3(0.32, 0.92, 0.88), 0.22);
  vec3 ceruleanMid = mix(uShallowColor, uDeepColor, 0.48) * vec3(0.94, 1.02, 1.08);
  vec3 deepSapphire = uDeepColor * vec3(0.74, 0.84, 1.06);

  vec3 dayWater = depthMix < 0.46
    ? mix(sunlitShallow, ceruleanMid, depthMix / 0.46)
    : mix(ceruleanMid, deepSapphire, (depthMix - 0.46) / 0.54);

  // Crisp animated underwater caustic shimmer on shallow coastal shelves
  float shallowMask = smoothstep(0.18, 0.85, vShoreFactor) * (1.0 - smoothstep(0.86, 0.99, vShoreFactor));
  float causticWeb = waterCaustics(vLocalPos * 14.5, uTime);
  dayWater += mix(uShallowColor, vec3(0.74, 1.0, 0.98), 0.55) * causticWeb * shallowMask * 0.38 * localDay;
  dayWater += uShallowColor * (vShoreFactor * 0.12);
  dayWater += vec3(0.045, 0.085, 0.080) * vWaveHeight;

  vec3 waterColor = mix(uNightColor, dayWater, localDay * 0.85 + uDayFactor * 0.15);

  // Subtle diffuse wrap lighting from sun & moon
  float sunDiff = max(dot(N, sunDir) * 0.65 + 0.35, 0.0);
  float moonDiff = max(dot(N, moonDir), 0.0) * 0.26;
  waterColor *= (0.48 + 0.58 * sunDiff * localDay + moonDiff);

  // Fresnel sky reflection with golden-hour warmth
  float fresnel = pow(1.0 - max(dot(N, viewDir), 0.0), 3.0);
  vec3 skyReflectDay = vec3(0.58, 0.88, 1.0);
  vec3 skyReflectSunset = vec3(1.0, 0.56, 0.38);
  vec3 skyReflectNight = vec3(0.14, 0.27, 0.52);
  vec3 skyReflect = mix(skyReflectNight, skyReflectDay, localDay);
  skyReflect = mix(skyReflect, skyReflectSunset, sunsetBand * 0.72);
  waterColor = mix(waterColor, skyReflect, fresnel * 0.48);

  // Crisp sun & moon specular glint + sparkling sunlit wavelets
  vec3 halfSun = normalize(sunDir + viewDir);
  float sunSpec = pow(max(dot(N, halfSun), 0.0), 76.0) * smoothstep(-0.08, 0.18, sunDot);
  float sparkleGrid = sin(vLocalPos.x * 58.0 + uTime * 3.8)
                    * cos(vLocalPos.y * 54.0 - uTime * 3.2)
                    * sin(vLocalPos.z * 62.0 + uTime * 2.9);
  float sparkle = pow(max(sparkleGrid, 0.0), 6.0) * pow(max(dot(N, halfSun), 0.0), 14.0) * localDay;

  vec3 halfMoon = normalize(moonDir + viewDir);
  float moonSpec = pow(max(dot(N, halfMoon), 0.0), 42.0)
                 * smoothstep(-0.05, 0.2, dot(baseNormal, moonDir))
                 * (1.0 - localDay * 0.7);

  waterColor += uSunColor * (sunSpec * 0.96 + sparkle * 1.42);
  waterColor += uMoonColor * moonSpec * 0.48;

  // Optional bioluminescent shoreline shimmer (strong in Biolume theme or faint on night shores)
  float bioWave = sin(uTime * 2.8 + (vLocalPos.x * 22.0 - vLocalPos.z * 19.0)) * 0.5 + 0.5;
  float bioGlow = smoothstep(0.45, 0.9, vShoreFactor) * bioWave * (1.0 - localDay * 0.65) * (0.08 + uBiolume * 0.85);
  waterColor += vec3(0.18, 0.92, 0.95) * bioGlow;

  // Silky seamless dual-crest coastal surf hugging shorelines smoothly (zero pie-slice seams)
  float shorePhase = (vLocalPos.x * 1.1 + vLocalPos.y * 1.3 + vLocalPos.z * 0.95) * 16.0;
  float lacyBreakup = sin(vLocalPos.x * 38.0 - vLocalPos.z * 34.0 + uTime * 1.4) * 0.5 + 0.5;
  float surfWave1 = sin(uTime * 2.4 + shorePhase) * 0.5 + 0.5;
  float surfWave2 = sin(uTime * 1.65 - shorePhase * 0.72 + 1.6) * 0.5 + 0.5;

  float foamEdge = smoothstep(0.73 - surfWave1 * 0.09, 0.94, vShoreFactor);
  float surfCrest = smoothstep(0.54, 0.66, vShoreFactor)
                  * (1.0 - smoothstep(0.68, 0.82, vShoreFactor))
                  * (surfWave1 * 0.6 + surfWave2 * 0.4)
                  * (0.55 + 0.45 * lacyBreakup) * 0.52;
  float foamMask = clamp(foamEdge * 0.84 + surfCrest, 0.0, 1.0);
  vec3 foamTint = mix(uFoamColor, vec3(1.0, 0.86, 0.76), sunsetBand * 0.45);
  vec3 foamLit = foamTint * mix(0.44, 1.02, localDay);
  waterColor = mix(waterColor, foamLit, foamMask * 0.78);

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
