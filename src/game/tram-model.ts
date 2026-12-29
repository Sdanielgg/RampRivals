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
    const geo=new VehicleExtrudeGeometry(shape,{depth:d-b*2,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:4,steps:1});
    geo.translate(0,0,-d/2+b);return mesh(geo,mat,p);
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
  function rod(a:Point,b:Point,r:number,mat:THREE.Material,n=20){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),v=end.clone().sub(start),mid=start.clone().lerp(end,.5);
    const object=mesh(new VehicleCylinderGeometry(r,r,v.length(),n,1),mat,[mid.x,mid.y,mid.z]);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return object;
  }
  function tube(points:Point[],r:number,mat:THREE.Material,n=28){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),n,r,12,false),mat);
  }
  function ring(radius:number,r:number,p:Point,mat:THREE.Material,n=48){
    return mesh(new VehicleTorusGeometry(radius,r,12,n),mat,p);
  }
  function ellipse(p:Point,scale:Point,mat:THREE.Material,n=24){
    const object=mesh(new VehicleSphereGeometry(1,n,Math.max(8,n/2)),mat,p);object.scale.set(...scale);return object;
  }
  return {mesh,box,patch,rod,tube,ring,ellipse};
}

const glyphs:Record<string,number[][][]> = {
 P:[[[0,0],[0,1],[.78,1],[1,.81],[1,.61],[.78,.45],[0,.45]]],
 O:[[[.18,0],[.82,0],[1,.18],[1,.82],[.82,1],[.18,1],[0,.82],[0,.18],[.18,0]]],
 R:[[[0,0],[0,1],[.78,1],[1,.82],[1,.63],[.78,.46],[0,.46]],[[.48,.46],[1,0]]],
 T:[[[0,1],[1,1]],[[.5,1],[.5,0]]],
 E:[[[1,1],[0,1],[0,0],[1,0]],[[0,.5],[.86,.5]]],
 L:[[[0,1],[0,0],[1,0]]],
 C:[[[1,.85],[.78,1],[.2,1],[0,.82],[0,.18],[.2,0],[.78,0],[1,.15]]],
 I:[[[.5,0],[.5,1]]],
 A:[[[0,0],[.5,1],[1,0]],[[.20,.42],[.80,.42]]],
 N:[[[0,0],[0,1],[1,0],[1,1]]],
 F:[[[0,0],[0,1],[1,1]],[[0,.5],[.85,.5]]],
 '1':[[[.25,.78],[.5,1],[.5,0]],[[.18,0],[.82,0]]],
 '2':[[[0,.82],[.2,1],[.8,1],[1,.80],[1,.6],[0,0],[1,0]]],
 '8':[[[.2,0],[.8,0],[1,.18],[1,.36],[.8,.5],[.2,.5],[0,.67],[0,.82],[.2,1],[.8,1],[1,.82],[1,.67],[.8,.5],[.2,.5],[0,.36],[0,.18],[.2,0]]],
};
export const tramLampLayout={front:[.55,.47,-1.80],rear:[.55,.47,1.80]} as const;

/** A compact, historic Portuguese city tram, inspired by Porto's old wooden
 * cars. Closed floor, real window openings and interior with slatted benches.
 * The roof collector is folded low enough to preserve the same scale. */
export function addTramBody(body:THREE.Group,m:Materials){
  const {box,patch,rod,tube,ring,ellipse}=builder(body);
  const yellow=m.paint;yellow.metalness=.20;yellow.roughness=.46;yellow.flatShading=false;yellow.normalScale.set(.22,.22);
  const cream=new THREE.MeshStandardMaterial({name:'paint',color:'#f5e6bf',metalness:.15,roughness:.43,normalScale:new THREE.Vector2(.27,.27)});
  const wood=new THREE.MeshStandardMaterial({name:'paint',color:'#8a4b29',metalness:.04,roughness:.67,normalScale:new THREE.Vector2(.36,.36)});
  const woodLight=new THREE.MeshStandardMaterial({name:'paint',color:'#b7773d',metalness:.04,roughness:.67,normalScale:new THREE.Vector2(.3,.3)});
  const brass=new THREE.MeshStandardMaterial({name:'metal',color:'#c6a269',metalness:.76,roughness:.42,normalScale:new THREE.Vector2(.33,.33)});
  const roof=new THREE.MeshStandardMaterial({name:'metal',color:'#657073',metalness:.50,roughness:.55,normalScale:new THREE.Vector2(.33,.33)});
  const iron=m.dark;iron.color.set('#273236');iron.metalness=.38;iron.roughness=.66;iron.flatShading=false;
  const under=new THREE.MeshStandardMaterial({name:'metal',color:'#40494b',metalness:.67,roughness:.64,normalScale:new THREE.Vector2(.31,.31)});
  const sign=new THREE.MeshStandardMaterial({color:'#244338',roughness:.61});
  const letter=new THREE.MeshStandardMaterial({color:'#ffefc1',roughness:.63});
  m.metal.color.set('#b5bdbe');m.metal.metalness=.77;m.metal.roughness=.38;m.metal.normalScale.set(.35,.35);
  m.glass.color.set('#9bc4ca');m.glass.roughness=.19;m.glass.metalness=.10;
  m.glass.transparent=true;m.glass.opacity=.40;m.glass.depthWrite=false;m.glass.side=THREE.DoubleSide;
  const end=1.69,waist=.67,windowTop=1.36,roofBase=1.51;
  const widthAt=(z:number)=>.91-.17*THREE.MathUtils.smoothstep(Math.abs(z),1.27,end);
  const lower=(z:number)=>{
    let y=-.13;
    for(const axle of [-1.12,1.15]){
      const t=(z-axle)/.61;
      if(Math.abs(t)<1)y=Math.max(y,-.28+.67*Math.sqrt(1-t*t));
    }
    return y;
  };
  function side(s:number,z:number,y:number,offset=0):Point{
    // Round the corner and flare the classic lower body very slightly.
    const v=THREE.MathUtils.clamp((y-lower(z))/Math.max(.05,waist-lower(z)),0,1);
    return [s*(widthAt(z)*(.97+.03*Math.sin(v*Math.PI/2))+offset),y,z];
  }
  function face(s:number,u:number,y:number,offset=0):Point{
    return [u*widthAt(end),y,s*(end+.095*(1-u*u)+offset)];
  }
  // Stamped solid floor between the sides and the curved end panels. Wheel
  // wells rise into the side arch; the central underside is entirely sealed.
  for(const s of [-1,1]){
    patch(112,12,(u,v)=>{const z=THREE.MathUtils.lerp(-end,end,u);return side(s,z,THREE.MathUtils.lerp(lower(z),waist,v));},yellow,s>0);
    patch(112,16,(u,v)=>{
      const z=THREE.MathUtils.lerp(-end,end,u),edge=side(s,z,lower(z));
      return [edge[0]*v,THREE.MathUtils.lerp(-.13,edge[1],THREE.MathUtils.smoothstep(v,.66,1)),z];
    },under,s>0);
    for(const axle of [-1.12,1.15])tube(Array.from({length:41},(_,i):Point=>{
      const a=i*Math.PI/40,z=axle+.61*Math.cos(a);
      return side(s,z,Math.max(-.13,-.28+.67*Math.sin(a)),.007);
    }),.020,iron,44);
    // Upper waist rail, cream header and polished wood sash profiles.
    patch(60,4,(u,v)=>side(s,THREE.MathUtils.lerp(-end,end,u),waist+v*.075,.012),cream,s>0);
    patch(60,4,(u,v)=>side(s,THREE.MathUtils.lerp(-end,end,u),windowTop+v*(roofBase-windowTop),.009),cream,s>0);
    tube(Array.from({length:41},(_,i)=>side(s,THREE.MathUtils.lerp(-end,end,i/40),waist+.008,.017)),.023,wood,48);
    tube(Array.from({length:41},(_,i)=>side(s,THREE.MathUtils.lerp(-end,end,i/40),windowTop+.008,.017)),.023,wood,48);
    // Five real windows per side, separated by structural pillars. The two
    // end sections suggest the tram's side entry doors and platforms.
    const pillars=[-1.69,-1.12,-.43,.30,1.03,1.69];
    for(const z of pillars)box([.095,.69,.095],side(s,z,1.05,-.023),wood,.015);
    for(let i=0;i<pillars.length-1;i++){
      const a=pillars[i]+.055,b=pillars[i+1]-.055;
      patch(14,8,(u,v)=>side(s,THREE.MathUtils.lerp(a,b,u),THREE.MathUtils.lerp(.76,1.335,v),-.016),m.glass,s>0);
      tube([side(s,a,.76,.010),side(s,a,1.335,.010),side(s,b,1.335,.010),side(s,b,.76,.010),side(s,a,.76,.010)],.017,woodLight,26);
      rod(side(s,a,1.08,-.004),side(s,b,1.08,-.004),.015,wood,14);
      // Recessed bodywork panelling and narrow brass decorative trims.
      const centre=(a+b)*.5;
      const base=Math.min(.38,Math.max(.19,lower(centre)+.045));
      if(base<.45){
        patch(20,6,(u,v)=>{const z=THREE.MathUtils.lerp(a,b,u);return side(s,z,THREE.MathUtils.lerp(Math.max(lower(z)+.023,base),.59,v),.010);},yellow,s>0);
        tube([side(s,a,.58,.018),side(s,b,.58,.018)],.009,brass,16);
      }
    }
    // Side doors and boarding footboards are attached to the floor.
    for(const z of [-1.38,1.37]){
      tube([side(s,z-.19,.20,.019),side(s,z-.19,.62,.019),side(s,z+.19,.62,.019),side(s,z+.19,.20,.019)],.008,wood,18);
      box([.075,.037,.13],side(s,z,.55,.033),brass,.012);
      box([.24,.08,.42],[s*.89,-.06,z],iron,.022);
      for(let j=0;j<4;j++)box([.20,.014,.026],[s*.89,-.013,z-.13+j*.085],m.metal,.004);
    }
    // Dark skirt, longitudinal frame reinforcement and side advertising panel.
    box([.10,.08,1.16],[s*.77,-.085,.06],iron,.017);
    box([.032,.17,.75],[s*.925,.49,.10],wood,.014);
    box([.035,.13,.69],[s*.943,.49,.10],cream,.012);
  }
  // Close the end curve beneath the cabin and its floor. All surfaces have
  // an outward-facing normal, not a single-sided shell with an open bottom.
  for(const s of [-1,1]){
    patch(44,14,(u,v)=>face(s,u*2-1,THREE.MathUtils.lerp(-.13,waist,v)),yellow,s<0);
    patch(44,10,(u,v)=>face(s,u*2-1,THREE.MathUtils.lerp(windowTop,roofBase,v)),cream,s<0);
    patch(44,6,(u,v)=>{
      const x=u*2-1,z=THREE.MathUtils.lerp(s*end,s*(end+.095*(1-x*x)),v);
      return [x*widthAt(end),-.13,z];
    },under,s<0);
    // Three faceted end windows with warm wooden framing and glass.
    const div=[-1,-.38,.38,1];
    for(const u of div){
      const p=face(s,u,1.05);box([.075,.69,.065],p,wood,.013);
    }
    for(let i=0;i<3;i++){
      const a=div[i]+.05,b=div[i+1]-.05;
      patch(22,12,(u,v)=>face(s,THREE.MathUtils.lerp(a,b,u),THREE.MathUtils.lerp(.76,1.335,v),-.012),m.glass,s<0);
      tube([face(s,a,.76,.006),face(s,a,1.335,.006),face(s,b,1.335,.006),face(s,b,.76,.006),face(s,a,.76,.006)],.016,woodLight,32);
    }
    for(const y of [.71,1.36])tube(Array.from({length:21},(_,i)=>face(s,i/10-1,y,.012)),.024,wood,32);
    // Wooden end bumper, centre coupling, and working front/rear lamps.
    box([1.56,.15,.14],[0,.065,s*1.72],iron,.04);
    box([1.40,.07,.08],[0,.11,s*1.805],wood,.019);
    rod([0,.12,s*1.75],[0,.12,s*1.87],.065,iron,24);
    ring(.078,.018,[0,.12,s*1.87],m.metal,32);
    for(const k of [-1,1]){
      const x=k*.55,y=.47,z=s*1.752;
      rod([x,y,z],[x,y,z+s*.082],.112,iron,40);
      ring(.092,.014,[x,y,z+s*.089],brass,48);
      ellipse([x,y,z+s*.098],[.087,.087,.033],s<0?m.lamp:m.red,32);
    }
    // A generous central heritage lamp and black route board.
    rod([0,.37,s*1.77],[0,.37,s*1.845],.120,iron,40);
    ring(.101,.016,[0,.37,s*1.853],brass,56);
    ellipse([0,.37,s*1.862],[.095,.095,.028],s<0?m.lamp:m.red,36);
    box([1.12,.17,.065],[0,1.44,s*1.744],wood,.025);
    box([1.05,.125,.043],[0,1.44,s*1.787],sign,.014);
  }
  function lettering(text:string,h:number,origin:Point,right:Point,up:Point,material:THREE.Material){
    let n=0;
    for(const char of text){
      for(const path of glyphs[char]??[]){
        const pts=path.map(([gx,gy]):Point=>origin.map((val,i)=>val+right[i]*(n*h*.80+gx*h*.56)+up[i]*gy*h) as Point);
        for(let i=1;i<pts.length;i++)rod(pts[i-1],pts[i],h*.049,material,8);
      }
      n++;
    }
  }
  for(const s of [-1,1]){
    const right:Point=[s,0,0],up:Point=[0,1,0];
    lettering('1 PORTO',.09,[-s*.29,1.397,s*1.816],right,up,letter);
    lettering('PORTO',.094,[s*.966,.443,s===1?.37:-.17],[0,0,-s],up,wood);
    lettering('182',.105,[-s*.093,.51,s*1.798],right,up,wood);
  }
  // Passenger cabin: full floor, varnished planks, longitudinal seats and
  // actual vertical grab poles. Glass is transparent, not painted windows.
  box([1.63,.085,3.32],[0,.135,0],wood,.02);
  for(let i=0;i<12;i++)box([.118,.023,3.17],[-.72+i*.13,.188,0],i%3===0?woodLight:wood,.009);
  for(const s of [-1,1]){
    const x=s*.51;
    for(const z of [-.62,.12,.87]){
      box([.40,.08,.58],[x,.38,z],woodLight,.033);
      box([.07,.42,.55],[s*.72,.57,z],wood,.025);
      for(let i=0;i<4;i++)box([.075,.024,.52],[x-.15+i*.10,.435,z],woodLight,.009);
      for(let i=0;i<4;i++)box([.023,.074,.52],[s*.673,.48+i*.09,z],woodLight,.007);
      rod([x,.32,z-.19],[x,.21,z-.19],.028,iron,16);
      rod([x,.32,z+.19],[x,.21,z+.19],.028,iron,16);
    }
    for(const z of [-1.06,1.02]){
      rod([s*.31,.20,z],[s*.31,1.45,z],.022,brass,24);
      ring(.055,.014,[s*.31,1.10,z],brass,28);
    }
    rod([s*.31,1.42,-1.40],[s*.31,1.42,1.40],.019,brass,24);
    for(let i=0;i<5;i++){
      const z=-.96+i*.48;
      ring(.054,.009,[s*.31,1.29,z],brass,24).rotation.y=Math.PI/2;
    }
  }
  // Mirrored driving platforms with a compact controller and brass bell.
  for(const s of [-1,1]){
    box([.43,.32,.28],[0,.44,s*1.42],wood,.027);
    box([.48,.065,.30],[0,.63,s*1.42],iron,.020);
    rod([.08,.67,s*1.43],[.08,.83,s*1.40],.024,brass,20);
    ellipse([.08,.84,s*1.40],[.056,.034,.045],woodLight,24);
    rod([-.27,.24,s*1.41],[-.27,.68,s*1.41],.035,brass,20);
    ring(.12,.015,[-.27,.72,s*1.41],brass,40).rotation.x=Math.PI/2;
    ellipse([.22,.69,s*1.43],[.064,.044,.064],brass,24);
  }
  // A curved car roof with rolled eaves, clerestory vents, and a compact
  // low-profile trolley pole with its swivel base and guide spring.
  const roofZ=1.77;
  function roofPoint(z:number,u:number,lift=0):Point{
    const w=widthAt(THREE.MathUtils.clamp(z,-end,end))+.065;
    return [u*w,roofBase+.22*Math.sqrt(Math.max(0,1-u*u))-.05*THREE.MathUtils.smoothstep(Math.abs(z),1.44,roofZ)+lift,z];
  }
  patch(96,40,(u,v)=>roofPoint(THREE.MathUtils.lerp(-roofZ,roofZ,u),v*2-1),roof);
  for(const s of [-1,1])patch(42,8,(u,v)=>{
    const x=u*2-1,top=roofPoint(s*roofZ,x)[1];return face(s,x,THREE.MathUtils.lerp(roofBase,Math.max(roofBase,top),v),-.005);
  },cream,s<0);
  for(const s of [-1,1]){
    patch(40,5,(u,v)=>{
      const z=THREE.MathUtils.lerp(-roofZ,roofZ,u),p=roofPoint(z,s);
      return [p[0],p[1]-.035*v,z];
    },roof,s>0);
    tube(Array.from({length:41},(_,i)=>roofPoint(THREE.MathUtils.lerp(-roofZ,roofZ,i/40),s)),.025,cream,48);
    for(let i=0;i<5;i++){
      const z=-1.05+i*.50;
      box([.035,.075,.22],[s*.47,1.715,z],roof,.013);
      for(let j=0;j<4;j++)box([.041,.009,.18],[s*.47,1.69+j*.017,z],iron,.003);
    }
    tube(Array.from({length:33},(_,i)=>roofPoint(s*roofZ,i/16-1)),.023,cream,36);
  }
  box([.43,.065,1.21],[0,1.74,0],roof,.035);
  for(const s of [-1,1]){
    rod([s*.125,1.78,-.47],[s*.125,1.78,.47],.025,iron,24);
    for(const z of [-.40,.40])ellipse([s*.125,1.84,z],[.071,.048,.071],brass,24);
  }
  rod([0,1.82,.20],[0,1.90,-.35],.045,iron,28);
  rod([0,1.90,-.35],[0,2.035,-1.04],.029,iron,32);
  rod([-.20,2.035,-1.04],[.20,2.035,-1.04],.023,brass,24);
  for(const s of [-1,1])rod([s*.14,1.81,.20],[0,1.88,-.39],.017,brass,16);
  // Sealed underbody with electromotor casing, frame members and axle boxes.
  for(const s of [-1,1]){
    box([.11,.075,2.94],[s*.50,-.15,0],iron,.021);
    for(const z of [-1.12,1.15]){
      box([.25,.095,.22],[s*.52,-.17,z],under,.024);
      rod([s*.64,-.16,z],[s*.50,-.16,z],.050,m.metal,24);
    }
  }
  box([.75,.11,.73],[0,-.16,-.58],under,.036);
  box([.66,.10,.53],[0,-.16,.54],under,.029);
  for(let i=0;i<6;i++)box([.62,.025,.038],[0,-.22,-.84+i*.094],m.metal,.008);
  for(const z of [-1.43,-.24,.55,1.44])box([1.14,.055,.12],[0,-.16,z],iron,.015);
  tube([[.35,-.18,-.95],[.34,-.19,-.25],[.38,-.19,.44],[.35,-.18,1.15]],.029,brass,36);
  body.userData.tramWindowCount=16;
}

export function createTramWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,rod,ring,ellipse}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  const iron=new THREE.MeshStandardMaterial({name:'metal',color:'#48545a',metalness:.79,roughness:.47,normalScale:new THREE.Vector2(.33,.33)});
  const black=new THREE.MeshStandardMaterial({name:'trim',color:'#272b2c',roughness:.8});
  const profile=[[.68,-.46],[.86,-.49],[.96,-.41],[1,-.26],[1,.26],[.96,.41],[.86,.49],[.68,.46],[.68,-.46]].map(([rad,x])=>new THREE.Vector2(rad*r,x*w));
  mesh(new VehicleLatheGeometry(profile,72),iron).rotation.z=Math.PI/2;
  const tread=[[.985,-.23],[1,-.20],[1,.20],[.985,.23]].map(([rad,x])=>new THREE.Vector2(rad*r,x*w));
  mesh(new VehicleLatheGeometry(tread,72),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.465;
    ring(r*.89,.016,[x,0,0],metal,64).rotation.y=Math.PI/2;
    const disc=mesh(new VehicleCylinderGeometry(r*.79,r*.79,.036,64),iron,[s*w*.37,0,0]);disc.rotation.z=Math.PI/2;
    const hub=mesh(new VehicleCylinderGeometry(r*.26,r*.26,.054,48),metal,[s*w*.48,0,0]);hub.rotation.z=Math.PI/2;
    for(let i=0;i<8;i++){
      const a=i/8*Math.PI*2;
      ellipse([s*w*.433,Math.cos(a)*r*.53,Math.sin(a)*r*.53],[.015,.046,.046],black,16);
      rod([s*w*.48,Math.cos(a)*r*.30,Math.sin(a)*r*.30],[s*w*.48,Math.cos(a)*r*.75,Math.sin(a)*r*.75],.018,metal,12);
    }
    for(let i=0;i<6;i++){
      const a=i/6*Math.PI*2;
      ellipse([s*w*.57,Math.cos(a)*r*.18,Math.sin(a)*r*.18],[.013,.019,.019],metal,12);
    }
  }
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
