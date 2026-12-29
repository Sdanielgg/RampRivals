const assert=require('node:assert/strict');
const {createPhysics,createPhysicsWorld,emptyControls}=require('../build-server/src/game/physics.js');
const {createRolloverDetector,rolloverDelay,ghostOpacity,vehicleCollisionMask,vehicleCollisionGroup}=require('../build-server/src/game/respawn-rules.js');
const {createCircuitLap,circuitCheckpoints}=require('../build-server/src/game/circuit-race.js');
const {createPrediction}=require('../build-server/src/game/prediction.js');
const {NETWORK_VERSION,ROOM_NAME}=require('../build-server/src/game/network-types.js');
const dt=1/60;
const detector=createRolloverDetector();
for(let i=0;i<120;i++)assert(!detector.sample(dt,-1,false,0),'Inverted airborne car must not die');
for(let i=0;i<Math.round(rolloverDelay/dt)-1;i++)assert(!detector.sample(dt,-1,true,0),'A brief roof touch is not death');
assert(detector.sample(dt,-1,true,0));detector.reset();
for(let i=0;i<120;i++)assert(!detector.sample(dt,.8,true,0),'Banked wheels are safe');
assert.equal(ghostOpacity(3),.25);assert.equal(ghostOpacity(1.5),.625);assert.equal(ghostOpacity(0),1);
const world=createPhysicsWorld(),car=createPhysics('rally',world),peer=createPhysics('rally',world);
const spawn={x:0,y:1.6,z:0,yaw:0};car.respawn(spawn);peer.reset(spawn);
function contact(){return world.contacts.some(c=>(c.bi===car.chassis&&c.bj===peer.chassis)||(c.bj===car.chassis&&c.bi===peer.chassis));}
for(let i=0;i<179;i++){
 car.applyControls(dt,emptyControls());peer.applyControls(dt,emptyControls());world.step(dt);
 assert(!contact(),'No chassis contacts during protection');assert(car.ghostRemaining()>0);
}
assert(car.chassis.position.y>.3,'Ground still supports a ghost vehicle');
assert(car.vehicle.wheelInfos.some(w=>w.isInContact),'Suspension rays still contact terrain');
assert.equal(car.chassis.collisionFilterMask,vehicleCollisionMask(true));
world.step(dt);assert.equal(car.ghostRemaining(),0);assert.equal(car.chassis.collisionFilterMask,-1);
peer.chassis.position.copy(car.chassis.position);peer.chassis.quaternion.copy(car.chassis.quaternion);peer.chassis.aabbNeedsUpdate=true;
world.step(dt);assert(contact(),'Vehicle contact resumes as soon as the three-second window ends');
car.dispose();peer.dispose();
for(const id of ['rally','crawler','cart','steam','ambulance','roadster','tram','wagon','bike','boat','formula','suv','spy','truck','police']){
 const c=createPhysics(id);c.reset({x:0,z:0,y:30,yaw:0});c.chassis.quaternion.setFromEuler(Math.PI,0,0);
 for(let i=0;i<50;i++){c.step(dt,emptyControls());assert(!c.isWrecked(),'An airborne flip cannot trigger auto respawn');}
 c.reset(spawn);c.chassis.quaternion.setFromEuler(Math.PI,0,0);
 let ticks=0;while(!c.isWrecked()&&ticks<240){c.step(dt,emptyControls());ticks++;}
 assert(c.isWrecked(),id+' upside down on the ground is detected');
 c.respawn(spawn);assert.equal(c.ghostRemaining(),3);assert(!c.isWrecked());assert.equal(c.chassis.quaternion.w,1);
 c.dispose();
}
const gate=circuitCheckpoints[0],lap=createCircuitLap({x:gate.x-gate.dx*3,y:1,z:gate.z-gate.dz*3});
assert(lap.recover(1,-2));assert.equal(lap.status().penaltyMs,0);assert(lap.recover(1.5,-2,true),'A genuine wreck bypasses only the manual cooldown');assert.equal(lap.status().penaltyMs,0);
const own=createPhysics(),other=createPhysics(),prediction=createPrediction();
own.reset(spawn);other.respawn({x:2,z:0,y:1.6,yaw:0});
function player(c,id,revision=0){return {id,name:id,vehicleId:'rally',gearing:'high',revision,body:{position:{...c.chassis.position},quaternion:{...c.chassis.quaternion}},wheels:[],speed:0,reverse:false,horn:false,hornTone:'auto',physics:c.getState(),acknowledgedSeq:-1,controlsEnabled:true};}
prediction.reconcile({version:NETWORK_VERSION,tick:1,players:[player(own,'self'),player(other,'peer')]},'self');
const proxy=prediction.pose().car.world.bodies.find(b=>b.collisionFilterGroup===vehicleCollisionGroup&&b!==prediction.pose().car.chassis);
assert(proxy);assert.equal(proxy.collisionFilterMask,vehicleCollisionMask(true));
own.respawn(spawn);other.reset({x:2,z:0,y:1.6,yaw:0});prediction.reconcile({version:NETWORK_VERSION,tick:2,players:[player(own,'self',1),player(other,'peer',1)]},'self');
assert.equal(prediction.pose().car.ghostRemaining(),3);assert.equal(prediction.pose().car.chassis.collisionFilterMask,vehicleCollisionMask(true));assert.equal(proxy.collisionFilterMask,-1);
prediction.dispose();own.dispose();other.dispose();
console.log('PASS rollover detection on all fifteen vehicles, airborne flips safe, 180 physics ticks of ghost mode, terrain and peer contact, checkpoint clock and predicted collision masks.');

// Live two-client Colyseus integration with a test-only identity service.
// Manipulate an upside-down pose only inside this isolated test room.
const {Client}=require('colyseus.js');
const {matchMaker}=require('@colyseus/core');
const {createGameServer}=require('../build-server/server/index.js');
const {createSupabaseServices}=require('../build-server/server/supabase.js');
const {createSupabaseFixture}=require('./supabase-fixture.cjs');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(test,label,timeout=10000){const t=Date.now();while(!test()){if(Date.now()-t>timeout)throw Error('Timeout: '+label);await pause(20);}}
(async()=>{
 const fixture=await createSupabaseFixture();
 const {game,http}=createGameServer(createSupabaseServices(fixture.env),{countdownSeconds:.2,roundSeconds:90,resultsSeconds:1});
 const clients=[];let latest,peerLatest;
 try{
  await game.listen(0,'127.0.0.1');const client=new Client('http://127.0.0.1:'+http.address().port);
  const a=await client.create(ROOM_NAME,{version:NETWORK_VERSION,accessToken:fixture.tokenFor('Ana'),vehicleId:'rally'});clients.push(a);
  a.onMessage('snapshot',s=>latest=s);a.onMessage('competition',()=>{});a.onError(()=>{});
  const b=await client.joinById(a.roomId,{version:NETWORK_VERSION,accessToken:fixture.tokenFor('Bruno'),vehicleId:'police'});clients.push(b);
  b.onMessage('snapshot',s=>peerLatest=s);b.onMessage('competition',()=>{});b.onError(()=>{});
  await waitFor(()=>latest?.players.length===2&&peerLatest?.players.length===2,'two players');
  a.send('tournament',{type:'ready',ready:true});b.send('tournament',{type:'ready',ready:true});
  await waitFor(()=>latest.tournament.members.every(m=>m.ready),'ready');
  await pause(450);a.send('tournament',{type:'start',round:0});
  await waitFor(()=>latest.tournament.phase==='race','race');
  const serverRoom=matchMaker.getLocalRoomById(a.roomId),p=serverRoom.players.get(a.sessionId);
  const revision=p.revision;const point={...p.car.chassis.position};
  p.car.chassis.velocity.setZero();p.car.chassis.angularVelocity.setZero();p.car.chassis.quaternion.setFromEuler(Math.PI,0,0);p.car.chassis.aabbNeedsUpdate=true;
  const member=()=>latest?.tournament.members.find(m=>m.id===a.sessionId);
  const snap=()=>latest?.players.find(m=>m.id===a.sessionId);
  const remote=()=>peerLatest?.players.find(m=>m.id===a.sessionId);
  await waitFor(()=>member()?.recoveries===1&&snap()?.revision>revision,'automatic server respawn');
  assert(snap().physics.ghostRemaining>2.7);assert(Math.abs(snap().body.position.x-point.x)<20);
  await waitFor(()=>remote()?.physics.ghostRemaining>0,'ghost state on second client');
  assert.equal(p.car.chassis.collisionFilterMask,vehicleCollisionMask(true));
  const ghostStartTick=latest.tick;
  await waitFor(()=>snap()?.physics.ghostRemaining===0&&remote()?.physics.ghostRemaining===0,'both clients see protection end',9000);
  assert(latest.tick-ghostStartTick>=170);assert.equal(p.car.chassis.collisionFilterMask,-1);
  assert.equal(member().recoveries,1);assert.equal(member().status,'racing');
  console.log('PASS automatic authoritative rollover respawn in real race, both clients see ghost, three seconds, collision restored.');
 }finally{await Promise.allSettled(clients.map(c=>c.leave()));await game.gracefullyShutdown(false);await fixture.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
