
import * as THREE from 'three';
import { cityCourse,cityLength,cityGates,cityJumps,cityRoadSamples,cityPointAt,cityHeightAt,cityHalfRoad,cityTileSize,cityTerrains,cityStreetX,cityStreetZ,citySidewalks,cityCurves,cityBounds,cityBuildings,cityBarriers,cityIntersections,citySigns,cityStreetLamps,cityLightSources } from './city-course';
import { createCityLightingSteps } from './city-lighting';
import { finishLoading } from './loading-steps';
import { createCityLightPool } from './city-light-pool';
import { createCityRain } from './city-rain';
import { createCitySurfaceMaps,prepareCitySurfaceTextures,type CityTextureKind } from './city-surface-textures';
import { addCityStreetSteps } from './city-street-decor';
import { cityPavementHeight,cityTerraceLights } from './city-streets';
import { PaintedMesh,seededRandom } from './visual-theme';
import { createInstancedBatch,type StaticInstance } from './gpu-instancing';
import type { ProceduralTextures } from './procedural-textures';
import { emissiveMaterial,glowSprite,setGlowActive } from './emissive';
import { blockLabel } from './block-label';
import { batchModel } from './trail-models';
import { sectorizeScenerySteps } from './spatial-culling';
import { createMobileCityBatches } from './mobile-city-batches';
import { collectOcclusionCandidates,createOcclusionCulling } from './occlusion-culling';
import { bakedMesh,bakedParts } from './prebaked-geometry';

type P=[number,number,number];
export function createCityScene(textures:ProceduralTextures,instanced:boolean,mobile=false){return finishLoading(createCitySceneSteps(textures,instanced,mobile));}
export function* createCitySceneSteps(textures:ProceduralTextures,instanced:boolean,mobile=false){
  const group=new THREE.Group();group.name=cityCourse.name;group.visible=false;
  const lighting=yield* createCityLightingSteps();
  const useAtlas=!!textures.getSurfaceAtlas();yield* prepareCitySurfaceTextures(useAtlas);
  const surfaceMaps=createCitySurfaceMaps(useAtlas);
  yield 'A construir ruas';
  function surface(geometry:THREE.BufferGeometry,material:THREE.MeshStandardMaterial,name:string,kind:CityTextureKind){
    const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.receiveShadow=true;mesh.userData.citySector=true;
    surfaceMaps.apply(mesh,kind);lighting.apply(mesh);group.add(mesh);return mesh;
  }
  const base=new THREE.PlaneGeometry(cityBounds.maxX-cityBounds.minX+120,cityBounds.maxZ-cityBounds.minZ+120,1,1);
  base.rotateX(-Math.PI/2);base.translate((cityBounds.maxX+cityBounds.minX)/2,-.02,(cityBounds.maxZ+cityBounds.minZ)/2);
  surface(base,new THREE.MeshStandardMaterial({color:'#32383f',roughness:.98}),'Cidade / base','plaster');
  // Full street grid, not a racetrack floating on a city image.
  const cube=new THREE.BoxGeometry(1,1,1);
  const streets=bakedParts('city','streets',mobile,()=>{
  const grid=new PaintedMesh(),sidewalks=new PaintedMesh(),curbs=new PaintedMesh(),paint=new PaintedMesh();
  const roadW=cityHalfRoad*2+1.6;
  for(const x of cityStreetX)grid.primitive(cube,[x,-.035,0],[roadW,.09,cityBounds.maxZ-cityBounds.minZ],'#39454e');
  for(const z of cityStreetZ)grid.primitive(cube,[(cityBounds.minX+cityBounds.maxX)/2,-.034,z],[cityBounds.maxX-cityBounds.minX,.09,roadW],'#39454e');
  const gridMesh=grid.mesh('Rede de ruas');
  const minX=cityStreetX[0],maxX=cityStreetX.at(-1)!,minZ=cityStreetZ[0],maxZ=cityStreetZ.at(-1)!;
  // Wider continuous pavement meets the real inner curve, without any road
  // surface being covered by a rectangular sidewalk or an invisible corner.
  citySidewalks.forEach((poly,index)=>{
    const points=poly.map(p=>new THREE.Vector2(p.x,p.z));
    const top=(i:number):P=>[poly[i].x,cityPavementHeight,poly[i].z];
    for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(points,[]))
      sidewalks.triangle(top(a),top(c),top(b),index%3===0?'#737982':'#6b717b');
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],pa:P=[a.x,.012,a.z],pb:P=[b.x,.012,b.z],ta=top(i),tb=top((i+1)%poly.length);
      curbs.triangle(pa,pb,ta,'#b4b1a7');curbs.triangle(pb,tb,ta,'#b4b1a7');
      // Thin granite curb strip just inside the polygon. Direction follows
      // the polygon winding; even the rounded curves keep an unbroken edge.
      const len=Math.hypot(b.x-a.x,b.z-a.z);if(len<.001)continue;
      const nx=-(b.z-a.z)/len,nz=(b.x-a.x)/len;
      const c:P=[a.x+nx*.23,cityPavementHeight+.006,a.z+nz*.23],d:P=[b.x+nx*.23,cityPavementHeight+.006,b.z+nz*.23];
      const aa:P=[a.x,cityPavementHeight+.006,a.z],bb:P=[b.x,cityPavementHeight+.006,b.z];
      curbs.triangle(aa,c,bb,'#aaa9a1');curbs.triangle(c,d,bb,'#aaa9a1');
    }
  });
  const sidewalk=sidewalks.mesh('Passeios e quarteirões');
  const curb=curbs.mesh('Lancis de granito');
  // Lane dashes and crosswalks on cross streets; the raised race ribbon covers them.
  for(const x of cityStreetX){
    for(let z=minZ+18;z<maxZ-16;z+=9){
      if(cityStreetZ.some(k=>Math.abs(k-z)<17))continue;
      paint.primitive(cube,[x,.026,z],[.12,.008,3.8],'#aaaeb7');
    }
    for(const z of cityStreetZ)for(const d of [-1,1])for(let i=-4;i<=4;i++)paint.primitive(cube,[x+i*1.65,.027,z+d*12],[.78,.008,2.1],'#bfc4cb');
  }
  for(const z of cityStreetZ){
    for(let x=minX+18;x<maxX-16;x+=9){
      if(cityStreetX.some(k=>Math.abs(k-x)<17))continue;
      paint.primitive(cube,[x,.029,z],[3.8,.008,.12],'#aaaeb7');
    }
    for(const x of cityStreetX)for(const d of [-1,1])for(let i=-4;i<=4;i++)paint.primitive(cube,[x+d*12,.030,z+i*1.65],[2.1,.008,.78],'#bfc4cb');
  }
  const roadPaint=paint.mesh('Marcas e passadeiras das ruas');
  const records=[gridMesh,sidewalk,curb,roadPaint];for(const m of records)m.material.dispose();
  return {grid:[gridMesh.geometry],sidewalk:[sidewalk.geometry],curb:[curb.geometry],paint:[roadPaint.geometry]};
  });
  yield 'A preparar passeios';
  const painted=(roughness=1)=>new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness,side:THREE.DoubleSide});
  surface(streets.grid[0],painted(.60),'Rede de ruas','wetAsphalt');
  surface(streets.sidewalk[0],painted(),'Passeios e quarteirões','paving');
  surface(streets.curb[0],painted(),'Lancis de granito','granite');
  surface(streets.paint[0],painted(),'Marcas e passadeiras das ruas','roadPaint');
  // Heightfield triangles under the ramps match Cannon exactly.
  yield 'A construir rampas';
  const groundGeo=bakedMesh('city','ramps',mobile,()=>{
  const groundPositions:number[]=[],groundIndices:number[]=[];
  for(const tile of cityTerrains){
    const base=groundPositions.length/3;
    for(let x=0;x<=cityTileSize;x++)for(let z=0;z<=cityTileSize;z++){
      groundPositions.push(tile.x+x,tile.heights[x][z]+.005,tile.z-z);
      if(x<cityTileSize&&z<cityTileSize){const a=base+x*(cityTileSize+1)+z,b=a+cityTileSize+1;groundIndices.push(a,b,a+1,b,b+1,a+1);}
    }
  }
  const groundGeo=new THREE.BufferGeometry();groundGeo.setAttribute('position',new THREE.Float32BufferAttribute(groundPositions,3));groundGeo.setIndex(groundIndices);groundGeo.computeVertexNormals();return groundGeo;
  });
  surface(groundGeo,new THREE.MeshStandardMaterial({color:'#3c4651',roughness:.76,side:THREE.DoubleSide}),'Rampas urbanas','wetAsphalt');
  function ribbon(name:string,lo:number,hi:number,lift:number,cols:number,mat:THREE.MeshStandardMaterial,kind:CityTextureKind='wetAsphalt'){
    const geo=bakedMesh('city',name,mobile,()=>{
    const verts:number[]=[],indices:number[]=[];
    for(let i=0;i<=cityRoadSamples.length;i++){
      const p=cityRoadSamples[i%cityRoadSamples.length];
      for(let j=0;j<=cols;j++){
        const l=lo+(hi-lo)*j/cols,x=p.x+p.nx*l,z=p.z+p.nz*l;
        verts.push(x,cityHeightAt(x,z)+lift,z);
        if(i<cityRoadSamples.length&&j<cols){const a=i*(cols+1)+j,b=a+cols+1;indices.push(a,a+1,b,a+1,b+1,b);}
      }
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setIndex(indices);geo.computeVertexNormals();return geo;
    });
    return surface(geo,mat,name,kind);
  }
  // Moderately glossy asphalt catches real street lights and headlights.
  yield 'A preparar pista';
  ribbon('Pista Cidade Néon',-cityHalfRoad,cityHalfRoad,.043,18,new THREE.MeshStandardMaterial({color:'#535d69',roughness:.49,metalness:.12,side:THREE.DoubleSide}));
  ribbon('Limite esquerda',-9,-8.81,.061,1,new THREE.MeshStandardMaterial({color:'#cfb65f',roughness:.87,side:THREE.DoubleSide}),'roadPaint');
  ribbon('Limite direita',8.81,9,.061,1,new THREE.MeshStandardMaterial({color:'#cfb65f',roughness:.87,side:THREE.DoubleSide}),'roadPaint');
  const trackPaint=new PaintedMesh();
  function quad(d:number,lo:number,hi:number,depth:number,colour:string){
    const a=cityPointAt(d),b=cityPointAt(d+depth);
    const p=(s:typeof a,l:number):P=>{const x=s.x+s.nx*l,z=s.z+s.nz*l;return [x,cityHeightAt(x,z)+.073,z];};
    trackPaint.triangle(p(a,lo),p(a,hi),p(b,lo),colour);trackPaint.triangle(p(a,hi),p(b,hi),p(b,lo),colour);
  }
  for(let d=0;d<cityLength;d+=8)quad(d,-.085,.085,3.0,'#c7cace');
  for(const f of cityJumps)for(let i=0;i<3;i++)quad(f.distance-10+i*3,-8.5,8.5,.65,'#efbf48');
  for(const j of cityIntersections.filter(j=>!j.turn)){
    const index=cityRoadSamples.reduce((best,p,i)=>Math.hypot(p.x-j.x,p.z-j.z)<Math.hypot(cityRoadSamples[best].x-j.x,cityRoadSamples[best].z-j.z)?i:best,0);
    const d=index*cityLength/cityRoadSamples.length;
    if(cityHeightAt(j.x,j.z)<.06)for(let i=-4;i<=4;i++)quad(d-10,i*1.65-.38,i*1.65+.38,2.4,'#c3cad3');
  }
  for(let row=0;row<3;row++)for(let col=0;col<18;col++)quad(18+row*.65,-9+col,-8+col,.65,(row+col)%2?'#242a34':'#e2e8ed');
  // Painted directional arrows, spaced along all eight curves.
  for(const gate of cityGates){
    const d=gate.distance-18;quad(d,-.45,.45,4,'#55cee5');
    const a=cityPointAt(d+5),b=cityPointAt(d+2.7),p=(q:typeof a,l:number):P=>{const x=q.x+q.nx*l,z=q.z+q.nz*l;return [x,cityHeightAt(x,z)+.077,z];};
    trackPaint.triangle(p(a,0),p(b,-2),p(b,2),'#55cee5');
  }
  for(const curve of cityCurves){
    for(const d of [curve.start-24,curve.start+curve.length*.20,curve.start+curve.length*.65]){
      const a=cityPointAt(d+4),b=cityPointAt(d),p=(q:typeof a,l:number):P=>{const x=q.x+q.nx*l,z=q.z+q.nz*l;return [x,cityHeightAt(x,z)+.078,z];};
      trackPaint.triangle(p(a,0),p(b,-1.8),p(b,1.8),'#f2c857');
    }
  }
  const marks=trackPaint.mesh('Setas, saltos, passadeiras e meta');surface(marks.geometry,marks.material as THREE.MeshStandardMaterial,marks.name,'roadPaint');

  const batches:Record<string,StaticInstance[]>={walls:[],wallsBrick:[],wallsStone:[],wallsPanels:[],wallsPlaster:[],trim:[],darkWindow:[],warmWindow:[],coolWindow:[],shopGlass:[],shopWarm:[],shopDark:[],metal:[],warmLamp:[],coolLamp:[],redLamp:[],greenLamp:[],barriers:[],furniture:[]};
  function item(kind:keyof typeof batches,x:number,y:number,z:number,w:number,h:number,d:number,color:string,yaw=0){
    batches[kind].push({position:[x,y,z],scale:[w,h,d],yaw,color});
  }
  function face(b:typeof cityBuildings[number],axis:number,s:number,u:number,y:number,w:number,h:number,d:number,kind:keyof typeof batches,color:string,offset=.06){
    const x=b.x+(axis===0?s*(b.width/2+offset):u),z=b.z+(axis===1?s*(b.depth/2+offset):u);
    item(kind,x,y,z,w,h,d,color,axis===0?Math.PI/2:0);
  }
  for(const b of cityBuildings){
    yield 'A construir edifícios';
    const random=seededRandom(b.seed);
    const wallKind=['wallsBrick','wallsStone','wallsPanels','wallsPlaster'][b.style];
    const palette=['#987363','#96928b','#728499','#8a9297'];
    const tint=new THREE.Color(palette[b.style]).lerp(new THREE.Color(b.colour),.30);
    item(wallKind,b.x,b.height/2,b.z,b.width,b.height,b.depth,'#'+tint.getHexString());
    item('trim',b.x,b.height+.34,b.z,b.width+.65,.68,b.depth+.65,'#303a48');
    item('walls',b.x+2,b.height+1.9,b.z-2,Math.max(5,b.width*.25),3.1,Math.max(5,b.depth*.25),'#4c5868');
    // Different cornices, vertical piers and floor spacing vary architectural silhouette.
    for(const axis of [0,1])for(const s of [-1,1]){
      const width=axis===0?b.depth:b.width,spacing=b.style===2?5.8:b.style===1?4.7:5.2;
      const cols=Math.floor((width-4)/spacing),floors=Math.floor((b.height-6)/3.6);
      const nearer=axis===0?(b.x-cityStreetX[0])%140<70?-1:1:(b.z-cityStreetZ[0])%140<70?-1:1;
      const streetFace=s===nearer;
      for(let c=0;c<cols;c++){
        const x=(c-(cols-1)/2)*spacing;
        const shopKind=streetFace?(c%4===0?'shopWarm':c%4===3?'shopDark':'shopGlass'):'shopDark';
        face(b,axis,s,x,2.0,spacing*.81,3.50,.14,'darkWindow','#15212b',.07);
        face(b,axis,s,x,2.0,spacing*.72,3.20,.12,shopKind,shopKind==='shopWarm'?'#9b7955':shopKind==='shopDark'?'#283c4a':'#51667d',.16);
        face(b,axis,s,x,2.0,.085,3.22,.21,'trim','#263944',.22);
        face(b,axis,s,x,3.9,spacing*.80,.30,.65,'trim',c%4===0?'#8a4c52':c%4===1?'#435c83':c%4===2?'#47706e':'#545c68',.37);
        for(let f=0;f<floors;f++){
          if(!streetFace&&(f%2!==0||c%2!==0))continue;
          const y=6.4+f*3.6,ww=spacing*(b.style===2?.73:.62),hh=b.style===2?2.45:1.9,r=random();
          face(b,axis,s,x,y,ww+.16,hh+.14,.12,'darkWindow','#121e2c',.06);
          if(r>.36)face(b,axis,s,x,y,ww-.15,hh-.16,.045,r>.72?'warmWindow':'coolWindow',r>.72?'#e7d2a2':'#7798bc',.15);
        }
      }
      for(let f=0;f<Math.floor(b.height/7.2);f++)face(b,axis,s,0,4.2+f*7.2,width+.15,.15,.18,'trim','#46515e',.07);
      for(const u of [-width*.44,width*.44])face(b,axis,s,u,b.height/2,.27,b.height,.24,'trim','#586574',.13);
      if(b.style===2)for(let k=-2;k<=2;k++)face(b,axis,s,k*width/5,b.height/2,.22,b.height,.25,'trim','#738493',.20);
    }
  }
  // Low-poly skyline behind the detailed blocks. Its forms never affect the track.
  const skylineRandom=seededRandom(511);
  for(let side=0;side<4;side++)for(let i=0;i<12;i++){
    const x=side<2?cityBounds.minX+(i/11)*(cityBounds.maxX-cityBounds.minX):side===2?cityBounds.minX-85:cityBounds.maxX+85;
    const z=side<2?(side===0?cityBounds.minZ-84:cityBounds.maxZ+84):cityBounds.minZ+(i/11)*(cityBounds.maxZ-cityBounds.minZ);
    const h=35+skylineRandom()*80;
    item('walls',x,h/2,z,39+skylineRandom()*21,h,40+skylineRandom()*18,'#394252');
    item('trim',x,h+.35,z,30,.7,25,'#232c3a');
  }
  // Streetlights, bent lamp arms, traffic signals, bins and bollards.
  for(const l of cityStreetLamps){
    yield 'A preparar iluminação das ruas';
    const gx=cityStreetX.reduce((a,b)=>Math.abs(a-l.x)<Math.abs(b-l.x)?a:b),gz=cityStreetZ.reduce((a,b)=>Math.abs(a-l.z)<Math.abs(b-l.z)?a:b);
    const axis=Math.abs(l.x-gx)<Math.abs(l.z-gz)?0:1,s=axis===0?Math.sign(l.x-gx):Math.sign(l.z-gz);
    const px=l.x+(axis===0?s*2.15:0),pz=l.z+(axis===1?s*2.15:0),y=cityHeightAt(px,pz);
    item('metal',px,y+3.45,pz,.16,6.9,.16,'#414d59');
    item('metal',(px+l.x)/2,6.9,(pz+l.z)/2,axis===0?2.35:.15,.14,axis===1?2.35:.15,'#566370');
    item('trim',l.x,7.02,l.z,.75,.22,.52,'#283748');
    item(l.strength>120?'warmLamp':'coolLamp',l.x,6.87,l.z,.57,.10,.39,'#ffffff');
    // Detailed bins, planters and café terraces are supplied by city-street-decor.
  }
  // Full three-lens signals stand at approaches, clear of the smoothed curves.
  for(const b of cityBarriers){
    item('barriers',b.x,b.y,b.z,.44,.96,b.length,'#384657',b.yaw);
    for(let i=-2;i<=2;i++){
      const d=i*1.15,dx=Math.sin(b.yaw)*d,dz=Math.cos(b.yaw)*d;
      item('warmLamp',b.x+dx,b.y+.24,b.z+dz,.47,.12,.58,'#ecd976',b.yaw);
    }
  }
  function* emitBatch(name:string,items:StaticInstance[],materialType:CityTextureKind|null,emission?:string,intensity=0){
    if(!items.length)return;
    yield 'A agrupar edifícios e mobiliário';
    const isWindow=['Caixilharia escura','Janelas quentes','Janelas frias','Lojas','Lojas quentes','Lojas fechadas'].includes(name);
    const geometry=isWindow?new THREE.PlaneGeometry(1,1):new THREE.BoxGeometry(1,1,1);
    let mesh:THREE.Mesh;
    if(instanced)mesh=createInstancedBatch(name,geometry,items,materialType==='steel'?.52:.83);
    else {const b=new PaintedMesh();items.forEach(i=>b.primitive(geometry,i.position,i.scale,i.color,i.yaw));geometry.dispose();mesh=b.mesh(name);}
    const mat=mesh.material as THREE.MeshStandardMaterial;
    if(emission){mat.emissive.set(emission);mat.emissiveIntensity=intensity;mat.roughness=.32;mesh.userData.cityLuminous=true;}
    if(materialType)surfaceMaps.apply(mesh,materialType);
    mesh.castShadow=false;mesh.receiveShadow=true;mesh.userData.citySector=true;mesh.userData.cityScenery=!name.startsWith('Edifícios');
    group.add(mesh);
  }
  yield* emitBatch('Edifícios distantes e coberturas',batches.walls,'plaster');
  yield* emitBatch('Edifícios de tijolo',batches.wallsBrick,'brick');yield* emitBatch('Edifícios de pedra',batches.wallsStone,'stone');
  yield* emitBatch('Edifícios de painéis modernos',batches.wallsPanels,'panels');yield* emitBatch('Edifícios de reboco',batches.wallsPlaster,'plaster');
  yield* emitBatch('Cornijas e balcões',batches.trim,'granite');
  yield* emitBatch('Caixilharia escura',batches.darkWindow,null);yield* emitBatch('Janelas quentes',batches.warmWindow,null,'#ffc980',.77);
  yield* emitBatch('Janelas frias',batches.coolWindow,null,'#8dcfff',.62);yield* emitBatch('Lojas',batches.shopGlass,null,'#7aa7d9',.21);yield* emitBatch('Lojas quentes',batches.shopWarm,null,'#ffc386',.37);yield* emitBatch('Lojas fechadas',batches.shopDark,null,'#456682',.065);
  yield* emitBatch('Postes metálicos',batches.metal,'steel');yield* emitBatch('Candeeiros quentes',batches.warmLamp,null,'#ffc36d',1.8);
  yield* emitBatch('Candeeiros frios',batches.coolLamp,null,'#b4e7ff',1.7);yield* emitBatch('Semáforos vermelhos',batches.redLamp,null,'#fb5146',1.0);
  yield* emitBatch('Semáforos verdes',batches.greenLamp,null,'#31edb0',.85);yield* emitBatch('Barreiras de cruzamentos',batches.barriers,'granite');
  yield* emitBatch('Mobiliário urbano',batches.furniture,'steel');
  const neonMaterials=new Map<string,THREE.MeshStandardMaterial>();
  function neon(color:string){if(!neonMaterials.has(color))neonMaterials.set(color,emissiveMaterial(color,2.65));return neonMaterials.get(color)!;}
  const signBack=new THREE.MeshStandardMaterial({color:'#141c28',metalness:.25,roughness:.58});
  function box(parent:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  const signCells=new Map<string,THREE.Group>();
  const labelMaterials=new Map<string,THREE.MeshStandardMaterial>();
  function placeLabel(label:THREE.Mesh,color:string){
    const original=label.material as THREE.MeshStandardMaterial;
    original.color.set(color);original.emissive.set(color);original.emissiveIntensity=2.4;
    if(mobile){
      const existing=labelMaterials.get(color);
      if(existing){label.material=existing;original.dispose();}else labelMaterials.set(color,original);
    }
  }
  for(const s of citySigns){
    yield 'A preparar letreiros néon';
    const sign=new THREE.Group();sign.position.set(s.x,s.y,s.z);sign.rotation.y=s.yaw;
    if(mobile){const id=Math.floor(s.x/210)+':'+Math.floor(s.z/210);let cell=signCells.get(id);if(!cell){cell=new THREE.Group();cell.name='Mobile neon / '+id;signCells.set(id,cell);group.add(cell);}cell.add(sign);}
    else group.add(sign);
    const width=s.blade?Math.max(3.0,s.text.length*.62):Math.max(5.2,s.text.length*.99);
    box(sign,width,1.65,.32,0,0,0,signBack);
    const glow=neon(s.color);
    for(const y of [-.79,.79])box(sign,width,.055,.08,0,y,.19,glow);
    for(const x of [-width/2+.03,width/2-.03])box(sign,.055,1.55,.08,x,0,.19,glow);
    const label=blockLabel(s.text,s.blade?.096:.158);label.position.z=.19;
    placeLabel(label,s.color);sign.add(label);
    if(s.blade){
      for(const y of [-.79,.79])box(sign,width,.055,.08,0,y,-.19,glow);
      const backLabel=blockLabel(s.text,.096);backLabel.position.z=-.19;backLabel.rotation.y=Math.PI;
      placeLabel(backLabel,s.color);sign.add(backLabel);
    }
    if(!mobile){batchModel(sign,true);sign.traverse(o=>{if(o instanceof THREE.Mesh)o.castShadow=false;});}
  }
  for(const [id,cell] of signCells){
    yield 'A preparar letreiros néon';
    batchModel(cell,true);cell.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=false;o.userData.cityScenery=true;o.userData.spatialSector=id;}});
  }
  // Finish gantry spans the start street. It is safely clear of the common chassis.
  const finish=cityPointAt(18),gantry=new THREE.Group();gantry.position.set(finish.x,0,finish.z);gantry.rotation.y=Math.atan2(-finish.dx,-finish.dz);group.add(gantry);
  for(const s of [-1,1]){box(gantry,.42,6.4,.5,s*9.65,3.2,0,signBack);box(gantry,.13,5.9,.07,s*9.65,3.1,.28,neon('#32d7ff'));}
  box(gantry,20,1.35,.55,0,6.55,0,signBack);
  box(gantry,19.5,.065,.08,0,7.14,.33,neon('#ff42b0'));
  const label=blockLabel('CIDADE NEON',.19);label.position.set(0,6.55,.33);
  (label.material as THREE.MeshStandardMaterial).emissive.set('#6ee6ff');(label.material as THREE.MeshStandardMaterial).emissiveIntensity=2.5;gantry.add(label);
  batchModel(gantry,true);gantry.traverse(o=>{if(o instanceof THREE.Mesh)o.castShadow=false;});

  const gates=cityGates.map(gate=>{
    const g=new THREE.Group();g.position.set(gate.x,cityHeightAt(gate.x,gate.z),gate.z);g.rotation.y=Math.atan2(gate.dx,gate.dz);group.add(g);
    const material=new THREE.MeshStandardMaterial({color:'#405265',roughness:.75});
    for(const s of [-1,1]){box(g,.24,3.6,.24,s*9.2,1.8,0,material);box(g,.58,.30,.52,s*9.2,3.5,0,material);}
    batchModel(g,true);g.traverse(o=>{if(o instanceof THREE.Mesh)o.castShadow=false;});return material;
  });
  const halos=[-1,1].map(()=>{const h=glowSprite(textures,'#53e1ff',1.6,1.6,.55);setGlowActive(h,false,textures);group.add(h);return h;});
  let previous=-1;
  function update(passed:number){
    if(previous===passed)return;previous=passed;
    const index=passed%cityGates.length,finished=passed>=cityCourse.laps*cityGates.length;
    gates.forEach((m,i)=>{const active=!finished&&i===index;m.color.set(active?'#62e3ff':'#405265');m.emissive.set(active?'#31ceff':'#000');m.emissiveIntensity=active?2.2:0;});
    const gate=cityGates[index];halos.forEach((halo,i)=>{const s=i===0?-1:1;setGlowActive(halo,!finished,textures);halo.position.set(gate.x+gate.nx*9.2*s,cityHeightAt(gate.x,gate.z)+3.5,gate.z+gate.nz*9.2*s);});
  }
  // Independent per-camera sector bounds; only decorative batches can be occluded.
  const updateTrees=yield* addCityStreetSteps(group,textures,instanced,mobile);
  yield 'A organizar cidade';
  const updateMobile=mobile&&instanced?createMobileCityBatches(group):null;
  const updateLandscape:typeof updateTrees=(camera,reduced,tier)=>{updateTrees(camera,reduced,tier);updateMobile?.(camera);};
  const sectors=yield* sectorizeScenerySteps(group,mesh=>mesh.geometry.userData.terrainStream?.kind==='city-paint'||mesh.userData.mobileCompact?undefined:mesh.userData.treeLOD!==undefined?(mobile?210:128):mesh.userData.cityFurniture?(mobile?280:175):mesh.userData.citySector?(mobile?210:115):undefined);
  group.updateMatrixWorld(true);
  const occluders=cityBuildings.map(b=>{
    const component=new THREE.Box3(new THREE.Vector3(b.x-b.width/2,0,b.z-b.depth/2),new THREE.Vector3(b.x+b.width/2,b.height,b.z+b.depth/2));
    return {box:component.clone().expandByScalar(-.18),component,owner:group,physical:true};
  });
  const occlusion=createOcclusionCulling(occluders,collectOcclusionCandidates(group));
  // A bounded pool lights both the car and nearby objects; the baked atlas
  // covers more distant streetlights without hundreds of dynamic lights.
  const lamps=createCityLightPool(group,[...cityLightSources,...cityTerraceLights],mobile);
  const heads=(mobile?[-1]:[-1,1]).map(()=>{const l=new THREE.SpotLight('#d3eaff',155,48,.43,.65,2);group.add(l,l.target);return l;});
  function updateLights(position:THREE.Vector3,rotation:THREE.Quaternion,reduced:boolean,dt=1/60){
    lamps.update(position,reduced,dt);
    heads.forEach((l,i)=>{
      l.visible=!reduced||i===0;const side=i===0?-1:1;
      l.position.copy(new THREE.Vector3(side*.66,.45,-1.76).applyQuaternion(rotation).add(position));
      l.target.position.copy(new THREE.Vector3(side*2,-.8,-23).applyQuaternion(rotation).add(position));
    });
  }
  // Rain is a single dynamic shader batch, not part of the static scenery sectors.
  const rain=createCityRain(lighting.lightmap);group.add(rain.mesh);
  if(mobile){
    // Only the meshes/groups in this immutable city are frozen. Lights and
    // their targets, checkpoint halos and vehicle transforms remain dynamic.
    group.updateMatrixWorld(true);
    group.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Group){o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false;}});
  }
  cube.dispose();
  return {group,update,updateLights,updateLandscape,cityOcclusion:occlusion,refresh:sectors.refresh,lighting,rain,surfaceMaps};
}
