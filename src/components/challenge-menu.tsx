import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import RaceLoadingScreen from './race-loading-screen';
import { playableCourses } from '@/game/playable-courses';
import { MenuUI as ui } from '@/constants/game-ui';
import { formatRaceTime } from '@/game/challenge-run';
import type { PlayableCourseId } from '@/game/playable-courses';
import { cityCourse,cityLength,cityGates } from '@/game/city-course';
import { valleyCourse,valleyLength,valleyGates } from '@/game/valley-course';
import { moonCourse,moonLength,moonGates } from '@/game/moon-course';
import { stuntCourse, stuntLength, stuntGates } from '@/game/stunt-course';
import { vehicleList, vehicles, type VehicleId } from '@/game/vehicles';
import { vehiclePreviews } from './menu-garage';

type Props = {
  visible: boolean; loading?:boolean; loadingStage?:string; loadingProgress?:number; preloadHint?:string; courseId?: PlayableCourseId; selected: VehicleId; bestByVehicle: Partial<Record<VehicleId, number>>;
  onSelect: (id: VehicleId) => void; onStart: (id: VehicleId) => void; onClose: () => void;
};
export default function ChallengeMenu({ visible, loading=false, loadingStage, loadingProgress=0, preloadHint, courseId = 'stunt', selected, bestByVehicle, onSelect, onStart, onClose }: Props) {
  return <Modal visible={visible} transparent animationType="fade" supportedOrientations={['landscape', 'portrait']} onRequestClose={onClose}>
    {loading?<RaceLoadingScreen courseName={playableCourses[courseId].name} stage={loadingStage??'A carregar a pista'} progress={loadingProgress} onCancel={onClose} cancelLabel="Cancelar"/>:<SafeAreaView style={styles.backdrop}><View style={styles.panel}>
      <View style={styles.header}><View style={styles.heading}>
        <Text style={styles.eyebrow}>{courseId==='moon'?'CIRCUITO LUNAR / A SOLO':courseId==='valley'?'VALE DOURADO / A SOLO':courseId === 'city' ? 'CIDADE NÉON / A SOLO' : 'ROTA DOS CUMES / A SOLO'}</Text><Text accessibilityRole="header" style={styles.title}>Escolhe o teu carro.</Text>
        <Text style={styles.description}>{courseId==='moon'? `${(moonLength/1000).toFixed(2)} km · ${moonCourse.laps} voltas · ${moonGates.length} checkpoints por volta`:courseId==='valley'? `${(valleyLength/1000).toFixed(2)} km · ${valleyCourse.laps} voltas · ${valleyGates.length} checkpoints por volta`:courseId === 'city' ? `${(cityLength/1000).toFixed(2)} km · ${cityCourse.laps} voltas · ${cityGates.length} checkpoints por volta` : `${(stuntLength/1000).toFixed(2)} km · ${stuntCourse.laps} voltas · ${stuntGates.length} checkpoints por volta`}</Text>
      </View><Pressable accessibilityRole="button" onPress={onClose} style={styles.close}><Text style={styles.text}>Fechar</Text></Pressable></View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.description}>{courseId==='moon'?'Segue as marcas no regolito, evita os grandes rochedos e aproveita a gravidade reduzida para flips.':courseId==='valley'?'Estradas de encosta, ponte aberta sobre o rio e curvas ao pôr do sol. Mantém velocidade na rampa da ponte para alcançar a outra margem.':courseId === 'city' ? 'Corrida pelas avenidas da cidade, com seis rampas, passadeiras, curvas e letreiros néon. Usa Q/E para rodar no ar.' : 'Seis rampas, dois montes e retas largas por volta. Acelera para os saltos e usa Q/E ou os botões de flip para rodares no ar.'}</Text>
        <View style={styles.grid}>
          {vehicleList.map(spec => <Pressable key={spec.id} accessibilityRole="radio" accessibilityLabel={`Escolher ${spec.name}`} accessibilityState={{ checked: selected === spec.id }} onPress={() => onSelect(spec.id)} style={({ pressed }) => [styles.car, selected === spec.id && styles.selected, pressed && styles.pressed]}>
            <View style={styles.row}><View style={[styles.swatch, { backgroundColor: spec.color }]} /><Text style={styles.category}>{spec.category}</Text><Text style={styles.indicator}>{selected === spec.id ? '●' : '○'}</Text></View>
            <Image accessible={false} source={vehiclePreviews[spec.id]} resizeMode="contain" style={styles.thumbnail} />
            <Text style={styles.name}>{spec.name}</Text>
            <Text style={styles.description}>{spec.category} · desempenho igual</Text>
            <Text style={styles.best}>{bestByVehicle[spec.id] === undefined ? 'Ainda sem tempo nesta sessão' : `Melhor: ${formatRaceTime(bestByVehicle[spec.id]!)}`}</Text>
          </Pressable>)}
        </View>
        <Text style={styles.description}>Se capotares, renasces no último checkpoint sem penalização de tempo e com 3 s em modo fantasma.</Text>
      </ScrollView>
      {!loading&&!!preloadHint&&<Text style={styles.description} accessibilityLiveRegion="polite">{preloadHint}</Text>}
      <Pressable accessibilityRole="button" disabled={loading} onPress={() => onStart(selected)} style={({ pressed }) => [styles.start, pressed && styles.pressed]}><Text style={styles.startText}>{loading?(loadingStage??'A carregar a pista'):`Iniciar com ${vehicles[selected].name}`}</Text></Pressable>
    </View></SafeAreaView>}
  </Modal>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#080b0de6', justifyContent: 'center', alignItems: 'center', padding: 16 },
  panel: { width: '100%', maxWidth: 700, maxHeight: '100%', padding: 20, gap: 14, backgroundColor: ui.background, borderWidth: 1, borderColor: ui.border, borderRadius: 12 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heading: { flex: 1, gap: 6 },
  eyebrow: { color: ui.muted, fontSize: 9, letterSpacing: 1.5 },
  title: { color: ui.text, fontSize: 25, fontWeight: '500' },
  close: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: ui.raised, borderRadius: 6 },
  text: { color: ui.text, fontSize: 12 },
  scroll: { flexShrink: 1 },
  content: { gap: 14, paddingBottom: 4 },
  description: { color: ui.muted, fontSize: 12, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  car: { flexGrow: 1, flexShrink: 1, flexBasis: 260, maxWidth: '100%', borderWidth: 1, borderColor: ui.border, borderRadius: 8, padding: 14, backgroundColor: ui.surface, gap: 8 },
  selected: { borderColor: ui.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 9, height: 9, borderRadius: 2 },
  category: { color: ui.muted, fontSize: 10, flex: 1 },
  indicator: { color: ui.accent, fontSize: 16 },
  thumbnail: { width: '100%', height: 100 }, name: { color: ui.text, fontSize: 20, fontWeight: '800' },
  best: { color: ui.accent, fontSize: 11, fontVariant: ['tabular-nums'] },
  start: { minHeight: 44, padding: 12, borderRadius: 6, backgroundColor: ui.accent, alignItems: 'center', justifyContent: 'center' },
  startText: { color: ui.ink, fontSize: 13, fontWeight: '600' },
  pressed: { opacity: .75 },
});
