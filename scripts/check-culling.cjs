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
const {sectorizeScenery,sectorSize,stuntSectorSize}=load('spatial-culling');
const {createLandscape}=load('landscape'),{createRaceTrack}=load('race-track-scene'),{createStuntScene}=load('stunt-scene');
const {createProceduralTextures}=load('procedural-textures'),{createInstancedBatch}=load('gpu-instancing');
const {markBakedReceiver,collectStaticCasters,bakeLightPixels,applyBakedLighting,createBakedLighting}=load('baked-lighting');
const textures=createProceduralTextures();
function allMeshes(root){const all=[];root.traverse(o=>{if(o.isMesh)all.push(o)});return all;}
const triangles=m=>(m.geometry.index?.count??m.geometry.attributes.position.count)/3*(m.isInstancedMesh?m.count:1);
const total=items=>items.reduce((sum,m)=>sum+triangles(m),0);
function cameraAt(position,lookAt,far=420){
  const camera=new THREE.PerspectiveCamera(54,1280/720,.1,far);camera.position.set(...position);camera.lookAt(...lookAt);camera.updateMatrixWorld(true);return camera;
}
function frustum(camera){return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));}
function visible(m){let o=m;while(o){if(!o.visible)return false;o=o.parent;}return true;}
function selected(items,camera){const f=frustum(camera);return items.filter(m=>visible(m)&&(!m.frustumCulled||f.intersectsObject(m)));}
function dispose(root){const g=new Set(),m=new Set();for(const mesh of allMeshes(root)){if(mesh.isInstancedMesh)mesh.dispose();g.add(mesh.geometry);for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])m.add(mat);}g.forEach(x=>x.dispose());m.forEach(x=>x.dispose());}

const fixture=new THREE.Group(),items=Array.from({length:16},(_,i)=>({position:[i%8*3,0,i<8?-130:130],scale:[2,2,2],yaw:0,color:i<8?'#d08565':'#83c291'}));
const batch=createInstancedBatch('test trees',new THREE.BoxGeometry(1,1,1),items);
batch.castShadow=true;fixture.add(batch);fixture.updateMatrixWorld(true);
const beforeBake=bakeLightPixels([batch],64,{minX:-200,maxX:200,minZ:-200,maxZ:200});
const fStats=sectorizeScenery(fixture,()=>64);fixture.updateMatrixWorld(true);
const cells=allMeshes(fixture);assert.equal(cells.length,2);assert.equal(total(cells),total([batch]));
const north=cameraAt([10,4,0],[10,4,-140]),south=cameraAt([10,4,0],[10,4,140]);
assert.equal(selected(cells,north).length,1);assert.equal(selected(cells,south).length,1);
assert.notEqual(selected(cells,north)[0],selected(cells,south)[0]);assert(cells.every(m=>m.visible&&m.frustumCulled));
assert.deepEqual(bakeLightPixels(collectStaticCasters(fixture),64,{minX:-200,maxX:200,minZ:-200,maxZ:200}),beforeBake,'Offscreen sectors remain static shadow casters');
assert.equal(fStats.batches,1);dispose(fixture);

const surface=new THREE.PlaneGeometry(640,640,20,20);surface.rotateX(-Math.PI/2);
surface.clearGroups();surface.addGroup(0,surface.index.count/2,0);surface.addGroup(surface.index.count/2,surface.index.count/2,1);
const tileRoot=new THREE.Group(),tile=new THREE.Mesh(surface,[new THREE.MeshStandardMaterial(),new THREE.MeshStandardMaterial()]);
markBakedReceiver(tile);tile.receiveShadow=true;tileRoot.add(tile);
sectorizeScenery(tileRoot,()=>128);tileRoot.updateMatrixWorld(true);const tiles=allMeshes(tileRoot);
assert(tiles.length>10);assert.equal(total(tiles),total([tile]));
for(const matIndex of [0,1])assert.equal(tiles.flatMap(m=>m.geometry.groups).filter(g=>g.materialIndex===matIndex).reduce((n,g)=>n+g.count,0),surface.index.count/2);
assert(tiles.every(m=>m.userData.bakedReceiver&&m.receiveShadow&&m.geometry.attributes.normal&&m.geometry.attributes.uv&&m.geometry.boundingSphere));
const light=createBakedLighting([],'stunt',{minX:-400,maxX:400,minZ:-400,maxZ:400});applyBakedLighting(tileRoot,light);
assert(tiles.every(m=>m.geometry.attributes.uv1.count===m.geometry.attributes.position.count));
light.dispose();dispose(tileRoot);surface.dispose();

for(const instancing of [true,false]){
  const original=createLandscape(4010,textures,instancing),groundRoot=new THREE.Group(),world=new THREE.Group(),race=createRaceTrack(textures,instancing);
  markBakedReceiver(original.ground);groundRoot.add(original.ground);world.add(groundRoot,original.scenery,race);world.updateMatrixWorld(true);
  const old=allMeshes(world);const oldCount=total(old);
  const before=total(selected(old,north));
  const stats=[sectorizeScenery(groundRoot,()=>sectorSize.ground),sectorizeScenery(original.scenery,()=>sectorSize.landscape),sectorizeScenery(race,()=>sectorSize.track)];
  world.updateMatrixWorld(true);const now=allMeshes(world);const after=total(selected(now,north));
  assert.equal(total(now),oldCount,'All original triangles/instances are conserved');
  assert(after<before*.80,'Actual base/multiplayer scenery submits fewer visible triangles');
  console.log('Base '+(instancing?'GPU':'CPU fallback')+': '+before+' -> '+after+' camera-visible triangles; '+stats.reduce((n,s)=>n+s.sectors,0)+' sectors.');
  dispose(world);
}
const stunt=createStuntScene(textures,true),world=stunt.group;world.visible=true;world.updateMatrixWorld(true);
const old=allMeshes(world),dynamic=old.filter(m=>m.isInstancedMesh&&(m.userData.treeLOD==='high'||m.userData.treeLOD==='low'||m.userData.treeLOD==='impostor'||m.userData.plantKind));
const stats=sectorizeScenery(world,stuntSectorSize);assert(stats.batches>15&&stats.sectors>40);
for(const [position,target,reduced] of [[[450,5,140],[450,5,20],false],[[850,5,-100],[850,5,60],false],[[450,4,125],[450,4,20],true]]){
  const camera=cameraAt(position,target,1550);stunt.updateLandscape(camera.position,reduced);stats.refresh();world.updateMatrixWorld(true);
  for(const src of dynamic){
    const group=world.getObjectByName(src.name);
    if(group===src)continue;
    assert(group.userData.spatialBatch);
    assert.equal(allMeshes(group).reduce((n,m)=>n+m.count,0),src.visible?src.count:0,'No active LOD instance duplicated or lost');
    if(src.visible&&src.count){
      const a=[],b=[],matrix=new THREE.Matrix4(),color=new THREE.Color();
      function signature(m,i){m.getMatrixAt(i,matrix);m.getColorAt(i,color);return [...matrix.elements,color.r,color.g,color.b].join(',');}
      for(let i=0;i<src.count;i++)a.push(signature(src,i));
      for(const m of allMeshes(group))for(let i=0;i<m.count;i++)b.push(signature(m,i));
      assert.deepEqual(b.sort(),a.sort(),'Every matrix and vertex tint matches the source');
    }
  }
  const now=allMeshes(world),before=total(selected(old,camera)),after=total(selected(now,camera));
  assert.equal(total(now),total(old),'Visible LOD geometry count is unchanged before camera culling');
  assert(after>0&&after<before*.90,'Stunt scenery saves work for the local camera');
  console.log('Cumes '+(reduced?'reduced':'normal')+': '+before+' -> '+after+' camera-visible triangles.');
}
dispose(world);
const fallback=createStuntScene(textures,false);fallback.group.visible=true;fallback.group.updateMatrixWorld(true);
const cpuMeshes=allMeshes(fallback.group),cpuTotal=total(cpuMeshes),cpuCamera=cameraAt([450,5,140],[450,5,20],1550);
const cpuBefore=total(selected(cpuMeshes,cpuCamera));sectorizeScenery(fallback.group,stuntSectorSize);fallback.group.updateMatrixWorld(true);
const cpuSectors=allMeshes(fallback.group),cpuAfter=total(selected(cpuSectors,cpuCamera));
assert.equal(total(cpuSectors),cpuTotal);assert(cpuAfter>0&&cpuAfter<cpuBefore*.90);
console.log('Cumes CPU fallback: '+cpuBefore+' -> '+cpuAfter+' camera-visible triangles.');
dispose(fallback.group);textures.dispose();
console.log('PASS sectors preserve geometry, LODs, camera-specific visibility, materials and baked lighting.');
