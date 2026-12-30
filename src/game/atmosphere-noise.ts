import * as THREE from 'three';
import { bakedPixels } from './prebaked-textures';
import { periodicNoise, fractalNoise } from './procedural-textures';

export const atmosphereSettings = { size: 128, windX: .0025, windY: -.0012 } as const;

export function atmosphericSample(u: number, v: number) {
  // Broad cloud shapes with finer edge detail, plus independent ground-mist density.
  const cloud = fractalNoise(u, v, 173);
  const detail = periodicNoise(u, v, 12, 12, 219);
  const mist = fractalNoise(u, v, 401);
  return [cloud * .82 + detail * .18, mist, detail] as const;
}

export function atmospherePixels() {
  const size = atmosphereSettings.size;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sample = atmosphericSample((x + .5) / size, (y + .5) / size);
    const i = (y * size + x) * 4;
    for (let channel = 0; channel < 3; channel++) pixels[i + channel] = Math.round(sample[channel] * 255);
    pixels[i + 3] = 255;
  }
  return pixels;
}

/** One periodic fBm field shared by sky clouds and volumetric mist, with slow wind.
 * Generated once; animation only changes two uniform values, never the texture pixels.
 */
let cachedAtmospherePixels:ReturnType<typeof atmospherePixels>|undefined;
export function createAtmosphereNoise() {
  const size = atmosphereSettings.size;
  const map = new THREE.DataTexture(cachedAtmospherePixels??=bakedPixels('base','atmosphere',size*size*4)??atmospherePixels(), size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.name = 'Atmosphere / procedural fBm';
  map.colorSpace = THREE.NoColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false; map.needsUpdate = true;
  const wind = new THREE.Vector2();
  return {
    map, wind,
    advance(dt: number) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      wind.x = THREE.MathUtils.euclideanModulo(wind.x + Math.min(dt, .1) * atmosphereSettings.windX, 1);
      wind.y = THREE.MathUtils.euclideanModulo(wind.y + Math.min(dt, .1) * atmosphereSettings.windY, 1);
    },
    dispose() { map.dispose(); },
  };
}

export type AtmosphereNoise = ReturnType<typeof createAtmosphereNoise>;
