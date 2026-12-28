/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const assert = require('node:assert/strict');
const ts = require('typescript');
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name).exports;
  const filename = path.resolve(__dirname, '../src/game', name + '.ts');
  const mod = new Module(filename, module); mod.filename = filename; mod.paths = module.paths; cache.set(name, mod);
  mod.require = request => request.startsWith('./') ? load(request.slice(2)) : Module.prototype.require.call(mod, request);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
  return mod.exports;
}
const { Vec3, RaycastResult } = require('cannon-es');
const { stuntCourse, stuntLength, stuntGates, stuntJumps, stuntFeatures, stuntTerrains, stuntHeightAt, stuntPointAt, stuntSpawn }=load('stunt-course');
const { createChallengeRun }=load('challenge-run');
const { createPhysics, createPhysicsWorld, emptyControls }=load('physics');
const { vehicleList }=load('vehicles');
assert(stuntLength > 1400 && stuntLength < 1800);
assert.equal(stuntCourse.laps,3);
assert.equal(stuntJumps.length,6);
assert.equal(stuntFeatures.filter(f=>f.type==='hill').length,2);
assert.equal(stuntGates.length,9);
assert.equal(stuntCourse.recoveryPenalty,15);
assert.deepEqual(stuntPointAt(0),stuntPointAt(stuntLength));
const world=createPhysicsWorld('stunt');
for(const feature of stuntFeatures){
 const p=feature.origin;
 for(const along of [0.25, feature.approach*.42, feature.approach,feature.approach+feature.descent*.4,feature.approach+feature.descent-.2]){
  for(const lateral of [-9.2,0,9.2,12.2]){
   const x=p.x+p.dx*along+p.nx*lateral,z=p.z+p.dz*along+p.nz*lateral;
   const hit=new RaycastResult();
   assert(world.raycastClosest(new Vec3(x,25,z),new Vec3(x,-2,z),{},hit));
   assert(Math.abs(hit.hitPointWorld.y-stuntHeightAt(x,z))<.001,'Ramp height agrees with Cannon raycast '+feature.name+' '+x+','+z+' physical='+hit.hitPointWorld.y+' expected='+stuntHeightAt(x,z));
  }
 }
}
const run=createChallengeRun({},'stunt');
run.start('jeep');run.step(3,stuntSpawn);
function cross(gate,reverse=false,lateral=0){
 const pos=d=>({x:gate.x+gate.dx*(reverse?-d:d)+gate.nx*lateral,z:gate.z+gate.dz*(reverse?-d:d)+gate.nz*lateral,y:stuntHeightAt(gate.x,gate.z)+1});
 run.step(1/60,pos(-2));return run.step(1/60,pos(2));
}
cross(stuntGates.at(-1));assert.equal(run.status().passed,0);
cross(stuntGates[0],true);assert.equal(run.status().passed,0);
cross(stuntGates[0],false,25);assert.equal(run.status().passed,0);
const beforeRecovery=run.status().elapsed;
const firstRecovery=run.recover();assert.equal(run.status().elapsed,beforeRecovery+15);assert.equal(run.status().recoveries,1);assert.equal(run.status().recoveryPenalty,15);assert.equal(run.status().passed,0);
assert.equal(firstRecovery.x,stuntSpawn.x);assert.equal(firstRecovery.z,stuntSpawn.z);
for(let lap=1;lap<=3;lap++){
 for(const gate of stuntGates)cross(gate);
 assert.equal(run.status().passed,lap*stuntGates.length);
 assert.equal(run.status().phase,lap<3?'running':'finished');
 if(lap===1){const before=run.status().elapsed;const last=stuntGates.at(-1),point=run.recover();assert.equal(run.status().elapsed,before+15);assert.equal(run.status().passed,9);assert.equal(run.status().recoveries,2);assert(Math.hypot(point.x-last.x,point.z-last.z)<3.01);}
 assert.equal(run.status().lap,Math.min(lap+1,3));
}
assert.equal(run.status().total,27);
assert.equal(run.recover(),null,'Recovery does not alter a finished race');
assert.equal(run.status().recoveries*run.status().recoveryPenalty,30);
console.log('Map checks:',Math.round(stuntLength),'m per lap,',stuntGates.length,'gates, six jumps, two hills,',stuntTerrains.length,'collision tiles, three ordered laps.');

// Symmetric jumps stabilise accidental roll, but pitch retains physical momentum.
const sideAxis = new Vec3(1,0,0);
for(const spec of vehicleList){
  for(const yaw of [0,.8,Math.PI/2,-2.4]){
    const car=createPhysics(spec.id,undefined,'stunt');
    car.reset({x:650,y:40,z:0,yaw});
    const right=new Vec3(Math.cos(yaw),0,-Math.sin(yaw));
    const sideways=new Vec3(Math.sin(yaw),0,Math.cos(yaw));
    right.scale(-1.1,car.chassis.angularVelocity);
    car.chassis.angularVelocity.vadd(sideways.scale(.65),car.chassis.angularVelocity);
    for(let i=0;i<30;i++)car.step(1/60,emptyControls());
    const front=car.chassis.quaternion.vmult(new Vec3(0,0,-1));
    assert(front.y<-.15,'The vehicle retains natural pitch momentum without any input');
    assert(Math.abs(car.chassis.quaternion.vmult(sideAxis).y)<.055,'Unmotivated lateral rotation fades away on a symmetric jump');
    assert(car.chassis.angularVelocity.dot(right)<-.1,'Pitch is not locked');
    car.dispose();
  }
}
const steeringCar=createPhysics('jeep',undefined,'stunt');
steeringCar.reset({x:450,y:1.5,z:135,yaw:0});
for(let i=0;i<120;i++)steeringCar.step(1/60,{...emptyControls(),brake:true});
for(let i=0;i<75;i++)steeringCar.step(1/60,{...emptyControls(),throttle:true,left:true});
assert(Math.abs(steeringCar.chassis.quaternion.vmult(sideAxis).z)>.08,'Steering on the road still changes yaw');
steeringCar.dispose();
console.log('Natural pitch, symmetric roll stabilisation and steering passed.');


const launch=stuntJumps[0], localForward=new Vec3(0,0,-1);
for(const spec of vehicleList){
 const car=createPhysics(spec.id,undefined,'stunt');
 const spawn={x:launch.origin.x,z:launch.origin.z+55,y:1.5,yaw:0};
 car.reset(spawn);
 for(let i=0;i<120;i++)car.step(1/60,{...emptyControls(),brake:true});
 let maxClearance=0,air=0,longestAir=0,peak=0,landed=false,flightStarted=false;
 for(let tick=0;tick<1100;tick++){
  car.step(1/60,{...emptyControls(),throttle:true});
  const sample=car.getStuntSample();
  const along=(sample.position.x-launch.origin.x)*launch.origin.dx+(sample.position.z-launch.origin.z)*launch.origin.dz;
  maxClearance=Math.max(maxClearance,sample.clearance);peak=Math.max(peak,sample.position.y);
  if(along>launch.approach-9&&sample.wheels===0&&!sample.bodyContact){
   air+=1/60;longestAir=Math.max(longestAir,air);if(air>.3)flightStarted=true;
  }else if(sample.wheels>=3){if(flightStarted&&along>launch.approach){landed=true;break;}air=0;}
  if(along>140)break;
 }
 console.log(spec.id,'airtime',longestAir.toFixed(2),'peak',peak.toFixed(2),'clearance',maxClearance.toFixed(2),'landed',landed,car.chassis.position.toString());
 assert(longestAir>.5,spec.id+' must actually leave the ramp');
 assert(maxClearance>.8,spec.id+' has clearance to rotate in the air');
 car.dispose();
}
console.log('All four vehicles can launch from the first ramp.');

// Exercise the real airborne pitch controls, then counter-rotate to land upright.
for(const direction of [1,-1]){
const flipCar=createPhysics('gt3',undefined,'stunt');
flipCar.reset({x:launch.origin.x,z:launch.origin.z+55,y:1.5,yaw:0});
for(let i=0;i<120;i++)flipCar.step(1/60,{...emptyControls(),brake:true});
let airborne=false, landed=false, angle=0, targetAngle=2*Math.PI, maxAngle=0;
const ang=new Vec3();
for(let tick=0;tick<1200;tick++){
 const before=flipCar.getStuntSample();
 let flipBackward=false,flipForward=false;
 if(airborne&&before.wheels===0&&!before.bodyContact){
  flipCar.chassis.vectorToLocalFrame(flipCar.chassis.angularVelocity,ang);
  const remaining=targetAngle-angle;
  // Brake the rotation before completing it; this is a test driver using the real Q/E controls.
  if(remaining>Math.max(0,ang.x*ang.x/30)+.03){flipBackward=direction===1;flipForward=direction===-1;}
  else if(ang.x*direction>.20||remaining<-.12){flipForward=direction===1;flipBackward=direction===-1;}
 }
 flipCar.step(1/60,{...emptyControls(),throttle:true,flipBackward,flipForward});
 const sample=flipCar.getStuntSample();
 const along=(sample.position.x-launch.origin.x)*launch.origin.dx+(sample.position.z-launch.origin.z)*launch.origin.dz;
 if(!airborne&&along>launch.approach-8&&sample.wheels===0&&!sample.bodyContact){
  airborne=true;const facing=flipCar.chassis.quaternion.vmult(localForward);
  targetAngle=2*Math.PI-direction*Math.asin(Math.max(-1,Math.min(1,facing.y)));
 }
 if(airborne&&sample.wheels===0&&!sample.bodyContact){
  flipCar.chassis.vectorToLocalFrame(flipCar.chassis.angularVelocity,ang);angle+=ang.x*direction/60;maxAngle=Math.max(maxAngle,angle);
 }
 if(airborne&&sample.wheels>=3&&maxAngle>5.5){
  const up=flipCar.chassis.quaternion.vmult(new Vec3(0,1,0)).y;
  if(up>.75){landed=true;console.log(direction===-1?'Real front flip:':'Real back flip:',maxAngle.toFixed(2),'radians; upright landing',up.toFixed(2));break;}
 }
 if(along>155)break;
}
assert(maxAngle>5.5,'Airborne controls allow a full rotation for direction '+direction);
assert(landed,'A controlled flip can land upright for direction '+direction);
flipCar.dispose();
}
console.log('Physical flip and landing checks passed.');

if(process.argv.includes('--lap')){
 const { stuntSamples }=load('stunt-course');
 const car=createPhysics('jeep',undefined,'stunt');car.reset(stuntSpawn);
 for(let i=0;i<180;i++)car.step(1/60,{...emptyControls(),brake:true});
 const trial=createChallengeRun({},'stunt');trial.start();trial.step(3,car.chassis.position);
 let cursor=0,lastPassed=0;
 const stepLength=stuntLength/stuntSamples.length;
 for(let tick=0;tick<15000;tick++){
  const position=car.chassis.position;
  let closest=cursor,distance=Infinity;
  for(let i=Math.max(0,cursor-3);i<cursor+12;i++){
   const p=stuntSamples[i%stuntSamples.length],d=Math.hypot(p.x-position.x,p.z-position.z);
   if(d<distance){distance=d;closest=i;}
  }
  cursor=Math.max(cursor,closest);
  const target=stuntSamples[(cursor+4)%stuntSamples.length];
  const forward=car.chassis.quaternion.vmult(localForward);
  const desired=Math.atan2(-(target.x-position.x),-(target.z-position.z));
  const yaw=Math.atan2(-forward.x,-forward.z);
  const angle=Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw));
  const speed=car.chassis.velocity.length();
  const limit=Math.abs(angle)>.3?8.5:14;
  car.step(1/60,{...emptyControls(),left:angle>.04,right:angle<-.04,throttle:speed<limit,brake:speed>limit+1});
  const status=trial.step(1/60,position);
  if(status.passed!==lastPassed){lastPassed=status.passed;console.log('Physical checkpoint',lastPassed,'at',Math.round(cursor*stepLength),'m');}
  if(status.lap===2){console.log('Physical lap complete',status.elapsed.toFixed(2),'s');break;}
 }
 assert.equal(trial.status().lap,2,'A real vehicle completes the full route, not only simulated checkpoints');
 car.dispose();
}
