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
const { createPlanarReflection, reflectionNear, reflectionSize } = load('planar-reflection');
const { createInstancedBatch, supportsGPUInstancing } = load('gpu-instancing');
const { raceBarriers } = load('race-track');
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
assert(probe(sampleBake,18.75,50,1)<255, 'A caster shadows the ground away from the sun');
assert.equal(probe(sampleBake,70,70,1),255, 'Unobstructed ground retains sunlight');
assert(probe(sampleBake,18.75,50,2)>20,'Projected ray stores the height of its highest static blocker');
assert.equal(probe(sampleBake,70,70,2),0,'Open rays have no blocker');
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
const reflection = createPlanarReflection();
assert.equal(reflection.mesh.type,'Reflector');
const reflectionTarget = reflection.mesh.getRenderTarget();
assert.equal(reflectionTarget.width,reflectionSize.width); assert.equal(reflectionTarget.height,reflectionSize.height);
assert.equal(reflectionTarget.texture.type,THREE.UnsignedByteType); assert.equal(reflectionTarget.samples,0);
assert.equal(reflection.mesh.geometry.getAttribute('position').count,reflection.mesh.geometry.getAttribute('reflectStrength').count);
assert(reflectionNear(0,0) && reflectionNear(70,3) && !reflectionNear(-200,133));
reflection.update(new THREE.Vector3(0,0,0)); assert(reflection.mesh.visible);
reflection.setReduced(true); assert(!reflection.mesh.visible);
reflection.setReduced(false); assert(reflection.mesh.visible);
reflection.update(new THREE.Vector3(-200,0,133)); assert(!reflection.mesh.visible);
let targetDisposed=false; reflectionTarget.addEventListener('dispose',()=>{ targetDisposed=true; });
reflection.dispose(); assert(targetDisposed,'Reflection framebuffer is disposed');
console.log('Planar reflection checks passed: two zones, shared RGBA8 target, reduced mode and disposal.');
// The runtime chooses the GPU path only when the actual drawing and divisor functions exist.
const noop=()=>{};
assert(supportsGPUInstancing({capabilities:{isWebGL2:true},getContext:()=>({drawElementsInstanced:noop,drawArraysInstanced:noop,vertexAttribDivisor:noop})}));
assert(supportsGPUInstancing({capabilities:{isWebGL2:false},extensions:{has:()=>true,get:()=>({drawElementsInstancedANGLE:noop,drawArraysInstancedANGLE:noop,vertexAttribDivisorANGLE:noop})}}));
assert(!supportsGPUInstancing({capabilities:{isWebGL2:false},extensions:{has:()=>false}}));
assert(!supportsGPUInstancing({capabilities:{isWebGL2:true},getContext:()=>({})}));
const gpuLandscape=createLandscape(4010,textures,true);
const gpuRace=createRaceTrack(textures,true);
const gpuPines=gpuLandscape.scenery.getObjectByName('Pinheiros low-poly');
const gpuTrunks=gpuPines.getObjectByName('Troncos instanciados');
const gpuCrowns=gpuPines.getObjectByName('Copas instanciadas');
const gpuShrubs=gpuLandscape.scenery.getObjectByName('Vegetação rasteira');
const gpuRails=gpuRace.getObjectByName('Barreiras do circuito');
assert(gpuTrunks.isInstancedMesh&&gpuCrowns.isInstancedMesh&&gpuShrubs.isInstancedMesh&&gpuRails.isInstancedMesh);
assert.equal(gpuTrunks.count,trees.length);
assert.equal(gpuCrowns.count,trees.length*3);
assert.equal(gpuRails.count,raceBarriers.length);
assert.deepEqual(gpuPines.userData.centres,trees,'CPU and GPU paths share the same procedural placements');
const matrix=new THREE.Matrix4(); gpuTrunks.getMatrixAt(0,matrix);
assert(Math.abs(matrix.elements[12]-trees[0].x)<.001&&Math.abs(matrix.elements[14]-trees[0].z)<.001);
function geometryBytes(root) {
  let bytes=0;
  root.traverse(object=>{if(!object.isMesh)return;
    for(const attribute of Object.values(object.geometry.attributes)) bytes+=attribute.array.byteLength;
    if(object.geometry.index)bytes+=object.geometry.index.array.byteLength;
    if(object.isInstancedMesh) bytes+=object.instanceMatrix.array.byteLength+(object.instanceColor?.array.byteLength??0);
  });return bytes;
}
const fallbackRoots=[first.scenery.getObjectByName('Pinheiros low-poly'),first.scenery.getObjectByName('Vegetação rasteira'),visualRace.getObjectByName('Barreiras do circuito')];
const gpuRoots=[gpuPines,gpuShrubs,gpuRails];
const fallbackBytes=fallbackRoots.reduce((sum,o)=>sum+geometryBytes(o),0);
const gpuBytes=gpuRoots.reduce((sum,o)=>sum+geometryBytes(o),0);
assert(gpuBytes<fallbackBytes*.30,'Instancing reduces repeated vertex/instance buffer memory');
// A baked shadow must be projected from each instance's transform, not the shared cube at origin.
const instancedCaster=createInstancedBatch('test',new THREE.BoxGeometry(1,1,1),[{position:[30,5,20],scale:[12,10,12],yaw:0,color:'#fff'}]);
const instanceBake=bakeLightPixels([instancedCaster],256);
assert(probe(instanceBake,30,20,0)<255&&probe(instanceBake,48.75,70,1)<255);
assert.equal(probe(instanceBake,0,0,1),255);
let instancedDisposed=false;instancedCaster.addEventListener('dispose',()=>{instancedDisposed=true;});
instancedCaster.dispose();instancedCaster.geometry.dispose();instancedCaster.material.dispose();assert(instancedDisposed);
console.log('GPU instancing checks passed: '+(gpuTrunks.count+gpuCrowns.count+gpuShrubs.count+gpuRails.count)+' instances, '+Math.round((1-gpuBytes/fallbackBytes)*100)+'% less repeated mesh buffer memory.');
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


// Selective bloom: only emitted light enters the mask, not diffuse paint.
const { createBloom, bloomColor, bloomSize, bloomSettings } = load('bloom');
assert.deepEqual(bloomSize(1280,720), {width:512,height:288});
assert.deepEqual(bloomSize(390,844), {width:195,height:422});
const brightPaint = new THREE.MeshStandardMaterial({color:'#fff'});
const brakeLamp = new THREE.MeshStandardMaterial({emissive:'#ff3827',emissiveIntensity:.8});
assert.equal(bloomColor(brightPaint).getHex(),0);
const initialEmission = bloomColor(brakeLamp).r;
brakeLamp.emissiveIntensity=2.2;
assert(bloomColor(brakeLamp).r>initialEmission);
brakeLamp.emissiveIntensity=.23;
assert.equal(bloomColor(brakeLamp).getHex(),0);
assert(bloomSettings.threshold > .23 && bloomSettings.threshold < .75);

const bloomScene = new THREE.Scene();
bloomScene.fog = new THREE.FogExp2('#aec5d0',.0075);
const originalFog = bloomScene.fog;
const sourceMesh = new THREE.Mesh(new THREE.BoxGeometry(),brakeLamp);
const opaqueMesh = new THREE.Mesh(new THREE.BoxGeometry(),brightPaint);
const mirror = new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial());
const halo = new THREE.Sprite(new THREE.SpriteMaterial());
bloomScene.add(sourceMesh,opaqueMesh,mirror,halo);
const bloomCamera = new THREE.PerspectiveCamera();
let renders = [], bound = null, disposedTargets = 0, currentColor = new THREE.Color('#aabbcc'), currentAlpha = 1;
let framebufferComplete = true;
const fakeRenderer = {
  autoClear: true, shadowMap: {autoUpdate:true},
  getContext:()=>({FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,checkFramebufferStatus:()=>framebufferComplete?2:0}),
  getRenderTarget:()=>bound,
  setRenderTarget(value){bound=value; if(value&&!value.userData?.tested){value.userData={tested:true};value.addEventListener('dispose',()=>disposedTargets++);}},
  getClearAlpha:()=>currentAlpha,
  getClearColor(color){color.copy(currentColor);},
  setClearColor(color,alpha){currentColor.copy(color);currentAlpha=alpha;},
  render(scene){
    renders.push({scene,target:bound,clear:this.autoClear});
    if(scene===bloomScene&&bound){
      assert(!mirror.visible&&!halo.visible,'Reflection and existing sprites do not leak into the bloom mask');
      assert.equal(opaqueMesh.material.color.getHex(),0);
      assert(opaqueMesh.material.depthWrite);
      assert(sourceMesh.material.color.r>0);
      assert.equal(scene.fog.color.getHex(),0);
      assert(!this.shadowMap.autoUpdate);
    }
    if(scene===bloomScene&&!bound) {
      assert.equal(sourceMesh.material,brakeLamp);assert.equal(opaqueMesh.material,brightPaint);
      assert(mirror.visible&&halo.visible);assert.equal(scene.fog,originalFog);
    }
  },
};
brakeLamp.emissiveIntensity=2.2;
const bloom = createBloom(fakeRenderer,mirror);
bloom.resize(1280,720); bloom.render(bloomScene,bloomCamera);
assert.equal(renders.length,5,'Emission mask, horizontal and vertical blur, main scene and composite');
assert.equal(renders[0].target.width,512);assert.equal(renders[0].target.texture.type,THREE.UnsignedByteType);
assert(renders[0].target.depthBuffer&&!renders[1].target.depthBuffer);
assert.equal(renders[3].scene,bloomScene);assert.equal(renders[4].clear,false);
assert.equal(bound,null);assert(fakeRenderer.autoClear&&fakeRenderer.shadowMap.autoUpdate);
assert.equal(currentColor.getHex(),0xaabbcc);
const { volumetricSettings, volumetricSize } = load('volumetric-light');
assert.deepEqual(volumetricSize(512,288),{width:384,height:216});
assert(volumetricSettings.steps === 28 && volumetricSettings.distance === 96);
const atlas = new THREE.DataTexture(new Uint8Array([255,255,0,255]),1,1);
renders=[]; bloom.render(bloomScene,bloomCamera,atlas);
assert.equal(renders.length,7,'Depth/emission mask, volumetric march, two bloom blurs, main scene and two composites');
assert.equal(renders[1].target.width,384);
assert.equal(renders[1].target.height,216);
assert.equal(renders[1].target.depthBuffer,false);
assert.equal(renders[4].scene,bloomScene);
assert.equal(renders[5].clear,false);
assert.equal(bound,null);
atlas.dispose();
renders=[];bloom.setReduced(true);bloom.render(bloomScene,bloomCamera);
assert.equal(renders.length,1,'Reduced graphics skip all bloom passes');
bloom.setReduced(false);renders=[];bloom.resize(844,390);framebufferComplete=false;
bloom.render(bloomScene,bloomCamera);
assert.equal(renders.length,1,'Unsupported framebuffer falls back to original scene');
assert.equal(bound,null);assert(mirror.visible&&halo.visible);
bloom.dispose();assert(disposedTargets>=2);
for(const mesh of [sourceMesh,opaqueMesh,mirror]){mesh.geometry.dispose();mesh.material.dispose();}
halo.material.dispose();
console.log('Bloom checks passed: emissive-only mask, depth, two-pass blur, additive composite, reduced graphics, framebuffer fallback and disposal.');

// Camera-based motion blur: stationary/cut frames and reduced mode do not copy pixels.
const { createMotionBlur, motionBlurStrength, projectCarBounds, motionBlurSettings } = load('motion-blur');
assert.equal(motionBlurStrength(0,1/60),0);
assert(motionBlurSettings.shutter < 1/40 && motionBlurSettings.maxOffset < .055);
assert.equal(motionBlurStrength(24,1/60),0);
assert(motionBlurStrength(65,1/60)>0);
assert(motionBlurStrength(100,1/60)>motionBlurStrength(65,1/60));
assert.equal(motionBlurStrength(100,1/60),motionBlurStrength(150,1/60));
assert.equal(motionBlurStrength(100,0),0);
const motionCamera = new THREE.PerspectiveCamera(46,16/9,.1,280);
const testCar = new THREE.Group();
motionCamera.position.set(0,4,9);motionCamera.lookAt(0,0,-4);motionCamera.updateMatrixWorld(true);
testCar.updateMatrixWorld(true);
const protection = new THREE.Vector4();
assert(projectCarBounds(testCar,motionCamera,protection));
for(const [x,y,z] of [[-1.5,-1.45,-2.2],[1.5,1.65,2.2],[0,0,0]]){
  const pos=new THREE.Vector3(x,y,z).project(motionCamera);
  const u=pos.x*.5+.5,v=pos.y*.5+.5;
  assert(u>protection.x&&u<protection.z&&v>protection.y&&v<protection.w,'Car volume remains inside protected rectangle');
}
let motionCopies=0,motionDraws=0,motionDisposed=0,glError=0,lastMotionMaterial;
const motionRenderer={
 autoClear:true,capabilities:{maxTextureSize:8192},getRenderTarget:()=>null,
 getContext:()=>({copyTexSubImage2D(){},getError:()=>glError,NO_ERROR:0}),
 copyFramebufferToTexture(origin,texture){
  assert.deepEqual(origin.toArray(),[0,0]);assert.equal(texture.type,THREE.UnsignedByteType);
  if(!texture.userData.tested){texture.userData.tested=true;texture.addEventListener('dispose',()=>motionDisposed++);}
  motionCopies++;
 },
 render(scene){
  assert(!this.autoClear);
  lastMotionMaterial=scene.children[0].material;
  assert(lastMotionMaterial.fragmentShader.includes('currentToPrevious'));
  motionDraws++;
 },
};
const motion=createMotionBlur(motionRenderer);motion.resize(1280,720);
function moveFrame(speed,cut=false){
 motionCamera.position.z-=.32;motionCamera.lookAt(0,0,-4);motionCamera.updateMatrixWorld(true);
 motion.render(motionCamera,testCar,speed,1/60,cut);
}
moveFrame(0);moveFrame(15);assert.equal(motionCopies,0);
moveFrame(80);assert.equal(motionCopies,1);assert.equal(motionDraws,1);
assert(motionRenderer.autoClear);
assert(lastMotionMaterial.uniforms.shutterStrength.value>0);
assert.equal(lastMotionMaterial.uniforms.maxOffset.value,motionBlurSettings.maxOffset);
const delta=lastMotionMaterial.uniforms.currentToPrevious.value;
const viewPoint=new THREE.Vector4(1,0,-12,1), previous=viewPoint.clone().applyMatrix4(delta);
const current=viewPoint.clone().applyMatrix4(motionCamera.projectionMatrix);
assert(Math.abs(previous.x/previous.w-current.x/current.w)>0.0001,'Real camera movement changes projected screen position');
moveFrame(90,true);assert.equal(motionCopies,1);
moveFrame(90);assert.equal(motionCopies,1);
motion.setReduced(true);moveFrame(90);moveFrame(90);assert.equal(motionCopies,1);
assert.equal(motionDisposed,1,'Reduced graphics free the framebuffer texture');
motion.setReduced(false);moveFrame(90);moveFrame(90);assert.equal(motionCopies,2);
motion.resize(844,390);assert.equal(motionDisposed,2);
moveFrame(90);glError=1282;moveFrame(90);assert.equal(motionCopies,3);assert.equal(motionDraws,2);
moveFrame(90);assert.equal(motionCopies,3,'Failed GPU copy disables further motion-blur attempts');
motion.dispose();assert.equal(motionDisposed,3);
console.log('Motion blur checks passed: speed ramp, reprojection, projected car protection, cuts, reduced mode, copy fallback and disposal.');

// Noise displacement changes the actual decorative mesh positions, not just texture colour.
const { valueNoise, displacementNoise, mountainHeight, mountainRings, mountainDetail, displaceBrush } = load('noise-displacement');
assert.equal(valueNoise(1.2,-.8,2.4,19),valueNoise(1.2,-.8,2.4,19));
assert.notEqual(valueNoise(1.2,-.8,2.4,19),valueNoise(1.2,-.8,2.4,20));
assert(Math.abs(valueNoise(1-1e-5,.3,.2,19)-valueNoise(1+1e-5,.3,.2,19))<1e-6,'Noise is coherent across lattice boundaries');
for(let i=0;i<32;i++) assert(Math.abs(displacementNoise(i*.31,-3,i*.13,57))<=1);
const hill=mountainRings(120,-130,28,21,51);
assert.deepEqual(hill,mountainRings(120,-130,28,21,51));
assert.equal(hill.points.length,mountainDetail.rings);
assert.equal(hill.points[0].length,mountainDetail.sectors);
assert.equal(hill.peak[1],21);
assert.equal(mountainHeight(0,120,-130,21,51),21);
assert.equal(mountainHeight(1,120,-130,21,51),0);
assert(hill.points.at(-1).every(p=>p[1]===.003),'The outer ring is pinned to the flat ground');
assert(hill.points.flat().every(p=>Math.hypot(p[0]-120,p[2]+130)<=28.00001),'Displacement stays within the approved decorative footprint');
assert(new Set(hill.points[2].map(p=>p[1].toFixed(3))).size>10,'Intermediate rings have visibly varied elevations');
const mountainPositions=first.scenery.getObjectByName('Serra facetada').geometry.getAttribute('position');
assert(mountainPositions.count>3000,'The new landscape uses tessellated mountain surfaces');
for(let i=0;i<mountainPositions.count;i++){
 assert(mountainPositions.getY(i)>=0);
 assert(clearOfRoutes(mountainPositions.getX(i),mountainPositions.getZ(i),0),'Every generated mountain vertex stays outside driving routes');
}
const brushBase=new THREE.IcosahedronGeometry(1,0);
const beforeBrush=brushBase.getAttribute('position').array.slice();
const displacedBrush=displaceBrush(brushBase);
const brushPositions=displacedBrush.getAttribute('position');
assert(brushPositions.array.some((v,i)=>Math.abs(v-beforeBrush[i])>.015),'Brush vertices are genuinely displaced');
assert.deepEqual(brushPositions.array,displaceBrush(new THREE.IcosahedronGeometry(1,0)).getAttribute('position').array);
for(let i=0;i<brushPositions.count;i++){
 const r=Math.hypot(brushPositions.getX(i),brushPositions.getY(i),brushPositions.getZ(i));
 assert(r>=.79-1e-5&&r<=1.21+1e-5,'Noise displacement is bounded');
}
assert(brushBase.boundingSphere&&brushBase.boundingBox);
brushBase.dispose();
console.log('Noise displacement checks passed: coherent seeded noise, varied elevations, grounded edges, safe routes and real shared brush displacement.');

// A single world-fixed direction drives the sky disc, baked shadows and scattering.
const { createSky, skySun } = load('sky');
const { sunOffset } = load('visual-theme');
const sky = createSky();
assert(sky.userData.isSky && !sky.frustumCulled && !sky.material.depthWrite);
assert(sky.material.uniforms.sunDirection.value.distanceTo(new THREE.Vector3(...sunOffset).normalize()) < 1e-8);
assert(skySun.angularRadius > .01 && skySun.haloRadius > skySun.angularRadius);
const chase = new THREE.PerspectiveCamera(54,16/9,.1,280);
chase.position.set(0,4.2,9.2); chase.lookAt(0,1.75,-4.2); chase.updateMatrixWorld(true);
const sunOnScreen = chase.position.clone().addScaledVector(sky.material.uniforms.sunDirection.value,100).project(chase);
assert(Math.abs(sunOnScreen.x)<.95 && sunOnScreen.y<.98 && sunOnScreen.y>0,'Sun is in the default chase camera sky');
sky.geometry.dispose(); sky.material.dispose();
console.log('Sky checks passed: world-fixed sun, shared direction and chase-camera visibility.');
