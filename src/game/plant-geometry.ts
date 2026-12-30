import * as THREE from 'three';
import { PaintedMesh, seededRandom } from './visual-theme';
import { displaceBrush, displacementNoise } from './noise-displacement';

export type PlantKind = 'grass'|'dryGrass'|'tallGrass'|'fern'|'shrub'|'heather'|'wildflowers';
export const plantKinds:PlantKind[]=['grass','dryGrass','tallGrass','fern','shrub','heather','wildflowers'];
type Point=[number,number,number];

class PlantBuilder {
  constructor(readonly mobile=false,readonly compact=false){}
  positions:number[]=[];
  colors:number[]=[];
  indices:number[]=[];
  vertex(p:Point,color:THREE.Color){
    const i=this.positions.length/3;this.positions.push(...p);this.colors.push(color.r,color.g,color.b);return i;
  }
  face(a:Point,b:Point,c:Point,color:THREE.Color){
    this.indices.push(this.vertex(a,color),this.vertex(b,color),this.vertex(c,color));
  }
  /** A curved, tapered blade with a crease along its middle, not a billboard. */
  blade(x:number,z:number,angle:number,h:number,bend:number,width:number,base:string,tip:string){
    const first=this.positions.length/3, a=new THREE.Color(base),b=new THREE.Color(tip);
    const dirX=Math.cos(angle),dirZ=Math.sin(angle),sideX=-dirZ,sideZ=dirX;
    const segments=this.mobile?2:3;
    for(let i=0;i<=segments;i++){
      const t=i/segments,y=h*(t-.12*t*t*t),offset=bend*t*t;
      const w=width*(1-t)*(.7+.6*Math.sin(Math.PI*t));
      const color=a.clone().lerp(b,t);
      for(const side of (this.compact?[-1,1]:[-1,0,1])){
        this.vertex([x+dirX*(offset+(side===0?.025*(1-t):0))+sideX*w*side,y,z+dirZ*(offset+(side===0?.025*(1-t):0))+sideZ*w*side],color);
      }
      const stride=this.compact?2:3;
      if(i<segments)for(let j=0;j<stride-1;j++){
        const p=first+i*stride+j,q=p+stride;this.indices.push(p,q,p+1,p+1,q,q+1);
      }
    }
  }
  append(g:THREE.BufferGeometry,color:THREE.Color){
    const p=g.attributes.position,base=this.positions.length/3;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      this.vertex([x,y,z],color.clone().multiplyScalar(.85+.26*Math.max(0,y)+.14*displacementNoise(x*12,y*12,z*12,43)));
    }
    const idx=g.index;
    for(let i=0;i<(idx?.count??p.count);i++)this.indices.push(base+(idx?idx.getX(i):i));
    g.dispose();
  }
  finish(){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setIndex(this.indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
}

function crown(builder:PlantBuilder,center:Point,scale:Point,color:string,seed:number){
  const g=displaceBrush(new THREE.SphereGeometry(1,builder.compact?5:builder.mobile?6:12,builder.compact?3:builder.mobile?4:8),.30,seed);
  g.scale(...scale);g.translate(...center);builder.append(g,new THREE.Color(color));
}
function stem(builder:PlantBuilder,x:number,z:number,h:number,bend:number,angle:number,color:string){
  const g=new THREE.CylinderGeometry(.008,.015,Math.hypot(h,bend),builder.compact?3:5,1,builder.compact);
  const a=new THREE.Vector3(x,0,z),b=new THREE.Vector3(x+Math.cos(angle)*bend,h,z+Math.sin(angle)*bend);
  const axis=b.clone().sub(a).normalize();
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis));g.translate(...a.add(b).multiplyScalar(.5).toArray());builder.append(g,new THREE.Color(color));
}
function blossom(builder:PlantBuilder,x:number,y:number,z:number,r:number,petal:string,seed:number){
  const mid=new THREE.Color('#d7a340'),col=new THREE.Color(petal);
  for(let i=0;i<6;i++){
    const a=seed+i*Math.PI/3,b=a+.33,c=a-.33;
    builder.face([x+Math.cos(a)*r*.23,y,z+Math.sin(a)*r*.23],[x+Math.cos(b)*r,y+.013,z+Math.sin(b)*r],[x+Math.cos(c)*r,y+.013,z+Math.sin(c)*r],col);
    builder.face([x,y+.006,z],[x+Math.cos(a)*r*.28,y,z+Math.sin(a)*r*.28],[x+Math.cos(a+Math.PI/3)*r*.28,y,z+Math.sin(a+Math.PI/3)*r*.28],mid);
  }
}

/** Deterministic, real 3D plant geometry. No external images or opaque green cards. */
export function createPlantGeometry(kind:PlantKind,mobile=false,compact=false){
  const random=seededRandom(8271+plantKinds.indexOf(kind)*103),p=new PlantBuilder(mobile,compact);
  if(kind==='grass'||kind==='dryGrass'||kind==='tallGrass'){
    const tall=kind==='tallGrass',dry=kind==='dryGrass';
    const count=tall?12:18;
    for(let i=0;i<count;i++){
      const a=random()*Math.PI*2,r=Math.sqrt(random())*(tall?.29:.48);
      const h=tall?.63+random()*.66:.18+random()*.29;
      const x=Math.cos(a)*r,z=Math.sin(a)*r;
      p.blade(x,z,a+(random()-.5)*1.6,h,tall?.15+random()*.30:.08+random()*.16,tall?.033:.024,
        dry?'#6c683a':'#3e5b2c',dry?'#d1b963':tall?'#9ca65c':'#80a448');
      if(tall&&i%3===0){
        const angle=a+.3,bend=.13,y=h+.10;
        stem(p,x,z,y,bend,angle,'#8e9251');
        const center:Point=[x+Math.cos(angle)*bend,y,z+Math.sin(angle)*bend];
        const seedhead=new THREE.SphereGeometry(1,6,5);seedhead.scale(.032,.095,.029);seedhead.translate(...center);p.append(seedhead,new THREE.Color('#bead72'));
      }
    }
  }else if(kind==='fern'){
    for(let i=0;i<7;i++){
      const a=i*Math.PI*2/7+random()*.35,dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
      const length=.53+random()*.25,height=.40+random()*.20;
      const center=(t:number):Point=>[dx*length*t,height*Math.sin(t*Math.PI*.80),dz*length*t];
      const dark=new THREE.Color('#426b35'),light=new THREE.Color('#7ca451');
      for(let j=1;j<=7;j++){
        const t=j/8,v=center(t),tip=center(Math.min(1,t+.105)),back=center(Math.max(0,t-.05));
        const w=.16*Math.sin(Math.PI*t)**.6;
        for(const s of [-1,1]){
          const leafTip:Point=[v[0]+sx*w*s+dx*.045,v[1]-.018,v[2]+sz*w*s+dz*.045];
          const ridge:Point=[(v[0]+leafTip[0])/2,(v[1]+leafTip[1])/2+.022,(v[2]+leafTip[2])/2];
          p.face(back,ridge,leafTip,dark.clone().lerp(light,t));p.face(ridge,tip,leafTip,light.clone().multiplyScalar(.92));
        }
      }
      p.blade(0,0,a,.38,.40,.011,'#3c5a21','#7ca451');
    }
  }else if(kind==='shrub'){
    crown(p,[0,.49,0],[.52,.46,.50],'#587c3c',89);
    for(let i=0;i<6;i++){
      const a=i*Math.PI*2/6+random()*.23,r=.30+random()*.13;
      const q:Point=[Math.cos(a)*r,.36+random()*.34,Math.sin(a)*r];
      crown(p,q,[.30,.29+random()*.12,.31],i%2?'#638942':'#486b36',94+i*11);
    }
    crown(p,[.10,.77,.07],[.29,.29,.27],'#79984e',141);
  }else if(kind==='heather'){
    crown(p,[0,.23,0],[.37,.22,.35],'#4c7643',210);
    for(let i=0;i<12;i++){
      const a=random()*6.28,r=Math.sqrt(random())*.37,x=Math.cos(a)*r,z=Math.sin(a)*r;
      const h=.29+random()*.30,bend=.065;
      stem(p,x,z,h,bend,a,'#617c3d');
      crown(p,[x+Math.cos(a)*bend,h,z+Math.sin(a)*bend],[.045,.075,.043],i%3?'#a16a9a':'#c090ad',231+i*3);
    }
  }else{
    for(let i=0;i<7;i++){
      const a=random()*6.28,r=Math.sqrt(random())*.30,x=Math.cos(a)*r,z=Math.sin(a)*r,h=.24+random()*.32,bend=.06+random()*.045;
      stem(p,x,z,h,bend,a,'#57713a');
      p.blade(x,z,a+.9,h*.44,.12,.038,'#476b36','#8aa74f');
      blossom(p,x+Math.cos(a)*bend,h,z+Math.sin(a)*bend,.066+random()*.025,i%3===0?'#d5a92a':'#e7e2bb',a);
    }
  }
  return p.finish();
}

// Used by the no-ANGLE fallback: retain every triangle shape and a tint per plant.
export function expandPlantFallback(geometry:THREE.BufferGeometry,items:{position:Point;scale:Point;yaw:number;color:THREE.ColorRepresentation}[]){
  const batch=new PaintedMesh(),pos=geometry.getAttribute('position'),colors=geometry.getAttribute('color'),index=geometry.index;
  const transform=new THREE.Object3D(),v=new THREE.Vector3(),tint=new THREE.Color(),faceColor=new THREE.Color();
  for(const item of items){
    transform.position.set(...item.position);transform.scale.set(...item.scale);transform.rotation.y=item.yaw;transform.updateMatrix();tint.set(item.color);
    for(let i=0;i<(index?.count??pos.count);i+=3){
      const ids=[0,1,2].map(j=>index?index.getX(i+j):i+j);
      const pts=ids.map(j=>v.fromBufferAttribute(pos,j).applyMatrix4(transform.matrix).toArray() as Point);
      faceColor.setRGB(ids.reduce((s,j)=>s+colors.getX(j),0)/3,ids.reduce((s,j)=>s+colors.getY(j),0)/3,ids.reduce((s,j)=>s+colors.getZ(j),0)/3).multiply(tint);
      batch.triangle(pts[0],pts[1],pts[2],faceColor);
    }
  }
  return batch;
}

