import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry,vehicleSegments } from './vehicle-detail';
import type { VehicleSpec } from './vehicles';
import { batchModel } from './trail-models';
import { emissiveMaterial } from './emissive';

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

/** A fictional Portuguese-inspired four-door patrol saloon.
 * Blue emergency lamps are visual only and use the existing light update. */
export function addPoliceBody(body:THREE.Group,m:Materials){
  const {box,patch,tube,rod,ellipsoid}=builder(body);
  const white=new THREE.MeshStandardMaterial({name:'paint',color:'#f4f4ed',metalness:.27,roughness:.36,normalScale:new THREE.Vector2(.29,.29)});
  const blue=m.paint;blue.metalness=.42;blue.roughness=.35;blue.flatShading=false;blue.normalScale.set(.27,.27);
  const trim=m.dark;trim.color.set('#202a30');trim.roughness=.65;trim.metalness=.15;trim.flatShading=false;
  m.metal.color.set('#acb9c1');m.metal.metalness=.82;m.metal.roughness=.31;
  m.glass.color.set('#25414f');m.glass.roughness=.17;m.glass.metalness=.39;
  const black=new THREE.MeshStandardMaterial({name:'trim',color:'#10171b',roughness:.62});
  const floor=new THREE.MeshStandardMaterial({name:'metal',color:'#384348',metalness:.66,roughness:.65,normalScale:new THREE.Vector2(.31,.31)});
  const letters=new THREE.MeshStandardMaterial({color:'#fffdf3',roughness:.56});
  const amber=new THREE.MeshStandardMaterial({name:'marker',color:'#e4a032',emissive:'#ff9d24',emissiveIntensity:.3,roughness:.38});
  const left=emissiveMaterial('#1965ff',2.2,'emergency-left'),right=emissiveMaterial('#2f8dff',2.2,'emergency-right');
  // z, half width, shoulder, centre of bonnet/boot. Four-door saloon profile.
  const stations=[[-1.85,.78,.47,.56],[-1.66,.94,.55,.65],[-1.12,1.02,.64,.70],[-.65,.96,.65,.71],[-.24,.94,.64,.68],[.34,.94,.65,.69],[.92,.98,.67,.72],[1.16,1.03,.67,.72],[1.53,.96,.61,.66],[1.81,.83,.50,.58]];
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
    let y=-.13;for(const axle of [-1.12,1.15]){const t=(z-axle)/.615;if(Math.abs(t)<1)y=Math.max(y,-.28+.70*Math.sqrt(1-t*t));}
    return y;
  }
  function side(s:number,z:number,y:number,offset=0):Point{
    const v=THREE.MathUtils.clamp((y-lower(z))/Math.max(.05,sample(z,2)-lower(z)),0,1);
    return [s*(sample(z,1)*(.95+.05*Math.sin(v*Math.PI*.72))+.015*Math.sin(v*Math.PI)+offset),y,z];
  }
  function deck(z:number,u:number,lift=0):Point{
    return [side(1,z,sample(z,2))[0]*u,sample(z,2)+(sample(z,3)-sample(z,2))*Math.pow(Math.max(0,1-u*u),.58)+lift,z];
  }
  const glyphs:Record<string,number[][][]> = {
    P:[[[0,0],[0,1],[.70,1],[1,.83],[1,.65],[.70,.52],[0,.52]]],
    O:[[[.2,0],[0,.2],[0,.8],[.2,1],[.8,1],[1,.8],[1,.2],[.8,0],[.2,0]]],
    L:[[[0,1],[0,0],[1,0]]],
    'Í':[[[.5,0],[.5,1]],[[.26,1.13],[.65,1.32]]],
    C:[[[1,.84],[.8,1],[.2,1],[0,.8],[0,.2],[.2,0],[.8,0],[1,.16]]],
    I:[[[.5,0],[.5,1]]],
    A:[[[0,0],[.5,1],[1,0]],[[.23,.42],[.77,.42]]]
  };
  function wording(h:number,point:(x:number,y:number)=>Point,mat:THREE.Material){
    let i=0;for(const ch of 'POLÍCIA'){
      for(const path of glyphs[ch])for(let n=1;n<path.length;n++){
        const [ax,ay]=path[n-1],[bx,by]=path[n];
        rod(point(i*h*.83+ax*h*.56,ay*h),point(i*h*.83+bx*h*.56,by*h),h*.052,mat,10);
      }i++;
    }
  }
  for(const s of [-1,1]){
    patch(144,26,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u);return side(s,z,THREE.MathUtils.lerp(lower(z),sample(z,2),v));},white,s>0);
    for(const axle of [-1.12,1.15])tube(Array.from({length:53},(_,i):Point=>{const a=i/52*Math.PI,z=axle+.615*Math.cos(a);
      return side(s,z,Math.max(-.13,-.28+.7*Math.sin(a)),.009);}),.021,white,64);
    // Mapped blue, white and silver livery, following the original curved body.
    patch(120,12,(u,v)=>{const z=THREE.MathUtils.lerp(-1.59,1.61,u);
      const lo=Math.max(lower(z)+.014,sample(z,2)-.24),hi=sample(z,2)-.016;
      return side(s,z,THREE.MathUtils.lerp(lo,Math.max(lo+.006,hi),v),.010);
    },blue,s>0);
    patch(100,5,(u,v)=>{const z=THREE.MathUtils.lerp(-1.53,1.56,u),y=sample(z,2)-.026+v*.025;return side(s,z,y,.016);},m.metal,s>0);
    // The white text is actual geometry, readable on both sides.
    wording(.13,(x,y)=>side(s,(s>0?.20:-.52)-s*x,.425+y,.024),letters);
    // Rear quarter checkers and blue bumper stripes.
    for(let i=0;i<5;i++)for(let row=0;row<2;row++)if((i+row)%2===0)patch(4,4,(u,v)=>{
      const z=THREE.MathUtils.lerp(1.34+i*.050,1.34+(i+1)*.050,u),y=.26+row*.055+v*.055;
      return side(s,z,Math.max(lower(z)+.018,y),.016);
    },blue,s>0);
    for(const z of [-.65,.27,.87]){
      const y=sample(z,2)-.018;
      tube([side(s,z,y,.017),side(s,z+.01,.38,.015),side(s,z-.005,Math.max(lower(z)+.05,.05),.012)],.006,trim,22);
    }
    for(const z of [-.35,.58]){
      box([.037,.033,.17],side(s,z,.606,.025),trim,.010);
      box([.029,.018,.13],side(s,z,.608,.046),m.metal,.006);
    }
    box([.13,.061,1.11],[s*.86,-.10,.02],trim,.019);
    rod([s*.76,.69,-.55],[s*1.01,.79,-.56],.024,trim,20);
    const mirror=ellipsoid([s*1.055,.81,-.55],[.15,.067,.10],white,36);mirror.rotation.y=s*.15;
    ellipsoid([s*1.055,.81,-.469],[.117,.048,.019],m.metal,32);
    patch(144,20,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u),edge=side(s,z,lower(z));return [edge[0]*v,THREE.MathUtils.lerp(-.13,edge[1],THREE.MathUtils.smoothstep(v,.67,1)),z];},floor,s>0);
    box([.10,.065,2.95],[s*.52,-.151,0],trim,.019);
    tube([[s*.22,-.17,-.87],[s*.22,-.19,-.25],[s*.31,-.18,.54],[s*.50,-.16,1.64]],.031,m.metal,38);
    box([.34,.067,.50],[s*.41,-.157,1.24],floor,.024);
  }
  patch(138,46,(u,v)=>deck(THREE.MathUtils.lerp(z0,z1,u),v*2-1),white);
  // Narrow navy panel on bonnet and boot, not a generic all-blue body.
  patch(48,28,(u,v)=>{const z=THREE.MathUtils.lerp(-1.78,-.75,u),w=THREE.MathUtils.lerp(.48,.53,u);return deck(z,(v*2-1)*w,.008);},blue);
  patch(32,28,(u,v)=>deck(THREE.MathUtils.lerp(1.20,1.76,u),(v*2-1)*.56,.008),blue);
  wording(.14,(x,y)=>{const z=-1.52+y;return deck(z,(.38-x)/side(1,z,sample(z,2))[0],.021);},letters);
  for(const z of [z0,z1])patch(48,24,(u,v)=>{
    const x=u*2-1;return [THREE.MathUtils.lerp(side(1,z,lower(z))[0],side(1,z,sample(z,2))[0],v)*x,THREE.MathUtils.lerp(lower(z),deck(z,x)[1],v),z];
  },white,z===z0);
  box([.76,.066,.78],[0,-.165,-.88],trim,.030);box([.64,.06,.64],[0,-.165,.22],floor,.022);
  for(const z of [-1.38,-.48,.52,1.43])box([1.13,.052,.11],[0,-.154,z],floor,.015);
  // Four-door roof and real separate side, windscreen and rear window surfaces.
  const cabin=[[-.78,.79,.62,.74],[-.58,.73,.96,1.08],[-.32,.68,1.21,1.35],[-.03,.66,1.28,1.39],[.57,.67,1.28,1.40],[.86,.70,1.22,1.33],[1.09,.75,.98,1.09],[1.34,.84,.64,.72]];
  const cz0=cabin[0][0],cz1=cabin[cabin.length-1][0],cs=(z:number,c:number)=>interpolate(cabin,z,c);
  function cabinSide(s:number,z:number,v:number,offset=0):Point{
    return [s*(THREE.MathUtils.lerp(side(1,z,sample(z,2))[0]*.91,cs(z,1),v)+offset),THREE.MathUtils.lerp(sample(z,2)-.025,cs(z,2),v),z];
  }
  function cabinTop(z:number,u:number,lift=0):Point{
    return [cs(z,1)*u,cs(z,2)+(cs(z,3)-cs(z,2))*Math.pow(Math.max(0,1-u*u),.58)+lift,z];
  }
  for(const s of [-1,1]){
    patch(90,18,(u,v)=>cabinSide(s,THREE.MathUtils.lerp(cz0,cz1,u),v),white,s>0);
    for(const [a,b] of [[-.58,.19],[.26,.94]]){
      patch(42,16,(u,v)=>cabinSide(s,THREE.MathUtils.lerp(a,b,u),THREE.MathUtils.lerp(.13,.88,v),.006),m.glass,s>0);
      tube(Array.from({length:26},(_,i)=>cabinSide(s,THREE.MathUtils.lerp(a,b,i/25),.91,.013)),.014,trim,36);
    }
    tube(Array.from({length:40},(_,i)=>cabinSide(s,THREE.MathUtils.lerp(-.62,1.02,i/39),.11,.013)),.015,trim,48);
  }
  for(const [a,b,mat] of [[cz0,-.72,white],[-.72,-.31,m.glass],[-.31,.84,white],[.84,1.25,m.glass],[1.25,cz1,white]] as const)
    patch(Math.max(10,Math.ceil((b-a)*56)),44,(u,v)=>cabinTop(THREE.MathUtils.lerp(a,b,u),v*2-1),mat);
  for(const z of [-.72,-.31,.84,1.25])tube(Array.from({length:30},(_,i)=>cabinTop(z,i/14.5-1,.006)),.013,trim,40);
  for(const s of [-1,1])tube([cabinTop(-.69,s*.14,.013),cabinTop(-.48,s*.52,.013)],.013,black,20);
  for(const z of [cz0,cz1])patch(44,13,(u,v)=>{const x=u*2-1;return [cs(z,1)*x,THREE.MathUtils.lerp(sample(z,2)-.025,cabinTop(z,x)[1],v),z];},white,z===cz0);
  // Angular modern front light clusters and grille with blue flash segments.
  box([1.59,.12,.15],[0,.036,-1.81],trim,.035);
  box([.99,.23,.070],[0,.28,-1.858],black,.041);
  for(let i=0;i<6;i++)box([.88,.014,.028],[0,.190+i*.035,-1.90],m.metal,.004);
  box([.41,.10,.043],[0,.105,-1.91],white,.012);
  for(const s of [-1,1]){
    box([.39,.14,.10],[s*.66,.45,-1.818],trim,.034);
    box([.33,.055,.045],[s*.66,.46,-1.883],m.lamp,.014);
    box([.065,.082,.043],[s*.80,.43,-1.881],m.lamp,.011);
    box([.058,.031,.038],[s*.80,.365,-1.881],amber,.008);
    box([.27,.13,.048],[s*.65,.17,-1.866],black,.023);
    box([.19,.037,.036],[s*.65,.18,-1.900],s<0?left:right,.008);
    box([.36,.121,.073],[s*.64,.48,1.80],trim,.027);
    box([.31,.055,.045],[s*.64,.49,1.849],m.red,.015);
    box([.090,.043,.039],[s*.73,.424,1.847],m.lamp,.008);
    // Rear blue chevrons and secondary warning lights.
    for(let i=0;i<3;i++)patch(1,1,(u,v)=>[s*(.22+i*.14+u*.14),.17+u*.085+v*.048,1.818],blue,s<0);
    box([.18,.042,.033],[s*.48,.30,1.847],s<0?left:right,.009);
  }
  box([.87,.137,.047],[0,.48,1.801],blue,.020);
  wording(.105,(x,y)=>[-.31+x,.425+y,1.832],letters);
  box([1.52,.13,.135],[0,.048,1.78],trim,.031);
  box([.40,.10,.041],[0,.31,1.842],white,.012);
  // Modeled LED light bar, supported by feet that are fixed to the roof.
  box([1.20,.047,.29],[0,1.396,.10],trim,.021);
  box([1.29,.061,.27],[0,1.44,.10],m.metal,.024);
  for(const s of [-1,1])box([.17,.064,.20],[s*.46,1.373,.10],trim,.015);
  for(let i=0;i<8;i++){
    box([.143,.106,.251],[-.54+i*.154,1.520,.10],i<4?left:right,.023);
  }
  box([.061,.117,.26],[0,1.520,.10],white,.014);
  rod([0,1.31,.77],[0,1.66,.84],.012,trim,16);
  ellipsoid([0,1.66,.84],[.018,.018,.018],black,16);
  body.userData.policeDoors=4;body.userData.policeLightSegments=12;
  return (time:number,reduced:boolean)=>{
    if(reduced){left.emissiveIntensity=.9;right.emissiveIntensity=.9;return;}
    const f=.5+.5*Math.sin(time*Math.PI*2);
    left.emissiveIntensity=.40+2.35*f;right.emissiveIntensity=.40+2.35*(1-f);
  };
}
export function createPoliceWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,ring,rod,ellipsoid}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.91;
  const rim=new THREE.MeshStandardMaterial({name:'metal',color:'#8d99a0',metalness:.82,roughness:.36,normalScale:new THREE.Vector2(.30,.30)});
  const disc=new THREE.MeshStandardMaterial({name:'metal',color:'#666f74',metalness:.65,roughness:.49});
  const profile=[[.64,-.94],[.78,-1],[.94,-.91],[1,-.60],[1,.60],[.94,.91],[.78,1],[.64,.94],[.64,-.94]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    const hub=mesh(new VehicleCylinderGeometry(r*.24,r*.24,.06,48),rim,[s*w*.49,0,0]);hub.rotation.z=Math.PI/2;
    const rotor=mesh(new VehicleCylinderGeometry(r*.63,r*.63,.033,64),disc,[s*w*.27,0,0]);rotor.rotation.z=Math.PI/2;
    ring(r*.70,.021,[x,0,0],metal,72).rotation.y=Math.PI/2;
    for(let i=0;i<6;i++){
      const a=i/6*Math.PI*2;
      for(const wing of [-1,1]){
        const b=a+wing*.14;
        rod([x,Math.cos(a)*r*.20,Math.sin(a)*r*.20],[x,Math.cos(b)*r*.69,Math.sin(b)*r*.69],.026,rim,18);
      }
    }
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2;ellipsoid([s*w*.54,Math.cos(a)*r*.14,Math.sin(a)*r*.14],[.012,.020,.020],metal,14);
    }
  }
  for(const x of [-w*.25,0,w*.25])ring(r-.012,.009,[x,0,0],rubber,64).rotation.y=Math.PI/2;
  batchModel(root,true);const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
