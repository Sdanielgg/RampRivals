/** Lossless byte-plane encoding before deflate. Each lane is either a
 * constant byte (negative index) or a plane shared by equal lanes. Prediction
 * is reversible modulo 256, so Float32/Float64 bit patterns are untouched. */
export type AssetEncoding={stride:number;lanes:number[];mode:'planes'|'delta'|'xor'};

export function encodedAssetLength(length:number,encoding:AssetEncoding){
  const {stride,lanes,mode}=encoding;
  if(!Number.isSafeInteger(length)||length<1||!Number.isInteger(stride)||stride<1||stride>32||length%stride||!Array.isArray(lanes)||lanes.length!==stride||!['planes','delta','xor'].includes(mode))throw Error('Invalid asset encoding');
  let planes=0;const used=new Set<number>();
  for(const lane of lanes){
    if(!Number.isInteger(lane)||lane< -256||lane>=stride)throw Error('Invalid asset lane');
    if(lane>=0){planes=Math.max(planes,lane+1);used.add(lane);}
  }
  if(used.size!==planes)throw Error('Missing asset plane');
  return length/stride*planes;
}
export function decodeAsset(encoded:Uint8Array,length:number,encoding:AssetEncoding):Uint8Array<ArrayBuffer>{
  if(encoded.length!==encodedAssetLength(length,encoding))throw Error('Wrong compressed asset length');
  const {stride,lanes,mode}=encoding,samples=length/stride,out=new Uint8Array(length);
  for(let lane=0;lane<stride;lane++){
    const plane=lanes[lane];
    if(plane<0){const value=-plane-1;for(let i=lane;i<length;i+=stride)out[i]=value;continue;}
    const start=plane*samples,end=start+samples;let value=0,dst=lane;
    if(mode==='delta'){
      for(let i=start;i<end;i++,dst+=stride){value=(value+encoded[i])&255;out[dst]=value;}
    }else if(mode==='xor'){
      for(let i=start;i<end;i++,dst+=stride){value^=encoded[i];out[dst]=value;}
    }else for(let i=start;i<end;i++,dst+=stride)out[dst]=encoded[i];
  }
  return out;
}
