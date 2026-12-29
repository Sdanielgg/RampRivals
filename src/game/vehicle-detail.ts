import * as THREE from 'three';

/** Procedural LOD: evaluate the SAME body curves and volumes at a lower
 * tessellation at construction time, not an expensive decimator in the
 * render loop. The synchronous scoped flag is restored after every model.
 * Detailed garage assets, materials and physics do not change. */
export type VehicleDetail='high'|'mobile';
let detail:VehicleDetail='high';
export function withVehicleDetail<T>(next:VehicleDetail,build:()=>T):T{
  const previous=detail;detail=next;
  try{return build();}finally{detail=previous;}
}
export function vehicleSegments(count:number,min=3,multiple=1){
  if(detail==='high'||count<=min)return count;
  return Math.min(count,Math.max(min,Math.round(count*.28/multiple)*multiple));
}
export class VehicleSphereGeometry extends THREE.SphereGeometry{
  constructor(...a:ConstructorParameters<typeof THREE.SphereGeometry>){
    if(detail==='mobile'){a[1]=vehicleSegments(a[1]??32,8,4);a[2]=vehicleSegments(a[2]??16,6,2);}
    super(...a);
  }
}
export class VehicleCylinderGeometry extends THREE.CylinderGeometry{
  constructor(...a:ConstructorParameters<typeof THREE.CylinderGeometry>){
    if(detail==='mobile'){a[3]=vehicleSegments(a[3]??32,6,2);a[4]=vehicleSegments(a[4]??1,1);}
    super(...a);
  }
}
export class VehicleLatheGeometry extends THREE.LatheGeometry{
  constructor(...a:ConstructorParameters<typeof THREE.LatheGeometry>){
    if(detail==='mobile')a[1]=vehicleSegments(a[1]??12,12,4);
    super(...a);
  }
}
export class VehicleTubeGeometry extends THREE.TubeGeometry{
  constructor(...a:ConstructorParameters<typeof THREE.TubeGeometry>){
    if(detail==='mobile'){a[1]=vehicleSegments(a[1]??64,5);a[3]=vehicleSegments(a[3]??8,5);}
    super(...a);
  }
}
export class VehicleTorusGeometry extends THREE.TorusGeometry{
  constructor(...a:ConstructorParameters<typeof THREE.TorusGeometry>){
    if(detail==='mobile'){a[2]=vehicleSegments(a[2]??12,5);a[3]=vehicleSegments(a[3]??48,12,4);}
    super(...a);
  }
}
export class VehicleExtrudeGeometry extends THREE.ExtrudeGeometry{
  constructor(...a:ConstructorParameters<typeof THREE.ExtrudeGeometry>){
    if(detail==='mobile'){const o=a[1]??{};a[1]={...o,bevelEnabled:o.bevelEnabled!==false&&(o.bevelSize??.1)>.012,curveSegments:vehicleSegments(o.curveSegments??12,4),bevelSegments:vehicleSegments(o.bevelSegments??3,1),steps:vehicleSegments(o.steps??1,1)};}
    super(...a);
  }
}
export class VehicleBoxGeometry extends THREE.BoxGeometry{
  constructor(...a:ConstructorParameters<typeof THREE.BoxGeometry>){
    if(detail==='mobile'){a[3]=vehicleSegments(a[3]??1,1);a[4]=vehicleSegments(a[4]??1,1);a[5]=vehicleSegments(a[5]??1,1);}
    super(...a);
  }
}
