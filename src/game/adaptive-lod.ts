// Performance-sensitive LOD stays visual. In particular it must never move
// the user-selected 300/320 m billboard transitions closer to the camera.
export type AdaptiveLodTier=0|1|2;
export const lodProfiles=[
  {treeNear:1,mountainNear:1,mountainMid:1,fineSkip:0},
  {treeNear:.90,mountainNear:.85,mountainMid:.90,fineSkip:1},
  {treeNear:.80,mountainNear:.70,mountainMid:.80,fineSkip:2},
] as const;
export const lodTiming={window:.7,downFor:2.1,upFor:4.2,settle:.9,slowFrame:1/45,severeFrame:1/35,fastFrame:1/56,maxGap:.20} as const;

/** Geometry quality is the third line of defence, after render resolution and
 * the dynamic shadow map. Frame pacing is not claimed to be GPU time.
 */
export function createAdaptiveLOD(){
  let tier:AdaptiveLodTier=0,elapsed=0,samples=0,slow=0,fast=0,settle:number=lodTiming.settle;
  function reset(){elapsed=samples=slow=fast=0;settle=lodTiming.settle;}
  return {
    get tier(){return tier;},
    pause(){reset();},
    sample(interval:number,worldScale:number,shadowMapSize:number,resolutionEnabled=true){
      if(!Number.isFinite(interval)||interval<=0||interval>lodTiming.maxGap){reset();return tier;}
      if(settle>0){settle=Math.max(0,settle-interval);return tier;}
      elapsed+=interval;samples++;
      if(elapsed<lodTiming.window)return tier;
      const average=elapsed/samples,windowTime=elapsed;elapsed=samples=0;
      const resolutionUnderPressure=!resolutionEnabled||worldScale<=(tier===0?.8:.7);
      const shadowUnderPressure=shadowMapSize<=512;
      const threshold=tier===0?lodTiming.slowFrame:lodTiming.severeFrame;
      slow=resolutionUnderPressure&&shadowUnderPressure&&average>threshold?slow+windowTime:0;
      fast=average<lodTiming.fastFrame&&worldScale>=.9?fast+windowTime:0;
      if(slow>=lodTiming.downFor&&tier<2){tier=(tier+1) as AdaptiveLodTier;reset();}
      else if(fast>=lodTiming.upFor&&tier>0){tier=(tier-1) as AdaptiveLodTier;reset();}
      return tier;
    },
  };
}

/** Stable, nested thinning ONLY for fine distant vegetation. Never remove
 * shrubs, ferns, heather, tree instances or change their maximum draw range.
 */
export function keepAdaptivePlant(kind:string,index:number,distanceSquared:number,reduced:boolean,tier:AdaptiveLodTier){
  if(tier===0)return true;
  const fine=kind==='grass'||kind==='dryGrass'||kind==='wildflowers';
  if(!fine&&kind!=='tallGrass')return true;
  const start=fine?(reduced?38:62):(reduced?55:85);
  return distanceSquared<=start*start||index%5>=lodProfiles[tier].fineSkip;
}
