import type {PlayableCourseId} from './playable-courses';
import type {VehicleId} from './vehicles';
import type {createPhysics} from './physics';

export type RaceSelection={course:PlayableCourseId;car:VehicleId;reuseCourse?:boolean};
export type PreloadState='waiting'|'loading'|'ready'|'fallback';
type Observer=(state:PreloadState,stage?:string)=>void;
type Physics=ReturnType<typeof createPhysics>;
type Job<T>={selection:RaceSelection;cancelled:boolean;started:boolean;settled:boolean;handedOff:boolean;observer?:Observer;promise?:Promise<void>;result?:T;timer?:ReturnType<typeof setTimeout>;expiry?:ReturnType<typeof setTimeout>;stage?:string;state:PreloadState};
type Dependencies<T>={prepare:(selection:RaceSelection,options:{cancelled:()=>boolean;onStage:(stage:string)=>void})=>Promise<T|undefined>;dispose:(result:T)=>void;discard:(course:PlayableCourseId)=>void;delay?:number;handoffMs?:number};
const same=(a:RaceSelection,b:RaceSelection)=>a.course===b.course&&a.car===b.car&&!!a.reuseCourse===!!b.reuseCourse;

/** One speculative job, and at most one retained selection. A foreground
 * lease joins that job and owns its result until it is transferred or freed.
 * Changing selection never drops geometry still needed by another lease. */
export function createRacePreloader<T>(deps:Dependencies<T>){
  let candidate:Job<T>|undefined,background:Job<T>|undefined;
  const live=new Set<Job<T>>();
  function report(job:Job<T>,state:PreloadState,stage?:string){
    job.state=state;job.stage=stage;
    if(!job.cancelled)job.observer?.(state,stage);
  }
  function create(selection:RaceSelection,observer?:Observer){
    const job:Job<T>={selection,observer,cancelled:false,started:false,settled:false,handedOff:false,state:'waiting'};
    live.add(job);return job;
  }
  function clearTimer(job:Job<T>){if(job.timer)clearTimeout(job.timer);job.timer=undefined;}
  function clearExpiry(job:Job<T>){if(job.expiry)clearTimeout(job.expiry);job.expiry=undefined;}
  function discardIfUnused(course:PlayableCourseId){
    if(![...live].some(j=>!j.cancelled&&j.selection.course===course))deps.discard(course);
  }
  function clean(job:Job<T>){
    if(job.result!==undefined){deps.dispose(job.result);job.result=undefined;}
    if(!job.started||job.settled)live.delete(job);
    discardIfUnused(job.selection.course);
  }
  function drop(job:Job<T>){
    if(job.cancelled)return;
    job.cancelled=true;job.observer=undefined;clearTimer(job);clearExpiry(job);
    if(candidate===job)candidate=undefined;
    clean(job);
  }
  function launch(job:Job<T>,foreground=false){
    if(job.promise)return job.promise;
    if(job.cancelled)return Promise.resolve();
    if(!foreground&&background&&background!==job)return;
    clearTimer(job);job.started=true;
    if(!foreground)background=job;
    report(job,'loading','A pré-carregar recursos');
    job.promise=Promise.resolve().then(()=>deps.prepare(job.selection,{
      cancelled:()=>job.cancelled,onStage:stage=>report(job,'loading',stage),
    })).then(result=>{
      job.result=result;
      if(job.cancelled)return;
      report(job,result===undefined?'fallback':'ready');
    }).catch(()=>{if(!job.cancelled)report(job,'fallback');}).finally(()=>{
      job.settled=true;
      if(job.cancelled)clean(job);
      if(background===job)background=undefined;
      if(candidate&&!candidate.started&&!candidate.timer&&!candidate.cancelled)launch(candidate);
    });
    return job.promise;
  }
  function select(selection:RaceSelection,observer?:Observer){
    const previous=candidate;
    if(previous&&!previous.cancelled&&same(previous.selection,selection)){
      clearExpiry(previous);previous.handedOff=false;previous.observer=observer;
      report(previous,previous.state,previous.stage);
      return ()=>{if(candidate===previous&&!previous.handedOff)drop(previous);};
    }
    const job=create(selection,observer);candidate=job;
    if(previous)drop(previous);
    report(job,'waiting');
    job.timer=setTimeout(()=>{job.timer=undefined;launch(job);},deps.delay??200);
    return ()=>{if(candidate===job&&!job.handedOff)drop(job);};
  }
  function handoff(selection:RaceSelection){
    let job=candidate;
    if(!job||job.cancelled||!same(job.selection,selection)){
      const previous=job;job=create(selection);candidate=job;if(previous)drop(previous);
    }
    job.handedOff=true;job.observer=undefined;clearExpiry(job);
    job.expiry=setTimeout(()=>{if(candidate===job)drop(job);},deps.handoffMs??20000);
    launch(job,true);
  }
  function claim(selection:RaceSelection,onStage?:(stage:string)=>void){
    let job=candidate;
    if(!job||job.cancelled||!same(job.selection,selection)){
      const previous=job;job=create(selection);if(previous)drop(previous);
    }
    candidate=undefined;clearTimer(job);clearExpiry(job);job.handedOff=false;
    job.observer=(state,stage)=>{if(state==='loading'&&stage)onStage?.(stage);};
    if(job.stage&&job.state==='loading')onStage?.(job.stage);
    const ready=launch(job,true)??Promise.resolve();
    return {ready,takePhysics(){
      if(job.cancelled||!job.settled)return;
      const result=job.result;job.result=undefined;return result;
    },release(){drop(job);}};
  }
  return {select,handoff,claim,cancelSelection(){if(candidate)drop(candidate);}};
}

// Keep this module cheap to import from the main menu. The actual engine,
// archive decoders and physics are loaded at selection time, not app startup.
let discardGeometry:((course:PlayableCourseId)=>void)|undefined;
const preloader=createRacePreloader<Physics>({
  async prepare(selection,{cancelled,onStage}){
    if(cancelled())return;
    if(!selection.reuseCourse){
      const [geometry,textures,archive]=await Promise.all([import('./course-bake-loader'),import('./texture-bake-loader'),import('./prebaked-geometry')]);
      discardGeometry=archive.clearPreparedCourse;
      if(cancelled())return;
      await Promise.all([geometry.prepareCourseGeometry(selection.course,onStage),textures.prepareTextureAssets(selection.course,onStage)]);
    }
    if(cancelled())return;
    const {createPhysics}=await import('./physics');
    if(cancelled())return;
    onStage('A preparar colisões');
    // Give the menu a chance to paint and honour a changed selection before
    // constructing the inactive physics world. Never step the world here.
    await new Promise<void>(resolve=>setTimeout(resolve,0));
    if(cancelled())return;
    return createPhysics(selection.car,undefined,selection.course);
  },
  dispose:physics=>physics.dispose(),
  discard:course=>discardGeometry?.(course),
});
export const selectRacePreload=preloader.select;
export const handoffRacePreload=preloader.handoff;
export const claimRacePreload=preloader.claim;
export const cancelRacePreload=preloader.cancelSelection;
