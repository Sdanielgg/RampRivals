/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name).exports;const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;}
const {createValleyScene}=load('valley-scene'),{createProceduralTextures}=load('procedural-textures'),{createPlanarReflection,reflectionNear}=load('planar-reflection');
const {valleyCenterX:X,valleyBridgeZ:Z,valleyWaterLevel,valleyPointAt,valleyHeightAt,valleyLength,valleyGates,valleyBakeBounds,valleySunOffset}=load('valley-course');
const {skyProfiles,skySunDirection,sampleHdrSky}=load('hdr-sky'),{courseWeather}=load('course-weather');
const {collectStaticCasters,createBakedLighting,applyBakedLighting}=load('baked-lighting');
const textures=createProceduralTextures(true),weather=courseWeather('valley',false);
assert(weather.sunIntensity>1&&skyProfiles.valley.diskRadius>.025&&skySunDirection('valley').y<.3);
assert(sampleHdrSky(skySunDirection('valley'),new THREE.Color(),'valley').r>1,'Sun radiance survives HDR generation');
const mirror=createPlanarReflection(textures);mirror.update(new THREE.Vector3(X-100,34,Z),'valley');
assert(mirror.mesh.visible&&mirror.mesh.position.y===valleyWaterLevel);assert.equal(mirror.mesh.material.uniforms.riverMode.value,1);assert(reflectionNear(X-200,0,'valley'));
mirror.update(new THREE.Vector3(0,0,0),false);assert.equal(mirror.mesh.material.uniforms.riverMode.value,0);mirror.dispose();
function analyze(mobile){
 const start=performance.now(),course=createValleyScene(textures,true,mobile);course.group.visible=true;course.update(0);
 let high=0,all=0,frozen=0,flowers=0,water=0,bridge=0;
 const kinds=new Set(),surfaceKinds=new Set();
 course.group.traverse(o=>{if(o.isMesh){all++;if(o.userData.courseSurface){surfaceKinds.add(o.userData.courseSurface);assert.equal(o.material.map,course.surfaceMaps.atlas.texture);assert(o.geometry.attributes.uv);}if(!o.matrixAutoUpdate&&!o.matrixWorldAutoUpdate)frozen++;if(o.userData.treeLOD==='high')high++;if(o.userData.valleyPlant){kinds.add(o.userData.valleyPlant);if(o.userData.valleyPlant==='wildflowers')flowers+=o.count;}if(o.userData.valleyWater)water++;if(o.name==='Tabuleiro da ponte')bridge++;assert(o.geometry.attributes.position.count>0);}});
 assert.deepEqual([...surfaceKinds].sort(),['autumnSoil','dryAsphalt','gravel','stratifiedRock','weatheredConcrete','weatheredSteel','wornPaint']);assert.equal(kinds.size,7);assert(flowers>300&&water===1&&bridge>=12,'Detailed autumn flowers, water and two actual bridges');
 assert(mobile?high===0&&frozen===all:high>0);
 const casters=collectStaticCasters(course.group);assert(casters.length>0);
 const baked=createBakedLighting(casters,'valley',valleyBakeBounds,valleySunOffset);applyBakedLighting(course.group,baked);
 let receivers=0;course.group.traverse(o=>{if(o.isMesh&&o.userData.bakedReceiver){receivers++;assert(o.geometry.attributes.uv1);}});assert(receivers>10);
 const cam=new THREE.PerspectiveCamera(68,2556/1179,.1,weather.far),samples=[];
 for(let i=0;i<16;i++){
  const d=10+i*valleyLength/16,p=valleyPointAt(d),next=valleyPointAt(d+18);
  cam.position.set(p.x-p.dx*9.2,valleyHeightAt(p.x,p.z)+4.2,p.z-p.dz*9.2);cam.lookAt(next.x,valleyHeightAt(next.x,next.z)+1.4,next.z);cam.updateMatrixWorld(true);
  course.updateLandscape(cam.position,mobile,2);course.refresh();course.group.updateMatrixWorld(true);
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  let draws=0,triangles=0;course.group.traverseVisible(o=>{if(o.isMesh&&(!o.frustumCulled||frustum.intersectsObject(o))){const n=o.isInstancedMesh?o.count:1;if(!n)return;draws+=Array.isArray(o.material)?o.geometry.groups.length:1;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*n;}});
  samples.push({draws,triangles});
 }
 const avg=k=>Math.round(samples.reduce((v,s)=>v+s[k],0)/samples.length);
 const result={all,high,frozen,flowers,bridge,receivers,draws:avg('draws'),triangles:avg('triangles'),peakDraws:Math.max(...samples.map(s=>s.draws)),peakTriangles:Math.max(...samples.map(s=>s.triangles)),ms:Math.round(performance.now()-start)};
 console.log(mobile?'Mobile scenery':'Desktop scenery',result);
 const halos=course.group.children.filter(o=>o.isSprite);assert.equal(halos.length,2);course.update(1);course.group.updateMatrixWorld(true);assert(Math.hypot(halos[0].position.x-valleyGates[1].x,halos[0].position.z-valleyGates[1].z)<10);
 const geometries=new Set(),materials=new Set();course.group.traverse(o=>{if(o.isMesh){geometries.add(o.geometry);if(o.isInstancedMesh)o.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}else if(o.isSprite)materials.add(o.material);});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());baked.dispose();course.surfaceMaps.dispose();
 return result;
}
const desktop=analyze(false),mobile=analyze(true);assert(mobile.triangles<desktop.triangles*.7,'Native profile reduces geometry');assert(mobile.draws<desktop.draws,'Native batches reduce draw calls');textures.dispose();console.log('PASS Valley visual geometry, HDRI, river reflection, checkpoint markers, mobile LOD and baked atlas. Counts are camera-selected, not device FPS.');
