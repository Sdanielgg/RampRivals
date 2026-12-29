/** Per-camera vertical FOV. Speed opens peripheral vision; a filtered,
 * positive longitudinal acceleration adds a small transient kick. The
 * exponential response is independent of frame rate and never overshoots.
 * This only changes the projection matrix, not the camera's physical position,
 * vehicle physics or the render pipeline. */
export const speedFov={base:54,max:71,topSpeed:128,startSpeed:12,wide:14,kick:3.5} as const;
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
function smoothstep(v:number,lo:number,hi:number){const t=clamp((v-lo)/(hi-lo),0,1);return t*t*(3-2*t);}
const damp=(value:number,target:number,dt:number,response:number)=>value+(target-value)*(1-Math.exp(-response*dt));

export function createSpeedFov(){
  let fov:number=speedFov.base,lastSpeed=0,acceleration=0,initialized=false;
  return {
    get value(){return fov;},
    update(speedKmh:number,dt:number,accelerating:boolean,cut=false,enabled=true){
      const speed=Number.isFinite(speedKmh)?Math.max(0,speedKmh):0;
      const elapsed=Number.isFinite(dt)?clamp(dt,0,.1):0;
      const steady=enabled?speedFov.base+speedFov.wide*smoothstep(speed,speedFov.startSpeed,speedFov.topSpeed):speedFov.base;
      if(cut||!initialized||!enabled){
        fov=steady;lastSpeed=speed;acceleration=0;initialized=true;return fov;
      }
      if(elapsed<=0)return fov;
      const measured=clamp((speed-lastSpeed)/(3.6*elapsed),-12,9);
      lastSpeed=speed;
      acceleration=damp(acceleration,measured,elapsed,8);
      const impulse=accelerating?speedFov.kick*smoothstep(acceleration,.7,4.8):0;
      const target=clamp(steady+impulse,speedFov.base,speedFov.max);
      // Faster release avoids a lingering wide lens when braking to a stop.
      fov=damp(fov,target,elapsed,target>fov?4.8:6.5);
      if(Math.abs(target-fov)<.015)fov=target;
      return fov;
    },
  };
}
