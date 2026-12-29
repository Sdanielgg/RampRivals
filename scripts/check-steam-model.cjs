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
const textures=createProceduralTextures(true),steam=createVehicleModel(vehicles.steam,textures);
assert.equal(steam.body.name,'Expresso a Vapor');assert.equal(steam.wheels.length,4);assert(steam.body.userData.steamRivetCount>70);
const root=new THREE.Group();root.add(steam.body,...steam.wheels);
const spec=vehicles.steam,suspension=spec.suspensionRest-9.81/(4*spec.suspensionStiffness);
steam.wheels.forEach((wheel,i)=>wheel.position.set(i%2?spec.track:-spec.track,-suspension,i<2?-1.12:1.15));
function measure(r){let triangles=0,meshes=0,vertices=0;const mats=new Set();const bounds=new THREE.Box3();
 r.updateMatrixWorld(true);r.traverse(o=>{if(!o.isMesh)return;meshes++;triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;vertices+=o.geometry.getAttribute('position').count;mats.add(o.material);o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));assert(o.castShadow&&o.receiveShadow);});
 return {triangles,meshes,vertices,mats,bounds,size:bounds.getSize(new THREE.Vector3())};
}
const stats=measure(root);
assert(stats.triangles>40000,'Genuine high-detail geometry');assert(stats.meshes<32,'Materials are batched instead of rendering each detail separately');
assert(stats.vertices<stats.triangles*3*.65,'Indexed meshes retain shared vertices');
assert(stats.size.x>1.8&&stats.size.x<2.6&&stats.size.z>3.4&&stats.size.z<4.2&&stats.size.y>1.8&&stats.size.y<2.8,'Model remains the scale of the shared chassis');
const named=name=>[...stats.mats].filter(m=>m.name===name);
assert(named('metal').some(m=>m.metalness>.75&&m.map===textures.getSurfaceAtlas().texture&&m.normalMap===m.map&&m.roughnessMap===m.map));
assert(named('paint').some(m=>m.metalness>.35&&m.normalMap===textures.getSurfaceAtlas().texture));
assert(named('headlamp').some(m=>m.emissiveIntensity>1));assert(named('tail').some(m=>m.emissiveIntensity>.5));
steam.setBrakeLights(true);assert(named('tail').every(m=>m.emissiveIntensity===2.2));
steam.setGhostRemaining(3);assert([...stats.mats].every(m=>m.transparent&&m.opacity===.25));
root.traverse(o=>{if(o.isMesh)assert(!o.castShadow&&o.userData.isGhostVehicle)});
steam.setGhostRemaining(0);assert([...stats.mats].every(m=>m.opacity===1&&!m.transparent));root.traverse(o=>{if(o.isMesh)assert(o.castShadow)});
for(const wheel of steam.wheels){const bounds=new THREE.Box3().setFromObject(wheel),size=bounds.getSize(new THREE.Vector3());assert(Math.abs(size.y-2*sharedVehiclePhysics.wheelRadius)<1e-5);}
const png=fs.readFileSync(path.resolve(__dirname,'../assets/menu/steam.png'));assert.equal(png.readUInt32BE(16),900);assert.equal(png.readUInt32BE(20),600);assert.equal(png[25],6);
console.log({triangles:stats.triangles,vertices:stats.vertices,drawBatches:stats.meshes,rivets:steam.body.userData.steamRivetCount,dimensions:stats.size.toArray()});
console.log('PASS detailed indexed metal steam and machined boiler and spoked wheels, shared atlas normal/roughness maps, lights, shadows, ghost fade, wheel radius and menu render.');
