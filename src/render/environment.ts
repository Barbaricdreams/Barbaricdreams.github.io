import * as THREE from 'three';

const STUDIO_SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Procedural HDR-style studio sky dome baked once into a PMREM cubemap:
 * - Warm golden-cream zenith
 * - Soft cyan-cerulean upper horizon
 * - Golden-peach sunset rim band along the warm side of the horizon
 * - Deep luminous twilight-indigo nadir
 * - Soft key/rim studio light lobes for crisp metallic & crystalline speculars
 */
const STUDIO_SKY_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vDir;

void main() {
  vec3 d = normalize(vDir);
  float y = d.y;

  // Base vertical studio-sky gradient
  vec3 nadirColor = vec3(0.06, 0.10, 0.24);
  vec3 lowerHorizon = vec3(0.18, 0.30, 0.50);
  vec3 cyanHorizon = vec3(0.46, 0.80, 0.98);
  vec3 warmZenith = vec3(1.18, 1.06, 0.88);

  vec3 sky = mix(nadirColor, lowerHorizon, smoothstep(-0.85, -0.08, y));
  sky = mix(sky, cyanHorizon, smoothstep(-0.08, 0.26, y));
  sky = mix(sky, warmZenith, smoothstep(0.22, 0.92, y));

  // Warm golden-sunset rim band wrapping around the +X/+Z horizon
  vec3 sunsetDir = normalize(vec3(0.76, 0.10, 0.64));
  float horizonBand = exp(-pow((y - 0.04) * 4.2, 2.0));
  float sunsetAzimuth = smoothstep(-0.15, 0.85, dot(d, sunsetDir));
  vec3 sunsetGlow = vec3(1.45, 0.78, 0.44);
  sky = mix(sky, sunsetGlow, horizonBand * sunsetAzimuth * 0.78);

  // Studio softbox key light (warm golden sun highlight for copper domes & crystals)
  vec3 keyDir = normalize(vec3(0.62, 0.56, 0.55));
  float keyLobe = pow(max(dot(d, keyDir), 0.0), 18.0);
  float keyCore = pow(max(dot(d, keyDir), 0.0), 96.0);
  sky += vec3(1.85, 1.62, 1.24) * (keyLobe * 0.65 + keyCore * 1.45);

  // Cool cyan-silver rim softbox on the opposite upper hemisphere
  vec3 rimDir = normalize(vec3(-0.74, 0.34, -0.58));
  float rimLobe = pow(max(dot(d, rimDir), 0.0), 12.0);
  sky += vec3(0.55, 0.86, 1.25) * rimLobe * 0.55;

  // Subtle soft bounce from below so undersides of metallic props aren't pitch black
  float bounce = smoothstep(0.1, -0.75, y);
  sky += vec3(0.08, 0.14, 0.26) * bounce * 0.35;

  gl_FragColor = vec4(sky, 1.0);
}
`;

/**
 * Bakes a procedural studio-sky PMREM environment map once at startup
 * for crisp PBR reflections on copper domes, crystals, wet rocks, and windows
 * at zero per-frame cost.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(20, 32, 24);
  const domeMat = new THREE.ShaderMaterial({
    vertexShader: STUDIO_SKY_VERTEX_SHADER,
    fragmentShader: STUDIO_SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(domeMesh);

  const renderTarget = pmremGenerator.fromScene(envScene, 0.035);
  const envTexture = renderTarget.texture;

  // Clean up temporary scene resources and generator; keep baked texture alive
  domeGeo.dispose();
  domeMat.dispose();
  pmremGenerator.dispose();

  return envTexture;
}
