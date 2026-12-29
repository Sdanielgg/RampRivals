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
const {createAdaptiveLOD,keepAdaptivePlant,lodProfiles}=load('adaptive-lod');
const {createTreeLOD,treeLOD}=load('tree-lod'),{treeSpecies}=load('tree-geometry');
const {createProceduralTextures}=load('procedural-textures'),{createStuntScene}=load('stunt-scene'),{stuntPeaks}=load('stunt-mountains');
const {sectorizeScenery,stuntSectorSize}=load('spatial-culling');
const controller=createAdaptiveLOD();
function feed(fps,seconds,scale,shadowMapSize,enabled=true){for(let i=0;i<Math.round(fps*seconds);i++)controller.sample(1/fps,scale,shadowMapSize,enabled);}
feed(60,5,1,1024);assert.equal(controller.tier,0);
feed(30,8,1,1024);assert.equal(controller.tier,0,'Resolution and shadows have priority');
feed(40,5,.8,512);assert.equal(controller.tier,1,'Sustained pressure lowers geometry quality');
feed(40,12,.6,512);assert.equal(controller.tier,1,'Severe tier requires genuinely slow frames');
feed(28,5,.6,256);assert.equal(controller.tier,2);
controller.pause();feed(60,1,.6,256);assert.equal(controller.tier,2);
controller.sample(2,1,1024);assert.equal(controller.tier,2,'Suspension or opening a menu cannot trigger a tier switch');
feed(60,12,.7,256);assert.equal(controller.tier,2,'World resolution recovers first');
feed(60,6,1,1024);assert.equal(controller.tier,1);
feed(60,6,1,1024);assert.equal(controller.tier,0);
feed(28,10,1,512,false);assert.equal(controller.tier,2,'Unsupported DRS still permits geometry adaptation');
assert.equal(treeLOD.impostor,300);assert.equal(treeLOD.reducedImpostor,200);
assert(lodProfiles[2].treeNear>=.8);
for(let i=0;i<100;i++){
 assert(keepAdaptivePlant('grass',i,20**2,false,2));
 assert(keepAdaptivePlant('shrub',i,150**2,false,2));
 if(keepAdaptivePlant('grass',i,100**2,false,2))assert(keepAdaptivePlant('grass',i,100**2,false,1));
}
assert.equal(Array.from({length:100},(_,i)=>i).filter(i=>keepAdaptivePlant('grass',i,100**2,false,2)).length,60);

const textures=createProceduralTextures();
const items=Object.fromEntries(treeSpecies.map(s=>[s,[0,110,190,360].map((x,i)=>({position:[x,0,0],scale:[13,13,13],yaw:.6*i,color:'#e6efd1'}))]));
const root=new THREE.Group(),update=createTreeLOD(root,textures,true,items);
const position=new THREE.Vector3(0,4,0);
update(position,false,0);
const names=['Pinheiros da serra','Carvalhos','Bétulas','Choupos'];
for(const name of names){assert.equal(root.getObjectByName(name).count,2);assert.equal(root.getObjectByName(name+' (distância)').count,1);assert.equal(root.getObjectByName(name+' (impostor)').count,1);}
update(position,false,2); // same camera, pressure alone must change geometry
for(const name of names){assert.equal(root.getObjectByName(name).count,1);assert.equal(root.getObjectByName(name+' (distância)').count,2);assert.equal(root.getObjectByName(name+' (impostor)').count,1,'Billboard count/distance unchanged');}
update(position,false,0);
for(const name of names)assert.equal(root.getObjectByName(name).count,2,'Detail restores with stationary camera');

const stunt=createStuntScene(textures,true),world=stunt.group;world.visible=true;
const first=stuntPeaks[0],hillCamera=new THREE.Vector3(first[0]+first[2]+155,5,first[1]);
stunt.updateLandscape(hillCamera,false,0);
const range=world.getObjectByName('Cordilheiras da Rota dos Cumes'),hill=range.children.filter(m=>m.userData.peak===0);
assert(hill[0].visible);
stunt.updateLandscape(hillCamera,false,2);assert(!hill[0].visible&&hill[1].visible,'Geometry of a distant decorative hill adapts');
stunt.updateLandscape(hillCamera,false,0);assert(hill[0].visible);
// Fresh scene is required before sectorization: all logical source buffers are
// still populated in their original order, exactly as they are at runtime.
const worldRun=createStuntScene(textures,true);worldRun.group.visible=true;
const split=sectorizeScenery(worldRun.group,stuntSectorSize);
const cameraPosition=new THREE.Vector3(450,4,125);
function count(){
 let tris=0,trees=0,impostors=0,grass=0,shrubs=0;
 worldRun.group.traverseVisible(m=>{
  if(!m.isMesh)return;
  const instances=m.isInstancedMesh?m.count:1;
  tris+=(m.geometry.index?.count??m.geometry.attributes.position.count)/3*instances;
  if(m.userData.treeLOD==='impostor')impostors+=instances;
  // Stable per-species LOD sources are verified above; count all foliage here.
  if(m.userData.treeLOD==='high')trees+=instances;
  if(['grass','dryGrass','tallGrass','wildflowers'].includes(m.userData.plantKind))grass+=instances;
  if(m.userData.plantKind==='shrub')shrubs+=instances;
 });return {tris,trees,impostors,grass,shrubs};
}
worldRun.updateLandscape(cameraPosition,false,0);split.refresh();const full=count();
worldRun.updateLandscape(cameraPosition,false,2);split.refresh();const low=count();
assert(low.tris<full.tris,'Real scene submits fewer triangles at lower quality');
assert(low.trees<=full.trees);assert.equal(low.impostors,full.impostors,'User billboard radius is preserved');
assert(low.grass<full.grass);assert.equal(low.shrubs,full.shrubs);
worldRun.updateLandscape(cameraPosition,false,0);split.refresh();const restored=count();
// Hysteresis may keep a small number of geometry tiers, but fine density restores exactly.
assert.equal(restored.grass,full.grass);assert.equal(restored.impostors,full.impostors);assert(restored.tris>low.tris);
console.log('Real stationary camera: full',full,'economy',low,'restored',restored);
console.log('PASS performance-sensitive terrain/forest LOD, unchanged billboards, nested distant vegetation and sector updates.');
