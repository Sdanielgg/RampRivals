import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry,vehicleSegments } from './vehicle-detail';
import type { VehicleSpec } from './vehicles';
import { batchModel } from './trail-models';

type Point=[number,number,number];
type Materials=Record<'paint'|'dark'|'metal'|'glass'|'lamp'|'red'|'marker',THREE.MeshStandardMaterial>;

function builder(root:THREE.Group){
  function mesh(geo:THREE.BufferGeometry,material:THREE.Material,p:Point=[0,0,0]){
    const object=new THREE.Mesh(geo,material);object.position.set(...p);root.add(object);return object;
  }
  function box(size:Point,p:Point,mat:THREE.Material,r=.025){
    const [w,h,d]=size,b=Math.min(r,w*.23,h*.23,d*.23);
    const shape=new THREE.Shape();shape.moveTo(-w/2+b,-h/2+b);shape.lineTo(w/2-b,-h/2+b);shape.lineTo(w/2-b,h/2-b);shape.lineTo(-w/2+b,h/2-b);shape.closePath();
    const geometry=new VehicleExtrudeGeometry(shape,{depth:d-b*2,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:5,steps:1});
    geometry.translate(0,0,-d/2+b);return mesh(geometry,mat,p);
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
  function tube(points:Point[],r:number,mat:THREE.Material,n=24,closed=false){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed,'centripetal'),n,r,12,closed),mat);
  }
  function rod(a:Point,b:Point,r:number,mat:THREE.Material,n=24){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),v=end.clone().sub(start),mid=start.clone().lerp(end,.5);
    const object=mesh(new VehicleCylinderGeometry(r,r,v.length(),n,1),mat,[mid.x,mid.y,mid.z]);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return object;
  }
  function ellipsoid(p:Point,scale:Point,mat:THREE.Material,n=32){
    const object=mesh(new VehicleSphereGeometry(1,n,Math.max(8,n/2)),mat,p);object.scale.set(...scale);return object;
  }
  function ring(radius:number,r:number,p:Point,mat:THREE.Material,n=48){
    return mesh(new VehicleTorusGeometry(radius,r,12,n),mat,p);
  }
  return {mesh,box,patch,tube,rod,ellipsoid,ring};
}

/** A covert grand tourer: long sculpted bonnet, low fastback, smoked glass
 * and polished fittings. The entire model is cosmetic. */
export function addSpyBody(body:THREE.Group,m:Materials){
  const {mesh,box,patch,tube,rod,ellipsoid,ring}=builder(body);
  const paint=m.paint;paint.metalness=.59;paint.roughness=.28;paint.flatShading=false;paint.normalScale.set(.27,.27);
  const trim=m.dark;trim.color.set('#202429');trim.roughness=.57;trim.metalness=.30;trim.flatShading=false;
  m.metal.color.set('#acb1b8');m.metal.metalness=.88;m.metal.roughness=.26;m.metal.normalScale.set(.30,.30);
  m.glass.color.set('#162631');m.glass.roughness=.12;m.glass.metalness=.42;
  const black=new THREE.MeshStandardMaterial({name:'trim',color:'#101419',roughness:.65});
  const carbon=new THREE.MeshStandardMaterial({name:'metal',color:'#33393d',metalness:.65,roughness:.55,normalScale:new THREE.Vector2(.29,.29)});
  const lampHousing=new THREE.MeshStandardMaterial({name:'metal',color:'#565c64',metalness:.76,roughness:.26});
  const reflector=new THREE.MeshStandardMaterial({name:'metal',color:'#c1c6cd',metalness:.92,roughness:.19});
  // z, half width, shoulders and crown of the lower coachwork.
  const stations=[[-1.88,.65,.36,.44],[-1.76,.88,.44,.55],[-1.44,.99,.54,.60],[-1.12,1.04,.57,.65],[-.65,.91,.53,.66],[-.31,.86,.54,.66],[.22,.87,.54,.62],[.67,.96,.58,.67],[1.14,1.06,.62,.70],[1.51,.99,.57,.64],[1.78,.82,.48,.54]];
  const z0=stations[0][0],z1=stations[stations.length-1][0];
  function interpolate(list:number[][],z:number,c:number){
    let i=0;while(i<list.length-2&&z>list[i+1][0])i++;
    const a=list[i],b=list[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(list[j+1][c]-list[j][c])/(list[j+1][0]-list[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===list.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  const sample=(z:number,c:number)=>interpolate(stations,z,c);
  function lower(z:number){
    let y=-.13;for(const axle of [-1.12,1.15]){const t=(z-axle)/.62;if(Math.abs(t)<1)y=Math.max(y,-.28+.70*Math.sqrt(1-t*t));}
    return y;
  }
  function side(s:number,z:number,y:number,offset=0):Point{
    const v=THREE.MathUtils.clamp((y-lower(z))/Math.max(.05,sample(z,2)-lower(z)),0,1);
    // Flaring hips and a tucked-in rocker; one continuous surface.
    return [s*(sample(z,1)*(.93+.07*Math.sin(v*Math.PI*.72))+.016*Math.sin(v*Math.PI)+offset),y,z];
  }
  function deck(z:number,u:number,lift=0):Point{
    return [side(1,z,sample(z,2))[0]*u,sample(z,2)+(sample(z,3)-sample(z,2))*Math.pow(Math.max(0,1-u*u),.58)+lift,z];
  }
  for(const s of [-1,1]){
    patch(160,24,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u);return side(s,z,THREE.MathUtils.lerp(lower(z),sample(z,2),v));},paint,s>0);
    for(const axle of [-1.12,1.15]){
      tube(Array.from({length:53},(_,i):Point=>{const a=i/52*Math.PI,z=axle+.62*Math.cos(a);
        return side(s,z,Math.max(-.13,-.28+.70*Math.sin(a)),.009);}),.019,paint,64);
    }
    // Deep door opening outline, inset handle, bright fender vent and sill.
    tube([side(s,-.56,.51,.008),side(s,-.53,.32,.009),side(s,-.47,.02,.008),side(s,.56,.012,.008),side(s,.68,.26,.008),side(s,.72,.56,.008)],.006,black,50);
    box([.037,.033,.18],side(s,.43,.48,.024),m.metal,.011);
    patch(26,12,(u,v)=>{const z=THREE.MathUtils.lerp(-.73,-.37,u);
      return side(s,z,THREE.MathUtils.lerp(.21,.41-.03*u,v),.014);
    },black,s>0);
    for(let i=0;i<5;i++){
      const z=-.69+i*.063;
      tube([side(s,z,.23,.022),side(s,z+.045,.388,.022)],.010,m.metal,12);
    }
    tube(Array.from({length:41},(_,i)=>{const z=THREE.MathUtils.lerp(-1.43,1.53,i/40);return side(s,z,sample(z,2)-.018,.006);}),.009,paint,48);
    box([.12,.064,1.12],[s*.85,-.103,.04],carbon,.023);
    rod([s*.72,.65,-.50],[s*.99,.73,-.54],.024,lampHousing,20);
    const mirror=ellipsoid([s*1.04,.75,-.53],[.15,.064,.109],paint,40);mirror.rotation.y=s*.15;
    ellipsoid([s*1.04,.75,-.446],[.113,.046,.017],reflector,36);
    // Down-facing floor seals the arch cutouts, with a central flat belly.
    patch(152,20,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u),edge=side(s,z,lower(z));
      return [edge[0]*v,THREE.MathUtils.lerp(-.13,edge[1],THREE.MathUtils.smoothstep(v,.67,1)),z];
    },carbon,s>0);
    box([.095,.063,2.96],[s*.52,-.152,0],trim,.020);
    tube([[s*.19,-.17,-.87],[s*.21,-.19,-.32],[s*.31,-.18,.49],[s*.57,-.16,1.64]],.031,m.metal,38);
    box([.34,.067,.52],[s*.42,-.158,1.20],carbon,.026);
  }
  patch(140,46,(u,v)=>deck(THREE.MathUtils.lerp(z0,z1,u),v*2-1),paint);
  for(const z of [z0,z1])patch(48,22,(u,v)=>{
    const x=u*2-1;return [THREE.MathUtils.lerp(side(1,z,lower(z))[0],side(1,z,sample(z,2))[0],v)*x,THREE.MathUtils.lerp(lower(z),deck(z,x)[1],v),z];
  },paint,z===z0);
  box([.76,.066,.78],[0,-.165,-.88],trim,.030);box([.64,.06,.64],[0,-.165,.22],carbon,.022);
  for(const z of [-1.38,-.48,.52,1.43])box([1.13,.052,.11],[0,-.154,z],carbon,.015);
  // A low swept cabin whose roofline slopes continuously into the rear deck.
  const cabin=[[-.62,.76,.53,.67],[-.48,.70,.78,.86],[-.23,.66,1.02,1.13],[.01,.63,1.12,1.23],[.40,.64,1.12,1.22],[.69,.67,1.02,1.14],[.97,.74,.83,.96],[1.25,.84,.64,.76],[1.48,.85,.55,.63]];
  const cz0=cabin[0][0],cz1=cabin[cabin.length-1][0];
  const cs=(z:number,c:number)=>interpolate(cabin,z,c);
  function cabinSide(s:number,z:number,v:number,offset=0):Point{
    return [s*(THREE.MathUtils.lerp(side(1,z,sample(z,2))[0]*.91,cs(z,1),v)+offset),THREE.MathUtils.lerp(sample(z,2)-.016,cs(z,2),v),z];
  }
  function cabinTop(z:number,u:number,lift=0):Point{
    return [cs(z,1)*u,cs(z,2)+(cs(z,3)-cs(z,2))*Math.pow(Math.max(0,1-u*u),.58)+lift,z];
  }
  for(const s of [-1,1]){
    patch(90,18,(u,v)=>cabinSide(s,THREE.MathUtils.lerp(cz0,cz1,u),v),paint,s>0);
    for(const [a,b] of [[-.43,.49],[.55,.97]]){
      patch(42,16,(u,v)=>cabinSide(s,THREE.MathUtils.lerp(a,b,u),THREE.MathUtils.lerp(.12,.89,v),.006),m.glass,s>0);
      tube(Array.from({length:30},(_,i)=>cabinSide(s,THREE.MathUtils.lerp(a,b,i/29),.91,.013)),.012,m.metal,40);
    }
    tube(Array.from({length:42},(_,i)=>cabinSide(s,THREE.MathUtils.lerp(-.47,1.02,i/41),.10,.011)),.014,m.metal,52);
    // Rear quarter roofline has a short chrome accent, not an exaggerated spoiler.
    tube(Array.from({length:22},(_,i)=>cabinTop(THREE.MathUtils.lerp(.50,1.22,i/21),s*.96,.005)),.009,paint,30);
  }
  for(const [a,b,mat] of [[cz0,-.57,paint],[-.57,-.15,m.glass],[-.15,.61,paint],[.61,1.24,m.glass],[1.24,cz1,paint]] as const){
    patch(Math.max(10,Math.ceil((b-a)*60)),44,(u,v)=>cabinTop(THREE.MathUtils.lerp(a,b,u),v*2-1),mat);
  }
  for(const z of [-.57,-.15,.61,1.24])tube(Array.from({length:32},(_,i)=>cabinTop(z,i/15.5-1,.005)),.012,trim,44);
  for(const s of [-1,1])tube([cabinTop(-.54,s*.13,.013),cabinTop(-.34,s*.46,.013)],.010,black,18);
  for(const z of [cz0,cz1])patch(44,13,(u,v)=>{const x=u*2-1;return [cs(z,1)*x,THREE.MathUtils.lerp(sample(z,2)-.016,cabinTop(z,x)[1],v),z];},paint,z===cz0);
  // Classical oval grille and paired round headlights with dark bezels.
  const grille=ellipsoid([0,.30,-1.865],[.55,.20,.058],lampHousing,48);
  grille.rotation.x=0;
  ellipsoid([0,.30,-1.893],[.497,.158,.037],black,48);
  for(let i=-4;i<=4;i++){
    const y=i*.033,span=.46*Math.sqrt(1-(y/.158)**2);
    box([span*2,.011,.018],[0,.30+y,-1.931],m.metal,.004);
  }
  for(let i=-5;i<=5;i++){
    const x=i*.076,span=.145*Math.sqrt(1-(x/.497)**2);
    box([.009,span*2,.014],[x,.30,-1.938],lampHousing,.003);
  }
  box([1.48,.088,.12],[0,-.035,-1.805],carbon,.029);
  box([.37,.095,.044],[0,.031,-1.904],m.metal,.010);
  for(const s of [-1,1]){
    const x=s*.68,y=.43,z=-1.786;
    const housing=ellipsoid([x,y,z],[.188,.160,.099],paint,48);housing.rotation.y=-s*.12;
    ellipsoid([x,y,z-.070],[.142,.127,.046],lampHousing,48);
    ring(.121,.014,[x,y,z-.108],m.metal,64);
    ellipsoid([x,y,z-.109],[.106,.108,.028],m.lamp,48);
    // Thin internal lens divisions and a compact lower intake.
    for(const dx of [-.041,.041])box([.006,.157,.012],[x+dx,y,z-.137],reflector,.002);
    box([.28,.106,.049],[s*.59,.12,-1.858],black,.020);
    box([.16,.025,.040],[s*.60,.144,-1.887],m.lamp,.006);
    tube(Array.from({length:35},(_,i)=>deck(THREE.MathUtils.lerp(-1.69,-.70,i/34),s*.58,.010)),.014,paint,44);
    // Horizontal red LED light clusters inset into curved rear quarters.
    const bezel=box([.38,.118,.074],[s*.63,.49,1.78],trim,.034);bezel.rotation.z=-s*.10;
    box([.32,.055,.049],[s*.63,.49,1.829],m.red,.017).rotation.z=-s*.10;
    box([.09,.043,.039],[s*.73,.424,1.826],reflector,.008);
    const exhaust=mesh(new VehicleCylinderGeometry(.076,.076,.19,48,1,true),m.metal,[s*.58,-.008,1.746]);exhaust.rotation.x=Math.PI/2;
    ring(.074,.010,[s*.58,-.008,1.845],reflector,48);
    mesh(new THREE.CircleGeometry(.066,48),black,[s*.58,-.008,1.821]);
  }
  box([1.46,.125,.13],[0,.055,1.75],carbon,.036);
  box([.43,.102,.036],[0,.265,1.81],m.metal,.012);
  for(let i=-3;i<=3;i++)box([.025,.066,.34],[i*.19,-.10,1.60],carbon,.009);
  tube(Array.from({length:36},(_,i)=>deck(1.50,i/17.5-1,.009)),.008,trim,48);
  // A small original badge, a polished geometric chevron.
  rod([-.065,.530,-1.845],[0,.557,-1.845],.008,m.metal,12);
  rod([0,.557,-1.845],[.065,.530,-1.845],.008,m.metal,12);
  body.userData.spyDoors=2;
}
export function createSpyWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,rod,ring,ellipsoid}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.89;
  const rim=new THREE.MeshStandardMaterial({name:'metal',color:'#444b55',metalness:.88,roughness:.25,normalScale:new THREE.Vector2(.30,.30)});
  const disc=new THREE.MeshStandardMaterial({name:'metal',color:'#8d9297',metalness:.75,roughness:.46});
  const profile=[[.69,-.94],[.82,-1],[.96,-.91],[1,-.60],[1,.60],[.96,.91],[.82,1],[.69,.94],[.69,-.94]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    const hub=mesh(new VehicleCylinderGeometry(r*.24,r*.24,.055,48),rim,[s*w*.49,0,0]);hub.rotation.z=Math.PI/2;
    const rotor=mesh(new VehicleCylinderGeometry(r*.65,r*.65,.033,64),disc,[s*w*.27,0,0]);rotor.rotation.z=Math.PI/2;
    ring(r*.74,.016,[x,0,0],metal,80).rotation.y=Math.PI/2;
    for(let i=0;i<12;i++){
      const a=i/12*Math.PI*2;
      for(const wing of [-1,1]){
        const b=a+wing*.07;
        rod([x,Math.cos(a)*r*.20,Math.sin(a)*r*.20],[x,Math.cos(b)*r*.73,Math.sin(b)*r*.73],.014,rim,14);
      }
    }
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2;ellipsoid([s*w*.54,Math.cos(a)*r*.14,Math.sin(a)*r*.14],[.012,.020,.020],metal,14);
    }
    for(let i=0;i<18;i++){
      const a=i/18*Math.PI*2;const hole=mesh(new THREE.CircleGeometry(.012,12),rubber,[s*w*.30,Math.cos(a)*r*.56,Math.sin(a)*r*.56]);hole.rotation.y=s*Math.PI/2;
    }
  }
  for(const x of [-w*.28,0,w*.28])mesh(new VehicleTorusGeometry(r-.012,.009,8,64),rubber,[x,0,0]).rotation.y=Math.PI/2;
  batchModel(root,true);const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
