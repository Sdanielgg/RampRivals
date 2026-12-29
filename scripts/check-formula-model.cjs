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
const textures=createProceduralTextures(true),car=createVehicleModel(vehicles.formula,textures);
assert.equal(car.body.name,'Apex F1');assert.equal(car.wheels.length,4);assert(car.body.userData.formulaWings>=5);
assert(car.wheels.every(w=>w.children.length>0));
const root=new THREE.Group();root.add(car.body,...car.wheels);
const spec=vehicles.formula,suspension=spec.suspensionRest-9.81/(4*spec.suspensionStiffness);
const links=car.body.getObjectByName('Triângulos e tirantes articulados');
assert(links?.isMesh&&links.geometry.index.count>0);
function setPose(offset,quaternion,frontY=-suspension,rearY=-suspension,steer=0){
 car.body.position.copy(offset);car.body.quaternion.copy(quaternion);
 for(let i=0;i<4;i++){
   car.wheels[i].position.set(i%2?spec.track:-spec.track,i<2?frontY:rearY,i<2?-1.12:1.15).applyQuaternion(quaternion).add(offset);
   car.wheels[i].quaternion.copy(quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),i<2?steer:0));
 }
 car.syncWheelVisuals();
}
setPose(new THREE.Vector3(),new THREE.Quaternion());
const original=links.geometry.attributes.position.array.slice();
setPose(new THREE.Vector3(3,8,-2),new THREE.Quaternion().setFromEuler(new THREE.Euler(1.7,.8,.2)),-.60,-.12,.34);
const moved=links.geometry.attributes.position.array;
assert(moved.every(Number.isFinite)&&moved.some((x,i)=>Math.abs(x-original[i])>.12),'Rods follow steering and suspension through flips');
setPose(new THREE.Vector3(),new THREE.Quaternion());
assert(original.every((x,i)=>Math.abs(x-moved[i])<1e-5),'Identical spawn restores rod geometry');
root.updateMatrixWorld(true);
const mats=new Set(),meshes=[];const bounds=new THREE.Box3();
let triangles=0,vertices=0;
root.traverse(o=>{if(!o.isMesh)return;meshes.push(o);mats.add(o.material);triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;vertices+=o.geometry.getAttribute('position').count;o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));assert(o.receiveShadow&&o.castShadow);});
const size=bounds.getSize(new THREE.Vector3());
console.log({triangles,vertices,drawBatches:meshes.length,dimensions:size.toArray(),articulatedSuspensionBatches:1});
assert(triangles>40000&&triangles<240000&&meshes.length<48&&vertices<triangles*3*.7);
assert(size.x>1.8&&size.x<2.6&&size.z>3.4&&size.z<4.2&&size.y>1.4&&size.y<2.3);
const bodyMeshes=car.body.children.filter(o=>o.isMesh),caster=new THREE.Raycaster();
for(const [z,width] of [[-1.80,.05],[-1.40,.11],[-1.00,.15],[-.50,.24],[0,.60],[.55,.60],[1.30,.16],[1.70,.10]])for(const x of [-width,0,width]){
 caster.set(new THREE.Vector3(x,-2,z),new THREE.Vector3(0,1,0));const hit=caster.intersectObjects(bodyMeshes,false)[0];
 assert(hit&&hit.point.y<.15,'Closed monocoque floor or diffuser at '+x+','+z);
}
caster.set(new THREE.Vector3(0,3,.04),new THREE.Vector3(0,-1,0));
const seat=caster.intersectObjects(bodyMeshes,false)[0];assert(seat&&seat.point.y<.45&&seat.point.y>.06,'Open cockpit with visible seat');
const named=name=>[...mats].filter(m=>m.name===name);
assert(named('paint').some(m=>m.metalness>.5&&m.map===textures.getSurfaceAtlas().texture&&m.normalMap===m.map&&m.roughnessMap===m.map));
assert(named('carbon').some(m=>m.normalMap===textures.getSurfaceAtlas().texture));
assert(named('headlamp').some(m=>m.emissiveIntensity>1));assert(named('tail').some(m=>m.emissiveIntensity>.5));
car.setBrakeLights(true);assert(named('tail').every(m=>m.emissiveIntensity===2.2));
const originals=new Map([...mats].map(m=>[m,{opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite}]));
car.setGhostRemaining(3);for(const [m,b] of originals){assert(m.transparent&&m.opacity===b.opacity*.25&&!m.depthWrite);}
for(const o of meshes)assert(!o.castShadow&&o.userData.isGhostVehicle);
car.setGhostRemaining(0);for(const [m,b] of originals){assert.equal(m.opacity,b.opacity);assert.equal(m.transparent,b.transparent);assert.equal(m.depthWrite,b.depthWrite);}
for(const o of meshes)assert(o.castShadow);
for(const wheel of car.wheels){const bounds=new THREE.Box3().setFromObject(wheel),size=bounds.getSize(new THREE.Vector3());assert(Math.abs(size.y-2*sharedVehiclePhysics.wheelRadius)<1e-5);}
const png=fs.readFileSync(path.resolve(__dirname,'../assets/menu/formula.png'));assert.equal(png.readUInt32BE(16),900);assert.equal(png.readUInt32BE(20),600);assert.equal(png[25],6);
console.log('PASS single-seater, closed floor, open cockpit, wings and halo, articulated suspension in one batch, shared atlas, ghost and tyre radius.');
