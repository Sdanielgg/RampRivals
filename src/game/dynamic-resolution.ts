import type { WebGLRenderer } from 'three';

export const resolutionLevels=[1,.9,.8,.7,.6] as const;
export const resolutionTiming={targetFps:60,slowFrame:1/48,fastFrame:1/56,window:.45,downFor:.85,upFor:2.4,settle:.55,maxGap:.20} as const;

/** Frame pacing estimates total render pressure instead of pretending that
 * requestAnimationFrame measures GPU time. Sustained evidence and hysteresis
 * prevent a single hitch or opening menus from shrinking the picture.
 */
export function createResolutionScaler(native=false){
  let level=native?resolutionLevels.length-1:0,disabled=false,elapsed=0,samples=0,slow=0,fast=0,settle:number=resolutionTiming.settle;
  function resetTiming(){elapsed=samples=slow=fast=0;settle=resolutionTiming.settle;}
  return {
    get scale(){return resolutionLevels[level];},
    get enabled(){return !disabled;},
    pause(){resetTiming();},
    disable(){disabled=true;level=0;resetTiming();},
    sample(interval:number){
      if(disabled)return 1;
      if(!Number.isFinite(interval)||interval<=0||(!native&&interval>resolutionTiming.maxGap)){resetTiming();return resolutionLevels[level];}
      // Native animation explicitly pauses when backgrounded; keep evidence of
      // sustained frames slower than 5 FPS rather than resetting every time.
      if(native)interval=Math.min(interval,1);
      if(settle>0){settle=Math.max(0,settle-interval);return resolutionLevels[level];}
      elapsed+=interval;samples++;
      if(elapsed<resolutionTiming.window)return resolutionLevels[level];
      const average=elapsed/samples,windowTime=elapsed;elapsed=samples=0;
      slow=average>resolutionTiming.slowFrame?slow+windowTime:0;
      fast=average<resolutionTiming.fastFrame?fast+windowTime:0;
      if(slow>=resolutionTiming.downFor&&level<resolutionLevels.length-1){level++;resetTiming();}
      else if(fast>=resolutionTiming.upFor&&level>0){level--;resetTiming();}
      return resolutionLevels[level];
    },
  };
}

export function renderDimensions(width:number,height:number,scale:number){
  const safe=Math.max(resolutionLevels[resolutionLevels.length-1],Math.min(1,Number.isFinite(scale)?scale:1));
  return {width:Math.max(1,Math.min(width,Math.round(width*safe))),height:Math.max(1,Math.min(height,Math.round(height*safe)))};
}

type ViewportRenderer=Pick<WebGLRenderer,'setViewport'|'setScissor'|'setScissorTest'>;
type Size={width:number;height:number};
/** Render into the lower-left portion of the actual framebuffer. Keep the
 * canvas/GLView and UI at native dimensions. The existing display-space copy
 * pass upscales this region, preserving the original tone mapping.
 * If copying fails, redraw immediately at native size, without simulating again.
 */
export function renderAdaptiveFrame(renderer:ViewportRenderer,full:Size,scale:number,resize:(size:Size)=>void,draw:()=>void,present:(upscale:boolean)=>boolean,onFailure:()=>void){
  const size=renderDimensions(full.width,full.height,scale);
  const scaled=size.width!==full.width||size.height!==full.height;
  function fullViewport(){
    renderer.setViewport(0,0,full.width,full.height);renderer.setScissor(0,0,full.width,full.height);renderer.setScissorTest(false);
  }
  function drawAt(dimensions:Size){
    resize(dimensions);
    renderer.setViewport(0,0,dimensions.width,dimensions.height);
    renderer.setScissor(0,0,dimensions.width,dimensions.height);
    renderer.setScissorTest(dimensions.width!==full.width||dimensions.height!==full.height);
    draw();
  }
  try{
    drawAt(size);fullViewport();
    if(!present(scaled)&&scaled){
      onFailure();drawAt(full);fullViewport();present(false);return full;
    }
    return size;
  }finally{fullViewport();}
}
