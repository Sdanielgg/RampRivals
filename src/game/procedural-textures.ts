import * as THREE from 'three';
import { bakedPixels,bakedSurfaceAtlas,bakedSurfaceTile } from './prebaked-textures';
import { bindSurfaceAtlas, createSurfaceAtlas, packSurfaceAtlas,packSurfaceAtlasSteps, type SurfaceAtlas } from './surface-atlas';

/** Small, seamless material maps generated once in memory from a fixed seed. */
export const textureKinds = ['asphalt', 'dirt', 'grass', 'stone', 'concrete', 'paint', 'metal', 'rubber', 'foliage'] as const;
export type TextureKind = typeof textureKinds[number];
export const textureSize = 128;

function wrap(value: number, period: number) {
  return ((value % period) + period) % period;
}
function hash(x: number, y: number, seed: number) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function smooth(value: number) {
  return value * value * (3 - 2 * value);
}

/** Periodic value noise: coordinates outside [0,1] wrap without a seam. */
function noise(u: number, v: number, cellsX: number, cellsY = cellsX, seed = 41) {
  const x = wrap(u, 1) * cellsX; const y = wrap(v, 1) * cellsY;
  const ix = Math.floor(x); const iy = Math.floor(y);
  const a = smooth(x - ix); const b = smooth(y - iy);
  const nextX=ix+1===cellsX?0:ix+1,nextY=iy+1===cellsY?0:iy+1;
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(hash(ix,iy,seed),hash(nextX,iy,seed),a),
    THREE.MathUtils.lerp(hash(ix,nextY,seed),hash(nextX,nextY,seed),a),b);
}

function fractal(u: number, v: number, seed: number) {
  return noise(u, v, 4, 4, seed) * .46 + noise(u, v, 8, 8, seed + 1) * .29
    + noise(u, v, 16, 16, seed + 2) * .16 + noise(u, v, 32, 32, seed + 3) * .09;
}

// Reuse the same seeded, tileable noise in atmospheric shaders.
export { noise as periodicNoise, fractal as fractalNoise };

/** Distance to a Voronoi-cell edge, used for cracks and mineral veins. */
function cellEdge(u: number, v: number, cells: number, seed: number) {
  const x = wrap(u, 1) * cells; const y = wrap(v, 1) * cells;
  const ix = Math.floor(x); const iy = Math.floor(y);
  let nearest = Infinity; let second = Infinity;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = ix + dx; const cy = iy + dy;
    const wx=cx<0?cx+cells:cx>=cells?cx-cells:cx,wy=cy<0?cy+cells:cy>=cells?cy-cells:cy;
    const px = cx + hash(wx,wy,seed);
    const py = cy + hash(wx,wy,seed+1);
    const distance = Math.hypot(x - px, y - py);
    if (distance < nearest) { second = nearest; nearest = distance; }
    else if (distance < second) second = distance;
  }
  return second - nearest;
}

export function sampleTexture(kind: TextureKind, u: number, v: number) {
  const seed = textureKinds.indexOf(kind) * 13 + 19;
  const coarse = fractal(u, v, seed);
  const grain = noise(u, v, 64, 64, seed + 5);
  const speck = hash(Math.floor(wrap(u, 1) * textureSize), Math.floor(wrap(v, 1) * textureSize), seed + 6);
  let tone: number;
  switch (kind) {
    case 'asphalt': {
      const pits = speck < .045 ? 28 : 0;
      const chip = speck > .88 ? 17 : 0;
      const stain = noise(u, v, 5, 5, seed + 7);
      tone = 205 + coarse * 23 + grain * 22 + chip - pits - (stain < .25 ? 13 : 0);
      break;
    }
    case 'dirt': {
      const gravel = speck > .86 ? 23 : speck < .07 ? -22 : 0;
      const crack = cellEdge(u + coarse * .11, v - coarse * .09, 6, seed + 8);
      tone = 180 + coarse * 53 + grain * 17 + gravel - (crack < .025 ? 12 : 0);
      break;
    }
    case 'grass': {
      const blade = noise(u, v, 64, 26, seed + 9);
      const tuft = noise(u + coarse * .05, v, 13, 13, seed + 4);
      tone = 173 + tuft * 42 + coarse * 25 + blade * 19 + (speck > .9 ? 8 : 0);
      break;
    }
    case 'stone': {
      const edge = cellEdge(u + coarse * .14, v + coarse * .09, 5, seed + 8);
      const vein = edge < .035 ? -34 : edge < .065 ? -14 : 0;
      tone = 182 + coarse * 53 + grain * 17 + vein;
      break;
    }
    case 'concrete': {
      const pore = speck < .055 ? -25 : 0;
      tone = 207 + coarse * 26 + grain * 15 + pore;
      break;
    }
    case 'paint':
      tone = 238 + coarse * 9 + grain * 8 + (speck > .98 ? 4 : 0);
      break;
    case 'metal':
      tone = 208 + noise(u, v, 8, 96, seed + 9) * 35 + coarse * 10;
      break;
    case 'rubber': {
      const diagonal = Math.abs(Math.sin(Math.PI * 2 * (u * 16 + v * 8)));
      tone = 190 + coarse * 18 + grain * 18 + diagonal * 14;
      break;
    }
    case 'foliage':
      tone = 179 + coarse * 32 + noise(u, v, 28, 19, seed + 9) * 33;
      break;
  }
  return Math.round(THREE.MathUtils.clamp(tone, 0, 255));
}

export function texturePixels(kind: TextureKind) {
  const pixels = new Uint8Array(textureSize * textureSize * 4);
  for (let y = 0; y < textureSize; y++) for (let x = 0; x < textureSize; x++) {
    const tone = sampleTexture(kind, (x + .5) / textureSize, (y + .5) / textureSize);
    const index = (y * textureSize + x) * 4;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = tone;
    pixels[index + 3] = 255;
  }
  return pixels;
}

/** Linear roughness multipliers; the original PBR material keeps its own base value. */
export const roughnessRanges: Record<TextureKind, readonly [number, number]> = {
  asphalt: [.72, .99], dirt: [.86, 1], grass: [.87, 1], stone: [.68, .99],
  concrete: [.72, .99], paint: [.48, .96], metal: [.42, .94], rubber: [.80, 1],
  foliage: [.78, .99],
};

export function sampleRoughness(kind: TextureKind, u: number, v: number, albedo=sampleTexture(kind,u,v)) {
  const seed = textureKinds.indexOf(kind) * 13 + 19;
  // Dark pores, cracks and stains tend to be rougher than polished surface grains.
  const tone = THREE.MathUtils.clamp((albedo / 255 - .68) / .32, 0, 1);
  const patches = fractal(u, v, seed + 31);
  const grain = kind === 'metal' ? noise(u, v, 8, 96, seed + 9) : noise(u, v, 48, 48, seed + 32);
  const variation = THREE.MathUtils.clamp((1 - tone) * .52 + patches * .30 + grain * .18, 0, 1);
  const [low, high] = roughnessRanges[kind];
  return Math.round(THREE.MathUtils.lerp(low, high, variation) * 255);
}

/** Three r162 reads roughness from the green channel; RGB copies ease inspection. */
export function roughnessPixels(kind: TextureKind,albedo?:Uint8Array) {
  const pixels = new Uint8Array(textureSize * textureSize * 4);
  for (let y = 0; y < textureSize; y++) for (let x = 0; x < textureSize; x++) {
    const value = sampleRoughness(kind, (x + .5) / textureSize, (y + .5) / textureSize,albedo?.[(y*textureSize+x)*4]);
    const i = (y * textureSize + x) * 4;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
    pixels[i + 3] = 255;
  }
  return pixels;
}

/** Relative height in UV units. Paint stays smooth; mineral/tyre surfaces have more relief. */
export const normalRelief: Record<TextureKind, number> = {
  asphalt: .011, dirt: .020, grass: .009, stone: .021, concrete: .012,
  paint: .004, metal: .007, rubber: .022, foliage: .014,
};

export function sampleNormalHeight(kind: TextureKind, u: number, v: number, albedo=sampleTexture(kind,u,v)) {
  const seed = textureKinds.indexOf(kind) * 13 + 19;
  // Match the albedo microstructure: dark cracks and pores sit below the raised grains.
  const tone = THREE.MathUtils.clamp((albedo / 255 - .65) / .35, 0, 1);
  const grain = noise(u, v, 48, 48, seed + 54);
  if (kind === 'rubber') {
    const tread = Math.abs(Math.sin(Math.PI * 2 * (u * 16 + v * 8)));
    return tone * .55 + THREE.MathUtils.smoothstep(tread, .28, .82) * .35 + grain * .10;
  }
  if (kind === 'metal') return tone * .60 + noise(u, v, 8, 96, seed + 9) * .40;
  return tone * .72 + grain * .28;
}

/** Wrapped central differences preserve continuity at the edges of a repeated tile.
 * RGB encodes the unit tangent-space normal (OpenGL +Y convention), never surface colour.
 */
export function normalPixels(kind: TextureKind,albedo?:Uint8Array) {
  const size = textureSize;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    heights[y * size + x] = sampleNormalHeight(kind, (x + .5) / size, (y + .5) / size,albedo?.[(y*size+x)*4]);
  }
  const pixels = new Uint8Array(size * size * 4);
  const height = (x: number, y: number) => heights[wrap(y, size) * size + wrap(x, size)];
  const slope = normalRelief[kind] * size * .5;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (height(x - 1, y) - height(x + 1, y)) * slope;
    const ny = (height(x, y - 1) - height(x, y + 1)) * slope;
    const inverseLength = 1 / Math.hypot(nx, ny, 1);
    const i = (y * size + x) * 4;
    pixels[i] = Math.round((nx * inverseLength * .5 + .5) * 255);
    pixels[i + 1] = Math.round((ny * inverseLength * .5 + .5) * 255);
    pixels[i + 2] = Math.round((inverseLength * .5 + .5) * 255);
    pixels[i + 3] = 255;
  }
  return pixels;
}

/** Low-amplitude, seamless capillary ripples, independent of the dry road normals. */
export const waterMapSize = 64;
function waterHeight(u: number, v: number) {
  const phase = noise(u, v, 3, 3, 517);
  return .47 * Math.sin(Math.PI * 2 * (u * 4 + v * 3 + phase * .22))
    + .30 * Math.sin(Math.PI * 2 * (u * -3 + v * 7 - phase * .18))
    + .16 * (noise(u, v, 15, 15, 523) * 2 - 1);
}
export function waterMapPixels() {
  const normal = new Uint8Array(waterMapSize * waterMapSize * 4);
  const roughness = new Uint8Array(normal.length);
  const step = 1 / waterMapSize;
  for(let y=0;y<waterMapSize;y++)for(let x=0;x<waterMapSize;x++){
    const u=(x+.5)*step,v=(y+.5)*step;
    const nx=(waterHeight(u-step,v)-waterHeight(u+step,v))*.0038/(2*step);
    const ny=(waterHeight(u,v-step)-waterHeight(u,v+step))*.0038/(2*step);
    const inverse=1/Math.hypot(nx,ny,1), i=(y*waterMapSize+x)*4;
    normal[i]=Math.round((nx*inverse*.5+.5)*255);
    normal[i+1]=Math.round((ny*inverse*.5+.5)*255);
    normal[i+2]=Math.round((inverse*.5+.5)*255);normal[i+3]=255;
    const value=Math.round(255*(.65+.35*noise(u,v,8,8,529)));
    roughness[i]=roughness[i+1]=roughness[i+2]=value;roughness[i+3]=255;
  }
  return {normal,roughness};
}

function createWaterMaps() {
  const normal=bakedPixels('base','water-normal',waterMapSize*waterMapSize*4),roughness=bakedPixels('base','water-roughness',waterMapSize*waterMapSize*4);
  const pixels=normal&&roughness?{normal,roughness}:waterMapPixels();
  function make(data: Uint8Array<ArrayBuffer>, name:string){
    const t=new THREE.DataTexture(data,waterMapSize,waterMapSize,THREE.RGBAFormat,THREE.UnsignedByteType);
    t.name=name;t.colorSpace=THREE.NoColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  return {normal:make(pixels.normal,'Procedural / water ripple normals'),roughness:make(pixels.roughness,'Procedural / water roughness')};
}


export function haloPixels(){
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
    const alpha = Math.max(0, 1 - radius) ** 2.2;
    const index = (y * size + x) * 4;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
    pixels[index + 3] = Math.round(alpha * 255);
  }
  return pixels;
}

// CPU atlas pixels are deterministic and reused across scenes; GPU ownership stays local.
let packedSurfacePixels:ReturnType<typeof packSurfaceAtlas>|undefined;
export function* prepareBaseTextures(){
 if(packedSurfacePixels)return;
 packedSurfacePixels=bakedSurfaceAtlas('base');if(packedSurfacePixels)return;
 const tiles=[];
 for(const kind of textureKinds){yield 'A preparar materiais';const tile=bakedSurfaceTile('base',kind,textureSize);if(tile){tiles.push(tile);continue;}const color=texturePixels(kind);yield 'A preparar materiais';const roughness=roughnessPixels(kind,color);yield 'A preparar materiais';const normal=normalPixels(kind,color);tiles.push({color,roughness,normal});}
 packedSurfacePixels??=yield* packSurfaceAtlasSteps(tiles);
}
export function createProceduralTextures(usePackedAtlas=false) {
  let atlas:SurfaceAtlas|undefined;
  const cache = new Map<TextureKind, THREE.DataTexture>();
  const roughnessCache = new Map<TextureKind, THREE.DataTexture>();
  const normalCache = new Map<TextureKind, THREE.DataTexture>();
  let glow: THREE.DataTexture | undefined;
  let water: ReturnType<typeof createWaterMaps> | undefined;
  let enableGlow = true;
  return {
    getSurfaceAtlas(){
      if(!usePackedAtlas)return undefined;
      if(!atlas){
        packedSurfacePixels??=bakedSurfaceAtlas('base')??packSurfaceAtlas(textureKinds.map(kind=>{const baked=bakedSurfaceTile('base',kind,textureSize);if(baked)return baked;const color=texturePixels(kind);return {color,roughness:roughnessPixels(kind,color),normal:normalPixels(kind,color)};}));
        atlas=createSurfaceAtlas(packedSurfacePixels);
      }
      return atlas;
    },
    getWaterMaps() { return water ??= createWaterMaps(); },
    getGlow() {
      if (!glow) {
        const size=64,pixels=bakedPixels('base','halo',size*size*4)??haloPixels();
        glow = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
        glow.name = 'Procedural / halo'; glow.colorSpace = THREE.SRGBColorSpace;
        glow.magFilter = glow.minFilter = THREE.LinearFilter; glow.needsUpdate = true;
      }
      return glow;
    },
    glowsEnabled: () => enableGlow,
    setGlowEnabled(enabled: boolean) { enableGlow = enabled; },
    get(kind: TextureKind) {
      let texture = cache.get(kind);
      if (!texture) {
        texture = new THREE.DataTexture(bakedPixels('base',kind+'-color',textureSize*textureSize*4)??texturePixels(kind), textureSize, textureSize, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.name = 'Procedural / ' + kind;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = kind === 'asphalt' || kind === 'grass' || kind === 'dirt' ? 4 : 1;
        texture.needsUpdate = true;
        cache.set(kind, texture);
      }
      return texture;
    },
    getRoughness(kind: TextureKind) {
      let texture = roughnessCache.get(kind);
      if (!texture) {
        texture = new THREE.DataTexture(bakedPixels('base',kind+'-roughness',textureSize*textureSize*4)??roughnessPixels(kind), textureSize, textureSize, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.name = 'Procedural roughness / ' + kind;
        texture.colorSpace = THREE.NoColorSpace; // scalar data, not sRGB colour
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = kind === 'asphalt' || kind === 'grass' || kind === 'dirt' ? 4 : 1;
        texture.needsUpdate = true;
        roughnessCache.set(kind, texture);
      }
      return texture;
    },
    getNormal(kind: TextureKind) {
      let texture = normalCache.get(kind);
      if (!texture) {
        texture = new THREE.DataTexture(bakedPixels('base',kind+'-normal',textureSize*textureSize*4)??normalPixels(kind), textureSize, textureSize, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.name = 'Procedural normal / ' + kind;
        texture.colorSpace = THREE.NoColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = kind === 'asphalt' || kind === 'grass' || kind === 'dirt' ? 4 : 1;
        texture.needsUpdate = true;
        normalCache.set(kind, texture);
      }
      return texture;
    },
    dispose() {
      atlas?.dispose();atlas=undefined;
      normalCache.forEach(texture => texture.dispose()); normalCache.clear();
      roughnessCache.forEach(texture => texture.dispose()); roughnessCache.clear();
      cache.forEach(texture => texture.dispose());
      cache.clear();
      water?.normal.dispose(); water?.roughness.dispose(); water = undefined;
      glow?.dispose(); glow = undefined;
    },
  };
}

export type ProceduralTextures = ReturnType<typeof createProceduralTextures>;

/** UVs measured in metres: separate geometry and surface detail, no displacement. */
export function projectUV(geometry: THREE.BufferGeometry, tileSize: number, projection: 'ground' | 'box' = 'box') {
  const points = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const uv = new Float32Array(points.count * 2);
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i); const y = points.getY(i); const z = points.getZ(i);
    const nx = Math.abs(normals?.getX(i) ?? 0);
    const ny = Math.abs(normals?.getY(i) ?? 1);
    const nz = Math.abs(normals?.getZ(i) ?? 0);
    if (projection === 'ground') {
      // Slight, continuous UV distortion breaks obvious tiled grids across large surfaces.
      uv[i * 2] = x / tileSize + .22 * Math.sin(z * .19 + x * .037);
      uv[i * 2 + 1] = z / tileSize + .22 * Math.sin(x * .17 - z * .041);
    } else if (ny >= nx && ny >= nz) {
      uv[i * 2] = x / tileSize; uv[i * 2 + 1] = z / tileSize;
    } else if (nx >= nz) {
      uv[i * 2] = z / tileSize; uv[i * 2 + 1] = y / tileSize;
    } else {
      uv[i * 2] = x / tileSize; uv[i * 2 + 1] = y / tileSize;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function applySurfaceMaps(material: THREE.MeshStandardMaterial, textures: ProceduralTextures, kind: TextureKind) {
  const atlas=textures.getSurfaceAtlas();
  if(atlas)bindSurfaceAtlas(material,atlas,textureKinds.indexOf(kind));
  else {
    material.map = textures.get(kind);
    material.roughnessMap = textures.getRoughness(kind);
    material.normalMap = textures.getNormal(kind);
  }
  material.normalMapType = THREE.TangentSpaceNormalMap;
  material.needsUpdate = true;
}

export function textureMesh(mesh: THREE.Mesh, textures: ProceduralTextures, kind: TextureKind, size: number, projection: 'ground' | 'box' = 'box') {
  projectUV(mesh.geometry, size, projection);
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(material instanceof THREE.MeshStandardMaterial)) continue;
    applySurfaceMaps(material, textures, kind);
  }
}

/** Vehicle materials are identified explicitly; glass and lights remain smooth. */
export function textureVehicle(root: THREE.Object3D, textures: ProceduralTextures) {
  const types: Record<string, TextureKind> = { paint: 'paint', trim: 'rubber', rubber: 'rubber', metal: 'metal', carbon: 'rubber', plush:'foliage','plush-light':'foliage','plush-stitch':'rubber','wagon-wood':'paint' };
  const processed = new Set<THREE.BufferGeometry>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return;
    const kind = types[object.material.name];
    if (!kind || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    if (!processed.has(object.geometry)) {
      projectUV(object.geometry, object.material.name.startsWith('plush') ? .18 : kind === 'paint' ? .95 : kind === 'metal' ? .3 : .5);
      processed.add(object.geometry);
    }
    applySurfaceMaps(object.material, textures, kind);
  });
}
