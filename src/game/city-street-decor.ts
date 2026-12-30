
import * as THREE from 'three';
import { finishLoading } from './loading-steps';
import { cityBins,cityPavementHeight,citySignals,cityTerraces,cityTrees,cityOnSidewalk } from './city-streets';
import { cityRouteDistance } from './city-course';
import { createTreeLODSteps } from './tree-lod';
import { treeSpecies,type TreeSpecies } from './tree-geometry';
import { createInstancedBatch,type StaticInstance } from './gpu-instancing';
import { PaintedMesh,seededRandom } from './visual-theme';
import { textureMesh,type ProceduralTextures } from './procedural-textures';

export function addCityStreets(root:THREE.Group,textures:ProceduralTextures,instanced:boolean,mobile=false){return finishLoading(addCityStreetSteps(root,textures,instanced,mobile));}
export function* addCityStreetSteps(root:THREE.Group,textures:ProceduralTextures,instanced:boolean,mobile=false){
  const treeItems=Object.fromEntries(treeSpecies.map(s=>[s,[]])) as unknown as Record<TreeSpecies,StaticInstance[]>;
  const materials:Record<string,{items:StaticInstance[];shape:'cube'|'cylinder'|'sphere'|'umbrella'|'leaf';kind?:'concrete'|'metal'|'paint'|'foliage';emission?:string;intensity?:number;names:Set<string>}>={};
  function item(name:string,shape:'cube'|'cylinder'|'sphere'|'umbrella'|'leaf',x:number,y:number,z:number,w:number,h:number,d:number,color:string,yaw=0,kind?:'concrete'|'metal'|'paint'|'foliage',emission?:string,intensity?:number){
    // Combine all primitives sharing geometry and PBR state, not one draw
    // call for every piece of furniture in a block.
    const key=[shape,kind??'none',emission??'none',intensity??0].join(':');
    const batch=materials[key]??={items:[],shape,kind,emission,intensity,names:new Set<string>()};batch.names.add(name);
    batch.items.push({position:[x,y,z],scale:[w,h,d],yaw,color});
  }
  const base=cityPavementHeight;
  for(const t of cityTrees){
    yield 'A preparar árvores urbanas';
    treeItems[t.species].push({position:[t.x,base+.24,t.z],scale:[t.height,t.height,t.height],yaw:t.yaw,color:'#ffffff'});
    item('Canteiros das árvores','cube',t.x,base+.125,t.z,1.75,.25,1.75,'#78747b',0,'concrete');
    item('Terra dos canteiros','cube',t.x,base+.251,t.z,1.48,.018,1.48,'#6a5040',0,'concrete');
    const rand=seededRandom(t.seed);
    for(let i=0;i<(mobile?16:32);i++){
      const angle=rand()*Math.PI*2,r=1.1+rand()*2.9,x=t.x+Math.cos(angle)*r,z=t.z+Math.sin(angle)*r;
      if(!cityOnSidewalk(x,z)||cityRouteDistance(x,z)<10.7)continue;
      const palette=['#bd4a21','#e3a23b','#d8842a','#bb662c','#e7c04e'];
      item('Folhas caídas','leaf',x,base+.018+rand()*.009,z,.14+rand()*.14,1,.10+rand()*.12,palette[Math.floor(rand()*palette.length)],angle,'foliage');
    }
  }
  const treeGroup=new THREE.Group();treeGroup.name='Árvores de outono da cidade';root.add(treeGroup);
  const updateTrees=yield* createTreeLODSteps(treeGroup,textures,instanced,treeItems,'autumn',mobile);
  treeGroup.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=false;o.userData.cityScenery=true;}});
  // Real cafe tables, four chairs, terrace umbrellas. Positions follow the
  // same pedestrian pavement and simplified physical table footprint.
  for(const t of cityTerraces){
    yield 'A preparar esplanadas';
    for(const shift of [-1.6,1.6]){
      const x=t.x+Math.sin(t.yaw)*shift,z=t.z+Math.cos(t.yaw)*shift;
      item('Mesas das esplanadas','cylinder',x,base+.76,z,1.12,.10,1.12,'#ba935d',0,'paint');
      item('Pés das mesas','cylinder',x,base+.39,z,.11,.73,.11,'#303a3d',0,'metal');
      item('Pés das mesas','cylinder',x,base+.05,z,.46,.09,.46,'#3a4547',0,'metal');
      item('Pés das mesas','cylinder',x,base+1.55,z,.08,2.8,.08,'#9b8a64',0,'metal');
      item('Guarda-sóis das esplanadas','umbrella',x,base+2.72,z,1.37,1,1.37,t.colour,t.yaw,'paint');
      item('Remates dos guarda-sóis','sphere',x,base+3.00,z,.10,.10,.10,'#ddd2b8',0,'metal');
      // Warm downward-facing lamps under the umbrellas, plus a restrained
      // string of decorative bulbs around the edge.
      item('Luzes das esplanadas','sphere',x,base+2.53,z,.18,.12,.18,'#ffffff',0,undefined,'#ffca85',1.45);
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4;item('Luzes das esplanadas','sphere',x+Math.cos(a)*1.24,base+2.67,z+Math.sin(a)*1.24,.045,.045,.045,'#ffffff',0,undefined,'#ffca85',1.45);
      }
      for(const a of [t.yaw+Math.PI/2,t.yaw-Math.PI/2]){
        const cx=x+Math.sin(a)*.91,cz=z+Math.cos(a)*.91;
        item('Cadeiras das esplanadas','cube',cx,base+.46,cz,.49,.075,.49,'#927f68',a,'paint');
        item('Cadeiras das esplanadas','cube',cx+Math.sin(a)*.22,base+.75,cz+Math.cos(a)*.22,.49,.43,.075,'#9c8b73',a,'paint');
        for(const u of [-.19,.19])for(const v of [-.18,.18]){
          const px=cx+Math.cos(a)*u+Math.sin(a)*v,pz=cz-Math.sin(a)*u+Math.cos(a)*v;
          item('Pés das cadeiras','cube',px,base+.22,pz,.047,.44,.047,'#454e51',a,'metal');
        }
      }
      item('Chávenas e pratos','cylinder',x+.19,base+.83,z+.15,.20,.035,.20,'#f3e5cd',0,'paint');
      item('Chávenas e pratos','cylinder',x+.19,base+.89,z+.15,.11,.10,.11,'#e3d7c3',0,'paint');
      item('Chávenas e pratos','cylinder',x-.20,base+.83,z-.11,.20,.035,.20,'#f3e5cd',0,'paint');
    }
  }
  // Two types of bins: slatted civic baskets and closed wheelie/recycling bins.
  for(const b of cityBins){
    if(b.kind==='round'){
      item('Caixotes redondos','cylinder',b.x,base+.43,b.z,.55,.78,.55,b.colour,b.yaw,'metal');
      item('Caixotes redondos','cylinder',b.x,base+.83,b.z,.60,.065,.60,'#a2a3a1',0,'metal');
      item('Aberturas dos caixotes','cylinder',b.x,base+.865,b.z,.44,.016,.44,'#1c2328',0,'metal');
      for(let i=0;i<12;i++){
        const a=i/12*Math.PI*2;item('Ripas dos caixotes','cube',b.x+Math.sin(a)*.259,base+.45,b.z+Math.cos(a)*.259,.045,.71,.055,'#75827a',a,'metal');
      }
    }else{
      item('Contentores da cidade','cube',b.x,base+.45,b.z,.69,.79,.64,b.colour,b.yaw,'paint');
      item('Contentores da cidade','cube',b.x,base+.86,b.z,.76,.10,.71,b.colour,b.yaw,'paint');
      item('Aberturas dos contentores','cube',b.x+Math.sin(b.yaw)*.34,base+.67,b.z+Math.cos(b.yaw)*.34,.31,.16,.031,'#20272d',b.yaw,'metal');
      for(const s of [-1,1])item('Rodas dos contentores','sphere',b.x+Math.cos(b.yaw)*s*.33,base+.12,b.z-Math.sin(b.yaw)*s*.33,.105,.22,.22,'#202529',b.yaw,'metal');
    }
  }
  // Three circular signal lenses with individual hoods and a real pole.
  // Active racing arms are green, blocked side streets red; amber is off.
  for(const t of citySignals){
    item('Postes dos semáforos','cylinder',t.x,base+2.2,t.z,.20,4.4,.20,'#535d65',0,'metal');
    item('Bases dos semáforos','cylinder',t.x,base+.12,t.z,.36,.24,.36,'#49525a',0,'metal');
    item('Corpos dos semáforos','cube',t.x,base+4.18,t.z,.45,1.10,.36,'#19232c',t.yaw,'metal');
    const dx=Math.sin(t.yaw),dz=Math.cos(t.yaw);
    for(let i=0;i<3;i++){
      const y=base+4.52-i*.34,name=i===0?'Lente vermelha':i===1?'Lente âmbar':'Lente verde';
      const on=(i===0&&!t.green)||(i===2&&t.green);
      const color=i===0?'#ff3e37':i===1?'#dca631':'#44efab';
      item('Viseiras dos semáforos','cube',t.x+dx*.23,y+.14,t.z+dz*.23,.37,.075,.25,'#1b242c',t.yaw,'metal');
      item(on?name:'Lentes desligadas','sphere',t.x+dx*.205,y,t.z+dz*.205,.28,.28,.075,on?'#ffffff':'#252c29',t.yaw,undefined,on?color:undefined,on?1.8:undefined);
    }
  }
  function geometry(shape:typeof materials[string]['shape']){
    if(shape==='cube')return new THREE.BoxGeometry(1,1,1);
    if(shape==='cylinder')return new THREE.CylinderGeometry(.5,.5,1,mobile?10:24,1);
    if(shape==='sphere')return new THREE.SphereGeometry(.5,mobile?8:16,mobile?6:10);
    if(shape==='leaf'){
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute([-.5,0,0,0,.045,-.5,.5,0,0,0,.025,.5,0,.035,0],3));
      geo.setIndex([0,4,1,1,4,2,2,4,3,3,4,0]);geo.computeVertexNormals();return geo;
    }
    const p:number[]=[],colors:number[]=[];
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
      p.push(0,.27,0,Math.cos(a),-.02,Math.sin(a),Math.cos(b),-.02,Math.sin(b));
      const c=i%2===0?1:.70;for(let n=0;n<3;n++)colors.push(c,c,c);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();return geo;
  }
  for(const b of Object.values(materials)){
    yield 'A preparar mobiliário urbano';
    if(!b.items.length)continue;
    const name=[...b.names].join(' / '),geo=geometry(b.shape);
    let mesh:THREE.Mesh;
    if(instanced){mesh=createInstancedBatch(name,geo,b.items,.84);(mesh.material as THREE.MeshStandardMaterial).flatShading=b.shape==='cube';(mesh.material as THREE.MeshStandardMaterial).vertexColors=b.shape==='umbrella';}
    else{
      const batch=new PaintedMesh();b.items.forEach(i=>batch.primitive(geo,i.position,i.scale,i.color,i.yaw));geo.dispose();mesh=batch.mesh(name);
    }
    const mat=mesh.material as THREE.MeshStandardMaterial;
    mat.side=THREE.DoubleSide;
    if(b.kind)textureMesh(mesh,textures,b.kind,b.shape==='leaf'?.3:.24);
    if(b.emission){mat.emissive.set(b.emission);mat.emissiveIntensity=b.intensity??1;mesh.userData.cityLuminous=true;}
    mesh.castShadow=false;mesh.receiveShadow=true;mesh.userData.citySector=true;mesh.userData.cityFurniture=true;mesh.userData.cityScenery=true;root.add(mesh);
  }
  return updateTrees;
}
