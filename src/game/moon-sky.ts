import * as THREE from 'three';
import { bakedPixels } from './prebaked-textures';
import { seededRandom } from './visual-theme';
import { periodicNoise,fractalNoise } from './procedural-textures';

// Coarse continental outlines in longitude/latitude, refined with periodic
// coastline noise. An original procedural planet texture, not an external image.
const continents:number[][][]=[
 [[-168,68],[-155,71],[-141,69],[-129,56],[-122,49],[-125,39],[-117,32],[-106,23],[-97,16],[-87,19],[-82,25],[-89,29],[-84,31],[-79,35],[-75,41],[-64,46],[-58,53],[-66,59],[-78,61],[-88,69],[-103,72],[-118,70],[-134,70],[-145,60],[-156,58],[-165,62]],
 [[-81,12],[-75,11],[-69,9],[-61,10],[-52,4],[-49,-2],[-38,-5],[-34,-9],[-39,-17],[-41,-23],[-49,-29],[-54,-34],[-59,-38],[-64,-45],[-68,-55],[-73,-52],[-75,-46],[-73,-34],[-71,-18],[-77,-8],[-81,-1]],
 [[-56,60],[-42,62],[-22,78],[-44,84],[-63,76]],
 [[-17,36],[-8,36],[-2,35],[8,37],[17,33],[24,32],[32,31],[34,27],[38,17],[43,11],[51,11],[48,4],[42,-4],[39,-12],[35,-20],[32,-29],[27,-34],[19,-35],[15,-29],[12,-18],[9,-4],[1,4],[-7,5],[-14,10],[-17,15],[-15,23]],
 [[-12,36],[-11,57],[5,68],[26,71],[41,59],[52,70],[92,76],[127,72],[160,64],[178,51],[157,42],[142,28],[120,20],[104,4],[96,10],[79,8],[67,25],[52,26],[43,39],[25,42],[12,37]],
 [[111,-11],[133,-13],[151,-23],[154,-38],[137,-44],[116,-32]],
 [[95,5],[104,0],[120,-8],[134,-4],[142,-10],[127,-10],[109,-6]],
 [[48,-13],[50,-25],[43,-27],[44,-16]],
 [[173,-34],[178,-42],[165,-47]],
];
function inPolygon(x:number,y:number,poly:number[][]){let yes=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
export const moonEarthDirection=new THREE.Vector3(.08,.142,-1).normalize();
export const moonEarthRadius=.105;
export function earthPixels(width=512,height=256){
 const pixels=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const u=(x+.5)/width,v=(y+.5)/height,lon=(u-.5)*360,lat=(v-.5)*180;
  const detail=fractalNoise(u,v,870),a=periodicNoise(u,v,18,14,663),b=periodicNoise(u,v,34,26,125);
  const coastline=(detail-.5)*11+(b-.5)*3.2,land=continents.some(poly=>inPolygon(lon+coastline,lat+(a-.5)*6+(b-.5)*2.5,poly));
  const polar=Math.abs(lat)>67+detail*10||lat<-71+b*7;
  let r:number,g:number,bl:number;
  if(polar){r=222+detail*30;g=235+detail*18;bl=242+detail*12;}
  else if(land){
   const desert=(Math.abs(lat-24)<13&&lon>-20&&lon<85)||(lat<-18&&lat>-35&&lon>110&&lon<154);
   if(desert){const dunes=detail*.55+a*.25+b*.20;r=140+dunes*83;g=108+dunes*66;bl=66+dunes*66;}
   else{const forest=detail*.4+a*.38+b*.22;r=36+forest*95;g=64+forest*105;bl=32+forest*68;}
  }else{
   const ocean=a*.34+detail*.48+b*.18;const shelf=continents.some(poly=>inPolygon(lon+coastline*2.7,lat+(a-.5)*13,poly))?.5:0;r=7+ocean*25+shelf*9;g=28+ocean*57+shelf*35;bl=85+ocean*88+shelf*18;
  }
  // Diffuse, broken bands sweep over oceans and continents; polar cloud
  // structures do not repeat mechanically across the longitude seam.
  const wind=u+.065*Math.sin(lat*.103)+.035*Math.sin(lat*.21+lon*.022);
  const cloud=fractalNoise(wind,v,491)*.56+periodicNoise(wind+.027*Math.sin(lat*.2),v,38,19,798)*.32+periodicNoise(wind,v,65,41,227)*.12;
  const cl=Math.max(0,Math.min(1,(cloud-.49)*4.0))*.92;
  const i=(y*width+x)*4;pixels[i]=r+(244-r)*cl;pixels[i+1]=g+(248-g)*cl;pixels[i+2]=bl+(255-bl)*cl;pixels[i+3]=255;
 }
 return pixels;
}
let cachedEarthPixels:ReturnType<typeof earthPixels>|undefined;
export function starPixels(){
 // Small, immutable textures keep the star field stable as the camera moves.
 const sw=2048,sh=1024,stars=new Uint8Array(sw*sh*4),rng=seededRandom(17003);
 for(let i=3;i<stars.length;i+=4)stars[i]=255;
 for(let i=0;i<3400;i++){
  const x=Math.floor(rng()*sw),y=Math.floor(rng()*sh),brightness=.12+.88*rng()**2.5;
  const radius=i%141===0?2:i%22===0?1:0;
  for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
   const sy=y+dy;if(sy<0||sy>=sh)continue;
   const fall=Math.exp(-(dx*dx+dy*dy)*1.6),at=(sy*sw+(x+dx+sw)%sw)*4,value=Math.round(255*brightness*fall);
   stars[at]=Math.max(stars[at],value);stars[at+1]=Math.max(stars[at+1],Math.round(value*(i%5===0?.85:1)));stars[at+2]=Math.max(stars[at+2],Math.round(value*(i%5===0?.67:1)));
  }
 }
 return stars;
}
export function createMoonSkyMaps(){
 const sw=2048,sh=1024,stars=bakedPixels('sky-moon','stars',sw*sh*4)??starPixels();
 const starMap=new THREE.DataTexture(stars,sw,sh,THREE.RGBAFormat,THREE.UnsignedByteType);starMap.name='Campo estelar procedural';starMap.colorSpace=THREE.SRGBColorSpace;starMap.wrapS=THREE.RepeatWrapping;starMap.minFilter=starMap.magFilter=THREE.LinearFilter;starMap.needsUpdate=true;
 const earthMap=new THREE.DataTexture(cachedEarthPixels??=bakedPixels('sky-moon','earth',512*256*4)??earthPixels(),512,256,THREE.RGBAFormat,THREE.UnsignedByteType);earthMap.name='Terra procedural / continentes, mares e nuvens';earthMap.colorSpace=THREE.SRGBColorSpace;earthMap.wrapS=THREE.RepeatWrapping;earthMap.minFilter=earthMap.magFilter=THREE.LinearFilter;earthMap.needsUpdate=true;
 return {starMap,earthMap,dispose(){starMap.dispose();earthMap.dispose();}};
}
