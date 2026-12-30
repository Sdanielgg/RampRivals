/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),{Buffer}=require('node:buffer');
const {compressAsset}=require('./asset-compression.cjs');
const file=path.resolve(__dirname,'../src/game/asset-codec.ts'),m=new Module(file,module);m.filename=file;m.paths=module.paths;m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
const {decodeAsset,encodedAssetLength}=m.exports;
let seed=12345678,encodedCount=0;
function random(){seed=(Math.imul(seed,1664525)+1013904223)|0;return seed>>>24;}
const samples=[];
for(const stride of [1,2,4,8,12,24,32]){
 const buffer=Buffer.alloc(4096*stride);for(let i=0;i<4096;i++)for(let lane=0;lane<stride;lane++)buffer[i*stride+lane]=lane%4===0?i&255:lane%4===1?255:lane%4===2?i&255:random();
 samples.push({buffer,strides:[stride,Math.max(1,stride/2)]});
}
const floats=new Float64Array(2048);for(let i=0;i<floats.length;i++)floats[i]=Math.sin(i*.05)*5;floats[1]=-0;floats[2]=NaN;floats[3]=Infinity;
samples.push({buffer:Buffer.from(floats.buffer),strides:[8]});
for(const {buffer,strides} of samples){
 const p=compressAsset(buffer,strides);if(!p.encoding)continue;
 encodedCount++;assert.equal(encodedAssetLength(buffer.length,p.encoding),p.bytes.length);assert.deepEqual(Buffer.from(decodeAsset(p.bytes,buffer.length,p.encoding)),buffer);
}
assert(encodedCount>=6);
const encoded=Uint8Array.from([7,3,255]);assert.deepEqual([...decodeAsset(encoded,12,{stride:4,lanes:[0,0,-256,0],mode:'delta'})],[7,7,255,7,10,10,255,10,9,9,255,9]);
assert.throws(()=>decodeAsset(encoded,12,{stride:4,lanes:[1,1,-256,1],mode:'delta'}));
assert.throws(()=>decodeAsset(encoded,16,{stride:4,lanes:[0,0,-256,0],mode:'delta'}));
console.log('PASS byte-exact lossless lane prediction, duplicate lanes, signed zero/Float64 bit patterns, malformed data rejection');
