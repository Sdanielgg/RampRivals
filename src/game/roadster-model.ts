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
export const roadsterLampLayout={front:[.71,.31,-1.80],rear:[.73,.46,1.81]} as const;

/** A two-seat roadster with a lower, genuinely open cabin and a fully enclosed
 * underbody. None of the visual geometry is part of the shared race collider. */
export function addRoadsterBody(body:THREE.Group,m:Materials){
  const {mesh,box,patch,tube,rod,ellipsoid,ring}=builder(body);
  const paint=m.paint;paint.metalness=.64;paint.roughness=.29;paint.flatShading=false;paint.normalScale.set(.27,.27);
  const trim=m.dark;trim.color.set('#202629');trim.metalness=.15;trim.roughness=.62;trim.flatShading=false;
  const metal=m.metal;metal.color.set('#bcc5ce');metal.metalness=.87;metal.roughness=.29;metal.normalScale.set(.32,.32);
  const leather=new THREE.MeshStandardMaterial({name:'trim',color:'#b88c62',roughness:.67,normalScale:new THREE.Vector2(.32,.32)});
  const leatherDark=new THREE.MeshStandardMaterial({name:'trim',color:'#805c40',roughness:.74,normalScale:new THREE.Vector2(.30,.30)});
  const stitch=new THREE.MeshStandardMaterial({color:'#e4c59c',roughness:.84});
  const black=new THREE.MeshStandardMaterial({name:'trim',color:'#151a20',roughness:.75,normalScale:new THREE.Vector2(.24,.24)});
  const floor=new THREE.MeshStandardMaterial({name:'metal',color:'#3b4148',metalness:.65,roughness:.62,normalScale:new THREE.Vector2(.3,.3)});
  const gauge=new THREE.MeshStandardMaterial({color:'#080d12',roughness:.4});
  const needle=new THREE.MeshStandardMaterial({color:'#ff5638',roughness:.46,emissive:'#ff4b32',emissiveIntensity:.24});
  m.glass.color.set('#8ac4d7');m.glass.roughness=.18;m.glass.metalness=.20;m.glass.transparent=true;m.glass.opacity=.45;m.glass.depthWrite=false;m.glass.side=THREE.DoubleSide;
  // z, half width, shoulder and centre height. High-resolution loft follows
  // smooth monotone tangents; rear haunches and the long hood curve naturally.
  const sections=[[-1.85,.70,.34,.39],[-1.73,.88,.40,.48],[-1.37,1.00,.48,.54],[-1.12,1.055,.52,.56],[-.80,.94,.52,.56],
    [-.59,.88,.52,.59],[-.12,.84,.48,.55],[.42,.87,.49,.56],[.89,1.01,.57,.60],[1.15,1.06,.59,.63],[1.50,.97,.56,.59],[1.82,.79,.43,.48]];
  const z0=-1.85,z1=1.82,cabFront=-.58,cabBack=.93;
  function sample(z:number,c:number){
    let i=0;while(i<sections.length-2&&z>sections[i+1][0])i++;
    const a=sections[i],b=sections[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(sections[j+1][c]-sections[j][c])/(sections[j+1][0]-sections[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===sections.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  const lower=(z:number)=>{
    let y=-.135;
    for(const axle of [-1.12,1.15]){
      const t=(z-axle)/.615;
      if(Math.abs(t)<1)y=Math.max(y,-.29+.70*Math.sqrt(1-t*t));
    }
    return y;
  };
  function side(s:number,z:number,y:number,offset=0):Point{
    const v=THREE.MathUtils.clamp((y-lower(z))/Math.max(.05,sample(z,2)-lower(z)),0,1);
    // Sculpted rocker and rounded upper shoulder, with the rim of the wheel
    // well kept clear of the common steering and suspension.
    return [s*(sample(z,1)*(.965+.035*Math.sin(v*Math.PI/2))+offset),y,z];
  }
  function deck(z:number,u:number,lift=0):Point{
    return [sample(z,1)*u,sample(z,2)+(sample(z,3)-sample(z,2))*Math.pow(Math.max(0,1-u*u),.6)+lift,z];
  }
  const cabinWidth=(z:number)=>.665+.027*Math.sin(THREE.MathUtils.clamp((z-cabFront)/(cabBack-cabFront),0,1)*Math.PI);
  const cabinLip=(z:number)=>sample(z,2)+.052;
  for(const s of [-1,1]){
    patch(144,20,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u);return side(s,z,THREE.MathUtils.lerp(lower(z),sample(z,2),v));},paint,s>0);
    for(const axle of [-1.12,1.15]){
      tube(Array.from({length:49},(_,i):Point=>{
        const a=i*Math.PI/48,z=axle+.615*Math.cos(a);
        return side(s,z,Math.max(-.135,-.29+.70*Math.sin(a)),.008);
      }),.015,paint,64);
    }
    // Outer sill and sculpted cabin rim terminate at the actual open cavity.
    patch(68,16,(u,v)=>{
      const z=THREE.MathUtils.lerp(cabFront,cabBack,u);
      return [s*THREE.MathUtils.lerp(sample(z,1),cabinWidth(z),v),THREE.MathUtils.lerp(sample(z,2),cabinLip(z),v)+.02*Math.sin(v*Math.PI),z];
    },paint,s>0);
    patch(64,12,(u,v)=>{
      const z=THREE.MathUtils.lerp(cabFront,cabBack,u);
      return [s*THREE.MathUtils.lerp(cabinWidth(z),.58,v),THREE.MathUtils.lerp(cabinLip(z),-.045,v),z];
    },leatherDark,s>0);
    tube(Array.from({length:33},(_,i)=>{const z=THREE.MathUtils.lerp(cabFront,cabBack,i/32);return [s*cabinWidth(z),cabinLip(z)+.008,z] as Point;}),.020,trim,48);
    // Doors, handles and narrow sculpted air intake ahead of each rear wheel.
    tube([side(s,-.51,.49,.005),side(s,-.52,.23,.005),side(s,-.50,.04,.006),
          side(s,.62,.06,.006),side(s,.68,.26,.006),side(s,.70,.50,.006)],.005,trim,52);
    box([.031,.034,.17],side(s,.50,.45,.017),metal,.012);
    patch(14,8,(u,v)=>{
      const z=THREE.MathUtils.lerp(.46,.79,u),top=.37+.11*u;
      return side(s,z,THREE.MathUtils.lerp(.24,top,v),.018);
    },black,s>0);
    for(let i=0;i<4;i++){const z=.50+i*.065;tube([side(s,z,.245,.023),side(s,z+.035,.365,.023)],.012,metal,12);}
    box([.12,.065,1.26],[s*.86,-.11,.03],trim,.023);
    // Aero mirror stems and closed housings.
    rod([s*.74,.60,-.55],[s*.98,.71,-.53],.024,metal,20);
    const housing=ellipsoid([s*1.04,.74,-.53],[.16,.066,.10],paint,40);housing.rotation.y=s*.15;
    ellipsoid([s*1.04,.74,-.449],[.13,.047,.021],metal,32);
  }
  // Bonnet and rear deck terminate at front and rear cabin walls.
  for(const [a,b] of [[z0,cabFront],[cabBack,z1]])patch(Math.ceil((b-a)*68),48,(u,v)=>deck(THREE.MathUtils.lerp(a,b,u),v*2-1),paint);
  for(const [z,reverse] of [[cabFront,false],[cabBack,true]] as const)patch(36,12,(u,v)=>{
    const x=(u*2-1)*cabinWidth(z);
    return [x,THREE.MathUtils.lerp(-.045,cabinLip(z),v),z];
  },trim,reverse);
  // Down-facing floor closes every underside opening, including the arch
  // boundaries. The dark wheel-well liners blend into the enclosed belly.
  for(const s of [-1,1])patch(144,20,(u,v)=>{
    const z=THREE.MathUtils.lerp(z0,z1,u),edge=side(s,z,lower(z));
    return [edge[0]*v,THREE.MathUtils.lerp(-.135,edge[1],THREE.MathUtils.smoothstep(v,.68,1)),z];
  },floor,s>0);
  for(const z of [z0,z1])patch(48,20,(u,v)=>{
    const y=THREE.MathUtils.lerp(lower(z),deck(z,u*2-1)[1],v);
    return [(u*2-1)*sample(z,1)*(.965+.035*Math.sin(v*Math.PI/2)),y,z];
  },paint,z===z0);
  // Undertray, diffuser, stamped stiffening channels and exhaust system.
  for(const s of [-1,1]){
    box([.10,.065,3.05],[s*.53,-.156,0],trim,.02);
    tube([[s*.22,-.167,-.87],[s*.22,-.19,-.25],[s*.31,-.183,.45],[s*.43,-.175,1.45]],.033,metal,44);
    box([.36,.06,.48],[s*.43,-.16,1.25],floor,.025);
  }
  box([.74,.07,.83],[0,-.16,-.87],trim,.035);
  box([.68,.065,.75],[0,-.16,.22],floor,.027);
  for(let i=-3;i<=3;i++)box([.025,.06,.37],[i*.19,-.13,1.61],trim,.008);
  for(const s of [-1,1]){
    const tip=mesh(new VehicleCylinderGeometry(.087,.087,.20,48,1,true),metal,[s*.60,.012,1.74]);tip.rotation.x=Math.PI/2;
    ring(.081,.012,[s*.60,.012,1.847],metal,48);
    const end=mesh(new THREE.CircleGeometry(.076,48),black,[s*.60,.012,1.76]);end.rotation.y=0;
  }
  // Cockpit tub: separate floor and deep, connected padded trim.
  box([1.30,.09,1.51],[0,-.025,.17],black,.018);
  box([1.31,.10,.26],[0,.44,-.45],trim,.042);
  box([1.24,.19,.12],[0,.11,.86],leatherDark,.022);
  // Swept windscreen, with real see-through glazing and metal perimeter.
  function wind(u:number,v:number,lift=0):Point{
    const x=u*THREE.MathUtils.lerp(.76,.64,v);
    return [x,THREE.MathUtils.lerp(.58,1.20-.06*u*u,v)+lift,THREE.MathUtils.lerp(-.65,-.27,v)+.13*u*u];
  }
  patch(24,56,(u,v)=>wind(v*2-1,u),m.glass);
  for(const v of [0,1])tube(Array.from({length:33},(_,i)=>wind(i/16-1,v,.005)),v===1?.021:.033,trim,48);
  for(const s of [-1,1])tube(Array.from({length:17},(_,i)=>wind(s,i/16)),.027,metal,32);
  for(const s of [-1,1])tube([wind(s*.08,.03,.011),wind(s*.51,.21,.011)],.009,black,16);
  // Sculpted bucket seats with separate side bolsters, upholstery stitching,
  // quilt-like inset ribs, backs and headrests.
  for(const s of [-1,1]){
    const x=s*.345;
    box([.49,.12,.49],[x,.13,.22],leather,.055);
    ellipsoid([x,.189,.20],[.214,.062,.225],leather,40);
    for(const wing of [-1,1]){
      ellipsoid([x+wing*.204,.244,.21],[.074,.12,.255],leatherDark,32);
      const bolster=ellipsoid([x+wing*.202,.48,.52],[.081,.254,.105],leatherDark,40);bolster.rotation.x=.22;
      tube([[x+wing*.18,.26,.02],[x+wing*.19,.28,.21],[x+wing*.18,.25,.42]],.0042,stitch,20);
    }
    const back=box([.43,.57,.13],[x,.48,.49],leather,.055);back.rotation.x=.22;
    const cushion=ellipsoid([x,.50,.422],[.185,.25,.060],leather,48);cushion.rotation.x=.22;
    for(let i=0;i<6;i++)tube([[x-.16,.32+i*.058,.387+i*.014],[x,.327+i*.058,.369+i*.014],[x+.16,.32+i*.058,.387+i*.014]],.0045,stitch,18);
    box([.29,.19,.135],[x,.835,.58],leather,.045).rotation.x=.20;
    for(const wing of [-1,1])rod([x+wing*.075,.75,.56],[x+wing*.075,.83,.57],.016,metal,16);
    // Roll hoops behind each headrest stay inside the visual envelope.
    tube([[x-.23,.56,.75],[x-.23,.84,.75],[x-.12,.99,.75],[x+.12,.99,.75],[x+.23,.84,.75],[x+.23,.56,.75]],.035,metal,48);
    box([.045,.085,.055],[x-s*.22,.23,.38],trim,.009);
    box([.04,.020,.04],[x-s*.22,.278,.38],m.red,.004);
  }
  // Dashboard with twin instrument dials, thin needles, air vents and a
  // three-spoke steering wheel placed in the left-hand driving seat.
  box([1.27,.17,.22],[0,.46,-.44],trim,.042);
  ellipsoid([-.345,.55,-.39],[.28,.116,.16],trim,40);
  for(const x of [-.47,-.24]){
    const p:Point=[x,.56,-.276];
    const disk=mesh(new THREE.CircleGeometry(.075,48),gauge,p);disk.rotation.y=0;
    ring(.076,.009,p,metal,48);
    for(let i=0;i<9;i++){
      const a=(-.76+i*.19)*Math.PI;
      rod([x+Math.sin(a)*.053,p[1]+Math.cos(a)*.053,p[2]+.004],[x+Math.sin(a)*.067,p[1]+Math.cos(a)*.067,p[2]+.004],.0035,stitch,8);
    }
    rod([x,p[1],p[2]+.009],[x+.035,p[1]+.042,p[2]+.009],.004,needle,10);
  }
  for(const x of [.01,.205,.48]){
    ring(.058,.011,[x,.485,-.318],metal,36);
    mesh(new THREE.CircleGeometry(.048,32),black,[x,.485,-.319]);
    for(let i=-2;i<=2;i++)box([.071,.009,.013],[x,.485+i*.018,-.313],trim,.003);
  }
  const steering:Point=[-.345,.54,-.205];
  ring(.142,.022,steering,trim,64).rotation.x=-.24;
  ellipsoid(steering,[.052,.049,.037],trim,24);
  for(const a of [-Math.PI*.73,Math.PI*.73,0])rod(steering,[steering[0]+Math.sin(a)*.126,steering[1]-Math.cos(a)*.122,steering[2]+.023*Math.cos(a)],.015,metal,16);
  rod([-.345,.50,-.34],steering,.035,black,24);
  box([.19,.18,.89],[0,.13,.05],trim,.036);
  box([.133,.06,.24],[0,.244,-.10],metal,.018);
  rod([0,.27,-.11],[0,.38,-.09],.023,metal,24);
  ellipsoid([0,.39,-.09],[.052,.040,.048],leather,24);
  box([.126,.018,.13],[0,.235,.25],black,.017);
  // Sculpted nose: recessed grille, polished slats, white LED lenses and
  // a rear light bar with separate functional red brake segments.
  box([1.55,.10,.13],[0,-.055,-1.80],trim,.026);
  box([.94,.235,.055],[0,.17,-1.856],black,.035);
  for(let i=0;i<6;i++)box([.84,.014,.026],[0,.083+i*.034,-1.89],metal,.004);
  for(const s of [-1,1]){
    const x=s*roadsterLampLayout.front[0];
    const shell=ellipsoid([x,.31,-1.79],[.23,.09,.062],trim,40);shell.rotation.z=s*.12;
    const lens=ellipsoid([x,.32,-1.838],[.19,.056,.031],m.lamp,48);lens.rotation.z=s*.12;
    ellipsoid([s*.63,.16,-1.835],[.11,.045,.032],black,24);
    const rearLamp=box([.32,.081,.065],[s*.73,.46,1.80],trim,.019);rearLamp.rotation.z=-s*.12;
    box([.27,.047,.04],[s*.73,.46,1.845],m.red,.014).rotation.z=-s*.12;
  }
  box([1.37,.11,.10],[0,.04,1.78],trim,.025);
  box([.40,.11,.045],[0,.26,1.84],metal,.015);
  // Subtle twin hood creases and rear deck seam.
  for(const s of [-1,1])tube(Array.from({length:28},(_,i)=>deck(THREE.MathUtils.lerp(-1.64,-.64,i/27),s*.61,.006)),.009,paint,40);
  tube(Array.from({length:32},(_,i)=>deck(1.48,i/16-1,.006)),.006,trim,40);
  body.userData.roadsterSeats=2;
}
export function createRoadsterWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,rod,ring,ellipsoid}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.88;
  const rimMat=new THREE.MeshStandardMaterial({name:'metal',color:'#6e7c89',metalness:.88,roughness:.28,normalScale:new THREE.Vector2(.35,.35)});
  const brake=new THREE.MeshStandardMaterial({name:'metal',color:'#a9a8a0',metalness:.78,roughness:.45});
  const red=new THREE.MeshStandardMaterial({name:'paint',color:'#cd422d',metalness:.35,roughness:.45});
  const profile=[[.70,-.92],[.82,-1],[.96,-.90],[1,-.60],[1,.60],[.96,.90],[.82,1],[.70,.92],[.70,-.92]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    const hub=mesh(new VehicleCylinderGeometry(r*.30,r*.30,.055,48),rimMat,[s*w*.49,0,0]);hub.rotation.z=Math.PI/2;
    const rotor=mesh(new VehicleCylinderGeometry(r*.67,r*.67,.035,64),brake,[s*w*.27,0,0]);rotor.rotation.z=Math.PI/2;
    const lip=ring(r*.75,.021,[x,0,0],metal,80);lip.rotation.y=Math.PI/2;
    for(let i=0;i<10;i++){
      const a=i/10*Math.PI*2;
      for(const wing of [-1,1]){
        const b=a+wing*.11;
        rod([x,Math.cos(a)*r*.23,Math.sin(a)*r*.23],[x,Math.cos(b)*r*.74,Math.sin(b)*r*.74],.018,rimMat,14);
      }
    }
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2;
      ellipsoid([s*w*.58,Math.cos(a)*r*.18,Math.sin(a)*r*.18],[.014,.025,.025],metal,12);
    }
    for(let i=0;i<20;i++){
      const a=i/20*Math.PI*2;
      const perforation=mesh(new THREE.CircleGeometry(.013,12),rubber,[s*w*.30,Math.cos(a)*r*.57,Math.sin(a)*r*.57]);
      perforation.rotation.y=s*Math.PI/2;
    }
    ellipsoid([s*w*.29,r*.47,0],[.04,.071,.11],red,24);
  }
  for(const x of [-w*.28,0,w*.28])mesh(new VehicleTorusGeometry(r-.012,.009,8,64),rubber,[x,0,0]).rotation.y=Math.PI/2;
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
