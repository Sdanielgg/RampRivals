const assert=require('node:assert/strict');
const {Client}=require('colyseus.js');
const {createGameServer}=require('../build-server/server/index.js');
const {createSupabaseServices}=require('../build-server/server/supabase.js');
const {createSupabaseFixture}=require('./supabase-fixture.cjs');
const {NETWORK_VERSION,ROOM_NAME}=require('../build-server/src/game/network-types.js');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test,label,timeout=8000){const start=Date.now();while(!test()){if(Date.now()-start>timeout)throw Error(label);await pause(20);}}
async function run(){
 const fixture=await createSupabaseFixture();
 const {game,http}=createGameServer(createSupabaseServices(fixture.env),{countdownSeconds:.1,roundSeconds:1.6,resultsSeconds:.1});
 let host,peer,s,purchaseError='';
 try{
  await game.listen(0,'127.0.0.1');const client=new Client('http://127.0.0.1:'+http.address().port);
  const token=fixture.tokenFor('Ana');fixture.balances.set(fixture.users.get('Ana').id,500);
  host=await client.create(ROOM_NAME,{version:NETWORK_VERSION,accessToken:token,vehicleId:'rally'});
  host.onMessage('snapshot',v=>{s=v;});host.onMessage('competition',()=>{});host.onError((_code,message)=>{purchaseError=message;});
  peer=await client.joinById(host.roomId,{version:NETWORK_VERSION,accessToken:fixture.tokenFor('Bruno'),vehicleId:'crawler'});
  peer.onMessage('snapshot',()=>{});peer.onMessage('competition',()=>{});peer.onError(()=>{});
  await until(()=>s?.players.length===2,'joined');
  host.send('purchase',{operationId:'forged',kind:'engine',price:0,userId:fixture.users.get('Bruno').id});await pause(100);assert(!fixture.stats.purchaseCalls);
  host.send('tournament',{type:'ready',ready:true});peer.send('tournament',{type:'ready',ready:true});
  await until(()=>s.tournament.members.every(m=>m.ready),'ready');
  fixture.stats.failPhaseWrites=1;fixture.stats.failRoundAfterCommit=1;
  host.send('tournament',{type:'start',round:0});await until(()=>s.tournament.phaseError,'phase failure');await pause(250);assert.equal(s.tournament.phase,'countdown');
  host.send('tournament',{type:'retry'});await until(()=>s.tournament.persistence==='error','lost round receipt');assert.equal(fixture.rounds.size,1);assert.equal(s.garage,undefined);
  host.send('tournament',{type:'retry'});await until(()=>s.tournament.phase==='garage'&&!s.tournament.phasePending&&s.garage?.status==='ready','garage');
  assert.equal(s.garage.balance,500);assert.deepEqual(s.garage.offers,[]);assert(s.players.every(p=>p.garage===undefined));
  host.send('purchase',{operationId:'forged',kind:'engine'});await until(()=>purchaseError.includes('suspensas'),'disabled purchase rejected by server');
  assert.equal(fixture.purchases.size,0);assert.equal(s.garage.balance,500);
  await pause(450);host.send('vehicle',{vehicleId:'crawler',location:'garage'});await until(()=>s.garage.vehicleId==='crawler'&&s.garage.status==='ready','switch skin');
  assert.equal(s.garage.balance,500);assert.deepEqual(s.garage.offers,[]);
  await pause(450);host.send('vehicle',{vehicleId:'gt3',location:'garage'});await pause(200);assert.equal(s.garage.vehicleId,'crawler','Retired car is rejected');
  host.send('tournament',{type:'ready',ready:true});peer.send('tournament',{type:'ready',ready:true});await until(()=>s.tournament.members.every(m=>m.ready),'next ready');
  host.send('tournament',{type:'start',round:1});await until(()=>s.tournament.phase==='race','next race');
  assert.equal(s.economy.capacity,12);assert(s.players.every(p=>p.physics.competitionFuel===12));
  await until(()=>s.tournament.phase==='garage'&&!s.tournament.phasePending&&s.garage?.status==='ready','second garage');
  assert.equal(s.garage.balance,500);assert.equal(fixture.purchases.size,0);
  host.send('tournament',{type:'end'});await until(()=>s.tournament.phase==='finished'&&!s.tournament.phasePending,'end');host.send('tournament',{type:'new'});await until(()=>s.tournament.phase==='lobby','new');
  console.log('Online garage passed: phase gating, failed receipt retry, preserved balance, no new purchases, skin switch/rejection, shared fuel, next-round loadout and new competition.');
 }finally{await Promise.allSettled([host?.leave(),peer?.leave()]);await game.gracefullyShutdown(false);await fixture.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
