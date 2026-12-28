/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name).exports;
  const filename = path.resolve(__dirname, '../src/game', name + '.ts');
  const mod = new Module(filename, module); mod.filename = filename; mod.paths = module.paths;
  cache.set(name, mod);
  mod.require = request => request.startsWith('./') ? load(request.slice(2)) : Module.prototype.require.call(mod, request);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  return mod.exports;
}

const { createLandscape, clearOfRoutes } = load('landscape');
const { raceSamples } = load('race-track');
const { challengeSamples } = load('challenge-course');
const { blockLabel } = load('block-label');
const { createProceduralTextures, textureKinds, texturePixels, sampleTexture, textureSize } = load('procedural-textures');
const { createJeep } = load('jeep');
const { vehicles } = load('vehicles');
const { createRaceTrack } = load('race-track-scene');
const { createChallengeScene } = load('challenge-scene');
const textures = createProceduralTextures();
const first = createLandscape(4010, textures); const second = createLandscape();
assert.equal(clearOfRoutes(0, 0, 0), false);
assert.equal(clearOfRoutes(-35, 0, 0), false);
assert.equal(clearOfRoutes(40, 15, 0), false);
for (const point of [...raceSamples, ...challengeSamples]) assert.equal(clearOfRoutes(point.x, point.z, 0), false);

const meshes = [first.ground, ...first.scenery.children];
const duplicate = [second.ground, ...second.scenery.children];
assert.equal(meshes.length, 5, 'One draw submission per ground/scenery batch');
let triangles = 0;
for (let i = 0; i < meshes.length; i++) {
  const mesh = meshes[i]; const positions = mesh.geometry.getAttribute('position');
  assert.deepEqual(positions.array, duplicate[i].geometry.getAttribute('position').array, 'Same seed produces identical vertices');
  assert.deepEqual(mesh.geometry.getAttribute('color').array, duplicate[i].geometry.getAttribute('color').array);
  assert(positions.array.every(Number.isFinite));
  triangles += positions.count / 3;
}
assert(triangles < 90000, 'Vegetation and mountains remain a small static mesh budget');
assert.equal(first.ground.renderOrder, -10);
assert(first.ground.material.polygonOffset);
const ground = first.ground.geometry.getAttribute('position');
for (let i = 0; i < ground.count; i++) assert.equal(ground.getY(i), 0, 'Procedural ground has the same height as the physics plane');
const trees = first.scenery.getObjectByName('Pinheiros low-poly').userData.centres;
assert(trees.length > 30, 'The map contains a visible forest');
for (const centre of trees) assert(clearOfRoutes(centre.x, centre.z, 15), 'Trees stay away from routes and the garage');
const label = blockLabel('RAMP RIVALS', .085);
assert(label.geometry.getAttribute('position').count > 0);

for (const car of ['jeep', 'crawler', 'rally', 'gt3']) {
  const png = fs.readFileSync(path.resolve(__dirname, '../assets/menu', car + '.png'));
  assert.equal(png.readUInt32BE(16), 900);
  assert.equal(png.readUInt32BE(20), 600);
  assert.equal(png[25], 6, 'The menu render has a transparent RGBA canvas');
}
for (const kind of textureKinds) {
  const pixels = texturePixels(kind);
  assert.deepEqual(pixels, texturePixels(kind), 'Textures use a fixed seed');
  assert.equal(pixels.length, textureSize * textureSize * 4);
  assert(new Set(pixels.filter((_, i) => i % 4 === 0)).size > 10, 'Texture is not a flat colour');
  assert(pixels.every((value, i) => i % 4 !== 3 || value === 255));
  for (const [u, v] of [[.157, .361], [.921, .057], [.31, .825]]) {
    assert.equal(sampleTexture(kind, u, v), sampleTexture(kind, u + 1, v - 1), 'Texture tiles seamlessly');
  }
  assert.equal(textures.get(kind), textures.get(kind), 'One shared GPU texture per material');
}
const textured = [first.ground, ...first.scenery.children, createRaceTrack(textures), createChallengeScene(textures).group];
for (const spec of Object.values(vehicles)) { const car = createJeep(spec, textures); textured.push(car.body, ...car.wheels); }
let mapped = 0;
for (const root of textured) root.traverse(object => {
  if (!object.isMesh) return;
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  if (!materials.some(material => material.map?.isDataTexture)) return;
  const uv = object.geometry.getAttribute('uv');
  assert(uv && uv.count === object.geometry.getAttribute('position').count, 'Every textured mesh has UV coordinates');
  assert(uv.array.every(Number.isFinite)); mapped++;
});
assert(mapped > 40, 'World surfaces and all four vehicles use procedural textures');
const disposed = new Set();
for (const kind of textureKinds) textures.get(kind).addEventListener('dispose', () => disposed.add(kind));
textures.dispose(); assert.equal(disposed.size, textureKinds.length, 'Shared maps are disposed when the scene ends');
for (const mesh of [...meshes, ...duplicate, label]) { mesh.geometry.dispose(); mesh.material.dispose(); }
console.log('Procedural textures passed: ' + textureKinds.length + ' seamless maps, ' + mapped + ' mapped meshes, shared lifetime.');
console.log(`Visual checks passed: deterministic ground, ${trees.length} trees outside the routes, ${triangles} triangles in 5 static batches, four transparent car renders.`);
