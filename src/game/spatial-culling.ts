import * as THREE from 'three';
import { finishLoading } from './loading-steps';

/**
 * Sector-sized meshes let Three test a tight bounding sphere against the
 * frustum of EACH render pass (main camera, reflection and shadow).
 * Never change gameplay visibility or cull physics/network objects here.
 */
export const sectorSize = { landscape: 128, ground: 160, track: 128, plants: 96, trees: 128, horizon: 192 } as const;
const key = (x:number,z:number,size:number) => Math.floor(x/size)+':'+Math.floor(z/size);

function groupFor(source:THREE.Mesh){
  const group=new THREE.Group();
  group.name=source.name;group.position.copy(source.position);group.quaternion.copy(source.quaternion);group.scale.copy(source.scale);
  group.matrix.copy(source.matrix);group.matrixAutoUpdate=source.matrixAutoUpdate;
  group.visible=source.visible;group.renderOrder=source.renderOrder;group.layers.mask=source.layers.mask;
  group.userData={...source.userData,spatialBatch:true};
  return group;
}
function configure(mesh:THREE.Mesh,source:THREE.Mesh,id:string){
  mesh.name=source.name+' / '+id;mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;
  mesh.renderOrder=source.renderOrder;mesh.layers.mask=source.layers.mask;mesh.frustumCulled=true;
  mesh.userData={...source.userData,spatialSector:id};
}

/** Preserve every triangle, its winding, materials, normals, UVs and vertex colours. */
function* splitGeometry(source:THREE.Mesh,size:number){
  const original=source.geometry,p=original.getAttribute('position'),index=original.index;
  if(!p||p.count<300||Object.values(original.attributes).some(a=>!(a instanceof THREE.BufferAttribute)||a.itemSize>4))return null;
  original.computeBoundingBox();
  const bounds=original.boundingBox!;
  if(Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z)<size*1.25)return null;
  const count=index?.count??p.count;
  const start=Math.max(0,original.drawRange.start),end=Math.min(count,start+original.drawRange.count);
  const sectors=new Map<string,{vertices:Map<number,number>;indices:number[];groups:{start:number;count:number;materialIndex:number}[]}>();
  const attributes=Object.entries(original.attributes) as [string,THREE.BufferAttribute][];
  let materialGroup=0;
  for(let i=start;i+2<end;i+=3){
    if(i%3072===0)yield 'A organizar setores';
    const triangle=[index?index.getX(i):i,index?index.getX(i+1):i+1,index?index.getX(i+2):i+2];
    const x=(p.getX(triangle[0])+p.getX(triangle[1])+p.getX(triangle[2]))/3;
    const z=(p.getZ(triangle[0])+p.getZ(triangle[1])+p.getZ(triangle[2]))/3;
    const id=key(x,z,size);
    let cell=sectors.get(id);
    if(!cell){cell={vertices:new Map(),indices:[],groups:[]};sectors.set(id,cell);}
    // Preserve contiguous runs of the original material groups (e.g. dirt/asphalt).
    if(Array.isArray(source.material)){
      while(materialGroup+1<original.groups.length&&i>=original.groups[materialGroup].start+original.groups[materialGroup].count)materialGroup++;
      const materialIndex=original.groups[materialGroup]?.materialIndex??0,last=cell.groups.at(-1);
      if(last&&last.materialIndex===materialIndex)last.count+=3;
      else cell.groups.push({start:cell.indices.length,count:3,materialIndex});
    }
    for(const vertex of triangle){
      let next=cell.vertices.get(vertex);
      if(next===undefined){next=cell.vertices.size;cell.vertices.set(vertex,next);}
      cell.indices.push(next);
    }
  }
  if(sectors.size<2)return null;
  const result=groupFor(source);
  for(const [id,cell] of sectors){
    yield 'A organizar setores';
    const geo=new THREE.BufferGeometry();
    for(const [name,attribute] of attributes){
      const size=attribute.itemSize,values=new Float32Array(cell.vertices.size*size);
      for(const [oldVertex,newVertex] of cell.vertices){
        for(let c=0;c<size;c++){
          const value=c===0?attribute.getX(oldVertex):c===1?attribute.getY(oldVertex):c===2?attribute.getZ(oldVertex):attribute.getW(oldVertex);
          values[newVertex*size+c]=value;
        }
      }
      geo.setAttribute(name,new THREE.BufferAttribute(values,size));
    }
    geo.setIndex(cell.indices);for(const g of cell.groups)geo.addGroup(g.start,g.count,g.materialIndex);
    geo.computeBoundingBox();geo.computeBoundingSphere();
    const safeGeometry=cell.vertices.size>65535?geo.toNonIndexed():geo;
    if(safeGeometry!==geo)geo.dispose();
    const mesh=new THREE.Mesh(safeGeometry,source.material);configure(mesh,source,id);result.add(mesh);
  }
  return result;
}

/** Static placement is fixed. Dynamic LOD batches compact this same set of
 * instances; the sector's full bounds remain conservative for every subset. */
function* splitInstances(source:THREE.InstancedMesh,size:number){
  const moving=source.userData.plantKind!==undefined||source.userData.treeLOD==='high'||source.userData.treeLOD==='low'||source.userData.treeLOD==='impostor';
  const capacity=moving?source.instanceMatrix.count:source.count;
  if(capacity<8)return null;
  const matrix=new THREE.Matrix4(),color=new THREE.Color();
  const originals=new Map<string,number[]>();
  function instanceKey(i:number){
    source.getMatrixAt(i,matrix);
    return key(matrix.elements[12],matrix.elements[14],size);
  }
  for(let i=0;i<capacity;i++){
    if(i%256===0)yield 'A organizar setores';
    const id=instanceKey(i),items=originals.get(id)??[];items.push(i);originals.set(id,items);
  }
  if(originals.size<2)return null;
  const result=groupFor(source);
  const cells=new Map<string,THREE.InstancedMesh>();
  function copy(mesh:THREE.InstancedMesh,target:number,from:number){
    source.getMatrixAt(from,matrix);mesh.setMatrixAt(target,matrix);
    if(source.instanceColor){source.getColorAt(from,color);mesh.setColorAt(target,color);}
  }
  for(const [id,items] of originals){
    yield 'A organizar setores';
    const mesh=new THREE.InstancedMesh(source.geometry,source.material,items.length);
    configure(mesh,source,id);mesh.instanceMatrix.setUsage(moving?THREE.DynamicDrawUsage:THREE.StaticDrawUsage);
    items.forEach((from,i)=>copy(mesh,i,from));
    mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingBox();mesh.computeBoundingSphere();
    cells.set(id,mesh);result.add(mesh);
  }
  if(!moving)return {group:result,refresh:null};
  let version=-1,colorVersion=-1,lastCount=-1,lastVisible=!source.visible;
  function refresh(){
    const nextVersion=source.instanceMatrix.version,nextColor=source.instanceColor?.version??0;
    if(version===nextVersion&&colorVersion===nextColor&&lastCount===source.count&&lastVisible===source.visible)return;
    version=nextVersion;colorVersion=nextColor;lastCount=source.count;lastVisible=source.visible;
    result.visible=source.visible;
    const offsets=new Map<string,number>();
    if(source.visible)for(let i=0;i<source.count;i++){
      const id=instanceKey(i),mesh=cells.get(id);
      // The LOD source only changes which original transforms are active.
      if(!mesh)continue;
      const offset=offsets.get(id)??0;copy(mesh,offset,i);offsets.set(id,offset+1);
    }
    for(const [id,mesh] of cells){
      mesh.count=offsets.get(id)??0;mesh.visible=mesh.count>0;
      if(mesh.count){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
    }
  }
  refresh();
  return {group:result,refresh};
}

export function sectorizeScenery(root:THREE.Object3D,size:(mesh:THREE.Mesh)=>number|undefined){return finishLoading(sectorizeScenerySteps(root,size));}
export function* sectorizeScenerySteps(root:THREE.Object3D,size:(mesh:THREE.Mesh)=>number|undefined){
  const meshes:THREE.Mesh[]=[];root.traverse(o=>{if(o instanceof THREE.Mesh)meshes.push(o);});
  const updates:(()=>void)[]=[];
  let batches=0,sectors=0;
  for(const mesh of meshes){
    const cell=size(mesh);if(!cell||!mesh.parent||!mesh.frustumCulled)continue;
    let group:THREE.Group|null=null;
    if(mesh instanceof THREE.InstancedMesh){
      const result=yield* splitInstances(mesh,cell);if(!result)continue;
      group=result.group;if(result.refresh)updates.push(result.refresh);
      // Logical LOD sources are no longer submitted to the renderer. Their
      // shared geometry/material stay owned by the sector meshes.
      mesh.dispose();
    }else{
      group=yield* splitGeometry(mesh,cell);if(!group)continue;
      // The original geometry was never uploaded; avoid disposing potentially
      // shared geometry used by other objects. Its CPU storage is garbage-collected.
    }
    const parent=mesh.parent;parent.remove(mesh);parent.add(group);
    batches++;sectors+=group.children.length;
  }
  return {batches,sectors,refresh:()=>updates.forEach(update=>update())};
}

// Larger mobile sectors trade a small amount of extra offscreen geometry for
// fewer draw calls; all distant mountain silhouettes and planted positions stay.
export function stuntMobileSectorSize(mesh:THREE.Mesh){
  if(mesh.name.startsWith('Bosques do horizonte')||mesh.name==='Rochedos distantes')return 384;
  if(mesh.name==='Relevo exterior')return 480;
  if(mesh.name==='Terreno base dos Cumes')return 320;
  return stuntSectorSize(mesh)===undefined?undefined:192;
}

// Deliberately exclude vehicles, collectibles, checkpoint indicators, puddle
// reflectors, sky and other dynamic game state. Only permanent scenery is split.
export function stuntSectorSize(mesh:THREE.Mesh){
  if(mesh.name.startsWith('Bosques do horizonte'))return sectorSize.horizon;
  if(mesh.userData.plantKind!==undefined)return sectorSize.plants;
  if(mesh.userData.treeLOD!==undefined)return sectorSize.trees;
  if(mesh.userData.peak!==undefined)return undefined; // mountain LOD already has independent bounds
  if(mesh.name==='Bosques do horizonte'||mesh.name==='Rochedos distantes')return sectorSize.horizon;
  if(mesh.name==='Relevo exterior'||mesh.name==='Terreno base dos Cumes'||mesh.name==='Terreno de salto')return sectorSize.ground;
  if(mesh.name==='Pista dos Cumes'||mesh.name.startsWith('Berma exterior')||mesh.name.startsWith('Linha branca')||mesh.name.startsWith('Barreiras da Rota'))return sectorSize.track;
  if(['Matos baixos','Blocos de granito','Lajes de xisto','Arenito erodido'].includes(mesh.name))return sectorSize.landscape;
  return undefined;
}
