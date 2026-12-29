import * as THREE from 'three';
import { withVehicleDetail,type VehicleDetail } from './vehicle-detail';
import { vehicles, defaultVehicleId, type VehicleSpec } from './vehicles';
import { addTrailBody, batchModel, createTrailWheel } from './trail-models';
import { addCartBody,createCartWheel } from './cart-model';
import { addSteamBody,createSteamWheel } from './steam-model';
import { addAmbulanceBody,createAmbulanceWheel } from './ambulance-model';
import { addRoadsterBody,createRoadsterWheel } from './roadster-model';
import { addTramBody,createTramWheel } from './tram-model';
import { addWagonBody,createWagonWheel } from './wagon-model';
import { addBikeBody,createBikeWheel,createBikeSuspension } from './bike-model';
import { addBoatBody,createBoatWheel } from './boat-model';
import { addFormulaBody,createFormulaWheel,createFormulaSuspension } from './formula-model';
import { addSuvBody,createSuvWheel } from './suv-model';
import { addSpyBody,createSpyWheel } from './spy-model';
import { addTruckBody,createTruckWheel } from './truck-model';
import { addPoliceBody,createPoliceWheel } from './police-model';
import { RallyLook } from './visual-theme';
import { textureVehicle, type ProceduralTextures } from './procedural-textures';
import { attachVehicleLighting, emissiveMaterial } from './emissive';
import { createGhostVisual } from './ghost-visual';

export function createVehicleModel(spec: VehicleSpec = vehicles[defaultVehicleId], textures?: ProceduralTextures, detail:VehicleDetail='high') {
  return withVehicleDetail(detail,()=>buildVehicleModel(spec,textures));
}

function buildVehicleModel(spec:VehicleSpec,textures?:ProceduralTextures){
  const body = new THREE.Group();
  body.name = spec.name;
  const paint = new THREE.MeshStandardMaterial({ name: 'paint', color: spec.color, roughness: .58, metalness: .12, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ name: 'trim', color: RallyLook.dark, roughness: .85, flatShading: true });
  const rubber = new THREE.MeshStandardMaterial({ name: 'rubber', color: '#20292c', roughness: .96, flatShading: true });
  const metal = new THREE.MeshStandardMaterial({ name: 'metal', color: '#a7b6ba', roughness: .56, metalness: .26 });
  const glass = new THREE.MeshStandardMaterial({ color: RallyLook.glass, roughness: .28, metalness: .15 });
  const lamp = emissiveMaterial('#ffe7b0', 1.65, 'headlamp');
  const red = emissiveMaterial('#ff3827', .8, 'tail');
  const marker = emissiveMaterial('#cf4836', .32, 'marker');
  const materials = { paint, dark, metal, glass, lamp, red, marker };
  let appliedColor = spec.color;
  let setEmergencyTime:((time:number,reduced:boolean)=>void)|undefined;
  if(spec.id==='police')setEmergencyTime=addPoliceBody(body,materials);
  else if(spec.id==='truck')addTruckBody(body,materials);
  else if(spec.id==='spy')addSpyBody(body,materials);
  else if(spec.id==='suv')addSuvBody(body,materials);
  else if(spec.id==='formula')addFormulaBody(body,materials);
  else if(spec.id==='boat')addBoatBody(body,materials);
  else if(spec.id==='bike')addBikeBody(body,materials);
  else if(spec.id==='wagon')addWagonBody(body,materials);
  else if(spec.id==='tram')addTramBody(body,materials);
  else if(spec.id==='roadster')addRoadsterBody(body,materials);
  else if(spec.id==='ambulance')setEmergencyTime=addAmbulanceBody(body,materials);
  else if(spec.id==='cart')addCartBody(body,materials);
  else if(spec.id==='steam')addSteamBody(body,materials);
  else addTrailBody(body, materials, spec);
  function wheel() {
    if(spec.id==='police')return createPoliceWheel(spec,metal,rubber);
    if(spec.id==='truck')return createTruckWheel(spec,metal,rubber);
    if(spec.id==='spy')return createSpyWheel(spec,metal,rubber);
    if(spec.id==='suv')return createSuvWheel(spec,metal,rubber);
    if(spec.id==='formula')return createFormulaWheel(spec,metal,rubber);
    if(spec.id==='boat')return createBoatWheel(spec,metal,rubber);
    if(spec.id==='bike')return createBikeWheel(spec,metal,rubber);
    if(spec.id==='wagon')return createWagonWheel(spec,metal,rubber);
    if(spec.id==='tram')return createTramWheel(spec,metal,rubber);
    if(spec.id==='roadster')return createRoadsterWheel(spec,metal,rubber);
    if(spec.id==='ambulance')return createAmbulanceWheel(spec,metal,rubber);
    if(spec.id==='steam')return createSteamWheel(spec,metal,rubber);
    return spec.id==='cart'?createCartWheel(spec,metal,rubber):createTrailWheel(spec, { ...materials, dark: rubber });
  }
  if (spec.id === 'crawler') {
    const spare = wheel(); spare.rotation.y = Math.PI / 2; spare.position.set(0, 0.78, 1.83); body.add(spare);
  }
  batchModel(body,spec.id==='cart'||spec.id==='steam'||spec.id==='ambulance'||spec.id==='roadster'||spec.id==='tram'||spec.id==='wagon'||spec.id==='bike'||spec.id==='boat'||spec.id==='formula'||spec.id==='suv'||spec.id==='spy'||spec.id==='truck'||spec.id==='police');
  const formulaSuspension=spec.id==='formula'?createFormulaSuspension(body,materials):undefined;
  const bikeSuspension=spec.id==='bike'?createBikeSuspension(body,materials):undefined;
  if(spec.id==='roadster'||spec.id==='tram'||spec.id==='bike'||spec.id==='boat')body.traverse(object=>{if(object instanceof THREE.Mesh&&object.material===glass)object.castShadow=false;});
  body.scale.set(spec.widthScale, spec.visualHeightScale, spec.lengthScale);
  // Independent suspension transforms can share one set of wheel geometries.
  const firstWheel = wheel();
  if (textures) { textureVehicle(body, textures); textureVehicle(firstWheel, textures); }
  const setBrakeLights = attachVehicleLighting(body, spec, textures);
  firstWheel.userData.vehicleWheel = true;
  const wheels=spec.id==='bike'?[firstWheel,new THREE.Group(),firstWheel.clone(),new THREE.Group()]:[firstWheel,firstWheel.clone(),firstWheel.clone(),firstWheel.clone()];
  // Two empty pose holders retain the original four snapshots; only the
  // left-index groups render, at the exact centre of each physical axle.
  if(spec.id==='bike')wheels[2].scale.x*=1.17;
  const syncWheelVisuals=spec.id==='bike'?()=>{
    for(const i of [0,2]){wheels[i].position.lerp(wheels[i+1].position,.5);}
    bikeSuspension?.(wheels);
  }:formulaSuspension?()=>formulaSuspension(wheels):undefined;
  const setGhostRemaining=createGhostVisual(body,wheels);
  return { body, setBrakeLights, setGhostRemaining, setEmergencyTime, syncWheelVisuals, setColor: (color: string) => { if (color !== appliedColor) { paint.color.set(color); appliedColor = color; } },
    wheels };
}
