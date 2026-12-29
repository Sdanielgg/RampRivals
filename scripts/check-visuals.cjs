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
const { createProceduralTextures, textureKinds, texturePixels, sampleTexture, textureSize, roughnessRanges, roughnessPixels, sampleRoughness, normalRelief, normalPixels, sampleNormalHeight } = load('procedural-textures');
const { createVehicleModel } = load('vehicle-model');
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
assert.equal(meshes.length, 4, 'One draw submission per ground/scenery batch');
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

for (const car of ['rally', 'crawler', 'cart', 'steam', 'ambulance', 'roadster', 'tram', 'wagon', 'bike', 'boat', 'formula', 'suv', 'spy', 'truck', 'police']) {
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
  const rough = roughnessPixels(kind);
  assert.deepEqual(rough,roughnessPixels(kind),'Roughness uses a fixed seed');
  const green = rough.filter((_,i)=>i%4===1);
  assert(new Set(green).size>8,'Roughness varies across the actual texture');
  const [low,high] = roughnessRanges[kind];
  assert(green.every(value=>value>=Math.round(low*255)&&value<=Math.round(high*255)));
  for(const [u,v] of [[.157,.361],[.921,.057],[-.31,1.825]]) assert.equal(sampleRoughness(kind,u,v),sampleRoughness(kind,u+1,v-1));
  const roughness = textures.getRoughness(kind);
  assert.equal(roughness,textures.getRoughness(kind));
  assert.equal(roughness.colorSpace,THREE.NoColorSpace);
  assert.equal(roughness.wrapS,THREE.RepeatWrapping);
  assert.equal(roughness.minFilter,THREE.LinearMipmapLinearFilter);
  assert.equal(roughness.channel,0);
  const normal = normalPixels(kind);
  assert.deepEqual(normal,normalPixels(kind),'Normal maps have a fixed seed');
  assert.equal(normal.length,textureSize*textureSize*4);
  assert(new Set(normal.filter((_,i)=>i%4===0)).size>3,'Normal map has real changes in tangent direction');
  for(let i=0;i<normal.length;i+=4){
    const vector=[normal[i],normal[i+1],normal[i+2]].map(n=>n/255*2-1);
    assert(Math.abs(Math.hypot(...vector)-1)<.012,'Encoded normals are unit length');
    assert(vector[2]>0 && normal[i+3]===255);
  }
  for(const [u,v] of [[.157,.361],[.921,.057],[-.31,1.825]]) {
    assert(Math.abs(sampleNormalHeight(kind,u,v)-sampleNormalHeight(kind,u+1,v-1))<1e-8,'Height field wraps seamlessly');
  }
  const slope=normalRelief[kind]*textureSize*.5;
  for(const [x,y] of [[0,0],[127,127],[43,24]]){
    const h=(dx,dy)=>sampleNormalHeight(kind,(x+dx+.5)/textureSize,(y+dy+.5)/textureSize);
    const vector=new THREE.Vector3((h(-1,0)-h(1,0))*slope,(h(0,-1)-h(0,1))*slope,1).normalize();
    const i=(y*textureSize+x)*4;
    assert(Math.abs(normal[i]-(vector.x*.5+.5)*255)<1 && Math.abs(normal[i+1]-(vector.y*.5+.5)*255)<1,'Normal gradient follows the periodic height field');
  }
  const normalMap=textures.getNormal(kind);
  assert.equal(normalMap,textures.getNormal(kind));
  assert.equal(normalMap.colorSpace,THREE.NoColorSpace);
  assert.equal(normalMap.wrapS,THREE.RepeatWrapping);
  assert.equal(normalMap.minFilter,THREE.LinearMipmapLinearFilter);
  assert.equal(normalMap.channel,0);
}
const averageRoughness=kind=>{const values=roughnessPixels(kind).filter((_,i)=>i%4===1);return values.reduce((a,b)=>a+b,0)/values.length;};
assert(averageRoughness('metal')<averageRoughness('rubber'));
assert(averageRoughness('paint')<averageRoughness('asphalt'));
const averageTilt=kind=>{const values=normalPixels(kind);let sum=0;for(let i=0;i<values.length;i+=4)sum+=Math.hypot(values[i]/255*2-1,values[i+1]/255*2-1);return sum/(values.length/4);};
assert(averageTilt('asphalt')>averageTilt('paint')&&averageTilt('stone')>averageTilt('paint'),'Paint relief remains gentler than road or stone');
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
  const car = createVehicleModel(spec, textures); textured.push(car.body, ...car.wheels);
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
  assert(uv.array.every(Number.isFinite));
  for(const material of materials.filter(m=>m.map?.isDataTexture)) {
    assert(material.roughnessMap?.isDataTexture,'Every procedurally textured standard surface has a roughness map');
    assert.equal(material.roughnessMap.name.replace('Procedural roughness / ','Procedural / '),material.map.name);
    assert.equal(material.roughnessMap.channel,material.map.channel);
    assert(material.normalMap?.isDataTexture);
    assert.equal(material.normalMap.name.replace('Procedural normal / ','Procedural / '),material.map.name);
    assert.equal(material.normalMap.channel,material.map.channel);
    assert.equal(material.normalMapType,THREE.TangentSpaceNormalMap);
  }
  mapped++;
});
assert(mapped > 40, 'World surfaces and all fifteen vehicles use procedural textures');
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
const roughDisposed=new Set(),normalDisposed=new Set();
for (const kind of textureKinds) {
  textures.get(kind).addEventListener('dispose', () => disposed.add(kind));
  textures.getRoughness(kind).addEventListener('dispose',()=>roughDisposed.add(kind));
  textures.getNormal(kind).addEventListener('dispose',()=>normalDisposed.add(kind));
}
let glowDisposed = false;
glow.addEventListener('dispose', () => { glowDisposed = true; });
textures.dispose(); assert.equal(disposed.size, textureKinds.length, 'Shared maps are disposed when the scene ends');
assert.equal(roughDisposed.size,textureKinds.length);
assert.equal(normalDisposed.size,textureKinds.length);
console.log('Normal map checks passed: nine deterministic unit-vector maps, wrapped gradients, same UVs as albedo/roughness and shared disposal.');
console.log('Roughness checks passed: nine deterministic linear maps, same UVs, differentiated materials and shared disposal.');
assert(glowDisposed, 'Shared halo texture is also disposed');
console.log('Emissive checks passed: all fifteen cars brake lights, active/passed checkpoints, collectible glow, reduced mode and texture disposal.');
for (const mesh of [...meshes, ...duplicate, label]) { mesh.geometry.dispose(); mesh.material.dispose(); }
console.log('Procedural textures passed: ' + textureKinds.length + ' seamless maps, ' + mapped + ' mapped meshes, shared lifetime.');
console.log(`Visual checks passed: deterministic ground, ${trees.length} trees outside the routes, ${triangles} triangles in 4 static batches, fifteen transparent car renders.`);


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
const surfacePoint=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial());surfacePoint.userData.isSurfaceParticle=true;
bloomScene.add(sourceMesh,opaqueMesh,mirror,halo,surfacePoint);
const bloomCamera = new THREE.PerspectiveCamera();
let renders = [], bound = null, disposedTargets = 0, currentColor = new THREE.Color('#aabbcc'), currentAlpha = 1;
let framebufferComplete = true, rejectDepth = false;
const fakeRenderer = {
  autoClear: true, shadowMap: {autoUpdate:true}, capabilities:{isWebGL2:true},
  getContext:()=>({FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,checkFramebufferStatus:()=>framebufferComplete && !(rejectDepth && bound?.depthTexture)?2:0}),
  getRenderTarget:()=>bound,
  setRenderTarget(value){bound=value; if(value&&!value.userData?.tested){value.userData={tested:true};value.addEventListener('dispose',()=>disposedTargets++);}},
  getClearAlpha:()=>currentAlpha,
  getClearColor(color){color.copy(currentColor);},
  setClearColor(color,alpha){currentColor.copy(color);currentAlpha=alpha;},
  render(scene){
    renders.push({scene,target:bound,clear:this.autoClear,noise:scene.children[0]?.material?.uniforms?.noiseMap?.value,wind:scene.children[0]?.material?.uniforms?.wind?.value,shader:scene.children[0]?.material?.fragmentShader,depthTexel:scene.children[0]?.material?.uniforms?.depthTexel?.value?.clone(),blend:scene.children[0]?.material?.blending,blendSrc:scene.children[0]?.material?.blendSrc,blendDst:scene.children[0]?.material?.blendDst,hasDepth:scene.children[0]?.material?.uniforms?.hasDepth?.value,sceneDepth:scene.children[0]?.material?.uniforms?.sceneDepth?.value});
    if(scene===bloomScene&&bound){
      assert(!mirror.visible&&!halo.visible&&!surfacePoint.visible,'Reflection, particles and existing sprites do not leak into the bloom mask');
      assert.equal(opaqueMesh.material.color.getHex(),0);
      assert(opaqueMesh.material.depthWrite);
      assert(sourceMesh.material.color.r>0);
      assert.equal(scene.fog.color.getHex(),0);
      assert(!this.shadowMap.autoUpdate);
    }
    if(scene===bloomScene&&!bound) {
      assert.equal(sourceMesh.material,brakeLamp);assert.equal(opaqueMesh.material,brightPaint);
      assert(mirror.visible&&halo.visible&&surfacePoint.visible);assert.equal(scene.fog,originalFog);
    }
  },
};
brakeLamp.emissiveIntensity=2.2;
const { createAtmosphereNoise, atmosphericSample, atmospherePixels, atmosphereSettings } = load('atmosphere-noise');
const atmosphere = createAtmosphereNoise();
assert.deepEqual(atmospherePixels(),atmospherePixels(),'Atmospheric fBm has a fixed seed');
assert.equal(atmosphere.map.image.width,128);
assert.equal(atmosphere.map.image.data.length,128*128*4);
assert.equal(atmosphere.map.colorSpace,THREE.NoColorSpace);
assert.equal(atmosphere.map.wrapS,THREE.RepeatWrapping);
assert.equal(atmosphere.map.wrapT,THREE.RepeatWrapping);
for(const [u,v] of [[.132,.42],[-.81,1.52],[.99,.007]]){
 const a=atmosphericSample(u,v),b=atmosphericSample(u+1,v-1);
 assert(a.every((x,i)=>x>=0&&x<=1&&Math.abs(x-b[i])<1e-9),'Noise tiles without visible seams');
}
assert(new Set(atmosphere.map.image.data.filter((_,i)=>i%4===0)).size>80);
const priorWind=atmosphere.wind.clone(); atmosphere.advance(.1);
assert(atmosphere.wind.x>priorWind.x && atmosphere.wind.y>.99);
const nextWind=atmosphere.wind.clone(); atmosphere.advance(0);assert(nextWind.equals(atmosphere.wind));
assert.equal(atmosphere.map.image.data.length,atmosphereSettings.size**2*4);
const bloom = createBloom(fakeRenderer,mirror,atmosphere);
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
assert.equal(renders[1].noise,atmosphere.map);assert.equal(renders[1].wind,atmosphere.wind);
const { ambientOcclusionContribution, aoSettings } = load('ambient-occlusion');
const upward = new THREE.Vector3(0,1,0);
assert.equal(ambientOcclusionContribution(upward,new THREE.Vector3(.5,0,0)),0,'Coplanar ground is not occluded');
assert.equal(ambientOcclusionContribution(upward,new THREE.Vector3(0,-.5,0)),0,'Samples below the surface do not occlude');
assert(ambientOcclusionContribution(upward,new THREE.Vector3(.2,.4,0))>.4,'Nearby geometry above the surface creates AO');
assert.equal(ambientOcclusionContribution(upward,new THREE.Vector3(0,aoSettings.radius+1,0)),0);
assert(renders[1].shader.includes('screenAmbientOcclusion(vUv)')&&renders[1].shader.includes('nearestDepthUv'));
assert.deepEqual(renders[1].depthTexel.toArray(),[1/512,1/288]);
assert.equal(renders[1].hasDepth,1);assert.equal(renders[1].sceneDepth,renders[0].target.depthTexture);
assert(renders[1].sceneDepth.isDepthTexture);
assert.equal(aoSettings.samples,12);
assert.equal(renders[4].scene,bloomScene);
assert.equal(renders[5].clear,false);
assert.equal(renders[5].blend,THREE.CustomBlending);
assert.equal(renders[5].blendSrc,THREE.OneFactor);
assert.equal(renders[5].blendDst,THREE.OneMinusSrcAlphaFactor);
console.log('Ambient occlusion checks passed: view-space depth reconstruction, hemisphere/range, shared buffer and correct compositing.');
assert.equal(bound,null);
rejectDepth=true;renders=[];bloom.resize(960,540);bloom.render(bloomScene,bloomCamera,atlas);
assert.equal(renders.length,7,'Depth attachment failure falls back to the existing bloom and volume');
assert.equal(renders[1].hasDepth,0);assert.equal(renders[1].sceneDepth,null);
rejectDepth=false;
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

// Shared final pass: grading stays active when only motion blur is disabled.
const { createMotionBlur, motionBlurStrength, projectCarBounds, motionBlurSettings } = load('motion-blur');
const { gradeColor, gradingSettings, createColorGradingLut } = load('color-grading');
assert.deepEqual(gradeColor(0,0,0),[0,0,0]);
assert.deepEqual(gradeColor(1,1,1),[1,1,1]);
const cool = gradeColor(.2,.2,.2), warm = gradeColor(.8,.8,.8);
assert(cool[2]>cool[0] && warm[0]>warm[2],'Neutral shadows cool down and highlights warm up');
assert(gradeColor(.2,.2,.2)[0] < .2 && gradeColor(.8,.8,.8)[0] > .8);
assert(gradeColor(1,0,0)[0]>.9 && gradeColor(0,1,0)[1]>.9,'Checkpoint colours stay distinct');
const lut = createColorGradingLut();
assert.equal(lut.image.width,256);assert.equal(lut.image.height,128);
assert.equal(lut.image.data.byteLength,32**3*4);
assert.equal(lut.colorSpace,THREE.NoColorSpace);assert.equal(lut.minFilter,THREE.LinearFilter);
for(const [r,g,b] of [[0,0,0],[31,31,31],[17,11,23],[0,31,0],[31,0,0],[14,14,14]]){
 const x=(b%gradingSettings.columns)*32+r,y=Math.floor(b/gradingSettings.columns)*32+g;
 const i=(y*256+x)*4;
 assert.deepEqual(Array.from(lut.image.data.slice(i,i+4)),[...gradeColor(r/31,g/31,b/31).map(v=>Math.round(v*255)),255]);
}
lut.dispose();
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
moveFrame(0);moveFrame(15);assert.equal(motionCopies,2);assert.equal(motionDraws,2);
assert.equal(lastMotionMaterial.uniforms.shutterStrength.value,0,'Grade applies even at rest, without blur');
assert(lastMotionMaterial.fragmentShader.includes('gradeFrame')&&lastMotionMaterial.uniforms.colorLut.value.isDataTexture);
moveFrame(80);assert.equal(motionCopies,3);assert.equal(motionDraws,3);
assert(motionRenderer.autoClear);
assert(lastMotionMaterial.uniforms.shutterStrength.value>0);
assert.equal(lastMotionMaterial.uniforms.maxOffset.value,motionBlurSettings.maxOffset);
const delta=lastMotionMaterial.uniforms.currentToPrevious.value;
const viewPoint=new THREE.Vector4(1,0,-12,1), previous=viewPoint.clone().applyMatrix4(delta);
const current=viewPoint.clone().applyMatrix4(motionCamera.projectionMatrix);
assert(Math.abs(previous.x/previous.w-current.x/current.w)>0.0001,'Real camera movement changes projected screen position');
moveFrame(90,true);assert.equal(motionCopies,4);assert.equal(lastMotionMaterial.uniforms.shutterStrength.value,0);
moveFrame(90);assert.equal(motionCopies,5);assert.equal(lastMotionMaterial.uniforms.shutterStrength.value,0);
motion.setReduced(true);moveFrame(90);moveFrame(90);assert.equal(motionCopies,5);
assert.equal(motionDisposed,1,'Reduced graphics free the framebuffer texture');
motion.setReduced(false);moveFrame(90);moveFrame(90);assert.equal(motionCopies,7);assert(lastMotionMaterial.uniforms.shutterStrength.value>0);
motion.resize(844,390);assert.equal(motionDisposed,2);
glError=1282;moveFrame(90);assert.equal(motionCopies,8);assert.equal(motionDraws,7);
moveFrame(90);assert.equal(motionCopies,8,'Failed GPU copy disables further final-pass attempts');
let lutDisposed=false;lastMotionMaterial.uniforms.colorLut.value.addEventListener('dispose',()=>lutDisposed=true);
motion.dispose();assert.equal(motionDisposed,3);assert(lutDisposed);
console.log('Color grading and motion blur checks passed: speed ramp, reprojection, projected car protection, cuts, reduced mode, copy fallback and disposal.');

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
const sky = createSky(atmosphere);
assert(sky.userData.isSky && !sky.frustumCulled && !sky.material.depthWrite);
assert(sky.material.uniforms.sunDirection.value.distanceTo(new THREE.Vector3(...sunOffset).normalize()) < 1e-8);
assert(skySun.angularRadius > .01 && skySun.haloRadius > skySun.angularRadius);
const chase = new THREE.PerspectiveCamera(54,16/9,.1,280);
chase.position.set(0,4.2,9.2); chase.lookAt(0,1.75,-4.2); chase.updateMatrixWorld(true);
const sunOnScreen = chase.position.clone().addScaledVector(sky.material.uniforms.sunDirection.value,100).project(chase);
assert(Math.abs(sunOnScreen.x)<.95 && sunOnScreen.y<.98 && sunOnScreen.y>0,'Sun is in the default chase camera sky');
assert.equal(sky.material.uniforms.noiseMap.value,atmosphere.map);
assert.equal(sky.material.uniforms.wind.value,atmosphere.wind);
assert(sky.material.fragmentShader.includes('cloudUv'));
const { createHdrSkyTexture, sampleHdrSky, hdriDirection, hdrSkySettings, createHdrEnvironment } = load('hdr-sky');
assert.equal(createHdrEnvironment({capabilities:{isWebGL2:false},extensions:{has:()=>false}}),null,'Unsupported HDR hardware retains procedural sky');
const sunVector = new THREE.Vector3(...sunOffset).normalize();
const solar = sampleHdrSky(sunVector);
assert(solar.r>1 && solar.g>1,'Sun radiance is actually high dynamic range');
assert(sampleHdrSky(new THREE.Vector3(0,1,0)).r<1,'Sky ambient radiation is below the solar peak');
for(const v of [.1,.5,.9]) assert(hdriDirection(0,v).distanceTo(hdriDirection(1,v))<1e-8);
const sourceHdr=createHdrSkyTexture();
assert.equal(sourceHdr.type,THREE.HalfFloatType);
assert.equal(sourceHdr.colorSpace,THREE.LinearSRGBColorSpace);
assert.equal(sourceHdr.mapping,THREE.EquirectangularReflectionMapping);
assert.equal(sourceHdr.image.width,512);assert.equal(sourceHdr.image.height,256);
assert.equal(sourceHdr.image.data.length,512*256*4);
let hdrMax=0;for(let i=0;i<sourceHdr.image.data.length;i+=4)hdrMax=Math.max(hdrMax,THREE.DataUtils.fromHalfFloat(sourceHdr.image.data[i]));
assert(hdrMax>2 && hdrMax<=hdrSkySettings.sunRadiance,'Encoded half-float image retains solar energy above display range');
const hdrSky=createSky(atmosphere,sourceHdr);
assert.equal(hdrSky.material.uniforms.hdrImage.value,sourceHdr);assert.equal(hdrSky.material.uniforms.hdrEnabled.value,1);
assert(hdrSky.material.fragmentShader.includes('texture2D(hdrImage, hdriUv)'));
const {applySkyProfile}=load('sky'),{skyProfiles}=load('hdr-sky'),{courseWeather}=load('course-weather');
const clearHdr=createHdrSkyTexture('stunt');
const skyRay=new THREE.Vector3(.3,.4,-.8).normalize();
const originalSky=sampleHdrSky(skyRay),clearSky=sampleHdrSky(skyRay,new THREE.Color(),'stunt');
assert(clearSky.b/clearSky.r>originalSky.b/originalSky.r*1.35,'Clear Cumes sky is substantially bluer');
assert.notDeepEqual(clearHdr.image.data.slice(120000,120064),sourceHdr.image.data.slice(120000,120064),'Distinct HDR radiance, not only a flat sky tint');
assert(sampleHdrSky(sunVector,new THREE.Color(),'stunt').r>1,'Clear profile retains actual HDR sun energy');
applySkyProfile(hdrSky,'stunt',clearHdr,false);
assert.equal(hdrSky.material.uniforms.hdrImage.value,clearHdr);
assert.equal(hdrSky.material.uniforms.zenith.value.getHexString(),skyProfiles.stunt.zenith.slice(1));
assert.equal(hdrSky.material.uniforms.cloudAmount.value,skyProfiles.stunt.cloudAmount);
assert(hdrSky.material.uniforms.sunDirection.value.distanceTo(sunVector)<1e-8,'Static baked sun direction is preserved');
applySkyProfile(hdrSky,'stunt',clearHdr,true);assert.equal(hdrSky.material.uniforms.cloudAmount.value,0);
applySkyProfile(hdrSky,'serra',sourceHdr,false);assert.equal(hdrSky.material.uniforms.hdrImage.value,sourceHdr);
assert.equal(hdrSky.material.uniforms.cloudAmount.value,1);
for(const reduced of [false,true]){
  const old=courseWeather(false,reduced),next=courseWeather(true,reduced);
  assert(next.far>old.far&&next.fogDensity<old.fogDensity*.5&&next.mistScale<old.mistScale);
  assert.notEqual(next.fogColor,old.fogColor);
}
clearHdr.dispose();console.log('Clear day checks: blue HDRI, clear sky gradient, reduced fog/mist, longer camera range, default profile restored.');

hdrSky.geometry.dispose();hdrSky.material.dispose();sourceHdr.dispose();
console.log('HDRI checks passed: equirectangular seam, real HDR half-floats, visible sky sampler and unsupported hardware fallback.');
let atmosphereDisposed=false;atmosphere.map.addEventListener('dispose',()=>atmosphereDisposed=true);
sky.geometry.dispose(); sky.material.dispose(); atmosphere.dispose();assert(atmosphereDisposed);
console.log('Atmosphere checks passed: seeded seamless fBm, shared sky/mist texture, animated wind and disposal.');
console.log('Sky checks passed: world-fixed sun, shared direction and chase-camera visibility.');

// Expanded scenery of Rota dos Cumes: two actual materials, flat water and varied geometry.
const { stuntDirtAt, stuntDirtSections, stuntPuddles, puddleCenter, puddleEdge, puddleSides, stuntWaterLevel } = load('stunt-surfaces');
const { stuntHeightAt, stuntSamples, clearOfStuntRoute } = load('stunt-course');
const { stuntMeadowHeight, stuntGroundGrid } = load('stunt-landscape');
const { createStuntScene } = load('stunt-scene');
const { stuntPeaks,horizonPeaks,peakGeometry }=load('stunt-mountains');
assert(stuntPeaks.length<=7&&stuntPeaks.every(p=>p[3]<45),'Only small rounded hills near the route');
assert(horizonPeaks.length>=10&&horizonPeaks.length<=18,'Sparse distant ridges leave a clear skyline');
assert(horizonPeaks.every(p=>clearOfStuntRoute(p[0],p[1],p[2]+250)&&p[3]>140),'Large mountains stay at least 250 m from the course edge');
for(const p of [...stuntPeaks,...horizonPeaks])assert(clearOfStuntRoute(p[0],p[1],p[2]+17),'Scenic mountains must not intersect the driving corridor');
const peakTest=['high','medium','low'].map(t=>peakGeometry(stuntPeaks[0],131,t));
assert(peakTest[0].index.count>peakTest[1].index.count*3&&peakTest[1].index.count>peakTest[2].index.count*3);
for(const g of peakTest){assert(g.boundingSphere.radius>100);g.dispose();}
assert.equal(stuntDirtSections.length,4);
assert(stuntDirtAt(40)&&stuntDirtAt(400)&&!stuntDirtAt(10)&&!stuntDirtAt(700));
assert(stuntPuddles.length>=6, 'Multiple coplanar puddles must remain after filtering ramps');
for(const puddle of stuntPuddles){
  const center=puddleCenter(puddle);
  assert(stuntHeightAt(center.x,center.z)<.001);
  for(let i=0;i<puddleSides;i++){
    const p=puddleEdge(puddle,i,1.14);
    assert(stuntHeightAt(p.x,p.z)<.001);
    assert(!clearOfStuntRoute(p.x,p.z,10),'Puddles stay inside the driving corridor');
  }
}
for(const p of stuntSamples.filter((_,i)=>i%20===0)) assert.equal(stuntMeadowHeight(p.x,p.z),-.025);
const sceneryTextures=createProceduralTextures();
for(const instancing of [true,false]){
  const stuntScene=createStuntScene(sceneryTextures,instancing), world=stuntScene.group;
  const range=world.getObjectByName('Cordilheiras da Rota dos Cumes');
  assert(range&&range.getObjectByName('Bosques do horizonte')&&range.getObjectByName('Relevo exterior'));
  const mountainMeshes=range.children.filter(m=>m.userData.peak===0);
  assert.equal(mountainMeshes.length,3);
  const road=world.getObjectByName('Pista dos Cumes');
  assert.equal(road.material.length,2);
  assert.equal(road.material[0].map,sceneryTextures.get('asphalt'));
  assert.equal(road.material[1].map,sceneryTextures.get('dirt'));
  assert.equal(road.geometry.groups.reduce((n,g)=>n+g.count,0),road.geometry.index.count);
  assert.equal(road.geometry.groups.filter(g=>g.materialIndex===1).length,4);
  const positions=road.geometry.getAttribute('position');
  let roughness=0;
  for(let i=0;i<positions.count;i+=3){
    const relief=positions.getY(i)-stuntHeightAt(positions.getX(i),positions.getZ(i))-.045;
    assert(Math.abs(relief)<.016,'Visual displacement does not change the collision profile');
    roughness=Math.max(roughness,Math.abs(relief));
  }
  assert(roughness>.003);
  const ground=world.getObjectByName('Terreno base dos Cumes').geometry.attributes.position;
  assert.equal(ground.count,(stuntGroundGrid.divisions+1)**2);
  assert([...Array(ground.count).keys()].some(i=>ground.getY(i)>.7));
  for(const name of ['Pinheiros da serra','Carvalhos','Bétulas','Choupos','Troncos de bétula','Blocos de granito','Lajes de xisto','Arenito erodido','Matos baixos']){
    const mesh=world.getObjectByName(name);
    assert(mesh,'Missing scenery: '+name);
    assert.equal(mesh.isInstancedMesh===true,instancing);
    assert(mesh.geometry.attributes.position.count>0);
  }
  const vegetation=world.getObjectByName('Vegetação rasteira procedural');
  assert.equal(vegetation.children.length,7,'Seven different types of procedural vegetation');
  const grass=world.getObjectByName('Relva baixa dos prados');
  assert(grass.userData.plantCount>2000,'Roadside grass is dense rather than a few isolated tufts');
  let plantTotal=0;
  for(const mesh of vegetation.children){
    assert(mesh.userData.plantCount>55,'Every species actually occurs repeatedly in the world');
    plantTotal+=mesh.userData.plantCount;
    assert(mesh.geometry.attributes.position.count>25&&mesh.material.normalMap&&mesh.material.roughnessMap);
    if(instancing){
      assert(mesh.isInstancedMesh);
      const matrix=new THREE.Matrix4(),point=new THREE.Vector3();
      for(let i=0;i<mesh.count;i+=Math.max(1,Math.floor(mesh.count/30))){
        mesh.getMatrixAt(i,matrix);point.setFromMatrixPosition(matrix);
        assert(clearOfStuntRoute(point.x,point.z,16),'Vegetation does not occupy road or ramp shoulders');
      }
    }
  }
  assert(plantTotal>4000);
  if(instancing){
    const near=world.getObjectByName('Pinheiros da serra'),far=world.getObjectByName('Pinheiros da serra (distância)');
    assert(near.geometry.index.count>far.geometry.index.count*3,'High detail foliage is genuine tessellated geometry');
    assert(!near.material.flatShading&&near.material.vertexColors,'Tree curvature is smooth and colour variation is retained');
    assert(!near.castShadow&&far.castShadow&&far.count===far.userData.treeCount,'Only economical proxy trees cast the static baked shadows');
    let total=0;
    for(const name of ['Pinheiros da serra','Carvalhos','Bétulas','Choupos']){
      const a=world.getObjectByName(name),b=world.getObjectByName(name+' (distância)');
      assert(a.geometry.index.count/3>1800&&a.geometry.index.count>b.geometry.index.count*3);
      total+=b.count;const m=new THREE.Matrix4();b.getMatrixAt(0,m);assert(new THREE.Vector3().setFromMatrixScale(m).y>=9.5);
    }
    assert(total>=150);
    const m=new THREE.Matrix4();far.getMatrixAt(0,m);
    const cameraPos=new THREE.Vector3().setFromMatrixPosition(m);
    stuntScene.updateLandscape(cameraPos,false);assert(near.count>0&&near.visible);
    assert(near.count+far.count<=far.userData.treeCount,'A tree is not rendered twice');
    stuntScene.updateLandscape(new THREE.Vector3(-500,2,-500),true);assert.equal(near.count,0);assert.equal(far.count,0);
  }
  if(instancing){
    const cameraPos=new THREE.Vector3(450,4,125);
    stuntScene.updateLandscape(cameraPos,false);
    const normal=vegetation.children.reduce((sum,m)=>sum+m.count,0);
    assert(normal>590&&normal<plantTotal*.35,'Only nearby vegetation is active, not the entire map');
    stuntScene.updateLandscape(cameraPos,true);
    const reduced=vegetation.children.reduce((sum,m)=>sum+m.count,0);
    assert(reduced<normal*.8&&reduced>158,'Reduced graphics also retains nearby vegetation');
    stuntScene.updateLandscape(new THREE.Vector3(-500,2,-500),false);
    assert.equal(vegetation.children.reduce((sum,m)=>sum+m.count,0),0);
    console.log('Vegetation: '+plantTotal+' procedural plant clumps; '+normal+' near the initial camera, '+reduced+' reduced.');
  }

  const water=world.getObjectByName('Poças de chuva e margens húmidas');
  const shore=world.getObjectByName('Margens de terra e asfalto encharcadas');
  assert.equal(water.geometry.groups.length,2,'Shallow water is batched by underlying pavement');
  assert.equal(shore.geometry.groups.length,2);
  assert.equal(shore.geometry.attributes.color.itemSize,4,'Wet margins fade with vertex alpha');
  assert(shore.geometry.attributes.color.array.some((v,i)=>i%4===3&&v===0));
  for(const [i,material] of water.material.entries()){
    assert(material.isMeshPhysicalMaterial&&material.metalness===0&&Math.abs(material.ior-1.333)<.001);
    assert.equal(material.map,sceneryTextures.get(i===0?'asphalt':'dirt'));
    assert.equal(material.normalMap,sceneryTextures.getWaterMaps().normal);
    assert.equal(material.roughnessMap,sceneryTextures.getWaterMaps().roughness);
    assert(water.userData.bakedReceiver&&water.receiveShadow&&material.fog);
  }
  for(const [i,material] of shore.material.entries()){
    assert.equal(material.map,sceneryTextures.get(i===0?'asphalt':'dirt'));
    assert(material.transparent&&!material.depthWrite&&material.normalMap&&material.roughnessMap);
  }
  assert.equal(water.geometry.attributes.position.count,stuntPuddles.length*(puddleSides*2+1));
  assert(water.geometry.attributes.normal.getY(0)>.9);
  stuntScene.updateLandscape(new THREE.Vector3(stuntPeaks[0][0],5,stuntPeaks[0][1]),false);
  assert(mountainMeshes[0].visible&&!mountainMeshes[1].visible&&!mountainMeshes[2].visible);
  stuntScene.updateLandscape(new THREE.Vector3(-1200,5,-1200),true);
  assert(!mountainMeshes[0].visible&&!mountainMeshes[1].visible&&mountainMeshes[2].visible);
  world.traverse(o=>{if(o.isMesh){o.geometry.dispose();(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());if(o.isInstancedMesh)o.dispose();}});
}
const maps=sceneryTextures.getWaterMaps();
const { waterMapPixels, waterMapSize }=load('procedural-textures');
const generated=waterMapPixels();
assert.equal(maps.normal.colorSpace,THREE.NoColorSpace);
assert.equal(maps.roughness.colorSpace,THREE.NoColorSpace);
assert.equal(generated.normal.length,waterMapSize**2*4);
assert(new Set(generated.normal.filter((_,i)=>i%4===0)).size>5,'Water normal map contains procedural ripple detail');
assert(new Set(generated.roughness.filter((_,i)=>i%4===1)).size>20,'Water roughness has spatial variation');
for(let i=0;i<generated.normal.length;i+=4){
  const len=Math.hypot(generated.normal[i]/127.5-1,generated.normal[i+1]/127.5-1,generated.normal[i+2]/127.5-1);
  assert(Math.abs(len-1)<.015);
}
const puddleMirror = createPlanarReflection(sceneryTextures);
const puddlePos=puddleCenter(stuntPuddles[0]);
puddleMirror.update(new THREE.Vector3(puddlePos.x,0,puddlePos.z),true);
assert(puddleMirror.mesh.visible);
assert.equal(puddleMirror.mesh.position.y,stuntWaterLevel);
assert(puddleMirror.mesh.material.fog);
assert.equal(puddleMirror.mesh.material.uniforms.waterMode.value,1);
assert.equal(puddleMirror.mesh.material.uniforms.waterNormal.value,maps.normal);
assert.equal(puddleMirror.mesh.material.uniforms.waterRoughness.value,maps.roughness);
assert(puddleMirror.mesh.material.fragmentShader.includes('0.0204'));
assert(puddleMirror.mesh.material.fragmentShader.includes('#include <fog_fragment>'));
const waterOffset=maps.normal.offset.clone();
puddleMirror.update(new THREE.Vector3(puddlePos.x,0,puddlePos.z),true,.1);
assert(!maps.normal.offset.equals(waterOffset));
assert(puddleMirror.mesh.geometry.getAttribute('normal').getZ(0)>.9,'Reflection triangles face the camera above the water');
const activeGeometry=puddleMirror.mesh.geometry;
puddleMirror.setReduced(true);assert(!puddleMirror.mesh.visible);
puddleMirror.setReduced(false);assert(puddleMirror.mesh.visible);
puddleMirror.update(new THREE.Vector3(0,0,0),false);
assert(puddleMirror.mesh.visible&&puddleMirror.mesh.geometry!==activeGeometry);
assert.equal(puddleMirror.mesh.material.uniforms.waterMode.value,0);
puddleMirror.dispose();sceneryTextures.dispose();
console.log('Rota dos Cumes landscape checks passed: four dirt sections, '+stuntPuddles.length+' puddles, displaced meadow, four tree types and three rock types, both GPU and fallback batches.');
