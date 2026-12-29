import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry,VehicleBoxGeometry } from './vehicle-detail';
import type { VehicleSpec } from './vehicles';
import { batchModel } from './trail-models';
import { displacementNoise } from './noise-displacement';

type Point=[number,number,number];
type Materials=Record<'paint'|'dark'|'metal'|'glass'|'lamp'|'red'|'marker',THREE.MeshStandardMaterial>;

function builder(root:THREE.Group){
  function mesh(geo:THREE.BufferGeometry,mat:THREE.Material,p:Point=[0,0,0]){
    const object=new THREE.Mesh(geo,mat);object.position.set(...p);root.add(object);return object;
  }
  function box(size:Point,p:Point,mat:THREE.Material,r=.025){
    const [w,h,d]=size,b=Math.min(r,w*.23,h*.23,d*.23);
    const shape=new THREE.Shape();shape.moveTo(-w/2+b,-h/2+b);shape.lineTo(w/2-b,-h/2+b);shape.lineTo(w/2-b,h/2-b);shape.lineTo(-w/2+b,h/2-b);shape.closePath();
    const geometry=new VehicleExtrudeGeometry(shape,{depth:d-b*2,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:4,steps:1});
    geometry.translate(0,0,-d/2+b);return mesh(geometry,mat,p);
  }
  function rod(a:Point,b:Point,r:number,mat:THREE.Material,n=20){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),v=end.clone().sub(start),mid=start.clone().lerp(end,.5);
    const object=mesh(new VehicleCylinderGeometry(r,r,v.length(),n,1),mat,[mid.x,mid.y,mid.z]);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return object;
  }
  function tube(points:Point[],r:number,mat:THREE.Material,n=24,closed=false){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed,'centripetal'),n,r,12,closed),mat);
  }
  function ring(radius:number,r:number,p:Point,mat:THREE.Material,n=48){
    return mesh(new VehicleTorusGeometry(radius,r,12,n),mat,p);
  }
  function ellipse(p:Point,scale:Point,mat:THREE.Material,n=24){
    const o=mesh(new VehicleSphereGeometry(1,n,Math.max(8,n/2)),mat,p);o.scale.set(...scale);return o;
  }
  return {mesh,box,rod,tube,ring,ellipse};
}

function woodMaterial(tint:string){
  return new THREE.MeshStandardMaterial({name:'wagon-wood',color:tint,roughness:.80,metalness:0,vertexColors:true,normalScale:new THREE.Vector2(.29,.29)});
}
/** Rounded, actually solid timber with lengthwise procedural grain in its
 * vertex colour attribute. Fine roughness/normal detail still uses the shared
 * surface atlas; we need no extra texture allocation or material per plank. */
function timberGeometry(size:Point,seed:number){
  const longest=size.indexOf(Math.max(...size));
  const small=size[longest]<.50;
  const counts=size.map((value,i)=>i===longest?Math.max(small?6:9,Math.min(small?10:30,Math.ceil(value*13))):Math.max(small?3:4,Math.min(small?5:13,Math.ceil(value*(small?24:48)))));
  const geo=new VehicleBoxGeometry(...size,counts[0],counts[1],counts[2]);
  const pos=geo.getAttribute('position'),normal=geo.getAttribute('normal'),color=new Float32Array(pos.count*3);
  const r=Math.min(.023,...size.map(x=>x*.18)),core=size.map(x=>x*.5-r);
  for(let i=0;i<pos.count;i++){
    const xyz=[pos.getX(i),pos.getY(i),pos.getZ(i)];
    const nearest=xyz.map((v,j)=>THREE.MathUtils.clamp(v,-core[j],core[j]));
    const direction=new THREE.Vector3(xyz[0]-nearest[0],xyz[1]-nearest[1],xyz[2]-nearest[2]).normalize();
    pos.setXYZ(i,nearest[0]+direction.x*r,nearest[1]+direction.y*r,nearest[2]+direction.z*r);
    normal.setXYZ(i,direction.x,direction.y,direction.z);
    const along=xyz[longest],other=[0,1,2].filter(j=>j!==longest);
    const cross=xyz[other[0]]+xyz[other[1]]*.83;
    const wave=displacementNoise(along*1.6,cross*13,seed*.071,seed)*.11;
    const fiber=Math.sin((cross*89+wave*31+seed*.72)*Math.PI*2);
    const bands=displacementNoise(along*1.9,cross*34,seed*.31,seed+17);
    const knotX=Math.sin(seed*1.91)*size[longest]*.34,knotY=Math.cos(seed*.81)*Math.min(...other.map(j=>size[j]))*.15;
    const distance=Math.hypot((along-knotX)*1.8,(cross-knotY)*11);
    const knot=Math.exp(-distance*distance*1.2)*(.55+.45*Math.sin(distance*33));
    const shade=THREE.MathUtils.clamp(.90+.07*fiber+.14*bands-.14*knot+.025*Math.sin(seed*2.7),.56,1.08);
    color.set([shade,shade*.985,shade*.95],i*3);
  }
  geo.setAttribute('color',new THREE.BufferAttribute(color,3));pos.needsUpdate=true;normal.needsUpdate=true;return geo;
}
export const wagonLampLayout={front:[.67,.67,-1.80],rear:[.68,.64,1.80]} as const;

/** A country wagon with an open wooden cargo bed, bench, barrel and rope.
 * The horse shafts fold into the shared racing footprint; no extra collider. */
export function addWagonBody(body:THREE.Group,m:Materials){
  const {mesh,box,rod,tube,ring,ellipse}=builder(body);
  const wood=woodMaterial('#b9844e'),darkWood=woodMaterial('#79502e');
  const green=m.paint;green.roughness=.65;green.metalness=.16;green.flatShading=false;green.normalScale.set(.27,.27);
  const iron=m.dark;iron.color.set('#343438');iron.metalness=.59;iron.roughness=.65;iron.flatShading=false;
  const steel=m.metal;steel.color.set('#9da4a5');steel.metalness=.73;steel.roughness=.48;steel.normalScale.set(.35,.35);
  const brass=new THREE.MeshStandardMaterial({name:'metal',color:'#b49357',metalness:.75,roughness:.49,normalScale:new THREE.Vector2(.33,.33)});
  const rope=new THREE.MeshStandardMaterial({name:'plush',color:'#c6a674',roughness:.93,normalScale:new THREE.Vector2(.55,.55)});
  const sack=new THREE.MeshStandardMaterial({name:'plush-light',color:'#d0b894',roughness:.96,normalScale:new THREE.Vector2(.48,.48)});
  const seat=new THREE.MeshStandardMaterial({name:'trim',color:'#654835',roughness:.85,normalScale:new THREE.Vector2(.24,.24)});
  let planks=0;
  function timber(size:Point,p:Point,mat:THREE.MeshStandardMaterial=wood,angle=0){
    planks++;const o=mesh(timberGeometry(size,planks*29),mat,p);o.rotation.y=angle;return o;
  }
  // Full solid platform and closed underside: the seams between individual
  // boards never leave a hole beneath the vehicle during a flip.
  timber([1.66,.125,3.10],[0,.16,.02],darkWood);
  for(let i=0;i<9;i++)timber([.177,.075,3.19],[-.72+i*.18,.258,.015],wood);
  for(const s of [-1,1]){
    timber([.135,.19,3.14],[s*.59,.015,.02],darkWood);
    box([.115,.08,3.12],[s*.59,-.094,.02],iron,.018);
    for(const z of [-1.12,1.15]){
      // Axle box and visual leaf springs stop at the inboard edge of the wheels.
      box([.24,.16,.27],[s*.58,-.095,z],iron,.026);
      rod([s*.51,-.14,z],[s*.78,-.14,z],.086,steel,28);
      for(let j=0;j<4;j++)tube([[s*.57,.045+j*.027,z-.43],[s*.57,-.057+j*.027,z],[s*.57,.045+j*.027,z+.43]],.014,iron,18);
      for(const q of [-1,1])box([.10,.10,.055],[s*.57,-.018,z+q*.40],steel,.014);
    }
    // Side rails, stanchions and three rows of beveled, weathered timber.
    timber([.11,.12,3.16],[s*.84,.32,.02],darkWood);
    for(let i=0;i<3;i++)timber([.085,.137,2.13],[s*(.83+i*.014),.47+i*.139,.56],wood);
    box([.11,.075,2.19],[s*.87,.855,.56],green,.018);
    for(const z of [-.50,.24,.98,1.58]){
      timber([.12,.60,.115],[s*.89,.57,z],darkWood);
      box([.027,.61,.09],[s*.953,.58,z],iron,.011);
      for(const y of [.35,.51,.73,.85]){
        ellipse([s*.97,y,z],[.012,.024,.024],steel,12);
      }
    }
    // Low iron handrails at the driver's platform, and an actual footstep.
    tube([[s*.82,.30,-1.40],[s*.83,.63,-1.41],[s*.81,.80,-1.19],[s*.78,.80,-.69],[s*.78,.54,-.54]],.031,iron,42);
    timber([.20,.085,.38],[s*.91,.115,-.63],darkWood);
    box([.22,.025,.32],[s*.91,.173,-.63],iron,.012);
  }
  for(const z of [-1.32,-.61,.3,1.36])timber([1.50,.115,.15],[0,-.013,z],darkWood);
  // Rear load gate with hinges, fasteners and green painted top rail.
  for(let i=0;i<3;i++)timber([1.64,.137,.10],[0,.47+i*.139,1.63],wood);
  box([1.73,.085,.13],[0,.86,1.65],green,.018);
  for(const s of [-1,1]){
    box([.105,.48,.034],[s*.62,.58,1.699],iron,.013);
    for(const y of [.38,.58,.76])ellipse([s*.62,y,1.722],[.022,.022,.012],brass,12);
    tube([[s*.85,.79,1.58],[s*.87,.85,1.68],[s*.69,.88,1.70]],.021,iron,22);
    rod([s*.26,.33,1.68],[s*.79,.79,1.68],.019,iron,16);
  }
  // Driver bench with curved wooden back rest and an old-fashioned lever.
  for(const s of [-1,1]){
    tube([[s*.58,.29,-.83],[s*.58,.46,-.89],[s*.58,.58,-1.07]],.043,iron,24);
    tube([[s*.58,.53,-.90],[s*.60,.79,-.56],[s*.59,1.02,-.52]],.038,iron,26);
  }
  timber([1.33,.115,.44],[0,.61,-.94],wood);
  box([1.18,.12,.34],[0,.71,-.94],seat,.042);
  for(let i=0;i<3;i++)timber([1.23,.090,.065],[0,.78+i*.10,-.53],wood);
  box([1.37,.070,.09],[0,1.02,-.52],green,.016);
  for(const s of [-1,1])tube([[s*.62,.73,-1.12],[s*.70,.87,-.96],[s*.66,.89,-.64],[s*.61,.78,-.54]],.025,iron,28);
  rod([.40,.25,-.97],[.40,.80,-1.18],.025,steel,24);
  ellipse([.40,.83,-1.19],[.048,.053,.048],seat,20);
  // Compact pair of folded horse shafts and the front crossbar.
  for(const s of [-1,1]){
    tube([[s*.59,.05,-1.22],[s*.55,.11,-1.52],[s*.34,.16,-1.80]],.048,iron,30);
    box([.09,.10,.52],[s*.52,.14,-1.47],green,.025).rotation.y=-s*.18;
  }
  timber([1.22,.13,.14],[0,.20,-1.64],darkWood);
  box([1.26,.045,.18],[0,.285,-1.64],iron,.014);
  ring(.085,.021,[0,.15,-1.83],brass,32);
  // Traditional cargo: a stave-built barrel, a tied linen sack, and a
  // small rope coil. All are fixed cosmetic pieces, not moving physics.
  const barrelCentre:Point=[-.33,.61,.91],staves=16;
  const barrelRadius=(y:number)=>.225+.042*Math.cos((y/.32)*Math.PI/2);
  for(let i=0;i<staves;i++){
    const theta=i/staves*Math.PI*2;
    // Each curved stave has real geometry with colour grain running vertically.
    const geo=new VehicleBoxGeometry(.091,.60,.029,6,24,2);
    const p=geo.getAttribute('position'),c=new Float32Array(p.count*3);
    for(let j=0;j<p.count;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j),a=theta+x/.265;
      const r=barrelRadius(y)+z;
      p.setXYZ(j,Math.cos(a)*r,y,Math.sin(a)*r);
      const n=displacementNoise(y*2,x*62,i*.71,191+i),shade=.90+.11*n+.04*Math.sin(x*280);
      c.set([shade,shade*.985,shade*.95],j*3);
    }
    p.needsUpdate=true;geo.computeVertexNormals();geo.setAttribute('color',new THREE.BufferAttribute(c,3));
    mesh(geo,i%3===0?darkWood:wood,barrelCentre);
  }
  for(const y of [-.225,-.10,.10,.225]){
    const hoop=mesh(new VehicleCylinderGeometry(barrelRadius(y)+.019,barrelRadius(y)+.019,.044,64,1,true),iron,[barrelCentre[0],barrelCentre[1]+y,barrelCentre[2]]);
    hoop.material.side=THREE.DoubleSide;
  }
  for(let i=0;i<5;i++){
    const x=(i-2)*.082,span=2*Math.sqrt(Math.max(.003,.229*.229-x*x));
    timber([.080,.036,span],[barrelCentre[0]+x,barrelCentre[1]+.305,barrelCentre[2]],darkWood);
  }
  ring(.231,.011,[barrelCentre[0],barrelCentre[1]+.315,barrelCentre[2]],iron,64).rotation.x=Math.PI/2;
  for(const sign of [-1,1])ellipse([barrelCentre[0]+sign*.16,barrelCentre[1]+.236,barrelCentre[2]+.16],[.018,.018,.018],steel,12);
  const bag=ellipse([.35,.49,.79],[.30,.26,.38],sack,48);bag.rotation.y=-.3;
  ellipse([.36,.70,.79],[.12,.10,.11],sack,32);
  ring(.082,.014,[.36,.746,.79],rope,32).rotation.x=Math.PI/2;
  tube([[.29,.75,.80],[.36,.77,.83],[.44,.75,.80],[.49,.72,.74]],.012,rope,22);
  for(let i=0;i<3;i++){
    const coil=ring(.13-i*.028,.014,[.36,.312+i*.013,.10],rope,40);coil.rotation.x=Math.PI/2;
  }
  // Warm round lanterns with protective iron cages, brass rims, and working
  // front lights and rear brake lights using the shared emissive system.
  for(const s of [-1,1])for(const [layout,lens,sign] of [[wagonLampLayout.front,m.lamp,-1],[wagonLampLayout.rear,m.red,1]] as const){
    const x=s*layout[0],y=layout[1],z=layout[2];
    rod([x,y-.25,z-sign*.10],[x,y,z-sign*.055],.028,iron,18);
    rod([x,y,z-sign*.14],[x,y,z],.113,iron,40);
    ring(.101,.014,[x,y,z+sign*.012],brass,48);
    ellipse([x,y,z+sign*.018],[.092,.092,.032],lens,40);
    for(const v of [-1,1])rod([x+v*.071,y-.075,z+sign*.048],[x+v*.071,y+.075,z+sign*.048],.008,iron,12);
    tube([[x-.082,y+.07,z-sign*.025],[x,y+.17,z-sign*.025],[x+.082,y+.07,z-sign*.025]],.016,brass,24);
  }
  body.userData.wagonPlanks=planks;
}

export function createWagonWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,rod,ring,ellipse}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  const wood=woodMaterial('#a77645'),darkWood=woodMaterial('#80542f');
  const band=new THREE.MeshStandardMaterial({name:'metal',color:'#4c5253',metalness:.79,roughness:.52});
  // Thick forged rim and narrow rubber contact band. Both share the common
  // wheel radius; the many wooden spokes rotate with each physical wheel.
  const profile=[[.77,-.46],[.92,-.49],[.99,-.40],[1,-.28],[1,.28],[.99,.40],[.92,.49],[.77,.46],[.77,-.46]].map(([rad,x])=>new THREE.Vector2(rad*r,x*w));
  mesh(new VehicleLatheGeometry(profile,72),band).rotation.z=Math.PI/2;
  const tread=[[.985,-.25],[1,-.22],[1,.22],[.985,.25]].map(([rad,x])=>new THREE.Vector2(rad*r,x*w));
  mesh(new VehicleLatheGeometry(tread,72),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1])ring(r*.93,.014,[s*w*.47,0,0],metal,48).rotation.y=Math.PI/2;
  // Wooden rim segments, real curved geometry with consistent vertex grain.
  for(let i=0;i<12;i++){
    const a=i/12*Math.PI*2;
    const spoke=mesh(timberGeometry([w*.66,r*.68,.059],900+i*13),wood,[0,Math.cos(a)*r*.49,Math.sin(a)*r*.49]);spoke.rotation.x=a;
    const segment=mesh(timberGeometry([w*.73,.084,.205],990+i*17),darkWood,[0,Math.cos(a)*r*.78,Math.sin(a)*r*.78]);segment.rotation.x=a;
  }
  mesh(timberGeometry([w*.89,.20,.20],1291),darkWood);
  for(const s of [-1,1]){
    rod([s*w*.41,0,0],[s*w*.56,0,0],r*.23,metal,48);
    ring(r*.19,.012,[s*w*.56,0,0],band,48).rotation.y=Math.PI/2;
    for(let i=0;i<6;i++){
      const a=i/6*Math.PI*2;
      ellipse([s*w*.59,Math.cos(a)*r*.15,Math.sin(a)*r*.15],[.014,.016,.016],metal,8);
    }
    for(let i=0;i<12;i++){
      const a=i/12*Math.PI*2;
      ellipse([s*w*.49,Math.cos(a)*r*.89,Math.sin(a)*r*.89],[.010,.018,.018],metal,8);
    }
  }
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
