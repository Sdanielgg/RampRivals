// Offline-only adaptive, lossless preprocessing for the existing ZIP files.
const {Buffer}=require('node:buffer');
const {deflateRawSync}=require('node:zlib');
function planar(data,stride){
 const samples=data.length/stride,planes=[],lanes=[];
 for(let lane=0;lane<stride;lane++){
  const p=Buffer.allocUnsafe(samples),first=data[lane];let constant=true;
  for(let j=0,i=lane;j<samples;j++,i+=stride){const n=data[i];p[j]=n;if(n!==first)constant=false;}
  if(constant){lanes.push(-first-1);continue;}
  let index=planes.findIndex(other=>other.equals(p));
  if(index<0){index=planes.length;planes.push(p);}
  lanes.push(index);
 }
 return {samples,planes,lanes};
}
function predicted(planes,samples,mode){
 const data=Buffer.allocUnsafe(samples*planes.length);
 for(let i=0;i<planes.length;i++){
  const src=planes[i],offset=i*samples;let previous=0;
  if(mode==='planes'){src.copy(data,offset);continue;}
  for(let j=0;j<samples;j++){const v=src[j];data[offset+j]=mode==='delta'?(v-previous)&255:v^previous;previous=v;}
 }
 return data;
}
/** Score candidate transforms by deflate size plus metadata. Never quantize,
 * change precision or assume a certain geometry or texture layout. */
function compressAsset(input,strides){
 const original=Buffer.from(input.buffer,input.byteOffset,input.byteLength);
 let best={bytes:original},score=deflateRawSync(original,{level:6}).length;
 if(original.length<256||score<80)return best;
 for(const stride of new Set(strides)){
  if(!Number.isInteger(stride)||stride<1||stride>32||original.length%stride)continue;
  const {samples,planes,lanes}=planar(original,stride);
  for(const mode of ['planes','delta','xor']){
   const encoding={stride,lanes,mode},bytes=predicted(planes,samples,mode);
   const cost=deflateRawSync(bytes,{level:6}).length+JSON.stringify(encoding).length+12;
   if(cost<score*.985-8){score=cost;best={bytes,encoding};}
  }
 }
 return best;
}
module.exports={compressAsset};
