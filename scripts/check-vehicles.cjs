const assert=require('node:assert/strict');
const {createPhysics,emptyControls}=require('../build-server/src/game/physics.js');
const {citySpawn}=require('../build-server/src/game/city-course.js');
const {vehicles,vehicleList,sharedVehiclePhysics,vehicleName}=require('../build-server/src/game/vehicles.js');
const {fuelRules}=require('../build-server/src/game/economy-config.js');
const {isVehicleId,NETWORK_VERSION}=require('../build-server/src/game/network-types.js');
const {createGarage}=require('../build-server/server/garage.js');
assert.deepEqual(vehicleList.map(v=>v.id),['rally','crawler','cart','steam','ambulance','roadster','tram','wagon','bike','boat','formula','suv','spy','truck','police']);assert.equal(NETWORK_VERSION,26);
assert(!isVehicleId('jeep')&&!isVehicleId('gt3'));assert(vehicleName('gt3').includes('arquivado'));
for(const spec of vehicleList)for(const key of Object.keys(sharedVehiclePhysics))assert.deepEqual(spec[key],sharedVehiclePhysics[key]);
assert.deepEqual(fuelRules.rally,fuelRules.crawler);assert.deepEqual(fuelRules.rally,fuelRules.cart);assert.deepEqual(fuelRules.rally,fuelRules.steam);assert.deepEqual(fuelRules.rally,fuelRules.ambulance);assert.deepEqual(fuelRules.rally,fuelRules.roadster);assert.deepEqual(fuelRules.rally,fuelRules.tram);assert.deepEqual(fuelRules.rally,fuelRules.wagon);assert.deepEqual(fuelRules.rally,fuelRules.bike);assert.deepEqual(fuelRules.rally,fuelRules.boat);assert.deepEqual(fuelRules.rally,fuelRules.formula);assert.deepEqual(fuelRules.rally,fuelRules.suv);assert.deepEqual(fuelRules.rally,fuelRules.spy);assert.deepEqual(fuelRules.rally,fuelRules.truck);assert.deepEqual(fuelRules.rally,fuelRules.police);
assert.notEqual(vehicles.rally.visualHeightScale,vehicles.crawler.visualHeightScale);
const dt=1/60;
function same(a,b){
 const s=a.getState(),t=b.getState();
 for(const key of ['position','quaternion','velocity','angularVelocity','steering','transmission','wheels','ghostRemaining','competitionFuel'])assert.deepEqual(s[key],t[key],key+' must be identical across skins');
 assert.deepEqual(a.getTelemetry(),b.getTelemetry());
 assert.deepEqual(a.getFuel(),b.getFuel());
}
for(const skin of ['crawler','cart','steam','ambulance','roadster','tram','wagon','bike','boat','formula','suv','spy','truck','police'])for(const mode of [false,true,'stunt','city']){
 const a=createPhysics('rally',undefined,mode),b=createPhysics(skin,undefined,mode);
 assert.equal(a.chassis.mass,b.chassis.mass);assert.deepEqual(a.chassis.inertia,b.chassis.inertia);
 for(let i=0;i<a.chassis.shapes.length;i++){
   const x=a.chassis.shapes[i],y=b.chassis.shapes[i];assert.equal(x.type,y.type);assert.deepEqual(x.vertices,y.vertices);
   assert.deepEqual(a.chassis.shapeOffsets[i],b.chassis.shapeOffsets[i]);
 }
 const spawn=mode==='city'?citySpawn:mode==='stunt'?{x:450,y:1.5,z:135,yaw:0}:{x:0,y:1.5,z:0,yaw:0};
 for(const c of [a,b])c.reset(spawn);
 for(let tick=0;tick<600;tick++){
   const controls={...emptyControls(),throttle:tick<260||tick>380,brake:tick>=260&&tick<=380,left:tick>80&&tick<130,right:tick>430&&tick<470};
   const range=tick<320?'high':'low';a.step(dt,controls,range);b.step(dt,controls,range);
   same(a,b);
 }
 for(const c of [a,b])c.respawn({...spawn,y:15});
 for(let tick=0;tick<120;tick++){const controls={...emptyControls(),flipForward:tick<45,flipBackward:tick>=75};a.step(dt,controls);b.step(dt,controls);same(a,b);}
 a.dispose();b.dispose();
}
const a=createPhysics('rally'),b=createPhysics('cart');a.beginCompetitionEconomy({engine:3,tank:3,air:3});b.beginCompetitionEconomy({engine:0,tank:0,air:0});
assert.deepEqual(a.getFuel(),b.getFuel());assert.notDeepEqual(a.getState().competitionUpgrades,b.getState().competitionUpgrades,'Historical levels are preserved');
for(let tick=0;tick<240;tick++){const controls={...emptyControls(),throttle:tick<120,brake:tick>=120};a.step(dt,controls);b.step(dt,controls);same(a,b);}
for(const c of [a,b])c.respawn({x:0,y:15,z:0,yaw:0});
for(let tick=0;tick<100;tick++){const controls={...emptyControls(),flipBackward:tick<45};a.step(dt,controls);b.step(dt,controls);same(a,b);}
a.dispose();b.dispose();
(async()=>{
 let purchases=0,balance=500;
 const garage=createGarage('match','user','rally',{garage:async()=>({balance,levels:{engine:3,tank:2,air:1}}),purchase:async()=>{purchases++;balance-=50;}},()=>{});
 await garage.load();
 assert.deepEqual(garage.snapshot().offers,[]);assert.equal(garage.snapshot().balance,500);
 assert.deepEqual(garage.snapshot().levels,{engine:3,tank:2,air:1},'Historical levels not deleted');
 await assert.rejects(garage.buy('forged','engine'),/suspensas/);assert.equal(purchases,0);assert.equal(balance,500);
 console.log('PASS all fifteen skins, identical every-tick physics in all maps, mass/inertia/colliders, air/steering/acceleration/braking, fuel and historic upgrades, no performance purchases.');
})().catch(err=>{console.error(err);process.exitCode=1;});
