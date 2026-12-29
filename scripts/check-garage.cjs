const assert=require('node:assert/strict');
const {createPhysics,emptyControls}=require('../build-server/src/game/physics.js');
const {vehicles}=require('../build-server/src/game/vehicles.js');
const {fuelRules}=require('../build-server/src/game/economy-config.js');
const {balancedParameters,baseUpgrades}=require('../build-server/src/game/upgrades.js');
for(const id of ['rally','crawler']){
 const car=createPhysics(id),reference=createPhysics(id);for(let i=0;i<100;i++){car.step(1/60,emptyControls());reference.step(1/60,emptyControls());}
 const levels={engine:2,tank:1,air:3};const tuning=balancedParameters();
 car.beginCompetitionEconomy(levels);reference.beginCompetitionEconomy(baseUpgrades());assert.equal(car.getFuel().capacity,fuelRules[id].capacity);
 for(const gearing of ['low','high']){for(const v of [car,reference]){v.chassis.velocity.setZero();v.applyControls(1/60,{...emptyControls(),throttle:true},gearing);}assert.equal(car.vehicle.wheelInfos[0].engineForce,reference.vehicle.wheelInfos[0].engineForce);}
 assert.equal(tuning.lowForce/tuning.highForce,vehicles[id].low.engineForce/vehicles[id].high.engineForce);
 const restored=createPhysics(id);restored.restoreState(car.getState());assert.deepEqual(restored.getState().competitionUpgrades,levels);assert.equal(restored.getFuel().capacity,car.getFuel().capacity);
 car.reset();reference.reset();assert.equal(car.getFuel().capacity,fuelRules[id].capacity,'Recovery keeps common capacity');
 for(const v of [car,reference]){v.endCompetitionEconomy();v.chassis.velocity.setZero();v.applyControls(1/60,{...emptyControls(),throttle:true},'low');}assert.equal(car.vehicle.wheelInfos[0].engineForce,reference.vehicle.wheelInfos[0].engineForce);reference.dispose();assert.equal(car.getState().competitionUpgrades,undefined);
 car.beginCompetitionEconomy(baseUpgrades());assert.equal(car.getFuel().capacity,fuelRules[id].capacity);car.dispose();restored.dispose();
 const base=createPhysics(id),historic=createPhysics(id);base.beginCompetitionEconomy();historic.beginCompetitionEconomy({engine:3,tank:3,air:3});
 for(const vehicle of [base,historic]){vehicle.reset({x:0,y:10,z:0,yaw:0});vehicle.step(1/60,{...emptyControls(),flipBackward:true});}
 assert.equal(historic.chassis.angularVelocity.x,base.chassis.angularVelocity.x,'Historic air upgrade cannot give an advantage');base.dispose();historic.dispose();
}
console.log('Garage physics passed: shared capacity, engine and air control even with historic upgrades; preserved serialization and recovery.');
