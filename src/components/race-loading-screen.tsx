import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions, type DimensionValue } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MenuUI as ui } from '@/constants/game-ui';

// Replace only this image when the final artwork arrives.
const loadingImage=require('../../assets/menu/loading-placeholder.png');
type Props={courseName?:string;stage:string;progress:number;error?:string;onCancel?:()=>void;cancelLabel?:string};

export default function RaceLoadingScreen({courseName='Ramp Rivals',stage,progress,error,onCancel,cancelLabel='Voltar ao menu'}:Props){
  const {width,height}=useWindowDimensions(),insets=useSafeAreaInsets();
  const availableHeight=height-insets.top-insets.bottom;
  const compact=availableHeight<500,padding=compact?12:24;
  const imageWidth=Math.max(120,Math.min(900,width-insets.left-insets.right-padding*2,Math.max(80,availableHeight-(compact?150:190))*16/9));
  const percent=Math.max(0,Math.min(100,Math.round(Number.isFinite(progress)?progress:0)));
  const fillWidth:DimensionValue=`${percent}%`;
  return <SafeAreaView style={[styles.root,{paddingHorizontal:padding,paddingVertical:compact?6:16}]} accessibilityViewIsModal>
    <View style={[styles.panel,{width:imageWidth,gap:compact?7:12}]}>
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.mark}><Text style={styles.markText}>RR</Text></View>
          <Text style={styles.wordmark}>RAMP <Text style={styles.accent}>RIVALS</Text></Text>
        </View>
        <Text style={styles.kicker}>{error?'ERRO':'A CARREGAR'}</Text>
      </View>
      <View testID="race-loading-artwork" style={[styles.artwork,{height:Math.round(imageWidth*9/16)}]}>
        <Image source={loadingImage} resizeMode="cover" accessible={false} style={styles.image}/>
        <View pointerEvents="none" style={styles.artworkEdge}/>
        <View pointerEvents="none" style={styles.courseTag}><Text numberOfLines={1} style={styles.courseText}>{courseName.toUpperCase()}</Text></View>
      </View>
      <View style={styles.footer}>
        <View style={styles.progressHeader}>
          <Text accessibilityLiveRegion="polite" numberOfLines={error?4:2} style={[styles.stage,error&&styles.error]}>{error||stage}</Text>
          {!error&&<Text style={styles.percent}>{percent}<Text style={styles.percentSign}>%</Text></Text>}
        </View>
        {!error&&<View accessibilityRole="progressbar" accessibilityLabel="Progresso do carregamento" accessibilityValue={{min:0,max:100,now:percent}} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} style={styles.track}>
          <View style={[styles.fill,{width:fillWidth}]} />
          <View pointerEvents="none" style={styles.ticks}>
            {[1,2,3,4,5,6,7,8,9].map(n=><View key={n} style={[styles.tick,{left:`${n*10}%`}]}/>)}
          </View>
        </View>}
        {!!onCancel&&<Pressable accessibilityRole="button" onPress={onCancel} style={({pressed})=>[styles.cancel,pressed&&styles.pressed]}>
          <Text style={styles.cancelText}>{cancelLabel}</Text>
        </Pressable>}
      </View>
    </View>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:ui.background,alignItems:'center',justifyContent:'center'},
  panel:{maxWidth:'100%'},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  brand:{flexDirection:'row',alignItems:'center',gap:8},
  mark:{width:34,height:25,backgroundColor:ui.accent,alignItems:'center',justifyContent:'center',transform:[{skewX:'-8deg'}]},
  markText:{fontSize:15,fontWeight:'900',color:ui.ink,fontStyle:'italic'},
  wordmark:{color:ui.text,fontWeight:'900',fontStyle:'italic',fontSize:17,letterSpacing:.45},
  accent:{color:ui.accent},
  kicker:{color:ui.muted,fontSize:10,letterSpacing:1.6,fontWeight:'800'},
  artwork:{backgroundColor:ui.surface,borderWidth:1,borderColor:ui.border,overflow:'hidden'},
  image:{width:'100%',height:'100%'},
  artworkEdge:{position:'absolute',top:0,left:0,right:0,height:3,backgroundColor:ui.accent},
  courseTag:{position:'absolute',left:0,bottom:0,maxWidth:'90%',backgroundColor:ui.ink,paddingHorizontal:12,paddingVertical:6,borderLeftWidth:3,borderColor:ui.accent},
  courseText:{color:ui.text,fontWeight:'800',fontSize:11,letterSpacing:1.3},
  footer:{gap:6},
  progressHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  stage:{flex:1,color:ui.muted,fontSize:13,fontWeight:'600'},
  percent:{fontSize:23,fontWeight:'900',color:ui.accent,fontVariant:['tabular-nums']},
  percentSign:{fontSize:13,fontWeight:'800'},
  track:{height:14,backgroundColor:ui.raised,borderColor:ui.border,borderWidth:1,overflow:'hidden'},
  fill:{height:'100%',backgroundColor:ui.accent},
  ticks:{position:'absolute',top:0,right:0,bottom:0,left:0},
  tick:{position:'absolute',width:1,top:0,bottom:0,backgroundColor:'#14171955'},
  cancel:{alignSelf:'flex-end',minHeight:36,justifyContent:'center',paddingHorizontal:10},
  pressed:{opacity:.7},
  cancelText:{color:ui.muted,fontWeight:'700',fontSize:12},
  error:{color:ui.text,lineHeight:20},
});