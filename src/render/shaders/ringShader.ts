import * as THREE from 'three';

export interface PlanetaryRingUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uPlanetRadius: THREE.IUniform<number>;
  uInnerRadius: THREE.IUniform<number>;
  uOuterRadius: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
}

const RING_VERTEX_SHADER = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

void main() {
  vLocalPos = position;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

/**
 * Translucent celestial ice-and-dust planetary ring with concentric ringlets,
 * Cassini & Encke gaps, sun forward-scatter, sparkling ice dust, and an exact
 * analytical spherical planet shadow eclipse cast across the night side.
 */
const RING_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uPlanetRadius;
uniform float uInnerRadius;
uniform float uOuterRadius;
uniform float uTime;
uniform float uOpacity;

varying vec3 vLocalPos;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;

float ringHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  if (uOpacity <= 0.002) discard;

  float r = length(vLocalPos.xz);
  float u = (r - uInnerRadius) / max(uOuterRadius - uInnerRadius, 0.001);
  if (u <= 0.0 || u >= 1.0) discard;

  float angle = atan(vLocalPos.z, vLocalPos.x);

  // Soft outer & inner ring edges
  float edgeFade = smoothstep(0.0, 0.09, u) * smoothstep(1.0, 0.88, u);

  // Concentric band architecture: C-ring -> dense B-ring -> Cassini Gap -> A-ring -> Encke Gap -> F-ring
  float cRing = smoothstep(0.02, 0.16, u) * (1.0 - smoothstep(0.18, 0.24, u)) * 0.36;
  float bRing = smoothstep(0.18, 0.26, u) * (1.0 - smoothstep(0.51, 0.56, u)) * 0.92;
  float aRing = smoothstep(0.62, 0.67, u) * (1.0 - smoothstep(0.87, 0.92, u)) * 0.68;
  float fRing = exp(-pow((u - 0.945) * 65.0, 2.0)) * 0.42;

  // Cassini Division (0.55..0.62) & thin Encke Gap (0.81..0.83)
  float cassiniGap = 1.0 - exp(-pow((u - 0.585) * 30.0, 2.0)) * 0.96;
  float enckeGap = 1.0 - exp(-pow((u - 0.82) * 85.0, 2.0)) * 0.88;

  // Fine concentric ringlets
  float ringlets = 0.78
                 + 0.14 * sin(u * 135.0)
                 + 0.08 * cos(u * 290.0 + 1.4)
                 + 0.05 * sin(u * 520.0 - 0.7);

  // Subtle azimuthal orbital dust streaks
  float orbitAngle = angle + uTime * 0.028;
  float dustStreak = 0.90 + 0.10 * sin(orbitAngle * 6.0 + u * 22.0) * cos(orbitAngle * 11.0 - u * 15.0);

  float bandDensity = (cRing + bRing + aRing + fRing) * cassiniGap * enckeGap * ringlets * dustStreak;
  bandDensity = clamp(bandDensity * edgeFade, 0.0, 1.0);
  if (bandDensity <= 0.004) discard;

  // --- Exact analytical spherical planet shadow eclipse ---
  // Planet is centered at world origin (0, 0, 0) with radius uPlanetRadius.
  vec3 sunDir = normalize(uSunDir);
  float proj = dot(vWorldPos, sunDir);
  float perpDistSq = max(dot(vWorldPos, vWorldPos) - proj * proj, 0.0);
  float perpDist = sqrt(perpDistSq);

  float penumbra = uPlanetRadius * 0.055;
  float cylShadow = smoothstep(uPlanetRadius - penumbra, uPlanetRadius + penumbra * 1.45, perpDist);
  // Only cast shadow on the night side behind the planet (proj < 0)
  float behindPlanet = smoothstep(0.08, -0.08, proj);
  float sunLit = mix(1.0, cylShadow, behindPlanet);

  // Delicate warm copper-amber penumbra rim from planetary atmospheric refraction
  float penumbraRim = behindPlanet
                    * exp(-pow((perpDist - uPlanetRadius) / (penumbra * 1.15), 2.0));

  // Ring albedo palette: warm icy champagne-pearl in B-ring, cool celestial frost in A-ring
  vec3 innerDustCol = vec3(0.66, 0.62, 0.70);
  vec3 icePearlCol = vec3(0.96, 0.92, 0.84);
  vec3 frostCyanCol = vec3(0.74, 0.88, 0.98);

  vec3 baseColor = mix(innerDustCol, icePearlCol, smoothstep(0.14, 0.34, u));
  baseColor = mix(baseColor, frostCyanCol, smoothstep(0.56, 0.86, u) * 0.65);

  // Sun forward-scattering & grazing view shimmer
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float forwardScatter = pow(max(dot(-viewDir, sunDir), 0.0), 4.0);
  float backScatter = pow(max(dot(viewDir, sunDir), 0.0), 3.0);

  // Sparkling orbital ice crystals
  vec2 sparkGrid = floor(vec2(u * 260.0, (angle + uTime * 0.018) * 180.0));
  float sparkVal = ringHash(sparkGrid);
  float shimmer = sin(uTime * 3.2 + sparkVal * 62.83) * 0.5 + 0.5;
  float iceSparkle = smoothstep(0.955, 0.996, sparkVal) * shimmer * sunLit * (0.55 + forwardScatter * 0.9);

  // Combine sunlit illumination, forward scatter, penumbra warmth, and cool eclipsed silhouette
  vec3 litColor = baseColor * uSunColor * (0.72 + forwardScatter * 0.58 + backScatter * 0.20);
  vec3 shadowColor = baseColor * vec3(0.11, 0.16, 0.30);

  vec3 finalColor = mix(shadowColor, litColor, sunLit);
  finalColor += vec3(0.95, 0.44, 0.22) * penumbraRim * 0.28;
  finalColor += vec3(1.15, 1.18, 1.25) * iceSparkle * 0.52;

  float alpha = clamp(bandDensity * (0.64 + forwardScatter * 0.18) * uOpacity, 0.0, 0.88);
  gl_FragColor = vec4(finalColor, alpha);
}
`;

/**
 * Builds a tilted celestial ice-and-dust planetary ring with real-time
 * analytical planet-shadow eclipse. Starts with uOpacity = 0 for smooth fade-in.
 */
export function createPlanetaryRing(planetRadius: number): {
  mesh: THREE.Mesh;
  uniforms: PlanetaryRingUniforms;
} {
  const innerRadius = planetRadius * 1.48;
  const outerRadius = planetRadius * 2.28;

  const geometry = new THREE.RingGeometry(innerRadius, outerRadius, 128, 1);
  // Orient ring flat in the XZ plane before applying orbital obliquity on the mesh
  geometry.rotateX(-Math.PI / 2);

  const uniforms: PlanetaryRingUniforms = {
    uSunDir: { value: new THREE.Vector3(1, 0.6, 0.8).normalize() },
    uSunColor: { value: new THREE.Color('#fff2d4') },
    uPlanetRadius: { value: planetRadius },
    uInnerRadius: { value: innerRadius },
    uOuterRadius: { value: outerRadius },
    uTime: { value: 0 },
    uOpacity: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: RING_VERTEX_SHADER,
    fragmentShader: RING_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'PlanetaryRing';
  // Iconic Saturn-like oblique tilt
  mesh.rotation.set(0.36, 0.18, -0.22);
  mesh.renderOrder = 4;

  return { mesh, uniforms };
}
