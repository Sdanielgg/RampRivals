import * as THREE from 'three';
import { seededRandom } from './visual-theme';
import { displaceBrush, displacementNoise } from './noise-displacement';

export type TreeSpecies = 'pine' | 'oak' | 'birch' | 'poplar';
export const treeSpecies: TreeSpecies[] = ['pine','oak','birch','poplar'];
export const treeDimensions: Record<TreeSpecies, { min: number; max: number; radius: number }> = {
  pine:{min:10.5,max:16.5,radius:.35},
  oak:{min:9.5,max:14.5,radius:.43},
  birch:{min:10.5,max:15.5,radius:.28},
  poplar:{min:12,max:18,radius:.23},
};

type Point = [number,number,number];
const up = new THREE.Vector3(0,1,0);

/** Merge indexed geometry while retaining genuine smooth normals and vertex colour variation. */
class TreeBuilder {
  private positions:number[]=[];
  private normals:number[]=[];
  private colors:number[]=[];
  private indices:number[]=[];
  append(geometry:THREE.BufferGeometry, color:THREE.Color, seed:number, bark=false, pale=false) {
    const base=this.positions.length/3, p=geometry.getAttribute('position'), n=geometry.getAttribute('normal');
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      this.positions.push(x,y,z);this.normals.push(n.getX(i),n.getY(i),n.getZ(i));
      const noise=displacementNoise(x*35,y*29,z*35,seed);
      let value=(bark ? .91 : .84)+noise*(bark ? .17 : .22)+Math.max(0,y)*(bark ? .09 : .22);
      // The birch's horizontal lenticels are part of the coloured trunk geometry.
      if(pale&&Math.sin(y*132+noise*5)>.84&&noise>-.22)value*=.43;
      this.colors.push(color.r*value,color.g*value,color.b*value);
    }
    const index=geometry.index;
    for(let i=0;i<(index?.count??p.count);i++)this.indices.push(base+(index?index.getX(i):i));
    geometry.dispose();
  }
  finish(){
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(this.normals,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    geometry.setIndex(this.indices);geometry.computeBoundingBox();geometry.computeBoundingSphere();
    return geometry;
  }
}

/** Flared roots, tapered curved trunk and actual bark ridges in the mesh. */
function trunkGeometry(height:number,radius:number,seed:number,high:boolean,compact=false){
  const sides=high?18:compact?6:8, rings=high?20:compact?6:8;
  const positions:number[]=[],indices:number[]=[];
  for(let i=0;i<=rings;i++){
    const t=i/rings, y=t*height;
    const r=radius*(.12+.88*(1-t)**.82)*(1+.47*Math.exp(-t*18));
    const bendX=Math.sin(t*Math.PI*.85+seed)*.014*t;
    const bendZ=Math.sin(t*2.7+seed*3)*.011*t;
    for(let j=0;j<sides;j++){
      const a=j*Math.PI*2/sides;
      const ridge=1+.095*Math.sin(a*7+t*11)+.16*displacementNoise(Math.cos(a)*2.1,t*3,Math.sin(a)*2.1,seed);
      positions.push(bendX+Math.cos(a)*r*ridge,y,bendZ+Math.sin(a)*r*ridge);
      if(i<rings){const a0=i*sides+j,a1=i*sides+(j+1)%sides,b0=a0+sides,b1=a1+sides;indices.push(a0,b0,a1,a1,b0,b1);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

function branch(builder:TreeBuilder,from:Point,to:Point,r:number,color:THREE.Color,seed:number,high:boolean,pale=false,compact=false){
  const a=new THREE.Vector3(...from),b=new THREE.Vector3(...to),direction=b.clone().sub(a);
  const geo=new THREE.CylinderGeometry(r*.22,r,direction.length(),high?12:compact?5:6,high?3:1);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,direction.clone().normalize()));
  geo.translate(...a.add(b).multiplyScalar(.5).toArray());
  builder.append(geo,color,seed,true,pale);
}

function lobe(builder:TreeBuilder,center:Point,scale:Point,yaw:number,color:THREE.Color,seed:number,high:boolean,conifer=false,compact=false){
  // Indexed tessellated spheres have continuous curvature; displacement produces
  // an irregular, leafy silhouette rather than a solid geometric ball.
  const geo=displaceBrush(new THREE.SphereGeometry(1,high?(conifer?16:20):compact?6:8,high?(conifer?10:12):compact?3:4),conifer?.28:.34,seed);
  geo.scale(...scale);geo.rotateY(-yaw);geo.translate(...center);
  builder.append(geo,color,seed);
}

export type TreeSeason='summer'|'autumn';
export function createTreeGeometry(species:TreeSpecies,high:boolean,season:TreeSeason='summer',compact=false){
  const wood=new TreeBuilder(),leaves=new TreeBuilder();
  const seed=610+treeSpecies.indexOf(species)*113,rand=seededRandom(seed);
  const pale=species==='birch';
  const bark=new THREE.Color(pale?'#c3c0ac':species==='oak'?'#66503b':'#70543b');
  const palette=(season==='autumn'&&species!=='pine'?(species==='oak'?['#c86d2b','#df932e','#a9472a','#e5b34a']:species==='birch'?['#f0c750','#d7a63b','#e49933','#b7742d']:['#d39b39','#e1b641','#ba622a','#d88131']):species==='pine'?['#355b38','#41683c','#517748','#5c8050']:
    species==='oak'?['#466d38','#5b7c3d','#729247','#517a42']:
    species==='birch'?['#72984a','#8eaa56','#9cb367','#668b49']:
    ['#648849','#78994c','#5f874b','#879f56']).map(c=>new THREE.Color(c));
  const green=()=>palette[Math.floor(rand()*palette.length)];
  let part=0;const next=()=>seed+part++*17;
  const tip=(a:number,r:number,y:number):Point=>[Math.cos(a)*r,y,Math.sin(a)*r];
  const foliage=(center:Point,scale:Point,angle:number,conifer=false)=>lobe(leaves,center,scale,angle,green(),next(),high,conifer,compact);
  const limb=(from:Point,to:Point,r:number)=>branch(wood,from,to,r,bark,next(),high,pale,compact);
  const height=species==='pine'?.98:species==='oak'?.70:species==='birch'?.96:.92;
  const radius=species==='oak'?.052:species==='pine'?.030:species==='birch'?.024:.025;
  wood.append(trunkGeometry(height,radius,seed,high,compact),bark,seed,true,pale);
  if(species==='pine'){
    // Layered irregular needle-covered boughs, thinning toward the crown.
    for(let row=0;row<7;row++){
      const t=row/7,y=.28+t*.63,reach=.245*(1-t)**.86+.024;
      const count=row<4?6:5;
      for(let j=0;j<count;j++){
        const a=j*Math.PI*2/count+row*1.14+rand()*.32;
        const r=reach*(.82+rand()*.26),rise=.025+rand()*.043;
        limb([0,y,0],tip(a,r,y+rise),.012*(1-t)+.003);
        foliage(tip(a,r*.62,y+rise),[r*.68,.059*(1-t*.42),.052*(1-t*.42)],a,true);
        if(row<4){
          const a2=a+.34*(j%2?1:-1);
          foliage(tip(a2,r*.81,y+rise+.035),[r*.34,.047,.034],a2,true);
        }
      }
    }
    foliage([.006,.958,.005],[.065,.091,.065],0,true);
  }else if(species==='oak'){
    // Multiple primary forks, smaller branches and overlapping irregular leaf masses.
    for(let j=0;j<6;j++){
      const a=j*Math.PI/3+rand()*.42;
      const end=tip(a,.13+rand()*.055,.65+rand()*.08);
      limb([0,.33+rand()*.15,0],end,.024);
      for(const side of [-1,1]){
        const b=a+side*.39,r=.23+rand()*.055,y=.63+rand()*.15;
        const fork=tip(b,r,y);
        limb(end,fork,.011);
        foliage(fork,[.126+rand()*.030,.115+rand()*.035,.118+rand()*.035],b);
        foliage(tip(b+.25,r*.87,y+.12),[.105,.100,.105],b+.25);
      }
    }
    foliage([-.025,.81,.018],[.19,.175,.18],.4);
    foliage([.041,.94,-.025],[.13,.09,.13],2);
  }else if(species==='birch'){
    // Slim pale trunk, ascending open branches and airy bright foliage.
    for(let j=0;j<10;j++){
      const t=j/10,a=j*2.399+rand()*.36,y=.43+t*.43,r=.16*(1-t*.54);
      const end=tip(a,r,y+.13);
      limb([.008,y,0],end,.0095*(1-t*.62));
      foliage(end,[.084+rand()*.02,.09+rand()*.03,.077+rand()*.018],a);
      foliage(tip(a+.30,r*.83,y+.22),[.068,.075,.065],a);
    }
    foliage([.01,.92,.012],[.074,.12,.07],0);
  }else{
    // Columnar poplar: upward-oriented branches and a tapering narrow crown.
    for(let j=0;j<13;j++){
      const t=j/13,a=j*2.399+rand()*.22,y=.34+t*.55;
      const r=.092*(1-t*.7)+.018;
      const end=tip(a,r,y+.12);
      limb([0,y,0],end,.009*(1-t*.6));
      foliage(end,[.09*(1-t*.53),.14*(1-t*.40),.09*(1-t*.53)],a);
    }
    foliage([0,.955,.008],[.057,.095,.059],0);
  }
  return {wood:wood.finish(),leaves:leaves.finish()};
}

