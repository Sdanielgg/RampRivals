/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name).exports;
  const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);
  mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
  return mod.exports;
}
const {terrainOccluders,collectOcclusionCandidates,createOcclusionCulling,occludedSceneryLayer,stuntOccluders}=load('occlusion-culling');
const {sectorizeScenery,sectorSize,stuntSectorSize}=load('spatial-culling');
const {createLandscape}=load('landscape'),{createStuntScene}=load('stunt-scene'),{mountainDetail}=load('noise-displacement');
const {createProceduralTextures}=load('procedural-textures'),{createPlanarReflection}=load('planar-reflection');
const textures=createProceduralTextures();
function camera(x,y,z,tx,ty,tz,far=1550){const c=new THREE.PerspectiveCamera(54,1280/720,.1,far);c.position.set(x,y,z);c.lookAt(tx,ty,tz);c.updateMatrixWorld(true);return c;}
function mesh(x,y,z,w,h,d){
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial());m.position.set(x,y,z);m.updateMatrixWorld(true);
  m.userData.spatialSector='fixture';m.name='Matos baixos / fixture';return m;
}
// A solid hill proxy (in a fixture it is a verified solid box). It must hide
// only fully covered scenery behind it, not foreground, edges or cars.
const scene=new THREE.Scene(),block=mesh(0,9,-35,40,18,8),behind=mesh(0,3,-70,5,5,5),front=mesh(0,3,-20,5,5,5),side=mesh(55,3,-70,5,5,5),edge=mesh(39,12,-70,28,8,5),car=mesh(0,3,-70,3,2,4);
car.name='Jogador';car.userData={};scene.add(block,behind,front,side,edge,car);scene.updateMatrixWorld(true);
const proxy=new THREE.Box3(new THREE.Vector3(-19,.1,-38),new THREE.Vector3(19,17,-32));
const data={box:proxy,component:proxy,owner:block,physical:false};
const culling=createOcclusionCulling([data],collectOcclusionCandidates(scene));
const main=camera(0,5,0,0,5,-70),mirror=camera(0,5,0,0,5,-70);mirror.layers.enable(occludedSceneryLayer);
const stats=culling.apply(main);console.log("Synthetic culling:",stats);assert(stats.sectors===1,'Only the fully obscured sector is hidden');
assert(!behind.layers.test(main.layers));assert(behind.layers.test(mirror.layers));assert(behind.visible);
for(const m of [front,side,edge,car,block])assert(m.layers.test(main.layers));
culling.restore();assert(behind.layers.test(main.layers));
const moved=camera(40,5,0,0,5,-70);culling.apply(moved);assert(behind.layers.test(moved.layers),'Camera movement reveals sectors immediately');culling.restore();
const inside=camera(0,5,-35,0,5,-70);culling.apply(inside);assert(behind.layers.test(inside.layers),'Camera inside solid must fail open');culling.restore();
const reflection=createPlanarReflection(textures);assert(reflection.mesh.camera.layers.isEnabled(occludedSceneryLayer));reflection.dispose();

// Exact clipped triangles are required for an occluder. Partial coverage is rejected.
const plane=new THREE.PlaneGeometry(32,32,8,8);plane.rotateX(-Math.PI/2);plane.translate(0,10,0);
const hill=new THREE.Mesh(plane,new THREE.MeshStandardMaterial());scene.add(hill);
const full=terrainOccluders(hill,hill,8);assert(full.length>=16);assert(full.every(o=>o.box.max.y<=9.65));
const tri=new THREE.BufferGeometry();tri.setAttribute('position',new THREE.Float32BufferAttribute([0,10,0,8,10,0,0,10,8],3));
const incomplete=new THREE.Mesh(tri,hill.material);assert.equal(terrainOccluders(incomplete,incomplete,8).length,0);

// Real game maps. Select sectors after frustum/LOD; find representative
// camera poses along the playable course with terrain occlusion.
const original=createLandscape(4010,textures,true);
const mountain=original.scenery.getObjectByName('Serra facetada');
const originalProxies=terrainOccluders(mountain,original.scenery,8,mountainDetail.sectors*(2*mountainDetail.rings-1)*3);
sectorizeScenery(original.scenery,()=>sectorSize.landscape);
const base=createOcclusionCulling(originalProxies,collectOcclusionCandidates(original.scenery));
assert(base.occluderCount>20&&base.candidateCount>10);
const {raceSamples}=load('race-track');
let maxBase={sectors:0,triangles:0},elapsed=0;
for(let i=0;i<raceSamples.length;i+=Math.max(1,Math.floor(raceSamples.length/28))){
  const p=raceSamples[i];const c=camera(p.x-p.dx*9,5,p.z-p.dz*9,p.x+p.dx*35,2,p.z+p.dz*35,280);
  const t=performance.now(),s=base.apply(c);elapsed+=performance.now()-t;
  if(s.triangles>maxBase.triangles)maxBase=s;base.restore();
}
console.log('Base: '+base.occluderCount+' proven occluders, '+base.candidateCount+' candidates; best sampled '+maxBase.sectors+' sectors / '+maxBase.triangles+' triangles; CPU total '+elapsed.toFixed(1)+' ms.');
const stunt=createStuntScene(textures,true);stunt.group.visible=true;
const proxies=stuntOccluders(stunt.group),split=sectorizeScenery(stunt.group,stuntSectorSize);
const occlusion=createOcclusionCulling(proxies,collectOcclusionCandidates(stunt.group));
assert(occlusion.occluderCount>30&&occlusion.candidateCount>40);
const {stuntPointAt,stuntLength,stuntHeightAt}=load('stunt-course');
let maximum={sectors:0,triangles:0},sum=0,frames=0;
for(let distance=0;distance<stuntLength;distance+=45){
  const p=stuntPointAt(distance);
  const c=camera(p.x-p.dx*9,stuntHeightAt(p.x,p.z)+5,p.z-p.dz*9,p.x+p.dx*40,stuntHeightAt(p.x,p.z)+2,p.z+p.dz*40);
  stunt.updateLandscape(c.position,false);split.refresh();const t=performance.now(),s=occlusion.apply(c);
  sum+=performance.now()-t;frames++;if(s.triangles>maximum.triangles)maximum=s;occlusion.restore();
}
console.log('Cumes: '+occlusion.occluderCount+' proven occluders, '+occlusion.candidateCount+' candidates; best sampled '+maximum.sectors+' sectors / '+maximum.triangles+' triangles; average CPU '+(sum/frames).toFixed(2)+' ms.');
assert(maximum.triangles>0||maxBase.triangles>0,'At least one real track viewpoint benefits from occlusion');
console.log('PASS conservative occlusion, unocclusion, reflection-layer independence and actual maps.');
