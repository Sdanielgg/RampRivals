import type { LocalCourseId } from './challenge-run';
import type { BakedCourse } from './prebaked-geometry';
// Desktop keeps its original high-detail procedural geometry.
export async function prepareCourseGeometry(_course:LocalCourseId,_onStage?:(stage:string)=>void){}
export async function loadCourseDetail(_course:BakedCourse,_chunk:number):Promise<Uint8Array|undefined>{return undefined;}
