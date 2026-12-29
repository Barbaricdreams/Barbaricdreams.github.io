import * as THREE from 'three';

export interface FoliageWindUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
}

/**
 * Creates a MeshStandardMaterial augmented with vertex-displaced wind sway
 * for instanced trees and golden wheat. Works seamlessly with InstancedMesh
 * and instanceColor while keeping Three.js lighting and flat shading intact.
 */
export function createFoliageMaterial(
  params: THREE.MeshStandardMaterialParameters & { swayHeight?: number; swayScale?: number } = {}
): {
  material: THREE.MeshStandardMaterial;
  uniforms: FoliageWindUniforms;
} {
  const { swayHeight = 0.08, swayScale = 1.0, ...stdParams } = params;

  const uniforms: FoliageWindUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
  };

  const material = new THREE.MeshStandardMaterial({
    roughness: 0.82,
    metalness: 0.02,
    flatShading: true,
    ...stdParams,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      /* glsl */ `
      #include <common>
      uniform float uTime;
      uniform float uWindStrength;
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      // Local Y is height along the surface normal; sway grows quadratically from base to tip
      float swayMask = clamp(transformed.y / ${swayHeight.toFixed(4)}, 0.0, 1.5);
      swayMask = swayMask * swayMask;

      float phase = 0.0;
      #ifdef USE_INSTANCING
        phase = instanceMatrix[3][0] * 7.3 + instanceMatrix[3][1] * 5.1 + instanceMatrix[3][2] * 6.7;
      #endif

      float gust = sin(uTime * 2.1 + phase) * 0.65 + cos(uTime * 3.4 + phase * 1.3) * 0.35;
      float swayAmt = gust * 0.0085 * ${swayScale.toFixed(4)} * uWindStrength * swayMask;
      transformed.x += swayAmt;
      transformed.z += swayAmt * 0.65;
      `
    );
  };

  material.customProgramCacheKey = () => `foliage-sway-${swayHeight.toFixed(3)}-${swayScale.toFixed(2)}`;

  return { material, uniforms };
}
