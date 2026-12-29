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
const textures=createProceduralTextures(true),ambulance=createVehicleModel(vehicles.ambulance,textures);
assert.equal(ambulance.body.name,'Resgate 112');assert.equal(ambulance.wheels.length,4);assert(ambulance.body.userData.ambulanceLightSegments===12);
const root=new THREE.Group();root.add(ambulance.body,...ambulance.wheels);
const spec=vehicles.ambulance,suspension=spec.suspensionRest-9.81/(4*spec.suspensionStiffness);
ambulance.wheels.forEach((wheel,i)=>wheel.position.set(i%2?spec.track:-spec.track,-suspension,i<2?-1.12:1.15));
function measure(r){let triangles=0,meshes=0,vertices=0;const mats=new Set();const bounds=new THREE.Box3();
 r.updateMatrixWorld(true);r.traverse(o=>{if(!o.isMesh)return;meshes++;triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;vertices+=o.geometry.getAttribute('position').count;mats.add(o.material);o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));assert(o.castShadow&&o.receiveShadow);});
 return {triangles,meshes,vertices,mats,bounds,size:bounds.getSize(new THREE.Vector3())};
}
const stats=measure(root);
assert(stats.triangles>40000,'Genuine high-detail geometry');assert(stats.meshes<36,'Materials are batched instead of rendering each detail separately');
assert(stats.vertices<stats.triangles*3*.65,'Indexed meshes retain shared vertices');
assert(stats.size.x>1.8&&stats.size.x<2.6&&stats.size.z>3.4&&stats.size.z<4.2&&stats.size.y>1.8&&stats.size.y<2.8,'Model remains the scale of the shared chassis');
// A front-facing underside must block rays across the full cabin and wheel wells.
const caster=new THREE.Raycaster(),bodyMeshes=[];ambulance.body.updateMatrixWorld(true);ambulance.body.traverse(o=>{if(o.isMesh)bodyMeshes.push(o);});
for(let iz=0;iz<=26;iz++)for(const x of [-.67,-.50,-.25,0,.25,.50,.67]){
  const z=-1.76+iz*(3.52/26);
  caster.set(new THREE.Vector3(x,-2,z),new THREE.Vector3(0,1,0));
  const hit=caster.intersectObjects(bodyMeshes,false)[0];
  assert(hit&&hit.point.y<.45,'Closed, exterior-facing floor at '+x+','+z);
}
const bluePanels=[];ambulance.body.traverse(o=>{if(o.isMesh&&o.material.color?.getHexString()==='124478')bluePanels.push(o);});
assert(bluePanels.length>0&&bluePanels.every(o=>{o.geometry.computeBoundingBox();return o.geometry.boundingBox.max.z<1.78;}),'No blue rear inscription; side and front markings preserved');
const named=name=>[...stats.mats].filter(m=>m.name===name);
assert(named('metal').some(m=>m.metalness>.65&&m.map===textures.getSurfaceAtlas().texture&&m.normalMap===m.map&&m.roughnessMap===m.map));
assert(named('paint').some(m=>m.metalness>.15&&m.normalMap===textures.getSurfaceAtlas().texture));
assert(ambulance.setEmergencyTime);ambulance.setEmergencyTime(.25,false);assert(named('emergency-left').every(m=>m.emissiveIntensity>2.7)&&named('emergency-right').every(m=>m.emissiveIntensity<.5));ambulance.setEmergencyTime(.75,false);assert(named('emergency-right').every(m=>m.emissiveIntensity>2.7));ambulance.setEmergencyTime(.25,true);assert(named('emergency-left').every(m=>m.emissiveIntensity===.9));
assert(named('headlamp').some(m=>m.emissiveIntensity>1));assert(named('tail').some(m=>m.emissiveIntensity>.5));
ambulance.setBrakeLights(true);assert(named('tail').every(m=>m.emissiveIntensity===2.2));
ambulance.setGhostRemaining(3);assert([...stats.mats].every(m=>m.transparent&&m.opacity===.25));
root.traverse(o=>{if(o.isMesh)assert(!o.castShadow&&o.userData.isGhostVehicle)});
ambulance.setGhostRemaining(0);assert([...stats.mats].every(m=>m.opacity===1&&!m.transparent));root.traverse(o=>{if(o.isMesh)assert(o.castShadow)});
for(const wheel of ambulance.wheels){const bounds=new THREE.Box3().setFromObject(wheel),size=bounds.getSize(new THREE.Vector3());assert(Math.abs(size.y-2*sharedVehiclePhysics.wheelRadius)<1e-5);}
const png=fs.readFileSync(path.resolve(__dirname,'../assets/menu/ambulance.png'));assert.equal(png.readUInt32BE(16),900);assert.equal(png.readUInt32BE(20),600);assert.equal(png[25],6);
console.log({triangles:stats.triangles,vertices:stats.vertices,drawBatches:stats.meshes,lightSegments:ambulance.body.userData.ambulanceLightSegments,dimensions:stats.size.toArray()});
console.log('PASS detailed indexed metal ambulance and sculpted van, livery, wheel arches, shared atlas normal/roughness maps, lights, shadows, ghost fade, wheel radius and menu render.');
