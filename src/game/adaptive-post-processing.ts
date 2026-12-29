export type PostProcessingTier=0|1|2;
export const postProfiles=[
  {maskMax:512,volumeMax:384,raySteps:28,reflectionWidth:384,reflectionHeight:256},
  {maskMax:448,volumeMax:288,raySteps:22,reflectionWidth:288,reflectionHeight:192},
  {maskMax:384,volumeMax:224,raySteps:16,reflectionWidth:192,reflectionHeight:128},
] as const;
export const postTiming={window:.8,downFor:2.8,upFor:4.8,settle:1.0,slowFrame:1/45,severeFrame:1/35,fastFrame:1/56,maxGap:.20};

/** Adapt the internal work of the effects, not their strength or visibility.
 * The world resolution and shadow controllers get time to respond first.
 */
export function createAdaptivePostProcessing(){
  let tier:PostProcessingTier=0,elapsed=0,samples=0,slow=0,fast=0,settle=postTiming.settle;
  function reset(){elapsed=samples=slow=fast=0;settle=postTiming.settle;}
  return {
    get tier(){return tier;},
    pause(){reset();},
    sample(interval:number,worldScale:number,shadowMapSize:number,resolutionEnabled=true){
      if(!Number.isFinite(interval)||interval<=0||interval>postTiming.maxGap){reset();return tier;}
      if(settle>0){settle=Math.max(0,settle-interval);return tier;}
      elapsed+=interval;samples++;
      if(elapsed<postTiming.window)return tier;
      const average=elapsed/samples,windowTime=elapsed;elapsed=samples=0;
      const pressure=(!resolutionEnabled||worldScale<=(tier===0?.8:.7))&&shadowMapSize<=512;
      slow=pressure&&average>(tier===0?postTiming.slowFrame:postTiming.severeFrame)?slow+windowTime:0;
      fast=average<postTiming.fastFrame&&worldScale>=.9?fast+windowTime:0;
      if(slow>=postTiming.downFor&&tier<2){tier=(tier+1) as PostProcessingTier;reset();}
      else if(fast>=postTiming.upFor&&tier>0){tier=(tier-1) as PostProcessingTier;reset();}
      return tier;
    },
  };
}
