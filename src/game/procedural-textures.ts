import * as THREE from 'three';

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
  const value = (dx: number, dy: number) => hash(wrap(ix + dx, cellsX), wrap(iy + dy, cellsY), seed);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(value(0, 0), value(1, 0), a),
    THREE.MathUtils.lerp(value(0, 1), value(1, 1), a), b);
}

function fractal(u: number, v: number, seed: number) {
  return noise(u, v, 4, 4, seed) * .46 + noise(u, v, 8, 8, seed + 1) * .29
    + noise(u, v, 16, 16, seed + 2) * .16 + noise(u, v, 32, 32, seed + 3) * .09;
}

/** Distance to a Voronoi-cell edge, used for cracks and mineral veins. */
function cellEdge(u: number, v: number, cells: number, seed: number) {
  const x = wrap(u, 1) * cells; const y = wrap(v, 1) * cells;
  const ix = Math.floor(x); const iy = Math.floor(y);
  let nearest = Infinity; let second = Infinity;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = ix + dx; const cy = iy + dy;
    const px = cx + hash(wrap(cx, cells), wrap(cy, cells), seed);
    const py = cy + hash(wrap(cx, cells), wrap(cy, cells), seed + 1);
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

export function createProceduralTextures() {
  const cache = new Map<TextureKind, THREE.DataTexture>();
  let glow: THREE.DataTexture | undefined;
  let enableGlow = true;
  return {
    getGlow() {
      if (!glow) {
        const size = 64;
        const pixels = new Uint8Array(size * size * 4);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const radius = Math.hypot((x + .5) / size * 2 - 1, (y + .5) / size * 2 - 1);
          const alpha = Math.max(0, 1 - radius) ** 2.2;
          const index = (y * size + x) * 4;
          pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
          pixels[index + 3] = Math.round(alpha * 255);
        }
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
        texture = new THREE.DataTexture(texturePixels(kind), textureSize, textureSize, THREE.RGBAFormat, THREE.UnsignedByteType);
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
    dispose() {
      cache.forEach(texture => texture.dispose());
      cache.clear();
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

export function textureMesh(mesh: THREE.Mesh, textures: ProceduralTextures, kind: TextureKind, size: number, projection: 'ground' | 'box' = 'box') {
  projectUV(mesh.geometry, size, projection);
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(material instanceof THREE.MeshStandardMaterial)) continue;
    material.map = textures.get(kind);
    material.needsUpdate = true;
  }
}

/** Vehicle materials are identified explicitly; glass and lights remain smooth. */
export function textureVehicle(root: THREE.Object3D, textures: ProceduralTextures) {
  const types: Record<string, TextureKind> = { paint: 'paint', trim: 'rubber', rubber: 'rubber', metal: 'metal', carbon: 'rubber' };
  const processed = new Set<THREE.BufferGeometry>();
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return;
    const kind = types[object.material.name];
    if (!kind || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    if (!processed.has(object.geometry)) {
      projectUV(object.geometry, kind === 'paint' ? .95 : kind === 'metal' ? .3 : .5);
      processed.add(object.geometry);
    }
    object.material.map = textures.get(kind);
    object.material.needsUpdate = true;
  });
}
