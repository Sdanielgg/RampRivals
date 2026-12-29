import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry,vehicleSegments } from './vehicle-detail';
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
    const shape=new THREE.Shape();shape.moveTo(-w/2+b,-h/2+b);shape.lineTo(w/2-b,-h/2+b);shape.lineTo(w/2-b,h/2-b);shape.lineTo(-w/2+b,h/2-b);shape.closePath();
    const geometry=new VehicleExtrudeGeometry(shape,{depth:d-b*2,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:4,steps:1});
    geometry.translate(0,0,-d/2+b);return mesh(geometry,mat,p);
  }
  function rod(a:Point,b:Point,r:number,mat:THREE.Material,n=24){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),v=end.clone().sub(start),mid=start.clone().lerp(end,.5);
    const object=mesh(new VehicleCylinderGeometry(r,r,v.length(),n,1),mat,[mid.x,mid.y,mid.z]);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return object;
  }
  function tube(points:Point[],r:number,mat:THREE.Material,segments=32,closed=false){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed,'centripetal'),segments,r,12,closed),mat);
  }
  function ellipsoid(p:Point,scale:Point,mat:THREE.Material,n=32){
    const object=mesh(new VehicleSphereGeometry(1,n,Math.max(8,n/2)),mat,p);object.scale.set(...scale);return object;
  }
  function ring(radius:number,r:number,p:Point,mat:THREE.Material,n=48){
    return mesh(new VehicleTorusGeometry(radius,r,12,n),mat,p);
  }
  function patch(rows:number,cols:number,point:(u:number,v:number)=>Point,mat:THREE.Material,reverse=false){
    rows=vehicleSegments(rows,4);cols=vehicleSegments(cols,3);
    const vertices:number[]=[],indices:number[]=[];
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
      vertices.push(...point(i/rows,j/cols));
      if(i<rows&&j<cols){
        const a=i*(cols+1)+j,b=a+cols+1;
        indices.push(...(reverse?[a,a+1,b,a+1,b+1,b]:[a,b,a+1,a+1,b,b+1]));
      }
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();return mesh(geo,mat);
  }
  return {mesh,box,rod,tube,ellipsoid,ring,patch};
}

export const bikeLampLayout={front:[.24,.70,-1.47],rear:[.21,.67,1.64]} as const;

/** A stylised faired sports motorcycle, with a solid engine and belly pan.
 * Wheel positions are cosmetic centres of each pair of common race wheels. */
export function addBikeBody(body:THREE.Group,m:Materials){
  const {mesh,box,rod,tube,ellipsoid,ring,patch}=builder(body);
  const paint=m.paint;paint.metalness=.59;paint.roughness=.32;paint.flatShading=false;paint.normalScale.set(.27,.27);
  const trim=m.dark;trim.color.set('#20272d');trim.roughness=.65;trim.metalness=.28;trim.flatShading=false;
  const metal=m.metal;metal.color.set('#acb9bf');metal.metalness=.86;metal.roughness=.34;metal.normalScale.set(.35,.35);
  const black=new THREE.MeshStandardMaterial({name:'trim',color:'#10171e',roughness:.82,normalScale:new THREE.Vector2(.29,.29)});
  const titanium=new THREE.MeshStandardMaterial({name:'metal',color:'#5d6a71',metalness:.8,roughness:.47,normalScale:new THREE.Vector2(.32,.32)});
  const gold=new THREE.MeshStandardMaterial({name:'metal',color:'#c6a45e',metalness:.79,roughness:.41,normalScale:new THREE.Vector2(.32,.32)});
  const stripe=new THREE.MeshStandardMaterial({name:'paint',color:'#e4e6ed',metalness:.2,roughness:.38});
  const seat=new THREE.MeshStandardMaterial({name:'trim',color:'#242329',roughness:.89,normalScale:new THREE.Vector2(.31,.31)});
  m.glass.color.set('#597d8e');m.glass.roughness=.19;m.glass.metalness=.26;m.glass.transparent=true;m.glass.opacity=.47;m.glass.depthWrite=false;m.glass.side=THREE.DoubleSide;
  // Closed engine cases, undertray and triangular welded frame. Nothing
  // disappears when the camera sees the motorcycle from underneath.
  box([.69,.36,.83],[0,.055,-.04],titanium,.05);
  box([.65,.115,1.18],[0,-.17,.01],trim,.04);
  box([.56,.07,.87],[0,-.225,.03],titanium,.023);
  for(const s of [-1,1]){
    tube([[s*.24,.67,-.70],[s*.38,.41,-.35],[s*.39,.04,.13],[s*.27,.33,.67],[s*.20,.69,.78]],.055,titanium,48);
    rod([s*.26,.60,-.54],[s*.25,.02,.22],.043,metal,24);
    rod([s*.24,.02,.22],[s*.20,.01,.59],.045,metal,24);
    // Engine cooling fins, machined crankcase, cylinders and starter housing.
    const caseMesh=ellipsoid([s*.38,.02,.11],[.145,.18,.23],titanium,40);caseMesh.rotation.x=.15;
    const caseRing=ring(.131,.017,[s*.50,.02,.065],metal,48);caseRing.rotation.y=Math.PI/2;
    rod([s*.38,.025,.065],[s*.53,.025,.065],.083,metal,36);
    for(let i=0;i<6;i++)box([.25,.021,.39],[s*.28,.19+i*.045,-.22],metal,.006);
    box([.31,.28,.32],[s*.23,.24,-.27],titanium,.036);
    for(const z of [-.21,.32])ellipsoid([s*.48,.10,z],[.019,.030,.030],gold,14);
    // Actual metal footrests, pegs and heel plates.
    rod([s*.30,.055,.38],[s*.66,.055,.38],.032,metal,24);
    for(let i=0;i<5;i++)ring(.037,.008,[s*(.47+i*.033),.055,.38],black,24).rotation.y=Math.PI/2;
    box([.045,.14,.21],[s*.47,.11,.45],titanium,.02);
    // Front headers curve under the engine, joining the upswept mufflers.
    tube([[s*.20,.31,-.42],[s*.29,.16,-.58],[s*.37,-.07,-.39],[s*.41,-.12,.18],[s*.43,.01,.66],[s*.48,.23,1.03]],.045,metal,52);
    const a:Point=[s*.48,.22,.85],b:Point=[s*.49,.48,1.48];
    rod(a,b,.091,titanium,56);
    rod([s*.48,.24,.89],[s*.49,.43,1.38],.098,metal,56);
    const tip=ring(.076,.014,[s*.49,.48,1.49],black,48);tip.rotation.x=-.40;
    const hole=mesh(new THREE.CircleGeometry(.066,48),black,[s*.49,.48,1.496]);hole.rotation.x=-.40;
    for(const z of [-.53,.59])box([.12,.065,.09],[s*.32,-.205,z],metal,.013);
  }
  // Sculpted closed fuel tank with a rounded shoulder, cap and tank pads.
  const tank=ellipsoid([0,.65,-.25],[.43,.30,.63],paint,64);tank.rotation.x=.12;
  ellipsoid([0,.52,-.56],[.34,.16,.37],paint,48);
  rod([0,.94,-.30],[0,.969,-.30],.100,metal,56);
  ring(.075,.010,[0,.974,-.30],black,48).rotation.x=Math.PI/2;
  for(const s of [-1,1]){
    ellipsoid([s*.36,.64,-.10],[.055,.15,.23],black,32).rotation.z=s*.22;
    tube([[s*.25,.867,-.56],[s*.33,.84,-.35],[s*.35,.81,-.14]],.011,stripe,28);
  }
  // Smooth tapered bodywork. The outer fairing flares around the radiator
  // and folds back toward the tank, with actual curved surfaces and vents.
  const sections=[[-1.53,.21,.56,.78],[-1.42,.39,.39,.86],[-1.22,.48,.16,.91],[-.91,.54,-.055,.86],[-.55,.61,-.12,.71],[-.25,.55,-.13,.53],[.05,.43,-.10,.38]];
  function sample(z:number,c:number){
    let i=0;while(i<sections.length-2&&z>sections[i+1][0])i++;
    const a=sections[i],b=sections[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(sections[j+1][c]-sections[j][c])/(sections[j+1][0]-sections[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===sections.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  function skin(s:number,z:number,v:number,offset=0):Point{
    const w=sample(z,1);
    return [s*(w*(.74+.26*Math.sin(Math.PI*v))+offset),THREE.MathUtils.lerp(sample(z,2),sample(z,3),v),z];
  }
  for(const s of [-1,1]){
    patch(68,28,(u,v)=>skin(s,THREE.MathUtils.lerp(-1.53,.05,u),v),paint,s>0);
    // Inner panel closes the fairing against the frame, avoiding invisible
    // reverse faces when the bike tumbles.
    patch(58,14,(u,v)=>{
      const z=THREE.MathUtils.lerp(-1.53,.05,u),p=skin(s,z,v);
      return [p[0]-s*.055,p[1],p[2]];
    },trim,s<0);
    for(const v of [0,1])patch(60,4,(u,t)=>{
      const p=skin(s,THREE.MathUtils.lerp(-1.53,.05,u),v);return [p[0]-s*.055*t,p[1],p[2]];
    },paint,s>0);
    // Intake graphic and swept stripe sit flush on the sculpted side.
    patch(30,8,(u,v)=>skin(s,THREE.MathUtils.lerp(-1.15,-.37,u),THREE.MathUtils.lerp(.34+.10*u,.53+.07*u,v),.006),black,s>0);
    patch(30,5,(u,v)=>skin(s,THREE.MathUtils.lerp(-1.27,-.23,u),THREE.MathUtils.lerp(.62+.12*u,.65+.12*u,v),.009),stripe,s>0);
    for(let i=0;i<5;i++){
      const z=-1.05+i*.13;rod(skin(s,z,.373,.012),skin(s,z+.045,.51,.012),.009,metal,14);
    }
    for(const z of [-.80,-.28])ellipsoid(skin(s,z,.20,.015),[.014,.028,.028],metal,16);
  }
  // Compact front cowl and dual lamps. A smoked clear screen rises above it.
  ellipsoid([0,.735,-1.34],[.38,.158,.220],paint,56);
  for(const s of [-1,1]){
    const shell=ellipsoid([s*.24,.70,-1.46],[.195,.078,.050],trim,36);shell.rotation.z=s*.31;
    const lens=ellipsoid([s*.24,.70,-1.501],[.168,.052,.025],m.lamp,48);lens.rotation.z=s*.31;
  }
  function screen(u:number,v:number):Point{
    return [u*THREE.MathUtils.lerp(.38,.275,v),THREE.MathUtils.lerp(.86,1.26-.060*u*u,v),THREE.MathUtils.lerp(-1.35,-.84,v)+.12*u*u];
  }
  patch(24,44,(u,v)=>screen(v*2-1,u),m.glass);
  for(const v of [0,1])tube(Array.from({length:27},(_,i)=>screen(i/13-1,v)),.016,trim,36);
  // Upper fork clamps, cockpit, handlebar, levers and mirrors.
  box([.50,.085,.20],[0,.65,-.75],titanium,.027);
  box([.52,.08,.19],[0,.89,-.60],metal,.023);
  for(const s of [-1,1]){
    rod([s*.20,.88,-.62],[s*.20,.61,-.78],.072,gold,48);
    tube([[s*.15,.92,-.59],[s*.36,.94,-.54],[s*.59,.98,-.53],[s*.75,.95,-.47]],.028,metal,32);
    rod([s*.54,.98,-.52],[s*.80,.95,-.45],.048,black,32);
    for(let i=0;i<5;i++)ring(.047,.006,[s*(.57+i*.042),.975,-.51+i*.012],trim,24).rotation.y=Math.PI/2;
    tube([[s*.57,.99,-.53],[s*.72,1.015,-.63],[s*.79,1.00,-.70]],.014,metal,22);
    tube([[s*.52,.97,-.63],[s*.76,1.07,-.72],[s*.85,1.12,-.75]],.022,trim,24);
    ellipsoid([s*.88,1.125,-.77],[.17,.057,.085],paint,32);
    ellipsoid([s*.88,1.125,-.700],[.139,.043,.018],metal,28);
  }
  box([.34,.075,.19],[0,.96,-.73],trim,.019).rotation.x=-.18;
  box([.26,.012,.12],[0,1.001,-.73],m.glass,.012).rotation.x=-.18;
  // Solo seat, passenger pad and tapered tail with functional brake lights.
  ellipsoid([0,.58,.47],[.34,.14,.52],seat,48);
  box([.54,.12,.55],[0,.50,.53],paint,.055);
  const tail=ellipsoid([0,.55,1.16],[.34,.19,.53],paint,48);tail.rotation.x=-.15;
  ellipsoid([0,.735,1.02],[.235,.066,.30],seat,40).rotation.x=-.10;
  for(const s of [-1,1]){
    tube([[s*.22,.68,.26],[s*.24,.69,.57],[s*.20,.76,.93]],.005,stripe,24);
    box([.22,.064,.082],[s*.21,.67,1.64],trim,.015);
    box([.18,.042,.043],[s*.21,.67,1.685],m.red,.012);
  }
  box([.25,.045,.30],[0,.24,1.35],trim,.02).rotation.x=-.24;
  rod([0,.36,1.41],[0,.20,1.62],.027,trim,18);
  box([.31,.15,.035],[0,.20,1.65],metal,.012).rotation.x=-.25;
  body.userData.bikeTwoWheels=true;
}

export function createBikeWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,rod,ring,ellipsoid,box}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.9;
  const alloy=new THREE.MeshStandardMaterial({name:'metal',color:'#53616d',metalness:.88,roughness:.32,normalScale:new THREE.Vector2(.33,.33)});
  const red=new THREE.MeshStandardMaterial({name:'paint',color:'#d44135',metalness:.34,roughness:.44});
  const profile=[[.68,-.46],[.78,-.50],[.87,-.47],[.94,-.35],[.99,-.19],[1,0],[.99,.19],[.94,.35],[.87,.47],[.78,.50],[.68,.46],[.68,-.46]].map(([rad,x])=>new THREE.Vector2(rad*r,x*w));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    ring(r*.69,.019,[x,0,0],alloy,64).rotation.y=Math.PI/2;
    ring(r*.67,.009,[s*w*.49,0,0],metal,64).rotation.y=Math.PI/2;
    const disc=mesh(new VehicleCylinderGeometry(r*.56,r*.56,.030,64),metal,[s*w*.26,0,0]);disc.rotation.z=Math.PI/2;
    rod([-w*.42,0,0],[w*.42,0,0],r*.23,alloy,48);
    for(let i=0;i<6;i++){
      const a=i/6*Math.PI*2;
      for(const wing of [-1,1]){
        const b=a+wing*.14;
        rod([x,Math.cos(a)*r*.18,Math.sin(a)*r*.18],[x,Math.cos(b)*r*.69,Math.sin(b)*r*.69],.026,alloy,16);
      }
    }
    for(let i=0;i<18;i++){
      const a=i/18*Math.PI*2;
      const o=mesh(new THREE.CircleGeometry(.016,12),rubber,[s*w*.31,Math.cos(a)*r*.45,Math.sin(a)*r*.45]);o.rotation.y=s*Math.PI/2;
    }
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2;
      ellipsoid([s*w*.48,Math.cos(a)*r*.16,Math.sin(a)*r*.16],[.013,.018,.018],metal,12);
    }
    box([.075,.12,.15],[s*w*.30,r*.40,.04],red,.02);
  }
  for(let i=0;i<32;i++)for(const s of [-1,1]){
    const a=i/32*Math.PI*2+s*.032;
    const stripe=box([w*.27,.012,.038],[s*w*.17,Math.cos(a)*(r-.017),Math.sin(a)*(r-.017)],rubber,.004);
    stripe.rotation.x=a+s*.18;
  }
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}

/** Lower fork and swing arms are purely visual and follow the averaged axle
 * centres through steering, suspension and flips, not new physical bodies. */
export function createBikeSuspension(body:THREE.Group,m:Materials){
  const rods:[THREE.Mesh,THREE.Mesh][]=[];
  for(let axle=0;axle<2;axle++){
    const pair:[THREE.Mesh,THREE.Mesh]=[new THREE.Mesh(new VehicleCylinderGeometry(.040,.040,1,28),axle===0?m.metal:m.dark),new THREE.Mesh(new VehicleCylinderGeometry(.040,.040,1,28),axle===0?m.metal:m.dark)];
    for(const o of pair){o.castShadow=true;o.receiveShadow=true;body.add(o);}
    rods.push(pair);
  }
  const mudguard=new THREE.Group();body.add(mudguard);
  const fender=builder(mudguard).patch(44,14,(u,v)=>{
    const a=THREE.MathUtils.lerp(-1.1,1.10,u),x=(v*2-1)*.19,radius=.50-.022*Math.abs(v*2-1);
    return [x,radius*Math.cos(a),radius*Math.sin(a)];
  },m.paint);fender.castShadow=true;fender.receiveShadow=true;
  const inverse=new THREE.Quaternion(),position=new THREE.Vector3(),axis=new THREE.Vector3(),end=new THREE.Vector3(),start=new THREE.Vector3(),delta=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  return (wheels:THREE.Group[])=>{
    inverse.copy(body.quaternion).invert();
    for(let axle=0;axle<2;axle++){
      const wheel=wheels[axle*2];
      position.copy(wheel.position).sub(body.position).applyQuaternion(inverse);
      axis.set(1,0,0).applyQuaternion(wheel.quaternion).applyQuaternion(inverse).normalize();
      if(axle===0){mudguard.position.copy(position);mudguard.quaternion.setFromAxisAngle(up,Math.atan2(-axis.z,axis.x));}
      for(let j=0;j<2;j++){
        const s=j===0?-1:1,link=rods[axle][j];
        start.set(s*(axle===0?.20:.23),axle===0?.64:.01,axle===0?-.78:.25);
        end.copy(position).addScaledVector(axis,s*(axle===0?.19:.22));
        delta.subVectors(end,start);link.position.copy(start).lerp(end,.5);
        link.scale.y=Math.max(.001,delta.length());link.quaternion.setFromUnitVectors(up,delta.normalize());
      }
    }
  };
}
