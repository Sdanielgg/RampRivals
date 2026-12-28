import * as THREE from 'three';
import { stuntHeightAt } from './stunt-course';
import { stuntDirtAt, stuntPuddles, puddleCenter, puddleEdge, puddleSides, stuntWaterLevel } from './stunt-surfaces';
import { projectUV, applySurfaceMaps, type ProceduralTextures } from './procedural-textures';
import { markBakedReceiver } from './baked-lighting';
import { RallyLook } from './visual-theme';

/** Wet banks use actual road maps; the shallow water is a separate dielectric surface. */
export function addStuntWater(group: THREE.Group, textures: ProceduralTextures) {
  const waterMaps = textures.getWaterMaps();
  const shoreMaterials = ['asphalt', 'dirt'].map(kind=>{
    const m=new THREE.MeshStandardMaterial({vertexColors:true,transparent:true,depthWrite:false,roughness:.48,metalness:0,side:THREE.FrontSide});
    applySurfaceMaps(m,textures,kind==='dirt'?'dirt':'asphalt');
    m.normalScale.set(.65,.65);
    m.polygonOffset=true;m.polygonOffsetFactor=-1;m.polygonOffsetUnits=-1;
    return m;
  });
  const waterMaterials = ['asphalt', 'dirt'].map(kind=>new THREE.MeshPhysicalMaterial({
    vertexColors:true,metalness:0,roughness:.15,ior:1.333,envMapIntensity:.35,
    map:textures.get(kind==='dirt'?'dirt':'asphalt'),roughnessMap:waterMaps.roughness,
    normalMap:waterMaps.normal,normalScale:new THREE.Vector2(.75,.75),
    side:THREE.FrontSide,
  }));
  const waterPositions:number[]=[],waterColors:number[]=[],waterIndices:number[]=[];
  const shorePositions:number[]=[],shoreColors:number[]=[],shoreIndices:number[]=[];
  const waterGeometry=new THREE.BufferGeometry(),shoreGeometry=new THREE.BufferGeometry();
  // Sort by surface and merge contiguous groups: only two draw calls per layer.
  const puddles=[...stuntPuddles].sort((a,b)=>Number(stuntDirtAt(a.distance))-Number(stuntDirtAt(b.distance)));
  function mergeGroup(geometry:THREE.BufferGeometry,start:number,count:number,index:number){
    const last=geometry.groups.at(-1);
    if(last&&last.materialIndex===index)last.count+=count;
    else geometry.addGroup(start,count,index);
  }
  for(const puddle of puddles){
    const dirt=stuntDirtAt(puddle.distance),index=dirt?1:0;
    const center=puddleCenter(puddle),wBase=waterPositions.length/3,sBase=shorePositions.length/3;
    const wStart=waterIndices.length,sStart=shoreIndices.length;
    const roadColor=new THREE.Color(dirt?'#a78b63':RallyLook.asphalt);
    const wetColor=roadColor.clone().multiplyScalar(.56);
    const bottom=new THREE.Color(dirt?'#665441':'#2e3b40');
    const shallow=roadColor.clone().multiplyScalar(.64).lerp(bottom,.35);
    const waterVertex=(x:number,z:number,color:THREE.Color)=>{waterPositions.push(x,stuntWaterLevel-.004,z);waterColors.push(color.r,color.g,color.b);};
    const shoreVertex=(x:number,z:number,alpha:number)=>{shorePositions.push(x,stuntHeightAt(x,z)+.06,z);shoreColors.push(wetColor.r,wetColor.g,wetColor.b,alpha);};

    waterVertex(center.x,center.z,bottom);
    for(let i=0;i<puddleSides;i++){
      const a=puddleEdge(puddle,i,.83), b=puddleEdge(puddle,i,1.005);
      waterVertex(a.x,a.z,bottom);
      // A thin shallow edge reveals more of the darkened submerged road.
      shoreVertex(b.x,b.z,.88);
    }
    for(let i=0;i<puddleSides;i++){
      const a=puddleEdge(puddle,i,1);
      waterVertex(a.x,a.z,shallow);
      const b=puddleEdge(puddle,i,1.10+.035*Math.sin(i*.68+puddle.seed));
      shoreVertex(b.x,b.z,.68);
    }
    for(let i=0;i<puddleSides;i++){
      const b=puddleEdge(puddle,i,1.18+.035*Math.cos(i*.47+puddle.seed));
      shoreVertex(b.x,b.z,0);
    }
    for(let i=0;i<puddleSides;i++){
      const j=(i+1)%puddleSides,a=wBase+1+i,b=wBase+1+j,c=a+puddleSides,d=b+puddleSides;
      waterIndices.push(wBase,a,b,a,c,d,a,d,b);
      const sa=sBase+i,sb=sBase+j,sc=sa+puddleSides,sd=sb+puddleSides,se=sc+puddleSides,sf=sd+puddleSides;
      shoreIndices.push(sa,sc,sd,sa,sd,sb,sc,se,sf,sc,sf,sd);
    }
    mergeGroup(waterGeometry,wStart,waterIndices.length-wStart,index);
    mergeGroup(shoreGeometry,sStart,shoreIndices.length-sStart,index);
  }
  waterGeometry.setAttribute('position',new THREE.Float32BufferAttribute(waterPositions,3));
  waterGeometry.setAttribute('color',new THREE.Float32BufferAttribute(waterColors,3));
  waterGeometry.setIndex(waterIndices);waterGeometry.computeVertexNormals();projectUV(waterGeometry,3.2,'ground');
  const water=new THREE.Mesh(waterGeometry,waterMaterials);
  water.name='Poças de chuva e margens húmidas';water.receiveShadow=true;markBakedReceiver(water);group.add(water);
  shoreGeometry.setAttribute('position',new THREE.Float32BufferAttribute(shorePositions,3));
  shoreGeometry.setAttribute('color',new THREE.Float32BufferAttribute(shoreColors,4));
  shoreGeometry.setIndex(shoreIndices);shoreGeometry.computeVertexNormals();projectUV(shoreGeometry,3.2,'ground');
  const shore=new THREE.Mesh(shoreGeometry,shoreMaterials);
  shore.name='Margens de terra e asfalto encharcadas';shore.receiveShadow=true;shore.renderOrder=1;shore.userData.isWetShore=true;markBakedReceiver(shore);group.add(shore);
}

