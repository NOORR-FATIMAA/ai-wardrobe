import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';

// Turns a flat clothing cut-out into a solid-looking 3D garment, on the GPU, on web and phones alike:
//
// 1. "Bake": the photo's outline (its alpha) becomes a height map once per picture: high in the middle
//    of the garment, sloping to zero at its edges, rounder where the garment is wide (the body) than
//    where it is narrow (sleeves, straps). Rendered into a small texture with one shader pass.
// 2. "Inflate": a finely divided plane is pushed out by that height map in the vertex shader, and its
//    normals come from the height map's slope, so the lights shade it like padded fabric. A second,
//    mirrored copy forms the back, so the garment has volume when it turns.

const BAKE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Height = (how far inside the outline, measured over growing rings of samples), rounded into a dome.
const BAKE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform float uAspect; // width / height of the picture
varying vec2 vUv;
float alphaAt(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return step(0.35, texture2D(uMap, uv).a);
}
void main() {
  float inside = alphaAt(vUv);
  // Near edge: a small ring decides the soft fall-off at the outline.
  float edge = 0.0;
  for (int k = 0; k < 12; k++) {
    float a = float(k) * 0.5235988;
    edge += alphaAt(vUv + vec2(cos(a) / uAspect, sin(a)) * 0.02);
  }
  edge /= 12.0;
  // Body: larger rings measure how thick the garment is around this point.
  float body = 0.0;
  for (int r = 1; r <= 6; r++) {
    float radius = float(r) * 0.022;
    for (int k = 0; k < 12; k++) {
      float a = (float(k) + float(r) * 0.5) * 0.5235988;
      body += alphaAt(vUv + vec2(cos(a) / uAspect, sin(a)) * radius);
    }
  }
  body /= 72.0;
  float h = inside * smoothstep(0.4, 1.0, edge) * sqrt(clamp(body, 0.0, 1.0));
  gl_FragColor = vec4(h, h, h, 1.0);
}
`;

const baked = new WeakMap<Texture, WebGLRenderTarget>();

function bakeHeight(gl: WebGLRenderer, map: Texture): WebGLRenderTarget {
  const done = baked.get(map);
  if (done) return done;
  const image = map.image as { width?: number; height?: number } | undefined;
  const aspect = image?.width && image?.height ? image.width / image.height : 1;
  const height = 192;
  const width = Math.max(32, Math.round(height * aspect));
  const target = new WebGLRenderTarget(width, height, { depthBuffer: false });
  const material = new ShaderMaterial({
    uniforms: { uMap: { value: map }, uAspect: { value: aspect } },
    vertexShader: BAKE_VERTEX,
    fragmentShader: BAKE_FRAGMENT,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  const scene = new Scene();
  scene.add(quad);
  const previous = gl.getRenderTarget();
  gl.setRenderTarget(target);
  gl.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1));
  gl.setRenderTarget(previous);
  quad.geometry.dispose();
  material.dispose();
  baked.set(map, target);
  return target;
}

/** A lit material that inflates its plane by the baked height map (see top of file). */
function inflatedMaterial(map: Texture, heightMap: Texture, depth: number, texel: [number, number], size: [number, number]) {
  const material = new MeshStandardMaterial({
    map,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 0.28, // keeps the photo's colours true in the softer, shaded areas
    roughness: 0.82,
    metalness: 0,
    alphaTest: 0.35,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHeight = { value: heightMap };
    shader.uniforms.uDepth = { value: depth };
    shader.uniforms.uTexel = { value: texel };
    shader.uniforms.uSize = { value: size };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uHeight;
uniform float uDepth;
uniform vec2 uTexel;
uniform vec2 uSize;
float heightAt(vec2 p) { return texture2D(uHeight, p).r; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `float hL = heightAt(uv - vec2(uTexel.x, 0.0));
float hR = heightAt(uv + vec2(uTexel.x, 0.0));
float hD = heightAt(uv - vec2(0.0, uTexel.y));
float hU = heightAt(uv + vec2(0.0, uTexel.y));
vec3 objectNormal = normalize(vec3((hL - hR) * uDepth / (2.0 * uTexel.x * uSize.x), (hD - hU) * uDepth / (2.0 * uTexel.y * uSize.y), 1.0));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.xy, position.z + heightAt(uv) * uDepth);');
  };
  return material;
}

/**
 * The material for a 3D garment made from `map` (null while the picture loads), drawn on a plane of
 * `width` × `height`. `depth` is how far the thickest part stands out from the flat picture.
 */
export function useInflatedMaterial(map: Texture | null, depth: number, width: number, height: number) {
  const gl = useThree((state) => state.gl);
  const material = useMemo(() => {
    if (!map) return null;
    const target = bakeHeight(gl, map);
    // Slope measured over two height-map pixels: smooth, but still follows the outline.
    const texel: [number, number] = [2 / target.width, 2 / target.height];
    return inflatedMaterial(map, target.texture, depth, texel, [width, height]);
  }, [gl, map, depth, width, height]);
  useEffect(() => () => material?.dispose(), [material]);
  return material;
}

/** Plane divided finely enough for the inflation to look smooth (shared per size). */
const geometries = new Map<string, PlaneGeometry>();
export function garmentGeometry(width: number, height: number) {
  const key = `${width.toFixed(3)}x${height.toFixed(3)}`;
  let geometry = geometries.get(key);
  if (!geometry) {
    geometry = new PlaneGeometry(width, height, 96, 136);
    geometries.set(key, geometry);
  }
  return geometry;
}
