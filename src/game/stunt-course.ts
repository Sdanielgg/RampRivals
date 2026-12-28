// Renderer-independent 3-lap map. The same layout can later be used by the online server.
export type StuntPoint = { x: number; z: number; dx: number; dz: number; nx: number; nz: number };
export const stuntCourse = { id: 'stunt', name: 'Rota dos Cumes', width: 20, laps: 3, countdown: 3, recoveryPenalty: 5 } as const;
const west = 450, east = 850, north = -220, south = 220, radius = 70;
const straightNS = south - north - 2 * radius;
const straightEW = east - west - 2 * radius;
const quarter = Math.PI * radius / 2;
const segments = [straightNS, quarter, straightEW, quarter, straightNS, quarter, straightEW, quarter];
const starts = [0];
for (const length of segments) starts.push(starts[starts.length - 1] + length);
export const stuntLength = starts[8];
const finish = 18;

function wrapDistance(distance: number) { return ((distance % stuntLength) + stuntLength) % stuntLength; }
export function stuntPointAt(distance: number): StuntPoint {
  const s = wrapDistance(distance);
  const segment = segments.findIndex((length, i) => s < starts[i] + length);
  const local = s - starts[segment];
  let x = 0, z = 0, dx = 0, dz = 0;
  if (segment === 0) { x = west; z = south - radius - local; dz = -1; }
  else if (segment === 2) { x = west + radius + local; z = north; dx = 1; }
  else if (segment === 4) { x = east; z = north + radius + local; dz = 1; }
  else if (segment === 6) { x = east - radius - local; z = south; dx = -1; }
  else {
    const centers = [[west + radius, north + radius], [east - radius, north + radius], [east - radius, south - radius], [west + radius, south - radius]];
    const corner = (segment - 1) / 2;
    const angle = Math.PI + corner * Math.PI / 2 + local / radius;
    const [cx, cz] = centers[corner];
    x = cx + Math.cos(angle) * radius; z = cz + Math.sin(angle) * radius;
    dx = -Math.sin(angle); dz = Math.cos(angle);
  }
  return { x, z, dx, dz, nx: -dz, nz: dx };
}
export const stuntSamples = Array.from({ length: Math.ceil(stuntLength / 2) }, (_, i) => stuntPointAt(i * stuntLength / Math.ceil(stuntLength / 2)));
export const stuntRoadSamples = Array.from({ length: Math.ceil(stuntLength) }, (_, i) => stuntPointAt(i * stuntLength / Math.ceil(stuntLength)));

export type Feature = { type: 'jump' | 'hill'; name: string; distance: number; approach: number; descent: number; height: number; origin: StuntPoint };
function feature(type: Feature['type'], name: string, segment: number, along: number, approach: number, descent: number, height: number): Feature {
  const distance = starts[segment] + along;
  return { type, name, distance, approach, descent, height, origin: stuntPointAt(distance) };
}
// Long straights let slower cars build speed; no large launch sits on a bend.
export const stuntFeatures = [
  feature('jump', 'Salto do pinhal', 0, 68, 29, 48, 6.5),
  feature('jump', 'Salto panorâmico', 0, 182, 32, 50, 7.2),
  feature('hill', 'Monte norte', 2, 12, 19, 19, 3.2),
  feature('jump', 'Grande salto norte', 2, 76, 35, 52, 8.5),
  feature('jump', 'Salto da pedreira', 4, 56, 30, 48, 6.8),
  feature('jump', 'Salto do vale', 4, 176, 33, 50, 7.8),
  feature('jump', 'Salto da crista', 6, 74, 34, 52, 8.1),
  feature('hill', 'Monte da meta', 6, 183, 20, 20, 3.5),
];
export const stuntJumps = stuntFeatures.filter(f => f.type === 'jump');
const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

// Physical tabletop ramps: increasing launch slope, a short descending face then a long clear landing.
export function featureHeight(feature: Feature, along: number) {
  if (along <= 0 || along >= feature.approach + feature.descent) return 0;
  if (feature.type === 'hill') return feature.height * Math.sin(Math.PI * along / (feature.approach + feature.descent)) ** 2;
  if (along <= feature.approach) {
    const t = along / feature.approach;
    return feature.height * (.20 * t + .80 * t * t);
  }
  return feature.height * (1 - smooth((along - feature.approach) / feature.descent));
}
export function rawStuntHeight(x: number, z: number) {
  let height = 0;
  for (const f of stuntFeatures) {
    const px = x - f.origin.x, pz = z - f.origin.z;
    const along = px * f.origin.dx + pz * f.origin.dz;
    const lateral = Math.abs(px * f.origin.nx + pz * f.origin.nz);
    if (lateral >= 16) continue;
    height = Math.max(height, featureHeight(f, along) * (1 - smooth((lateral - 10.5) / 5.5)));
  }
  return height;
}

export const stuntTileSize = 16;
// Avoid putting the straight centre lines exactly on a Cannon grid edge.
const tileOffset = .375;
const floorTile = (x: number) => Math.floor((x-tileOffset)/stuntTileSize)*stuntTileSize+tileOffset;
const ceilTile = (z: number) => Math.ceil((z-tileOffset)/stuntTileSize)*stuntTileSize+tileOffset;
export type StuntTerrainTile = { x: number; z: number; heights: number[][] };
const tiles = new Map<string, StuntTerrainTile>();
const key = (x: number, z: number) => x + ':' + z;
for (const f of stuntFeatures) {
  const end = { x: f.origin.x + f.origin.dx * (f.approach + f.descent), z: f.origin.z + f.origin.dz * (f.approach + f.descent) };
  const extentX = Math.abs(f.origin.nx) * 16;
  const extentZ = Math.abs(f.origin.nz) * 16;
  const minX = floorTile(Math.min(f.origin.x, end.x) - extentX);
  const maxX = ceilTile(Math.max(f.origin.x, end.x) + extentX);
  const minZ = floorTile(Math.min(f.origin.z, end.z) - extentZ);
  const maxZ = ceilTile(Math.max(f.origin.z, end.z) + extentZ);
  for (let x = minX; x < maxX; x += stuntTileSize) for (let z = maxZ; z > minZ; z -= stuntTileSize) {
    if (tiles.has(key(x, z))) continue;
    const heights = Array.from({ length: stuntTileSize + 1 }, (_, i) =>
      Array.from({ length: stuntTileSize + 1 }, (_, j) => rawStuntHeight(x + i, z - j)));
    if (heights.some(column => column.some(h => h > 0))) tiles.set(key(x, z), { x, z, heights });
  }
}
export const stuntTerrains = [...tiles.values()];
/** Exact Cannon heightfield triangle interpolation shared by collision, wheel fit, camera and meshes. */
export function stuntHeightAt(x: number, z: number) {
  const tile = tiles.get(key(floorTile(x), ceilTile(z)));
  if (!tile) return 0;
  const gx = x - tile.x, gz = tile.z - z;
  const i = Math.min(stuntTileSize - 1, Math.floor(gx)), j = Math.min(stuntTileSize - 1, Math.floor(gz));
  const u = gx - i, v = gz - j;
  const a = tile.heights[i][j], b = tile.heights[i+1][j], c = tile.heights[i][j+1], d = tile.heights[i+1][j+1];
  return u + v <= 1 ? a + (b-a)*u + (c-a)*v : d + (c-d)*(1-u) + (b-d)*(1-v);
}
export function stuntSpawnFor(slot = 0) {
  const p = stuntPointAt(6 - Math.floor(slot / 2) * 7);
  const lane = slot % 2 === 0 ? -2.6 : 2.6;
  return { x: p.x + p.nx * lane, z: p.z + p.nz * lane, y: 1.5, yaw: Math.atan2(-p.dx,-p.dz) };
}
export const stuntSpawn = stuntSpawnFor(0);
const checkpoints: [number, string][] = [
  [45,'Reta do pinhal'], [154,'Aterragem 1'], [275,'Aterragem 2'], [starts[1]+quarter/2,'Curva norte'],
  [starts[2]+48,'Monte norte'], [starts[2]+170,'Aterragem 3'], [starts[2]+245,'Travagem'],
  [starts[3]+quarter/2,'Curva nascente'], [starts[4]+30,'Reta da pedreira'], [starts[4]+155,'Aterragem 4'],
  [starts[4]+275,'Aterragem 5'], [starts[5]+quarter/2,'Curva sul'], [starts[6]+48,'Reta da crista'],
  [starts[6]+165,'Aterragem 6'], [starts[6]+245,'Monte da meta'], [starts[7]+quarter/2,'Última curva'],
  [stuntLength+finish,'Meta'],
];
export const stuntGates = checkpoints.map(([distance, name]) => ({ ...stuntPointAt(distance), name, halfWidth: 10, distance }));

export const stuntRails = Array.from({ length: Math.ceil(stuntLength / 5) }, (_, i) => {
  const distance = i * stuntLength / Math.ceil(stuntLength / 5);
  const a = stuntPointAt(distance), b = stuntPointAt(distance + stuntLength / Math.ceil(stuntLength / 5));
  // Clear launch/landing shoulders; low markings and flags still guide the route.
  if (stuntFeatures.some(f => distance > f.distance - 5 && distance < f.distance + f.approach + f.descent + 10)) return [];
  return [-1, 1].map(side => {
    const ax = a.x+a.nx*11.1*side, az = a.z+a.nz*11.1*side, bx = b.x+b.nx*11.1*side, bz = b.z+b.nz*11.1*side;
    return { x:(ax+bx)/2,z:(az+bz)/2,yaw:Math.atan2(bx-ax,bz-az),length:Math.hypot(bx-ax,bz-az)+.05,side };
  });
}).flat();
export function clearOfStuntRoute(x: number, z: number, margin: number) {
  return stuntSamples.every(p => Math.hypot(x - p.x, z - p.z) > margin);
}
export const stuntBakeBounds = { minX: 310, maxX: 1050, minZ: -370, maxZ: 430 } as const;
