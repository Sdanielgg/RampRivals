import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry } from './vehicle-detail';
import type { VehicleSpec } from './vehicles';
import { batchModel } from './trail-models';

type Point=[number,number,number];
type Materials=Record<'paint'|'dark'|'metal'|'glass'|'lamp'|'red'|'marker',THREE.MeshStandardMaterial>;

function builder(root:THREE.Group){
  function mesh(geo:THREE.BufferGeometry,mat:THREE.Material,p:Point=[0,0,0]){
    const object=new THREE.Mesh(geo,mat);object.position.set(...p);root.add(object);return object;
  }
  function box(size:Point,p:Point,mat:THREE.Material,r=.025){
    const [w,h,d]=size,b=Math.min(r,w*.23,h*.23,d*.23);
    const shape=new THREE.Shape();
    shape.moveTo(-w/2+b,-h/2+b);shape.lineTo(w/2-b,-h/2+b);shape.lineTo(w/2-b,h/2-b);shape.lineTo(-w/2+b,h/2-b);shape.closePath();
    const geo=new VehicleExtrudeGeometry(shape,{depth:d-b*2,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:4,steps:1});
    geo.translate(0,0,-d/2+b);return mesh(geo,mat,p);
  }
  function cylinder(a:Point,b:Point,r1:number,r2:number,mat:THREE.Material,n=48){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),v=end.clone().sub(start),mid=start.clone().lerp(end,.5);
    const object=mesh(new VehicleCylinderGeometry(r2,r1,v.length(),n,1),mat,[mid.x,mid.y,mid.z]);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return object;
  }
  function lathe(profile:number[][],p:Point,mat:THREE.Material,alongZ=false,n=64){
    const object=mesh(new VehicleLatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),n),mat,p);
    if(alongZ)object.rotation.x=Math.PI/2;return object;
  }
  function ring(radius:number,tube:number,p:Point,mat:THREE.Material,axis:'x'|'y'|'z'='z',n=48){
    const object=mesh(new VehicleTorusGeometry(radius,tube,12,n),mat,p);
    if(axis==='x')object.rotation.y=Math.PI/2;if(axis==='y')object.rotation.x=Math.PI/2;return object;
  }
  function sphere(p:Point,r:Point,mat:THREE.Material,n=24){
    const object=mesh(new VehicleSphereGeometry(1,n,Math.max(8,n/2)),mat,p);object.scale.set(...r);return object;
  }
  function pipe(points:Point[],r:number,mat:THREE.Material){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),32,r,12,false),mat);
  }
  return {mesh,box,cylinder,lathe,ring,sphere,pipe};
}

export const steamLampLayout={front:[.62,.49,-1.82],rear:[.62,.48,1.79]} as const;

/** A compact, Victorian-inspired tank locomotive. All parts are cosmetic:
 * the four sprung wheels and shared racing chassis stay unchanged. */
export function addSteamBody(body:THREE.Group,m:Materials){
  const {mesh,box,cylinder,lathe,ring,sphere,pipe}=builder(body);
  m.paint.roughness=.38;m.paint.metalness=.46;m.paint.flatShading=false;m.paint.normalScale.set(.50,.50);
  m.metal.color.set('#c0c6c7');m.metal.metalness=.88;m.metal.roughness=.31;m.metal.normalScale.set(.45,.45);
  m.dark.color.set('#23292b');m.dark.roughness=.53;m.dark.metalness=.53;m.dark.flatShading=false;
  const iron=new THREE.MeshStandardMaterial({name:'metal',color:'#32383b',metalness:.78,roughness:.43,normalScale:new THREE.Vector2(.45,.45)});
  const brass=new THREE.MeshStandardMaterial({name:'metal',color:'#cda460',metalness:.8,roughness:.30,normalScale:new THREE.Vector2(.30,.30)});
  const red=new THREE.MeshStandardMaterial({name:'paint',color:'#a92e28',metalness:.42,roughness:.43});
  const coal=new THREE.MeshStandardMaterial({name:'trim',color:'#181a1b',roughness:.94});
  // Double running boards, red buffer beams and polished buffers.
  box([1.66,.20,3.2],[0,.14,0],iron,.045);
  box([1.82,.095,3.30],[0,.31,0],m.dark);
  for(const z of [-1.59,1.61]){
    box([1.72,.29,.19],[0,.24,z],red,.035);
    for(const s of [-1,1]){
      cylinder([s*.62,.23,z],[s*.62,.23,z+Math.sign(z)*.19],.10,.10,iron,40);
      cylinder([s*.62,.23,z+Math.sign(z)*.18],[s*.62,.23,z+Math.sign(z)*.23],.15,.15,m.metal,48);
    }
    ring(.075,.021,[0,.15,z+Math.sign(z)*.13],brass);
  }
  // Front pilot, slanted ribs and edge beam, with nothing extending beyond the chassis.
  for(let i=0;i<11;i++){
    const x=(i-5)*.136;
    cylinder([x,.16,-1.64],[x*.86,-.10,-1.87],.022,.031,iron,12);
  }
  cylinder([-.75,-.10,-1.87],[.75,-.10,-1.87],.035,.035,red,24);
  // Round boiler, front smokebox, shaped circular door and brass bands.
  const y=.86;
  lathe([[0,-1.40],[.38,-1.40],[.43,-1.33],[.45,-1.25],[.45,.42],[.43,.49],[.36,.54],[0,.54]],[0,y,0],m.paint,true,96);
  lathe([[0,-1.52],[.32,-1.52],[.42,-1.48],[.46,-1.40],[.46,-.91],[.44,-.87],[0,-.87]],[0,y,0],iron,true,96);
  lathe([[0,-1.625],[.16,-1.62],[.32,-1.58],[.405,-1.53],[.405,-1.49],[0,-1.49]],[0,y,0],m.dark,true,80);
  ring(.407,.026,[0,y,-1.55],brass,'z',80);
  for(const z of [-.88,-.43,.12,.43])ring(.451,.021,[0,y,z],brass,'z',80);
  let rivets=0;
  for(let i=0;i<28;i++){
    const a=2*Math.PI*i/28;
    sphere([Math.cos(a)*.37,y+Math.sin(a)*.37,-1.573],[.017,.017,.013],brass,12);rivets++;
  }
  cylinder([-.12,y,-1.645],[.12,y,-1.645],.026,.026,brass,24);
  sphere([0,y,-1.647],[.062,.062,.025],brass);
  // Flared chimney with actual hollow bore and rolled rim.
  lathe([[.13,0],[.17,.035],[.15,.09],[.114,.14],[.113,.36],[.16,.43],[.18,.46],[.18,.485],[.133,.485],[.117,.43],[.083,.36],[.083,.11],[.099,.02],[.13,0]],
    [0,1.25,-1.17],iron,false,80);
  ring(.165,.021,[0,1.722,-1.17],brass,'y',64);
  // Steam dome and sand dome are rounded, turned metal rather than cubes.
  for(const [z,r,h] of [[-.40,.177,.27],[.18,.13,.20]]){
    lathe([[0,0],[r*.98,0],[r,.04],[r*.99,h*.35],[r*.85,h*.68],[r*.59,h*.88],[r*.30,h*.98],[0,h]],
      [0,1.27,z],brass,false,72);
  }
  // Compact side water tanks, pipes and grab irons.
  for(const s of [-1,1]){
    box([.29,.53,1.40],[s*.61,.70,-.31],m.paint,.065);
    box([.29,.045,1.42],[s*.61,.98,-.31],brass,.012);
    for(let i=0;i<12;i++){
      const z=-.94+i*.116;
      sphere([s*.756,.49,z],[.012,.016,.016],brass,12);
      sphere([s*.756,.91,z],[.012,.016,.016],brass,12);rivets+=2;
    }
    pipe([[s*.40,.65,-1.40],[s*.47,.65,-1.07],[s*.49,.85,-.83],[s*.49,1.02,-.77],[s*.49,1.05,.44]],.024,brass);
    // External steam cylinder and piston rods suggest a working locomotive
    // without joining the independently steering/sprung racing wheels.
    cylinder([s*.82,.10,-1.51],[s*.82,.10,-.89],.135,.135,iron,48);
    ring(.125,.021,[s*.82,.10,-1.52],m.metal);
    cylinder([s*.82,.10,-.86],[s*.82,.10,-.39],.035,.035,m.metal,32);
    box([.11,.12,.53],[s*.82,.10,-.27],brass,.025);
    cylinder([s*.81,.38,.55],[s*.81,.38,1.42],.031,.031,brass,24);
    for(const z of [.63,1.36])cylinder([s*.81,.38,z],[s*.75,.34,z],.022,.022,iron,16);
  }
  // Cab: separate pillars and window framing leave actual openings.
  box([1.48,.11,1.16],[0,.43,1.03],m.paint,.028);
  for(const s of [-1,1]){
    box([.105,.48,1.10],[s*.68,.69,1.04],m.paint,.04);
    box([.115,.58,.13],[s*.68,1.21,.54],m.paint,.025);
    box([.115,.58,.13],[s*.68,1.21,1.54],m.paint,.025);
    box([.11,.12,1.10],[s*.68,1.49,1.04],m.paint,.022);
    for(const z of [.64,1.45])cylinder([s*.739,.93,z],[s*.739,1.44,z],.019,.019,brass,18);
    cylinder([s*.739,.94,.64],[s*.739,.94,1.45],.017,.017,brass,18);
    cylinder([s*.739,1.43,.64],[s*.739,1.43,1.45],.017,.017,brass,18);
  }
  // Front and rear cab walls with large round openings cut into the geometry.
  for(const z of [.53,1.56]){
    const shape=new THREE.Shape();shape.moveTo(-.64,.92);shape.lineTo(.64,.92);shape.lineTo(.64,1.51);shape.lineTo(-.64,1.51);shape.closePath();
    for(const s of [-1,1]){const hole=new THREE.Path();hole.absarc(s*.33,1.23,.206,0,Math.PI*2,true);shape.holes.push(hole);}
    const geo=new VehicleExtrudeGeometry(shape,{depth:.07,bevelEnabled:true,bevelSegments:3,bevelSize:.014,bevelThickness:.014,curveSegments:32});
    mesh(geo,m.paint,[0,0,z-.035]);
    for(const s of [-1,1])ring(.205,.021,[s*.33,1.23,z+Math.sign(z-1)*.056],brass,'z',64);
  }
  box([1.39,.46,.085],[0,.68,1.56],m.paint,.031);
  // Arched roof, rolled edges, and parallel roof seams.
  const roof=new THREE.Shape();
  roof.moveTo(-.80,1.49);roof.quadraticCurveTo(0,1.94,.80,1.49);roof.lineTo(.80,1.55);roof.quadraticCurveTo(0,2.01,-.80,1.55);roof.closePath();
  const roofGeo=new VehicleExtrudeGeometry(roof,{depth:1.28,bevelEnabled:true,bevelSegments:3,bevelSize:.013,bevelThickness:.013,curveSegments:48});
  mesh(roofGeo,iron,[0,0,.40]);
  // Fill the curved gables, keeping the round windows unobstructed.
  const gable=new THREE.Shape();gable.moveTo(-.64,1.48);gable.lineTo(.64,1.48);
  gable.lineTo(.64,1.60);gable.quadraticCurveTo(0,1.88,-.64,1.60);gable.closePath();
  for(const z of [.53,1.56])mesh(new VehicleExtrudeGeometry(gable,{depth:.07,bevelEnabled:true,bevelSegments:3,bevelSize:.01,bevelThickness:.01,curveSegments:32}),m.paint,[0,0,z-.035]);
  for(const x of [-.7,.7])cylinder([x,1.59,.40],[x,1.59,1.68],.022,.022,brass,24);
  // Firebox, seat, controls, coal bunker visible through the rear windows.
  box([.78,.44,.28],[0,.77,.71],iron,.05);
  ring(.16,.027,[0,.75,.86],brass);
  sphere([0,.75,.865],[.128,.128,.045],iron,32);
  box([.68,.09,.38],[0,.72,1.25],coal,.03);
  for(const s of [-1,1]){
    cylinder([s*.23,.87,.84],[s*.23,1.10,.88],.021,.021,brass,16);
    sphere([s*.23,1.10,.88],[.041,.035,.041],red,16);
  }
  // Small layered nameplates and lamps, including working racing brake lights.
  for(const s of [-1,1]){
    box([.024,.19,.53],[s*.763,.74,-.35],brass,.022);
    box([.028,.138,.465],[s*.779,.74,-.35],iron,.018);
    for(let i=0;i<3;i++)box([.012,.021,.28],[s*.797,.70+i*.04,-.35],brass,.004);
    for(const [layout,lens,sign] of [[steamLampLayout.front,m.lamp,-1],[steamLampLayout.rear,m.red,1]] as const){
      const x=s*layout[0],ly=layout[1],z=layout[2];
      cylinder([x,ly-.16,z-sign*.10],[x,ly,z-sign*.09],.035,.035,iron,20);
      cylinder([x,ly,z-sign*.15],[x,ly,z],.115,.13,iron,48);
      ring(.102,.014,[x,ly,z+sign*.012],brass,'z',64);
      sphere([x,ly,z+sign*.014],[.099,.099,.030],lens,40);
    }
  }
  body.userData.steamRivetCount=rivets;
}

export function createSteamWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{cylinder,ring,lathe,box,sphere}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  const iron=new THREE.MeshStandardMaterial({name:'metal',color:'#33393d',metalness:.85,roughness:.4});
  const scarlet=new THREE.MeshStandardMaterial({name:'paint',color:'#a42e24',metalness:.55,roughness:.45});
  // Turned railway-style tyres, with a thin road-contact band. Same radius
  // and width as every car, and the normal wheel rotation animates the spokes.
  const tyre=lathe([[r*.79,-w*.44],[r*.93,-w*.49],[r*.985,-w*.35],[r,-w*.27],[r,w*.27],[r*.985,w*.35],[r*.93,w*.49],[r*.79,w*.44],[r*.79,-w*.44]],[0,0,0],iron,false,80);
  tyre.rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    ring(r*.925,.018,[s*w*.44,0,0],metal,'x',80);
    ring(r*.80,.045,[s*w*.29,0,0],scarlet,'x',64);
  }
  const tread=lathe([[r*.985,-w*.23],[r,-w*.20],[r,w*.20],[r*.985,w*.23]],[0,0,0],rubber,false,80);tread.rotation.z=Math.PI/2;
  cylinder([-w*.43,0,0],[w*.43,0,0],r*.23,r*.23,scarlet,48);
  for(let i=0;i<12;i++){
    const a=i/12*Math.PI*2;
    cylinder([0,Math.cos(a)*r*.18,Math.sin(a)*r*.18],[0,Math.cos(a)*r*.79,Math.sin(a)*r*.79],.040,.049,scarlet,24);
  }
  for(const s of [-1,1]){
    cylinder([s*w*.40,0,0],[s*w*.55,0,0],r*.14,r*.14,metal,48);
    box([.035,.25,.12],[s*w*.46,-.10,.12],metal,.022).rotation.x=.64;
    sphere([s*w*.52,-.18,.16],[.029,.056,.056],metal,24);
  }
  // Offset crank detail rotates with the wheel; the connecting mechanism
  // never influences suspension or colliders.
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(spec.wheelWidth/size.x,r*2/size.y,r*2/size.z);
  return root;
}
