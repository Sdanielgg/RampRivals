/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');
const ts = require('typescript');
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name).exports;
  const filename = path.resolve(__dirname, '../src/game', name + '.ts');
  const mod = new Module(filename, module); mod.filename = filename; mod.paths = module.paths; cache.set(name, mod);
  mod.require = request => request.startsWith('./') ? load(request.slice(2)) : Module.prototype.require.call(mod, request);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
  return mod.exports;
}

const THREE=require('three'),{Vec3,RaycastResult}=require('cannon-es');
const {cityCourse,cityLength,cityRoadSamples,cityPointAt,cityHeightAt,cityGates,cityJumps,cityTerrains,cityBuildings,cityBarriers,citySigns,cityStreetLamps,citySpawn}=load('city-course');
const {cityTrees,cityTerraces,cityBins,citySignals,cityOnSidewalk,cityStreetColliders}=load('city-streets');
const {createTreeGeometry}=load('tree-geometry');
const {cityCurves,cityRadius,citySidewalks}=load('city-course');
const {createPhysics,createPhysicsWorld,emptyControls}=load('physics'),{createChallengeRun}=load('challenge-run'),{createCityScene}=load('city-scene'),{createProceduralTextures}=load('procedural-textures'),{courseWeather}=load('course-weather'),{sampleHdrSky}=load('hdr-sky');
assert(cityLength>1800&&cityLength<2400);assert.equal(cityRadius,36);assert.equal(cityCurves.length,8);assert(citySidewalks.length===30);assert.equal(cityCourse.laps,3);assert.equal(cityJumps.length,6);assert(cityGates.length>=9&&cityGates.length<=14);
const p=cityPointAt(0),last=cityPointAt(cityLength);assert(Math.hypot(p.x-last.x,p.z-last.z)<1e-8);
for(const p of cityRoadSamples){
 assert(Math.abs(Math.hypot(p.dx,p.dz)-1)<1e-8);
 for(const b of cityBuildings){const d=Math.hypot(Math.max(0,Math.abs(p.x-b.x)-b.width/2),Math.max(0,Math.abs(p.z-b.z)-b.depth/2));assert(d>10.1,'Building obstructs route');}
 for(const b of cityBarriers){const dx=p.x-b.x,dz=p.z-b.z,s=Math.sin(b.yaw),c=Math.cos(b.yaw),localX=dx*c-dz*s,localZ=dx*s+dz*c;assert(Math.abs(localX)>9.1||Math.abs(localZ)>b.length/2+9.1,'Barrier obstructs route');}
}
// The new corner has continuous entry/exit curvature; the inner pavement
// never covers the road, and street fixtures are outside the driving lane.
for(const c of cityCurves){
 const a=cityPointAt(c.start),b=cityPointAt(c.start+.05),p=cityPointAt(c.start+c.length-.05),q=cityPointAt(c.start+c.length);
 assert(Math.hypot(a.dx-b.dx,a.dz-b.dz)<.0002&&Math.hypot(p.dx-q.dx,p.dz-q.dz)<.0002,'Smooth curve tangents');
}
for(let i=0;i<cityRoadSamples.length;i+=3){const p=cityRoadSamples[i];for(const s of [-1,1])assert(!cityOnSidewalk(p.x+p.nx*s*9.5,p.z+p.nz*s*9.5),'No sidewalk overlap at curved road edge');}
assert(cityTrees.length>80&&cityTerraces.length>10&&cityBins.length>40&&citySignals.length>30);
for(const c of cityStreetColliders){assert(cityOnSidewalk(c.x,c.z));assert(cityRoadSamples.every(p=>Math.hypot(p.x-c.x,p.z-c.z)>10.0),'Fixture outside racing lane');}
const autumn=createTreeGeometry('oak',true,'autumn'),summer=createTreeGeometry('oak',true);
const leafColors=autumn.leaves.getAttribute('color'),summerColors=summer.leaves.getAttribute('color');
let warm=0;for(let i=0;i<leafColors.count;i++)if(leafColors.getX(i)>leafColors.getY(i)*1.15&&leafColors.getX(i)>leafColors.getZ(i)*2)warm++;
assert(warm>leafColors.count*.8&&leafColors.getX(14)!==summerColors.getX(14),'Actual autumn palette without changing summer trees');
autumn.wood.dispose();autumn.leaves.dispose();summer.wood.dispose();summer.leaves.dispose();
const world=createPhysicsWorld('city');
for(const f of cityJumps)for(const d of [.25,f.approach*.42,f.approach,f.approach+f.descent*.4,f.approach+f.descent-.2])for(const l of [-8.7,0,8.7,12.2]){
 const p=f.origin,x=p.x+p.dx*d+p.nx*l,z=p.z+p.dz*d+p.nz*l;
 const hit=new RaycastResult();assert(world.raycastClosest(new Vec3(x,25,z),new Vec3(x,-2,z),{},hit));assert(Math.abs(hit.hitPointWorld.y-cityHeightAt(x,z))<.001,'Ramp height agrees with Cannon '+f.name);
}
for(const b of cityBuildings.filter((_,i)=>i%7===0)){
 const hit=new RaycastResult();assert(world.raycastClosest(new Vec3(b.x,b.height+5,b.z),new Vec3(b.x,-2,b.z),{},hit));assert(Math.abs(hit.hitPointWorld.y-b.height)<.001,'Solid building');
}
for(const b of cityBarriers.filter((_,i)=>i%3===0)){
 const hit=new RaycastResult();assert(world.raycastClosest(new Vec3(b.x,b.y+3,b.z),new Vec3(b.x,-2,b.z),{},hit));assert(Math.abs(hit.hitPointWorld.y-(b.y+.48))<.001,'Solid barrier');
}
for(const t of cityTrees.filter((_,i)=>i%12===0)){
 const hit=new RaycastResult();assert(world.raycastClosest(new Vec3(t.x+.68,2,t.z),new Vec3(t.x+.68,-1,t.z),{},hit));
 assert(Math.abs(hit.hitPointWorld.y-.35)<.005,'Tree planter has the real physical footprint');
}
console.log('Street furniture:',{trees:cityTrees.length,terraces:cityTerraces.length,bins:cityBins.length,signals:citySignals.length,colliders:cityStreetColliders.length,curves:cityCurves.length});
const run=createChallengeRun({},'city');run.start('rally');run.step(3,citySpawn);
function cross(gate,reverse=false,lateral=0){
 const pos=d=>({x:gate.x+gate.dx*(reverse?-d:d)+gate.nx*lateral,z:gate.z+gate.dz*(reverse?-d:d)+gate.nz*lateral,y:cityHeightAt(gate.x,gate.z)+1});
 run.step(1/60,pos(-2));return run.step(1/60,pos(2));
}
cross(cityGates.at(-1));cross(cityGates[0],true);cross(cityGates[0],false,25);assert.equal(run.status().passed,0);const elapsed=run.status().elapsed;assert(run.recover());assert.equal(run.status().elapsed,elapsed);
for(let lap=1;lap<=3;lap++){for(const gate of cityGates)cross(gate);assert.equal(run.status().passed,lap*cityGates.length);assert.equal(run.status().phase,lap<3?'running':'finished');}
console.log('Circuit:',Math.round(cityLength),'m,',cityGates.length,'gates/lap, 3 ordered laps,',cityJumps.length,'ramps,',cityTerrains.length,'heightfield tiles,',cityBuildings.length,'solid buildings,',citySigns.length,'neon signs.');
const car=createPhysics('rally',undefined,'city'),launch=cityJumps[0],f=launch.origin;
car.reset({x:f.x-f.dx*28,z:f.z-f.dz*28,y:1.5,yaw:Math.atan2(-f.dx,-f.dz)});
for(let i=0;i<120;i++)car.step(1/60,{...emptyControls(),brake:true});
let air=0,longest=0,landed=false,flight=false;
for(let tick=0;tick<1100;tick++){
 car.step(1/60,{...emptyControls(),throttle:true});
 const s=car.getStuntSample(),d=(s.position.x-f.x)*f.dx+(s.position.z-f.z)*f.dz;
 if(d>launch.approach-9&&!s.wheels&&!s.bodyContact){air+=1/60;longest=Math.max(longest,air);if(air>.3)flight=true;}
 else if(s.wheels>=3){if(flight&&d>launch.approach){landed=true;break;}air=0;}
 if(d>launch.approach+launch.descent+40)break;
}
assert(longest>.5&&landed,'A real vehicle launches and lands');console.log('Physical jump:',longest.toFixed(2),'s airborne.');car.dispose();
const weather=courseWeather('city',false);assert(weather.sunIntensity<1&&weather.hemiIntensity<1&&weather.mistScale===0);
for(const reduced of [false,true]){const cityWeather=courseWeather('city',reduced),original=courseWeather(false,reduced);assert.equal(cityWeather.fogDensity,original.fogDensity);assert.notEqual(cityWeather.fogColor,original.fogColor);assert(cityWeather.far>original.far);}
assert.equal(courseWeather(true,false).fogDensity,.00125);assert.equal(courseWeather(true,true).fogDensity,.00185);
assert(sampleHdrSky(new THREE.Vector3(0,1,0),new THREE.Color(),'city').getHSL({}).l<.1);
const tex=createProceduralTextures(true),city=createCityScene(tex,true);
const {createPlanarReflection,reflectionNear}=load('planar-reflection'),{cityReflectionMaskAt,cityReflectionHeight}=load('city-reflection');
const mirror=createPlanarReflection(tex),initialTarget=mirror.mesh.getRenderTarget();
const spawn=cityPointAt(6);assert(cityReflectionMaskAt(spawn.x,spawn.z)>.8);
for(const jump of cityJumps){const peak=cityPointAt(jump.distance+jump.approach);assert.equal(cityReflectionMaskAt(peak.x,peak.z),0,'No reflection on an elevated ramp');}
const building=cityBuildings[0];assert.equal(cityReflectionMaskAt(building.x,building.z),0);assert(reflectionNear(spawn.x,spawn.z,'city'));
mirror.update(new THREE.Vector3(spawn.x,1,spawn.z),'city');assert(mirror.mesh.visible&&mirror.mesh.position.y===cityReflectionHeight);assert.equal(mirror.mesh.material.uniforms.waterMode.value,2);assert(mirror.mesh.material.uniforms.cityWetMask.value.isTexture);assert.equal(mirror.mesh.getRenderTarget(),initialTarget);
mirror.setQuality(2);assert.equal(initialTarget.width,192);assert.equal(mirror.mesh.material.uniforms.reflectionTexel.value.x,1/192);mirror.setReduced(true);assert(!mirror.mesh.visible);mirror.setReduced(false);mirror.update(new THREE.Vector3(0,0,0),false);assert.equal(mirror.mesh.material.uniforms.waterMode.value,0);assert(mirror.mesh.visible);mirror.dispose();
assert.equal(weather.fogColor,'#1b2940');console.log('City planar mirror: street mask, no raised ramps/buildings, adaptive shared target and mode restoration.');
city.group.visible=true;city.update(0);city.updateLandscape(new THREE.Vector3(citySpawn.x,4,citySpawn.z),false,0);city.refresh();city.updateLights(new THREE.Vector3(citySpawn.x,1,citySpawn.z),new THREE.Quaternion(),false);
const {cityTextureKinds,citySurfacePixels,sampleCitySurface,projectCityUV,createCitySurfaceMaps}=load('city-surface-textures');
assert.equal(cityTextureKinds.length,9);
for(const kind of cityTextureKinds){const p=citySurfacePixels(kind);assert.equal(p.color.length,128*128*4);assert(new Set(p.color.filter((_,i)=>i%4===0)).size>8);assert(p.normal.some((v,i)=>i%4===0&&v!==128));assert.deepEqual(p,citySurfacePixels(kind));const a=sampleCitySurface(kind,.157,.381),b=sampleCitySurface(kind,1.157,-.619);for(const k of ['color','roughness','height'])assert(Math.abs(a[k]-b[k])<1e-6);}
assert(sampleCitySurface('wetAsphalt',.4,.4).roughness<sampleCitySurface('paving',.4,.4).roughness);
const plane=new THREE.PlaneGeometry(4.8,4.8);plane.rotateX(-Math.PI/2);projectCityUV(plane,2.4);assert(Math.abs(plane.attributes.uv.getX(0)-plane.attributes.uv.getX(1))===2);plane.dispose();
const kinds=new Set();let urbanAtlas=0,metricInstances=0;city.group.traverse(o=>{if(o.isMesh&&o.userData.citySurface){kinds.add(o.userData.citySurface);if(o.material.map===city.surfaceMaps.atlas.texture)urbanAtlas++;if(o.isInstancedMesh&&o.material.customProgramCacheKey().includes('city-metric-instance-uv'))metricInstances++;}});
assert.equal(kinds.size,9);assert(urbanAtlas>50&&metricInstances>0,'Urban atlas and metric instanced facade UVs');
const fallbackMaps=createCitySurfaceMaps(false),fallbackMesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());fallbackMaps.apply(fallbackMesh,'brick');assert(fallbackMesh.material.map!==fallbackMesh.material.normalMap&&fallbackMesh.material.map!==fallbackMesh.material.roughnessMap);fallbackMaps.dispose();fallbackMesh.geometry.dispose();fallbackMesh.material.dispose();
console.log('Urban texture checks:',[...kinds],urbanAtlas,'atlas batches,',metricInstances,'metric instanced batches.');
const {rainCapacity,rainReducedCapacity}=load('city-rain');
const rain=city.rain,rg=rain.mesh.geometry,rm=rain.mesh.material;
assert(rain.mesh.userData.isRainParticle&&!rain.mesh.frustumCulled&&!rain.mesh.castShadow&&rm.fog&&rm.depthTest&&!rm.depthWrite&&rm.transparent);
assert.equal(rg.getAttribute('rainSeed').count,rainCapacity*4);assert(rg.index.array instanceof Uint16Array);assert.equal(rg.drawRange.count,rainCapacity*6);
assert.equal(rm.uniforms.streetLightMap.value,city.lighting.lightmap);assert(rm.vertexShader.includes('rainTime')&&rm.vertexShader.includes('cameraPosition')&&rm.fragmentShader.includes('fog_fragment'));
const seedVersion=rg.getAttribute('rainSeed').version,positionVersion=rg.getAttribute('position').version;
const initialTime=rm.uniforms.rainTime.value;rain.advance(.05,false,0);assert(rm.uniforms.rainTime.value>initialTime);
rain.advance(.05,false,1);assert.equal(rain.count,5400);rain.advance(.05,false,2);assert.equal(rain.count,4000);rain.advance(.05,true);assert.equal(rain.count,rainReducedCapacity);
assert.equal(rg.drawRange.count,rainReducedCapacity*6);rain.advance(.05,false,0);assert.equal(rain.count,rainCapacity);
assert.equal(rg.getAttribute('rainSeed').version,seedVersion);assert.equal(rg.getAttribute('position').version,positionVersion);
console.log('GPU rain: static Uint16 particles, shader-only motion, adaptive density, street lighting, fog and depth.');
let meshes=0,instances=0,emissives=0,points=0,spots=0,atlas=0,baked=0;
city.group.traverse(o=>{if(o.isMesh){meshes++;if(o.isInstancedMesh)instances+=o.count;for(const m of Array.isArray(o.material)?o.material:[o.material]){if(m.emissiveIntensity>1&&m.emissive?.getHex()!==0)emissives++;if(m.map===tex.getSurfaceAtlas().texture)atlas++;if(m.lightMap===city.lighting.lightmap)baked++;}}if(o.isPointLight&&o.visible)points++;if(o.isSpotLight&&o.visible)spots++;});
assert(meshes>100&&instances>1000&&emissives>30&&atlas>5&&baked>2);assert(city.group.getObjectByName('Árvores de outono da cidade'));let high=0;city.group.traverse(o=>{if(o.isInstancedMesh&&o.userData.treeLOD==='high'&&o.visible)high+=o.count;});assert(high>0,'High-detail autumn trees near the camera');assert(points>0&&points<=5&&spots===2);
city.updateLights(new THREE.Vector3(citySpawn.x,1,citySpawn.z),new THREE.Quaternion(),true);city.updateLandscape(new THREE.Vector3(citySpawn.x,4,citySpawn.z),true,1);city.refresh();
let reducedPoints=0,reducedSpots=0;city.group.traverse(o=>{if(o.isPointLight&&o.visible)reducedPoints++;if(o.isSpotLight&&o.visible)reducedSpots++;});
assert(reducedPoints<=2&&reducedSpots===1);assert(city.cityOcclusion.occluderCount===cityBuildings.length&&city.cityOcclusion.candidateCount>0);
console.log('Scene:',{meshes,instances,emissives,points,spots,atlas,baked,occluders:city.cityOcclusion.occluderCount,candidates:city.cityOcclusion.candidateCount,streetlights:cityStreetLamps.length});
if(process.argv.includes('--lap')){
 const trial=createChallengeRun({},'city'),racer=createPhysics('rally',undefined,'city');racer.reset(citySpawn);
 for(let i=0;i<180;i++)racer.step(1/60,{...emptyControls(),brake:true});
 trial.start();trial.step(3,racer.chassis.position);
 let cursor=0,lastPassed=0;
 const forwardAxis=new Vec3(0,0,-1);
 for(let tick=0;tick<22000;tick++){
  const position=racer.chassis.position;
  let closest=cursor,distance=Infinity;
  for(let i=Math.max(0,cursor-5);i<cursor+26;i++){
   const point=cityRoadSamples[i%cityRoadSamples.length],d=Math.hypot(point.x-position.x,point.z-position.z);
   if(d<distance){distance=d;closest=i;}
  }
  cursor=Math.max(cursor,closest);
  const target=cityRoadSamples[(cursor+10)%cityRoadSamples.length],forward=racer.chassis.quaternion.vmult(forwardAxis);
  const desired=Math.atan2(-(target.x-position.x),-(target.z-position.z)),yaw=Math.atan2(-forward.x,-forward.z),angle=Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw)),speed=racer.chassis.velocity.length();
  const limit=Math.abs(angle)>.3?8.5:14;
  racer.step(1/60,{...emptyControls(),left:angle>.04,right:angle<-.04,throttle:speed<limit,brake:speed>limit+1});
  const status=trial.step(1/60,position);
  if(status.passed!==lastPassed){lastPassed=status.passed;console.log('Physical city checkpoint',lastPassed,'at',cursor,'m');}
  if(status.lap===2){console.log('Physical city lap complete',status.elapsed.toFixed(2),'s');break;}
 }
 assert.equal(trial.status().lap,2,'A real car completes the full urban route');racer.dispose();
}
if(process.argv.includes('--mobile')){
 const mobile=createCityScene(tex,true,true);mobile.group.visible=true;
 function visibleBatchCounts(c,d){
  const pt=cityPointAt(d),next=cityPointAt(d+18);
  const camera=new THREE.PerspectiveCamera(54,2556/1179,.1,460);
  camera.position.set(pt.x-pt.dx*9,cityHeightAt(pt.x,pt.z)+4.2,pt.z-pt.dz*9);
  camera.lookAt(next.x,cityHeightAt(next.x,next.z)+1.75,next.z);camera.updateMatrixWorld(true);
  c.updateLandscape(camera.position,true,2);c.refresh();c.group.updateMatrixWorld(true);
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let draws=0,triangles=0,neon=0;
  c.group.traverseVisible(o=>{if(o.isMesh&&(!o.frustumCulled||frustum.intersectsObject(o))){draws++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);if(o.material.emissiveIntensity>1)neon++;}});
  return {draws,triangles,neon};
 }
 const samples=[6,70,190,360,600,840,1150,1590];
 const base=samples.map(d=>visibleBatchCounts(city,d)),phone=samples.map(d=>visibleBatchCounts(mobile,d));
 let baseTotal=base.reduce((t,v)=>t+v.draws,0),phoneTotal=phone.reduce((t,v)=>t+v.draws,0);
 console.log('Mobile vs desktop camera-selected batches (not GPU timing):',JSON.stringify({base,phone,baseTotal,phoneTotal}));
 assert(phoneTotal<baseTotal*.8,'Mobile static batching reduces visible batch count');
 assert(phone.some(v=>v.neon>0),'Neon remains visible');
 assert(mobile.cityOcclusion.occluderCount===cityBuildings.length);
 mobile.lighting.dispose();mobile.surfaceMaps.dispose();
}

if(process.argv.includes('--fallback')){
 const fallback=createCityScene(tex,false);fallback.group.visible=true;let instances=0,meshes=0;
 fallback.group.traverse(o=>{if(o.isInstancedMesh)instances++;if(o.isMesh){meshes++;assert(o.geometry.getAttribute('position').count>0);}});
 assert.equal(instances,0);assert(meshes>100&&fallback.cityOcclusion.candidateCount>0);assert.equal(fallback.rain.count,rainCapacity);
 console.log('CPU fallback:',meshes,'sector/mesh batches without instancing.');
 fallback.lighting.dispose();fallback.surfaceMaps.dispose();
}
city.lighting.dispose();city.surfaceMaps.dispose();tex.dispose();console.log('PASS city layout, real collisions, ramps, gates, night weather, neon, baked lighting, instancing, occlusion and light budget.');
