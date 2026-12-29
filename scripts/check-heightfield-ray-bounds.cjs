/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const {Vec3,RaycastResult,AABB}=require('cannon-es');
const cache=new Map();
function load(name){
 if(cache.has(name))return cache.get(name).exports;
 const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);
 mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
 mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
 return mod.exports;
}
const {createPhysicsWorld,createPhysics,emptyControls}=load('physics');
const {cityPointAt,cityLength,citySpawn}=load('city-course');
const {stuntPointAt,stuntLength,stuntSpawn}=load('stunt-course');
function original(world){world.broadphase.aabbQuery=Object.getPrototypeOf(world.broadphase).aabbQuery.bind(world.broadphase);}
function near(a,b,tolerance=1e-7){assert(Math.abs(a-b)<tolerance, a+' vs '+b);}
function compareVector(a,b){near(a.x,b.x);near(a.y,b.y);near(a.z,b.z);}
for(const map of ['city','stunt']){
 const old=createPhysicsWorld(map),fast=createPhysicsWorld(map);original(old);
 const point=map==='city'?cityPointAt:stuntPointAt,length=map==='city'?cityLength:stuntLength,spawn=map==='city'?citySpawn:stuntSpawn;
 const a=new RaycastResult(),b=new RaycastResult();
 let oldCandidates=0,newCandidates=0;
 for(let i=0;i<800;i++){
  const p=point((i*71.73)%length);const x=p.x+(i%7-3)*2.1,z=p.z+(i%5-2)*1.7,y=15;
  const from=new Vec3(x,y,z),to=new Vec3(x+(i%9-4)*.5,-2,z+(i%11-5)*.4);
  const aabb=new AABB({lowerBound:new Vec3(Math.min(from.x,to.x),-2,Math.min(from.z,to.z)),upperBound:new Vec3(Math.max(from.x,to.x),y,Math.max(from.z,to.z))});
  oldCandidates+=old.broadphase.aabbQuery(old,aabb,[]).length;
  newCandidates+=fast.broadphase.aabbQuery(fast,aabb,[]).length;
  const ah=old.raycastClosest(from,to,{skipBackfaces:true},a),bh=fast.raycastClosest(from,to,{skipBackfaces:true},b);
  assert.equal(ah,bh);if(ah){near(a.distance,b.distance);compareVector(a.hitNormalWorld,b.hitNormalWorld);compareVector(a.hitPointWorld,b.hitPointWorld);assert.equal(a.shape.type,b.shape.type);}a.reset();b.reset();
 }
 assert(newCandidates<oldCandidates*.1,map+' must avoid distant heightfields');
 console.log(map,oldCandidates,'->',newCandidates,'ray candidates, 800 exact raycasts');
 const slowCar=createPhysics('police',old,map),fastCar=createPhysics('police',fast,map);
 slowCar.reset(spawn);fastCar.reset(spawn);
 let slowMs=0,fastMs=0,maxError=0;
 for(let i=0;i<900;i++){
  const input={...emptyControls(),throttle:i>100&&i<670,brake:i>=670,flipForward:i>250&&i<300};
  let start=performance.now();slowCar.step(1/60,input,'high',false);slowCar.getWheelTransforms();if(i>=100)slowMs+=performance.now()-start;
  start=performance.now();fastCar.step(1/60,input,'high',false);fastCar.getWheelTransforms();if(i>=100)fastMs+=performance.now()-start;
  const error=slowCar.chassis.position.distanceTo(fastCar.chassis.position);maxError=Math.max(error,maxError);
  compareVector(slowCar.chassis.position,fastCar.chassis.position);compareVector(slowCar.chassis.velocity,fastCar.chassis.velocity);
  near(slowCar.chassis.quaternion.w,fastCar.chassis.quaternion.w);compareVector(slowCar.chassis.quaternion,fastCar.chassis.quaternion);
  assert.equal(slowCar.isWrecked(),fastCar.isWrecked());
  for(let w=0;w<4;w++){const a=slowCar.vehicle.wheelInfos[w],b=fastCar.vehicle.wheelInfos[w];assert.equal(a.isInContact,b.isInContact);near(a.suspensionLength,b.suspensionLength);}
 }
 console.log(map,'800 warmed ticks (PC estimate, not phone):',slowMs.toFixed(1),'->',fastMs.toFixed(1),'ms; position error',maxError);
 slowCar.dispose();fastCar.dispose();
}
console.log('PASS conservative heightfield ray bounds: exact terrain hits, contacts, vehicle poses and suspension across maps.');
