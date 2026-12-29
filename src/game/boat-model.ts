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
  return {mesh,box,patch,rod,tube,ring,ellipse};
}

export const boatLampLayout={front:[.20,.63,-1.77],rear:[.68,.56,1.57]} as const;

/** A compact recreational speedboat riding on the common four-wheel chassis.
 * The hull, cockpit and motor are completely cosmetic; there is no buoyancy
 * or propeller thrust in the racing simulation. */
export function addBoatBody(body:THREE.Group,m:Materials){
  const {mesh,box,patch,rod,tube,ring,ellipse}=builder(body);
  const navy=m.paint;navy.metalness=.32;navy.roughness=.30;navy.flatShading=false;navy.normalScale.set(.27,.27);
  const white=new THREE.MeshStandardMaterial({name:'paint',color:'#f4f3e8',metalness:.20,roughness:.36,normalScale:new THREE.Vector2(.27,.27)});
  const redLine=new THREE.MeshStandardMaterial({name:'paint',color:'#c44834',metalness:.16,roughness:.38});
  const vinyl=new THREE.MeshStandardMaterial({name:'trim',color:'#efe0c4',roughness:.76,normalScale:new THREE.Vector2(.27,.27)});
  const vinylBlue=new THREE.MeshStandardMaterial({name:'trim',color:'#254b5e',roughness:.70,normalScale:new THREE.Vector2(.28,.28)});
  const teak=new THREE.MeshStandardMaterial({name:'paint',color:'#b98653',metalness:0,roughness:.78,normalScale:new THREE.Vector2(.31,.31)});
  const teakLight=new THREE.MeshStandardMaterial({name:'paint',color:'#cc9e68',metalness:0,roughness:.76,normalScale:new THREE.Vector2(.31,.31)});
  const seam=m.dark;seam.color.set('#202b31');seam.roughness=.70;seam.flatShading=false;
  const metal=m.metal;metal.color.set('#c7d0d0');metal.metalness=.86;metal.roughness=.28;metal.normalScale.set(.30,.30);
  const motor=new THREE.MeshStandardMaterial({name:'metal',color:'#39464d',metalness:.71,roughness:.46,normalScale:new THREE.Vector2(.33,.33)});
  const rubber=new THREE.MeshStandardMaterial({name:'trim',color:'#1e292f',roughness:.84});
  const gauge=new THREE.MeshStandardMaterial({color:'#101f28',roughness:.43});
  m.glass.color.set('#7ab7c8');m.glass.roughness=.16;m.glass.metalness=.12;m.glass.transparent=true;m.glass.opacity=.40;m.glass.depthWrite=false;m.glass.side=THREE.DoubleSide;
  // z, half beam, sheer height. A pointed bow, deep V hull and flat transom.
  const stations=[[-1.88,.055,.69],[-1.78,.26,.70],[-1.52,.57,.67],[-1.12,.84,.64],[-.65,.96,.62],
    [0,.98,.62],[.68,.97,.62],[1.18,.92,.60],[1.49,.78,.58]];
  const z0=-1.88,z1=1.49,cockpitFront=-.62,cockpitBack=1.35;
  function sample(z:number,c:number){
    let i=0;while(i<stations.length-2&&z>stations[i+1][0])i++;
    const a=stations[i],b=stations[i+1],d=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/d,0,1),t2=t*t,t3=t2*t;
    const slope=(j:number)=>(stations[j+1][c]-stations[j][c])/(stations[j+1][0]-stations[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===stations.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    return (2*t3-3*t2+1)*a[c]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[c]+(t3-t2)*d*tangent(i+1);
  }
  function keel(z:number){return -.15+.42*THREE.MathUtils.smoothstep(-z,1.24,1.88);}
  function chine(z:number){
    let y=.035;
    // The notches over the common axles are small racing wheel wells,
    // smoothly incorporated into the V-shaped boat hull.
    for(const axle of [-1.12,1.15]){
      const t=(z-axle)/.60;
      if(Math.abs(t)<1)y=Math.max(y,-.28+.58*Math.sqrt(1-t*t));
    }
    return Math.max(y,keel(z)+.055);
  }
  function side(s:number,z:number,v:number,offset=0):Point{
    const w=sample(z,1);
    return [s*(w*(.74+.26*v+.035*Math.sin(Math.PI*v))+offset),THREE.MathUtils.lerp(chine(z),sample(z,2),v),z];
  }
  function hullBottom(s:number,z:number,v:number):Point{
    const p=side(s,z,0);
    // Closed V: a bevelled keel flows continuously into the chine.
    return [p[0]*v,THREE.MathUtils.lerp(keel(z),p[1],Math.pow(v,1.33)),z];
  }
  const cabinWidth=(z:number)=>Math.max(.34,sample(z,1)-.18);
  // Thick, smooth hull sides and their connected underside. The deep V is
  // real geometry, not a painted line on an open shell.
  for(const s of [-1,1]){
    patch(128,26,(u,v)=>side(s,THREE.MathUtils.lerp(z0,z1,u),v*.60),navy,s>0);
    patch(128,18,(u,v)=>side(s,THREE.MathUtils.lerp(z0,z1,u),.60+.40*v),white,s>0);
    patch(128,24,(u,v)=>hullBottom(s,THREE.MathUtils.lerp(z0,z1,u),v),navy,s>0);
    patch(118,4,(u,v)=>side(s,THREE.MathUtils.lerp(z0+.014,z1,u),.58+.039*v,.008),redLine,s>0);
    tube(Array.from({length:65},(_,i)=>side(s,THREE.MathUtils.lerp(z0,z1,i/64),1,.009)),.025,metal,80);
    // Long spray rails and keel strakes are actual underside geometry.
    for(const v of [.43,.76]){
      tube(Array.from({length:42},(_,i)=>{
        const p=hullBottom(s,THREE.MathUtils.lerp(-1.65,1.37,i/41),v);p[1]-=.015;return p;
      }),.015,navy,56);
    }
    // Wheel-arch edging follows the matching carved hull contour exactly.
    for(const axle of [-1.12,1.15]){
      const a=Math.max(z0,axle-.60),b=Math.min(z1,axle+.60);
      tube(Array.from({length:35},(_,i)=>side(s,THREE.MathUtils.lerp(a,b,i/34),0,.007)),.017,white,48);
    }
    // Cockpit rim and padded inner walls; seats are in a real opening.
    patch(72,16,(u,v)=>{
      const z=THREE.MathUtils.lerp(cockpitFront,cockpitBack,u);
      return [s*THREE.MathUtils.lerp(side(s,z,1)[0]*s,cabinWidth(z),v),sample(z,2)+.045*Math.sin(v*Math.PI),z];
    },white,s>0);
    patch(72,14,(u,v)=>{
      const z=THREE.MathUtils.lerp(cockpitFront,cockpitBack,u);
      return [s*THREE.MathUtils.lerp(cabinWidth(z),cabinWidth(z)-.12,v),THREE.MathUtils.lerp(sample(z,2),.24,v),z];
    },vinylBlue,s>0);
    tube(Array.from({length:40},(_,i)=>{const z=THREE.MathUtils.lerp(cockpitFront,cockpitBack,i/39);return [s*cabinWidth(z),sample(z,2)+.014,z] as Point;}),.022,vinyl,48);
    // Side grab rail, marine cleats and step strips.
    tube([[s*.76,.65,.36],[s*.77,.79,.43],[s*.76,.79,1.20],[s*.70,.65,1.28]],.024,metal,40);
    for(const z of [-1.04,1.15]){
      const x=s*sample(z,1)*.84,y=sample(z,2)+.027;
      box([.13,.034,.20],[x,y,z],metal,.018);
      rod([x,y+.025,z-.08],[x,y+.025,z+.08],.022,metal,20);
    }
    box([.13,.035,.43],[s*.76,.11,.08],seam,.018);
  }
  // Close the bow and transom. Three surface bands meet the hull and the
  // pointed deck exactly, so the bottom stays sealed during upside-down flips.
  for(const z of [z0,z1]){
    const sign=z===z0?-1:1;
    patch(40,18,(u,v)=>{
      const q=u*2-1,p=hullBottom(Math.sign(q)||1,z,Math.abs(q));
      return [p[0],THREE.MathUtils.lerp(p[1],chine(z),v),z];
    },navy,sign<0);
    for(const [a,b,mat] of [[0,.60,navy],[.60,1,white]] as const)patch(44,14,(u,v)=>{
      const q=u*2-1,h=side(Math.sign(q)||1,z,THREE.MathUtils.lerp(a,b,v));
      return [h[0]*Math.abs(q),h[1],z];
    },mat,sign<0);
    patch(44,3,(u,v)=>{const q=u*2-1,h=side(Math.sign(q)||1,z,.58+.039*v);return [h[0]*Math.abs(q),h[1],z+sign*.007];},redLine,sign<0);
  }
  // Bow deck: raised moulded sunpad with central nautical teak insert.
  function bowDeck(z:number,u:number,lift=0):Point{
    return [u*sample(z,1),sample(z,2)+.09*Math.pow(Math.max(0,1-u*u),.65)+lift,z];
  }
  patch(74,44,(u,v)=>bowDeck(THREE.MathUtils.lerp(z0,cockpitFront,u),v*2-1),white);
  patch(48,18,(u,v)=>bowDeck(THREE.MathUtils.lerp(-1.63,-.80,u),(v*2-1)*.52,.009),teak);
  for(let i=0;i<5;i++){
    const u=-.40+i*.20;
    tube(Array.from({length:30},(_,j)=>bowDeck(THREE.MathUtils.lerp(-1.61,-.81,j/29),u,.018)),.005,seam,36);
  }
  const hatch=box([.42,.044,.30],[0,.76,-1.02],teakLight,.032);hatch.rotation.x=-.02;
  box([.14,.017,.024],[0,.789,-.92],metal,.005);
  for(const s of [-1,1]){
    // Elegant bow railing; upper rail follows the curvature of the deck.
    tube([bowDeck(-1.79,s*.70,.035),bowDeck(-1.56,s*.88,.15),bowDeck(-1.20,s*.91,.15),bowDeck(-.86,s*.91,.11),bowDeck(-.73,s*.91,.035)],.020,metal,56);
    for(const z of [-1.55,-1.20,-.86])rod(bowDeck(z,s*.90,.014),bowDeck(z,s*.90,.122),.015,metal,16);
  }
  ring(.071,.014,[0,.64,-1.851],metal,36);
  // Two real bow lamps recessed into the hull, plus rear racing brake lights.
  for(const s of [-1,1]){
    const x=s*boatLampLayout.front[0],y=boatLampLayout.front[1],z=boatLampLayout.front[2];
    const housing=ellipse([x,y,z],[.12,.074,.068],seam,36);housing.rotation.y=s*.52;
    const lens=ellipse([x+s*.015,y,z-.039],[.092,.052,.026],m.lamp,40);lens.rotation.y=s*.52;
    box([.25,.092,.075],[s*.68,.56,1.50],seam,.022);
    box([.205,.058,.040],[s*.68,.56,1.553],m.red,.016);
  }
  patch(14,32,(u,v)=>{const z=THREE.MathUtils.lerp(cockpitBack,z1,u);return [sample(z,1)*(v*2-1),sample(z,2),z];},white);
  // Floor, aft deck and transom bench. Contrasting wooden deck boards and
  // dark seams indicate a true floor, not a transparent open bottom.
  box([1.54,.085,1.94],[0,.205,.35],navy,.028);
  for(let i=0;i<11;i++)box([.128,.030,1.72],[-.66+i*.132,.264,.38],i%3===0?teakLight:teak,.008);
  box([1.44,.32,.12],[0,.40,1.38],white,.030);
  box([1.41,.09,.36],[0,.47,1.05],vinyl,.041);
  box([1.38,.29,.12],[0,.65,1.24],vinyl,.045);
  for(const s of [-1,1]){
    box([.075,.23,.11],[s*.34,.66,1.168],vinylBlue,.018);
    box([.20,.14,.52],[s*.65,.35,.55],vinyl,.028);
    box([.075,.19,.55],[s*.70,.59,.56],vinylBlue,.030);
  }
  // Two cushioned captain's chairs with gilded seam lines and pedestals.
  for(const s of [-1,1]){
    const x=s*.34;
    rod([x,.27,.15],[x,.44,.15],.073,metal,32);
    rod([x,.28,.15],[x,.30,.15],.125,metal,40);
    box([.46,.13,.43],[x,.47,.12],vinyl,.05);
    ellipse([x,.54,.105],[.202,.059,.19],vinyl,32);
    const back=box([.45,.43,.115],[x,.72,.33],vinyl,.05);back.rotation.x=.18;
    ellipse([x,.72,.267],[.19,.18,.06],vinyl,40).rotation.x=.18;
    for(const side of [-1,1]){
      ellipse([x+side*.203,.62,.22],[.055,.15,.13],vinylBlue,24);
      tube([[x+side*.18,.55,-.03],[x+side*.18,.56,.11],[x+side*.18,.55,.27]],.0045,seam,18);
    }
    box([.28,.094,.115],[x,.94,.37],vinylBlue,.026).rotation.x=.16;
  }
  // Swept boat windscreen has transparent glass and real metal frame. The
  // helm console and instrument dials remain visible through the glazing.
  function windshield(u:number,v:number):Point{
    return [u*THREE.MathUtils.lerp(.78,.68,v),THREE.MathUtils.lerp(.64,1.14-.045*u*u,v),THREE.MathUtils.lerp(-.67,-.39,v)+.24*u*u];
  }
  patch(24,56,(u,v)=>windshield(v*2-1,u),m.glass);
  for(const v of [0,1])tube(Array.from({length:33},(_,i)=>windshield(i/16-1,v)),.018,metal,48);
  for(const s of [-1,1]){
    tube(Array.from({length:17},(_,i)=>windshield(s,i/16)),.019,metal,28);
    tube([windshield(s,0),[s*.77,.65,.15],[s*.71,.96,.25],windshield(s,1)],.014,metal,32);
    patch(20,12,(u,v)=>{const a=windshield(s,v);return [THREE.MathUtils.lerp(a[0],s*THREE.MathUtils.lerp(.77,.71,v),u),THREE.MathUtils.lerp(a[1],.65+.31*v,u),THREE.MathUtils.lerp(a[2],.15+.10*v,u)];},m.glass,s>0);
  }
  tube(Array.from({length:16},(_,i)=>windshield(0,i/15)),.012,metal,24);
  box([.67,.26,.32],[.34,.57,-.44],navy,.05);
  box([.58,.075,.22],[.34,.715,-.40],seam,.027).rotation.x=.18;
  for(const x of [.20,.45]){
    const p:Point=[x,.718,-.273];
    mesh(new THREE.CircleGeometry(.058,40),gauge,p);
    ring(.061,.007,p,metal,40);
    rod([x,.718,-.266],[x+.026,.749,-.266],.004,redLine,10);
    for(let i=0;i<7;i++){
      const a=(-.65+i*.22)*Math.PI;rod([x+.043*Math.sin(a),.718+.043*Math.cos(a),-.265],[x+.052*Math.sin(a),.718+.052*Math.cos(a),-.265],.0025,white,8);
    }
  }
  rod([.34,.60,-.28],[.34,.68,-.157],.030,metal,24);
  ring(.139,.021,[.34,.68,-.157],seam,56).rotation.x=-.22;
  for(const a of [0,Math.PI*2/3,Math.PI*4/3])rod([.34,.68,-.157],[.34+Math.sin(a)*.12,.68+Math.cos(a)*.117,-.157-.025*Math.cos(a)],.014,metal,16);
  ellipse([.34,.68,-.157],[.056,.051,.035],metal,24);
  box([.14,.14,.26],[.66,.51,-.14],seam,.018);
  rod([.66,.59,-.14],[.66,.73,-.08],.019,metal,24);
  ellipse([.66,.74,-.08],[.046,.028,.041],rubber,20);
  // Sculpted outboard motor fixed to the transom. The lower leg and its
  // little propeller are folded high enough to clear the road chassis.
  box([.52,.25,.13],[0,.51,1.52],metal,.028);
  for(const s of [-1,1])box([.085,.27,.12],[s*.20,.52,1.60],motor,.019);
  box([.52,.40,.32],[0,.65,1.68],motor,.070);
  ellipse([0,.80,1.68],[.268,.09,.166],motor,48);
  box([.54,.08,.28],[0,.59,1.70],navy,.028);
  for(const s of [-1,1]){
    box([.035,.10,.22],[s*.294,.73,1.67],seam,.016);
    for(let i=0;i<4;i++)box([.039,.014,.17],[s*.314,.70+i*.025,1.67],metal,.003);
    tube([[s*.24,.44,1.55],[s*.25,.32,1.66],[s*.18,.25,1.72]],.033,motor,22);
  }
  box([.22,.47,.17],[0,.26,1.65],motor,.038);
  box([.34,.045,.30],[0,.055,1.73],metal,.019);
  ellipse([0,.04,1.73],[.11,.095,.15],motor,32);
  rod([0,.045,1.73],[0,.045,1.896],.055,metal,40);
  const propeller=metal.clone();propeller.side=THREE.DoubleSide;
  for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3;
    patch(14,8,(u,v)=>{
      const r=.052+.116*u,theta=a+.50*u+(v-.5)*(.67-.37*u);
      return [r*Math.cos(theta),.045+r*Math.sin(theta),1.868+.035*Math.sin((v-.5)*Math.PI)*u];
    },propeller);
  }
  ring(.052,.009,[0,.045,1.910],metal,32);
  // The reinforced amphibious-looking frame is purely visual. Suspension,
  // wheel contact and weight are those of every other racing vehicle.
  for(const s of [-1,1]){
    box([.11,.065,2.50],[s*.46,-.105,0],seam,.023);
    for(const z of [-1.12,1.15])rod([s*.43,-.14,z],[s*.86,-.14,z],.05,metal,24);
  }
  body.userData.boatCockpitSeats=2;
}

export function createBoatWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,rod,ring,ellipse}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  rubber.flatShading=false;rubber.roughness=.91;
  const alloy=new THREE.MeshStandardMaterial({name:'metal',color:'#687983',metalness:.85,roughness:.32,normalScale:new THREE.Vector2(.33,.33)});
  const profile=[[.60,-.94],[.78,-1],[.94,-.92],[1,-.60],[1,.60],[.94,.92],[.78,1],[.60,.94],[.60,-.94]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,72),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    ring(r*.65,.020,[x,0,0],metal,64).rotation.y=Math.PI/2;
    rod([s*w*.28,0,0],[s*w*.51,0,0],r*.25,metal,48);
    const rotor=mesh(new VehicleCylinderGeometry(r*.56,r*.56,.028,48),alloy,[s*w*.27,0,0]);rotor.rotation.z=Math.PI/2;
    for(let i=0;i<6;i++){
      const a=i/6*Math.PI*2;
      rod([x,Math.cos(a)*r*.21,Math.sin(a)*r*.21],[x,Math.cos(a+.12)*r*.65,Math.sin(a+.12)*r*.65],.033,alloy,24);
      ellipse([s*w*.54,Math.cos(a)*r*.16,Math.sin(a)*r*.16],[.014,.024,.024],metal,12);
    }
  }
  for(const x of [-w*.28,0,w*.28])mesh(new VehicleTorusGeometry(r-.012,.009,8,64),rubber,[x,0,0]).rotation.y=Math.PI/2;
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
