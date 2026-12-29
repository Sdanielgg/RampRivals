import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry } from './vehicle-detail';
import { displacementNoise } from './noise-displacement';
import type { VehicleSpec } from './vehicles';
import { batchModel } from './trail-models';

type Point=[number,number,number];
type Materials=Record<'paint'|'dark'|'metal'|'glass'|'lamp'|'red'|'marker',THREE.MeshStandardMaterial>;

/** All geometry lives in the shared chassis coordinate system, front -Z.
 * Wirework and sculpted plush are genuine 3D geometry, not billboards.
 */
function modelBuilder(root:THREE.Group){
  function mesh(geometry:THREE.BufferGeometry,material:THREE.Material,position:Point=[0,0,0]){
    const object=new THREE.Mesh(geometry,material);object.position.set(...position);root.add(object);return object;
  }
  function rod(a:Point,b:Point,r:number,material:THREE.Material,segments=16){
    const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),direction=to.clone().sub(from);
    const mid=from.clone().lerp(to,.5);
    const object=mesh(new VehicleCylinderGeometry(r,r,direction.length(),segments,1),material,[mid.x,mid.y,mid.z]);
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
    return object;
  }
  function curve(points:Point[],r:number,material:THREE.Material,segments=32,closed=false){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed,'centripetal'),segments,r,16,closed),material);
  }
  function roundedBox(size:Point,position:Point,material:THREE.Material,r=.04){
    const [w,h,d]=size,b=Math.min(r,w*.24,h*.24,d*.24);
    const shape=new THREE.Shape();
    shape.moveTo(-w/2+b,-h/2+b);shape.lineTo(w/2-b,-h/2+b);shape.lineTo(w/2-b,h/2-b);shape.lineTo(-w/2+b,h/2-b);shape.closePath();
    const geometry=new VehicleExtrudeGeometry(shape,{depth:d-b*2,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:5,steps:1,curveSegments:12});
    geometry.translate(0,0,-d/2+b);return mesh(geometry,material,position);
  }
  function ellipsoid(position:Point,scale:Point,material:THREE.Material,plush=false,seed=1){
    // Reserve fine tessellation for the silhouette and face; tiny wheel
    // recesses and eye highlights need fewer segments at this scale.
    const size=Math.max(...scale);
    const segments=plush?(size>=.23?48:32):(size>=.12?32:size>=.075?24:16);
    const rings=plush?(size>=.23?32:24):(size>=.12?24:size>=.075?16:12);
    const geometry=new VehicleSphereGeometry(1,segments,rings),p=geometry.getAttribute('position');
    // Coherent object-space displacement gives the stuffed fabric subtle
    // unevenness instead of a perfectly rigid plastic sphere.
    if(plush){
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        const k=1+displacementNoise(x*7,y*7,z*7,seed)*.023+displacementNoise(x*19,y*19,z*19,seed+17)*.009;
        p.setXYZ(i,x*k,y*k,z*k);
      }
      p.needsUpdate=true;geometry.computeVertexNormals();
    }
    const object=mesh(geometry,material,position);object.scale.set(...scale);return object;
  }
  return {mesh,rod,curve,roundedBox,ellipsoid};
}

export const cartLampLayout={front:[.64,.52,-1.84],rear:[.64,.53,1.81]} as const;

/** A supermarket trolley scaled to the racing chassis. A working wire basket,
 * lower tubular rack, child seat, plush teddy, caster housings and lamp lenses.
 */
export function addCartBody(body:THREE.Group,m:Materials){
  const {mesh,rod,curve,roundedBox,ellipsoid}=modelBuilder(body);
  m.metal.color.set('#bec9d0');m.metal.metalness=.83;m.metal.roughness=.28;
  m.paint.roughness=.43;m.paint.metalness=.04;m.paint.flatShading=false;
  m.dark.roughness=.68;m.dark.flatShading=false;
  const chrome=m.metal,plastic=m.paint,trim=m.dark;
  const base=(t:number,v:number,side:number):Point=>[
    side*THREE.MathUtils.lerp(THREE.MathUtils.lerp(.62,.72,t),THREE.MathUtils.lerp(.82,.94,t),v),
    THREE.MathUtils.lerp(.29,THREE.MathUtils.lerp(.97,1.15,t),v),
    THREE.MathUtils.lerp(THREE.MathUtils.lerp(-1.55,1.26,t),THREE.MathUtils.lerp(-1.68,1.39,t),v),
  ];
  let rods=0;
  function wire(a:Point,b:Point,r=.012){rod(a,b,r,chrome);rods++;}
  // Smooth perimeter hoops with softly rounded corners. Every vertical and
  // horizontal strand has real volume so light and shadows pass between wires.
  for(const v of [0,1]){
    const a=base(0,v,-1),b=base(0,v,1),c=base(1,v,1),d=base(1,v,-1);
    const corner=.075;
    curve([[a[0]+corner,a[1],a[2]],[b[0]-corner,b[1],b[2]],[b[0],b[1],b[2]+corner],
      [c[0],c[1],c[2]-corner],[c[0]-corner,c[1],c[2]],[d[0]+corner,d[1],d[2]],
      [d[0],d[1],d[2]-corner],[a[0],a[1],a[2]+corner]],v===1?.028:.024,chrome,96,true);
  }
  for(const side of [-1,1]){
    for(let i=0;i<=19;i++){
      const t=i/19;wire(base(t,0,side),base(t,1,side),i%5===0?.016:.011);
    }
    for(let j=1;j<=6;j++){const v=j/7;wire(base(0,v,side),base(1,v,side),.012);}
    rod(base(0,0,side),base(0,1,side),.027,chrome);
    rod(base(1,0,side),base(1,1,side),.028,chrome);
  }
  for(const t of [0,1]){
    for(let i=0;i<=12;i++){
      const u=i/12;
      const interpolate=(v:number):Point=>{
        const a=base(t,v,-1),b=base(t,v,1);return [THREE.MathUtils.lerp(a[0],b[0],u),a[1],a[2]];
      };
      wire(interpolate(0),interpolate(1),.012);
    }
    for(let j=1;j<=6;j++)wire(base(t,j/7,-1),base(t,j/7,1),.012);
  }
  // The floor is mesh too, not a solid rectangle.
  for(let i=1;i<13;i++){
    const u=i/13;
    wire([THREE.MathUtils.lerp(-.62,.62,u),.292,-1.55],[THREE.MathUtils.lerp(-.72,.72,u),.292,1.26],.011);
  }
  for(let i=1;i<20;i++)wire(base(i/20,0,-1),base(i/20,0,1),.012);
  body.userData.cartWireCount=rods;
  // Tubular welded under-frame, lower rack and four caster mounting forks.
  for(const side of [-1,1]){
    curve([[side*.80,.18,-1.55],[side*.79,.04,-1.32],[side*.76,.02,-.55],[side*.77,.04,.65],[side*.80,.19,1.37]],.048,chrome,44);
    curve([[side*.70,.31,-1.16],[side*.71,.12,-.94],[side*.76,.06,-.73]],.036,chrome,20);
    curve([[side*.74,.28,1.0],[side*.79,.14,.95],[side*.77,.044,.66]],.036,chrome,20);
    for(const z of [-1.12,1.15]){
      roundedBox([.27,.10,.29],[side*.96,.16,z],chrome,.035);
      rod([side*.96,.21,z],[side*.96,.055,z],.085,chrome,24);
      // U-like fork beside the rim, kept clear of the rolling geometry.
      for(const wing of [-1,1]){
        const x=side*.96+wing*.178;
        curve([[side*.96+wing*.085,.15,z],[x,.10,z],[x,-.15,z]],.032,chrome,16);
        const hub=mesh(new VehicleCylinderGeometry(.065,.065,.028,24),chrome,[x,-.15,z]);hub.rotation.z=Math.PI/2;
      }
    }
  }
  for(let i=0;i<10;i++){const z=-1.24+i*.264;rod([-.76,.055,z],[.76,.055,z],.019,chrome);}
  rod([-.80,.13,-1.48],[.80,.13,-1.48],.042,chrome);
  rod([-.80,.13,1.43],[.80,.13,1.43],.042,chrome);
  // Rear handle: curved welded supports and a thick red plastic grip.
  for(const side of [-1,1]){
    curve([[side*.88,.87,1.24],[side*.91,1.13,1.40],[side*.82,1.28,1.62],[side*.75,1.28,1.75]],.035,chrome,30);
  }
  rod([-.78,1.28,1.75],[.78,1.28,1.75],.063,plastic,32);
  for(const x of [-.80,.80])ellipsoid([x,1.28,1.75],[.07,.064,.064],trim);
  // Hinged child-seat: red plastic slats, back rest and leg openings.
  roundedBox([.86,.075,.49],[0,.58,.91],plastic,.025);
  roundedBox([.86,.39,.075],[0,.79,1.19],plastic,.027);
  for(const side of [-1,1]){
    rod([side*.42,.61,.66],[side*.42,.98,1.19],.024,chrome);
    roundedBox([.10,.28,.065],[side*.38,.76,.65],plastic,.024);
  }
  rod([-.40,.66,.63],[.40,.66,.63],.024,chrome);
  // A small yoke clipped to the basket so the teddy appears to drive.
  rod([-.37,1.03,.31],[.37,1.03,.31],.034,trim,24);
  for(const side of [-1,1])rod([side*.37,1.03,.31],[side*.54,.76,.34],.024,chrome);
  // Dedicated head and rear lights with brushed metal bezels and lenses.
  for(const side of [-1,1]){
    for(const [layout,lens,sign] of [[cartLampLayout.front,m.lamp,-1],[cartLampLayout.rear,m.red,1]] as const){
      const x=side*layout[0],y=layout[1],z=layout[2];
      rod([x,y-.16,z-sign*.10],[x,y,z-sign*.08],.034,chrome,20);
      const shell=mesh(new VehicleCylinderGeometry(.125,.14,.105,40),trim,[x,y,z-sign*.032]);shell.rotation.x=Math.PI/2;
      const ring=mesh(new VehicleTorusGeometry(.102,.015,16,40),chrome,[x,y,z+sign*.027]);
      ring.rotation.y=sign>0?0:Math.PI;
      ellipsoid([x,y,z+sign*.028],[.101,.101,.039],lens);
    }
  }
  // The toy's fur is a displaced high-resolution mesh, with a matte PBR
  // textile-like grain and soft warm colours. Each sewing detail is geometry.
  const fur=new THREE.MeshStandardMaterial({name:'plush',color:'#b77e49',roughness:.96,metalness:0,normalScale:new THREE.Vector2(.55,.55)});
  const pale=new THREE.MeshStandardMaterial({name:'plush-light',color:'#e4bd8c',roughness:.975,metalness:0,normalScale:new THREE.Vector2(.45,.45)});
  const ear=new THREE.MeshStandardMaterial({name:'plush-light',color:'#c9916b',roughness:.96,normalScale:new THREE.Vector2(.45,.45)});
  const stitch=new THREE.MeshStandardMaterial({name:'plush-stitch',color:'#66442f',roughness:1});
  const eyes=new THREE.MeshStandardMaterial({name:'toy-eye',color:'#171219',roughness:.17,metalness:.06});
  const sparkle=new THREE.MeshStandardMaterial({color:'#fffde8',roughness:.23});
  ellipsoid([0,.93,.91],[.32,.37,.27],fur,true,13);
  ellipsoid([0,.90,.70],[.23,.27,.12],pale,true,17);
  for(const side of [-1,1]){
    const leg=ellipsoid([side*.18,.71,.64],[.145,.17,.22],fur,true,31+side);leg.rotation.x=-.30;
    ellipsoid([side*.18,.69,.455],[.11,.105,.07],pale,true,37+side);
    const arm=ellipsoid([side*.315,1.04,.63],[.13,.205,.135],fur,true,41+side);arm.rotation.z=side*-.52;arm.rotation.x=-.60;
    ellipsoid([side*.35,1.045,.395],[.128,.10,.13],fur,true,51+side);
    // Tiny dark stitched toes, not opaque cart decals.
    for(let i=0;i<3;i++)curve([[side*.18+(i-1)*.040,.708,.390],[side*.18+(i-1)*.040,.685,.388]],.004,stitch,7);
    ellipsoid([side*.237,1.627,.86],[.136,.135,.105],fur,true,61+side);
    ellipsoid([side*.237,1.627,.78],[.087,.087,.034],ear,true,67+side);
  }
  ellipsoid([0,1.405,.85],[.298,.303,.265],fur,true,73);
  ellipsoid([0,1.317,.615],[.177,.128,.10],pale,true,79);
  for(const side of [-1,1]){
    ellipsoid([side*.116,1.438,.620],[.043,.051,.030],eyes);
    ellipsoid([side*.116-.012,1.454,.596],[.010,.012,.008],sparkle);
    // A sewn brow and smile catch light in close-ups.
    curve([[side*.075,1.505,.622],[side*.116,1.514,.619],[side*.158,1.502,.633]],.006,stitch,18);
    curve([[0,1.284,.512],[side*.036,1.255,.525],[side*.075,1.266,.542]],.005,stitch,16);
  }
  ellipsoid([0,1.350,.515],[.068,.046,.043],eyes);
  curve([[0,1.316,.496],[0,1.285,.511]],.005,stitch,9);
  // Seam stitches on the back of the head, also visible from the chase camera.
  for(let n=0;n<12;n++){
    const a=.1+n*.18,b=a+.07;
    curve([[0,1.405+Math.sin(a)*.300,.85+Math.cos(a)*.264],
           [0,1.405+Math.sin(b)*.300,.85+Math.cos(b)*.264]],.0036,stitch,8);
  }
  const bow=new THREE.MeshStandardMaterial({name:'paint',color:'#943c30',roughness:.84});
  ellipsoid([-.085,1.143,.585],[.10,.052,.044],bow).rotation.z=.28;
  ellipsoid([.085,1.143,.585],[.10,.052,.044],bow).rotation.z=-.28;
  ellipsoid([0,1.142,.554],[.041,.044,.037],bow);
}

/** Large caster-inspired road wheels share the precise radius and track of
 * every other model. The rim, tread and fork are purely cosmetic. */
export function createCartWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,ellipsoid,rod}=modelBuilder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  const profile=[[.60,-.94],[.78,-1],[.94,-.92],[1,-.60],[1,.60],[.94,.92],[.78,1],[.60,.94],[.60,-.94]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,64),rubber).rotation.z=Math.PI/2;
  for(const side of [-1,1]){
    const x=side*w*.48;
    const disk=mesh(new VehicleCylinderGeometry(r*.67,r*.67,.035,64),metal,[x,0,0]);disk.rotation.z=Math.PI/2;
    const ring=mesh(new VehicleTorusGeometry(r*.62,.018,16,64),metal,[x+side*.022,0,0]);ring.rotation.y=Math.PI/2;
    const center=mesh(new VehicleCylinderGeometry(r*.23,r*.23,.050,40),metal,[x+side*.025,0,0]);center.rotation.z=Math.PI/2;
    for(let i=0;i<8;i++){
      const a=i/8*Math.PI*2;
      ellipsoid([x+side*.035,Math.cos(a)*r*.4,Math.sin(a)*r*.4],[.012,.035,.035],rubber);
      rod([x+side*.035,Math.cos(a)*r*.18,Math.sin(a)*r*.18],[x+side*.035,Math.cos(a)*r*.48,Math.sin(a)*r*.48],.015,metal,12);
    }
  }
  // Moulded shallow circumferential grooves remain within the rolling radius.
  for(const x of [-w*.24,0,w*.24]){
    const groove=mesh(new VehicleTorusGeometry(r-.012,.009,12,64),rubber,[x,0,0]);groove.rotation.y=Math.PI/2;
  }
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(1,r*2/size.y,r*2/size.z);
  return root;
}
