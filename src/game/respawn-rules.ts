export const ghostDuration=3;
export const vehicleCollisionGroup=2;
// Static scenery remains group 1. Ghosts ignore vehicles, never the road or walls.
export const vehicleCollisionMask=(ghost:boolean)=>ghost?~vehicleCollisionGroup:-1;
export const rolloverDelay=.40;
export function createRolloverDetector(){
  let duration=0;
  let wrecked=false;
  return {
    get wrecked(){return wrecked;},
    reset(){duration=0;wrecked=false;},
    sample(dt:number,up:number,bodyContact:boolean,angularSpeed:number){
      // A flip in the air or a brief banked/rolling landing is not a death.
      if(up<.25&&bodyContact&&angularSpeed<2.8)duration+=dt;
      else duration=0;
      if(duration>=rolloverDelay-1e-6)wrecked=true;
      return wrecked;
    },
  };
}
export function ghostOpacity(remaining:number){
  return 1-.75*Math.max(0,Math.min(1,remaining/ghostDuration));
}
