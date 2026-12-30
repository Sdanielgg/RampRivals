import * as THREE from 'three';
import { valleyCourse,valleyCenterX,valleyLength,valleyPointAt,valleyRoadSamples,valleyGroundHeight,valleyHeightAt,valleyNaturalHeight,valleyRiverCenter,valleyRiverHalfWidth,valleyWaterLevel,valleyBridgeZ,valleyReturnZ,valleyBridgeZone,valleyDecks,valleyDeckWidth,valleyGates,valleyJumps,getValleyTiles,valleyTileAt,valleyTileSize,valleyTileDivisions,valleyCellSize,getValleyRails,valleyNearest } from './valley-course';
import { PaintedMesh,seededRandom,RallyLook } from './visual-theme';
import { displacementNoise } from './noise-displacement';
import { createInstancedBatch,type StaticInstance } from './gpu-instancing';
import { textureMesh,projectUV, type ProceduralTextures } from './procedural-textures';
import { createCourseSurfaceMaps,prepareCourseSurfaceTextures,type CourseSurfaceMaps,type CourseSurfaceKind } from './course-surface-textures';
import { createPlantGeometry,expandPlantFallback,type PlantKind } from './plant-geometry';
import { treeDimensions,type TreeSpecies } from './tree-geometry';
import { createTreeLODSteps } from './tree-lod';
import { finishLoading } from './loading-steps';
import { markBakedReceiver } from './baked-lighting';
import { glowSprite,setGlowActive } from './emissive';
import { blockLabel } from './block-label';
import { batchModel } from './trail-models';
import { appendMobileTerrain } from './mobile-terrain';
import { cachedCourseTerrain } from './course-terrain-cache';
import { sectorizeScenerySteps } from './spatial-culling';
import type { AdaptiveLodTier } from './adaptive-lod';

type GridBatch={positions:number[];colors:number[];normals:number[];indices:number[]};
const fresh=():GridBatch=>({positions:[],colors:[],normals:[],indices:[]});
function geometry(b:GridBatch){
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(b.positions,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(b.colors,3));
 if(b.normals.length)g.setAttribute('normal',new THREE.Float32BufferAttribute(b.normals,3));
 g.setIndex(b.indices);if(!b.normals.length)g.computeVertexNormals();g.computeBoundingSphere();return g;
}
function makeMesh(b:GridBatch,material:THREE.Material,name:string){const m=new THREE.Mesh(geometry(b),material);m.name=name;return m;}

function* mountains(root:THREE.Group,surfaces:CourseSurfaceMaps,mobile:boolean){
 const batches=cachedCourseTerrain('valley',mobile,()=>{
 const close=new Map<string,GridBatch>(),far=new Map<string,GridBatch>(),span=mobile?192:144;
 const gold=new THREE.Color('#a28a56'),green=new THREE.Color('#6d7949'),rock=new THREE.Color('#776e68'),sand=new THREE.Color('#af9272'),color=new THREE.Color(),normal=new THREE.Vector3();
 function chunk(map:Map<string,GridBatch>,x:number,z:number){
  const key=Math.floor((x-valleyCenterX)/span)+':'+Math.floor(z/span);let b=map.get(key);if(!b){b=fresh();map.set(key,b);}return b;
 }
 function vertex(b:GridBatch,x:number,y:number,z:number,step:number,height:(x:number,z:number)=>number){
   const dx=height(x-step,z)-height(x+step,z),dz=height(x,z-step)-height(x,z+step);
   normal.set(dx,step*2,dz).normalize();
   const noise=displacementNoise(x*.031,0,z*.031,382),grain=displacementNoise(x*.089,0,z*.089,279);
   color.copy(green).lerp(gold,THREE.MathUtils.clamp(.56+noise*.43,0,1));
   color.lerp(rock,THREE.MathUtils.smoothstep(1-normal.y,.13,.55)*.88);
   if(y<7)color.lerp(sand,1-THREE.MathUtils.smoothstep(y,2,7));
   if(y>85)color.lerp(rock,THREE.MathUtils.smoothstep(y,85,155)*.52);
   color.multiplyScalar(.94+grain*.14);
   b.positions.push(x,y,z);b.colors.push(color.r,color.g,color.b);b.normals.push(normal.x,normal.y,normal.z);
 }
 function tile(b:GridBatch,x0:number,z0:number,div:number,step:number,height:(x:number,z:number)=>number){
  if(mobile){
   const heights=Array.from({length:div+1},(_,i)=>Array.from({length:div+1},(_,j)=>height(x0+i*step,z0-j*step)));
   appendMobileTerrain(div,(i,j)=>heights[i][j],(i,j,size)=>{
    const d=valleyNearest(x0+(i+size/2)*step,z0-(j+size/2)*step).distance-size*step*Math.SQRT1_2;
    // Keep every physical driving triangle, including shoulders and recovery.
    return step===valleyCellSize?(d>58?.36:0):(d>220?1.8:0);
   },(i,j)=>{const index=b.positions.length/3;vertex(b,x0+i*step,heights[i][j],z0-j*step,step,height);return index;},b.indices,step===valleyCellSize?8:4);
   return;
  }
  const base=b.positions.length/3;
  for(let i=0;i<=div;i++)for(let j=0;j<=div;j++){
   const x=x0+i*step,z=z0-j*step;vertex(b,x,height(x,z),z,step,height);
   if(i<div&&j<div){const a=base+i*(div+1)+j,c=a+div+1;b.indices.push(a,c,a+1,c,c+1,a+1);}
  }
 }
 for(const t of getValleyTiles())tile(chunk(close,t.x,t.z),t.x,t.z,valleyTileDivisions,valleyCellSize,valleyGroundHeight);
 // Continuous distant ridges sampled coarsely, with the same height function,
 // rather than duplicating high-resolution ground underneath the banks.
 for(let x=valleyCenterX-816;x<valleyCenterX+816;x+=valleyTileSize)for(let z=960;z>-960;z-=valleyTileSize){
  if(valleyTileAt(x+24,z-24))continue;
  const batch=chunk(far,x,z);tile(batch,x,z,4,12,valleyNaturalHeight);
  // Fill the vertical gap between fine physical and coarse distant terrain.
  function join(ax:number,az:number,dx:number,dz:number){
   const coarse=(d:number)=>{const a=Math.min(36,Math.floor(d/12)*12),t=(d-a)/12;return THREE.MathUtils.lerp(valleyNaturalHeight(ax+dx*a,az+dz*a),valleyNaturalHeight(ax+dx*(a+12),az+dz*(a+12)),t);};
   for(let d=0;d<48;d+=2){
    const x0=ax+dx*d,z0=az+dz*d,x1=x0+dx*2,z1=z0+dz*2,v=batch.positions.length/3;
    vertex(batch,x0,valleyGroundHeight(x0,z0),z0,2,valleyGroundHeight);vertex(batch,x0,coarse(d),z0,12,valleyNaturalHeight);
    vertex(batch,x1,valleyGroundHeight(x1,z1),z1,2,valleyGroundHeight);vertex(batch,x1,coarse(d+2),z1,12,valleyNaturalHeight);
    batch.indices.push(v,v+1,v+2,v+1,v+3,v+2);
   }
  }
  if(valleyTileAt(x-24,z-24))join(x,z,0,-1);
  if(valleyTileAt(x+72,z-24))join(x+48,z,0,-1);
  if(valleyTileAt(x+24,z+24))join(x,z,1,0);
  if(valleyTileAt(x+24,z-72))join(x,z-48,1,0);
 }
 return {close:Array.from(close.values(),geometry),far:Array.from(far.values(),geometry)};
 });
 const terrainM=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.98,side:THREE.DoubleSide});
 for(const g of batches.close){
  yield 'A construir terreno';
  const m=new THREE.Mesh(g,terrainM);m.name='Encosta física';m.receiveShadow=true;markBakedReceiver(m);
  surfaces.apply(m,'autumnSoil','ground');root.add(m);
 }
 const distantM=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide});
 for(const g of batches.far){
  yield 'A construir montanhas';
  const m=new THREE.Mesh(g,distantM);m.name='Montanhas distantes';
  surfaces.apply(m,'stratifiedRock','ground',19);root.add(m);
 }
}

function* roads(root:THREE.Group,surfaces:CourseSurfaceMaps){
 const asphalt=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94});
 const gravel=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
 const roadColor=new THREE.Color('#394047'),edgeColor=new THREE.Color('#a08a6b'),color=new THREE.Color();
 const sampleStep=valleyLength/valleyRoadSamples.length;
 // Dedicated ribbon follows the exact triangles of Cannon's actual terrain.
 function* strip(name:string,left:number,right:number,material:THREE.MeshStandardMaterial,base:THREE.Color,columns:number,kind:CourseSurfaceKind){
  const chunks=new Map<number,GridBatch>();
  for(let i=0;i<valleyRoadSamples.length;i++){
   if(i%64===0)yield 'A construir estradas';
   const a=valleyRoadSamples[i],b=valleyRoadSamples[(i+1)%valleyRoadSamples.length];
   if(valleyBridgeZone((a.x+b.x)/2,(a.z+b.z)/2))continue;
   const cell=Math.floor(i*sampleStep/144);let batch=chunks.get(cell);if(!batch){batch=fresh();chunks.set(cell,batch);}
   for(let j=0;j<columns;j++){
    const l=left+(right-left)*j/columns,r=left+(right-left)*(j+1)/columns,v=batch.positions.length/3;
    for(const [p,d] of [[a,l],[a,r],[b,l],[b,r]] as const){
     const x=p.x+p.nx*d,z=p.z+p.nz*d;
     batch.positions.push(x,valleyGroundHeight(x,z)+.065,z);
     color.copy(base).multiplyScalar(.96+displacementNoise(x*.21,0,z*.21,531)*.055);
     batch.colors.push(color.r,color.g,color.b);
    }
    batch.indices.push(v,v+1,v+2,v+1,v+3,v+2);
   }
  }
  for(const batch of chunks.values()){const mesh=makeMesh(batch,material,name);mesh.receiveShadow=true;markBakedReceiver(mesh);
   surfaces.apply(mesh,kind,'ground');root.add(mesh);}
 }
 yield* strip('Asfalto das encostas',-9,9,asphalt,roadColor,10,'dryAsphalt');
 yield* strip('Berma de saibro',-11,-9,gravel,edgeColor,2,'gravel');yield* strip('Berma de saibro',9,11,gravel,edgeColor,2,'gravel');

 // Road paint is an exact ribbon too. Yellow dashed centre and ivory edges.
 const paint=new PaintedMesh();
 function quad(d:number,len:number,l:number,r:number,col:string){
  const a=valleyPointAt(d),b=valleyPointAt(d+len);
  const midX=(a.x+b.x)/2,midZ=(a.z+b.z)/2;
  if(valleyBridgeZone(midX,midZ)&&![a,b].every(q=>valleyDecks.some(p=>q.x>=p.x0&&q.x<=p.x1&&Math.abs(q.z-p.z)<10)))return;
  const point=(p:typeof a,t:number):[number,number,number]=>{const x=p.x+p.nx*t,z=p.z+p.nz*t;return [x,valleyHeightAt(x,z)+.095,z];};
  const p=point(a,l),q=point(a,r),u=point(b,l),v=point(b,r);paint.triangle(p,q,u,col);paint.triangle(q,v,u,col);
 }
 for(let d=0;d<valleyLength;d+=3){quad(d,3,-8.8,-8.60,'#f3e7d0');quad(d,3,8.6,8.8,'#f3e7d0');if(Math.floor(d/3)%3===0)quad(d,2.4,-.14,.14,'#e6ba58');}
 for(const f of valleyJumps)for(let j=0;j<3;j++)quad(f.distance-10+j*3,.65,-8.6,8.6,'#efba41');
 // Three bright transverse chevrons announce the open drawbridge.
 const bridgeIndex=valleyRoadSamples.findIndex(p=>Math.abs(p.x-(valleyCenterX-55))<1&&Math.abs(p.z-valleyBridgeZ)<.5);
 if(bridgeIndex>=0)for(let j=0;j<3;j++)quad(bridgeIndex*sampleStep+j*5,.7,-8.6,8.6,'#ffc946');
 for(let row=0;row<3;row++)for(let col=0;col<18;col++)quad(18+row*.7,.7,-9+col,-8+col,(col+row)%2?'#f4e3bf':'#25343a');
 const marks=paint.mesh('Marcações das encostas e ponte');marks.receiveShadow=true;surfaces.apply(marks,'wornPaint','ground');markBakedReceiver(marks);root.add(marks);
}

function river(root:THREE.Group,textures:ProceduralTextures,mobile:boolean){
 const b=fresh(),deep=new THREE.Color('#427e90'),edge=new THREE.Color('#729b95'),sun=new THREE.Color('#dba66c'),color=new THREE.Color();
 const rows=mobile?160:240,columns=mobile?5:10;
 for(let i=0;i<=rows;i++){
  const z=-960+i*1920/rows,center=valleyRiverCenter(z),width=valleyRiverHalfWidth(z)+2.5;
  for(let j=0;j<=columns;j++){
   const t=j/columns*2-1,x=center+width*t;
   color.copy(deep).lerp(edge,Math.pow(Math.abs(t),2)*.65);
   // Copper highlights remain legible on a mobile device without planar mirrors.
   const glint=Math.exp(-((t-.05-.12*Math.sin(z*.019))**2)/.095)*(.12+.18*(.5+.5*displacementNoise(x*.38,0,z*.15,422)));
   color.lerp(sun,glint*.68);
   b.positions.push(x,valleyWaterLevel-.006,z);b.colors.push(color.r,color.g,color.b);b.normals.push(0,1,0);
   if(i<rows&&j<columns){const a=i*(columns+1)+j,c=a+columns+1;b.indices.push(a,c,a+1,a+1,c,c+1);}
  }
 }
 const maps=textures.getWaterMaps(),material=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.20,metalness:.06,ior:1.333,envMapIntensity:.85,normalMap:maps.normal,roughnessMap:maps.roughness,normalScale:new THREE.Vector2(.65,.65),side:THREE.DoubleSide});
 const time={value:0};
 material.onBeforeCompile=shader=>{
  shader.uniforms.valleyWaterTime=time;
  shader.vertexShader='varying vec2 vValleyFlow;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvValleyFlow=(modelMatrix*vec4(transformed,1.0)).xz;');
  shader.fragmentShader='varying vec2 vValleyFlow; uniform float valleyWaterTime;\n'+shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nvec2 flow=vValleyFlow;float phase=flow.y*1.1+flow.x*.32+2.4*sin(flow.x*.048+flow.y*.033)+1.2*sin(flow.x*.115-flow.y*.10);float ripple=sin(phase-valleyWaterTime*1.7)*.64+sin(flow.y*2.83+flow.x*.19+1.1*sin(flow.x*.16+flow.y*.047)-valleyWaterTime*2.4)*.36;\ndiffuseColor.rgb*=.97+.065*ripple;diffuseColor.rgb+=vec3(.035,.025,.014)*pow(max(0.0,ripple),6.0);');
 };
 material.customProgramCacheKey=()=> 'valley-river-flow-v1';
 const water=makeMesh(b,material,'Rio Dourado');water.userData.valleyWater=true;projectUV(water.geometry,5,'ground');root.add(water);
 return (dt:number)=>{time.value=(time.value+Math.max(0,dt))%2048;};
}

type Beam={a:THREE.Vector3;b:THREE.Vector3;h:number;w:number;color:string};
function beamBatch(root:THREE.Group,name:string,beams:Beam[],instanced:boolean,material:THREE.MeshStandardMaterial,surfaces:CourseSurfaceMaps){
 const box=new THREE.BoxGeometry(1,1,1),axis=new THREE.Vector3(1,0,0),direction=new THREE.Vector3(),position=new THREE.Vector3(),q=new THREE.Quaternion(),m=new THREE.Matrix4(),scale=new THREE.Vector3(),color=new THREE.Color();
 const groups=new Map<string,Beam[]>();
 for(const b of beams){const key=Math.floor((b.a.x+b.b.x)/280)+':'+Math.floor((b.a.z+b.b.z)/280);const list=groups.get(key)??[];list.push(b);groups.set(key,list);}
 for(const list of groups.values()){
  const mesh=instanced?new THREE.InstancedMesh(box,material,list.length):null,batch=instanced?null:new PaintedMesh();
  list.forEach((b,i)=>{
   direction.subVectors(b.b,b.a);scale.set(direction.length(),b.h,b.w);q.setFromUnitVectors(axis,direction.normalize());position.copy(b.a).add(b.b).multiplyScalar(.5);
   m.compose(position,q,scale);color.set(b.color);
   if(mesh){mesh.setMatrixAt(i,m);mesh.setColorAt(i,color);}
   else{const g=box.clone().applyMatrix4(m);batch!.primitive(g,[0,0,0],[1,1,1],b.color,0);g.dispose();}
  });
  const result=mesh??batch!.mesh(name);result.name=name;result.receiveShadow=true;
  if(mesh){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;mesh.computeBoundingSphere();}
  surfaces.apply(result,'weatheredSteel');root.add(result);
 }
 if(!instanced)box.dispose();
}

function bridges(root:THREE.Group,surfaces:CourseSurfaceMaps,instanced:boolean){
 const concrete=new THREE.MeshStandardMaterial({color:'#aaa08a',roughness:.90}),asphalt=new THREE.MeshStandardMaterial({color:'#44454a',roughness:.96});
 const steel=new THREE.MeshStandardMaterial({color:'#929b9b',roughness:.64,metalness:.55});
 const darkSteel=new THREE.MeshStandardMaterial({color:'#34434b',roughness:.66,metalness:.55});
 const t=(w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material,name:string)=>{
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);mesh.name=name;mesh.receiveShadow=true;
  if(mat===concrete)surfaces.apply(mesh,'weatheredConcrete');
  if(mat===asphalt)surfaces.apply(mesh,'dryAsphalt');
  if(mat===steel||mat===darkSteel)surfaces.apply(mesh,'weatheredSteel');
  root.add(mesh);return mesh;
 };
 const beams:Beam[]=[],be=(ax:number,ay:number,az:number,bx:number,by:number,bz:number,h:number,w:number,color:string)=>beams.push({a:new THREE.Vector3(ax,ay,az),b:new THREE.Vector3(bx,by,bz),h,w,color});
 for(const p of valleyDecks){
  const angle=Math.atan2(p.y1-p.y0,p.x1-p.x0),half=.55,len=Math.hypot(p.x1-p.x0,p.y1-p.y0),x=(p.x0+p.x1)/2,y=(p.y0+p.y1)/2;
  const slab=t(len,half*2,valleyDeckWidth,x+Math.sin(angle)*half,y-Math.cos(angle)*half,p.z,concrete,'Tabuleiro da ponte');slab.rotation.z=angle;
  const road=t(len,.045,18,x-Math.sin(angle)*.023,y+Math.cos(angle)*.023,p.z,asphalt,'Asfalto da ponte');road.rotation.z=angle;
  for(const side of [-1,1]){
   const z=p.z+side*8.6;
   be(p.x0,p.y0-.95,z,p.x1,p.y1-.95,z,.7,.54,'#46565c');
   // The open bridge has visible steel under its raised leaves.
   if(p.z===valleyBridgeZ&&Math.abs(x-valleyCenterX)<55){
    be(p.x0,p.y0-2.7,z,p.x1,p.y1-2.7,z,.32,.32,'#5d6663');
    const count=Math.ceil((p.x1-p.x0)/6);
    for(let i=0;i<count;i++){const a=i/count,b=(i+1)/count,ax=THREE.MathUtils.lerp(p.x0,p.x1,a),bx=THREE.MathUtils.lerp(p.x0,p.x1,b),ay=THREE.MathUtils.lerp(p.y0,p.y1,a),by=THREE.MathUtils.lerp(p.y0,p.y1,b);
     be(ax,ay-.55,z,bx,by-2.5,z,.20,.20,'#59615d');}
   }
  }
 }
 for(const z of [valleyBridgeZ,valleyReturnZ])for(const offset of [-68,68]){
  const x=valleyCenterX+offset,bottom=valleyGroundHeight(x,z),h=29-bottom;
  t(6.4,h,15.4,x,bottom+h/2,z,concrete,'Pilares de betão');
  t(8.8,1.3,18.3,x,28.7,z,concrete,'Capitel da ponte');t(8.5,1.0,17,x,bottom+.5,z,concrete,'Fundação');
 }
 beamBatch(root,'Estrutura metálica da ponte',beams,instanced,darkSteel,surfaces);
 const rails:Beam[]=[],posts:StaticInstance[]=[];
 for(const r of getValleyRails()){
  rails.push({a:new THREE.Vector3(r.ax,r.ay+.43,r.az),b:new THREE.Vector3(r.bx,r.by+.43,r.bz),h:.22,w:.38,color:'#b3b0a1'});
  const length=Math.hypot(r.bx-r.ax,r.bz-r.az),count=Math.max(1,Math.ceil(length/5.5));
  for(let j=0;j<count;j++){const f=j/count;posts.push({position:[THREE.MathUtils.lerp(r.ax,r.bx,f),THREE.MathUtils.lerp(r.ay,r.by,f)+.37,THREE.MathUtils.lerp(r.az,r.bz,f)],scale:[.16,.74,.19],yaw:0,color:'#737e7f'});}
 }
 beamBatch(root,'Guardas metálicas',rails,instanced,steel,surfaces);
 if(instanced){const m=createInstancedBatch('Postes das guardas',new THREE.BoxGeometry(),posts,.75);m.material.metalness=.45;surfaces.apply(m,'weatheredSteel');root.add(m);}
 else{const batch=new PaintedMesh(),g=new THREE.BoxGeometry();for(const p of posts)batch.primitive(g,p.position,p.scale,p.color,p.yaw);const m=batch.mesh('Postes das guardas');surfaces.apply(m,'weatheredSteel');root.add(m);g.dispose();}
 // Twin amber warning lights and red-white hazard boards mark the true edge.
 const warning=new THREE.MeshStandardMaterial({color:'#ff9d29',emissive:'#ff8a15',emissiveIntensity:2,roughness:.30});
 const signMat=new THREE.MeshStandardMaterial({color:'#efb33d',roughness:.86});
 for(const z of [valleyBridgeZ])for(const [x,y] of [[valleyCenterX-13,37.1],[valleyCenterX+13,31.0]]){
  for(const side of [-1,1]){t(.42,1.5,.42,x,y+.75,z+side*9.4,darkSteel,'Baliza da abertura');t(.52,.32,.52,x,y+1.6,z+side*9.4,warning,'Luz da abertura');}
  const board=t(.16,.27,15,x,y-.25,z,signMat,'Faixa da borda');board.material=signMat;
 }
}

function* landscape(root:THREE.Group,textures:ProceduralTextures,surfaces:CourseSurfaceMaps,instanced:boolean,mobile:boolean){
 const rng=seededRandom(912406),treeItems:Record<TreeSpecies,StaticInstance[]>={pine:[],oak:[],birch:[],poplar:[]};
 const occupied:{x:number;z:number;r:number}[]=[];
 const canGrow=(x:number,z:number,clearance:number)=>!valleyBridgeZone(x,z)&&Math.abs(x-valleyRiverCenter(z))>valleyRiverHalfWidth(z)+4&&valleyNearest(x,z).distance>clearance;
 function tree(x:number,z:number,species:TreeSpecies){
  if(!canGrow(x,z,16.3))return;
  const h=treeDimensions[species].min+(treeDimensions[species].max-treeDimensions[species].min)*rng(),r=h*.31;
  if(occupied.some(t=>Math.hypot(x-t.x,z-t.z)<r+t.r))return;
  const y=valleyGroundHeight(x,z);if(y<5||Math.abs(valleyGroundHeight(x+2,z)-y)>3.1)return;
  occupied.push({x,z,r});treeItems[species].push({position:[x,y-.18,z],scale:[h,h,h],yaw:rng()*Math.PI*2,color:['#e8c89b','#f4e1b5','#ffd7a5','#edb78d','#f3e4bc'][Math.floor(rng()*5)]});
 }
 const autumn:TreeSpecies[]=['oak','birch','poplar','oak','birch','pine'];
 for(let s=5;s<valleyLength;s+=13){
  yield 'A distribuir árvores';
  const p=valleyPointAt(s);
  for(const side of [-1,1]){
   const offset=(18+rng()*27)*side;tree(p.x+p.nx*offset,p.z+p.nz*offset,autumn[Math.floor(rng()*autumn.length)]);
  }
 }
 for(let i=0;i<450&&occupied.length<290;i++){
  if(i%24===0)yield 'A distribuir árvores';
  const x=valleyCenterX+(rng()<.5?-1:1)*(83+rng()*255),z=(rng()-.5)*850;
  tree(x,z,autumn[Math.floor(rng()*autumn.length)]);
 }
 const treeUpdate=yield* createTreeLODSteps(root,textures,instanced,treeItems,'autumn',mobile,mobile);
 const kinds:PlantKind[]=['grass','dryGrass','tallGrass','fern','shrub','heather','wildflowers'];
 const plants=Object.fromEntries(kinds.map(kind=>[kind,[]])) as unknown as Record<PlantKind,StaticInstance[]>;
 const tints:Record<PlantKind,string[]>={grass:['#e1c98b','#e2cd9b'],dryGrass:['#f5d38d','#efb96b'],tallGrass:['#eab16d','#e9d39b'],fern:['#e8c376','#d4b37b'],shrub:['#dcb27c','#d9af91'],heather:['#f8c3d0','#d3b3f1','#f0cfb3'],wildflowers:['#fff0c8','#f8cae0','#fceabc','#f6d5bd']};
 function plant(x:number,z:number,kind:PlantKind,size:number){
  if(!canGrow(x,z,11.8)||occupied.some(t=>Math.hypot(x-t.x,z-t.z)<t.r*.42))return;
  const y=valleyGroundHeight(x,z);if(y<4||Math.abs(valleyGroundHeight(x+.6,z)-y)>1.1)return;
  const colors=tints[kind];plants[kind].push({position:[x,y-.02,z],scale:[size,size,size],yaw:rng()*6.28,color:colors[Math.floor(rng()*colors.length)]});
 }
 for(let s=3;s<valleyLength;s+=3.8){
  if(Math.round((s-3)/3.8)%16===0)yield 'A distribuir vegetação';
  const p=valleyPointAt(s);
  for(const side of [-1,1])for(let i=0;i<3;i++){
   const offset=(12.8+rng()*13)*side,x=p.x+p.nx*offset+(rng()-.5)*2,z=p.z+p.nz*offset+(rng()-.5)*2;
   const r=rng(),kind:PlantKind=r<.31?'wildflowers':r<.46?'heather':r<.64?'grass':r<.77?'dryGrass':r<.87?'tallGrass':r<.95?'fern':'shrub';
   plant(x,z,kind,.85+rng()*.78);
  }
 }
 // Floral drifts on the verge are large enough to read from the racing camera.
 for(let s=14;s<valleyLength;s+=19){
  const p=valleyPointAt(s),side=rng()<.5?-1:1;
  for(let i=0;i<4;i++){const offset=(12.7+rng()*3.8)*side;plant(p.x+p.nx*offset+(rng()-.5)*2,p.z+p.nz*offset+(rng()-.5)*2,i===0?'heather':'wildflowers',1.25+rng()*.75);}
 }
 for(let i=0;i<650;i++){
  if(i%24===0)yield 'A distribuir vegetação';
  const x=valleyCenterX+(rng()<.5?-1:1)*(83+rng()*250),z=(rng()-.5)*840;
  plant(x,z,kinds[Math.floor(rng()*kinds.length)],.95+rng()*.75);
 }
 const updates:((pos:THREE.Vector3,reduced:boolean)=>void)[]=[];
 for(const kind of kinds){
  yield 'A construir vegetação';
  const items=plants[kind];if(!items.length)continue;
  const g=createPlantGeometry(kind,mobile,mobile);
  if(instanced){
   const mesh=createInstancedBatch('Flores e vegetação / '+kind,g,items,.94);mesh.material.vertexColors=true;mesh.material.flatShading=false;mesh.material.side=THREE.DoubleSide;
   textureMesh(mesh,textures,'foliage',.95);mesh.userData.valleyPlant=kind;mesh.receiveShadow=true;root.add(mesh);
   const matrices=(mesh.instanceMatrix.array as Float32Array).slice(),colors=(mesh.instanceColor!.array as Float32Array).slice();
   mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
   const dist=kind==='shrub'||kind==='heather'?220:kind==='tallGrass'||kind==='fern'?155:128;
   updates.push((pos,reduced)=>{
    let count=0;const range=dist*(reduced?.75:1),ma=mesh.instanceMatrix.array as Float32Array,ca=mesh.instanceColor!.array as Float32Array;
    for(let i=0;i<items.length;i++){
     const [x,,z]=items[i].position,d2=(x-pos.x)**2+(z-pos.z)**2;
     if(d2>range**2||(reduced&&d2>46**2&&i%2===1&&kind!=='shrub'&&kind!=='heather'))continue;
     ma.set(matrices.subarray(i*16,i*16+16),count*16);ca.set(colors.subarray(i*3,i*3+3),count*3);count++;
    }
    mesh.count=count;mesh.visible=count>0;
    mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,count*16);mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;
    if(count)mesh.computeBoundingSphere();
   });
  }else{
   const mesh=expandPlantFallback(g,items.filter((_,i)=>i%5===0)).mesh('Flores e vegetação / '+kind);g.dispose();mesh.material.side=THREE.DoubleSide;textureMesh(mesh,textures,'foliage',.95);root.add(mesh);
  }
 }
 // Scattered stone outcrops and fallen copper-coloured leaves.
 const rocks:StaticInstance[]=[],leaves:StaticInstance[]=[];
 for(let i=0;i<190;i++){const s=rng()*valleyLength,p=valleyPointAt(s),d=(17+rng()*55)*(rng()<.5?-1:1),x=p.x+p.nx*d,z=p.z+p.nz*d;
  if(!canGrow(x,z,16))continue;
  const size=1+rng()*3;rocks.push({position:[x,valleyGroundHeight(x,z)+size*.22,z],scale:[size,size*.65,size*.76],yaw:rng()*6.28,color:['#8c8173','#9e8d7b','#766f65'][i%3]});
 }
 for(let i=0;i<850;i++){const p=valleyPointAt(rng()*valleyLength),d=(9.2+rng()*7)*(rng()<.5?-1:1),x=p.x+p.nx*d,z=p.z+p.nz*d;if(valleyBridgeZone(x,z))continue;
  const size=.14+rng()*.18;leaves.push({position:[x,valleyGroundHeight(x,z)+.09,z],scale:[size,.018,size*.6],yaw:rng()*6.28,color:['#a55021','#d68b32','#c2672b','#e9bd57'][i%4]});}
 function extras(name:string,g:THREE.BufferGeometry,items:StaticInstance[],kind:'stone'|'foliage'){
  if(instanced){const mesh=createInstancedBatch(name,g,items,.94);if(kind==='stone')surfaces.apply(mesh,'stratifiedRock');else textureMesh(mesh,textures,kind,1.5);root.add(mesh);}
  else{const batch=new PaintedMesh();items.forEach(p=>batch.primitive(g,p.position,p.scale,p.color,p.yaw));g.dispose();const mesh=batch.mesh(name);if(kind==='stone')surfaces.apply(mesh,'stratifiedRock');else textureMesh(mesh,textures,kind,1.5);root.add(mesh);}
 }
 extras('Rochas da encosta',new THREE.IcosahedronGeometry(1,mobile?0:1),rocks,'stone');
 extras('Folhas caídas de outono',new THREE.OctahedronGeometry(1),leaves,'foliage');
 let last=new THREE.Vector3(Infinity,0,Infinity),lastReduced=false;
 return (pos:THREE.Vector3,reduced:boolean,tier:AdaptiveLodTier=0)=>{
  treeUpdate(pos,reduced,tier);
  if(last.distanceToSquared(pos)<49&&lastReduced===reduced)return;last.copy(pos);lastReduced=reduced;updates.forEach(update=>update(pos,reduced));
 };
}

export function createValleyScene(textures:ProceduralTextures,instanced:boolean,mobile=false){return finishLoading(createValleySceneSteps(textures,instanced,mobile));}
export function* createValleySceneSteps(textures:ProceduralTextures,instanced:boolean,mobile=false){
 const group=new THREE.Group();group.name=valleyCourse.name;group.visible=false;
 const useAtlas=!!textures.getSurfaceAtlas();yield* prepareCourseSurfaceTextures(useAtlas);
 const surfaceMaps=createCourseSurfaceMaps(useAtlas);
 yield 'A preparar terreno';yield* mountains(group,surfaceMaps,mobile);yield* roads(group,surfaceMaps);
 yield 'A preparar rio';const advanceWater=river(group,textures,mobile);
 yield 'A construir pontes';bridges(group,surfaceMaps,instanced);
 const updateLandscape=yield* landscape(group,textures,surfaceMaps,instanced,mobile);
 yield 'A preparar meta e checkpoints';
 // A low camera cannot see the gap over the raised launch lip. Warn the player.
 const warning=new THREE.Group();warning.position.set(valleyCenterX-63,32,valleyBridgeZ+12);warning.rotation.y=-Math.PI/2;group.add(warning);
 const warningBoard=new THREE.Mesh(new THREE.BoxGeometry(4.2,1.1,.22),new THREE.MeshStandardMaterial({color:'#26332f',roughness:.86}));warning.add(warningBoard);
 const warningPost=new THREE.Mesh(new THREE.BoxGeometry(.20,2.4,.20),new THREE.MeshStandardMaterial({color:'#757d73',roughness:.8}));warningPost.position.y=-1.42;warning.add(warningPost);
 const warningLabel=blockLabel('SALTO 24 M',.083);warningLabel.position.z=.12;warning.add(warningLabel);batchModel(warning);
 const finish=valleyPointAt(18);
 const gantry=new THREE.Group();gantry.position.set(finish.x,valleyHeightAt(finish.x,finish.z),finish.z);gantry.rotation.y=Math.atan2(-finish.dx,-finish.dz);group.add(gantry);
 const dark=new THREE.MeshStandardMaterial({color:'#3b4644',roughness:.8});
 const box=(parent:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,material:THREE.Material)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
 for(const side of [-1,1])box(gantry,.42,6,.5,side*10.4,3,0,dark);
 box(gantry,21.5,1.2,.6,0,6,0,dark);const label=blockLabel('VALE DOURADO',.18);label.position.set(0,6,.32);gantry.add(label);batchModel(gantry);
 const gateMaterials=valleyGates.map(gate=>{
  const g=new THREE.Group();g.position.set(gate.x,valleyHeightAt(gate.x,gate.z),gate.z);g.rotation.y=Math.atan2(gate.dx,gate.dz);group.add(g);
  const material=new THREE.MeshStandardMaterial({color:'#5c6262',roughness:.78,emissive:'#000'});
  for(const side of [-1,1]){box(g,.28,3.9,.26,side*9.65,1.95,0,material);box(g,.70,.35,.55,side*9.65,3.8,0,material);}
  batchModel(g);return material;
 });
 const halos=[-1,1].map(()=>{const halo=glowSprite(textures,RallyLook.amber,1.6,1.6,.55);setGlowActive(halo,false,textures);group.add(halo);return halo;});
 const sectors=yield* sectorizeScenerySteps(group,mesh=>mesh.userData.treeLOD!==undefined?(mobile?undefined:128):mesh.name==='Rochas da encosta'||mesh.name==='Folhas caídas de outono'||mesh.name==='Postes das guardas'?(mobile?320:128):undefined);
 group.updateMatrixWorld(true);
 if(mobile)group.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Group){o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false;}});
 let prev=-1;
 return {group,surfaceMaps,updateLandscape,advanceWater,refresh:sectors.refresh,update(passed:number){
  if(prev===passed)return;prev=passed;const current=passed%valleyGates.length,finished=passed>=valleyCourse.laps*valleyGates.length;
  gateMaterials.forEach((m,i)=>{m.color.set(!finished&&i===current?RallyLook.amber:'#5c6262');m.emissive.set(!finished&&i===current?RallyLook.amber:'#000');m.emissiveIntensity=!finished&&i===current?1.7:0;});
  const gate=valleyGates[current];halos.forEach((h,i)=>{setGlowActive(h,!finished,textures);const side=i===0?-1:1;h.position.set(gate.x+gate.nx*9.65*side,valleyHeightAt(gate.x,gate.z)+3.8,gate.z+gate.nz*9.65*side);});
 }};
}
