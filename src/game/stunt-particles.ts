import * as THREE from 'three';
import { stuntHeightAt } from './stunt-course';
import { stuntSurfaceAt,stuntWaterLevel,type StuntSurface } from './stunt-surfaces';
import { seededRandom } from './visual-theme';
import { moonHeightAt,moonGravity } from './moon-course';

export const surfaceParticleCapacity=480;
type Vector={x:number;y:number;z:number};
export type TireSprayContact={
  isInContact:boolean;
  raycastResult:{hasHit:boolean;hitPointWorld:Vector;hitNormalWorld:Vector};
  chassisConnectionPointLocal:Vector;
};
type ParticleKind=0|1|2; // dust cloud, dirt grain, water droplet
type Particle={active:boolean;kind:ParticleKind;age:number;life:number;x:number;y:number;z:number;
  vx:number;vy:number;vz:number;size:number;opacity:number;r:number;g:number;b:number};

const dustColors=['#b89b70','#d0b58a','#bca17c','#d6ba92'].map(c=>new THREE.Color(c));
const dirtColors=['#6f5434','#8c6b43','#ac8454'].map(c=>new THREE.Color(c));
const lunarDustColors=['#b5b6b9','#d1d0cc','#999c9f','#c4c5c6'].map(c=>new THREE.Color(c));
const lunarGrainColors=['#74757a','#939495','#a5a5a0'].map(c=>new THREE.Color(c));
const waterColors=['#c2d4d7','#9fbac2','#e1ece8','#aebfc2'].map(c=>new THREE.Color(c));

/** One bounded particle batch for every tyre. Points are world-space and obey depth and fog. */
export function createStuntParticles(seed=2812){
  const random=seededRandom(seed),pool:Particle[]=Array.from({length:surfaceParticleCapacity},()=>({
    active:false,kind:0,age:0,life:1,x:0,y:0,z:0,vx:0,vy:0,vz:0,size:0,opacity:0,r:0,g:0,b:0,
  }));
  const carry=new Float32Array(4),lastSurface:StuntSurface[]=['meadow','meadow','meadow','meadow'];
  let cursor=0,reduced=false,activeCount=0;
  const counts={dust:0,dirt:0,water:0};
  const positions=new Float32Array(surfaceParticleCapacity*3),colors=new Float32Array(surfaceParticleCapacity*3);
  const sizes=new Float32Array(surfaceParticleCapacity),alphas=new Float32Array(surfaceParticleCapacity),kinds=new Float32Array(surfaceParticleCapacity);
  const geometry=new THREE.BufferGeometry();
  for(const [name,array,size] of [
    ['position',positions,3],['particleColor',colors,3],['particleSize',sizes,1],['particleAlpha',alphas,1],['particleKind',kinds,1],
  ] as const)geometry.setAttribute(name,new THREE.BufferAttribute(array,size).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0,0);
  const material=new THREE.ShaderMaterial({
    uniforms:{pointScale:{value:700},...THREE.UniformsLib.fog},fog:true,transparent:true,depthWrite:false,depthTest:true,
    blending:THREE.NormalBlending,
    vertexShader:`
      attribute vec3 particleColor;
      attribute float particleSize;
      attribute float particleAlpha;
      attribute float particleKind;
      uniform float pointScale;
      varying vec3 vColor; varying float vAlpha; varying float vKind;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(position,1.0);
        gl_Position=projectionMatrix*mvPosition;
        gl_PointSize=clamp(particleSize*pointScale/max(0.25,-mvPosition.z),1.0,84.0);
        vColor=particleColor;vAlpha=particleAlpha;vKind=particleKind;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      varying vec3 vColor; varying float vAlpha; varying float vKind;
      #include <common>
      #include <fog_pars_fragment>
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main(){
        vec2 p=gl_PointCoord*2.0-1.0;float alpha;vec3 color=vColor;
        if(vKind<0.5){
          float r=length(p);
          float lobes=noise(p*3.1)*0.20+noise(p*6.4)*0.09;
          alpha=(1.0-smoothstep(0.12,0.84+lobes,r))*vAlpha;
          color*=0.85+noise(p*3.7)*0.28;
        }else if(vKind<1.5){
          float r=length(p*vec2(1.0,1.15));
          alpha=(1.0-smoothstep(0.65,0.94,r))*vAlpha;
          color*=0.77+0.25*(1.0-gl_PointCoord.y);
        }else{
          float r=length(p*vec2(1.30,0.82));
          alpha=(1.0-smoothstep(0.40,0.96,r))*vAlpha;
          float highlight=1.0-smoothstep(0.0,0.38,length(p-vec2(-0.20,-0.27)));
          color=mix(color,vec3(1.0),highlight*0.52);
        }
        if(alpha<0.008)discard;
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const points=new THREE.Points(geometry,material);
  points.name='Partículas das rodas / terra e água';points.userData.isSurfaceParticle=true;points.frustumCulled=false;points.renderOrder=3;points.visible=false;

  function spawn(kind:ParticleKind,point:Vector,fx:number,fz:number,rx:number,rz:number,speed:number,side:number,lunar=false){
    const limit=reduced?Math.floor(surfaceParticleCapacity/2):surfaceParticleCapacity;
    const p=pool[cursor++%limit];p.active=true;p.age=0;p.kind=kind;
    const outward=(side||1)*(kind===2?1.8+speed*.10+random()*1.5: .36+random()*.85);
    const travel=kind===2?speed*.14-random()*2.2:speed*.06-random()*1.25;
    p.x=point.x+rx*side*.08+(random()-.5)*.11;
    p.z=point.z+rz*side*.08+(random()-.5)*.11;
    p.y=(kind===2?stuntWaterLevel:point.y)+.07+random()*.07;
    p.vx=fx*travel+rx*outward+(random()-.5)*.5;p.vz=fz*travel+rz*outward+(random()-.5)*.5;
    let palette:THREE.Color[];
    if(kind===0){
      p.life=.92+random()*.56;p.vy=.60+random()*.75+speed*.032;p.size=.34+random()*.24;p.opacity=.33+random()*.13;palette=lunar?lunarDustColors:dustColors;
    }else if(kind===1){
      p.life=.28+random()*.37;p.vy=.75+random()*1.8+speed*.04;p.size=.055+random()*.075;p.opacity=.78;palette=lunar?lunarGrainColors:dirtColors;
    }else{
      p.life=.37+random()*.42;p.vy=1.45+random()*1.55+speed*.10;p.size=.10+random()*.14;p.opacity=.68+random()*.23;palette=waterColors;
    }
    const color=palette[Math.floor(random()*palette.length)];p.r=color.r;p.g=color.g;p.b=color.b;
  }

  function update(dt:number,wheels:readonly TireSprayContact[],velocity:Vector,right:Vector,emit=true,centreAxles=false,lunar=false){
    const elapsed=Math.max(0,Math.min(.075,dt));
    for(const p of pool){
      if(!p.active)continue;
      p.age+=elapsed;if(p.age>=p.life){p.active=false;continue;}
      const drag=lunar?1:Math.exp(-elapsed*(p.kind===0?1.7:p.kind===1?.4:.9));
      p.vx*=drag;p.vz*=drag;
      p.vy+=elapsed*(lunar?-moonGravity:p.kind===0?.12:-9.81);
      p.x+=p.vx*elapsed;p.y+=p.vy*elapsed;p.z+=p.vz*elapsed;
      if((lunar||p.kind!==0)&&p.age>.10&&p.y<(lunar?moonHeightAt(p.x,p.z):stuntHeightAt(p.x,p.z))+.035)p.active=false;
    }

    const speed=Math.hypot(velocity.x,velocity.z),fx=speed>.001?velocity.x/speed:0,fz=speed>.001?velocity.z/speed:0;
    const length=Math.hypot(right.x,right.z),rx=length>.001?right.x/length:-fz,rz=length>.001?right.z/length:fx;
    for(let i=0;i<4;i++){
      const wheel=wheels[i],hit=wheel?.raycastResult;
      // A spinning wheel in the air or against a wall is not a ground contact.
      if(!emit||speed<1.25||!wheel?.isInContact||!hit?.hasHit||hit.hitNormalWorld.y<.24){
        carry[i]=0;lastSurface[i]='meadow';continue;
      }
      const side=Math.sign(wheel.chassisConnectionPointLocal.x),hitPoint=hit.hitPointWorld;
      // A bike's visual contact is at the midpoint of the shared axle, so
      // particles follow the two visible tyres without changing physics.
      const shift=centreAxles?wheel.chassisConnectionPointLocal.x:0;
      const x=hitPoint.x-right.x*shift,z=hitPoint.z-right.z*shift;
      const point=centreAxles?{x,y:lunar?moonHeightAt(x,z):stuntHeightAt(x,z),z}:hitPoint,surface=lunar?'dirt':stuntSurfaceAt(point.x,point.z);
      if(surface!=='water'&&surface!=='dirt'){carry[i]=0;lastSurface[i]=surface;continue;}
      if(surface!==lastSurface[i]){
        carry[i]=0;
        if(surface==='water'&&speed>2)for(let j=0;j<(centreAxles?(reduced?2:3):(reduced?3:6));j++)spawn(2,point,fx,fz,rx,rz,speed,side);
      }
      lastSurface[i]=surface;
      const rate=surface==='water'?Math.min(90,17+speed*2.3):Math.min(52,8+speed*1.35)*(i<2?.77:1);
      carry[i]+=rate*elapsed*(reduced?.46:1)*(centreAxles?.5:1);
      const n=Math.min(8,Math.floor(carry[i]));carry[i]-=n;
      for(let j=0;j<n;j++){
        const kind:ParticleKind=surface==='water'?2:random()<.24?1:0;
        spawn(kind,point,fx,fz,rx,rz,speed,side,lunar);
      }
    }

    counts.dust=counts.dirt=counts.water=0;
    activeCount=0;
    for(const p of pool){
      if(!p.active)continue;
      const i=activeCount++,k=i*3,t=p.age/p.life;
      positions[k]=p.x;positions[k+1]=p.y;positions[k+2]=p.z;
      colors[k]=p.r;colors[k+1]=p.g;colors[k+2]=p.b;
      sizes[i]=p.kind===0?p.size*(1+2.25*t):p.size*(1-.30*t);
      const fade=p.kind===0?Math.min(1,t*9+.18)*(1-t)**1.55:(1-t)**.65;
      alphas[i]=p.opacity*fade;kinds[i]=p.kind;
      if(p.kind===0)counts.dust++;else if(p.kind===1)counts.dirt++;else counts.water++;
    }
    for(const key of ['position','particleColor','particleSize','particleAlpha','particleKind'])geometry.getAttribute(key).needsUpdate=true;
    geometry.setDrawRange(0,activeCount);points.visible=activeCount>0;
  }
  return {
    points,update,
    setViewport(height:number,fov:number){material.uniforms.pointScale.value=height*.5/Math.tan(fov*Math.PI/360);},
    setReduced(value:boolean){reduced=value;if(value)for(let i=surfaceParticleCapacity/2;i<pool.length;i++)pool[i].active=false;},
    counts(){return {...counts,total:activeCount};},
    clear(){for(const p of pool)p.active=false;carry.fill(0);lastSurface.fill('meadow');cursor=activeCount=0;counts.dust=counts.dirt=counts.water=0;geometry.setDrawRange(0,0);points.visible=false;},
    dispose(){geometry.dispose();material.dispose();},
  };
}

