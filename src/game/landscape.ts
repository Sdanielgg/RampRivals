import * as THREE from 'three';
import { raceSamples } from './race-track';
import { challengeSamples } from './challenge-course';
import { terrainHeightAt, trail } from './terrain';
import { PaintedMesh, RallyLook, seededRandom } from './visual-theme';
import { textureMesh, type ProceduralTextures } from './procedural-textures';
import { createInstancedBatch, type StaticInstance } from './gpu-instancing';
import { addDisplacedMountain, displaceBrush } from './noise-displacement';

type Point = [number, number, number];
type Location = { x: number; z: number };
const routes = [...raceSamples, ...challengeSamples];

function distanceToRoute(x: number, z: number) {
  let distance = Infinity;
  for (const point of routes) distance = Math.min(distance, (x - point.x) ** 2 + (z - point.z) ** 2);
  return Math.sqrt(distance);
}

/** Leave the road, driving pad, access lane and trail completely clear. */
export function clearOfRoutes(x: number, z: number, margin: number) {
  if (distanceToRoute(x, z) < margin + 9) return false;
  if (Math.abs(x) < 23 + margin && Math.abs(z) < 23 + margin) return false;
  if (x > 20 - margin && x < 67 + margin && Math.abs(z - 15) < 6 + margin) return false;
  return !(x > trail.x - margin && x < trail.x + trail.columns + margin
    && z < trail.z + margin && z > trail.z - trail.rows - margin);
}

function groundColour(x: number, z: number, random: () => number) {
  const pattern = (Math.sin(x * .042 + Math.cos(z * .031)) + Math.cos(z * .032 - x * .013)) * .25 + .5;
  return new THREE.Color('#637b57').lerp(new THREE.Color('#9e9b69'), pattern * .85)
    .multiplyScalar(.91 + random() * .16);
}

/** Planar ground matches Cannon's flat area; the four outer strips never overlap the mosaic. */
function createGround(boundary: number) {
  const random = seededRandom(2627);
  const builder = new PaintedMesh();
  const cell = 12;
  const cols = 48;
  const rows = 44;
  const grid: Point[][] = Array.from({ length: cols + 1 }, (_, x) =>
    Array.from({ length: rows + 1 }, (_, z): Point => [
      -336 + x * cell + (x && x < cols ? (random() - .5) * 5 : 0),
      0,
      -264 + z * cell + (z && z < rows ? (random() - .5) * 5 : 0),
    ]));
  for (let x = 0; x < cols; x++) for (let z = 0; z < rows; z++) {
    const a = grid[x][z]; const b = grid[x + 1][z]; const c = grid[x][z + 1]; const d = grid[x + 1][z + 1];
    const colour = groundColour(a[0], a[2], random);
    builder.triangle(a, c, b, colour);
    builder.triangle(b, c, d, colour.clone().multiplyScalar(.96 + random() * .07));
  }
  const x0 = -336; const x1 = x0 + cols * cell;
  const z0 = -264; const z1 = z0 + rows * cell;
  function strip(left: number, right: number, near: number, far: number) {
    builder.triangle([left, 0, near], [left, 0, far], [right, 0, near], RallyLook.ground);
    builder.triangle([right, 0, near], [left, 0, far], [right, 0, far], RallyLook.ground);
  }
  strip(-boundary, x0, -boundary, boundary);
  strip(x1, boundary, -boundary, boundary);
  strip(x0, x1, -boundary, z0);
  strip(x0, x1, z1, boundary);
  const mesh = builder.mesh('Mosaico de terreno procedural');
  mesh.renderOrder = -10;
  // Native GL may have a 16-bit depth buffer: keep the flat base behind its road overlays.
  mesh.material.polygonOffset = true;
  mesh.material.polygonOffsetFactor = 1;
  mesh.material.polygonOffsetUnits = 5;
  return mesh;
}

function createHorizon() {
  const random = seededRandom(7601);
  const builder = new PaintedMesh();
  // Local valleys and the distant perimeter stay outside the actual course.
  const ranges = [
    [-270, -145], [-279, -75], [-276, 10], [-274, 85], [-268, 155],
    [-235, -245], [-155, -242], [-72, -247], [10, -238], [85, -244], [160, -239],
    [238, -155], [247, -76], [248, 2], [246, 85], [238, 155],
    [-240, 240], [-155, 244], [-70, 235], [12, 226], [90, 233], [175, 227],
    [14, -132], [48, -158], [100, -154], [170, -145],
    [-150, -68], [-143, 30], [-142, 84], [20, 107], [49, 134],
  ];
  for (const [x, z] of ranges) {
    const radius = 19 + random() * 12;
    if (!clearOfRoutes(x, z, radius + 3)) continue;
    addDisplacedMountain(builder, x, z, radius, 10 + random() * 19, Math.floor(random() * 100000));
  }
  return builder.mesh('Serra facetada');
}

function createVegetation(instanced: boolean) {
  const random = seededRandom(821);
  const trunks: StaticInstance[] = []; const crowns: StaticInstance[] = []; const shrubs: StaticInstance[] = [];
  const cone = new THREE.ConeGeometry(1, 1, 7);
  const trunk = new THREE.CylinderGeometry(.8, 1, 1, 5);
  const brush = displaceBrush(new THREE.IcosahedronGeometry(1, 0));
  const treeCentres: Location[] = [];
  for (let x = -258; x <= 232; x += 8) for (let z = -222; z <= 222; z += 8) {
    const px = x + (random() - .5) * 6; const pz = z + (random() - .5) * 6;
    if (!clearOfRoutes(px, pz, 6)) continue;
    const forest = Math.sin(px * .07 + Math.cos(pz * .04)) + Math.cos(pz * .061);
    if (forest > -.25 && random() < .18 && clearOfRoutes(px, pz, 15)) {
      const height = 3.2 + random() * 3.1;
      const base = terrainHeightAt(px, pz);
      const yaw = random() * Math.PI;
      const green = new THREE.Color('#304f42').lerp(new THREE.Color('#57724b'), random() * .7);
      trunks.push({ position: [px, base + height * .32, pz], scale: [height * .035, height * .64, height * .035], color: '#5d5542', yaw });
      for (let layer = 0; layer < 3; layer++) {
        const size = height * (.29 - layer * .06);
        crowns.push({ position: [px, base + height * (.43 + layer * .19), pz], scale: [size, height * .48, size], color: green.clone().multiplyScalar(1 + layer * .09), yaw: yaw + layer * .33 });
      }
      treeCentres.push({ x: px, z: pz });
    } else if (random() < .27) {
      const y = terrainHeightAt(px, pz);
      const size = .22 + random() * .33;
      shrubs.push({ position: [px, y + size * .30, pz], scale: [size, size * .39, size * .72], color: random() < .4 ? '#b5a16f' : '#536c46', yaw: random() * Math.PI });
    }
  }
  if (instanced) {
    const pines = new THREE.Group(); pines.name = 'Pinheiros low-poly';
    pines.userData.centres = treeCentres;
    pines.add(createInstancedBatch('Troncos instanciados', trunk, trunks), createInstancedBatch('Copas instanciadas', cone, crowns));
    return [pines, createInstancedBatch('Vegetação rasteira', brush, shrubs)] as const;
  }
  // Equivalent CPU-batched fallback for devices without ANGLE/WebGL2 instancing.
  const trees = new PaintedMesh(); const scrub = new PaintedMesh();
  for (const item of trunks) trees.primitive(trunk, item.position, item.scale, item.color, item.yaw);
  for (const item of crowns) trees.primitive(cone, item.position, item.scale, item.color, item.yaw);
  for (const item of shrubs) scrub.primitive(brush, item.position, item.scale, item.color, item.yaw);
  trunk.dispose(); cone.dispose(); brush.dispose();
  const pines = trees.mesh('Pinheiros low-poly');
  pines.userData.centres = treeCentres;
  return [pines, scrub.mesh('Vegetação rasteira')] as const;
}

function createClouds() {
  const random = seededRandom(1107);
  const builder = new PaintedMesh();
  const shape = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 14; i++) {
    const angle = i * Math.PI * 2 / 14;
    const x = Math.cos(angle) * 168 - 30;
    const z = Math.sin(angle) * 168;
    const y = 44 + random() * 12;
    for (let j = 0; j < 3; j++) builder.primitive(shape, [x + (j - 1) * 8, y + Math.sin(j) * 1.5, z], [8 + random() * 6, 2.2 + random() * 1.8, 4.5 + random() * 2], '#e7e9dd', random() * Math.PI);
  }
  shape.dispose();
  return builder.mesh('Nuvens geométricas', true);
}

/** Low-poly landscape uses no imported assets or physics bodies. */
export function createLandscape(boundary = 4010, textures?: ProceduralTextures, instanced = false) {
  const ground = createGround(boundary);
  const scenery = new THREE.Group();
  scenery.name = 'Paisagem procedural';
  const mountains = createHorizon();
  const [trees, shrubs] = createVegetation(instanced);
  if (textures) {
    textureMesh(ground, textures, 'grass', 5.4, 'ground');
    textureMesh(mountains, textures, 'stone', 12);
    trees.traverse(object => { if (object instanceof THREE.Mesh) textureMesh(object, textures, 'foliage', 1.5); });
    textureMesh(shrubs, textures, 'grass', .8);
  }
  scenery.add(mountains, trees, shrubs, createClouds());
  return { ground, scenery };
}
