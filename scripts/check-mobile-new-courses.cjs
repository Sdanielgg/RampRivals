/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name).exports;const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;}
const {appendMobileTerrain}=load('mobile-terrain');
function createMesh(n,height,tolerance){
 const positions=[],indices=[];
 appendMobileTerrain(n,height,tolerance,(i,j)=>{const index=positions.length/3;positions.push(i*2,height(i,j),-j*2);return index;},indices,8);
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({side:THREE.FrontSide}));
}
const flat=(x,z)=>1+x*.1+z*.14;
const exact=createMesh(24,flat,()=>0),compact=createMesh(24,flat,()=>.05);
assert.equal(exact.geometry.index.count/3,1152);assert.equal(compact.geometry.index.count/3,288);
const sharp=createMesh(24,(x,z)=>x===9&&z===9?10:flat(x,z),()=>.05);
assert(sharp.geometry.index.count>compact.geometry.index.count,'Steep features keep detail');
const mixed=createMesh(24,flat,(i)=>i<8?0:.05),ray=new THREE.Raycaster();
for(let x=.15;x<48;x+=.73)for(let z=.15;z<48;z+=.91){
 ray.set(new THREE.Vector3(x,100,-z),new THREE.Vector3(0,-1,0));
 const hit=ray.intersectObject(mixed)[0];assert(hit,'No holes across fan borders');
 assert(Math.abs(hit.point.y-flat(x/2,z/2))<.00001);
}
for(const m of [exact,compact,sharp,mixed]){m.geometry.dispose();m.material.dispose();}
console.log('PASS edge-locked terrain retains sharp features, full playable grid, and watertight mixed LOD.');

const {createPhysicsWorld,createPhysics,emptyControls}=load('physics');
const rayModule=load('heightfield-ray-bounds'),unoptimized=new WeakSet(),mayImprove=rayModule.terrainRayMayImprove;
rayModule.terrainRayMayImprove=(world,...args)=>unoptimized.has(world)||mayImprove(world,...args);
const {valleyPointAt,valleyLength,valleyHeightAt,getValleyTiles,valleyTileAt,valleyCenterX,valleyGroundHeight}=load('valley-course');
const {moonPointAt,moonLength,moonHeightAt,getMoonTiles,moonTileAt,moonCenterZ}=load('moon-course');
const {Vec3,RaycastResult}=require('cannon-es');
const {createValleyScene}=load('valley-scene'),{createMoonScene}=load('moon-scene'),{createProceduralTextures}=load('procedural-textures');
function near(a,b,t=.0000001){assert(Math.abs(a-b)<t,a+' vs '+b);}
function vec(a,b){near(a.x,b.x);near(a.y,b.y);near(a.z,b.z);}
for(const map of ['valley','moon']){
 const isValley=map==='valley',point=isValley?valleyPointAt:moonPointAt,length=isValley?valleyLength:moonLength,height=isValley?valleyHeightAt:moonHeightAt;
 const original=createPhysicsWorld(map),fast=createPhysicsWorld(map);unoptimized.add(original);
 // Numeric grid lookup has the same tile selection including negative world
 // coordinates, exact tile boundaries, and absent outer tiles.
 const tiles=isValley?getValleyTiles():getMoonTiles(),at=isValley?valleyTileAt:moonTileAt;
 const index=new Map(tiles.map(t=>[t.x+':'+t.z,t]));
 const ox=isValley?valleyCenterX:0,oz=isValley?0:moonCenterZ;
 for(const tile of tiles)for(const x of [tile.x,tile.x+.001,tile.x+17.5,tile.x+47.999,tile.x+48])for(const z of [tile.z,tile.z-.001,tile.z-17.5,tile.z-47.999,tile.z-48]){
  const expected=index.get((ox+Math.floor((x-ox)/48)*48)+':'+(oz+Math.ceil((z-oz)/48)*48));assert.equal(at(x,z),expected);
  if(expected){const gx=(x-expected.x)/2,gz=(expected.z-z)/2,i=Math.min(23,Math.floor(gx)),j=Math.min(23,Math.floor(gz)),u=gx-i,v=gz-j,h=expected.heights,a=h[i][j],b=h[i+1][j],c=h[i][j+1],d=h[i+1][j+1];const old=u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);near(isValley?valleyGroundHeight(x,z):height(x,z),old);}
 }
 // Verify actual ray intersections against Cannon's unfiltered SAP query.
 // Include shoulders, lane obstacles and bridge guard rails.
 const stock=createPhysicsWorld(map);stock.broadphase.aabbQuery=Object.getPrototypeOf(stock.broadphase).aabbQuery.bind(stock.broadphase);
 const ra=new RaycastResult(),rb=new RaycastResult();
 for(let k=0;k<800;k++){
  const p=point((k*71.73)%length),offset=(k%13-6)*1.8,x=p.x+p.nx*offset+.11,z=p.z+p.nz*offset+.07,y=height(x,z)+3;
  const from=new Vec3(x,y,z),to=new Vec3(x+(k%7-3)*.25,y-6,z+(k%5-2)*.25);
  const a=stock.raycastClosest(from,to,{skipBackfaces:true},ra),b=fast.raycastClosest(from,to,{skipBackfaces:true},rb);
  assert.equal(a,b);if(a){near(ra.distance,rb.distance);vec(ra.hitPointWorld,rb.hitPointWorld);vec(ra.hitNormalWorld,rb.hitNormalWorld);assert.equal(ra.shape.type,rb.shape.type);}ra.reset();rb.reset();
 }
 console.log(map,'numeric heightfields and 800 exact Cannon rays match');
 original.broadphase.collisionPairs=Object.getPrototypeOf(original.broadphase).collisionPairs.bind(original.broadphase);
 const a=createPhysics('police',original,map),b=createPhysics('police',fast,map);
 let priorPairs=0,newPairs=0,priorRays=0,newRays=0,oldMs=0,newMs=0;
 for(const [world,counter] of [[original,()=>priorRays++],[fast,()=>newRays++]]){const ray=world.raycastClosest.bind(world);world.raycastClosest=(...args)=>{counter();return ray(...args);};}
 for(const [world,counter] of [[original,n=>priorPairs+=n],[fast,n=>newPairs+=n]]){
  const pair=world.broadphase.collisionPairs.bind(world.broadphase);
  world.broadphase.collisionPairs=(w,p,q)=>{pair(w,p,q);counter(p.length);};
 }
 for(let section=0;section<9;section++){
  const p=point(12+length*section/9),side=section%3===0?0:section%3===1?6:-6;
  const x=p.x+p.nx*side,z=p.z+p.nz*side;
  const spawn={x,z,y:height(x,z)+1.4,yaw:Math.atan2(-p.dx,-p.dz)};
  a.reset(spawn);b.reset(spawn);
  for(let i=0;i<200;i++){
   const input={...emptyControls(),throttle:i>25&&i<150,brake:i>=150,flipForward:i>80&&i<100,left:section%2===0&&i>100&&i<125};
   let now=performance.now();a.step(1/60,input,'high',false);a.getWheelTransforms();oldMs+=performance.now()-now;
   now=performance.now();b.step(1/60,input,'high',false);b.getWheelTransforms();newMs+=performance.now()-now;
   vec(a.chassis.position,b.chassis.position);vec(a.chassis.velocity,b.chassis.velocity);vec(a.chassis.angularVelocity,b.chassis.angularVelocity);vec(a.chassis.quaternion,b.chassis.quaternion);near(a.chassis.quaternion.w,b.chassis.quaternion.w);
   assert.equal(a.isWrecked(),b.isWrecked());
   for(let j=0;j<a.vehicle.wheelInfos.length;j++){const v=a.vehicle.wheelInfos[j],w=b.vehicle.wheelInfos[j];assert.equal(v.isInContact,w.isInContact);near(v.suspensionLength,w.suspensionLength);}
  }
 }
 assert(newPairs<priorPairs*.5,'Distant terrain must not enter narrowphase');
 assert(newRays<priorRays*.5,'Dominated tread rays must be skipped');
 console.log(map,'collision pairs',priorPairs,'->',newPairs,'rays',priorRays,'->',newRays,'for 1800 ticks, same exact states;',oldMs.toFixed(1),'->',newMs.toFixed(1),'ms on PC');
 a.dispose();b.dispose();
 // The camera-facing mobile ground must be identical to PC inside the
 // whole playable corridor, not just at the centreline.
 const textures=createProceduralTextures(true),factory=isValley?createValleyScene:createMoonScene;
 const mobile=factory(textures,true,true),desktop=factory(textures,true,false);
 const groundKey=isValley?'autumnSoil':'regolith',gather=scene=>{
  const result=[];scene.group.traverse(o=>{if(o.isMesh&&o.userData.courseSurface===groundKey&&o.userData.bakedReceiver)result.push(o);});return result;
 };
 const full=gather(desktop),low=gather(mobile);
 const ray=new THREE.Raycaster();
 for(let s=20;s<length;s+=67){
  const p=point(s);
  for(const offset of [-40,-20,-9,0,9,20,40]){
   const x=p.x+p.nx*offset+.11,z=p.z+p.nz*offset+.07;
   ray.set(new THREE.Vector3(x,180,z),new THREE.Vector3(0,-1,0));
   const hi=ray.intersectObjects(full,false)[0],lo=ray.intersectObjects(low,false)[0];
   assert.equal(!!hi,!!lo);if(hi)near(hi.point.y,lo.point.y,.0001);
  }
 }
 console.log(map,'all sampled playable mobile surfaces equal desktop');
 for(const scene of [mobile,desktop]){
  const geos=new Set(),mats=new Set();scene.group.traverse(o=>{if(o.isMesh){geos.add(o.geometry);if(o.isInstancedMesh)o.dispose();}if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);});
  geos.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());scene.surfaceMaps.dispose();
 }
 textures.dispose();
}
console.log('PASS both new courses preserve physics and playable terrain across mobile/desktop.');
