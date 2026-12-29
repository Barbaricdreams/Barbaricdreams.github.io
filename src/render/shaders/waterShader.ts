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
  float w1 = sin(position.x * 14.0 + position.z * 11.0 + uTime * 1.8 + aWavePhase);
  float w2 = cos(position.y * 16.0 - position.x * 9.0 + uTime * 1.35 + aWavePhase * 0.7);
  float wave = (w1 * 0.6 + w2 * 0.4);
  vWaveHeight = wave;

  // Dampen vertical displacement right at shoreline edges so water stays flush with land
  float amp = mix(0.0055, 0.0015, aShoreFactor);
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

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vShoreFactor;
varying float vDeepFactor;
varying float vWaveHeight;

void main() {
  vec3 baseNormal = normalize(vWorldNormal);
  vec3 viewDir = normalize(cameraPosition - vWorldPos);

  // Build local tangent frame for animated micro-wave normal perturbation
  vec3 refAxis = abs(baseNormal.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(refAxis, baseNormal));
  vec3 bitangent = cross(baseNormal, tangent);

  vec3 p = vWorldPos * 18.0;
  float nx = sin(p.x + p.z * 0.8 + uTime * 2.1) * 0.55 + cos(p.y * 1.4 - p.x * 0.9 - uTime * 1.5) * 0.45;
  float ny = cos(p.z * 1.2 - p.y * 0.7 + uTime * 1.8) * 0.55 + sin(p.x * 1.3 + p.y * 1.1 + uTime * 1.2) * 0.45;
  vec3 N = normalize(baseNormal + (tangent * nx + bitangent * ny) * 0.095);

  vec3 sunDir = normalize(uSunDir);
  vec3 moonDir = normalize(uMoonDir);

  float sunDot = dot(baseNormal, sunDir);
  float localDay = smoothstep(-0.22, 0.32, sunDot);
  float sunsetBand = exp(-pow((sunDot - 0.02) * 5.2, 2.0));

  // Base storybook ocean palette: turquoise shallows -> rich sapphire deep reef -> midnight night
  vec3 dayWater = mix(uShallowColor, uDeepColor, clamp(vDeepFactor * 0.85 + (1.0 - vShoreFactor) * 0.25, 0.0, 1.0));
  dayWater += vec3(0.04, 0.07, 0.06) * vWaveHeight;

  vec3 waterColor = mix(uNightColor, dayWater, localDay * 0.85 + uDayFactor * 0.15);

  // Subtle diffuse wrap lighting from sun & moon
  float sunDiff = max(dot(N, sunDir) * 0.65 + 0.35, 0.0);
  float moonDiff = max(dot(N, moonDir), 0.0) * 0.22;
  waterColor *= (0.48 + 0.58 * sunDiff * localDay + moonDiff);

  // Fresnel sky reflection
  float fresnel = pow(1.0 - max(dot(N, viewDir), 0.0), 3.0);
  vec3 skyReflectDay = vec3(0.56, 0.84, 0.98);
  vec3 skyReflectSunset = vec3(0.98, 0.58, 0.42);
  vec3 skyReflectNight = vec3(0.14, 0.24, 0.46);
  vec3 skyReflect = mix(skyReflectNight, skyReflectDay, localDay);
  skyReflect = mix(skyReflect, skyReflectSunset, sunsetBand * 0.65);
  waterColor = mix(waterColor, skyReflect, fresnel * 0.46);

  // Crisp sun & moon specular glint
  vec3 halfSun = normalize(sunDir + viewDir);
  float sunSpec = pow(max(dot(N, halfSun), 0.0), 68.0) * smoothstep(-0.08, 0.18, sunDot);
  vec3 halfMoon = normalize(moonDir + viewDir);
  float moonSpec = pow(max(dot(N, halfMoon), 0.0), 42.0) * smoothstep(-0.05, 0.2, dot(baseNormal, moonDir)) * (1.0 - localDay * 0.7);

  waterColor += uSunColor * sunSpec * 0.95;
  waterColor += uMoonColor * moonSpec * 0.42;

  // Animated shoreline foam lapping against land edges
  float foamWave = sin(uTime * 2.6 + (vWorldPos.x + vWorldPos.y + vWorldPos.z) * 16.0) * 0.5 + 0.5;
  float foamEdge = smoothstep(0.52 - foamWave * 0.16, 0.88, vShoreFactor);
  float foamRing = smoothstep(0.28, 0.42, vShoreFactor) * (1.0 - smoothstep(0.45, 0.62, vShoreFactor)) * foamWave * 0.45;
  float foamMask = clamp(foamEdge * 0.85 + foamRing, 0.0, 1.0);
  vec3 foamLit = uFoamColor * mix(0.42, 1.0, localDay);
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
