import * as THREE from 'three';

/** One draw per static city material/shape, not one per cell. Mobile does not
 * render a mirrored camera or shadow scene; preserve distant solid buildings,
 * and compact decorative instances only outside the dense night fog.
 *
 * Cache packed cell buffers once; use typed array copies only when the camera
 * has moved materially. No per-instance matrix/color object allocation per
 * frame, and the physics/collision representation is not involved.
 */
export function createMobileCityBatches(root:THREE.Object3D){
  const CELL=80,RANGE=330,LUMINOUS_RANGE=440,REFRESH=20;
  const entries:{mesh:THREE.InstancedMesh;range:number;cells:{x:number;z:number;matrices:Float32Array;colors:Float32Array|null;count:number}[]}[]=[];
  root.traverse(o=>{
    if(!(o instanceof THREE.InstancedMesh)||o.userData.treeLOD!==undefined||!o.userData.citySector)return;
    o.userData.mobileCompact=true;
    o.frustumCulled=false;
    // The few solid building boxes and distant skyline are always present.
    if(o.userData.cityScenery===false)return;
    const matrices=o.instanceMatrix.array as Float32Array,colors=o.instanceColor?.array as Float32Array|undefined;
    const groups=new Map<string,{x:number;z:number;indices:number[]}>();
    for(let i=0;i<o.count;i++){
      const x=Math.floor(matrices[i*16+12]/CELL)*CELL,z=Math.floor(matrices[i*16+14]/CELL)*CELL,id=x+':'+z;
      let group=groups.get(id);if(!group){group={x,z,indices:[]};groups.set(id,group);}group.indices.push(i);
    }
    const cells=[...groups.values()].map(g=>{
      const packed=new Float32Array(g.indices.length*16),packedColors=colors?new Float32Array(g.indices.length*3):null;
      g.indices.forEach((i,j)=>{packed.set(matrices.subarray(i*16,i*16+16),j*16);if(colors&&packedColors)packedColors.set(colors.subarray(i*3,i*3+3),j*3);});
      return {x:g.x,z:g.z,matrices:packed,colors:packedColors,count:g.indices.length};
    });
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);o.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    entries.push({mesh:o,range:o.userData.cityLuminous?LUMINOUS_RANGE:RANGE,cells});
  });
  let lastX=Infinity,lastZ=Infinity;
  return (position:THREE.Vector3)=>{
    if((position.x-lastX)**2+(position.z-lastZ)**2<REFRESH*REFRESH)return;
    lastX=position.x;lastZ=position.z;
    for(const {mesh,cells,range} of entries){
      const matrices=mesh.instanceMatrix.array as Float32Array,colors=mesh.instanceColor?.array as Float32Array|undefined;
      let count=0;
      for(const cell of cells){
        const dx=Math.max(cell.x-position.x,0,position.x-cell.x-CELL),dz=Math.max(cell.z-position.z,0,position.z-cell.z-CELL);
        if(dx*dx+dz*dz>range*range)continue;
        matrices.set(cell.matrices,count*16);if(colors&&cell.colors)colors.set(cell.colors,count*3);count+=cell.count;
      }
      mesh.count=count;mesh.visible=count>0;
      mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,count*16);mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor){mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(0,count*3);mesh.instanceColor.needsUpdate=true;}
    }
  };
}
