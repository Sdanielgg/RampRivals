/** Weighted work milestones, not an elapsed-time or byte counter. */
export type LoadingPhase='assets'|'engine'|'course';
export const loadingMilestones={start:3,assetsReady:24,engineReady:44,complete:100} as const;
const phaseStart:Record<LoadingPhase,number>={assets:loadingMilestones.start,engine:loadingMilestones.assetsReady,course:loadingMilestones.engineReady};

export function stageProgress(phase:LoadingPhase,stage:string){
  const n=stage.toLowerCase();
  if(phase==='assets'){
    if(n.includes('colisões'))return 20;
    if(n.includes('geometria'))return 17;
    if(n.includes('descodificar'))return 15;
    if(n.includes('descomprimir'))return 11;
    if(n.includes('texturas')||n.includes('recursos'))return 7;
    return phaseStart.assets;
  }
  if(phase==='engine'){
    if(n.includes('colisões'))return 42;
    if(n.includes('veículo'))return 38;
    if(n.includes('arena'))return 34;
    if(n.includes('texturas')||n.includes('materiais'))return 31;
    if(n.includes('atmosfera'))return 28;
    return phaseStart.engine;
  }
  if(n.includes('finalizar corrida'))return 98;
  if(n.includes('finalizar shaders'))return 96;
  if(n.includes('pós-processamento')||n.includes('composição')||n.includes('apresentação'))return 94;
  if(n.includes('bloom')||n.includes('máscara')||n.includes('volumétrica'))return 92;
  if(n.includes('reflexos'))return 89;
  if(n.includes('compilar shaders')||n.includes('shaders'))return 85;
  if(n.includes('céu'))return 81;
  if(n.includes('finalizar iluminação')||n.includes('aplicar iluminação'))return 78;
  if(n.includes('suavizar iluminação'))return 76;
  if(n.includes('calcular sombras')||n==='a preparar iluminação')return 73;
  if(n.includes('organizar setores')||n.includes('organizar cidade'))return 70;
  if(n.includes('meta e checkpoints'))return 68;
  if(n.includes('vegetação')||n.includes('árvores')||n.includes('florestas')||n.includes('mobiliário')||n.includes('esplanadas')||n.includes('letreiros'))return 63;
  if(n.includes('pista')||n.includes('estradas')||n.includes('pontes')||n.includes('rampas')||n.includes('sinalização')||n.includes('edifícios'))return 57;
  if(n.includes('terreno')||n.includes('montanhas')||n.includes('relevo')||n.includes('ruas')||n.includes('rochas')||n.includes('rio'))return 53;
  if(n.includes('texturas')||n.includes('iluminação urbana'))return 50;
  if(n.includes('veículo')||n.includes('colisões'))return 47;
  return phaseStart.course;
}
export function advanceLoadingProgress(previous:number,phase:LoadingPhase,stage:string){
  return Math.max(previous,stageProgress(phase,stage));
}