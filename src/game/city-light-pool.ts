import * as THREE from 'three';
import type { CityLamp } from './city-course';

export const cityLightActivationRadius=115;
export const cityLightFullRadius=75;
export const cityLightReach=64;
const fadeOut=.32,fadeIn=.48;

type Slot={light:THREE.PointLight;current:number;target:number;phase:number};
const ease=(t:number)=>t*t*(3-2*t);
const spatialGain=(distance:number)=>1-ease(THREE.MathUtils.clamp((distance-cityLightFullRadius)/(cityLightActivationRadius-cityLightFullRadius),0,1));

/** The lamps are always visibly emissive/baked. Only their supplemental
 * dynamic lighting is pooled. Keep the same light count as before; fade to
 * zero before reusing a slot at another fixed lamp, never teleport a lit one. */
export function createCityLightPool(root:THREE.Group,sources:readonly CityLamp[],mobile:boolean){
  const slots:Slot[]=Array.from({length:mobile?2:5},()=>{
    const light=new THREE.PointLight('#ffc080',0,cityLightReach,2);
    light.castShadow=false;root.add(light);
    return {light,current:-1,target:-1,phase:0};
  });
  const weights=sources.map(s=>1/Math.sqrt(s.strength));
  const nearest=new Int32Array(slots.length),scores=new Float64Array(slots.length);
  const desired=new Int32Array(slots.length),used=new Uint8Array(slots.length);
  let lastX=Infinity,lastZ=Infinity,queryX=Infinity,queryZ=Infinity,lastCount=0,vx=0,vz=0;

  function select(x:number,z:number,count:number){
    nearest.fill(-1);scores.fill(Infinity);
    const px=x+vx*.42,pz=z+vz*.42;
    for(let i=0;i<sources.length;i++){
      const s=sources[i];
      if((s.x-x)**2+(s.z-z)**2>cityLightActivationRadius**2)continue;
      let score=((s.x-px)**2+(s.z-pz)**2)*weights[i];
      // Hysteresis is applied to lamp identities, not sorted array indices.
      // Small movements cannot continually reshuffle two equivalent lamps.
      for(let j=0;j<count;j++)if(slots[j].target===i){score*=.74;break;}
      for(let k=0;k<count;k++)if(score<scores[k]){
        for(let l=count-1;l>k;l--){nearest[l]=nearest[l-1];scores[l]=scores[l-1];}
        nearest[k]=i;scores[k]=score;break;
      }
    }

    // Always retain a selected physical lamp in its existing slot. This
    // also handles a fading lamp becoming relevant again before it goes out.
    desired.fill(-1);used.fill(0);
    for(let slot=0;slot<count;slot++){
      const current=slots[slot].current;
      for(let i=0;i<count;i++)if(!used[i]&&nearest[i]>=0&&nearest[i]===current){
        desired[slot]=current;used[i]=1;break;
      }
    }
    for(let slot=0;slot<count;slot++)if(desired[slot]<0){
      const target=slots[slot].target;
      for(let i=0;i<count;i++)if(!used[i]&&nearest[i]>=0&&nearest[i]===target){
        desired[slot]=target;used[i]=1;break;
      }
    }
    for(let slot=0;slot<count;slot++)if(desired[slot]<0){
      for(let i=0;i<count;i++)if(!used[i]&&nearest[i]>=0){
        desired[slot]=nearest[i];used[i]=1;break;
      }
    }
    for(let i=0;i<slots.length;i++)slots[i].target=i<count?desired[i]:-1;
  }
  function bind(slot:Slot,id:number){
    // Called only at zero intensity (except a camera cut during respawn).
    slot.light.intensity=0;slot.current=id;
    if(id<0)return;
    const s=sources[id];slot.light.position.set(s.x,s.y,s.z);slot.light.color.set(s.color);
  }

  return {points:slots.map(s=>s.light),update(position:THREE.Vector3,reduced:boolean,dt=1/60){
    const count=Math.min(slots.length,reduced?2:5);
    const dx=position.x-lastX,dz=position.z-lastZ;
    const cut=!Number.isFinite(dx)||dx*dx+dz*dz>75**2||count!==lastCount;
    const step=THREE.MathUtils.clamp(dt,0,.1);
    if(cut){vx=vz=0;for(const slot of slots){slot.target=slot.current=-1;slot.phase=0;}}
    else if(step>0){
      const blend=1-Math.exp(-step*8),speed=Math.hypot(dx,dz)/Math.max(step,1e-4);
      const scale=Math.min(1,38/Math.max(speed,1e-4))/Math.max(step,1e-4);
      vx+=(dx*scale-vx)*blend;vz+=(dz*scale-vz)*blend;
    }
    lastX=position.x;lastZ=position.z;lastCount=count;
    if(cut||(position.x-queryX)**2+(position.z-queryZ)**2>3**2){
      queryX=position.x;queryZ=position.z;select(queryX,queryZ,count);
    }
    for(let i=0;i<slots.length;i++){
      const s=slots[i];s.light.visible=i<count;
      if(cut){bind(s,s.target);s.phase=s.target<0?0:1;}
      else if(s.current!==s.target){
        s.phase=Math.max(0,s.phase-step/fadeOut);
        if(s.phase===0)bind(s,s.target);
      }else if(s.current>=0)s.phase=Math.min(1,s.phase+step/fadeIn);
      if(s.current<0||i>=count){s.light.intensity=0;continue;}
      const source=sources[s.current],distance=Math.hypot(source.x-position.x,source.z-position.z);
      s.light.intensity=source.strength*ease(s.phase)*spatialGain(distance);
    }
  }};
}
