import * as THREE from 'three';
import { sunOffset } from './visual-theme';
import { finishLoading } from './loading-steps';

/** A fixed world-space atlas of static sun visibility and ambient occlusion.
 * Generated once from the procedural meshes, never sampled/rasterised on the CPU per frame.
 */
export type BakeBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
export const bakeBounds = { minX: -336, maxX: 264, minZ: -264, maxZ: 264 } as const;
export const bakeSize = 1024;
export const bakedCasterHeight = 64;


type BakedPixels = { occlusion: Uint8Array<ArrayBuffer>; irradiance: Uint8Array<ArrayBuffer>; size: number };
type UV = [number, number];

function rasterise(mask: Uint8Array, size: number, a: UV, b: UV, c: UV,
  heightMap?: Uint8Array, heights?: [number, number, number]) {
  const edge = (p: UV, q: UV, x: number, y: number) => (x - p[0]) * (q[1] - p[1]) - (y - p[1]) * (q[0] - p[0]);
  const area = edge(a, b, c[0], c[1]);
  if (Math.abs(area) < .02) return;
  const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const right = Math.min(size - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const bottom = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const top = Math.min(size - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const sign = area < 0 ? -1 : 1;
  for (let y = bottom; y <= top; y++) for (let x = left; x <= right; x++) {
    const px = x + .5; const py = y + .5;
    if (sign * edge(a, b, px, py) >= 0 && sign * edge(b, c, px, py) >= 0 && sign * edge(c, a, px, py) >= 0) {
      const index = y * size + x;
      mask[index] = 255;
      if (heightMap && heights) {
        // Barycentric height along the projected sunlight ray, retaining its highest intersection.
        const h = (edge(b, c, px, py) * heights[0] + edge(c, a, px, py) * heights[1]
          + edge(a, b, px, py) * heights[2]) / area;
        heightMap[index] = Math.max(heightMap[index], Math.round(255 * THREE.MathUtils.clamp(h / bakedCasterHeight, 0, 1)));
      }
    }
  }
}

function atlasPoint(x: number, z: number, size: number, bounds: BakeBounds): UV {
  return [(x - bounds.minX) / (bounds.maxX - bounds.minX) * size,
    (z - bounds.minZ) / (bounds.maxZ - bounds.minZ) * size];
}

/** Project real static mesh triangles onto the reference ground plane. */
function* projectCasters(casters: THREE.Mesh[], size: number, bounds: BakeBounds, light:readonly [number,number,number]) {
  const sunProjection={x:-light[0]/light[1],z:-light[2]/light[1]};
  const shadow = new Uint8Array(size * size);
  const contact = new Uint8Array(size * size);
  const top = new Uint8Array(size * size);
  const point = new THREE.Vector3();
  for (const mesh of casters) {
    mesh.updateWorldMatrix(true, false);
    const positions = mesh.geometry.getAttribute('position');
    const indices = mesh.geometry.getIndex();
    if (!positions) continue;
    // Expand each instance transform only during the bake, never into GPU vertex buffers.
    const instanceMatrix = new THREE.Matrix4(); const worldMatrix = new THREE.Matrix4();
    const instanced = mesh instanceof THREE.InstancedMesh;
    const copies = instanced ? mesh.count : 1;
    for (let instance = 0; instance < copies; instance++) {
      if(instance%4===0)yield 'A calcular sombras';
      if (instanced) {
        mesh.getMatrixAt(instance, instanceMatrix);
        worldMatrix.multiplyMatrices(mesh.matrixWorld, instanceMatrix);
      } else worldMatrix.copy(mesh.matrixWorld);
      const projected: UV[] = []; const footprint: UV[] = []; const height: number[] = [];
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(worldMatrix);
        projected.push(atlasPoint(point.x + sunProjection.x * point.y, point.z + sunProjection.z * point.y, size, bounds));
        footprint.push(atlasPoint(point.x, point.z, size, bounds));
        height.push(point.y);
      }
      const count = indices ? indices.count : positions.count;
      for (let i = 0; i + 2 < count; i += 3) {
        if(i%1536===0)yield 'A calcular sombras';
        const a = indices ? indices.getX(i) : i;
        const b = indices ? indices.getX(i + 1) : i + 1;
        const c = indices ? indices.getX(i + 2) : i + 2;
        if (Math.max(height[a], height[b], height[c]) < .16) continue;
        rasterise(shadow, size, projected[a], projected[b], projected[c], top, [height[a], height[b], height[c]]);
        rasterise(contact, size, footprint[a], footprint[b], footprint[c]);
      }
    }
  }
  return { shadow, contact, top };
}

/** Separable softened shadow, bounded work even for the 1024² atlas. */
function* soften(mask: Uint8Array, size: number, radius: number) {
  const temp = new Uint8Array(mask.length); const result = new Uint8Array(mask.length);
  const span = 2 * radius + 1;
  for (let y = 0; y < size; y++) {
    if(y%32===0)yield 'A suavizar iluminação';
    const base = y * size;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += mask[base + Math.max(0, Math.min(size - 1, x))];
    for (let x = 0; x < size; x++) {
      temp[base + x] = Math.round(sum / span);
      sum += mask[base + Math.min(size - 1, x + radius + 1)] - mask[base + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < size; x++) {
    if(x%32===0)yield 'A suavizar iluminação';
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += temp[Math.max(0, Math.min(size - 1, y)) * size + x];
    for (let y = 0; y < size; y++) {
      result[y * size + x] = Math.round(sum / span);
      sum += temp[Math.min(size - 1, y + radius + 1) * size + x] - temp[Math.max(0, y - radius) * size + x];
    }
  }
  return result;
}

/** R=ambient occlusion, G=direct sunlight visibility, B=highest sun-ray intersection.
 * The lightmap stores
 * an approximation of diffuse bounce (warmer open terrain, cooler shaded zones).
 */
export function bakeLightPixels(casters: THREE.Mesh[], size = bakeSize, bounds: BakeBounds = bakeBounds,light:readonly [number,number,number]=sunOffset): BakedPixels {return finishLoading(bakeLightPixelSteps(casters,size,bounds,light));}
export function* bakeLightPixelSteps(casters: THREE.Mesh[], size = bakeSize, bounds: BakeBounds = bakeBounds,light:readonly [number,number,number]=sunOffset){
  const raw = yield* projectCasters(casters, size, bounds,light);
  const sun = yield* soften(raw.shadow, size, 1);
  const ao = yield* soften(raw.contact, size, 3);
  const occlusion = new Uint8Array(size * size * 4);
  const irradiance = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if(x===0&&y%32===0)yield 'A finalizar iluminação';
    const i = y * size + x; const index = i * 4;
    // Neutral perimeter avoids dragging an edge shadow across the very large free-drive world.
    const outside = x < 3 || y < 3 || x >= size - 3 || y >= size - 3;
    const shadow = outside ? 0 : sun[i] / 255;
    const contact = outside ? 0 : ao[i] / 255;
    occlusion[index] = Math.round(255 * (1 - contact * .42));
    occlusion[index + 1] = Math.round(255 * (1 - shadow * .84));
    occlusion[index + 2] = outside ? 0 : raw.top[i]; occlusion[index + 3] = 255;
    irradiance[index] = Math.round(60 * (1 - .50 * contact - .30 * shadow));
    irradiance[index + 1] = Math.round(67 * (1 - .46 * contact - .24 * shadow));
    irradiance[index + 2] = Math.round(54 * (1 - .35 * contact - .12 * shadow));
    irradiance[index + 3] = 255;
  }
  return { occlusion, irradiance, size };
}

// Same procedural map every session. Cache only the two immutable CPU atlases;
// each scene owns and disposes its own GPU texture objects.
const bakedCache = new Map<'serra' | 'challenge' | 'stunt' | 'valley' | 'moon', BakedPixels>();
export function createBakedLighting(casters: THREE.Mesh[], mode: 'serra' | 'challenge' | 'stunt' | 'valley' | 'moon', bounds: BakeBounds = bakeBounds,light:readonly [number,number,number]=sunOffset) {return finishLoading(createBakedLightingSteps(casters,mode,bounds,light));}
export function* createBakedLightingSteps(casters: THREE.Mesh[], mode: 'serra' | 'challenge' | 'stunt' | 'valley' | 'moon', bounds: BakeBounds = bakeBounds,light:readonly [number,number,number]=sunOffset){
  let data = bakedCache.get(mode);
  if (!data) { data = yield* bakeLightPixelSteps(casters, bakeSize, bounds,light); bakedCache.set(mode, data); }
  const makeMap = (pixels: Uint8Array<ArrayBuffer>, name: string) => {
    const map = new THREE.DataTexture(pixels, data.size, data.size, THREE.RGBAFormat, THREE.UnsignedByteType);
    map.name = name; map.userData.bakeBounds = bounds;
    map.channel = 1; // dedicated, non-repeating lightmap UVs (uv1), independent of material uv
    map.colorSpace = THREE.NoColorSpace;
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  };
  const occlusion = makeMap(data.occlusion, 'Baked / static sun and AO');
  const lightmap = makeMap(data.irradiance, 'Baked / diffuse irradiance');
  return { occlusion, lightmap, bounds, dispose() { occlusion.dispose(); lightmap.dispose(); } };
}

export type BakedLighting = ReturnType<typeof createBakedLighting>;

export function collectStaticCasters(root: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  root.traverse(object => { if (object instanceof THREE.Mesh && object.castShadow) meshes.push(object); });
  return meshes;
}

export function markBakedReceiver(mesh: THREE.Mesh) {
  mesh.userData.bakedReceiver = true;
}

/** UV coordinates cover the atlas once, rather than repeating like the material texture. */
export function applyBakedLighting(root:THREE.Object3D,baked:BakedLighting){finishLoading(applyBakedLightingSteps(root,baked));}
export function* applyBakedLightingSteps(root: THREE.Object3D, baked: BakedLighting) {
  const position = new THREE.Vector3(),meshes:THREE.Mesh[]=[];
  root.traverse(object=>{if(object instanceof THREE.Mesh&&object.userData.bakedReceiver)meshes.push(object);});
  for(const object of meshes){
    yield 'A aplicar iluminação';
    object.updateWorldMatrix(true, false);
    const vertices = object.geometry.getAttribute('position');
    const uv = new Float32Array(vertices.count * 2);
    for (let i = 0; i < vertices.count; i++) {
      if(i%2048===0)yield 'A aplicar iluminação';
      position.fromBufferAttribute(vertices, i).applyMatrix4(object.matrixWorld);
      uv[i * 2] = (position.x - baked.bounds.minX) / (baked.bounds.maxX - baked.bounds.minX);
      uv[i * 2 + 1] = (position.z - baked.bounds.minZ) / (baked.bounds.maxZ - baked.bounds.minZ);
    }
    object.geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!(material instanceof THREE.MeshStandardMaterial)) continue;
      material.lightMap = baked.lightmap; material.lightMapIntensity = .55;
      material.aoMap = baked.occlusion; material.aoMapIntensity = 1;
      // r162's standard AO chunk reads R. Multiply only direct light by baked G,
      // leaving real-time vehicle shadow maps and emissive materials intact.
      if (!material.userData.bakedLighting) {
        material.userData.bakedLighting = true;
        const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey();
        material.onBeforeCompile = function(shader,renderer) {
          previous.call(this,shader,renderer);
          shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `
#include <aomap_fragment>
#ifdef USE_AOMAP
  float bakedSunVisibility = texture2D( aoMap, vAoMapUv ).g;
  reflectedLight.directDiffuse *= bakedSunVisibility;
  reflectedLight.directSpecular *= bakedSunVisibility;
#endif
`);
        };
        material.customProgramCacheKey = () => previousKey+'|ramp-baked-sun-r162';
      }
      material.needsUpdate = true;
    }
  }
}
