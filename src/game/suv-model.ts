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

/** A modern four-door SUV. The swept upper cabin, sculpted wings and closed
 * underside are independent of the shared physical chassis. */
export function addSuvBody(body:THREE.Group,m:Materials){
  const {mesh,box,patch,tube,rod,ellipsoid}=builder(body);
  const paint=m.paint;paint.metalness=.68;paint.roughness=.28;paint.flatShading=false;paint.normalScale.set(.27,.27);
  const trim=m.dark;trim.color.set('#20272b');trim.metalness=.19;trim.roughness=.60;trim.flatShading=false;
  m.metal.color.set('#bbc3c9');m.metal.metalness=.85;m.metal.roughness=.30;
  m.glass.color.set('#18343f');m.glass.roughness=.16;m.glass.metalness=.43;
  const black=new THREE.MeshStandardMaterial({name:'trim',color:'#101719',roughness:.48,metalness:.18});
  const roof=new THREE.MeshStandardMaterial({name:'paint',color:'#222a2e',roughness:.25,metalness:.55,normalScale:new THREE.Vector2(.20,.20)});
  const floor=new THREE.MeshStandardMaterial({name:'metal',color:'#394247',roughness:.66,metalness:.63,normalScale:new THREE.Vector2(.32,.32)});
  const bright=new THREE.MeshStandardMaterial({name:'metal',color:'#727a82',metalness:.89,roughness:.31});
  // Longitudinal stations: z, fender half-width, shoulder and bonnet.
  const stations=[[-1.85,.76,.53,.63],[-1.64,.94,.62,.75],[-1.15,1.04,.71,.81],[-.65,.96,.72,.81],[-.32,.93,.70,.79],[.47,.96,.72,.80],[1.14,1.03,.75,.83],[1.58,.99,.69,.76],[1.82,.83,.57,.65]];
  const z0=-1.85,z1=1.82;
  function sample(z:number,c:number){
    let i=0;while(i<stations.length-2&&z>stations[i+1][0])i++;
    const a=stations[i],b=stations[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(stations[j+1][c]-stations[j][c])/(stations[j+1][0]-stations[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===stations.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  function lower(z:number){
    let y=-.13;for(const axle of [-1.12,1.15]){
      const t=(z-axle)/.62;if(Math.abs(t)<1)y=Math.max(y,-.28+.71*Math.sqrt(1-t*t));
    }return y;
  }
  function side(s:number,z:number,y:number,offset=0):Point{
    const v=THREE.MathUtils.clamp((y-lower(z))/Math.max(.05,sample(z,2)-lower(z)),0,1);
    return [s*(sample(z,1)*(.945+.055*Math.sin(v*Math.PI))+.018*Math.sin(v*Math.PI*2)+offset),y,z];
  }
  function deck(z:number,x:number,lift=0):Point{
    return [side(1,z,sample(z,2))[0]*x,sample(z,2)+(sample(z,3)-sample(z,2))*Math.pow(Math.max(0,1-x*x),.60)+lift,z];
  }
  for(const s of [-1,1]){
    patch(144,24,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u);return side(s,z,THREE.MathUtils.lerp(lower(z),sample(z,2),v));},paint,s>0);
    // Thick black wheel arch cladding follows real open wheel wells.
    for(const axle of [-1.12,1.15]){
      tube(Array.from({length:55},(_,i):Point=>{
        const a=i*Math.PI/54,z=axle+.62*Math.cos(a);
        return side(s,z,Math.max(-.13,-.28+.71*Math.sin(a)),.016);
      }),.047,trim,64);
    }
    patch(120,7,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u);return side(s,z,lower(z)+v*.075,.009);},trim,s>0);
    // Lower sill, four doors and recessed flush handles.
    box([.13,.09,1.14],[s*.89,-.075,.015],trim,.035);
    box([.058,.026,1.08],[s*.951,-.05,.015],bright,.009);
    for(const z of [-.61,.39,1.36]){
      tube([side(s,z,sample(z,2)-.018,.006),side(s,z+.008,.54,.008),side(s,z-.012,Math.max(.18,lower(z)+.055),.010)],.006,black,20);
    }
    for(const z of [-.26,.79]){
      const p=side(s,z,.61,.016);
      box([.042,.059,.21],p,black,.012);
      box([.036,.025,.166],[p[0]+s*.019,p[1]+.01,p[2]],bright,.007);
    }
    tube(Array.from({length:46},(_,i)=>{const z=THREE.MathUtils.lerp(-.61,1.51,i/45);return side(s,z,sample(z,2)-.075,.009);}),.008,paint,54);
    rod([s*.79,.79,-.67],[s*1.04,.91,-.61],.035,trim,24);
    ellipsoid([s*1.075,.94,-.61],[.143,.075,.123],paint,40);
    ellipsoid([s*1.075,.94,-.512],[.116,.050,.018],bright,32);
    box([.025,.028,.12],[s*1.199,.927,-.62],m.lamp,.006);
    // Closed belly and curved arch liners; no invisible faces during flips.
    patch(144,20,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u),edge=side(s,z,lower(z));return [edge[0]*v,THREE.MathUtils.lerp(-.13,edge[1],THREE.MathUtils.smoothstep(v,.66,1)),z];},floor,s>0);
    box([.105,.075,2.95],[s*.52,-.15,0],trim,.02);
    tube([[s*.22,-.17,-.87],[s*.22,-.19,-.25],[s*.29,-.18,.48],[s*.60,-.16,1.66]],.035,m.metal,40);
    box([.34,.075,.51],[s*.43,-.16,1.23],floor,.025);
  }
  for(const z of [z0,z1])patch(48,22,(u,v)=>{
    const x=u*2-1;return [THREE.MathUtils.lerp(side(1,z,lower(z))[0],side(1,z,sample(z,2))[0],v)*x,THREE.MathUtils.lerp(lower(z),deck(z,x)[1],v),z];
  },paint,z===z0);
  patch(148,48,(u,v)=>deck(THREE.MathUtils.lerp(z0,z1,u),v*2-1),paint);
  box([.83,.07,.87],[0,-.17,-.87],trim,.035);
  box([.72,.07,.69],[0,-.17,.23],floor,.025);
  for(const z of [-1.43,-.50,.48,1.47])box([1.13,.055,.11],[0,-.155,z],floor,.015);
  // Upper cabin: continuously tapered glasshouse with a gently falling roof.
  const cabin=[[-.88,.84,.80,.85],[-.68,.78,1.05,1.15],[-.43,.715,1.37,1.48],[-.05,.70,1.44,1.53],[.68,.72,1.43,1.51],[1.19,.695,1.35,1.43],[1.44,.76,1.14,1.22],[1.63,.825,.74,.79]];
  const cz0=cabin[0][0],cz1=cabin[cabin.length-1][0];
  function cs(z:number,c:number){
    let i=0;while(i<cabin.length-2&&z>cabin[i+1][0])i++;
    const a=cabin[i],b=cabin[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(cabin[j+1][c]-cabin[j][c])/(cabin[j+1][0]-cabin[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(j);if(j===cabin.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  function cabinSide(s:number,z:number,v:number,off=0):Point{
    const y=THREE.MathUtils.lerp(sample(z,2)-.035,cs(z,2),v),x=THREE.MathUtils.lerp(side(1,z,sample(z,2))[0]*.91,cs(z,1),v);
    return [s*(x+off),y,z];
  }
  function cabinTop(z:number,u:number,lift=0):Point{
    return [cs(z,1)*u,cs(z,2)+(cs(z,3)-cs(z,2))*Math.pow(Math.max(0,1-u*u),.58)+lift,z];
  }
  for(const s of [-1,1]){
    patch(100,20,(u,v)=>cabinSide(s,THREE.MathUtils.lerp(cz0,cz1,u),v),paint,s>0);
    for(const [a,b] of [[-.67,-.05],[.02,.71],[.78,1.30]]){
      patch(38,16,(u,v)=>{const z=THREE.MathUtils.lerp(a,b,u);return cabinSide(s,z,THREE.MathUtils.lerp(.12,.89,v),.006);},m.glass,s>0);
      tube(Array.from({length:24},(_,i)=>cabinSide(s,THREE.MathUtils.lerp(a,b,i/23),.90,.013)),.014,trim,32);
    }
    tube(Array.from({length:40},(_,i)=>cabinSide(s,THREE.MathUtils.lerp(-.70,1.37,i/39),.11,.014)),.016,bright,48);
    // Long polished rails, curved into meaningful roof mounting points.
    tube([cabinTop(-.29,s*.76,.018),cabinTop(-.17,s*.76,.081),cabinTop(.67,s*.76,.081),cabinTop(1.05,s*.76,.020)],.025,m.metal,48);
    for(const z of [-.28,1.04])box([.08,.055,.14],cabinTop(z,s*.76,.024),trim,.015);
  }
  // Real separate front and rear glazing, black panoramic roof and pillar lines.
  for(const [a,b,mat] of [[cz0,-.81,paint],[-.81,-.43,m.glass],[-.43,-.32,paint],[-.32,1.15,roof],[1.15,1.23,paint],[1.23,1.57,m.glass],[1.57,cz1,paint]] as const)
    patch(Math.max(10,Math.ceil((b-a)*56)),44,(u,v)=>cabinTop(THREE.MathUtils.lerp(a,b,u),v*2-1),mat);
  for(const z of [-.81,-.43,-.32,1.15,1.23,1.57])tube(Array.from({length:29},(_,i)=>cabinTop(z,i/14-1,.006)),.010,black,40);
  for(const s of [-1,1])tube([cabinTop(-.79,s*.15,.012),cabinTop(-.61,s*.54,.012)],.014,trim,18);
  for(const z of [cz0,cz1])patch(44,13,(u,v)=>{const x=u*2-1;return [cs(z,1)*x,THREE.MathUtils.lerp(sample(z,2)-.035,cabinTop(z,x)[1],v),z];},paint,z===cz0);
  box([1.36,.065,.24],[0,1.39,1.24],roof,.028);
  box([.68,.030,.036],[0,1.40,1.357],m.red,.008);
  // Wide modern nose with a sculpted grille, honeycomb-like horizontal bars,
  // slim LED light signatures and silver lower skid plate.
  box([1.60,.19,.16],[0,.055,-1.80],trim,.043);
  box([1.02,.27,.078],[0,.36,-1.862],black,.041);
  for(let i=0;i<7;i++)box([.91,.013,.028],[0,.245+i*.037,-1.911],bright,.004);
  for(let i=-5;i<=5;i++)box([.017,.224,.022],[i*.082,.36,-1.914],trim,.004);
  box([.76,.062,.14],[0,.004,-1.84],m.metal,.018);
  box([.39,.11,.043],[0,.13,-1.915],bright,.012);
  for(const s of [-1,1]){
    box([.40,.15,.105],[s*.65,.52,-1.82],black,.043);
    box([.35,.052,.043],[s*.65,.556,-1.881],m.lamp,.013);
    box([.065,.095,.044],[s*.81,.50,-1.881],m.lamp,.013);
    box([.29,.17,.047],[s*.67,.17,-1.875],black,.028);
    for(let i=0;i<3;i++)box([.23,.013,.02],[s*.67,.116+i*.047,-1.909],bright,.004);
    tube(Array.from({length:35},(_,i)=>deck(THREE.MathUtils.lerp(-1.69,-.88,i/34),s*.62,.008)),.015,paint,44);
    // Rear L-shaped light clusters with a genuine red baked-emission lens.
    box([.40,.14,.08],[s*.65,.54,1.82],black,.030);
    box([.36,.065,.045],[s*.65,.57,1.873],m.red,.014);
    box([.08,.12,.045],[s*.79,.51,1.873],m.red,.015);
    box([.20,.045,.036],[s*.62,.47,1.87],bright,.008);
    const exhaust=mesh(new VehicleCylinderGeometry(.076,.076,.14,44,1,true),m.metal,[s*.59,.02,1.80]);exhaust.rotation.x=Math.PI/2;
    mesh(new THREE.CircleGeometry(.065,44),black,[s*.59,.02,1.863]);
  }
  box([1.53,.16,.17],[0,.095,1.79],trim,.045);
  box([.77,.062,.135],[0,.005,1.81],m.metal,.020);
  box([.43,.12,.038],[0,.34,1.853],bright,.012);
  box([.26,.04,.034],[0,.69,1.827],black,.007);
  box([.05,.055,.04],[0,.742,1.827],m.metal,.009);
  tube([[-.59,.78,1.73],[0,.80,1.745],[.59,.78,1.73]],.011,black,24);
  body.userData.suvDoors=4;
}

export function createSuvWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,box,rod,ring}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.89;
  const rim=new THREE.MeshStandardMaterial({name:'metal',color:'#5d646b',metalness:.88,roughness:.30});
  const red=new THREE.MeshStandardMaterial({name:'paint',color:'#c33b2c',metalness:.38,roughness:.47});
  const profile=[[.60,-.94],[.75,-1],[.92,-.94],[1,-.60],[1,.60],[.92,.94],[.75,1],[.60,.94],[.60,-.94]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    const hub=mesh(new VehicleCylinderGeometry(r*.23,r*.23,.06,48),rim,[s*w*.49,0,0]);hub.rotation.z=Math.PI/2;
    const brake=mesh(new VehicleCylinderGeometry(r*.62,r*.62,.035,64),metal,[s*w*.26,0,0]);brake.rotation.z=Math.PI/2;
    ring(r*.70,.024,[x,0,0],metal,72).rotation.y=Math.PI/2;
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2;
      for(const wing of [-1,1]){
        const b=a+wing*.16;
        rod([x,Math.cos(a)*r*.19,Math.sin(a)*r*.19],[x,Math.cos(b)*r*.68,Math.sin(b)*r*.68],.030,rim,20);
      }
      const lug=mesh(new VehicleCylinderGeometry(.023,.023,.024,12),metal,[s*w*.53,Math.cos(a)*r*.13,Math.sin(a)*r*.13]);lug.rotation.z=Math.PI/2;
    }
    box([.045,.10,.18],[s*w*.29,r*.48,0],red,.016);
  }
  // Real tread ridges in two shoulder bands, within the common tyre radius.
  for(let i=0;i<40;i++)for(const s of [-1,1]){
    const a=i/40*Math.PI*2+s*.037;
    box([w*.36,.012,.051],[w*.22*s,Math.cos(a)*(r-.008),Math.sin(a)*(r-.008)],rubber,.004).rotation.x=a+s*.18;
  }
  batchModel(root,true);const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
