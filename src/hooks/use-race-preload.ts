import { useCallback,useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { selectRacePreload,type RaceSelection } from '@/game/race-preload';
import type { PlayableCourseId } from '@/game/playable-courses';
import type { VehicleId } from '@/game/vehicles';

/** Preload only while this menu is focused and the app is in the foreground.
 * The manager retains a handed-off selection when navigation unmounts it. */
export function useRacePreload(course:PlayableCourseId,car:VehicleId,enabled=true,reuseCourse=false,warmModule=false){
  const [hint,setHint]=useState('');
  useFocusEffect(useCallback(()=>{
    if(!enabled){setHint('');return;}
    let stop:(()=>void)|undefined,moduleTimer:ReturnType<typeof setTimeout>|undefined;
    const selection:RaceSelection={course,car,reuseCourse};
    function suspend(){stop?.();stop=undefined;if(moduleTimer)clearTimeout(moduleTimer);moduleTimer=undefined;}
    function resume(){
      if(stop)return;
      stop=selectRacePreload(selection,(state,stage)=>{
        setHint(state==='ready'?'Recursos pré-carregados':state==='loading'?(stage??'A pré-carregar recursos'):'');
      });
      // Metro/web can load the lazy race module while the menu stays visible.
      // Never mount a hidden GLView or start a race here.
      if(warmModule)moduleTimer=setTimeout(()=>{void import('@/components/driving-scene').catch(()=>{});},250);
    }
    if(AppState.currentState!=='background'&&AppState.currentState!=='inactive')resume();
    const subscription=AppState.addEventListener('change',state=>{
      if(state==='active')resume();else{suspend();setHint('');}
    });
    return ()=>{subscription.remove();suspend();};
  },[course,car,enabled,reuseCourse,warmModule]));
  return enabled?hint:'';
}
