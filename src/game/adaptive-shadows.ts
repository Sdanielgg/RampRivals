import type { LightShadow } from 'three';

export const shadowLevels=[1024,512,256] as const;
export const shadowTiming={window:.65,downFor:1.75,upFor:3.8,settle:.85,slowFrame:1/48,severeFrame:1/34,fastFrame:1/56,maxGap:.20} as const;

/** Keep shadows detailed unless frame pressure is sustained. The smallest
 * shadow map is reserved for severe pressure. Recovery waits until the
 * world resolution is mostly restored, avoiding two controllers oscillating.
 */
export function createAdaptiveShadowResolution(maxSize=1024){
  const limit=Number.isFinite(maxSize)&&maxSize>0?Math.floor(maxSize):1024;
  const levels:number[]=shadowLevels.filter(size=>size<=limit);
  if(!levels.length)levels.push(2**Math.floor(Math.log2(limit)));
  let level=0,elapsed=0,samples=0,slow=0,fast=0,settle:number=shadowTiming.settle;
  function reset(){elapsed=samples=slow=fast=0;settle=shadowTiming.settle;}
  return {
    get size(){return levels[level];},
    pause(){reset();},
    sample(interval:number,worldScale=1){
      if(!Number.isFinite(interval)||interval<=0||interval>shadowTiming.maxGap){reset();return levels[level];}
      if(settle>0){settle=Math.max(0,settle-interval);return levels[level];}
      elapsed+=interval;samples++;
      if(elapsed<shadowTiming.window)return levels[level];
      const average=elapsed/samples,windowTime=elapsed;elapsed=samples=0;
      const threshold=levels[level]<=512?shadowTiming.severeFrame:shadowTiming.slowFrame;
      slow=average>threshold?slow+windowTime:0;
      fast=average<shadowTiming.fastFrame&&worldScale>=.9?fast+windowTime:0;
      if(slow>=shadowTiming.downFor&&level<levels.length-1){level++;reset();}
      else if(fast>=shadowTiming.upFor&&level>0){level--;reset();}
      return levels[level];
    },
  };
}

/** Reallocate only the actual shadow framebuffer, keeping the sun's camera,
 * world-space shadow extent, bias, filtering and baked lighting unchanged.
 */
export function applyShadowResolution(shadow:LightShadow,size:number){
  const changed=shadow.mapSize.x!==size||shadow.mapSize.y!==size||
    !!(shadow.map&&(shadow.map.width!==size||shadow.map.height!==size));
  if(!changed)return false;
  shadow.mapSize.set(size,size);
  // Three r162 does not resize an existing shadow target when mapSize alone
  // changes. setSize releases its old GPU attachments and creates the new size.
  shadow.map?.setSize(size,size);
  shadow.mapPass?.setSize(size,size);
  shadow.needsUpdate=true;
  return true;
}
