import * as THREE from 'three';
import { finishLoading } from './loading-steps';
import { stuntPointAt,stuntLength,clearOfStuntRoute } from './stunt-course';
import { seededRandom } from './visual-theme';
import { displacementNoise } from './noise-displacement';
import { createInstancedBatch,type StaticInstance } from './gpu-instancing';
import { createPlantGeometry,expandPlantFallback,plantKinds,type PlantKind } from './plant-geometry';
import { textureMesh,type ProceduralTextures } from './procedural-textures';
import { keepAdaptivePlant,type AdaptiveLodTier } from './adaptive-lod';

type Footprint={x:number;z:number;radius:number};
const names:Record<PlantKind,string>={
  grass:'Relva baixa dos prados',dryGrass:'Relva seca e dourada',tallGrass:'Ervas altas e espigas',
  fern:'Fetos de sombra',shrub:'Arbustos de folha larga',heather:'Urze florida',wildflowers:'Flores silvestres',
};
export const vegetationDistance:Record<PlantKind,[number,number]>={
  grass:[108,58],dryGrass:[118,64],tallGrass:[150,86],fern:[125,72],shrub:[238,155],heather:[170,99],wildflowers:[102,54],
};
const footprint:Record<PlantKind,number>={grass:.65,dryGrass:.65,tallGrass:.65,fern:.8,shrub:.8,heather:.52,wildflowers:.48};

/** Seeded field patches follow the racing line but leave the entire road and ramp shoulders clear. */
export function createStuntVegetationPlacements(mountains:number[][],obstacles:Footprint[],heightAt:(x:number,z:number)=>number){return finishLoading(stuntVegetationPlacementSteps(mountains,obstacles,heightAt));}
function* stuntVegetationPlacementSteps(mountains:number[][],obstacles:Footprint[],heightAt:(x:number,z:number)=>number){
  const random=seededRandom(19127);
  const items=Object.fromEntries(plantKinds.map(k=>[k,[]])) as unknown as Record<PlantKind,StaticInstance[]>;
  const tints=['#f0f3db','#dcead2','#f4e9c9','#e2efd9','#e6e9d4','#d4e4c5'];
  const colors=(kind:PlantKind)=>kind==='dryGrass'?['#ffefd0','#eadcaf','#d7d0aa']:tints;
  const patch=(x:number,z:number)=>displacementNoise(x*.052,0,z*.052,765);
  const largerPlants:Footprint[]=[];
  function plant(kind:PlantKind,x:number,z:number,size:number){
    const r=footprint[kind]*size;
    // 20 m of road + 4 m shoulders + 2 m of ramp taper remain unobstructed.
    if(!clearOfStuntRoute(x,z,16.0+r)||mountains.some(m=>Math.hypot(x-m[0],z-m[1])<m[2]+r))return;
    if(obstacles.some(o=>Math.hypot(x-o.x,z-o.z)<o.radius*.45+r*.65))return;
    if((kind==='shrub'||kind==='heather')&&largerPlants.some(o=>Math.hypot(x-o.x,z-o.z)<o.radius+r*.85))return;
    if(kind==='shrub'||kind==='heather')largerPlants.push({x,z,radius:r});
    const palette=colors(kind);
    items[kind].push({position:[x,heightAt(x,z)-.014,z],scale:[size*(.84+random()*.2),size,size*(.85+random()*.2)],yaw:random()*Math.PI*2,color:palette[Math.floor(random()*palette.length)]});
  }
  // Dense irregular verge grass in three staggered bands, never a repeated lawn grid.
  for(let s=0;s<stuntLength;s+=1.8){
    if(Math.round(s/1.8)%24===0)yield 'A distribuir vegetação';
    for(const side of [-1,1])for(let row=0;row<3;row++){
      const p=stuntPointAt(s+(random()-.5)*1.6+row*.48);
      const d=(16.7+row*2.15+random()*1.7)*side;
      const x=p.x+p.nx*d,z=p.z+p.nz*d,field=patch(x,z);
      if(random()>.87+field*.48)continue;
      plant(field>.27&&random()<.63?'dryGrass':'grass',x,z,.80+random()*.65);
    }
  }
  // Broader meadow patches and taller plants between trees, with different species in
  // moist, shaded and open areas. Their radii are smaller than the clearance margin.
  for(let s=3;s<stuntLength;s+=4.2){
    if(Math.round((s-3)/4.2)%24===0)yield 'A distribuir vegetação';
    for(const side of [-1,1]){
      const p=stuntPointAt(s+(random()-.5)*3.2);
      for(let j=0;j<3;j++){
        const d=(18.4+random()*23)*side;
        const x=p.x+p.nx*d,z=p.z+p.nz*d,field=patch(x,z),r=random();
        if(j===0)plant(field>.23?'dryGrass':'grass',x,z,.80+random()*.72);
        else if(r<.34+field*.18)plant('tallGrass',x,z,.78+random()*.79);
        else if(r<.52)plant('fern',x,z,.78+random()*.66);
        else if(r<.71)plant('wildflowers',x,z,.75+random()*.65);
        else if(r<.87)plant('heather',x,z,.83+random()*.70);
        else plant('shrub',x,z,1.05+random()*.82);
      }
    }
  }
  // Field clusters behind the verge retain natural variation without a global
  // million-blade carpet. The displaced meadow remains visible through the gaps.
  for(let i=0;i<1800;i++){
    if(i%48===0)yield 'A distribuir vegetação';
    const x=385+random()*530,z=-282+random()*564,field=patch(x,z);
    if(field<-.22&&random()<.62)continue;
    const r=random(),kind:PlantKind=r<.43?'grass':r<.61?'dryGrass':r<.73?'tallGrass':r<.81?'fern':r<.9?'shrub':r<.95?'heather':'wildflowers';
    plant(kind,x,z,kind==='shrub'?1.0+random()*.7:.8+random()*.62);
  }
  return items;
}

export function addStuntVegetation(group:THREE.Group,textures:ProceduralTextures,instanced:boolean,mountains:number[][],obstacles:Footprint[],heightAt:(x:number,z:number)=>number,mobile=false){return finishLoading(addStuntVegetationSteps(group,textures,instanced,mountains,obstacles,heightAt,mobile));}
export function* addStuntVegetationSteps(group:THREE.Group,textures:ProceduralTextures,instanced:boolean,mountains:number[][],obstacles:Footprint[],heightAt:(x:number,z:number)=>number,mobile=false){
  const plants=yield* stuntVegetationPlacementSteps(mountains,obstacles,heightAt);
  const updates:((position:THREE.Vector3,reduced:boolean,quality:AdaptiveLodTier)=>void)[]=[];
  const container=new THREE.Group();container.name='Vegetação rasteira procedural';group.add(container);
  for(const kind of plantKinds){
    yield 'A construir vegetação';
    const items=plants[kind];if(!items.length)continue;
    const geometry=createPlantGeometry(kind,mobile);
    let mesh:THREE.Mesh;
    if(instanced){
      const batch=createInstancedBatch(names[kind],geometry,items,.94);
      const matrices=items.map((_,i)=>{const m=new THREE.Matrix4();batch.getMatrixAt(i,m);return m;});
      const colors=items.map((_,i)=>{const c=new THREE.Color();batch.getColorAt(i,c);return c;});
      let lastCount=items.length;
      let previous=items.map((_,i)=>i);
      updates.push((position,reduced,quality)=>{
        const distance=vegetationDistance[kind][reduced?1:0];
        const indices:number[]=[];
        for(let i=0;i<items.length;i++){
          if(reduced&&(kind==='grass'||kind==='dryGrass'||kind==='wildflowers')&&i%2===1)continue;
          const [x,,z]=items[i].position;
          const d2=(x-position.x)**2+(z-position.z)**2;
          const fine=kind==='grass'||kind==='dryGrass'||kind==='wildflowers';
          // Distant fine vegetation remains visible with a stable thinned layer rather than every blade.
          if(fine&&d2>(reduced?30:58)**2&&i%3!==0)continue;
          if(!keepAdaptivePlant(kind,i,d2,reduced,quality))continue;
          if(d2<=distance**2)indices.push(i);
        }
        const same=indices.length===lastCount&&indices.every((v,i)=>previous[i]===v);
        if(same)return;
        previous=indices;lastCount=indices.length;
        batch.count=indices.length;batch.visible=!!indices.length;
        indices.forEach((source,i)=>{batch.setMatrixAt(i,matrices[source]);batch.setColorAt(i,colors[source]);});
        batch.instanceMatrix.needsUpdate=true;
        if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
        if(indices.length){batch.computeBoundingBox();batch.computeBoundingSphere();}
      });
      // Only meaningful larger bushes contribute to the existing static AO/sun bake;
      // grass blades do not create an expensive extra dynamic shadow pass.
      batch.castShadow=kind==='shrub'||kind==='heather';
      mesh=batch;
    }else{
      // Conservative density on devices without instancing, same three-dimensional geometry.
      const stride=kind==='grass'||kind==='dryGrass'?8:4;
      const sampled=items.filter((_,i)=>i%stride===0);
      mesh=expandPlantFallback(geometry,sampled).mesh(names[kind]);geometry.dispose();
      mesh.castShadow=kind==='shrub'||kind==='heather';
    }
    const material=mesh.material as THREE.MeshStandardMaterial;
    material.vertexColors=true;material.flatShading=false;material.side=THREE.DoubleSide;material.roughness=.92;
    textureMesh(mesh,textures,'foliage',kind==='grass'||kind==='dryGrass'?.65:1.0);
    material.normalScale.setScalar(kind==='shrub'||kind==='heather'?.38:.17);
    mesh.name=names[kind];mesh.receiveShadow=true;mesh.userData.plantKind=kind;mesh.userData.plantCount=items.length;
    container.add(mesh);
  }
  let previous=new THREE.Vector3(Infinity,0,Infinity),lastReduced=false,lastQuality:AdaptiveLodTier=0;
  return (position:THREE.Vector3,reduced:boolean,quality:AdaptiveLodTier=0)=>{
    if(reduced===lastReduced&&quality===lastQuality&&previous.distanceToSquared(position)<16)return;
    previous=previous.copy(position);lastReduced=reduced;lastQuality=quality;updates.forEach(update=>update(position,reduced,quality));
  };
}

