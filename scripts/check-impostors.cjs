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
const {bakeImpostor,createImpostorBatch,billboardVertexShader,impostorAtlas}=load('tree-impostor');
const {createTreeGeometry,treeSpecies}=load('tree-geometry'),{createTreeLOD}=load('tree-lod');
const {createProceduralTextures}=load('procedural-textures'),{createStuntScene}=load('stunt-scene');
const {sectorizeScenery,stuntSectorSize}=load('spatial-culling');
const textures=createProceduralTextures();
const {tile,columns,rows,views}=impostorAtlas;
function dispose(root){const gs=new Set(),ms=new Set();root.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);if(o.isInstancedMesh)o.dispose();}});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());}
for(const species of treeSpecies){
 const low=createTreeGeometry(species,false),geo=[low.wood,low.leaves],image=bakeImpostor(species,geo);
 assert.equal(image.pixels.length,tile*columns*tile*rows*4);
 assert.equal(bakeImpostor(species,geo),image,'Deterministic CPU atlas cached');
 const coverage=[];
 for(let view=0;view<views;view++){
  let opaque=0;const ox=view%columns*tile,oy=Math.floor(view/columns)*tile;
  for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
   const k=((oy+y)*tile*columns+ox+x)*4;
   if(image.pixels[k+3]){opaque++;assert(x>0&&x<tile-1&&y>0&&y<tile-1,'No opaque atlas seam');}
  }
  coverage.push(opaque);
 }
 assert(coverage.every(n=>n>300&&n<tile*tile*.85),'Each direction contains real silhouette and transparent sky');
 assert(new Set(coverage).size>1,'Different angles have distinct silhouettes');
 const original=geo.reduce((sum,g)=>sum+g.index.count/3,0);
 const m=createImpostorBatch(species,species,geo,[{position:[0,0,0],scale:[14,14,14],yaw:1,color:'#f1f3df'}]);
 assert.equal(m.geometry.index.count/3,2);assert(original>500);
 assert(m.material.map.isDataTexture&&m.material.alphaTest>0&&m.material.depthWrite);
 assert(m.material.userData.treeImpostor&&!m.castShadow);
 assert.equal(m.geometry.boundingBox.min.z,-image.radius);assert.equal(m.geometry.boundingBox.max.z,image.radius);
 let imageDisposed=false;m.material.map.addEventListener('dispose',()=>imageDisposed=true);
 m.material.dispose();m.geometry.dispose();m.dispose();assert(imageDisposed);
 geo.forEach(g=>g.dispose());
 console.log(species+': '+original+' low-detail triangles -> 2; 8 alpha-cutout views, '+coverage.join('/'));
}
assert(billboardVertexShader('#include <project_vertex>').includes('cameraPosition - billboardCenter'));
assert(billboardVertexShader('#include <project_vertex>').includes('vMapUv='));
const placements=Object.fromEntries(treeSpecies.map(s=>[s,[0,190,360].map((x,i)=>({position:[x,0,0],scale:[13,13,13],yaw:.6*i,color:'#e6efd1'}))]));
const root=new THREE.Group(),update=createTreeLOD(root,textures,true,placements);
const source=root.children.filter(m=>m.userData.treeLOD==='impostor');
assert.equal(source.length,4);assert(source.every(m=>m.count===0&&!m.visible));
const names=['Pinheiros da serra','Carvalhos','Bétulas','Choupos'];
update(new THREE.Vector3(0,4,0),false);
for(const name of names){
 const close=root.getObjectByName(name),medium=root.getObjectByName(name+' (distância)'),far=root.getObjectByName(name+' (impostor)');
 assert.equal(close.count,1);assert.equal(medium.count,1);assert.equal(far.count,1,'Exact three-level LOD, no duplicate trees');
}
update(new THREE.Vector3(190,4,0),false);
for(const name of names)assert.equal(root.getObjectByName(name).count,1);
update(new THREE.Vector3(-500,4,0),true);assert(root.children.every(m=>m.count===0&&!m.visible));
dispose(root);
const stunt=createStuntScene(textures,true);stunt.group.visible=true;stunt.group.updateMatrixWorld(true);
const raw=stunt.group.getObjectByName('Bosques do horizonte'),rawFar=stunt.group.getObjectByName('Bosques do horizonte (impostor)');
const horizonCount=raw.count;assert(horizonCount>100&&rawFar.count===0);
const updates=sectorizeScenery(stunt.group,stuntSectorSize);stunt.updateLandscape(new THREE.Vector3(450,4,140),false);updates.refresh();
assert(rawFar.count>horizonCount*.5);assert.equal(raw.count+rawFar.count,horizonCount);
assert.equal(rawFar.geometry.index.count/3,2);
const matrix=new THREE.Matrix4();for(let i=0;i<rawFar.count;i++){rawFar.getMatrixAt(i,matrix);assert(Math.hypot(matrix.elements[12]-450,matrix.elements[14]-140)>=320,'No nearby horizon tree may become a billboard');}
const impostors=[];stunt.group.traverse(o=>{if(o.isInstancedMesh&&o.userData.treeLOD==='impostor'&&o.visible)impostors.push(o);});
const triangles=impostors.reduce((sum,m)=>sum+m.count*2,0);
console.log('Real map active '+triangles/2+' impostors / '+triangles+' triangles; '+rawFar.count+' in distant forest.');
assert(triangles>200);dispose(stunt.group);textures.dispose();
console.log('PASS geometry-derived alpha atlases, eight camera angles, tier selection, shadow proxy, bounds and spatial sectors.');
