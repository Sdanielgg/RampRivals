import * as THREE from 'three';
import { finishLoading } from './loading-steps';
import { moonCourse,moonCenterZ,moonLength,moonPointAt,moonNearest,moonHeightAt,rawMoonHeight,moonNaturalHeight,moonTileAt,moonTileSize,moonTileDivisions,moonCellSize,getMoonTiles,moonGates,moonJumps,getMoonRocks,moonRockVertices,moonRockFaces } from './moon-course';
import { displacementNoise } from './noise-displacement';
import { PaintedMesh,RallyLook } from './visual-theme';
import { createInstancedBatch,type StaticInstance } from './gpu-instancing';
import type { ProceduralTextures } from './procedural-textures';
import { createCourseSurfaceMaps,prepareCourseSurfaceTextures,type CourseSurfaceMaps } from './course-surface-textures';
import { markBakedReceiver } from './baked-lighting';
import { glowSprite,setGlowActive } from './emissive';
import { batchModel } from './trail-models';
import { appendMobileTerrain } from './mobile-terrain';
import { cachedCourseTerrain } from './course-terrain-cache';
import type { AdaptiveLodTier } from './adaptive-lod';

type GridBatch={positions:number[];colors:number[];normals:number[];indices:number[]};
const fresh=():GridBatch=>({positions:[],colors:[],normals:[],indices:[]});
function terrainGeometry(b:GridBatch){
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(b.positions,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(b.colors,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.normals,3));g.setIndex(b.indices);g.computeBoundingSphere();
 return g;
}

function* terrain(root:THREE.Group,surfaces:CourseSurfaceMaps,mobile:boolean){
 const batches=cachedCourseTerrain('moon',mobile,()=>{
 const close=new Map<string,GridBatch>(),far=new Map<string,GridBatch>(),span=mobile?192:144;
 const light=new THREE.Color('#b4b1ac'),dark=new THREE.Color('#777a80'),track=new THREE.Color('#939397'),rim=new THREE.Color('#a5a3a2'),color=new THREE.Color(),normal=new THREE.Vector3();
 function chunk(map:Map<string,GridBatch>,x:number,z:number,size:number){
  const key=Math.floor(x/size)+':'+Math.floor((z-moonCenterZ)/size);let b=map.get(key);if(!b){b=fresh();map.set(key,b);}return b;
 }
 function vertex(b:GridBatch,x:number,y:number,z:number,step:number,getHeight:(x:number,z:number)=>number,near:boolean){
  const dx=getHeight(x-step,z)-getHeight(x+step,z),dz=getHeight(x,z-step)-getHeight(x,z+step);
  normal.set(dx,step*2,dz).normalize();
  const noise=displacementNoise(x*.036,0,z*.036,302),grain=displacementNoise(x*.125,0,z*.125,918);
  color.copy(light).lerp(dark,THREE.MathUtils.clamp(.25+noise*.44+(1-normal.y)*.25,0,1));
  if(near){
   const p=moonNearest(x,z).distance;
   if(p<12.5){
    const mask=1-THREE.MathUtils.smoothstep(p,10.7,12.5);
    // Two faint tyre grooves and a slightly smoother, compacted regolith path.
    const rut=Math.exp(-((p-3.1)**2)/.7);
    color.lerp(track.clone().multiplyScalar(1-.12*rut),mask);
   }else if(p<28)color.lerp(rim,.36*(1-THREE.MathUtils.smoothstep(p,20,28)));
  }
  color.multiplyScalar(.94+grain*.14);
  b.positions.push(x,y,z);b.colors.push(color.r,color.g,color.b);b.normals.push(normal.x,normal.y,normal.z);
 }
 function tile(b:GridBatch,x0:number,z0:number,div:number,step:number,height:(x:number,z:number)=>number,near:boolean){
  if(mobile){
   const heights=Array.from({length:div+1},(_,i)=>Array.from({length:div+1},(_,j)=>height(x0+i*step,z0-j*step)));
   appendMobileTerrain(div,(i,j)=>heights[i][j],(i,j,size)=>{
    const d=moonNearest(x0+(i+size/2)*step,z0-(j+size/2)*step).distance-size*step*Math.SQRT1_2;
    // Retain the ridge, all lane rocks and every potentially driveable cell.
    return near?(d>63?.42:0):(d>220?2.0:0);
   },(i,j)=>{const index=b.positions.length/3;vertex(b,x0+i*step,heights[i][j],z0-j*step,step,height,near);return index;},b.indices,near?8:4);
   return;
  }
  const base=b.positions.length/3;
  for(let i=0;i<=div;i++)for(let j=0;j<=div;j++){
   const x=x0+i*step,z=z0-j*step;vertex(b,x,height(x,z),z,step,height,near);
   if(i<div&&j<div){const a=base+i*(div+1)+j,c=a+div+1;b.indices.push(a,c,a+1,c,c+1,a+1);}
  }
 }
 for(const t of getMoonTiles())tile(chunk(close,t.x,t.z,span),t.x,t.z,moonTileDivisions,moonCellSize,moonHeightAt,true);
 // Outer lunar relief is lower detail, without a fog wall or a visible square
 // world edge. Fill the exact fine/coarse boundaries with rock-coloured skirts.
 for(let x=-1728;x<1728;x+=moonTileSize)for(let z=moonCenterZ+1728;z>moonCenterZ-1728;z-=moonTileSize){
  if(moonTileAt(x+24,z-24))continue;
  const b=chunk(far,x,z,mobile?480:384);tile(b,x,z,4,12,moonNaturalHeight,false);
  function join(ax:number,az:number,dx:number,dz:number){
   const coarse=(d:number)=>{const a=Math.min(36,Math.floor(d/12)*12);return THREE.MathUtils.lerp(moonNaturalHeight(ax+dx*a,az+dz*a),moonNaturalHeight(ax+dx*(a+12),az+dz*(a+12)),(d-a)/12);};
   for(let d=0;d<48;d+=2){
    const x0=ax+dx*d,z0=az+dz*d,x1=x0+dx*2,z1=z0+dz*2,v=b.positions.length/3;
    vertex(b,x0,rawMoonHeight(x0,z0),z0,2,rawMoonHeight,true);vertex(b,x0,coarse(d),z0,12,moonNaturalHeight,false);
    vertex(b,x1,rawMoonHeight(x1,z1),z1,2,rawMoonHeight,true);vertex(b,x1,coarse(d+2),z1,12,moonNaturalHeight,false);
    b.indices.push(v,v+1,v+2,v+1,v+3,v+2);
   }
  }
  if(moonTileAt(x-24,z-24))join(x,z,0,-1);
  if(moonTileAt(x+72,z-24))join(x+48,z,0,-1);
  if(moonTileAt(x+24,z+24))join(x,z,1,0);
  if(moonTileAt(x+24,z-72))join(x,z-48,1,0);
 }
 return {close:Array.from(close.values(),terrainGeometry),far:Array.from(far.values(),terrainGeometry)};
 });
 const ground=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.99,side:THREE.DoubleSide});
 for(const g of batches.close){
  yield 'A construir terreno lunar';
  const m=new THREE.Mesh(g,ground);m.name='Regolito e rebordos físicos das crateras';m.receiveShadow=true;markBakedReceiver(m);
  surfaces.apply(m,'regolith','ground');root.add(m);
 }
 const horizon=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide});
 for(const g of batches.far){
  yield 'A construir relevo distante';
  const m=new THREE.Mesh(g,horizon);m.name='Crateras e montanhas distantes';m.receiveShadow=true;
  surfaces.apply(m,'regolith','ground',8.4);root.add(m);
 }
}

export function moonRockGeometry(mobile:boolean){
 // Exact 80-face collision hull. Desktop subdivides the planar faces to vary
 // subtle crater pitting and reflect the PBR normal map without changing the
 // collision silhouette or generating hundreds of distinct mesh objects.
 const p:number[]=[],colors:number[]=[],base=new THREE.Color('#ffffff'),shade=new THREE.Color();
 const subdiv=mobile?1:3;
 for(const face of moonRockFaces){
  const a=new THREE.Vector3(...moonRockVertices[face[0]]),b=new THREE.Vector3(...moonRockVertices[face[1]]),c=new THREE.Vector3(...moonRockVertices[face[2]]);
  const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  const pt=(i:number,j:number)=>{const u=i/subdiv,v=j/subdiv,w=1-u-v,q=a.clone().multiplyScalar(w).addScaledVector(b,u).addScaledVector(c,v);
   // Interior micro-pits are tiny and always inside the exact hull.
   if(i>0&&j>0&&i+j<subdiv)q.addScaledVector(normal,-.016*(.5+.5*displacementNoise(q.x*13,q.y*13,q.z*13,381)));
   return q;
  };
  function tri(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3){for(const v of [a,b,c]){p.push(v.x,v.y,v.z);shade.copy(base).multiplyScalar(.84+.15*displacementNoise(v.x*8,v.y*8,v.z*8,116));colors.push(shade.r,shade.g,shade.b);}}
  for(let i=0;i<subdiv;i++)for(let j=0;j<subdiv-i;j++){
   tri(pt(i,j),pt(i+1,j),pt(i,j+1));
   if(i+j+1<subdiv)tri(pt(i+1,j),pt(i+1,j+1),pt(i,j+1));
  }
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingSphere();return g;
}
function* rocks(root:THREE.Group,surfaces:CourseSurfaceMaps,instanced:boolean,mobile:boolean){
 const batches=new Map<string,{items:StaticInstance[];cast:boolean}>(),geometry=moonRockGeometry(mobile);
 const palette=['#a09f9d','#77777a','#aaa7a1','#85868c','#67696d'];
 for(const r of getMoonRocks()){
  const cell=mobile?192:144,key=Math.floor(r.x/cell)+':'+Math.floor(r.z/cell)+':'+(r.collider?'solid':'scenery');
  const batch=batches.get(key)??{items:[],cast:r.collider};
  batch.items.push({position:[r.x,r.y,r.z],scale:[r.rx,r.ry,r.rz],yaw:r.yaw,color:palette[Math.min(4,Math.floor(r.shade*5))]});batches.set(key,batch);
 }
 for(const {items,cast} of batches.values()){
  yield 'A preparar rochas lunares';
  let mesh:THREE.Mesh;
  if(instanced){mesh=createInstancedBatch('Rochas lunares',geometry,items,.94);(mesh.material as THREE.MeshStandardMaterial).vertexColors=true;}
  else{const batch=new PaintedMesh();for(const p of items)batch.primitive(geometry,p.position,p.scale,p.color,p.yaw);mesh=batch.mesh('Rochas lunares');}
  mesh.castShadow=cast;mesh.receiveShadow=true;mesh.userData.moonRock=true;mesh.userData.physicalRock=cast;surfaces.apply(mesh,'lunarBasalt');root.add(mesh);
 }
 if(!instanced)geometry.dispose();
}

// Markings hug the actual heightmap, including the lips of the jumps. No
// asphalt, metal barrier or artificial roadway crosses the lunar landscape.
function paintTrack(root:THREE.Group,surfaces:CourseSurfaceMaps){
 const chunks=new Map<number,PaintedMesh>();
 const paintAt=(d:number)=>{const id=Math.floor(d/160);let p=chunks.get(id);if(!p){p=new PaintedMesh();chunks.set(id,p);}return p;};
 const point=(d:number,l:number):[number,number,number]=>{
  const p=moonPointAt(d),x=p.x+p.nx*l,z=p.z+p.nz*l;
  return [x,moonHeightAt(x,z)+.065,z];
 };
 function quad(d:number,len:number,l:number,r:number,col:string){
  const p=paintAt(d),a=point(d,l),b=point(d,r),c=point(d+len,l),e=point(d+len,r);
  p.triangle(a,b,c,col);p.triangle(b,e,c,col);
 }
 // Bright interrupted strips on each side, paired with modest centre guides.
 for(let d=0;d<moonLength;d+=8){
  quad(d,5.2,-11.05,-10.65,'#efede5');quad(d,5.2,10.65,11.05,'#efede5');
  if(Math.floor(d/8)%2===0)quad(d,2.4,-.14,.14,'#e1d4a9');
 }
 // Triangular directional chevrons along the compacted dust, with extra
 // chevrons before each launch rather than a solid road surface.
 for(let d=36;d<moonLength;d+=126){
  const p=paintAt(d);p.triangle(point(d,-1.7),point(d,1.7),point(d+2.6,0),'#e7d9a8');
 }
 for(const j of moonJumps)for(let i=0;i<3;i++)quad(j.distance-12+i*4,.62,-9.6,9.6,'#ebc96f');
 for(let row=0;row<3;row++)for(let col=0;col<24;col++)quad(18+row*.9,.9,-12+col,-11+col,(col+row)%2?'#e7e6dc':'#57595b');
 for(const b of chunks.values()){const mesh=b.mesh('Marcações no pó lunar');surfaces.apply(mesh,'wornPaint','ground');markBakedReceiver(mesh);root.add(mesh);}
}

export function createMoonScene(textures:ProceduralTextures,instanced:boolean,mobile=false){return finishLoading(createMoonSceneSteps(textures,instanced,mobile));}
export function* createMoonSceneSteps(textures:ProceduralTextures,instanced:boolean,mobile=false){
 const group=new THREE.Group();group.name=moonCourse.name;group.visible=false;
 const useAtlas=!!textures.getSurfaceAtlas();yield* prepareCourseSurfaceTextures(useAtlas);
 const surfaceMaps=createCourseSurfaceMaps(useAtlas);
 yield 'A preparar terreno lunar';yield* terrain(group,surfaceMaps,mobile);yield* rocks(group,surfaceMaps,instanced,mobile);
 yield 'A preparar sinalização lunar';paintTrack(group,surfaceMaps);
 // Small illuminated navigation beacons mark checkpoints, without becoming
 // roadside walls. The continuous banks themselves are the terrain.
 const materials=moonGates.map(g=>{
  const gate=new THREE.Group();group.add(gate);
  const m=new THREE.MeshStandardMaterial({color:'#75777c',emissive:'#000',roughness:.8});
  const base=new THREE.MeshStandardMaterial({color:'#373d46',roughness:.85,metalness:.1});
  for(const side of [-1,1]){
   const x=g.x+g.nx*12.3*side,z=g.z+g.nz*12.3*side,y=moonHeightAt(x,z);
   const p=new THREE.Mesh(new THREE.CylinderGeometry(.42,.75,.9,mobile?8:16),base);p.position.set(x,y+.44,z);gate.add(p);
   const lamp=new THREE.Mesh(new THREE.SphereGeometry(.37,mobile?8:16,mobile?6:10),m);lamp.position.set(x,y+1.05,z);gate.add(lamp);
  }
  batchModel(gate);return m;
 });
 const halos=[-1,1].map(()=>{const h=glowSprite(textures,RallyLook.amber,1.9,1.9,.65);setGlowActive(h,false,textures);group.add(h);return h;});
 group.updateMatrixWorld(true);
 // Permanent terrain and asteroid transforms are static, including native.
 if(mobile)group.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Group){o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false;}});
 let prev=-1;
 return {group,surfaceMaps,updateLandscape(_position:THREE.Vector3,_reduced:boolean,_tier:AdaptiveLodTier=0){/* static sectorized scenery */},update(passed:number){
  if(prev===passed)return;prev=passed;const current=passed%moonGates.length,finished=passed>=moonCourse.laps*moonGates.length;
  materials.forEach((m,i)=>{m.color.set(!finished&&i===current?RallyLook.amber:'#75777c');m.emissive.set(!finished&&i===current?RallyLook.amber:'#000');m.emissiveIntensity=!finished&&i===current?2.0:0;});
  const g=moonGates[current];halos.forEach((h,i)=>{setGlowActive(h,!finished,textures);const side=i===0?-1:1,x=g.x+g.nx*12.3*side,z=g.z+g.nz*12.3*side;h.position.set(x,moonHeightAt(x,z)+1.05,z);});
 }};
}
