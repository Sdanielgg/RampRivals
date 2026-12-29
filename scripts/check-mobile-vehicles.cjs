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
const {vehicles}=load('vehicles'),{createVehicleModel}=load('vehicle-model'),{createProceduralTextures}=load('procedural-textures');
const {withVehicleDetail,vehicleSegments}=load('vehicle-detail');
assert.throws(()=>withVehicleDetail('mobile',()=>{throw Error('test');}));assert.equal(vehicleSegments(80),80);
const textures=createProceduralTextures(true);
function measure(spec,detail){
 const car=createVehicleModel(spec,textures,detail),root=new THREE.Group();root.add(car.body,...car.wheels);
 const suspension=spec.suspensionRest-9.81/(4*spec.suspensionStiffness);
 car.wheels.forEach((wheel,i)=>wheel.position.set(i%2?spec.track:-spec.track,-suspension,i<2?-1.12:1.15));
 car.syncWheelVisuals?.();root.updateMatrixWorld(true);
 let triangles=0,draws=0;const mats=new Set(),geos=new Set();
 root.traverse(o=>{if(o.isMesh){draws++;const g=o.geometry,p=g.getAttribute('position');triangles+=(g.index?.count??p.count)/3;assert(p.count>0);for(const v of p.array)assert(Number.isFinite(v));geos.add(g);mats.add(o.material);}});
 const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).toArray();
 const visibleWheels=car.wheels.filter(o=>o.children.length>0).length;
 assert.equal(visibleWheels,spec.id==='bike'?2:4);
 car.setBrakeLights(true);assert([...mats].some(m=>m.name==='tail'&&m.emissiveIntensity===2.2));
 const originals=[...mats].map(m=>({m,opacity:m.opacity,transparent:m.transparent}));
 car.setGhostRemaining(3);assert(originals.every(({m,opacity})=>m.transparent&&m.opacity===opacity*.25));
 car.setGhostRemaining(0);assert(originals.every(({m,opacity,transparent})=>m.opacity===opacity&&m.transparent===transparent));
 if(spec.id==='police'||spec.id==='ambulance'){
  const ray=new THREE.Raycaster();
  for(const z of [-1.4,-.8,0,.8,1.4])for(const x of [-.5,0,.5]){
   ray.set(new THREE.Vector3(x,-2,z),new THREE.Vector3(0,1,0));assert(ray.intersectObjects(car.body.children.filter(o=>o.isMesh),false).length,'Closed underside '+spec.id+' '+x+','+z);
  }
  car.setEmergencyTime(0,false);assert([...mats].some(m=>m.name==='emergency-left'&&m.emissiveIntensity>.5));
 }
 geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());
 return {triangles,draws,size};
}
let highTotal=0,lowTotal=0;
for(const spec of Object.values(vehicles)){
 const high=measure(spec,'high'),low=measure(spec,'mobile');highTotal+=high.triangles;lowTotal+=low.triangles;
 console.log(spec.id,high.triangles,'->',low.triangles,'tris,',low.draws,'batches',low.size.map(n=>n.toFixed(3)));
 assert(low.triangles<=high.triangles);if(high.triangles>40000)assert(low.triangles<high.triangles*.45,spec.id+' substantially reduced');
 for(let i=0;i<3;i++)assert(Math.abs(high.size[i]-low.size[i])<.15,'Silhouette bounds '+spec.id+' axis '+i);
}
console.log('PASS mobile vehicle LOD; all 15 models, original high '+highTotal+' -> mobile '+lowTotal+' triangles, ghosts, lamps, suspension pose holders and bounds.');
textures.dispose();
