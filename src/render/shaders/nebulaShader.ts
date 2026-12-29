import * as THREE from 'three';

export interface NebulaUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uIntensity: THREE.IUniform<number>;
}

const NEBULA_VERTEX_SHADER = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Ultra-low-luminance Milky Way dust band painted on an inverted sky-sphere.
 * Preserves pure #000000 OLED black away from the galactic plane while adding
 * rich deep-midnight indigo, whisper-teal, and faint rose nebula depth.
 */
const NEBULA_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uIntensity;

varying vec3 vDir;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    sum += amp * noise3(p);
    p = p * 2.07 + vec3(7.3, 11.9, 5.1);
    amp *= 0.48;
  }
  return sum;
}

void main() {
  vec3 d = normalize(vDir);

  // Tilt galactic plane diagonally behind the planet (~34 deg X, ~22 deg Z)
  float cx = 0.8290375;
  float sx = 0.5591929;
  vec3 rx = vec3(d.x, d.y * cx - d.z * sx, d.y * sx + d.z * cx);

  float cz = 0.9271838;
  float sz = 0.3746066;
  vec3 galDir = vec3(rx.x * cz - rx.y * sz, rx.x * sz + rx.y * cz, rx.z);

  // Galactic band envelope — decays strictly to 0.0 for pure OLED #000000 outside
  float lat = abs(galDir.y);
  float bandCore = exp(-lat * lat * 15.5);
  float oledMask = smoothstep(0.055, 0.34, bandCore);

  if (oledMask <= 0.001 || uIntensity <= 0.001) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  // Domain-warped cosmic dust clouds with ultra-slow drift
  vec3 drift = vec3(uTime * 0.004, -uTime * 0.002, uTime * 0.003);
  vec3 q = galDir * 3.1 + drift;
  float warp = fbm(q + vec3(2.4, -1.7, 3.1));
  float clouds = fbm(q * 1.65 + vec3(warp * 1.45));
  float fineDust = fbm(galDir * 9.5 - drift * 1.5);

  // Dark Great Rift dust lane bisecting the Milky Way core
  float riftLat = galDir.y + (warp - 0.5) * 0.16;
  float rift = exp(-riftLat * riftLat * 140.0) * smoothstep(0.35, 0.72, fineDust);

  // Subtle galactic core bulge glow along one longitude
  float bulge = smoothstep(-0.2, 0.95, dot(normalize(vec2(galDir.x, galDir.z)), vec2(0.82, 0.57)));

  // Ultra-low-luminance palette: midnight indigo, whisper-teal, faint rose dust
  vec3 midnightIndigo = vec3(0.032, 0.048, 0.125);
  vec3 whisperTeal = vec3(0.028, 0.108, 0.142);
  vec3 faintRose = vec3(0.115, 0.042, 0.095);
  vec3 coreGoldDust = vec3(0.12, 0.095, 0.085);

  float tealMix = smoothstep(0.36, 0.74, clouds);
  float roseMix = smoothstep(0.52, 0.84, warp) * smoothstep(0.35, 0.78, fineDust);

  vec3 nebula = mix(midnightIndigo, whisperTeal, tealMix * 0.78);
  nebula = mix(nebula, faintRose, roseMix * 0.62);
  nebula += coreGoldDust * bulge * pow(bandCore, 2.2) * clouds * 0.55;

  // Carve dark absorption rift & modulate with cloud density
  float density = smoothstep(0.24, 0.82, clouds * 0.78 + fineDust * 0.22);
  float visibility = oledMask * density * (1.0 - rift * 0.72);

  // Keep peak luminance very delicate so stars pop & bloom never triggers on backdrop
  vec3 finalColor = nebula * visibility * uIntensity;
  // Clean OLED black floor snap below imperceptible threshold
  finalColor *= smoothstep(0.002, 0.012, max(finalColor.r, max(finalColor.g, finalColor.b)));

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

/**
 * Creates a huge inverted deep-space Milky Way nebula sky-sphere
 * layered behind the twinkling starfield.
 */
export function createNebulaBackdrop(): {
  mesh: THREE.Mesh;
  uniforms: NebulaUniforms;
} {
  const uniforms: NebulaUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0.82 },
  };

  const geometry = new THREE.SphereGeometry(85, 48, 32);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: NEBULA_VERTEX_SHADER,
    fragmentShader: NEBULA_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    transparent: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'NebulaBackdrop';
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;

  return { mesh, uniforms };
}
