/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Module=require('node:module'),ts=require('typescript');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name).exports;
  const filename=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(filename,module);
  mod.filename=filename;mod.paths=module.paths;cache.set(name,mod);
  mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
  mod._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,filename);
  return mod.exports;
}
const {stuntSurfaceAt,stuntPuddles,puddleCenter,puddleEdge,puddleSides,stuntPuddleContains}=load('stunt-surfaces');
const {stuntPointAt,stuntHeightAt}=load('stunt-course');
const {createStuntParticles,surfaceParticleCapacity}=load('stunt-particles');
const {createPhysics,emptyControls}=load('physics');
const {Vec3}=require('cannon-es');
const asphalt=stuntPointAt(10),dirt=stuntPointAt(61);
assert.equal(stuntSurfaceAt(asphalt.x,asphalt.z),'asphalt');
assert.equal(stuntSurfaceAt(dirt.x,dirt.z),'dirt');
assert.equal(stuntSurfaceAt(asphalt.x+asphalt.nx*12,asphalt.z+asphalt.nz*12),'dirt');
assert.equal(stuntSurfaceAt(650,0),'meadow');
for(const puddle of stuntPuddles){
  const center=puddleCenter(puddle);
  assert(stuntPuddleContains(center.x,center.z));
  assert.equal(stuntSurfaceAt(center.x,center.z),'water');
  for(let i=0;i<puddleSides;i++){
    const inside=puddleEdge(puddle,i,.91),outside=puddleEdge(puddle,i,1.10);
    assert(stuntPuddleContains(inside.x,inside.z));
    assert(!stuntPuddleContains(outside.x,outside.z));
  }
}
function wheel(point,side=1,contact=true){
  return {isInContact:contact,raycastResult:{hasHit:contact,hitPointWorld:{x:point.x,y:stuntHeightAt(point.x,point.z),z:point.z},hitNormalWorld:{x:0,y:1,z:0}},chassisConnectionPointLocal:{x:side,y:0,z:0}};
}
const velocity={x:0,y:0,z:-22},right={x:1,y:0,z:0},idle={x:0,y:0,z:0};
const fx=createStuntParticles(1);fx.setViewport(720,54);
const air=Array.from({length:4},()=>wheel(dirt,1,false));
const dry=Array.from({length:4},(_,i)=>wheel(dirt,i%2?1:-1,true));
const paved=Array.from({length:4},(_,i)=>wheel(asphalt,i%2?1:-1,true));
for(let i=0;i<60;i++)fx.update(1/60,paved,velocity,right);
assert.equal(fx.counts().total,0,'No dust on asphalt');
for(let i=0;i<60;i++)fx.update(1/60,air,velocity,right);
assert.equal(fx.counts().total,0,'No emission while airborne');
for(let i=0;i<60;i++)fx.update(1/60,dry,idle,right);
assert.equal(fx.counts().total,0,'No emission when stationary');
for(let i=0;i<60;i++)fx.update(1/60,dry,velocity,right,false);
assert.equal(fx.counts().total,0,'No emission during race countdown or recovery');
for(let i=0;i<60;i++)fx.update(1/60,dry,velocity,right);
assert(fx.counts().dust>30&&fx.counts().dirt>5&&fx.counts().water===0);
const normalDust=fx.counts().total;
assert.equal(fx.points.geometry.drawRange.count,normalDust);
assert(fx.points.material.fog&&fx.points.material.transparent&&!fx.points.material.depthWrite);
assert(fx.points.userData.isSurfaceParticle);
fx.clear();fx.setReduced(true);
for(let i=0;i<60;i++)fx.update(1/60,dry,velocity,right);
assert(fx.counts().total<normalDust*.7&&fx.counts().total>0,'Reduced graphics still shows a leaner spray');
fx.clear();fx.setReduced(false);
const water=puddleCenter(stuntPuddles[0]);
const oneWet=[wheel(water,-1),wheel(asphalt,1),wheel(asphalt,-1),wheel(asphalt,1)];
fx.update(1/60,oneWet,velocity,right);
assert(fx.counts().water>=6&&fx.counts().dust===0,'Only the tyre entering the puddle produces an immediate burst');
for(let i=0;i<50;i++)fx.update(1/60,oneWet,velocity,right);
assert(fx.counts().water>10&&fx.counts().dirt===0);
const allWet=Array.from({length:4},(_,i)=>wheel(water,i%2?1:-1));
for(let i=0;i<240;i++)fx.update(1/60,allWet,{x:0,y:0,z:-55},right);
assert(fx.counts().water>40&&fx.counts().total<=surfaceParticleCapacity,'Pool stays bounded at high speed');
const y=fx.points.geometry.attributes.position.array.filter((_,i)=>i%3===1);
assert(y.some(h=>h>.4),'Droplets actually travel upwards');
for(let i=0;i<100;i++)fx.update(1/60,air,velocity,right);
assert.equal(fx.counts().total,0,'Particles disappear after their lifetime');
assert.equal(fx.points.visible,false);
fx.dispose();
// A motorcycle has two rendered tyres but four shared physical contacts.
// New particles originate at the visual axle midpoint, not invisible wheels.
const bikeSpray=createStuntParticles(9);
const bikeContacts=Array.from({length:4},(_,i)=>{const s=i%2?.96:-.96;return wheel({x:dirt.x+s,z:dirt.z},s,true);});
bikeSpray.update(.075,bikeContacts,velocity,right,true,true);
const count=bikeSpray.counts().total,points=bikeSpray.points.geometry.attributes.position.array;
assert(count>0);
for(let i=0;i<count;i++)assert(Math.abs(points[i*3]-dirt.x)<.17,'Bike spray originates at actual visible tyre centres');
bikeSpray.clear();bikeSpray.update(.075,air,velocity,right,true,true);assert.equal(bikeSpray.counts().total,0);
bikeSpray.dispose();
console.log('Surface particles passed: exact puddles, road materials, tyres, asphalt/air/idle exclusion, splash burst, lifetime and reduced graphics.');

const car=createPhysics('rally',undefined,'stunt'),spray=createStuntParticles(42);
const start=stuntPointAt(6);
car.reset({x:water.x,z:start.z,y:1.5,yaw:0});
for(let i=0;i<120;i++)car.step(1/60,{...emptyControls(),brake:true});
let dustPeak=0,waterPeak=0,airChecked=false;
for(let i=0;i<1050;i++){
  car.step(1/60,{...emptyControls(),throttle:true});
  spray.update(1/60,car.vehicle.wheelInfos,car.chassis.velocity,car.chassis.quaternion.vmult(new Vec3(1,0,0)));
  const c=spray.counts();dustPeak=Math.max(dustPeak,c.dust+c.dirt);waterPeak=Math.max(waterPeak,c.water);
  if(car.chassis.position.z<72&&car.vehicle.wheelInfos.every(w=>!w.isInContact)&&car.chassis.position.y>3){
    spray.clear();spray.update(1/60,car.vehicle.wheelInfos,car.chassis.velocity,right);
    assert.equal(spray.counts().total,0,'Real airborne wheels do not emit');
    airChecked=true;break;
  }
}
assert(dustPeak>5,'Real car emits dust on the dirt section');
assert(waterPeak>5,'Real car splashes when it drives through the actual puddle');
assert(airChecked,'Real car reaches the jump and stops emitting');
console.log('Real physics: peak dust/grains',dustPeak,'peak water droplets',waterPeak,'no new particles airborne.');
spray.dispose();car.dispose();

