import * as THREE from 'three';
import { ghostOpacity } from './respawn-rules';

/** Each car owns its materials. Wheel clones share only that car's materials. */
export function createGhostVisual(body:THREE.Object3D,wheels:THREE.Object3D[]){
  const materials=new Map<THREE.Material,{opacity:number;transparent:boolean;depthWrite:boolean}>();
  const meshes=new Map<THREE.Mesh,boolean>();
  for(const root of [body,...wheels])root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return;
    meshes.set(object,object.castShadow);
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      if(!materials.has(material))materials.set(material,{opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite});
    }
  });
  let active=false,previous=1;
  return (remaining:number)=>{
    const opacity=ghostOpacity(remaining),ghost=remaining>0;
    if(opacity===previous&&ghost===active)return;
    previous=opacity;
    body.userData.ghostOpacity=opacity;
    for(const [material,base] of materials){
      material.opacity=base.opacity*opacity;
      if(active!==ghost){
        material.transparent=ghost||base.transparent;material.depthWrite=ghost?false:base.depthWrite;
        material.needsUpdate=true;
      }
    }
    if(active!==ghost){
      for(const [mesh,casts] of meshes){mesh.castShadow=!ghost&&casts;mesh.userData.isGhostVehicle=ghost;}
      active=ghost;
    }
  };
}
