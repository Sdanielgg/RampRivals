/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name).exports;const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;}
const {Vec3,RaycastResult}=require('cannon-es');
const c=load('valley-course'),{createPhysics,createPhysicsWorld,emptyControls}=load('physics'),{createChallengeRun}=load('challenge-run');
const {valleyCenterX:X,valleyBridgeZ:Z,valleyReturnZ:R,valleyDeckAt,valleyHeightAt,valleyPointAt,valleyLength,valleyGates,valleySpawn,valleyLost,valleyRoadSamples}=c;
const world=createPhysicsWorld('valley');
console.log('Valley',valleyLength.toFixed(1),'metres per lap;',c.getValleyTiles().length,'physical tiles;',world.bodies.length,'bodies');
assert(valleyLength>1600&&valleyLength<2500);assert.equal(c.valleyCourse.laps,3);
function ray(x,z){const result=new RaycastResult();assert(world.raycastClosest(new Vec3(x,220,z),new Vec3(x,-4,z),{},result));return result.hitPointWorld.y;}
for(const x of [-120,-70,-46,-35,-16,16,30,70,120]){
 assert(Math.abs(ray(X+x,Z)-valleyDeckAt(X+x,Z))<.055,'Bridge slab exactly matches rendering: '+x+' '+ray(X+x,Z));
 assert(Math.abs(ray(X+x,R)-valleyDeckAt(X+x,R))<.055,'Return bridge exact');
}
for(const x of [-10,-5,0,5,10]){assert.equal(valleyDeckAt(X+x,Z),null);assert(ray(X+x,Z)<5,'No hidden collision across the river gap');}
for(let s=20;s<valleyLength;s+=29){const p=valleyPointAt(s);if(c.valleyGap(p.x,p.z))continue;const expected=valleyHeightAt(p.x,p.z);assert(Math.abs(ray(p.x,p.z)-expected)<.09,'Actual terrain height at '+s+' '+ray(p.x,p.z)+' '+expected);}
assert(valleyLost(X,2.4,Z));assert(!valleyLost(X,39,Z));
const run=createChallengeRun({},'valley');run.start();run.step(3,valleySpawn);
for(let lap=0;lap<3;lap++)for(const g of valleyGates){const pt=d=>({x:g.x+g.dx*d,z:g.z+g.dz*d,y:valleyHeightAt(g.x,g.z)+1.4});run.step(1/60,pt(-2));run.step(1/60,pt(2));}
assert.equal(run.status().phase,'finished');assert.equal(run.status().total,27);
console.log('Physical bridge and terrain match; three ordered laps and water recovery pass.');
for(const carId of ['rally','police','cart']){
 const car=createPhysics(carId,undefined,'valley');car.reset({x:X-122,y:31.5,z:Z,yaw:-Math.PI/2});
 for(let i=0;i<120;i++)car.step(1/60,{...emptyControls(),brake:true});
 let launched=false,landed=false,air=0,minY=Infinity,peak=0,speed=0,passedGap=false;
 for(let i=0;i<1100;i++){
  const t=car.step(1/60,{...emptyControls(),throttle:true},'high',false),p=car.chassis.position;
  const wheels=car.vehicle.wheelInfos.filter(w=>w.isInContact).length;
  if(p.x>X-17&&p.x<X+60&&!wheels){launched=true;air+=1/60;peak=Math.max(peak,p.y);if(p.x>=X-12&&p.x<=X+12){minY=Math.min(minY,p.y);speed=Math.max(speed,t.speed);}}
  if(p.x>X+12&&p.y>30)passedGap=true;
  if(launched&&p.x>X+14&&wheels>=2&&p.y>=30){landed=true;break;}
  if(p.y<3||p.x>X+135)break;
 }
 console.log(carId,{launched,landed,air,minY,peak,speed,passedGap,x:car.chassis.position.x-X,y:car.chassis.position.y});
 assert(launched&&landed&&passedGap&&air>.6,'Real vehicle must cross the actual gap and land on the opposite bank');car.dispose();
}
// Both controlled 360-degree rotations must fit the open bridge.
for(const direction of [1,-1]){
 const car=createPhysics('rally',undefined,'valley');car.reset({x:X-122,y:31.5,z:Z,yaw:-Math.PI/2});
 for(let i=0;i<120;i++)car.step(1/60,{...emptyControls(),brake:true});
 const localForward=new Vec3(0,0,-1),angular=new Vec3(),upAxis=new Vec3(0,1,0);
 let airborne=false,landed=false,angle=0,maxAngle=0,targetAngle=2*Math.PI;
 for(let tick=0;tick<1200;tick++){
  const before=car.getStuntSample();
  let flipBackward=false,flipForward=false;
  if(airborne&&before.wheels===0&&!before.bodyContact){
   car.chassis.vectorToLocalFrame(car.chassis.angularVelocity,angular);
   const remaining=targetAngle-angle;
   if(remaining>Math.max(0,angular.x*angular.x/30)+.03){flipBackward=direction===1;flipForward=direction===-1;}
   else if(angular.x*direction>.20||remaining<-.12){flipForward=direction===1;flipBackward=direction===-1;}
  }
  car.step(1/60,{...emptyControls(),throttle:true,flipBackward,flipForward},'high',false);
  const sample=car.getStuntSample();
  if(!airborne&&sample.position.x>X-17&&sample.wheels===0&&!sample.bodyContact){
   airborne=true;const facing=car.chassis.quaternion.vmult(localForward);
   targetAngle=2*Math.PI-direction*Math.asin(Math.max(-1,Math.min(1,facing.y)));
  }
  if(airborne&&sample.wheels===0&&!sample.bodyContact){car.chassis.vectorToLocalFrame(car.chassis.angularVelocity,angular);angle+=angular.x*direction/60;maxAngle=Math.max(maxAngle,angle);}
  if(airborne&&sample.position.x>X+14&&sample.wheels>=2&&maxAngle>5.5&&car.chassis.quaternion.vmult(upAxis).y>.75){landed=true;break;}
  if(sample.position.y<3||sample.position.x>X+135)break;
 }
 console.log(direction===1?'Bridge backflip':'Bridge frontflip',maxAngle.toFixed(2),'radians; upright landing',landed);
 assert(maxAngle>5.5&&landed,'Complete a controlled bridge flip and land upright');
 car.dispose();
}
if(process.argv.includes('--lap')){
 const trial=createChallengeRun({},'valley'),car=createPhysics('rally',undefined,'valley');car.reset(valleySpawn);
 for(let i=0;i<180;i++)car.step(1/60,{...emptyControls(),brake:true});
 trial.start();trial.step(3,car.chassis.position);
 let cursor=0,lastPassed=0;const forward=new Vec3(0,0,-1);
 for(let tick=0;tick<28000;tick++){
  const p=car.chassis.position;let closest=cursor,distance=Infinity;
  for(let i=Math.max(0,cursor-5);i<cursor+26;i++){const q=valleyRoadSamples[i%valleyRoadSamples.length],d=Math.hypot(q.x-p.x,q.z-p.z);if(d<distance){distance=d;closest=i;}}
  cursor=Math.max(cursor,closest);
  const target=valleyRoadSamples[(cursor+12)%valleyRoadSamples.length],nose=car.chassis.quaternion.vmult(forward);
  const desired=Math.atan2(-(target.x-p.x),-(target.z-p.z)),yaw=car.getSteeringHeading()??Math.atan2(-nose.x,-nose.z),angle=Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw));
  const bridge=Math.abs(p.z-Z)<14&&p.x<X+100&&p.x>X-140;
  const speed=Math.hypot(car.chassis.velocity.x,car.chassis.velocity.z),limit=bridge?27:Math.abs(angle)>.23?8.5:15;
  car.step(1/60,{...emptyControls(),left:angle>.035,right:angle<-.035,throttle:speed<limit,brake:speed>limit+1},'high',false);
  const status=trial.step(1/60,p);
  if(status.passed!==lastPassed){lastPassed=status.passed;console.log('Physical checkpoint',lastPassed,'at',cursor);}
  if(status.lap===2){console.log('Physical valley lap',status.elapsed.toFixed(2),'s');break;}
  if(valleyLost(p.x,p.y,p.z)||car.isWrecked()){console.log('lost',cursor,p.toString(),angle,speed,car.getSteeringHeading(),status.passed);break;}
 }
 assert.equal(trial.status().lap,2,'A real vehicle completes the physical valley loop');car.dispose();
}
console.log('PASS Valley Dourado physics and race.');
