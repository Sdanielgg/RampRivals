/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');
const THREE = require('three');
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
const { createCircuitMarkers } = load('circuit-race-scene');
const { createEconomyScene } = load('economy-scene');
const { racePickups } = load('economy-course');
const { bakeLightPixels, bakeBounds, createBakedLighting, collectStaticCasters, markBakedReceiver, applyBakedLighting } = load('baked-lighting');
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
const challenge = createChallengeScene(textures); challenge.update(0);
const halos = challenge.group.children.filter(object => object.userData.isGlow);
assert.equal(halos.length, 2); assert(halos.every(h => h.visible));
const firstGate = challenge.group.children.find(object => object.children.some(child => child.material?.emissiveIntensity === 1.65));
assert(firstGate, 'Only the next checkpoint has strong emission');
challenge.update(1); assert(firstGate.children.every(child => child.material.emissiveIntensity < 1));
textures.setGlowEnabled(false); challenge.update(2); assert(halos.every(h => !h.visible));
textures.setGlowEnabled(true); challenge.update(3); assert(halos.every(h => h.visible));
challenge.update(30); assert(halos.every(h => !h.visible));
const markers = createCircuitMarkers(); markers.update(0);
assert.equal(markers.group.children[0].children[0].material.emissiveIntensity, 1.65);
markers.update(1); assert.equal(markers.group.children[0].children[0].material.emissiveIntensity, .23);
const economy = createEconomyScene(textures);
const pickup = economy.group.children.find(object => object.material?.emissiveIntensity === .9);
assert(pickup && pickup.children.some(object => object.userData.isGlow));
economy.update([racePickups[0].id]); assert.equal(pickup.visible, false);
const glow = textures.getGlow();
const alpha = (x,y) => glow.image.data[(y * 64 + x) * 4 + 3];
assert(alpha(31,31) > 200 && alpha(0,0) === 0, 'Glow has transparent edges');
assert.equal(glow, textures.getGlow());
const visualRace = createRaceTrack(textures);
const textured = [first.ground, ...first.scenery.children, visualRace, challenge.group];
for (const spec of Object.values(vehicles)) {
  const car = createJeep(spec, textures); textured.push(car.body, ...car.wheels);
  const tail = [];
  car.body.traverse(object => { if (object.material?.name === 'tail') tail.push(object.material); });
  assert(tail.length > 0);
  car.setBrakeLights(true); assert(tail.every(material => material.emissiveIntensity === 2.2));
  car.setBrakeLights(false); assert(tail.every(material => material.emissiveIntensity === .8));
  assert.equal(car.body.children.filter(object => object.userData.isGlow).length, 4);
}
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
// A raised box projects a shadow away from the fixed sun and has contact AO below it.
const box = new THREE.Mesh(new THREE.BoxGeometry(12, 10, 12), new THREE.MeshStandardMaterial()); box.position.y = 5;
const sampleBake = bakeLightPixels([box], 256);
assert.deepEqual(sampleBake.occlusion, bakeLightPixels([box], 256).occlusion, 'Baked lighting is deterministic');
function probe(bake,x,z,channel) {
  const u=Math.floor((x-bakeBounds.minX)/(bakeBounds.maxX-bakeBounds.minX)*bake.size);
  const v=Math.floor((z-bakeBounds.minZ)/(bakeBounds.maxZ-bakeBounds.minZ)*bake.size);
  return bake.occlusion[(v*bake.size+u)*4+channel];
}
assert(probe(sampleBake,0,0,0)<255, 'A caster produces baked ambient occlusion below it');
assert(probe(sampleBake,8,6,1)<255, 'A caster shadows the ground away from the sun');
assert.equal(probe(sampleBake,70,70,1),255, 'Unobstructed ground retains sunlight');
box.geometry.dispose(); box.material.dispose();
const casters=[...collectStaticCasters(visualRace),first.scenery.getObjectByName('Pinheiros low-poly'),first.scenery.getObjectByName('Serra facetada')];
const baked=createBakedLighting(casters,'serra');
markBakedReceiver(first.ground); applyBakedLighting(first.ground,baked); applyBakedLighting(visualRace,baked);
assert.equal(first.ground.material.aoMap,baked.occlusion); assert.equal(first.ground.material.lightMap,baked.lightmap);
assert.equal(baked.lightmap.channel,1); assert.equal(first.ground.geometry.getAttribute('uv1').count,ground.count);
assert(baked.occlusion.image.data.some((value,i)=>i%4===1&&value<100),'Actual static geometry produces shadowed texels');
const shader={fragmentShader:'#include <aomap_fragment>'}; first.ground.material.onBeforeCompile(shader);
assert(shader.fragmentShader.includes('reflectedLight.directDiffuse *= bakedSunVisibility'));
let mapsDisposed=0; baked.occlusion.addEventListener('dispose',()=>mapsDisposed++); baked.lightmap.addEventListener('dispose',()=>mapsDisposed++);
baked.dispose(); assert.equal(mapsDisposed,2);
console.log('Baked lighting checks passed: deterministic shadow projection, ambient occlusion, diffuse lightmap, independent UVs and disposal.');
const disposed = new Set();
for (const kind of textureKinds) textures.get(kind).addEventListener('dispose', () => disposed.add(kind));
let glowDisposed = false;
glow.addEventListener('dispose', () => { glowDisposed = true; });
textures.dispose(); assert.equal(disposed.size, textureKinds.length, 'Shared maps are disposed when the scene ends');
assert(glowDisposed, 'Shared halo texture is also disposed');
console.log('Emissive checks passed: all four brake lights, active/passed checkpoints, collectible glow, reduced mode and texture disposal.');
for (const mesh of [...meshes, ...duplicate, label]) { mesh.geometry.dispose(); mesh.material.dispose(); }
console.log('Procedural textures passed: ' + textureKinds.length + ' seamless maps, ' + mapped + ' mapped meshes, shared lifetime.');
console.log(`Visual checks passed: deterministic ground, ${trees.length} trees outside the routes, ${triangles} triangles in 5 static batches, four transparent car renders.`);
