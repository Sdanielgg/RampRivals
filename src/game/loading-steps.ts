/** Cooperative work on the JS thread. A Promise microtask alone does not let
 * React Native/UI paint; yield to the event loop between real work units. */
export type LoadingSteps<T> = Generator<string,T,void>;
export type LoadingOptions={onStage?:(stage:string)=>void;cancelled?:()=>boolean;budgetMs?:number;yieldControl?:()=>Promise<void>};
export class LoadingCancelled extends Error {constructor(){super('Carregamento cancelado');this.name='LoadingCancelled';}}
export function finishLoading<T>(steps:LoadingSteps<T>):T{
 for(;;){const result=steps.next();if(result.done)return result.value;}
}
export async function finishLoadingAsync<T>(steps:LoadingSteps<T>,options:LoadingOptions={}):Promise<T>{
 const budget=options.budgetMs??8,yieldControl=options.yieldControl??(()=>new Promise<void>(resolve=>setTimeout(resolve,0)));
 let stage='',started=performance.now(),done=false;
 try{
  for(;;){
   if(options.cancelled?.())throw new LoadingCancelled();
   const result=steps.next();
   if(result.done){done=true;return result.value;}
   const changed=result.value!==stage;
   if(changed){stage=result.value;options.onStage?.(stage);}
   if(changed||performance.now()-started>=budget){await yieldControl();started=performance.now();}
  }
 }finally{if(!done)steps.return(undefined as never);}
}
