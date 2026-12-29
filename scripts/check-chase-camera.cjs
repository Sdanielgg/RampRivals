/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name).exports;
  const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);
  mod.filename=file;mod.paths=module.paths;cache.set(name,mod);
  mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
  return mod.exports;
}
const {Quaternion,Vec3}=require('cannon-es');
const {createPhysics,emptyControls}=load('physics');
const {createChaseHeading,createOrbitCamera}=load('orbit-camera');
const {stuntSpawn}=load('stunt-course'),{citySpawn}=load('city-course'),{moonSpawn}=load('moon-course');
const {createSpeedFov}=load('speed-fov');
const up=new Vec3(0,1,0),right=new Vec3(1,0,0),forward=new Vec3(0,0,-1),back=new Vec3(0,0,1);
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const close=(a,b,msg)=>assert(Math.abs(delta(a,b))<1e-8,msg+': '+a+' vs '+b);
function rotation(yaw,pitch,roll){
  const q=new Quaternion();q.setFromAxisAngle(up,yaw);
  const p=new Quaternion();p.setFromAxisAngle(right,pitch);
  const r=new Quaternion();r.setFromAxisAngle(back,roll);
  return q.mult(p).mult(r);
}
for(const fps of [30,60,120])for(const response of [1.8,2.2])for(const authoritative of [true,false]){
 const heading=createChaseHeading(),yaw=2.9,dt=1/fps;
 const step=(q,grounded,snap=false,value=yaw)=>heading.update(q,dt,response,snap,authoritative?value:null,grounded);
 close(step(rotation(yaw,0,0),true,true),yaw,'Spawn heading');
 for(const axis of ['pitch','roll','both'])for(const sign of [-1,1])for(let i=0;i<=fps;i++){
  const angle=sign*i/fps*Math.PI*2;
  const q=rotation(yaw,axis==='roll'?0:angle,axis==='pitch'?0:angle);
  close(step(q,false,i===Math.floor(fps/2)),yaw,'No chase orbit during '+axis);
 }
 const next=-2.9;
 let current=step(rotation(next,.1,.12),true,false,next);
 assert(delta(current,yaw)>0&&delta(current,next)<0,'Smooth steering takes the short route across pi');
 for(let i=0;i<5*fps;i++)current=step(rotation(next,.1,.12),true,false,next);
 assert(Math.abs(delta(current,next))<.001,'Grounded steering retargets the camera');
 heading.reset();close(step(rotation(-1,0,0),false,true,-1),-1,'New checkpoint snaps to its own heading before contact');
}
const orbit=createOrbitCamera(),before=orbit.offset(13);orbit.begin(1,0,0);orbit.move(1,50,10);orbit.end(1);assert.notDeepEqual(orbit.offset(13),before,'Manual orbit remains usable');
for(const [course,spawn] of [['stunt',stuntSpawn],['city',citySpawn],['moon',moonSpawn]])for(const direction of ['flipForward','flipBackward']){
 const car=createPhysics('rally',undefined,course),yaw=.72;
 car.reset({...spawn,y:80,yaw});
 const heading=createChaseHeading(),fov=createSpeedFov();
 car.chassis.velocity.set(-Math.sin(yaw)*17,0,-Math.cos(yaw)*17);
 let totalPitch=0,previousPitch=0,air=0,minUp=1,maxDrift=0,peakFov=0;
 for(let i=0;i<120;i++){
  const telemetry=car.step(1/60,{...emptyControls(),[direction]:true},'high',false);
  const q=car.chassis.interpolatedQuaternion,nose=q.vmult(forward);
  const pitch=Math.atan2(nose.y,-nose.x*Math.sin(yaw)-nose.z*Math.cos(yaw));
  totalPitch+=delta(pitch,previousPitch);previousPitch=pitch;
  const grounded=car.vehicle.wheelInfos.some(w=>w.isInContact);
  if(!grounded)air++;
  minUp=Math.min(minUp,q.vmult(up).y);
  const cameraYaw=heading.update(q,1/60,1.8,i===0,car.getSteeringHeading(),grounded);
  maxDrift=Math.max(maxDrift,Math.abs(delta(cameraYaw,yaw)));
  peakFov=Math.max(peakFov,fov.update(Math.hypot(car.chassis.velocity.x,car.chassis.velocity.z)*3.6,1/60,telemetry.throttle,i===0));
 }
 assert(air===120,'Fixture stays airborne');assert(Math.abs(totalPitch)>2*Math.PI,'Actual physical flip exceeds 360 degrees');assert(minUp<-.96,'Fixture inverted the chassis');assert(maxDrift<1e-8,'Camera stays fixed in world heading during a real flip');assert(peakFov>54,'Speed FOV still works during flip');
 car.respawn({...spawn,yaw:-1.3});heading.reset();
 close(heading.update(car.chassis.quaternion,1/60,2.2,true,car.getSteeringHeading(),false),-1.3,'Checkpoint restores camera heading');car.dispose();
 console.log(course,direction,'pitch',Math.round(totalPitch*180/Math.PI),'degrees, camera yaw drift',maxDrift,'FOV',peakFov.toFixed(2));
}
console.log('PASS stable chase heading: full front/back and lateral rotations, both chase views, 30/60/120 FPS, real physics on both tracks, respawn, manual orbit and FOV.');
