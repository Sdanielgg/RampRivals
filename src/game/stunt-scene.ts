import * as THREE from 'three';
import { stuntCourse, stuntFeatures, stuntGates, stuntHeightAt, stuntPointAt, stuntRails, stuntRoadSamples, stuntTerrains, stuntTileSize, clearOfStuntRoute } from './stunt-course';
import { PaintedMesh, RallyLook, seededRandom } from './visual-theme';
import { addDisplacedMountain } from './noise-displacement';
import { createInstancedBatch, type StaticInstance } from './gpu-instancing';
import { textureMesh, type ProceduralTextures } from './procedural-textures';
import { glowSprite, setGlowActive } from './emissive';
import { markBakedReceiver } from './baked-lighting';
import { blockLabel } from './block-label';
import { batchModel } from './trail-models';

export function createStuntScene(textures: ProceduralTextures, instanced: boolean) {
  const group = new THREE.Group(); group.name = stuntCourse.name; group.visible = false;
  const terrain = new THREE.Group(); terrain.name = 'Montes e rampas físicas'; group.add(terrain);
  // Dedicated ground tiles for the new world area. Tiny vertical separation keeps the
  // road above the terrain even with mobile depth buffers and low camera angles.
  const floorGeometry = new THREE.PlaneGeometry(1120, 1120, 56, 56);
  floorGeometry.rotateX(-Math.PI / 2); floorGeometry.translate(650, -.025, 0);
  const floorVertices = floorGeometry.getAttribute('position');
  const floorColors: number[] = [];
  const green = new THREE.Color('#738961'), ochre = new THREE.Color('#99986d');
  for(let i=0;i<floorVertices.count;i++){
    const x=floorVertices.getX(i),z=floorVertices.getZ(i);
    const color=green.clone().lerp(ochre,.5+.25*Math.sin(x*.036+z*.014)+.25*Math.cos(z*.039));
    floorColors.push(color.r,color.g,color.b);
  }
  floorGeometry.setAttribute('color',new THREE.Float32BufferAttribute(floorColors,3));
  const floor=new THREE.Mesh(floorGeometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:5}));
  floor.name='Terreno base dos Cumes';floor.renderOrder=-10;floor.receiveShadow=true;markBakedReceiver(floor);textureMesh(floor,textures,'grass',5.4,'ground');group.add(floor);
  const soil = new THREE.Color('#9c8862'), moss = new THREE.Color(RallyLook.ground);
  const vertexColour = new THREE.Color();
  // Exact heightfield mesh triangles, identical to the Cannon tile collision data.
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const tile of stuntTerrains) {
    const base = positions.length / 3;
    for (let x = 0; x <= stuntTileSize; x++) for (let z = 0; z <= stuntTileSize; z++) {
      const px = tile.x + x, pz = tile.z - z, height = tile.heights[x][z];
      positions.push(px, height + .003, pz);
      vertexColour.copy(moss).lerp(soil, Math.min(.7, height / 15));
      colors.push(vertexColour.r, vertexColour.g, vertexColour.b);
      if (x < stuntTileSize && z < stuntTileSize) {
        const a = base + x * (stuntTileSize + 1) + z, b = a + stuntTileSize + 1;
        indices.push(a,b,a+1,b,b+1,a+1);
      }
    }
  }
  const rampGeometry = new THREE.BufferGeometry(); rampGeometry.setIndex(indices);
  rampGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  rampGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); rampGeometry.computeVertexNormals();
  const hills = new THREE.Mesh(rampGeometry,new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1, side:THREE.DoubleSide }));
  hills.name='Terreno de salto'; hills.receiveShadow=true; markBakedReceiver(hills); textureMesh(hills,textures,'dirt',4,'ground'); terrain.add(hills);

  function ribbon(name: string, low: number, high: number, surface: 'asphalt'|'dirt'|'concrete', baseColor: string, lift: number, columns: number) {
    const verts: number[] = [], shades: number[] = [], tris: number[] = [];
    const color = new THREE.Color(baseColor);
    for(let i=0;i<=stuntRoadSamples.length;i++){
      const p=stuntRoadSamples[i%stuntRoadSamples.length];
      for(let j=0;j<=columns;j++){
        const lateral=low+(high-low)*j/columns;
        const x=p.x+p.nx*lateral,z=p.z+p.nz*lateral,y=stuntHeightAt(x,z)+lift;
        verts.push(x,y,z);
        vertexColour.copy(color).multiplyScalar(.96+.035*Math.sin(i*.113+j*.76));
        shades.push(vertexColour.r,vertexColour.g,vertexColour.b);
        if(i<stuntRoadSamples.length&&j<columns){const a=i*(columns+1)+j,b=a+columns+1;tris.push(a,a+1,b,a+1,b+1,b);}
      }
    }
    const geometry=new THREE.BufferGeometry(); geometry.setIndex(tris);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(shades,3)); geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,side:THREE.DoubleSide}));
    mesh.name=name; mesh.receiveShadow=true; markBakedReceiver(mesh); textureMesh(mesh,textures,surface,surface==='asphalt'?3.2:2.4,'ground'); group.add(mesh);
    return mesh;
  }
  ribbon('Berma exterior esquerda',-14,-10,'dirt','#b49a72',.029,4);
  ribbon('Berma exterior direita',10,14,'dirt','#b49a72',.029,4);
  ribbon('Pista dos Cumes',-10,10,'asphalt',RallyLook.asphalt,.045,10);
  ribbon('Linha branca esquerda',-10,-9.76,'concrete','#f0eadb',.061,1);
  ribbon('Linha branca direita',9.76,10,'concrete','#f0eadb',.061,1);

  const barriers: StaticInstance[] = stuntRails.map((r,i)=>({position:[r.x,stuntHeightAt(r.x,r.z)+.4,r.z],scale:[.4,.8,r.length],yaw:r.yaw,color:Math.floor(i/6)%2?RallyLook.ivory:RallyLook.rust}));
  function repeated(name:string,geometry:THREE.BufferGeometry,items:StaticInstance[],kind:'concrete'|'foliage'|'dirt'){
    let mesh: THREE.Mesh;
    if(instanced) mesh=createInstancedBatch(name,geometry,items,.94);
    else {const batch=new PaintedMesh();items.forEach(item=>batch.primitive(geometry,item.position,item.scale,item.color,item.yaw));geometry.dispose();mesh=batch.mesh(name);}
    mesh.castShadow=true;mesh.receiveShadow=true;textureMesh(mesh,textures,kind,kind==='concrete'?1.5:1.6);group.add(mesh);return mesh;
  }
  repeated('Barreiras da Rota dos Cumes',new THREE.BoxGeometry(1,1,1),barriers,'concrete');

  // Yellow stripes and chevrons on the run-ups telegraph the physical ramps.
  const warning=new PaintedMesh();
  function paintQuad(distance:number,from:number,to:number,depth:number,colour:string){
    const a=stuntPointAt(distance), b=stuntPointAt(distance+depth);
    const point=(p:typeof a,l:number):[number,number,number]=>{const x=p.x+p.nx*l,z=p.z+p.nz*l;return [x,stuntHeightAt(x,z)+.075,z];};
    const p0=point(a,from),p1=point(a,to),p2=point(b,from),p3=point(b,to);
    warning.triangle(p0,p1,p2,colour);warning.triangle(p1,p3,p2,colour);
  }
  for(const f of stuntFeatures) if(f.type==='jump'){
    for(let i=0;i<3;i++)paintQuad(f.distance-10+i*3,-9.6,9.6,.6,i%2?RallyLook.ivory:RallyLook.amber);
    for(let i=0;i<3;i++){paintQuad(f.distance+4+i*6,-9.6,-7.0,.8,RallyLook.amber);paintQuad(f.distance+4+i*6,7.0,9.6,.8,RallyLook.amber);}
  }
  for(let row=0;row<3;row++)for(let col=0;col<20;col++) paintQuad(18+row*.65,-10+col,-9+col,.65,(row+col)%2?RallyLook.steel:RallyLook.ivory);
  const markings=warning.mesh('Marcações de salto e partida'); markings.material.side=THREE.DoubleSide; markings.receiveShadow=true;markBakedReceiver(markings);group.add(markings);

  // The new map has its own silhouette and forestry; no scenery lies over the driving corridor.
  const mountains=new PaintedMesh();
  const mountainCenters=[[365,-180,50,37],[345,40,65,46],[365,265,50,31],[520,-312,54,34],[700,-320,68,46],
    [865,-300,47,38],[945,-170,59,42],[950,55,64,47],[927,290,50,35],[680,325,67,48],[475,325,48,35],
    [610,-65,56,29],[702,83,56,36]];
  mountainCenters.forEach(([x,z,r,h],i)=>{if(clearOfStuntRoute(x,z,r+17))addDisplacedMountain(mountains,x,z,r,h,131+i*29);});
  const mountainsMesh=mountains.mesh('Serra dos Cumes');mountainsMesh.castShadow=true;mountainsMesh.receiveShadow=true;textureMesh(mountainsMesh,textures,'stone',12);group.add(mountainsMesh);
  const random=seededRandom(9402), trunks:StaticInstance[]=[], crowns:StaticInstance[]=[];
  for(let i=0;i<1000&&trunks.length<185;i++){
    const x=385+random()*530,z=-282+random()*564;
    if(!clearOfStuntRoute(x,z,24)||mountainCenters.some(m=>Math.hypot(x-m[0],z-m[1])<m[2]))continue;
    const h=3.0+random()*4,yaw=random()*Math.PI;
    trunks.push({position:[x,h*.32,z],scale:[h*.04,h*.64,h*.04],yaw,color:'#635141'});
    for(let j=0;j<3;j++){const r=h*(.28-j*.055);crowns.push({position:[x,h*(.42+j*.18),z],scale:[r,h*.5,r],yaw,color:j===2?'#5c794c':'#385948'});}
  }
  repeated('Pinhal dos Cumes',new THREE.CylinderGeometry(.8,1,1,5),trunks,'foliage');
  repeated('Copas dos Cumes',new THREE.ConeGeometry(1,1,7),crowns,'foliage');

  // A branded gantry on flat ground; checkpoint side lights leave the jumps unobstructed.
  const finish=stuntPointAt(18);
  const gantry=new THREE.Group();gantry.position.set(finish.x,0,finish.z);gantry.rotation.y=Math.atan2(-finish.dx,-finish.dz);group.add(gantry);
  const dark=new THREE.MeshStandardMaterial({color:RallyLook.dark,roughness:.75});
  const box=(parent:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
  for(const side of [-1,1])box(gantry,.42,6,.5,side*11,3,0,dark);
  box(gantry,22.7,1.1,.5,0,6,0,dark);
  const label=blockLabel('ROTA DOS CUMES',.17);label.position.set(0,6,.29);gantry.add(label);batchModel(gantry);

  const gateMaterials=stuntGates.map((gate)=>{
    const g=new THREE.Group();g.position.set(gate.x,stuntHeightAt(gate.x,gate.z),gate.z);g.rotation.y=Math.atan2(gate.dx,gate.dz);group.add(g);
    const material=new THREE.MeshStandardMaterial({color:'#647071',roughness:.8,emissive:'#000'});
    for(const side of [-1,1]){box(g,.26,3.8,.26,side*10.4,1.9,0,material);box(g,.65,.35,.55,side*10.4,3.65,0,material);}
    batchModel(g);return material;
  });
  const halos=[-1,1].map(()=>{const halo=glowSprite(textures,RallyLook.amber,1.6,1.6,.55);setGlowActive(halo,false,textures);group.add(halo);return halo;});
  let previous=-1;
  return {group,update(passed:number){
    if(previous===passed)return;previous=passed;
    const current=passed%stuntGates.length,finished=passed>=stuntCourse.laps*stuntGates.length;
    gateMaterials.forEach((material,index)=>{material.color.set(!finished&&index===current?RallyLook.amber:'#647071');material.emissive.set(!finished&&index===current?RallyLook.amber:'#000');material.emissiveIntensity=!finished&&index===current?1.7:0;});
    const gate=stuntGates[current];halos.forEach((halo,i)=>{setGlowActive(halo,!finished,textures);const side=i===0?-1:1;halo.position.set(gate.x+gate.nx*10.4*side,stuntHeightAt(gate.x,gate.z)+3.65,gate.z+gate.nz*10.4*side);});
  }};
}
