import * as THREE from 'three';

export interface AtmosphereUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uDayColor: THREE.IUniform<THREE.Color>;
  uSunsetColor: THREE.IUniform<THREE.Color>;
  uNightColor: THREE.IUniform<THREE.Color>;
  uIntensity: THREE.IUniform<number>;
}

export interface AuroraUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uIntensity: THREE.IUniform<number>;
}

export interface SunCoronaUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uHaloColor: THREE.IUniform<THREE.Color>;
  uIntensity: THREE.IUniform<number>;
}

export interface StarfieldUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uPixelRatio: THREE.IUniform<number>;
}

const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

// BackSide outer atmosphere halo: -dot(N, V) is 0 at the outer sphere silhouette
// and grows inward toward the planet limb (which is occluded by the planet itself).
const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uDayColor;
uniform vec3 uSunsetColor;
uniform vec3 uNightColor;
uniform float uIntensity;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 sunDir = normalize(uSunDir);

  float rim = clamp(-dot(N, V), 0.0, 1.0);
  float glow = pow(rim, 2.8) * 1.35;

  float sunDot = dot(N, sunDir);
  float dayMix = smoothstep(-0.35, 0.4, sunDot);
  float sunsetBand = exp(-pow((sunDot - 0.02) * 3.8, 2.0));

  vec3 color = mix(uNightColor, uDayColor, dayMix);
  color = mix(color, uSunsetColor, sunsetBand * 0.72);

  float alpha = glow * uIntensity * mix(0.45, 0.92, dayMix + sunsetBand * 0.4);
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

// FrontSide inner atmospheric horizon haze over the planet limb:
// stays transparent at center (keeping terrain crisp) and blooms into a soft
// airy cerulean/coral-gold limb veil complementing the BackSide outer Rayleigh halo.
const INNER_ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uDayColor;
uniform vec3 uSunsetColor;
uniform vec3 uNightColor;
uniform float uIntensity;

varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 sunDir = normalize(uSunDir);

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float limb = pow(1.0 - ndotv, 3.4);

  float sunDot = dot(N, sunDir);
  float dayMix = smoothstep(-0.28, 0.42, sunDot);
  float sunsetBand = exp(-pow((sunDot + 0.02) * 3.6, 2.0));

  vec3 color = mix(uNightColor, uDayColor, dayMix);
  color = mix(color, uSunsetColor, sunsetBand * 0.78);

  float alpha = limb * uIntensity * mix(0.28, 0.95, dayMix + sunsetBand * 0.45);
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

const AURORA_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying float vShimmer;

void main() {
  vUv = uv;
  vec3 pos = position;

  // Undulate ribbon softly in polar space
  float wave1 = sin(uv.x * 18.84955 + uTime * 0.9) * 0.032;
  float wave2 = cos(uv.x * 31.4159 - uTime * 1.35) * 0.018;
  vec3 radial = normalize(pos);
  pos += radial * (wave1 + wave2) * uv.y;

  vShimmer = sin(uv.x * 43.982 + uTime * 1.7) * 0.5 + 0.5;

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * radial);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const AURORA_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir;
uniform float uIntensity;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying float vShimmer;

void main() {
  if (uIntensity <= 0.005) discard;

  vec3 N = normalize(vWorldNormal);
  vec3 sunDir = normalize(uSunDir);

  // Stronger on the night side, still subtly visible near twilight
  float nightMask = smoothstep(0.35, -0.25, dot(N, sunDir));
  float verticalFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);

  // Curtain streaks along the ribbon
  float curtain1 = sin(vUv.x * 37.699 + uTime * 0.8 + sin(vUv.y * 4.0)) * 0.5 + 0.5;
  float curtain2 = sin(vUv.x * 62.831 - uTime * 1.25) * 0.5 + 0.5;
  float streak = pow(curtain1 * 0.65 + curtain2 * 0.35, 1.6);

  vec3 emerald = vec3(0.18, 0.95, 0.68);
  vec3 cyan = vec3(0.24, 0.78, 0.98);
  vec3 violet = vec3(0.68, 0.36, 0.96);

  vec3 color = mix(emerald, cyan, smoothstep(0.15, 0.55, vUv.y));
  color = mix(color, violet, smoothstep(0.52, 0.95, vUv.y));
  color *= (0.75 + 0.5 * vShimmer);

  float alpha = verticalFade * streak * uIntensity * mix(0.22, 1.0, nightMask) * 0.68;
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

// Glowing Sun Corona additive billboard shader
const SUN_CORONA_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SUN_CORONA_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform vec3 uCoreColor;
uniform vec3 uHaloColor;
uniform float uIntensity;

varying vec2 vUv;

void main() {
  vec2 centered = vUv * 2.0 - 1.0;
  float dist = length(centered);
  if (dist > 1.0) discard;

  float angle = atan(centered.y, centered.x);
  // Subtle animated solar flare rays
  float ray1 = sin(angle * 7.0 + uTime * 0.55) * 0.5 + 0.5;
  float ray2 = cos(angle * 11.0 - uTime * 0.38) * 0.5 + 0.5;
  float rays = 0.84 + 0.16 * (ray1 * 0.6 + ray2 * 0.4);

  float core = exp(-dist * dist * 16.0);
  float innerHalo = exp(-dist * 3.8) * rays;
  float outerHalo = pow(max(1.0 - dist, 0.0), 2.8) * 0.55 * rays;

  vec3 color = mix(uHaloColor, uCoreColor, clamp(core * 1.4, 0.0, 1.0));
  float alpha = clamp((core * 1.15 + innerHalo * 0.72 + outerHalo) * uIntensity, 0.0, 1.0);
  gl_FragColor = vec4(color * alpha, alpha);
}
`;

// Custom Twinkling Starfield point shader for OLED deep space
const STARFIELD_VERTEX_SHADER = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aTwinkleSpeed;

uniform float uTime;
uniform float uPixelRatio;

varying vec3 vColor;
varying float vTwinkle;

void main() {
  vColor = color;
  float wave = sin(uTime * aTwinkleSpeed + aPhase) * 0.5 + 0.5;
  vTwinkle = 0.52 + 0.48 * (wave * wave);

  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float ptSize = aSize * uPixelRatio * (34.0 / max(-mvPosition.z, 1.0));
  gl_PointSize = clamp(ptSize * (0.88 + 0.24 * vTwinkle), 1.2, 11.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const STARFIELD_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vColor;
varying float vTwinkle;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d = length(c);
  if (d > 1.0) discard;

  // Soft circular glowing core + faint airy halo
  float core = exp(-d * d * 7.5);
  float halo = pow(1.0 - d, 2.6) * 0.45;
  float alpha = clamp((core + halo) * vTwinkle, 0.0, 1.0);

  gl_FragColor = vec4(vColor * (0.85 + core * 0.65), alpha);
}
`;

export function createAtmosphereMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: AtmosphereUniforms;
} {
  const uniforms: AtmosphereUniforms = {
    uSunDir: { value: new THREE.Vector3(1, 0.6, 0.8).normalize() },
    uDayColor: { value: new THREE.Color('#66b8ff') },
    uSunsetColor: { value: new THREE.Color('#ff8e5e') },
    uNightColor: { value: new THREE.Color('#2c428a') },
    uIntensity: { value: 0.88 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ATMOSPHERE_VERTEX_SHADER,
    fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  return { material, uniforms };
}

/**
 * Subtle FrontSide inner horizon haze over the planet limb that complements
 * the BackSide outer Rayleigh halo (especially dramatic in Macro Diorama view).
 */
export function createInnerAtmosphereMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: AtmosphereUniforms;
} {
  const uniforms: AtmosphereUniforms = {
    uSunDir: { value: new THREE.Vector3(1, 0.6, 0.8).normalize() },
    uDayColor: { value: new THREE.Color('#78c6ff') },
    uSunsetColor: { value: new THREE.Color('#ff9462') },
    uNightColor: { value: new THREE.Color('#274082') },
    uIntensity: { value: 0.48 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ATMOSPHERE_VERTEX_SHADER,
    fragmentShader: INNER_ATMOSPHERE_FRAGMENT_SHADER,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  return { material, uniforms };
}

export function createAuroraMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: AuroraUniforms;
} {
  const uniforms: AuroraUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(1, 0.6, 0.8).normalize() },
    uIntensity: { value: 0.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: AURORA_VERTEX_SHADER,
    fragmentShader: AURORA_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  return { material, uniforms };
}

export function createSunCoronaMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: SunCoronaUniforms;
} {
  const uniforms: SunCoronaUniforms = {
    uTime: { value: 0 },
    uCoreColor: { value: new THREE.Color('#fff9dc') },
    uHaloColor: { value: new THREE.Color('#ffb85c') },
    uIntensity: { value: 1.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SUN_CORONA_VERTEX_SHADER,
    fragmentShader: SUN_CORONA_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  return { material, uniforms };
}

export function createStarfieldMaterial(pixelRatio = 1): {
  material: THREE.ShaderMaterial;
  uniforms: StarfieldUniforms;
} {
  const uniforms: StarfieldUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: STARFIELD_VERTEX_SHADER,
    fragmentShader: STARFIELD_FRAGMENT_SHADER,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  return { material, uniforms };
}

/**
 * Builds a waving polar aurora ribbon geometry wrapping around north and south poles.
 */
export function createAuroraGeometry(planetRadius: number): THREE.BufferGeometry {
  const segments = 72;
  const rings = 2; // North + South ribbons
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const configs = [
    { latBase: 1.18, height: 0.24, radius: planetRadius + 0.14, sign: 1 },
    { latBase: 1.16, height: 0.22, radius: planetRadius + 0.15, sign: -1 },
  ];

  let vertexOffset = 0;
  for (let r = 0; r < rings; r++) {
    const cfg = configs[r];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const theta = u * Math.PI * 2;
      // Gentle sinusoidal meander in latitude
      const lat = cfg.latBase + Math.sin(theta * 3 + r * 1.7) * 0.08;
      const cosLat = Math.cos(lat);
      const sinLat = Math.sin(lat) * cfg.sign;

      const dirX = cosLat * Math.cos(theta);
      const dirY = sinLat;
      const dirZ = cosLat * Math.sin(theta);

      // Bottom vertex
      positions.push(dirX * cfg.radius, dirY * cfg.radius, dirZ * cfg.radius);
      uvs.push(u, 0);

      // Top vertex (extends radially outward)
      const topR = cfg.radius + cfg.height;
      positions.push(dirX * topR, dirY * topR, dirZ * topR);
      uvs.push(u, 1);

      if (i < segments) {
        const a = vertexOffset + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    vertexOffset += (segments + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
