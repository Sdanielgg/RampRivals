import * as THREE from 'three';
import { vehicles, type VehicleSpec } from './vehicles';
import { addGT3Body, createGT3Wheel } from './gt3-model';
import { addTrailBody, batchModel, createTrailWheel } from './trail-models';
import { RallyLook } from './visual-theme';
import { textureVehicle, type ProceduralTextures } from './procedural-textures';
import { attachVehicleLighting, emissiveMaterial } from './emissive';
import { createGhostVisual } from './ghost-visual';

export function createJeep(spec: VehicleSpec = vehicles.jeep, textures?: ProceduralTextures) {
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
  if (spec.id === 'gt3') addGT3Body(body, materials, spec);
  else addTrailBody(body, materials, spec);
  function wheel() {
    return spec.id === 'gt3' ? createGT3Wheel(spec, rubber, metal) : createTrailWheel(spec, { ...materials, dark: rubber });
  }
  if (spec.id === 'jeep' || spec.id === 'crawler') {
    const spare = wheel(); spare.rotation.y = Math.PI / 2; spare.position.set(0, 0.78, 1.83); body.add(spare);
  }
  if (spec.id !== 'gt3') batchModel(body);
  body.scale.set(spec.widthScale, spec.heightScale, spec.lengthScale);
  // Independent suspension transforms can share one set of wheel geometries.
  const firstWheel = wheel();
  if (textures) { textureVehicle(body, textures); textureVehicle(firstWheel, textures); }
  const setBrakeLights = attachVehicleLighting(body, spec, textures);
  firstWheel.userData.vehicleWheel = true;
  const wheels=[firstWheel,firstWheel.clone(),firstWheel.clone(),firstWheel.clone()];
  const setGhostRemaining=createGhostVisual(body,wheels);
  return { body, setBrakeLights, setGhostRemaining, setColor: (color: string) => { if (color !== appliedColor) { paint.color.set(color); appliedColor = color; } },
    wheels };
}
