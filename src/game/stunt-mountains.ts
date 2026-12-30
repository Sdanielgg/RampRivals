import * as THREE from 'three';
import { clearOfStuntRoute } from './stunt-course';
import { stuntGroundGrid, stuntMeadowSurface } from './stunt-landscape';
import { displacementNoise, valueNoise } from './noise-displacement';
import { PaintedMesh, seededRandom } from './visual-theme';
import { createInstancedBatch, type StaticInstance } from './gpu-instancing';
import { createImpostorBatchSteps } from './tree-impostor';
import { finishLoading } from './loading-steps';
import { lodProfiles,type AdaptiveLodTier } from './adaptive-lod';
import { textureMesh, type ProceduralTextures } from './procedural-textures';
import { bakedMesh } from './prebaked-geometry';

type Peak = [x:number,z:number,radius:number,height:number];
const centerX=650;
export function createHorizonTreeGeometry(){
  const forest=new PaintedMesh(),cone=new THREE.ConeGeometry(1,1,7,1);
  forest.primitive(cone,[0,.36,0],[.22,.72,.22],'#48643a',0);
  forest.primitive(cone,[0,.66,0],[.17,.65,.17],'#59794a',.21);
  forest.primitive(cone,[0,.89,0],[.10,.42,.10],'#688151',.4);
  cone.dispose();
  const treeMesh=forest.mesh('Pinhal distante'),treeGeometry=treeMesh.geometry;treeMesh.material.dispose();
  return treeGeometry;
}
export const mountainLOD={high:[88,32],medium:[44,16],low:[22,8],near:185,mid:470} as const;

// A handful of rounded grassy hills surround the open valley; large peaks are only on the horizon.
export const stuntPeaks:Peak[]=[
  [306,-140,112,30],[310,185,101,25],[630,-363,116,34],
  [1010,10,122,37],[760,365,108,30],[650,0,105,24],
];

export const horizonPeaks:Peak[] = [];
const random=seededRandom(48124);
for(const [ring,count,radius,height] of [[830,8,186,215],[1250,8,250,290]]){
  for(let i=0;i<count;i++){
    const angle=(i+(ring===830?.2:.6))*Math.PI*2/count;
    const d=ring+(random()-.5)*95;
    horizonPeaks.push([centerX+Math.cos(angle)*d,Math.sin(angle)*d,radius*(.85+random()*.32),height*(.73+random()*.52)]);
  }
}

export function peakGeometry(peak:Peak,seed:number,tier:keyof Pick<typeof mountainLOD,'high'|'medium'|'low'>){
  const [x,z,r,h]=peak,[sectors,rings]=mountainLOD[tier];
  const hill=h<60;
  const positions:number[]=[],indices:number[]=[],colors:number[]=[];
  const base=new THREE.Color('#718356'),stone=new THREE.Color('#6e7875'),summit=new THREE.Color('#b6b9ad'),color=new THREE.Color();
  const rotation=valueNoise(x*.01,0,z*.01,seed)*Math.PI*2;
  const offsetX=r*(valueNoise(x*.01,1,z*.01,seed)-.5)*.44;
  const offsetZ=r*(valueNoise(x*.01,2,z*.01,seed)-.5)*.44;
  function vertex(t:number,angle:number){
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const outline=.80+.20*valueNoise(dx*2,0,dz*2,seed+7);
    const px=x+offsetX*(1-t)+dx*r*t*outline,pz=z+offsetZ*(1-t)+dz*r*t*outline;
    const envelope=Math.sin(Math.PI*t);
    const broad=displacementNoise(px*.017,0,pz*.017,seed);
    const fine=displacementNoise(px*.095,0,pz*.095,seed+31);
    const ridge=(Math.cos(angle*5+Math.sin(angle*3))+Math.cos(angle*9+rotation)*.45)/1.45;
    // Off-centre shoulders turn a single cone into a ridge with subsidiary summits.
    const shoulderAngle=angle-rotation-.8;
    const shoulder=Math.pow(Math.max(0,Math.cos(shoulderAngle)),9)*Math.exp(-(((t-.36)/.19)**2))*.34;
    const spur=Math.pow(Math.max(0,Math.cos(shoulderAngle+2.6)),7)*Math.exp(-(((t-.45)/.22)**2))*.22;
    const profile=hill?Math.cos(t*Math.PI*.5)**1.85+envelope*(broad*.13+fine*.035):Math.pow(1-t,1.05)+envelope*(broad*.35+ridge*.145+fine*.065+shoulder+spur);
    const y=-3+h*Math.max(0,profile);
    const elevation=Math.max(0,y/h);
    if(hill)color.copy(base).lerp(new THREE.Color('#a2a27a'),.26+broad*.25).multiplyScalar(1+fine*.08);
    else{
      color.copy(base).lerp(stone,THREE.MathUtils.smoothstep(elevation+broad*.2,.18,.55));
      color.lerp(summit,THREE.MathUtils.smoothstep(elevation,.61,.98)*.62).multiplyScalar(1+fine*.13+ridge*.05);
    }
    positions.push(px,y,pz);colors.push(color.r,color.g,color.b);
  }
  vertex(0,rotation);
  for(let ring=1;ring<=rings;ring++){
    for(let i=0;i<sectors;i++)vertex(ring/rings,rotation+i*Math.PI*2/sectors);
  }
  for(let i=0;i<sectors;i++){
    const j=(i+1)%sectors;indices.push(0,1+j,1+i);
    for(let ring=0;ring<rings-1;ring++){
      const a=1+ring*sectors+i,b=1+ring*sectors+j;
      indices.push(a,b,a+sectors,b,b+sectors,a+sectors);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
  return geo;
}

// Outer topography extends underneath the foreground mesh, preventing an exposed
// square world boundary. Flat near the foreground edge, gradually rising outside it.
function backgroundHeight(x:number,z:number){
  const edge=Math.max(Math.abs(x-centerX),Math.abs(z));
  const mask=THREE.MathUtils.smoothstep(edge,680,910);
  return -3.2+mask*(18+22*displacementNoise(x*.009,0,z*.009,810));
}
export function addStuntMountains(group:THREE.Group,textures:ProceduralTextures,instanced:boolean,mobile=false){return finishLoading(addStuntMountainSteps(group,textures,instanced,mobile));}
export function* addStuntMountainSteps(group:THREE.Group,textures:ProceduralTextures,instanced:boolean,mobile=false){
  const terrain=new THREE.Group();terrain.name='Cordilheiras da Rota dos Cumes';group.add(terrain);
  const backdrop=bakedMesh('stunt','backdrop',mobile,()=>{
  const backdrop=new THREE.PlaneGeometry(3400,3400,102,102);
  backdrop.rotateX(-Math.PI/2);backdrop.translate(centerX,0,0);
  const positions=backdrop.getAttribute('position'),colors:number[]=[];
  const green=new THREE.Color('#78865e'),dry=new THREE.Color('#a19e79');
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i);positions.setY(i,backgroundHeight(x,z));
    const c=green.clone().lerp(dry,.46+displacementNoise(x*.021,0,z*.021,41)*.38);
    colors.push(c.r,c.g,c.b);
  }
  backdrop.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));backdrop.computeVertexNormals();return backdrop;
  });
  const floor=new THREE.Mesh(backdrop,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
  floor.name='Relevo exterior';textureMesh(floor,textures,'grass',22,'ground');terrain.add(floor);

  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96});
  const hillMaterial=material.clone();
  const entries:{peak:Peak,meshes:THREE.Mesh[],tier:number}[]=[];
  const close=stuntPeaks.filter(([x,z,r])=>clearOfStuntRoute(x,z,r+17));
  for(const [i,peak] of [...close,...horizonPeaks].entries()){
    yield 'A preparar montanhas';
    const near=i<close.length;
    const levels=near?(['high','medium','low'] as const):(['low'] as const);
    const meshes=levels.map(level=>{
      const mesh=new THREE.Mesh(bakedMesh('stunt','mountain-'+i+'-'+level,mobile,()=>peakGeometry(peak,131+i*29,level)),near?hillMaterial:material);
      mesh.name='Macico '+i+' '+level;
      mesh.userData.mountainLOD=level;mesh.userData.peak=i;
      // These purely scenic ranges extend beyond the small baked-light atlas.
      // Keep local baked lighting for roadside objects; no enormous dynamic shadow maps.
      mesh.visible=level==='low';mesh.receiveShadow=near;
      textureMesh(mesh,textures,near?'grass':'stone',near?8:18,'ground');terrain.add(mesh);return mesh;
    });
    if(near)entries.push({peak,meshes,tier:2});
  }

  // Cheap silhouettes, separate from the detailed roadside trees: dense distant
  // wooded foothills and scattered granite outcrops, no collision or shadow passes.
  const rng=seededRandom(5983),trees:StaticInstance[]=[],rocks:StaticInstance[]=[];
  const treeGeometry=createHorizonTreeGeometry();
  for(let i=0;i<3100&&trees.length<1050;i++){
    if(i%64===0)yield 'A preparar florestas distantes';
    const x=centerX+(rng()-.5)*1900,z=(rng()-.5)*1900;
    const d=Math.hypot(x-centerX,z);
    if(d<330||d>970||!clearOfStuntRoute(x,z,76))continue;
    if([...close,...horizonPeaks].some(m=>Math.hypot(x-m[0],z-m[1])<m[2]*.94))continue;
    if(displacementNoise(x*.018,0,z*.018,584)<-.05)continue;
    const withinGround=Math.max(Math.abs(x-centerX),Math.abs(z))<stuntGroundGrid.size/2;
    const y=withinGround?stuntMeadowSurface(x,z):backgroundHeight(x,z)-1.5,h=10+rng()*10;
    trees.push({position:[x,y-.5,z],scale:[h,h,h],yaw:rng()*6.28,color:'#819568'});
    if(i%4===0)rocks.push({position:[x+8,y,z+5],scale:[4+rng()*8,3+rng()*6,4+rng()*5],yaw:rng()*6.28,color:'#86918b'});
  }
  function distantBatch(name:string,geometry:THREE.BufferGeometry,items:StaticInstance[]){
    if(instanced){
      const mesh=createInstancedBatch(name,geometry,items,.97);mesh.material.vertexColors=!!geometry.getAttribute('color');mesh.receiveShadow=false;terrain.add(mesh);
    }else{
      const batch=new PaintedMesh();
      items.filter((_,i)=>i%2===0).forEach(item=>batch.primitive(geometry,item.position,item.scale,item.color,item.yaw));
      geometry.dispose();terrain.add(batch.mesh(name));
    }
  }
  let updateForest:((position:THREE.Vector3,reduced:boolean)=>void)|undefined;
  if(instanced&&trees.length){
    const near=createInstancedBatch('Bosques do horizonte',treeGeometry,trees,.97);
    near.material.vertexColors=true;near.receiveShadow=false;near.userData.treeLOD='low';terrain.add(near);
    const far=yield* createImpostorBatchSteps('Bosques do horizonte (impostor)','horizon-pine',[treeGeometry],trees);
    far.count=0;far.visible=false;terrain.add(far);
    const matrices=trees.map((_,i)=>{const m=new THREE.Matrix4();near.getMatrixAt(i,m);return m;});
    const colors=trees.map((_,i)=>{const c=new THREE.Color();near.getColorAt(i,c);return c;});
    const tier=new Uint8Array(trees.length).fill(1);
    const previous=new THREE.Vector3(Infinity,0,Infinity);let lastReduced=false,initial=true;
    function write(mesh:THREE.InstancedMesh,indices:number[]){
      mesh.count=indices.length;mesh.visible=indices.length>0;
      indices.forEach((source,i)=>{mesh.setMatrixAt(i,matrices[source]);mesh.setColorAt(i,colors[source]);});
      mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      if(indices.length){mesh.computeBoundingBox();mesh.computeBoundingSphere();}
    }
    updateForest=(position,reduced)=>{
      if(lastReduced===reduced&&previous.distanceToSquared(position)<36)return;
      previous.copy(position);lastReduced=reduced;
      let changed=initial;initial=false;const closeTrees:number[]=[],distantTrees:number[]=[];
      for(let i=0;i<trees.length;i++){
        const [x,,z]=trees[i].position;
        const distance=(reduced?220:320)+(tier[i]===1?16:-16);
        const next=(x-position.x)**2+(z-position.z)**2<distance**2?1:0;
        if(tier[i]!==next){changed=true;tier[i]=next;}
        (next?closeTrees:distantTrees).push(i);
      }
      if(changed){write(near,closeTrees);write(far,distantTrees);}
    };
  }else distantBatch('Bosques do horizonte',treeGeometry,trees);
  distantBatch('Rochedos distantes',new THREE.IcosahedronGeometry(1,0),rocks);
  let previousMountainQuality:AdaptiveLodTier=0;
  return {mountains:close,update(position:THREE.Vector3,reduced:boolean,quality:AdaptiveLodTier=0){
    updateForest?.(position,reduced);
    const qualityChanged=previousMountainQuality!==quality;previousMountainQuality=quality;
    for(const entry of entries){
      const [x,z,r]=entry.peak;
      const distance=Math.hypot(position.x-x,position.z-z)-r;
      const near=(reduced?mountainLOD.near*.55:mountainLOD.near)*lodProfiles[quality].mountainNear;
      const mid=(reduced?mountainLOD.mid*.7:mountainLOD.mid)*lodProfiles[quality].mountainMid;
      const next=distance<near+(qualityChanged?0:entry.tier===0?18:-18)?0:distance<mid+(qualityChanged?0:entry.tier<=1?25:-25)?1:2;
      if(next!==entry.tier){entry.tier=next;entry.meshes.forEach((mesh,i)=>mesh.visible=i===next);}
    }
  }};
}
