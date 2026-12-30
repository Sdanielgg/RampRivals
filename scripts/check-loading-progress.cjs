/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const file=path.resolve(__dirname,'../src/game/loading-progress.ts'),m=new Module(file,module);m.filename=file;m.paths=module.paths;m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
const {advanceLoadingProgress,loadingMilestones}=m.exports;
let p=loadingMilestones.start;
for(const [phase,stage] of [['assets','A ler texturas pré-calculadas'],['assets','A descodificar texturas'],['assets','A descomprimir terreno'],['assets','A preparar colisões'],['engine','A iniciar motor gráfico'],['engine','A preparar veículo'],['engine','A preparar colisões'],['course','A construir terreno'],['course','A preparar meta e checkpoints'],['course','A distribuir vegetação'],['course','A calcular sombras'],['course','A preparar céu'],['course','A compilar shaders'],['course','A finalizar shaders'],['course','A finalizar corrida']]){
 const next=advanceLoadingProgress(p,phase,stage);
 assert(next>=p&&next<100,'Loading stage must not regress or declare completion');p=next;
}
assert.equal(p,98);assert.equal(loadingMilestones.complete,100);
assert.equal(advanceLoadingProgress(70,'course','Etapa não reconhecida'),70);
console.log('PASS real stage milestones, out-of-order work, completion only on race readiness');
