/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name).exports;const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;}
const {Vec3,RaycastResult,ConvexPolyhedron}=require('cannon-es');
const c=load('moon-course'),{createPhysics,createPhysicsWorld,emptyControls}=load('physics'),{createChallengeRun}=load('challenge-run');
const {moonCenterZ,moonLength,moonGravity,moonPointAt,moonHeightAt,moonNearest,moonGates,moonSpawn,moonJumps,moonRoadSamples,moonLost,getMoonRocks}=c;
const world=createPhysicsWorld('moon');
assert.equal(world.gravity.y,-moonGravity);assert(moonGravity<9.81);assert(moonLength>1500&&moonLength<2400);
const hazards=getMoonRocks().filter(r=>r.hazard),solid=getMoonRocks().filter(r=>r.collider);
assert(hazards.length>=6&&solid.length>40);assert.equal(world.bodies.filter(b=>b.shapes.some(s=>s instanceof ConvexPolyhedron)).length,solid.length);
console.log('Moon:',Math.round(moonLength),'m per lap,',c.moonCraters.length,'craters,',hazards.length,'lane rocks,',solid.length,'physical boulders,',c.getMoonTiles().length,'heightfields');
function ray(x,z){const result=new RaycastResult();assert(world.raycastClosest(new Vec3(x,180,z),new Vec3(x,-4,z),{},result));return result.hitPointWorld.y;}
for(let d=20;d<moonLength;d+=37){const p=moonPointAt(d);assert(Math.abs(ray(p.x,p.z)-moonHeightAt(p.x,p.z))<.035,'Exact driveable ground');
 for(const side of [-1,1]){const x=p.x+p.nx*side*20,z=p.z+p.nz*side*20;assert(moonHeightAt(x,z)>moonHeightAt(p.x,p.z)+1.4,'Raised natural crater barrier at '+d);}
}
for(const rock of hazards){assert(moonNearest(rock.x,rock.z).distance>=7.7);assert(ray(rock.x+.12,rock.z+.07)>moonHeightAt(rock.x,rock.z)+rock.ry*.9,'Physical rock blocks vertical rays '+JSON.stringify(rock)+' ray '+ray(rock.x+.12,rock.z+.07)+' ground '+moonHeightAt(rock.x,rock.z));}
assert(moonHeightAt(0,moonCenterZ)<moonHeightAt(-180,moonCenterZ)+15,'Crater relief exists');
// Drive into a deliberately placed obstacle, not just a terrain ray test.
const obstacle=hazards[0],along=moonPointAt(moonNearest(obstacle.x,obstacle.z).s),collisionCar=createPhysics('rally',undefined,'moon');
const approachX=obstacle.x-along.dx*18,approachZ=obstacle.z-along.dz*18;
collisionCar.reset({x:approachX,z:approachZ,y:moonHeightAt(approachX,approachZ)+1.4,yaw:Math.atan2(-along.dx,-along.dz)});
let hit=false;for(let i=0;i<600&&!hit;i++){collisionCar.step(1/60,{...emptyControls(),throttle:true},'high',false);hit=collisionCar.world.contacts.some(c=>{const other=c.bi===collisionCar.chassis?c.bj:c.bj===collisionCar.chassis?c.bi:null;return other&&other.mass===0&&Math.hypot(other.position.x-obstacle.x,other.position.z-obstacle.z)<.1&&other.shapes.some(s=>s instanceof ConvexPolyhedron);});}
assert(hit,'The actual vehicle collides with a visible solid boulder');collisionCar.dispose();
const run=createChallengeRun({},'moon');run.start();run.step(3,moonSpawn);
for(let lap=0;lap<3;lap++)for(const g of moonGates){const pt=d=>({x:g.x+g.dx*d,z:g.z+g.dz*d,y:moonHeightAt(g.x,g.z)+1.2});run.step(1/60,pt(-2));run.step(1/60,pt(2));}
assert.equal(run.status().phase,'finished');
const start=moonPointAt(moonJumps[0].distance-55),yaw=Math.atan2(-start.dx,-start.dz),spawn={x:start.x,z:start.z,y:moonHeightAt(start.x,start.z)+1.5,yaw};
for(const direction of [0,1,-1]){
 const car=createPhysics('rally',undefined,'moon');car.reset(spawn);for(let i=0;i<120;i++)car.step(1/60,{...emptyControls(),brake:true});
 let launched=false,landed=false,air=0,peak=0,angle=0,maxAngle=0,targetAngle=2*Math.PI;
 const f=new Vec3(0,0,-1),a=new Vec3(),up=new Vec3(0,1,0);
 for(let i=0;i<1300;i++){
  const before=car.getStuntSample();let flipBackward=false,flipForward=false;
  if(direction&&launched&&!before.wheels&&!before.bodyContact){car.chassis.vectorToLocalFrame(car.chassis.angularVelocity,a);const remaining=targetAngle-angle;if(remaining>Math.max(0,a.x*a.x/30)+.03){flipBackward=direction===1;flipForward=direction===-1;}else if(a.x*direction>.20||remaining<-.12){flipForward=direction===1;flipBackward=direction===-1;}}
  car.step(1/60,{...emptyControls(),throttle:true,flipBackward,flipForward},'high',false);
  const p=car.chassis.position,sample=car.getStuntSample(),s=moonNearest(p.x,p.z).s,dist=s-moonJumps[0].distance;
  if(!launched&&dist>moonJumps[0].approach-8&&!sample.wheels&&!sample.bodyContact){launched=true;const facing=car.chassis.quaternion.vmult(f);targetAngle=2*Math.PI-direction*Math.asin(Math.max(-1,Math.min(1,facing.y)));}
  if(launched&&!sample.wheels&&!sample.bodyContact){air+=1/60;peak=Math.max(peak,sample.clearance);car.chassis.vectorToLocalFrame(car.chassis.angularVelocity,a);angle+=a.x*direction/60;maxAngle=Math.max(maxAngle,angle);}
  if(launched&&sample.wheels>=2&&dist>moonJumps[0].approach&&car.chassis.quaternion.vmult(up).y>.7&&(!direction||maxAngle>5.5)){landed=true;break;}
  if(dist>160||moonLost(p.x,p.y,p.z))break;
 }
 console.log('Jump direction',direction,{air:air.toFixed(2),peak:peak.toFixed(2),maxAngle:maxAngle.toFixed(2),landed});assert(launched&&landed&&air>.8,'Lunar jump allows a stable landing');if(direction)assert(maxAngle>5.5,'Air time permits full flip');car.dispose();
}
if(process.argv.includes('--lap')){
 const trial=createChallengeRun({},'moon'),car=createPhysics('rally',undefined,'moon');car.reset(moonSpawn);for(let i=0;i<180;i++)car.step(1/60,{...emptyControls(),brake:true});
 trial.start();trial.step(3,car.chassis.position);let cursor=0,lastPassed=0;
 for(let tick=0;tick<28000;tick++){
  const p=car.chassis.position;let closest=cursor,distance=Infinity;
  for(let i=Math.max(0,cursor-5);i<cursor+26;i++){const q=moonRoadSamples[i%moonRoadSamples.length],d=Math.hypot(q.x-p.x,q.z-p.z);if(d<distance){distance=d;closest=i;}}
  cursor=Math.max(cursor,closest);const target=moonRoadSamples[(cursor+12)%moonRoadSamples.length];
  const desired=Math.atan2(-(target.x-p.x),-(target.z-p.z)),yaw=car.getSteeringHeading(),angle=Math.atan2(Math.sin(desired-yaw),Math.cos(desired-yaw));
  const speed=Math.hypot(car.chassis.velocity.x,car.chassis.velocity.z),limit=Math.abs(angle)>.23?8.5:15;
  car.step(1/60,{...emptyControls(),left:angle>.035,right:angle<-.035,throttle:speed<limit,brake:speed>limit+1},'high',false);const status=trial.step(1/60,p);
  if(status.passed!==lastPassed){lastPassed=status.passed;console.log('Physical checkpoint',lastPassed,'at',cursor);}
  if(status.lap===2){console.log('Physical lunar lap',status.elapsed.toFixed(2),'s');break;}
  if(moonLost(p.x,p.y,p.z)||car.isWrecked()){console.log('lost',cursor,p.toString(),angle,speed,status.passed);break;}
 }
 assert.equal(trial.status().lap,2,'A real vehicle completes the lunar track');car.dispose();
}
console.log('PASS lunar terrain, barriers, boulders, gravity, flips and course.');
