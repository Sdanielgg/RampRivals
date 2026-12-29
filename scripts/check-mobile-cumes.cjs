/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name).exports;
  const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);
  mod.filename=file;mod.paths=module.paths;cache.set(name,mod);
  mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
  return mod.exports;
}
const {createStuntScene}=load('stunt-scene'),{sectorizeScenery,stuntSectorSize}=load('spatial-culling');
const {collectOcclusionCandidates,createOcclusionCulling,stuntOccluders}=load('occlusion-culling');
const {createProceduralTextures}=load('procedural-textures');
const {stuntPointAt,stuntHeightAt,stuntLength}=load('stunt-course');
const tex=createProceduralTextures(true);
const {stuntGates}=load('stunt-course');
const {plantKinds}=load('plant-geometry');
const originalPlants=[];const matrix=new THREE.Matrix4(),color=new THREE.Color();
function measure(mobile){
 const began=performance.now();const course=createStuntScene(tex,true,mobile);course.group.visible=true;
 const blocks=mobile&&course.refresh?{refresh:course.refresh}:sectorizeScenery(course.group,stuntSectorSize);
 const occlusion=mobile?null:createOcclusionCulling(stuntOccluders(course.group),collectOcclusionCandidates(course.group));
 const initMs=performance.now()-began,camera=new THREE.PerspectiveCamera(68,2556/1179,.1,1550);
 let highMeshes=0,allMeshes=0,frozen=0;course.group.traverse(o=>{if(o.isMesh){allMeshes++;if(o.userData.treeLOD==='high')highMeshes++;if(!o.matrixAutoUpdate&&!o.matrixWorldAutoUpdate)frozen++;}});
 const samples=[];let prep=0,occ=0;
 const kinds=new Set(),peaks=new Set();course.group.traverse(o=>{if(o.userData.plantKind!==undefined)kinds.add(o.userData.plantKind);if(o.userData.peak!==undefined)peaks.add(o.userData.peak);});assert.deepEqual([...kinds].sort(),[...plantKinds].sort());assert(peaks.size>=16,'Preserve the mountains and nearby hills');
 if(mobile){const halos=course.group.children.filter(o=>o.isSprite);assert.equal(halos.length,2);course.update(0);course.group.updateMatrixWorld(true);const first=halos[0].getWorldPosition(new THREE.Vector3());course.update(1);course.group.updateMatrixWorld(true);const second=halos[0].getWorldPosition(new THREE.Vector3());assert(first.distanceTo(second)>10);assert(Math.hypot(second.x-stuntGates[1].x,second.z-stuntGates[1].z)<11,'Checkpoint lights still move');}
 for(let i=0;i<32;i++){
  const d=6+i*stuntLength/32,pt=stuntPointAt(d),next=stuntPointAt(d+18);
  camera.position.set(pt.x-pt.dx*9.2,stuntHeightAt(pt.x,pt.z)+4.2,pt.z-pt.dz*9.2);
  camera.lookAt(next.x,stuntHeightAt(next.x,next.z)+1.75,next.z);camera.updateMatrixWorld(true);
  const a=performance.now();course.updateLandscape(camera.position,true,2);blocks.refresh();course.group.updateMatrixWorld(true);prep+=performance.now()-a;
  // Compare active plant transforms rather than just counts: lower detail
  // never removes an extra plant or changes its position/size/colour.
  const active=[];course.group.traverseVisible(o=>{if(o.isInstancedMesh&&o.userData.plantKind!==undefined){for(let j=0;j<o.count;j++){o.getMatrixAt(j,matrix);o.getColorAt(j,color);active.push([o.userData.plantKind,...matrix.elements,color.r,color.g,color.b].join(','));}}});active.sort();
  if(mobile)assert.deepEqual(active,originalPlants[i],'All active plant placements survive mobile batching');else originalPlants.push(active);
  const b=performance.now();occlusion?.apply(camera);occ+=performance.now()-b;
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let draws=0,triangles=0,trees=0,plants=0,terrain=0;
  course.group.traverseVisible(o=>{
   if(!o.isMesh||!camera.layers.test(o.layers)||(o.frustumCulled&&!frustum.intersectsObject(o)))return;
   const n=o.isInstancedMesh?o.count:1;if(!n)return;
   const t=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*n;
   draws+=Array.isArray(o.material)?o.geometry.groups.length:1;triangles+=t;
   if(o.userData.treeLOD!==undefined)trees+=t;else if(o.userData.plantKind!==undefined)plants+=t;else terrain+=t;
  });
  samples.push({draws,triangles,trees,plants,terrain});occlusion?.restore();
 }
 const avg=k=>Math.round(samples.reduce((sum,s)=>sum+s[k],0)/samples.length);
 const result={highMeshes,allMeshes,frozen,initMs:Math.round(initMs),prepMs:+(prep/samples.length).toFixed(2),occlusionMs:+(occ/samples.length).toFixed(2),avgDraws:avg('draws'),avgTriangles:avg('triangles'),avgTrees:avg('trees'),avgPlants:avg('plants'),avgTerrain:avg('terrain'),peakDraws:Math.max(...samples.map(s=>s.draws)),peakTriangles:Math.max(...samples.map(s=>s.triangles))};
 console.log(mobile?'Optimized mobile':'Previous mobile',JSON.stringify(result));return result;
}
const baseline=measure(false);
if(!process.argv.includes('--baseline-only')){
 const mobile=measure(true);
 assert(mobile.highMeshes===0,'Mobile must not allocate high-poly tree meshes');
 assert(mobile.avgTriangles<baseline.avgTriangles*.85,'Mobile submits fewer geometry triangles');
 assert(mobile.avgDraws<baseline.avgDraws*.9,'Mobile submits fewer batches');
 assert(mobile.frozen>mobile.allMeshes*.9,'Static world matrices are frozen');
}
tex.dispose();console.log('Measurements are camera-selected scenery counts and desktop JS timings, not phone FPS.');
