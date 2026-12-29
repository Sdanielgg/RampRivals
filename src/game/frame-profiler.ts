export type PerformanceMode='off'|'baseline'|'no-car'|'scale60';

type RenderStats={
  calls:number;triangles:number;carTriangles:number;width:number;height:number;nativeWidth:number;nativeHeight:number;
  scalerEnabled:boolean;webgl2:boolean;instancing:boolean;shadowSize:number;lodTier:number;postTier:number;
  simMs:number;prepMs:number;renderMs:number;occMs:number;fov:number;
};

export type FrameReport=RenderStats&{fps:number;p95:number;cpuMs:number;frames:number};

/** Count actual animation intervals, not clamped physics dt. Slow frames are
 * retained, even above 200 ms. JS duration measures CPU submission, not GPU time.
 * Reset on menus and give a fresh sample time to warm up after a mode change. */
export function createFrameProfiler(){
  let warmup=1000,elapsed=0,cpu=0,calls=0,triangles=0,sim=0,prep=0,renderTime=0,occ=0,intervals:number[]=[];
  function clear(){elapsed=cpu=calls=triangles=sim=prep=renderTime=occ=0;intervals.length=0;}
  return {
    reset(){warmup=1000;clear();},
    sample(intervalMs:number,cpuMs:number,render:RenderStats):FrameReport|null{
      if(!Number.isFinite(intervalMs)||intervalMs<=0)return null;
      if(warmup>0){warmup-=intervalMs;return null;}
      elapsed+=intervalMs;cpu+=Math.max(0,cpuMs);calls+=render.calls;triangles+=render.triangles;sim+=render.simMs??0;prep+=render.prepMs??0;renderTime+=render.renderMs??0;occ+=render.occMs??0;intervals.push(intervalMs);
      if(elapsed<2500||intervals.length<3)return null;
      const frames=intervals.length;
      const ordered=intervals.sort((a,b)=>a-b);
      const report={...render,fps:1000*frames/elapsed,p95:ordered[Math.ceil(frames*.95)-1],cpuMs:cpu/frames,calls:calls/frames,triangles:triangles/frames,simMs:sim/frames,prepMs:prep/frames,renderMs:renderTime/frames,occMs:occ/frames,frames};
      clear();return report;
    },
  };
}
