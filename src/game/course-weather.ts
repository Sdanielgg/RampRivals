import { graphicQuality } from './interface-config';
import { RallyLook } from './visual-theme';

export const stuntGraphicQuality={
  normalFar:1550,reducedFar:1150,normalFogDensity:.00125,reducedFogDensity:.00185,
  fogColor:'#98c9e8',mistScale:.40,sunColor:'#fff5e0',sunIntensity:3.35,hemiSky:'#e2f2ff',
} as const;

// Only the new local course opts in; the original garage, trail and online course
// retain exactly their original display distances and morning atmosphere.
export const cityGraphicQuality={normalFar:650,reducedFar:460,normalFogDensity:graphicQuality.normalFogDensity,reducedFogDensity:graphicQuality.reducedFogDensity,fogColor:'#1b2940',mistScale:0,sunColor:'#b9cbff',sunIntensity:.40,hemiSky:'#99b2e8',hemiGround:'#45404e',hemiIntensity:.86} as const;
export function courseWeather(stunt:boolean|'city'|'valley'|'moon',reduced:boolean){
  if(stunt==='moon')return {far:reduced?1050:1280,fogDensity:0,fogColor:'#010206',mistScale:0,sunColor:'#fff7ed',sunIntensity:3.45,hemiSky:'#c2d0e7',hemiGround:'#66666b',hemiIntensity:.78};
  if(stunt==='valley')return {far:reduced?1050:1400,fogDensity:reduced?.0019:.00145,fogColor:'#d8a28a',mistScale:.65,sunColor:'#ffb76f',sunIntensity:3.1,hemiSky:'#e9c5a5',hemiGround:'#675448',hemiIntensity:1.55};
  if(stunt==='city')return {far:reduced?cityGraphicQuality.reducedFar:cityGraphicQuality.normalFar,fogDensity:reduced?cityGraphicQuality.reducedFogDensity:cityGraphicQuality.normalFogDensity,fogColor:cityGraphicQuality.fogColor,mistScale:cityGraphicQuality.mistScale,sunColor:cityGraphicQuality.sunColor,sunIntensity:cityGraphicQuality.sunIntensity,hemiSky:cityGraphicQuality.hemiSky,hemiGround:cityGraphicQuality.hemiGround,hemiIntensity:cityGraphicQuality.hemiIntensity};
  return {
    far:stunt?(reduced?stuntGraphicQuality.reducedFar:stuntGraphicQuality.normalFar):(reduced?graphicQuality.reducedFar:graphicQuality.normalFar),
    fogDensity:stunt?(reduced?stuntGraphicQuality.reducedFogDensity:stuntGraphicQuality.normalFogDensity):(reduced?graphicQuality.reducedFogDensity:graphicQuality.normalFogDensity),
    fogColor:stunt?stuntGraphicQuality.fogColor:RallyLook.sky,
    mistScale:stunt?stuntGraphicQuality.mistScale:1,
    sunColor:stunt?stuntGraphicQuality.sunColor:'#fff0cb',
    sunIntensity:stunt?stuntGraphicQuality.sunIntensity:3.2,
    hemiSky:stunt?stuntGraphicQuality.hemiSky:'#eaf6ff',hemiGround:'#63785c',hemiIntensity:1.8,
  };
}

