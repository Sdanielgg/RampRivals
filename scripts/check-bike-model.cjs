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
const textures=createProceduralTextures(true),car=createVehicleModel(vehicles.bike,textures);
assert.equal(car.body.name,'Falcão R');assert.equal(car.wheels.length,4);assert(car.body.userData.bikeTwoWheels);
assert(car.wheels[0].children.length&&car.wheels[2].children.length&&!car.wheels[1].children.length&&!car.wheels[3].children.length);
const root=new THREE.Group();root.add(car.body,...car.wheels);
const spec=vehicles.bike,suspension=spec.suspensionRest-9.81/(4*spec.suspensionStiffness);
function setPose(offset,quaternion,frontY=-suspension,rearY=-suspension){
 car.body.position.copy(offset);car.body.quaternion.copy(quaternion);
 const steering=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.24);
 const spin=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),1.2);
 for(let i=0;i<4;i++){
   car.wheels[i].position.set(i%2?spec.track:-spec.track,i<2?frontY:rearY,i<2?-1.12:1.15).applyQuaternion(quaternion).add(offset);
   car.wheels[i].quaternion.copy(quaternion).multiply(i<2?steering:new THREE.Quaternion()).multiply(spin);
 }
 car.syncWheelVisuals();
 for(const [i,z,y] of [[0,-1.12,frontY],[2,1.15,rearY]]){
   const centre=new THREE.Vector3(0,y,z).applyQuaternion(quaternion).add(offset);
   assert(car.wheels[i].position.distanceTo(centre)<1e-6,'Visual wheel follows the physical axle midpoint during turns and flips');
 }
}
setPose(new THREE.Vector3(3,8,-2),new THREE.Quaternion().setFromEuler(new THREE.Euler(1.7,.8,.2)),-.60,-.12);
const links=car.body.children.filter(o=>o.isMesh&&o.geometry.type==='CylinderGeometry');
assert.equal(links.length,4);assert(links.every(o=>o.scale.y>.2&&Number.isFinite(o.scale.y)));
const compressed=links.map(o=>o.scale.y);
setPose(new THREE.Vector3(),new THREE.Quaternion(),-.15,-.55);
assert(links.some((o,i)=>Math.abs(o.scale.y-compressed[i])>.1),'Visual fork and swing arms follow suspension travel');
setPose(new THREE.Vector3(),new THREE.Quaternion());
root.updateMatrixWorld(true);
const mats=new Set(),meshes=[];const bounds=new THREE.Box3();
let triangles=0,vertices=0;
root.traverse(o=>{if(!o.isMesh)return;meshes.push(o);mats.add(o.material);triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;vertices+=o.geometry.getAttribute('position').count;o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));assert(o.receiveShadow);});
const size=bounds.getSize(new THREE.Vector3());
console.log({triangles,vertices,drawBatches:meshes.length,dimensions:size.toArray(),visualWheels:2});
assert(triangles>40000&&triangles<220000&&meshes.length<45&&vertices<triangles*3*.7);
assert(size.x>1.5&&size.x<2.6&&size.z>3.1&&size.z<4.2&&size.y>1.7&&size.y<2.6);
const glass=[...mats].find(m=>m.transparent&&m.opacity===.47);assert(glass&&!glass.depthWrite);
const caster=new THREE.Raycaster(),bodyMeshes=meshes.filter(o=>!car.wheels[0].children.includes(o)&&!car.wheels[2].children.includes(o));
for(const x of [-.22,0,.22])for(const z of [-.35,-.10,.10,.35]){
 caster.set(new THREE.Vector3(x,-2,z),new THREE.Vector3(0,1,0));
 const hit=caster.intersectObjects(bodyMeshes,false)[0];assert(hit&&hit.point.y<.2,'Solid engine belly pan');
}
const named=name=>[...mats].filter(m=>m.name===name);
assert(named('paint').some(m=>m.metalness>.55&&m.map===textures.getSurfaceAtlas().texture&&m.normalMap===m.map&&m.roughnessMap===m.map));
assert(named('headlamp').some(m=>m.emissiveIntensity>1));assert(named('tail').some(m=>m.emissiveIntensity>.5));
car.setBrakeLights(true);assert(named('tail').every(m=>m.emissiveIntensity===2.2));
const originals=new Map([...mats].map(m=>[m,{opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite}]));
const shadows=new Map(meshes.map(o=>[o,o.castShadow]));
car.setGhostRemaining(3);for(const [m,b] of originals){assert(m.transparent&&m.opacity===b.opacity*.25&&!m.depthWrite);}
for(const o of meshes)assert(!o.castShadow&&o.userData.isGhostVehicle);
car.setGhostRemaining(0);for(const [m,b] of originals){assert.equal(m.opacity,b.opacity);assert.equal(m.transparent,b.transparent);assert.equal(m.depthWrite,b.depthWrite);}
for(const o of meshes)assert.equal(o.castShadow,shadows.get(o));
for(const i of [0,2]){const wheel=car.wheels[i];wheel.quaternion.identity();const b=new THREE.Box3().setFromObject(wheel).getSize(new THREE.Vector3());assert(Math.abs(b.y-2*sharedVehiclePhysics.wheelRadius)<1e-5);}
const png=fs.readFileSync(path.resolve(__dirname,'../assets/menu/bike.png'));assert.equal(png.readUInt32BE(16),900);assert.equal(png.readUInt32BE(20),600);assert.equal(png[25],6);
console.log('PASS sport bike, two axle-centred wheels, moving forks, enclosed engine, atlas, lamps, transparent screen, ghost and tyre radius.');
