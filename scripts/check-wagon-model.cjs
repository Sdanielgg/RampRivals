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
const {vehicles,sharedVehiclePhysics}=load('vehicles'),{createVehicleModel}=load('vehicle-model'),{createProceduralTextures}=load('procedural-textures');
const textures=createProceduralTextures(true),car=createVehicleModel(vehicles.wagon,textures);
assert.equal(car.body.name,'Carroça da Aldeia');assert.equal(car.wheels.length,4);assert(car.body.userData.wagonPlanks>25);
const root=new THREE.Group();root.add(car.body,...car.wheels);
const spec=vehicles.wagon,suspension=spec.suspensionRest-9.81/(4*spec.suspensionStiffness);
car.wheels.forEach((wheel,i)=>wheel.position.set(i%2?spec.track:-spec.track,-suspension,i<2?-1.12:1.15));
root.updateMatrixWorld(true);
const mats=new Set(),meshes=[],bounds=new THREE.Box3();
let triangles=0,vertices=0;
root.traverse(o=>{if(!o.isMesh)return;meshes.push(o);mats.add(o.material);triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;vertices+=o.geometry.getAttribute('position').count;o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));assert(o.receiveShadow);});
const size=bounds.getSize(new THREE.Vector3());
console.log({triangles,vertices,drawBatches:meshes.length,dimensions:size.toArray()});
assert(triangles>40000&&triangles<205000,'High polygon count without excessive geometry');
assert(meshes.length<40&&vertices<triangles*3*.70,'Indexed and batched geometry');
assert(size.x>1.8&&size.x<2.6&&size.z>3.4&&size.z<4.2&&size.y>1.55&&size.y<2.7);
const bodyMeshes=car.body.children.filter(o=>o.isMesh),caster=new THREE.Raycaster();
for(let iz=0;iz<=26;iz++)for(const x of [-.64,-.50,-.25,0,.25,.50,.64]){
 const z=-1.50+iz*(3.00/26);caster.set(new THREE.Vector3(x,-2,z),new THREE.Vector3(0,1,0));
 const hit=caster.intersectObjects(bodyMeshes,false)[0];assert(hit&&hit.point.y<.45,'Closed bottom at '+x+','+z);
}
// Real open cargo bed and solid, individually modelled wood planks.
caster.set(new THREE.Vector3(0,3,-.05),new THREE.Vector3(0,-1,0));
const hit=caster.intersectObjects(bodyMeshes,false)[0];assert(hit&&hit.point.y<.46&&hit.point.y>.22,'Open cargo bed with a solid floor');
const timber=meshes.filter(o=>o.material.name==='wagon-wood');
assert(timber.length>=6&&timber.every(o=>o.material.vertexColors&&o.geometry.getAttribute('color')?.count===o.geometry.getAttribute('position').count&&o.material.map===textures.getSurfaceAtlas().texture&&o.material.normalMap===o.material.map),'Wood grain uses geometry colors and shared atlas');
let contrast=0;for(const o of timber){const colors=o.geometry.getAttribute('color');contrast=Math.max(contrast,Math.abs(colors.getX(0)-colors.getX(12)));}
assert(contrast>.01,'Wood grain has visible variation');
const named=name=>[...mats].filter(m=>m.name===name);
assert(named('paint').some(m=>m.metalness>.12&&m.map===textures.getSurfaceAtlas().texture&&m.normalMap===m.map&&m.roughnessMap===m.map));
assert(named('wagon-wood').some(m=>m.roughness>.7&&m.normalMap===textures.getSurfaceAtlas().texture));
assert(named('headlamp').some(m=>m.emissiveIntensity>1));assert(named('tail').some(m=>m.emissiveIntensity>.5));
car.setBrakeLights(true);assert(named('tail').every(m=>m.emissiveIntensity===2.2));
const originals=new Map([...mats].map(m=>[m,{opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite}]));
const shadows=new Map(meshes.map(o=>[o,o.castShadow]));
car.setGhostRemaining(3);
for(const [m,b] of originals){assert(m.transparent&&m.opacity===b.opacity*.25&&!m.depthWrite);}
for(const o of meshes)assert(!o.castShadow&&o.userData.isGhostVehicle);
car.setGhostRemaining(0);
for(const [m,b] of originals){assert.equal(m.opacity,b.opacity);assert.equal(m.transparent,b.transparent);assert.equal(m.depthWrite,b.depthWrite);}
for(const o of meshes)assert.equal(o.castShadow,shadows.get(o));
for(const wheel of car.wheels){const bounds=new THREE.Box3().setFromObject(wheel),size=bounds.getSize(new THREE.Vector3());assert(Math.abs(size.y-2*sharedVehiclePhysics.wheelRadius)<1e-5);}
const png=fs.readFileSync(path.resolve(__dirname,'../assets/menu/wagon.png'));assert.equal(png.readUInt32BE(16),900);assert.equal(png.readUInt32BE(20),600);assert.equal(png[25],6);
console.log('PASS wooden wagon, closed underbody, open cargo, procedural grain, atlas, lights, shadow restoration, ghost fade and wheel radius.');
