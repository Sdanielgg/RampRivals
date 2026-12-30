import * as THREE from 'three';
import { createInstancedBatch, type StaticInstance } from './gpu-instancing';
import { createTreeGeometry, treeSpecies, type TreeSpecies, type TreeSeason } from './tree-geometry';
import { textureMesh, type ProceduralTextures } from './procedural-textures';
import { createImpostorBatchSteps } from './tree-impostor';
import { finishLoading } from './loading-steps';
import { lodProfiles,type AdaptiveLodTier } from './adaptive-lod';

export const treeLOD = { near: 130, reduced: 75, impostor: 300, reducedImpostor: 200, far: 435, reducedFar: 305, hysteresis: 15, moveThreshold: 5 } as const;
const names:Record<TreeSpecies,[string,string]>={
  pine:['Troncos e ramos','Pinheiros da serra'],
  oak:['Troncos de carvalho','Carvalhos'],
  birch:['Troncos de bétula','Bétulas'],
  poplar:['Troncos de choupo','Choupos'],
};

/** CPU fallback preserves smooth per-vertex normals and colours instead of flat triangles. */
function expandTrees(geometry:THREE.BufferGeometry,items:StaticInstance[]){
  const p=geometry.getAttribute('position'),n=geometry.getAttribute('normal'),c=geometry.getAttribute('color');
  const index=geometry.index,positions=new Float32Array(p.count*items.length*3);
  const normals=new Float32Array(positions.length),colors=new Float32Array(positions.length);
  const indices:number[]=[];
  const transform=new THREE.Object3D(),normalMatrix=new THREE.Matrix3(),point=new THREE.Vector3(),normal=new THREE.Vector3(),tint=new THREE.Color();
  for(let i=0;i<items.length;i++){
    const item=items[i],base=i*p.count;
    transform.position.set(...item.position);transform.scale.set(...item.scale);transform.rotation.y=item.yaw;transform.updateMatrix();
    normalMatrix.getNormalMatrix(transform.matrix);tint.set(item.color);
    for(let j=0;j<p.count;j++){
      point.fromBufferAttribute(p,j).applyMatrix4(transform.matrix);
      normal.fromBufferAttribute(n,j).applyMatrix3(normalMatrix).normalize();
      const k=(base+j)*3;positions.set(point.toArray(),k);normals.set(normal.toArray(),k);
      colors[k]=c.getX(j)*tint.r;colors[k+1]=c.getY(j)*tint.g;colors[k+2]=c.getZ(j)*tint.b;
    }
    for(let j=0;j<(index?.count??p.count);j++)indices.push(base+(index?index.getX(j):j));
  }
  const expanded=new THREE.BufferGeometry();
  expanded.setAttribute('position',new THREE.BufferAttribute(positions,3));
  expanded.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  expanded.setAttribute('color',new THREE.BufferAttribute(colors,3));expanded.setIndex(indices);
  geometry.dispose();
  if(p.count*items.length>65535){const nonIndexed=expanded.toNonIndexed();expanded.dispose();return nonIndexed;}
  return expanded;
}

export function createTreeLOD(group:THREE.Group,textures:ProceduralTextures,instanced:boolean,trees:Record<TreeSpecies,StaticInstance[]>,season:TreeSeason='summer',mobile=false,compact=false){return finishLoading(createTreeLODSteps(group,textures,instanced,trees,season,mobile,compact));}
export function* createTreeLODSteps(group:THREE.Group,textures:ProceduralTextures,instanced:boolean,trees:Record<TreeSpecies,StaticInstance[]>,season:TreeSeason='summer',mobile=false,compact=false){
  const switches:((position:THREE.Vector3,reduced:boolean,quality:AdaptiveLodTier)=>void)[]=[];
  function prepare(mesh:THREE.Mesh,species:TreeSpecies,wood:boolean){
    const material=mesh.material as THREE.MeshStandardMaterial;
    material.flatShading=false;material.vertexColors=true;material.side=THREE.FrontSide;
    material.roughness=wood?.96:.91;
    textureMesh(mesh,textures,wood?(species==='birch'?'concrete':'dirt'):'foliage',instanced?(wood?.12:.17):(wood?1.4:2.0));
    material.normalScale.setScalar(wood?.78:.38);
    mesh.receiveShadow=true;group.add(mesh);
  }
  for(const species of treeSpecies){
    yield 'A preparar árvores';
    const items=trees[species];if(!items.length)continue;
    const low=createTreeGeometry(species,false,season,compact);
    if(!instanced){
      // No hardware instancing: the distant mesh is still curved and branched,
      // and the batch keeps mobile memory within a reasonable bound.
      for(const [i,geometry] of [low.wood,low.leaves].entries()){
        const mesh=new THREE.Mesh(expandTrees(geometry,items),new THREE.MeshStandardMaterial());
        mesh.name=names[species][i];mesh.castShadow=true;
        mesh.userData.treeLOD='fallback';mesh.userData.treeCount=items.length;
        prepare(mesh,species,i===0);
      }
      continue;
    }
    const high=mobile?null:createTreeGeometry(species,true,season);
    const nearMeshes:THREE.InstancedMesh[]=[],farMeshes:THREE.InstancedMesh[]=[];
    for(const [i,geometry] of (high?[high.wood,high.leaves]:[]).entries()){
      const mesh=createInstancedBatch(names[species][i],geometry,items,.94);
      mesh.castShadow=false;mesh.visible=false;mesh.count=0;
      mesh.userData.treeLOD='high';mesh.userData.treeCount=items.length;
      prepare(mesh,species,i===0);nearMeshes.push(mesh);
    }
    for(const [i,geometry] of [low.wood,low.leaves].entries()){
      const mesh=createInstancedBatch(names[species][i]+' (distância)',geometry,items,.94);
      // The full low-detail forest is the static caster proxy during the light bake.
      // No duplicate shadows are baked from the high-detail alternative.
      mesh.castShadow=true;mesh.userData.treeLOD='low';mesh.userData.treeCount=items.length;
      prepare(mesh,species,i===0);farMeshes.push(mesh);
    }
    const impostor=yield* createImpostorBatchSteps(names[species][1]+' (impostor)',(season==='autumn'?species+'-autumn':species)+(compact?'-compact':''),[low.wood,low.leaves],items);
    impostor.visible=false;impostor.count=0;group.add(impostor);
    const matrices=items.map((_,i)=>{const m=new THREE.Matrix4();farMeshes[0].getMatrixAt(i,m);return m;});
    const colors=items.map((_,i)=>{const c=new THREE.Color();farMeshes[0].getColorAt(i,c);return c;});
    const tier=new Uint8Array(items.length).fill(1);
    let initial=true,previousQuality:AdaptiveLodTier=0;
    function write(meshes:THREE.InstancedMesh[],indices:number[]){
      for(const mesh of meshes){
        mesh.count=indices.length;mesh.visible=indices.length>0;
        indices.forEach((source,i)=>{mesh.setMatrixAt(i,matrices[source]);mesh.setColorAt(i,colors[source]);});
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
        if(indices.length){mesh.computeBoundingBox();mesh.computeBoundingSphere();}
      }
    }
    switches.push((position,reduced,quality)=>{
      const distance=(reduced?treeLOD.reduced:treeLOD.near)*lodProfiles[quality].treeNear;
      const qualityChanged=quality!==previousQuality;previousQuality=quality;
      let changed=initial;initial=false;
      const nearby:number[]=[],distant:number[]=[],billboards:number[]=[];
      for(let i=0;i<items.length;i++){
        const [x,,z]=items[i].position;
        const threshold=distance+(qualityChanged?0:tier[i]===2?treeLOD.hysteresis:-treeLOD.hysteresis);
        const d2=(x-position.x)**2+(z-position.z)**2;
        const far=reduced?treeLOD.reducedFar:treeLOD.far;
        const billboardDistance=(mobile?180:reduced?treeLOD.reducedImpostor:treeLOD.impostor)+(tier[i]===1?treeLOD.hysteresis:-treeLOD.hysteresis);
        const next=!mobile&&d2<threshold**2?2:d2<billboardDistance**2?1:d2<far**2?3:0;
        if(next!==tier[i]){changed=true;tier[i]=next;}
        if(next===2)nearby.push(i);else if(next===1)distant.push(i);else if(next===3)billboards.push(i);
      }
      if(changed){write(nearMeshes,nearby);write(farMeshes,distant);write([impostor],billboards);}
    });
  }
  let previous=new THREE.Vector3(Infinity,0,Infinity),lastReduced=false,lastQuality:AdaptiveLodTier=0;
  return (position:THREE.Vector3,reduced:boolean,quality:AdaptiveLodTier=0)=>{
    if(reduced===lastReduced&&quality===lastQuality&&previous.distanceToSquared(position)<treeLOD.moveThreshold**2)return;
    previous=previous.copy(position);lastReduced=reduced;lastQuality=quality;
    switches.forEach(update=>update(position,reduced,quality));
  };
}

