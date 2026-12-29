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

/** European cab-over tractor unit; detailed but entirely cosmetic.
 * The four tyre poses and all chassis collision properties remain shared. */
export function addTruckBody(body:THREE.Group,m:Materials){
  const {mesh,box,patch,tube,rod,ellipsoid,ring}=builder(body);
  const paint=m.paint;paint.metalness=.45;paint.roughness=.32;paint.flatShading=false;paint.normalScale.set(.27,.27);
  const trim=m.dark;trim.color.set('#20272b');trim.metalness=.18;trim.roughness=.66;trim.flatShading=false;
  m.metal.color.set('#b6bec3');m.metal.metalness=.86;m.metal.roughness=.33;m.metal.normalScale.set(.31,.31);
  m.glass.color.set('#244450');m.glass.roughness=.16;m.glass.metalness=.43;
  const black=new THREE.MeshStandardMaterial({name:'trim',color:'#151c20',roughness:.65});
  const chassis=new THREE.MeshStandardMaterial({name:'metal',color:'#3c4448',metalness:.65,roughness:.63,normalScale:new THREE.Vector2(.29,.29)});
  const deck=new THREE.MeshStandardMaterial({name:'metal',color:'#646e73',metalness:.78,roughness:.47,normalScale:new THREE.Vector2(.40,.40)});
  const silver=new THREE.MeshStandardMaterial({name:'metal',color:'#a9b5b8',metalness:.76,roughness:.38});
  const amber=new THREE.MeshStandardMaterial({name:'marker',color:'#ed9a2c',emissive:'#ff8822',emissiveIntensity:.42,roughness:.38});
  // Cab longitudinal loft: a blunt aerodynamic European nose and high roof.
  const stations=[[-1.79,.83,1.78,1.86],[-1.65,.98,1.91,2.01],[-1.40,1.01,1.94,2.04],[-.96,1.02,1.94,2.06],[-.46,1.02,1.93,2.04],[-.10,.99,1.88,1.97],[.12,.91,1.78,1.85]];
  const z0=stations[0][0],z1=stations[stations.length-1][0];
  function sample(z:number,c:number){
    let i=0;while(i<stations.length-2&&z>stations[i+1][0])i++;
    const a=stations[i],b=stations[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(stations[j+1][c]-stations[j][c])/(stations[j+1][0]-stations[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===stations.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  function lower(z:number){
    const t=(z+1.12)/.64;
    return Math.max(.02,Math.abs(t)<1?-.28+.72*Math.sqrt(1-t*t):.02);
  }
  function side(s:number,z:number,y:number,offset=0):Point{
    const v=THREE.MathUtils.clamp((y-lower(z))/Math.max(.05,sample(z,2)-lower(z)),0,1);
    const x=sample(z,1)*(.945+.055*Math.sin(v*Math.PI));
    return [s*(x+offset),y,z];
  }
  function top(z:number,x:number,lift=0):Point{
    return [side(1,z,sample(z,2))[0]*x,sample(z,2)+(sample(z,3)-sample(z,2))*Math.pow(Math.max(0,1-x*x),.5)+lift,z];
  }
  // The actual front and rear closing panels have the same silhouette as the loft.
  function end(z:number,u:number,v:number,offset=0):Point{
    const y=THREE.MathUtils.lerp(lower(z),top(z,u)[1],v);
    return [side(1,z,y)[0]*u,y,z+offset];
  }
  for(const s of [-1,1]){
    patch(108,40,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u);return side(s,z,THREE.MathUtils.lerp(lower(z),sample(z,2),v));},paint,s>0);
    // Closed cab bottom and wheel arch smoothly connected to the lower panels.
    patch(108,18,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u),edge=side(s,z,lower(z));return [edge[0]*v,THREE.MathUtils.lerp(-.11,edge[1],THREE.MathUtils.smoothstep(v,.60,1)),z];},chassis,s>0);
    tube(Array.from({length:53},(_,i):Point=>{const a=i/52*Math.PI,z=THREE.MathUtils.clamp(-1.12+.64*Math.cos(a),z0,z1);return side(s,z,Math.max(.02,-.28+.72*Math.sin(a)),.013);}),.038,trim,64);
    // Cab windows follow the sculpted side; polished seals and B pillar.
    const windows=[[-1.55,-.77,1.08,1.73],[-.67,-.38,1.30,1.73]];
    for(const [a,b,y0,y1] of windows){
      patch(32,18,(u,v)=>{const z=THREE.MathUtils.lerp(a,b,u);return side(s,z,THREE.MathUtils.lerp(y0+.08*u,y1,v),.009);},m.glass,s>0);
      const border:Point[]=[];
      for(let i=0;i<18;i++)border.push(side(s,THREE.MathUtils.lerp(a,b,i/17),y1,.016));
      for(let i=1;i<13;i++)border.push(side(s,b,THREE.MathUtils.lerp(y1,y0+.08,i/12),.016));
      for(let i=1;i<18;i++){const u=1-i/17;border.push(side(s,THREE.MathUtils.lerp(a,b,u),y0+.08*u,.016));}
      for(let i=1;i<12;i++)border.push(side(s,a,THREE.MathUtils.lerp(y0,y1,i/12),.016));
      tube(border,.015,trim,72,true);
    }
    // Door seam, recessed handle and opening step well.
    tube([side(s,-.74,1.79,.009),side(s,-.71,1.25,.009),side(s,-.70,.69,.009),side(s,-.57,.48,.009),side(s,-.22,.47,.009),side(s,-.16,.65,.009),side(s,-.16,1.23,.009),side(s,-.16,1.79,.009)],.007,black,56);
    box([.039,.044,.19],side(s,-.50,.95,.023),black,.012);
    box([.032,.024,.143],side(s,-.50,.95,.043),silver,.007);
    for(let i=0;i<3;i++){
      const y=.16+i*.18;
      box([.24,.058,.42],[s*.98,y,-.28],trim,.013);
      box([.20,.025,.37],[s*1.00,y+.037,-.28],deck,.008);
      for(let j=0;j<6;j++)box([.15,.011,.014],[s*1.006,y+.056,-.43+j*.058],black,.003);
    }
    // Large articulated main and wide-angle mirror housings, with two supports.
    tube([[s*.84,1.56,-1.47],[s*1.14,1.57,-1.49],[s*1.18,1.38,-1.48]],.029,trim,24);
    tube([[s*.90,1.11,-1.49],[s*1.15,1.10,-1.51],[s*1.18,1.21,-1.48]],.025,trim,20);
    box([.21,.45,.17],[s*1.15,1.38,-1.48],trim,.038);
    box([.174,.365,.021],[s*1.15,1.405,-1.384],silver,.019);
    box([.174,.089,.027],[s*1.15,1.166,-1.382],silver,.016);
    box([.036,.064,.13],side(s,-1.48,.61,.030),amber,.009);
  }
  patch(104,48,(u,v)=>top(THREE.MathUtils.lerp(z0,z1,u),v*2-1),paint);
  for(const z of [z0,z1])patch(48,46,(u,v)=>end(z,u*2-1,v),paint,z===z0);
  // Large front windscreen with curved side margins; real PBR dark glass.
  function wind(u:number,v:number,offset=-.016):Point{
    const y=THREE.MathUtils.lerp(1.055+.045*u*u,1.65-.035*u*u,v);
    return [u*side(1,z0,y)[0]*.91,y,z0+offset];
  }
  patch(34,58,(u,v)=>wind(u*2-1,v),m.glass,true);
  for(const v of [0,1])tube(Array.from({length:33},(_,i)=>wind(i/16-1,v,-.025)),.020,trim,48);
  for(const s of [-1,1]){
    tube(Array.from({length:24},(_,i)=>wind(s,i/23,-.025)),.020,trim,32);
    tube([wind(s*.15,.06,-.035),wind(s*.58,.35,-.035)],.013,black,18);
    tube([wind(s*.15,.06,-.037),wind(s*.31,.18,-.037)],.021,black,12);
  }
  box([1.54,.075,.15],[0,1.69,-1.788],trim,.021);
  // Front fascia: split mesh grille, chrome badge, fog lamps and bumper.
  box([1.55,.65,.08],[0,.66,-1.795],black,.055);
  for(let i=0;i<10;i++)box([1.42,.022,.038],[0,.38+i*.056,-1.855],chassis,.005);
  for(let i=-6;i<=6;i++)box([.014,.56,.019],[i*.103,.64,-1.879],trim,.003);
  box([1.46,.050,.055],[0,.96,-1.844],silver,.009);
  box([1.70,.20,.14],[0,.147,-1.785],trim,.046);
  box([.74,.073,.12],[0,.053,-1.822],silver,.019);
  box([.42,.12,.038],[0,.144,-1.865],silver,.013);
  for(const s of [-1,1]){
    box([.34,.21,.08],[s*.68,.29,-1.794],black,.026);
    box([.28,.070,.047],[s*.68,.323,-1.851],m.lamp,.014);
    box([.20,.043,.039],[s*.68,.237,-1.851],m.lamp,.009);
    box([.075,.064,.037],[s*.80,.243,-1.851],amber,.009);
    box([.23,.04,.05],[s*.68,1.70,-1.795],silver,.012);
    // Rear-cab grab handles, coiled hoses and ventilation grilles.
    tube([[s*.63,.81,z1+.02],[s*.75,.85,z1+.060],[s*.75,1.28,z1+.065],[s*.63,1.32,z1+.02]],.021,m.metal,28);
    box([.22,.39,.075],[s*.61,1.48,z1+.038],trim,.024);
    for(let i=0;i<8;i++)box([.17,.014,.025],[s*.61,1.34+i*.040,z1+.089],silver,.004);
  }
  // Roof air deflector and horns; both are attached to the cab structure.
  const df0=-1.05,df1=-.10;
  function deflector(z:number,u:number,v:number):Point{
    const t=(z-df0)/(df1-df0),w=THREE.MathUtils.lerp(.55,.79,t);
    const base=1.99-.035*u*u;
    const rise=.025+.18*THREE.MathUtils.smoothstep(t,0,1);
    return [u*w,base+v*rise*(.72+.28*Math.sqrt(Math.max(0,1-u*u))),z];
  }
  patch(48,44,(u,v)=>deflector(THREE.MathUtils.lerp(df0,df1,u),v*2-1,1),paint);
  for(const s of [-1,1])patch(48,12,(u,v)=>deflector(THREE.MathUtils.lerp(df0,df1,u),s,v),paint,s>0);
  for(const z of [df0,df1])patch(44,14,(u,v)=>deflector(z,u*2-1,v),paint,z===df0);
  patch(36,24,(u,v)=>deflector(THREE.MathUtils.lerp(df0,df1,u),v*2-1,0),paint,true);
  for(const s of [-1,1]){
    const horn=mesh(new VehicleCylinderGeometry(.026,.052,.25,32,1,true),m.metal,[s*.60,1.999,-1.08]);horn.rotation.x=Math.PI/2;
    rod([s*.60,1.94,-1.05],[s*.60,2.00,-1.05],.016,trim,16);
  }
  // A full closed tractor chassis, not an open truck body with a missing floor.
  box([1.28,.135,3.54],[0,-.106,.02],chassis,.041);
  for(const s of [-1,1]){
    box([.15,.17,3.60],[s*.53,.04,.02],trim,.028);
    for(const z of [-1.40,-.64,.15,.86,1.55])box([.19,.04,.16],[s*.53,-.193,z],deck,.010);
    // Twin horizontal fuel/air reservoirs under the catwalk.
    const tank=mesh(new VehicleCylinderGeometry(.19,.19,.70,48,1),m.metal,[s*.76,.22,.33]);tank.rotation.x=Math.PI/2;
    ellipsoid([s*.76,.22,-.015],[.19,.19,.07],m.metal,32);
    ellipsoid([s*.76,.22,.675],[.19,.19,.07],m.metal,32);
    for(const z of [.10,.55]){
      const strap=ring(.193,.024,[s*.76,.22,z],trim,48);
      strap.rotation.set(0,0,0);
    }
    box([.12,.09,.63],[s*.75,.014,.33],trim,.019);
    box([.06,.08,.08],[s*.76,.427,.45],silver,.012);
    // True curved rear wheel mudguard and rectangular rubber mudflap.
    patch(64,20,(u,v)=>{const a=THREE.MathUtils.lerp(-.15,Math.PI+.15,u);return [s*THREE.MathUtils.lerp(.77,1.19,v),-.28+.60*Math.sin(a),1.15+.62*Math.cos(a)];},trim,s>0);
    patch(64,16,(u,v)=>{const a=THREE.MathUtils.lerp(-.15,Math.PI+.15,u);return [s*THREE.MathUtils.lerp(.77,1.19,v),-.28+.575*Math.sin(a),1.15+.595*Math.cos(a)];},trim,s<0);
    for(const x of [.78,1.18])tube(Array.from({length:43},(_,i):Point=>{const a=THREE.MathUtils.lerp(-.15,Math.PI+.15,i/42);return [s*x,-.28+.60*Math.sin(a),1.15+.62*Math.cos(a)];}),.022,trim,44);
    box([.39,.31,.045],[s*.97,-.092,1.75],black,.012);
    box([.28,.125,.11],[s*.72,.152,1.76],trim,.023);
    box([.20,.067,.041],[s*.72,.174,1.833],m.red,.016);
    box([.056,.058,.041],[s*.84,.174,1.832],amber,.009);
  }
  for(const z of [-1.31,-.42,.28,1.15,1.68])box([1.15,.105,.15],[0,.00,z],chassis,.022);
  box([1.39,.14,.12],[0,.071,1.78],trim,.027);
  box([.40,.10,.043],[0,.119,1.853],silver,.012);
  // Coupling deck and a real notched fifth-wheel plate.
  box([1.41,.077,1.50],[0,.325,.92],deck,.023);
  for(let i=0;i<12;i++)for(let j=0;j<5;j++){
    const z=.23+i*.117,x=(j-2)*.24;
    if(z>.52&&z<1.38&&Math.abs(x)<.48)continue;
    box([.15,.012,.022],[x,.373,z],silver,.003).rotation.y=(i+j)%2===0?.55:-.55;
  }
  box([.85,.13,.69],[0,.407,.94],chassis,.036);
  const shape=new THREE.Shape();
  shape.moveTo(-.52,.10);shape.lineTo(-.48,-.35);shape.lineTo(-.29,-.48);shape.lineTo(.29,-.48);
  shape.lineTo(.48,-.35);shape.lineTo(.52,.10);shape.lineTo(.39,.41);shape.lineTo(.13,.41);
  shape.lineTo(.065,.13);shape.quadraticCurveTo(0,.01,-.065,.13);shape.lineTo(-.13,.41);shape.lineTo(-.39,.41);shape.closePath();
  const plate=new VehicleExtrudeGeometry(shape,{depth:.07,bevelEnabled:true,bevelThickness:.016,bevelSize:.014,bevelSegments:4,steps:1,curveSegments:20});
  const coupling=mesh(plate,chassis,[0,.49,.93]);coupling.rotation.x=-Math.PI/2;coupling.rotation.z=Math.PI;
  for(const s of [-1,1]){
    for(const z of [.63,1.28])box([.11,.03,.13],[s*.38,.53,z],silver,.011);
    // Helical flexible hoses behind the cab. Tube geometry is connected to deck.
    const points:Point[]=[];
    for(let i=0;i<=100;i++){const t=i/100,a=t*Math.PI*10;points.push([s*.22+Math.cos(a)*.045,1.13-t*.66+Math.sin(a)*.045,.18+t*.47]);}
    tube(points,.015,s<0?m.marker:trim,90);
  }
  box([.35,.17,.50],[0,-.166,1.09],chassis,.030);
  tube([[.23,-.18,-.87],[.23,-.18,.15],[.36,-.18,.80],[.36,-.16,1.69]],.034,m.metal,42);
  body.userData.truckCabOver=true;body.userData.truckCoupling=true;
}
export function createTruckWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,box,ring}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.91;
  const rim=new THREE.MeshStandardMaterial({name:'metal',color:'#878f95',metalness:.86,roughness:.37,normalScale:new THREE.Vector2(.30,.30)});
  const profile=[[.56,-.92],[.73,-1],[.93,-.90],[1,-.60],[1,.60],[.93,.90],[.73,1],[.56,.92],[.56,-.92]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    const disc=mesh(new VehicleCylinderGeometry(r*.65,r*.65,.040,64),rim,[x,0,0]);disc.rotation.z=Math.PI/2;
    const hub=mesh(new VehicleCylinderGeometry(r*.26,r*.26,.08,48),metal,[s*w*.49,0,0]);hub.rotation.z=Math.PI/2;
    ring(r*.65,.019,[s*w*.51,0,0],metal,64).rotation.y=Math.PI/2;
    ring(r*.27,.013,[s*w*.62,0,0],rim,48).rotation.y=Math.PI/2;
    for(let i=0;i<10;i++){
      const a=i/10*Math.PI*2;
      const hole=mesh(new THREE.CircleGeometry(.033,24),rubber,[s*w*.495,Math.cos(a)*r*.47,Math.sin(a)*r*.47]);hole.rotation.y=s*Math.PI/2;
      const lug=mesh(new VehicleCylinderGeometry(.021,.021,.029,12),metal,[s*w*.55,Math.cos(a)*r*.32,Math.sin(a)*r*.32]);lug.rotation.z=Math.PI/2;
    }
  }
  // Dense shoulder tread and two longitudinal grooves.
  for(let i=0;i<42;i++)for(const s of [-1,1]){
    const a=i/42*Math.PI*2+s*.037;
    box([w*.36,.013,.049],[w*.22*s,Math.cos(a)*(r-.008),Math.sin(a)*(r-.008)],rubber,.004).rotation.x=a+s*.18;
  }
  for(const x of [-w*.16,w*.16])ring(r-.011,.009,[x,0,0],rubber,64).rotation.y=Math.PI/2;
  batchModel(root,true);const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
