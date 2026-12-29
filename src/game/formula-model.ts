import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry,vehicleSegments } from './vehicle-detail';
import { sharedVehiclePhysics, type VehicleSpec } from './vehicles';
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
  function tube(points:Point[],r:number,mat:THREE.Material,n=28,closed=false){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed,'centripetal'),n,r,12,closed),mat);
  }
  function ring(radius:number,r:number,p:Point,mat:THREE.Material,n=48){
    return mesh(new VehicleTorusGeometry(radius,r,12,n),mat,p);
  }
  function ellipse(p:Point,scale:Point,mat:THREE.Material,n=32){
    const object=mesh(new VehicleSphereGeometry(1,n,Math.max(8,n/2)),mat,p);object.scale.set(...scale);return object;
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
  return {mesh,box,rod,tube,ring,ellipse,patch};
}

export const formulaLampLayout={front:[.60,.15,-1.89],rear:[.24,.23,1.81]} as const;

/** Original open-wheel racing single-seater. Aero shapes are purely visual;
 * the common balanced car collider, suspension, power and grip are unchanged. */
export function addFormulaBody(body:THREE.Group,m:Materials){
  const {mesh,box,rod,tube,ring,ellipse,patch}=builder(body);
  const paint=m.paint;paint.metalness=.56;paint.roughness=.29;paint.flatShading=false;paint.normalScale.set(.27,.27);
  const carbon=m.dark;carbon.name='carbon';carbon.color.set('#20272b');carbon.metalness=.18;carbon.roughness=.54;carbon.flatShading=false;carbon.normalScale.set(.30,.30);
  const metal=m.metal;metal.color.set('#adbcc2');metal.metalness=.85;metal.roughness=.34;metal.normalScale.set(.30,.30);
  const black=new THREE.MeshStandardMaterial({name:'carbon',color:'#10161a',metalness:.15,roughness:.65,normalScale:new THREE.Vector2(.29,.29)});
  const white=new THREE.MeshStandardMaterial({name:'paint',color:'#eff2e9',metalness:.23,roughness:.37,normalScale:new THREE.Vector2(.23,.23)});
  const gold=new THREE.MeshStandardMaterial({name:'metal',color:'#caa25b',metalness:.79,roughness:.37,normalScale:new THREE.Vector2(.28,.28)});
  const foam=new THREE.MeshStandardMaterial({name:'trim',color:'#32383d',roughness:.90,normalScale:new THREE.Vector2(.35,.35)});
  const gauge=new THREE.MeshStandardMaterial({color:'#162b2d',roughness:.36,emissive:'#284339',emissiveIntensity:.20});
  const buttonRed=new THREE.MeshStandardMaterial({color:'#f45236',roughness:.58});
  const buttonBlue=new THREE.MeshStandardMaterial({color:'#367ee2',roughness:.58});
  const buttonGreen=new THREE.MeshStandardMaterial({color:'#70c65a',roughness:.58});
  // Smooth narrow monocoque. z, half width, shoulder, centre height.
  const stations=[[-1.85,.095,.15,.22],[-1.65,.18,.23,.31],[-1.18,.24,.31,.39],[-.82,.31,.40,.48],
    [-.48,.40,.53,.58],[-.14,.44,.60,.63],[.34,.42,.60,.64],[.58,.38,.58,.64],
    [.86,.33,.51,.57],[1.22,.25,.32,.40],[1.60,.20,.24,.32],[1.78,.16,.22,.28]];
  const z0=-1.85,z1=1.78,cabFront=-.39,cabBack=.56;
  function sample(z:number,c:number){
    let i=0;while(i<stations.length-2&&z>stations[i+1][0])i++;
    const a=stations[i],b=stations[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(stations[j+1][c]-stations[j][c])/(stations[j+1][0]-stations[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===stations.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  const belly=-.13;
  function rimHeight(z:number){return sample(z,2);}
  function side(s:number,z:number,v:number,offset=0):Point{
    return [s*(sample(z,1)*(.78+.22*Math.sin(v*Math.PI/2))+offset),THREE.MathUtils.lerp(belly,rimHeight(z),v),z];
  }
  function top(z:number,u:number,lift=0):Point{
    return [sample(z,1)*u,rimHeight(z)+(sample(z,3)-rimHeight(z))*Math.pow(Math.max(0,1-u*u),.6)+lift,z];
  }
  for(const s of [-1,1]){
    patch(128,22,(u,v)=>side(s,THREE.MathUtils.lerp(z0,z1,u),v),paint,s>0);
    // Closed belly and side sill: no invisible surfaces in a flip.
    patch(128,8,(u,v)=>{const z=THREE.MathUtils.lerp(z0,z1,u);return [side(s,z,0)[0]*v,belly,z];},carbon,s>0);
    patch(54,10,(u,v)=>{
      const z=THREE.MathUtils.lerp(cabFront,cabBack,u),inner=.275;
      return [s*THREE.MathUtils.lerp(sample(z,1),inner,v),rimHeight(z)+.014*Math.sin(v*Math.PI),z];
    },paint,s>0);
    patch(54,10,(u,v)=>{
      const z=THREE.MathUtils.lerp(cabFront,cabBack,u);
      return [s*THREE.MathUtils.lerp(.275,.235,v),THREE.MathUtils.lerp(rimHeight(z),.04,v),z];
    },foam,s>0);
    // Thin contrast strip on nose.
    patch(68,4,(u,v)=>{const z=THREE.MathUtils.lerp(-1.72,-.44,u);return side(s,z,.72+v*.035,.006);},white,s>0);
  }
  for(const [a,b] of [[z0,cabFront],[cabBack,z1]])patch(Math.ceil((b-a)*72),40,(u,v)=>top(THREE.MathUtils.lerp(a,b,u),v*2-1),paint);
  for(const [z,reverse] of [[z0,true],[z1,false]] as const)patch(36,18,(u,v)=>{
    const x=(u*2-1)*sample(z,1)*(.78+.22*Math.sin(v*Math.PI/2));
    return [x,THREE.MathUtils.lerp(belly,top(z,u*2-1)[1],v),z];
  },paint,reverse);
  for(const [z,reverse] of [[cabFront,false],[cabBack,true]] as const)patch(24,12,(u,v)=>[(u*2-1)*.275,THREE.MathUtils.lerp(.04,rimHeight(z),v),z],foam,reverse);
  // Sculpted aerodynamic sidepods: separately shaped radiators and curved
  // outer panels taper toward the rear, with sealed lower surfaces.
  const pods=[[-.60,.48,.29,.27],[-.48,.52,.33,.30],[-.21,.69,.34,.34],[.24,.70,.30,.34],[.64,.62,.27,.25],[.96,.43,.20,.16],[1.28,.29,.12,.08]];
  function pod(t:number,col:number){
    let i=0;while(i<pods.length-2&&t>pods[i+1][0])i++;
    const a=pods[i],b=pods[i+1],u=THREE.MathUtils.clamp((t-a[0])/(b[0]-a[0]),0,1);
    return THREE.MathUtils.lerp(a[col],b[col],u*u*(3-2*u));
  }
  for(const s of [-1,1]){
    function surface(z:number,a:number,offset=0):Point{
      return [s*(pod(z,1)+pod(z,3)*.65*Math.cos(a)+offset),.14+pod(z,2)*.62*Math.sin(a),z];
    }
    patch(84,42,(u,v)=>surface(THREE.MathUtils.lerp(-.60,1.28,u),Math.PI*2*v),paint,s>0);
    for(const z of [-.60,1.28])patch(42,8,(u,v)=>{const a=u*Math.PI*2,p=surface(z,a);return [THREE.MathUtils.lerp(s*pod(z,1),p[0],v),THREE.MathUtils.lerp(.14,p[1],v),z];},paint,(z===-.60)!==(s>0));
    // Black oval intake, metal radiator slats and raised lip.
    const intake=ellipse([s*.49,.22,-.606],[.181,.132,.045],black,48);intake.rotation.y=s*.08;
    const rim=ring(.124,.016,[s*.49,.22,-.641],carbon,56);rim.scale.x=1.34;
    for(let i=0;i<8;i++){const y=.12+i*.027,w=.30*Math.sqrt(Math.max(.12,1-((y-.22)/.126)**2));box([w,.009,.014],[s*.49,y,-.654],metal,.003);}
    patch(40,5,(u,v)=>surface(THREE.MathUtils.lerp(-.33,.79,u),.12+v*.13,.006),white,s>0);
    // Airflow bargeboard and small curved cooling louvers atop rear pods.
    box([.045,.22,.53],[s*.79,.09,-.10],carbon,.020).rotation.y=-s*.12;
    for(let i=0;i<6;i++)box([.19,.019,.045],[s*.53,.31,.46+i*.075],black,.006).rotation.y=s*.18;
    box([.11,.06,1.62],[s*.76,-.105,.18],carbon,.025);
  }
  // Flat floor and diffuser tunnels, capped, with seven directional fins.
  box([1.54,.065,1.94],[0,-.15,.22],carbon,.030);
  box([.82,.045,.78],[0,-.18,-.64],carbon,.016);
  box([1.35,.055,.40],[0,-.125,1.54],carbon,.024).rotation.x=.20;
  for(let i=-3;i<=3;i++)box([.025,.115,.40],[i*.185,-.125,1.54],black,.007).rotation.x=.19;
  // Genuine open cockpit, seat pad, headrest, steering wheel and belt loops.
  box([.52,.07,.87],[0,.075,.09],foam,.020);
  box([.40,.12,.54],[0,.17,.13],foam,.047);
  const back=box([.40,.39,.115],[0,.36,.40],foam,.045);back.rotation.x=.30;
  ellipse([0,.52,.50],[.15,.105,.075],foam,32);
  for(const s of [-1,1]){
    ellipse([s*.215,.34,.12],[.058,.19,.25],foam,32);
    tube([[s*.16,.23,-.05],[s*.15,.38,.12],[s*.13,.52,.36]],.018,black,24);
    box([.05,.021,.065],[s*.15,.39,.15],gold,.006);
  }
  box([.31,.10,.11],[0,.43,-.29],carbon,.016);
  // Formula wheel is a real open-grip rectangular frame, not a circle decal.
  tube([[-.16,.41,-.22],[-.20,.47,-.22],[-.20,.58,-.22],[-.13,.61,-.22],[.13,.61,-.22],[.20,.58,-.22],[.20,.47,-.22],[.16,.41,-.22],[-.16,.41,-.22]],.023,black,48,true);
  box([.26,.17,.045],[0,.51,-.22],carbon,.024);
  box([.14,.057,.020],[0,.55,-.194],gauge,.008);
  for(let i=0;i<5;i++){
    const mat=[buttonRed,buttonBlue,buttonGreen][i%3];
    ellipse([-.106+i*.053,.481,-.190],[.012,.013,.008],mat,12);
  }
  for(const s of [-1,1]){
    ring(.024,.006,[s*.10,.53,-.193],metal,24);
    box([.06,.08,.028],[s*.19,.53,-.25],foam,.010);
  }
  // Halo arcs and central pillar, high-resolution tubular safety structure.
  const halo:Point[]=[[-.33,.63,.52],[-.35,.83,.33],[-.31,.92,.05],[-.20,.94,-.26],[0,.89,-.42],[.20,.94,-.26],[.31,.92,.05],[.35,.83,.33],[.33,.63,.52]];
  tube(halo,.039,carbon,64);
  tube([[0,.89,-.42],[0,.73,-.47],[0,.53,-.48]],.045,carbon,28);
  for(const s of [-1,1]){
    box([.13,.06,.12],[s*.33,.62,.52],metal,.014);
    tube([[s*.37,.56,-.30],[s*.54,.64,-.25],[s*.61,.64,-.23]],.018,carbon,22);
    box([.19,.075,.082],[s*.66,.65,-.23],paint,.027);
    box([.16,.055,.014],[s*.66,.65,-.18],metal,.010);
  }
  // Airbox above the cockpit, swept engine cover and small vertical fin.
  ellipse([0,.748,.736],[.207,.236,.315],paint,56);
  ellipse([0,.853,.456],[.143,.112,.043],black,40);
  ring(.104,.015,[0,.853,.426],carbon,48).scale.x=1.30;
  for(let i=0;i<5;i++)box([.17,.012,.018],[0,.80+i*.026,.414],metal,.004);
  patch(50,24,(u,v)=>{
    const z=THREE.MathUtils.lerp(.67,1.51,u),a=(v*2-1)*Math.PI/2;
    const w=THREE.MathUtils.lerp(.27,.12,u),height=THREE.MathUtils.lerp(.83,.34,u);
    return [Math.sin(a)*w,.30+(height-.30)*Math.cos(a),z];
  },paint);
  // Engine cover fin with actual thickness.
  const finShape=new THREE.Shape();finShape.moveTo(.76,.67);finShape.lineTo(.79,.88);finShape.lineTo(1.48,.46);finShape.lineTo(1.55,.34);finShape.closePath();
  const finGeo=new VehicleExtrudeGeometry(finShape,{depth:.027,bevelEnabled:true,bevelThickness:.006,bevelSize:.006,bevelSegments:2});
  const fin=mesh(finGeo,paint,[.014,0,0]);fin.rotation.y=-Math.PI/2;
  for(const s of [-1,1])tube([[s*.12,.72,.92],[s*.11,.57,1.25],[s*.105,.35,1.57]],.012,white,30);
  // Separate, closed multi-element airfoil surfaces. The profiles are
  // cambered for appearance, but do NOT produce downforce in physics.
  function wing(span:number,front:number,chord:number,height:number,camber:number,thickness:number,mat:THREE.Material,sweep=.055){
    function surface(u:number,v:number,sign:number):Point{
      const x=u*span*.5,t=Math.abs(u),z=front+chord*v+sweep*t*t;
      const section=height+camber*Math.sin(Math.PI*v)+thickness*sign*Math.sin(Math.PI*v)+.030*t*t;
      return [x,section,z];
    }
    for(const s of [-1,1])patch(42,14,(u,v)=>surface(u*2-1,v,s),mat,s>0);
    for(const u of [-1,1])patch(14,4,(v,t)=>{
      const lo=surface(u,v,-1),hi=surface(u,v,1);return lo.map((n,j)=>THREE.MathUtils.lerp(n,hi[j],t)) as Point;
    },mat,u>0);
  }
  // Front: low broad mainplane, two raised flaps, endplates, nose pylons.
  wing(2.11,-1.915,.26,.02,.031,.024,carbon,.065);
  wing(2.03,-1.845,.22,.105,.045,.022,paint,.067);
  wing(1.93,-1.77,.16,.175,.038,.016,carbon,.060);
  for(const s of [-1,1]){
    box([.043,.31,.31],[s*1.04,.115,-1.75],carbon,.018);
    box([.050,.075,.25],[s*1.043,.29,-1.74],paint,.013);
    box([.025,.05,.22],[s*1.067,.26,-1.74],white,.008);
    box([.085,.15,.14],[s*.16,.17,-1.72],carbon,.019);
    box([.15,.05,.045],[s*.60,.15,-1.908],black,.012);
    box([.12,.025,.025],[s*.60,.15,-1.932],m.lamp,.008);
  }
  // Rear stacked wing, endplates, DRS-looking flap and central support.
  for(const s of [-1,1]){
    tube([[s*.14,.25,1.39],[s*.21,.48,1.49],[s*.24,.76,1.58]],.039,carbon,34);
    box([.05,.56,.45],[s*.84,.55,1.60],carbon,.018);
    box([.054,.19,.42],[s*.844,.76,1.60],paint,.017);
    box([.055,.046,.33],[s*.844,.79,1.60],white,.007);
  }
  wing(1.71,1.37,.32,.66,.035,.025,carbon,-.025);
  wing(1.69,1.50,.27,.80,.037,.023,paint,-.030);
  wing(1.62,1.64,.15,.88,.028,.015,carbon,-.018);
  // Central rain light, twin functional rear brake markers and exhaust.
  box([.19,.12,.075],[0,.23,1.79],black,.014);
  for(let j=0;j<3;j++)for(let i=0;i<4;i++)box([.033,.026,.024],[-.065+i*.043,.193+j*.035,1.84],m.red,.004);
  for(const s of [-1,1]){
    box([.17,.068,.07],[s*.24,.23,1.78],black,.013);
    box([.125,.040,.026],[s*.24,.23,1.818],m.red,.010);
  }
  rod([0,.36,1.53],[0,.35,1.76],.086,metal,48);ring(.077,.013,[0,.35,1.765],black,48);
  // Racing number 7 formed from actual white geometry (no official livery).
  const a=top(-1.08,-.28,.012),b=top(-1.39,-.54,.012),c=top(-1.39,.54,.012);
  tube([b,c,a],.015,white,18);
  body.userData.formulaWings=5;
}

export function createFormulaWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,rod,ring,ellipse}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.91;rubber.normalScale.set(.22,.22);
  const alloy=new THREE.MeshStandardMaterial({name:'metal',color:'#4c5961',metalness:.86,roughness:.33,normalScale:new THREE.Vector2(.34,.34)});
  const yellow=new THREE.MeshStandardMaterial({name:'paint',color:'#e4c54b',metalness:.12,roughness:.63});
  // Slick racing tyres, full tread with a soft shoulder and rim markings.
  const profile=[[.64,-.91],[.78,-1],[.93,-.95],[.985,-.82],[1,-.60],[1,.60],[.985,.82],[.93,.95],[.78,1],[.64,.91],[.64,-.91]].map(([rad,x])=>new THREE.Vector2(rad*r,x*w*.5));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.47;
    ring(r*.88,.009,[x,0,0],yellow,72).rotation.y=Math.PI/2;
    ring(r*.62,.018,[x,0,0],metal,64).rotation.y=Math.PI/2;
    const disc=mesh(new VehicleCylinderGeometry(r*.55,r*.55,.035,56),alloy,[s*w*.29,0,0]);disc.rotation.z=Math.PI/2;
    rod([s*w*.32,0,0],[s*w*.50,0,0],r*.25,metal,48);
    for(let i=0;i<10;i++){
      const a=i/10*Math.PI*2;
      rod([x,Math.cos(a)*r*.23,Math.sin(a)*r*.23],[x,Math.cos(a+.10)*r*.60,Math.sin(a+.10)*r*.60],.022,alloy,16);
    }
    rod([s*w*.50,0,0],[s*w*.60,0,0],r*.13,metal,24);
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2;
      ellipse([s*w*.53,Math.cos(a)*r*.18,Math.sin(a)*r*.18],[.014,.016,.016],metal,12);
    }
  }
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}

/** One CPU-updated indexed mesh for all twenty exposed suspension rods.
 * Linked endpoints use visual wheel transforms, with no new physics. */
export function createFormulaSuspension(body:THREE.Group,m:Materials){
  const count=20,source=new VehicleCylinderGeometry(.023,.023,1,12,1),src=source.getAttribute('position'),sn=source.getAttribute('normal'),si=source.index!;
  const stride=src.count,positions=new Float32Array(stride*count*3),normals=new Float32Array(positions.length),indices:number[]=[];
  for(let i=0;i<count;i++)for(let j=0;j<si.count;j++)indices.push(si.getX(j)+i*stride);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal',new THREE.BufferAttribute(normals,3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(indices);
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(),2.9);
  geo.boundingBox=new THREE.Box3(new THREE.Vector3(-1.5,-1.25,-2),new THREE.Vector3(1.5,1.25,2));
  const links=new THREE.Mesh(geo,m.dark);links.castShadow=true;links.receiveShadow=true;links.name='Triângulos e tirantes articulados';body.add(links);
  const inverse=new THREE.Quaternion(),orientation=new THREE.Quaternion(),centre=new THREE.Vector3(),axis=new THREE.Vector3(),start=new THREE.Vector3(),end=new THREE.Vector3(),delta=new THREE.Vector3(),mid=new THREE.Vector3(),p=new THREE.Vector3(),n=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  const update=(wheels:THREE.Group[])=>{
    inverse.copy(body.quaternion).invert();
    for(let i=0;i<4;i++){
      const wheel=wheels[i],s=i%2?1:-1,z=i<2?-1.12:1.15;
      centre.copy(wheel.position).sub(body.position).applyQuaternion(inverse);
      axis.set(1,0,0).applyQuaternion(wheel.quaternion).applyQuaternion(inverse).normalize();
      for(let j=0;j<5;j++){
        const upper=j<2,front=j%2===0;
        start.set(s*(j===4?.27:(i<2?.22:.30)),j===4?.42:upper?.25:.02,z+(front?-.27:.27));
        if(j===4)start.z=z+.06;
        end.copy(centre).addScaledVector(axis,-s*.145);end.y+=upper?.11:j===4?.035:-.095;
        delta.subVectors(end,start);const length=Math.max(.001,delta.length());
        orientation.setFromUnitVectors(up,delta.normalize());mid.copy(start).lerp(end,.5);
        for(let v=0;v<stride;v++){
          const k=(i*5+j)*stride+v;
          p.set(src.getX(v),src.getY(v)*length,src.getZ(v)).applyQuaternion(orientation).add(mid);
          n.set(sn.getX(v),sn.getY(v),sn.getZ(v)).applyQuaternion(orientation);
          positions[k*3]=p.x;positions[k*3+1]=p.y;positions[k*3+2]=p.z;
          normals[k*3]=n.x;normals[k*3+1]=n.y;normals[k*3+2]=n.z;
        }
      }
    }
    geo.getAttribute('position').needsUpdate=true;geo.getAttribute('normal').needsUpdate=true;geo.computeBoundingBox();
  };
  // Establish initial real coordinates before texture projection and reuse
  // immutable source attributes afterwards, disposing only the temporary mesh.
  const rest=sharedVehiclePhysics.suspensionRest-9.81/(4*sharedVehiclePhysics.suspensionStiffness);
  const initial=Array.from({length:4},(_,i)=>{const o=new THREE.Group();o.position.set(i%2?sharedVehiclePhysics.track:-sharedVehiclePhysics.track,-rest,i<2?-1.12:1.15);return o;});
  update(initial);
  source.dispose();return update;
}
