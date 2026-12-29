import * as THREE from 'three';
import { VehicleSphereGeometry,VehicleCylinderGeometry,VehicleLatheGeometry,VehicleTubeGeometry,VehicleTorusGeometry,VehicleExtrudeGeometry,vehicleSegments } from './vehicle-detail';
import type { VehicleSpec } from './vehicles';
import { batchModel } from './trail-models';
import { emissiveMaterial } from './emissive';

type Point=[number,number,number];
type Materials=Record<'paint'|'dark'|'metal'|'glass'|'lamp'|'red'|'marker',THREE.MeshStandardMaterial>;

function builder(root:THREE.Group){
  function mesh(geo:THREE.BufferGeometry,mat:THREE.Material,p:Point=[0,0,0]){
    const object=new THREE.Mesh(geo,mat);object.position.set(...p);root.add(object);return object;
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
  function line(points:Point[],r:number,mat:THREE.Material,steps=16){
    return mesh(new VehicleTubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),steps,r,8,false),mat);
  }
  function cylinder(radius:number,depth:number,p:Point,mat:THREE.Material,n=48){
    const object=mesh(new VehicleCylinderGeometry(radius,radius,depth,n),mat,p);object.rotation.z=Math.PI/2;return object;
  }
  return {mesh,box,patch,line,cylinder};
}

// Compact outline lettering built as bevelled, vector-like 3D strokes.
const glyphs:Record<string,number[][][]> = {
  A:[[[0,0],[.5,1],[1,0]],[[.23,.42],[.77,.42]]],
  'Â':[[[0,0],[.5,1],[1,0]],[[.23,.42],[.77,.42]],[[.25,1.10],[.5,1.25],[.75,1.10]]],
  M:[[[0,0],[0,1],[.5,.39],[1,1],[1,0]]],
  B:[[[0,0],[0,1],[.72,1],[1,.85],[1,.64],[.72,.5],[0,.5]],[[.72,.5],[1,.33],[1,.15],[.72,0],[0,0]]],
  U:[[[0,1],[0,.16],[.19,0],[.81,0],[1,.16],[1,1]]],
  L:[[[0,1],[0,0],[1,0]]],
  N:[[[0,0],[0,1],[1,0],[1,1]]],
  C:[[[1,.88],[.79,1],[.2,1],[0,.82],[0,.18],[.2,0],[.79,0],[1,.12]]],
  I:[[[.5,0],[.5,1]]],
  '1':[[[.25,.78],[.5,1],[.5,0]],[[.18,0],[.82,0]]],
  '2':[[[0,.82],[.2,1],[.8,1],[1,.81],[1,.62],[0,0],[1,0]]],
  R:[[[0,0],[0,1],[.75,1],[1,.82],[1,.61],[.75,.48],[0,.48]],[[.50,.48],[1,0]]],
  E:[[[1,1],[0,1],[0,0],[1,0]],[[0,.5],[.86,.5]]],
  S:[[[1,.87],[.8,1],[.2,1],[0,.82],[0,.66],[.2,.51],[.8,.49],[1,.32],[1,.16],[.8,0],[.2,0],[0,.12]]],
  G:[[[1,.85],[.8,1],[.2,1],[0,.8],[0,.2],[.2,0],[.85,0],[1,.19],[1,.47],[.52,.47]]],
  T:[[[0,1],[1,1]],[[.5,1],[.5,0]]],
};
export const ambulanceLampLayout={front:[.64,.52,-1.815],rear:[.73,.63,1.815]} as const;

/** A sculpted high-roof emergency van, built on the identical race chassis.
 * The lights, livery, panel seams, wheel arches and door fittings are visual. */
export function addAmbulanceBody(body:THREE.Group,m:Materials){
  const {box,patch,line}=builder(body);
  const white=new THREE.MeshStandardMaterial({name:'paint',color:'#f5f4e8',metalness:.22,roughness:.34,normalScale:new THREE.Vector2(.29,.29)});
  const orange=m.paint;orange.normalScale.set(.3,.3);
  const yellow=new THREE.MeshStandardMaterial({name:'paint',color:'#ffe755',metalness:.15,roughness:.43,normalScale:new THREE.Vector2(.25,.25)});
  const blue=new THREE.MeshStandardMaterial({name:'paint',color:'#124478',roughness:.49,metalness:.08,normalScale:new THREE.Vector2(.25,.25)});
  const seam=new THREE.MeshStandardMaterial({color:'#3b4649',roughness:.6});
  const black=m.dark;black.color.set('#20272b');black.metalness=.12;black.roughness=.7;black.flatShading=false;
  m.paint.roughness=.39;m.paint.metalness=.20;m.paint.flatShading=false;
  m.metal.metalness=.7;m.metal.roughness=.42;m.metal.normalScale.set(.4,.4);
  m.glass.color.set('#244857');m.glass.roughness=.19;m.glass.metalness=.45;
  // z, half-width, shoulder height, centre roof/bonnet height. Interpolated
  // with monotone cubic tangents for a smooth bonnet and tall rear module.
  const sections=[[-1.80,.72,.43,.58],[-1.70,.83,.50,.65],[-1.40,.87,.61,.75],[-1.18,.88,.79,.96],
    [-.95,.87,1.23,1.42],[-.70,.87,1.40,1.57],[-.46,.90,1.52,1.71],
    [.15,.91,1.55,1.73],[1.35,.91,1.55,1.73],[1.65,.88,1.49,1.67],[1.79,.81,1.40,1.54]];
  function sample(z:number,col:number){
    let i=0;while(i<sections.length-2&&z>sections[i+1][0])i++;
    const a=sections[i],b=sections[i+1],t=THREE.MathUtils.clamp((z-a[0])/(b[0]-a[0]),0,1);
    const slope=(j:number)=>(sections[j+1][col]-sections[j][col])/(sections[j+1][0]-sections[j][0]);
    const tangent=(j:number)=>{if(j===0)return slope(0);if(j===sections.length-1)return slope(j-1);const l=slope(j-1),r=slope(j);return l*r>0?2*l*r/(l+r):0;};
    const d=b[0]-a[0],t2=t*t,t3=t2*t;
    return (2*t3-3*t2+1)*a[col]+(t3-2*t2+t)*d*tangent(i)+(-2*t3+3*t2)*b[col]+(t3-t2)*d*tangent(i+1);
  }
  const lower=(z:number)=>{
    let y=-.13;
    for(const axle of [-1.12,1.15]){
      const t=(z-axle)/.60;
      // Wheel wells leave space for the shared suspension and steering.
      if(Math.abs(t)<1)y=Math.max(y,-.28+.66*Math.sqrt(1-t*t));
    }
    return y;
  };
  function sidePoint(s:number,z:number,y:number,offset=0):Point{
    const shoulder=sample(z,2),v=THREE.MathUtils.clamp((y-lower(z))/Math.max(.05,shoulder-lower(z)),0,1);
    return [s*(sample(z,1)*(.965+.035*Math.sin(v*Math.PI/2))+offset),y,z];
  }
  function roofPoint(z:number,u:number,lift=0):Point{
    const w=sample(z,1),shoulder=sample(z,2),top=sample(z,3);
    return [u*w,shoulder+(top-shoulder)*Math.pow(Math.max(0,1-u*u),.47)+lift,z];
  }
  // Body skins are 3D, smooth, indexed surfaces with wheel-arch cutouts.
  for(const s of [-1,1]){
    patch(128,18,(u,v)=>{const z=THREE.MathUtils.lerp(-1.80,1.79,u);return sidePoint(s,z,THREE.MathUtils.lerp(lower(z),sample(z,2),v));},white,s>0);
    for(const axle of [-1.12,1.15]){
      const points=Array.from({length:49},(_,i):Point=>{
        const a=i*Math.PI/48,z=axle+.60*Math.cos(a);
        return sidePoint(s,z,Math.max(-.13,-.28+.66*Math.sin(a)),.016);
      });
      line(points,.030,black,64);
    }
    // Patient compartment and front cab windows on the actual curved side.
    const windows=[[-1.15,-.52,.79,1.37],[.34,1.37,1.06,1.43]];
    for(const [a,b,y0,y1] of windows){
      patch(32,10,(u,v)=>{
        const z=THREE.MathUtils.lerp(a,b,u),top=Math.min(y1,sample(z,2)-.075);
        return sidePoint(s,z,THREE.MathUtils.lerp(Math.min(y0,top-.045),top,v),.014);
      },m.glass,s>0);
      const outline:Point[]=[];
      for(let i=0;i<=16;i++){const z=THREE.MathUtils.lerp(a,b,i/16),top=Math.min(y1,sample(z,2)-.075);outline.push(sidePoint(s,z,top,.019));}
      for(let i=16;i>=0;i--){const z=THREE.MathUtils.lerp(a,b,i/16),top=Math.min(y1,sample(z,2)-.075);outline.push(sidePoint(s,z,Math.min(y0,top-.045),.019));}
      outline.push(outline[0]);line(outline,.016,black,64);
    }
    // Long two-colour high-visibility band with thinner reflective border.
    for(const [y0,y1,mat] of [[.53,.70,orange],[.70,.746,yellow]] as const){
      patch(80,4,(u,v)=>{const z=THREE.MathUtils.lerp(-1.48,1.70,u),top=sample(z,2)-.008;
        return sidePoint(s,z,Math.min(top,THREE.MathUtils.lerp(y0,y1,v)),.012);},mat,s>0);
    }
    for(const z of [-.42,1.53])line([sidePoint(s,z,.16,.017),sidePoint(s,z,.78,.017),sidePoint(s,z,1.40,.017)],.006,seam,22);
    for(const z of [-.56,.54,1.43])box([.05,.038,.15],sidePoint(s,z,.785,.032),black,.012);
    box([.13,.11,.34],[s*.86,-.10,.08],black,.02);
    // Wide mirrors have curved polished housings and short supports.
    line([[s*.82,.93,-1.12],[s*.99,.88,-1.17],[s*1.05,.96,-1.14]],.025,black,24);
    box([.28,.19,.16],[s*1.075,1.00,-1.16],black,.049);
    box([.23,.146,.016],[s*1.075,1.00,-1.069],m.metal,.014);
    // Auxiliary rear scene light and orange side marker.
    box([.035,.10,.26],sidePoint(s,.93,1.50,.028),black,.018);
    box([.038,.066,.19],sidePoint(s,.93,1.50,.050),m.lamp,.012);
    box([.025,.07,.15],sidePoint(s,1.52,.31,.022),orange,.02);
  }
  // Close the entire underside. The lateral parts rise into the real wheel
  // arches, meeting the same boundary as the side panels without covering
  // the wheels. The central stamped floor stays at the chassis belly height.
  const floorMetal=new THREE.MeshStandardMaterial({name:'metal',color:'#343a3d',metalness:.65,roughness:.72,normalScale:new THREE.Vector2(.30,.30)});
  const shield=new THREE.MeshStandardMaterial({name:'metal',color:'#626c70',metalness:.72,roughness:.48,normalScale:new THREE.Vector2(.35,.35)});
  for(const s of [-1,1]){
    patch(128,18,(u,v)=>{
      const z=THREE.MathUtils.lerp(-1.80,1.79,u),edge=sidePoint(s,z,lower(z));
      const arch=THREE.MathUtils.smoothstep(v,.69,1);
      return [edge[0]*v,THREE.MathUtils.lerp(-.13,edge[1],arch),z];
    },floorMetal,s>0);
    // Stamped longitudinal frame rails and sill reinforcement.
    box([.105,.075,2.96],[s*.50,-.148,.015],black,.02);
    for(const z of [-1.40,-.56,.31,1.39]){
      box([.14,.026,.13],[s*.50,-.199,z],shield,.012);
      box([.042,.016,.045],[s*.50,-.220,z],m.metal,.009);
    }
  }
  for(const z of [-1.43,-.69,.55,1.48])box([1.13,.052,.11],[0,-.153,z],black,.014);
  // Protective engine cover, underfloor tank, heat shield and exhaust.
  box([.73,.085,.73],[0,-.155,-1.06],black,.04);
  for(let i=0;i<5;i++)box([.57,.022,.035],[0,-.207,-1.31+i*.112],shield,.006);
  box([.60,.085,.57],[-.22,-.154,.30],black,.04);
  for(const z of [.11,.47])box([.65,.018,.065],[-.22,-.209,z],shield,.007);
  box([.30,.075,.52],[.25,-.155,.96],shield,.034);
  line([[.22,-.168,-.76],[.21,-.190,-.39],[.29,-.190,.12],[.25,-.185,.67]],.035,m.metal,28);
  line([[.25,-.177,1.23],[.30,-.178,1.50],[.46,-.17,1.72],[.48,-.17,1.80]],.036,m.metal,24);
  // Recessed transverse differential and axle housings are decorative only.
  for(const z of [-1.12,1.15]){
    box([.90,.055,.11],[0,-.166,z],black,.025);
    box([.24,.095,.25],[0,-.166,z],floorMetal,.033);
  }
  // Separate hood and glass sections prevent a painted windshield seam.
  for(const [a,b,mat] of [[-1.80,-1.39,white],[-1.39,-.73,m.glass],[-.73,1.79,white]] as const)
    patch(Math.ceil((b-a)*40),48,(u,v)=>roofPoint(THREE.MathUtils.lerp(a,b,u),v*2-1),mat);
  for(const z of [-1.39,-.73]){
    line(Array.from({length:33},(_,i)=>roofPoint(z,i/16-1,.012)),.018,black,48);
  }
  for(const s of [-1,1]){
    line([roofPoint(-1.35,s*.14,.021),roofPoint(-1.12,s*.57,.021)],.014,black,12);
    line([roofPoint(-1.33,s*.18,.022),roofPoint(-1.19,s*.43,.022)],.019,black,16);
  }
  // End panels meet the roof and the side skins with sealed, rounded bumpers.
  for(const z of [-1.80,1.79])patch(42,28,(u,v)=>{
    const x=(u*2-1)*sample(z,1)*(.965+.035*Math.sin(v*Math.PI/2)),top=roofPoint(z,u*2-1)[1];
    return [x,THREE.MathUtils.lerp(lower(z),top,v),z];
  },white,z<0);
  box([1.62,.24,.14],[0,.04,-1.78],black,.048);
  box([1.64,.19,.16],[0,.045,1.77],black,.04);
  box([1.08,.24,.065],[0,.32,-1.817],black,.03);
  for(let i=0;i<8;i++)box([.93,.017,.024],[0,.225+i*.025,-1.857],m.metal,.005);
  box([.50,.13,.06],[0,.08,-1.874],white,.02);
  box([.50,.125,.05],[0,.086,1.865],white,.019);
  for(const s of [-1,1]){
    const x=s*ambulanceLampLayout.front[0];
    box([.34,.19,.105],[x,.52,-1.765],black,.044);
    box([.27,.13,.045],[x,.52,-1.83],m.lamp,.027);
    box([.077,.09,.052],[s*.79,.50,-1.81],orange,.02);
    box([.15,.42,.071],[s*.73,.63,1.791],black,.028);
    box([.116,.24,.04],[s*.73,.69,1.839],m.red,.016);
    box([.116,.09,.041],[s*.73,.51,1.839],m.lamp,.015);
    box([.52,.43,.035],[s*.35,1.19,1.808],black,.048);
    box([.46,.36,.027],[s*.35,1.19,1.835],m.glass,.041);
    for(const y of [.29,.88])box([.08,.065,.055],[s*.61,y,1.833],m.metal,.012);
  }
  // Closed rear double doors, a lit number plate and actual step geometry.
  line([[0,.18,1.816],[0,.84,1.816],[0,1.41,1.816]],.006,seam,28);
  box([.12,.06,.065],[.09,.82,1.845],black,.01);
  box([.12,.06,.065],[-.09,.82,1.845],black,.01);
  box([1.27,.062,.27],[0,-.045,1.75],m.metal,.024);
  for(let i=-6;i<=6;i++)box([.014,.012,.17],[i*.085,-.008,1.76],black,.003);
  // Geometric chevrons, not a texture stretched over the rear.
  for(let i=0;i<4;i++)for(const s of [-1,1]){
    const p0=.22+i*.147;
    patch(1,1,(u,v)=>[s*(.07+.56*u),p0+.20*u+.076*v,1.815],i%2===0?orange:yellow,s<0);
  }
  // Discrete star-of-life badge and outlined readable side/front lettering.
  function lettering(text:string,h:number,origin:Point,right:Point,up:Point,material:THREE.Material){
    let n=0;
    for(const char of text){
      for(const path of glyphs[char]??[]){
        const pts=path.map(([gx,gy]):Point=>origin.map((val,i)=>val+right[i]*(n*h*.82+gx*h*.56)+up[i]*gy*h) as Point);
        for(let i=1;i<pts.length;i++)line([pts[i-1],pts[i]],h*.045,material,5);
      }
      n++;
    }
  }
  function star(center:Point,right:Point,up:Point,size:number){
    for(let i=0;i<3;i++){
      const a=i*Math.PI/3,dx=Math.sin(a)*size,dy=Math.cos(a)*size;
      blue.side=THREE.DoubleSide;
      patch(1,1,(u,v)=>center.map((value,j)=>value+(u*2-1)*(right[j]*dx+up[j]*dy)+(v*2-1)*size*.20*(right[j]*Math.cos(a)-up[j]*Math.sin(a))+(j===0?Math.sign(center[0])*i*.001:0)) as Point,blue);
    }
    line([center.map((v,i)=>v-up[i]*size*.62) as Point,center.map((v,i)=>v+up[i]*size*.62) as Point],size*.059,white,8);
  }
  for(const s of [-1,1]){
    const r:Point=[0,0,-s],up:Point=[0,1,0];
    lettering('AMBULÂNCIA',.135,[s*.925,.84,s===1?.66:-.30],r,up,blue);
    star([s*.929,1.23,-.04],r,up,.18);
    lettering('112',.17,[s*.929,.84,s===1?1.40:.95],r,up,blue);
  }
  lettering('112',.085,[.094,.04,-1.912],[-1,0,0],[0,1,0],blue);
  // Blue emergency light bar: individual lenses share two materials so the
  // alternating pattern costs just two emissive batches. A steady low mode
  // is used in reduced graphics, without point lights or new render passes.
  const left=emissiveMaterial('#1965ff',2.2,'emergency-left'),right=emissiveMaterial('#2f8dff',2.2,'emergency-right');
  box([1.32,.08,.28],[0,1.73,-.34],black,.025);
  box([1.30,.07,.255],[0,1.78,-.34],m.metal,.024);
  for(let i=0;i<8;i++){
    box([.144,.125,.235],[-.54+i*.154,1.845,-.34],i<4?left:right,.025);
  }
  box([.064,.13,.25],[0,1.845,-.34],white,.014);
  for(const s of [-1,1]){
    const lens=s<0?left:right;
    box([.25,.10,.055],[s*.46,1.46,1.802],black,.014);
    box([.20,.068,.035],[s*.46,1.46,1.842],lens,.011);
    box([.18,.065,.045],[s*.40,.34,-1.861],lens,.01);
  }
  box([.57,.065,.43],[0,1.731,.77],white,.035);
  for(let i=0;i<8;i++)box([.48,.016,.027],[0,1.770,.62+i*.043],black,.005);
  body.userData.ambulanceLightSegments=12;
  return (time:number,reduced:boolean)=>{
    if(reduced){left.emissiveIntensity=.9;right.emissiveIntensity=.9;return;}
    // Slow soft cross-fade avoids a harsh high-frequency strobe.
    const f=.5+.5*Math.sin(time*Math.PI*2);
    left.emissiveIntensity=.40+2.35*f;right.emissiveIntensity=.40+2.35*(1-f);
  };
}

export function createAmbulanceWheel(spec:VehicleSpec,metal:THREE.MeshStandardMaterial,rubber:THREE.MeshStandardMaterial){
  const root=new THREE.Group(),{mesh,box,cylinder}=builder(root),r=spec.wheelRadius,w=spec.wheelWidth;
  const profile=[[.60,-.94],[.78,-1],[.94,-.92],[1,-.60],[1,.60],[.94,.92],[.78,1],[.60,.94],[.60,-.94]].map(([rad,width])=>new THREE.Vector2(rad*r,width*w*.5));
  mesh(new VehicleLatheGeometry(profile,80),rubber).rotation.z=Math.PI/2;
  for(const s of [-1,1]){
    const x=s*w*.42;
    cylinder(r*.69,.047,[x,0,0],metal,64);
    cylinder(r*.25,.055,[s*w*.49,0,0],metal,48);
    const ring=mesh(new VehicleTorusGeometry(r*.65,.018,12,64),metal,[s*w*.5,0,0]);ring.rotation.y=Math.PI/2;
    for(let i=0;i<10;i++){
      const a=i/10*Math.PI*2;
      const hole=mesh(new VehicleSphereGeometry(1,16,12),rubber,[s*w*.475,Math.cos(a)*r*.47,Math.sin(a)*r*.47]);
      hole.scale.set(.018,.035,.035);
    }
    for(let i=0;i<5;i++){
      const a=i/5*Math.PI*2;
      cylinder(.024,.022,[s*w*.53,Math.cos(a)*r*.16,Math.sin(a)*r*.16],metal,12);
    }
  }
  for(let i=0;i<40;i++)for(const s of [-1,1]){
    const a=i/40*Math.PI*2+s*.037;
    box([w*.36,.012,.051],[w*.22*s,Math.cos(a)*(r-.008),Math.sin(a)*(r-.008)],rubber,.004).rotation.x=a+s*.18;
  }
  batchModel(root,true);
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.set(w/size.x,r*2/size.y,r*2/size.z);return root;
}
