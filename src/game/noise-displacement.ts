import * as THREE from 'three';
import { PaintedMesh } from './visual-theme';

type Point = [number, number, number];

function lattice(x: number, y: number, z: number, seed: number) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + Math.imul(seed, 1597334677)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

const fade = (t: number) => t * t * (3 - 2 * t);

/** Coherent, seeded value noise: neighbouring vertices move together rather than jittering independently. */
export function valueNoise(x: number, y: number, z: number, seed: number) {
  const i = Math.floor(x); const j = Math.floor(y); const k = Math.floor(z);
  const a = fade(x - i); const b = fade(y - j); const c = fade(z - k);
  // Terrain samples are two-dimensional (y=0). The unused height
  // layer contributed zero, but still cost four hashes and a closure per octave.
  if(b===0)return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(lattice(i,j,k,seed),lattice(i+1,j,k,seed),a),
    THREE.MathUtils.lerp(lattice(i,j,k+1,seed),lattice(i+1,j,k+1,seed),a),c);
  const layer = (dz: number) => THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(lattice(i, j, k + dz, seed), lattice(i + 1, j, k + dz, seed), a),
    THREE.MathUtils.lerp(lattice(i, j + 1, k + dz, seed), lattice(i + 1, j + 1, k + dz, seed), a), b,
  );
  return THREE.MathUtils.lerp(layer(0), layer(1), c);
}

export function displacementNoise(x: number, y: number, z: number, seed: number) {
  // Weighted octaves combine broad geological shapes with small irregular details.
  return (valueNoise(x, y, z, seed) * .55
    + valueNoise(x * 2, y * 2, z * 2, seed + 1) * .30
    + valueNoise(x * 4, y * 4, z * 4, seed + 2) * .15) * 2 - 1;
}

export const mountainDetail = { sectors: 20, rings: 6, frequency: .085, amplitude: .32 } as const;

export function mountainHeight(t: number, x: number, z: number, height: number, seed: number) {
  const fraction = THREE.MathUtils.clamp(t, 0, 1);
  // Pin the peak and ground ring, so displacement cannot introduce gaps at the base.
  if (fraction === 0) return height;
  if (fraction === 1) return 0;
  const envelope = Math.sin(Math.PI * fraction);
  const slope = Math.pow(1 - fraction, 1.16);
  const broad = displacementNoise(x * mountainDetail.frequency, 0, z * mountainDetail.frequency, seed);
  const ridge = 1 - Math.abs(valueNoise(x * .16, 2, z * .16, seed + 12) * 2 - 1);
  return height * Math.max(0, slope + envelope * (broad * mountainDetail.amplitude + (ridge - .5) * .12));
}

export function mountainRings(x: number, z: number, radius: number, height: number, seed: number) {
  const { sectors, rings } = mountainDetail;
  const rotation = valueNoise(x, 1, z, seed) * Math.PI * 2;
  const peakX = (valueNoise(x, 2, z, seed + 1) - .5) * radius * .36;
  const peakZ = (valueNoise(x, 3, z, seed + 2) - .5) * radius * .36;
  const peak: Point = [x + peakX, height, z + peakZ];
  const points: Point[][] = [];
  for (let ring = 1; ring <= rings; ring++) {
    const t = ring / rings;
    const row: Point[] = [];
    for (let sector = 0; sector < sectors; sector++) {
      const angle = rotation + sector * Math.PI * 2 / sectors;
      const dx = Math.cos(angle); const dz = Math.sin(angle);
      const outline = .82 + valueNoise(dx * 2, 0, dz * 2, seed) * .18;
      // Convex interpolation keeps the whole footprint within its original radius.
      const px = x + peakX * (1 - t) + dx * radius * outline * t;
      const pz = z + peakZ * (1 - t) + dz * radius * outline * t;
      row.push([px, mountainHeight(t, px, pz, height, seed) + .003, pz]);
    }
    points.push(row);
  }
  return { peak, points };
}

/** Tessellated radial heightfield with real vertex displacement, still one static landscape mesh. */
export function addDisplacedMountain(builder: PaintedMesh, x: number, z: number, radius: number, height: number, seed: number) {
  const { peak, points } = mountainRings(x, z, radius, height, seed);
  const meadow = new THREE.Color('#8a9267');
  const granite = new THREE.Color('#6e827d');
  const top = new THREE.Color('#a5ae9e');
  const face = (a: Point, b: Point, c: Point) => {
    const elevation = (a[1] + b[1] + c[1]) / (3 * height);
    const variation = displacementNoise((a[0] + b[0] + c[0]) * .04, 0, (a[2] + b[2] + c[2]) * .04, seed + 20);
    const color = meadow.clone().lerp(granite, THREE.MathUtils.smoothstep(elevation + variation * .17, .15, .55));
    color.lerp(top, THREE.MathUtils.smoothstep(elevation, .62, 1) * .55).multiplyScalar(1 + variation * .13);
    builder.triangle(a, b, c, color);
  };
  for (let i = 0; i < mountainDetail.sectors; i++) {
    const j = (i + 1) % mountainDetail.sectors;
    face(peak, points[0][j], points[0][i]);
    for (let row = 0; row < points.length - 1; row++) {
      face(points[row][i], points[row][j], points[row + 1][i]);
      face(points[row][j], points[row + 1][j], points[row + 1][i]);
    }
  }
}

/** Displace shared rock/brush vertices radially; coincident vertices receive exactly the same offset. */
export function displaceBrush(geometry: THREE.BufferGeometry, amplitude = .21, seed = 907) {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i); const y = position.getY(i); const z = position.getZ(i);
    const scale = 1 + amplitude * displacementNoise(x * 2.8, y * 2.8, z * 2.8, seed);
    position.setXYZ(i, x * scale, y * scale, z * scale);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

