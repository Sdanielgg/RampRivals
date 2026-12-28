/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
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
const { Vec3, Quaternion } = require('cannon-es');
const { createPhysics, emptyControls } = load('physics');
const { vehicleList } = load('vehicles');
const right = new Vec3(1,0,0), forward = new Vec3(0,0,-1), up = new Vec3(0,1,0);
const rad = Math.PI/180;
function angles(car){
  const axle=car.chassis.quaternion.vmult(right), nose=car.chassis.quaternion.vmult(forward);
  const horizontal=Math.hypot(nose.x,nose.z);
  const yaw=horizontal>.05?Math.atan2(-nose.x,-nose.z):Math.atan2(-axle.z,axle.x);
  return {yaw,pitch:Math.atan2(nose.y,-nose.x*Math.sin(yaw)-nose.z*Math.cos(yaw)),up:car.chassis.quaternion.vmult(up).y};
}
function angleDiff(a,b){return Math.atan2(Math.sin(a-b),Math.cos(a-b))}
function drop(spec, pitch, moving){
  const car=createPhysics(spec.id,undefined,'stunt'), yaw=.67;
  car.reset({x:650,y:4.7,z:10,yaw});
  const qYaw=new Quaternion(),qPitch=new Quaternion();
  qYaw.setFromAxisAngle(up,yaw);qPitch.setFromAxisAngle(right,pitch*rad);
  qYaw.mult(qPitch,car.chassis.quaternion);
  // Restore a consistent physics pose; the stunt controller must retain it in the air.
  car.restoreState(car.getState());
  if(moving)car.chassis.velocity.set(-Math.sin(yaw)*19,0,-Math.cos(yaw)*19);
  let impact=-1,minY=Infinity,peak=0,maxPitch=0,maxYaw=0,airAfter=0,upMin=1,compression=0;
  let lastY=car.chassis.position.y;
  for(let i=0;i<220;i++){
    car.step(1/60,{...emptyControls(),throttle:moving});
    const sample=car.getStuntSample(),a=angles(car);
    if(impact<0&&(sample.wheels||sample.bodyContact)&&i>5) impact=i;
    if(impact>=0){
      minY=Math.min(minY,car.chassis.position.y);
      peak=Math.max(peak,car.chassis.position.y-minY);
      if(sample.wheels===0&&!sample.bodyContact)airAfter+=1/60;
      maxPitch=Math.max(maxPitch,Math.abs(a.pitch));
      maxYaw=Math.max(maxYaw,Math.abs(angleDiff(a.yaw,yaw)));
      upMin=Math.min(upMin,a.up);
      for(const wheel of car.vehicle.wheelInfos)compression=Math.max(compression,wheel.suspensionRestLength-wheel.suspensionLength);
    }
    lastY=car.chassis.position.y;
  }
  car.dispose();
  const r={impact,peak,airAfter,maxPitch:maxPitch/rad,maxYaw:maxYaw/rad,upMin,compression,lastY};
  console.log(spec.id,'pitch',pitch,'moving',moving,JSON.stringify(Object.fromEntries(Object.entries(r).map(([k,v])=>[k,+v.toFixed(3)]))));
  if(!process.argv.includes('--diagnostic')){
    assert(impact>=0,'Vehicle must land');
    assert(peak<.20,spec.id+' landing rebound is too large');
    assert(airAfter<.12,spec.id+' bounces back into the air');
    assert(maxPitch<40,spec.id+' pitch exceeds a normal landing');
    assert(maxYaw<.05,spec.id+' changes heading without steering');
    assert(upMin>.75,spec.id+' turns upside-down');
    assert(compression>.025,spec.id+' suspension must visibly compress');
  }
  return r;
}
for(const spec of vehicleList)for(const pitch of [0,18,-18])drop(spec,pitch,pitch!==0);
console.log('Landing checks completed.');

// An airborne vehicle is not forced into a fixed pitch when the player releases Q/E.
for(const spec of vehicleList){
  const car=createPhysics(spec.id,undefined,'stunt');
  car.reset({x:650,y:40,z:0,yaw:.91});
  for(let i=0;i<14;i++)car.step(1/60,{...emptyControls(),flipForward:true});
  const held=angles(car);
  assert(held.pitch<-.15,'Forward button must rotate the vehicle');
  for(let i=0;i<6;i++)car.step(1/60,emptyControls());
  assert(Math.abs(angleDiff(angles(car).pitch,held.pitch))>.08,'Physical pitch momentum remains after releasing the button');
  car.dispose();
}
const { stuntJumps, stuntHeightAt }=load('stunt-course');
const launch=stuntJumps[0];
// The steep shoulder of the same ramp creates genuine uneven support: the car can lean.
for(const spec of vehicleList){
  const car=createPhysics(spec.id,undefined,'stunt');
  const x=launch.origin.x+12.6,z=launch.origin.z-23;
  car.reset({x,z,y:stuntHeightAt(x,z)+spec.wheelRadius+1.0,yaw:0});
  let tilt=0;
  for(let i=0;i<130;i++){
    car.step(1/60,emptyControls());
    tilt=Math.max(tilt,Math.abs(car.chassis.quaternion.vmult(right).y));
  }
  console.log(spec.id,'real bank tilt',Math.asin(Math.min(1,tilt))/rad,'degrees');
  assert(tilt>.10,spec.id+' must be able to tilt sideways on genuine uneven ground');
  car.dispose();
}
for(const spec of vehicleList)for(const lateral of [-5,0,5]){
  const car=createPhysics(spec.id,undefined,'stunt');
  car.reset({x:launch.origin.x+lateral,z:launch.origin.z+55,y:1.5,yaw:0});
  for(let i=0;i<120;i++)car.step(1/60,{...emptyControls(),brake:true});
  let airborneTicks=0,landed=false,maxRoll=0,maxYaw=0,pitchMin=Infinity,pitchMax=-Infinity;
  for(let i=0;i<1150;i++){
    car.step(1/60,{...emptyControls(),throttle:true});
    const sample=car.getStuntSample(),a=angles(car);
    const along=(sample.position.x-launch.origin.x)*launch.origin.dx+(sample.position.z-launch.origin.z)*launch.origin.dz;
    maxYaw=Math.max(maxYaw,Math.abs(a.yaw/rad));
    maxRoll=Math.max(maxRoll,Math.abs(car.chassis.quaternion.vmult(right).y));
    pitchMin=Math.min(pitchMin,a.pitch/rad);pitchMax=Math.max(pitchMax,a.pitch/rad);
    if(along>launch.approach-9&&!sample.wheels&&!sample.bodyContact)airborneTicks++;
    else if(airborneTicks>=12&&sample.wheels>=2)landed=true;
    else if(!landed)airborneTicks=0;
    if(landed&&along>launch.approach+launch.descent+12)break;
  }
  assert(landed,spec.id+' must land from the real ramp');
  assert(maxRoll<.1,spec.id+' rolls sideways without cause on an ordinary ramp');
  assert(maxYaw<.1,spec.id+' changes direction on landing');
  console.log(spec.id,'lane',lateral,'normal ramp: roll', (Math.asin(maxRoll)/rad).toFixed(2),'degrees; heading change',maxYaw.toFixed(3),'degrees; natural pitch',pitchMin.toFixed(1),pitchMax.toFixed(1));
  car.dispose();
}
console.log('Natural rotation, real bank tilt and stable ramp landings passed.');
