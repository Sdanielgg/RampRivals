import { graphicQuality } from './interface-config';
import { RallyLook } from './visual-theme';

export const stuntGraphicQuality={
  normalFar:1550,reducedFar:1150,normalFogDensity:.00125,reducedFogDensity:.00185,
  fogColor:'#98c9e8',mistScale:.40,sunColor:'#fff5e0',sunIntensity:3.35,hemiSky:'#e2f2ff',
} as const;

// Only the new local course opts in; the original garage, trail and online course
// retain exactly their original display distances and morning atmosphere.
export function courseWeather(stunt:boolean,reduced:boolean){
  return {
    far:stunt?(reduced?stuntGraphicQuality.reducedFar:stuntGraphicQuality.normalFar):(reduced?graphicQuality.reducedFar:graphicQuality.normalFar),
    fogDensity:stunt?(reduced?stuntGraphicQuality.reducedFogDensity:stuntGraphicQuality.normalFogDensity):(reduced?graphicQuality.reducedFogDensity:graphicQuality.normalFogDensity),
    fogColor:stunt?stuntGraphicQuality.fogColor:RallyLook.sky,
    mistScale:stunt?stuntGraphicQuality.mistScale:1,
    sunColor:stunt?stuntGraphicQuality.sunColor:'#fff0cb',
    sunIntensity:stunt?stuntGraphicQuality.sunIntensity:3.2,
    hemiSky:stunt?stuntGraphicQuality.hemiSky:'#eaf6ff',
  };
}

