import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Animated, Image, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MenuUI as ui } from '@/constants/game-ui';
import { vehicleList, sharedVehiclePhysics, groundClearance, type VehicleId } from '@/game/vehicles';

export const vehiclePreviews = {
  crawler: require('../../assets/menu/crawler.png'),
  rally: require('../../assets/menu/rally.png'),
  cart: require('../../assets/menu/cart.png'),
  steam: require('../../assets/menu/steam.png'),
  ambulance: require('../../assets/menu/ambulance.png'),
  roadster: require('../../assets/menu/roadster.png'),
  tram: require('../../assets/menu/tram.png'),
  wagon: require('../../assets/menu/wagon.png'),
  bike: require('../../assets/menu/bike.png'),
  boat: require('../../assets/menu/boat.png'),
  formula: require('../../assets/menu/formula.png'),
  suv: require('../../assets/menu/suv.png'),
  spy: require('../../assets/menu/spy.png'),
  truck: require('../../assets/menu/truck.png'),
  police: require('../../assets/menu/police.png'),
};

export default function MenuGarage({ car, balance, onChange, onClose }: {
  car: VehicleId; balance: number | null; onChange: (car: VehicleId) => void; onClose: () => void;
}) {
  const [width, setWidth] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  const [moving, setMoving] = useState(false);
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const portrait = screenWidth < screenHeight;
  const compact = screenWidth < 700;
  const index = vehicleList.findIndex(vehicle => vehicle.id === car);
  const vehicleAt = (step: number) => vehicleList[(index + step + vehicleList.length) % vehicleList.length];

  useLayoutEffect(() => {
    offset.stopAnimation();
    offset.setValue(0);
  }, [car, width, offset]);
  useEffect(() => () => offset.stopAnimation(), [offset]);

  const settle = useCallback((step: number) => {
    if (moving || !width) return;
    setMoving(true);
    Animated.timing(offset, { toValue: -step * width, duration: 180, useNativeDriver: false }).start(({ finished }) => {
      if (finished && step) onChange(vehicleList[(index + step + vehicleList.length) % vehicleList.length].id);
      setMoving(false);
    });
  }, [moving, width, offset, index, onChange]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !moving && Math.abs(g.dx) > 5 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_, g) => offset.setValue(Math.max(-width, Math.min(width, g.dx))),
    onPanResponderRelease: (_, g) => {
      const swipe = Math.abs(g.dx) >= Math.min(64, width * 0.16) || (Math.abs(g.dx) > 15 && Math.abs(g.vx) > 0.55);
      settle(swipe ? -Math.sign(g.dx) : 0);
    },
    onPanResponderTerminate: () => settle(0),
  }), [moving, width, offset, settle]);

  return <Modal visible animationType="fade" supportedOrientations={['portrait', 'landscape']} onRequestClose={onClose}>
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>RAMP RIVALS / VEÍCULOS</Text><Text accessibilityRole="header" style={styles.title}>Garagem</Text>
          <Text style={styles.wallet}>Saldo: {balance ?? '—'} moedas</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.done}><Text style={styles.doneText}>Concluir</Text></Pressable>
      </View>
      <View style={[styles.content, portrait && styles.contentPortrait]}>
        <View style={[styles.vehicleArea, portrait && styles.vehicleAreaPortrait]} onLayout={e => setWidth(e.nativeEvent.layout.width)} {...pan.panHandlers}>
          <View style={styles.stage}>
            <Image accessible={false} source={require('../../assets/menu/mountains.png')} resizeMode="cover" style={styles.background}/>
            {width > 0 && [-1, 0, 1].map(step => <Animated.View key={step} pointerEvents="none"
              style={[StyleSheet.absoluteFill, { left: step * width, right: undefined, width, transform: [{ translateX: offset }] }]}>
              <Image accessible={false} source={vehiclePreviews[vehicleAt(step).id]} resizeMode="contain" style={styles.vehicleImage}/>
            </Animated.View>)}
          </View>
          <View style={styles.footer}>
            <Pressable accessibilityRole="button" accessibilityLabel="Carro anterior" onPress={() => settle(-1)} style={styles.arrow}><Text style={styles.glyph}>‹</Text></Pressable>
            <View style={styles.caption}>
              <Text accessibilityLiveRegion="polite" style={styles.name}>{vehicleAt(0).name}</Text>
              <Text style={styles.swipeHint}>{vehicleAt(0).category} · apenas visual</Text><Text style={styles.swipeHint}>Arrasta para mudar · {index + 1}/{vehicleList.length}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Carro seguinte" onPress={() => settle(1)} style={styles.arrow}><Text style={styles.glyph}>›</Text></Pressable>
          </View>
        </View>
        <ScrollView
          style={[styles.upgrades, portrait && styles.upgradesPortrait]}
          contentContainerStyle={[styles.catalog, compact && styles.catalogCompact]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.upgradesHeader}>
            <Text accessibilityRole="header" style={styles.upgradesTitle}>DESEMPENHO</Text>
            <Text style={styles.sectionHint}>Igual para todos</Text>
          </View>
          {[
            ['Peso', sharedVehiclePhysics.mass+' kg'],
            ['Limite de velocidade', Math.round(sharedVehiclePhysics.high.forwardLimit*3.6)+' km/h'],
            ['Altura ao solo', '~ '+Math.round(groundClearance()*100)+' cm'],
            ['Suspensão', Math.round(sharedVehiclePhysics.suspensionTravel*100)+' cm de curso'],
          ].map(([label,value])=><View key={label} style={styles.upgrade}><Text style={styles.upgradeName}>{label}</Text><Text style={styles.effect}>{value}</Text></View>)}
          <Text style={styles.help}>{vehicleAt(0).benefit}</Text>
          <Text style={styles.help}>A escolha do veículo é apenas visual. O saldo fica guardado para personalizações futuras.</Text>
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  catalog: { gap: 10, paddingHorizontal: 4, paddingBottom: 16 },
  catalogCompact: { gap: 8 },
  help: { color: ui.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 4 },
  upgrade: { backgroundColor: ui.raised, borderLeftWidth: 4, borderColor: ui.accent, padding: 12, gap: 7, borderRadius: 3 },
  upgradeHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  upgradeName: { color: ui.text, fontSize: 17, fontWeight: '800' },
  levelText: { color: ui.muted, fontSize: 12, fontWeight: '900' },
  levelBar: { height: 10, flexDirection: 'row', gap: 6 },
  levelSegment: { flex: 1, height: '100%', borderRadius: 5, backgroundColor: ui.accent, borderWidth: 1, borderColor: '#c99800' },
  levelSegmentEmpty: { backgroundColor: ui.surface, borderColor: ui.border },
  nextLevelRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  nextLevelCopy: { flex: 1 },
  nextLevelLabel: { color: ui.muted, fontSize: 9, lineHeight: 12, fontWeight: '900', letterSpacing: 0.8 },
  effect: { flex: 1, color: ui.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
  price: { color: ui.ink, fontWeight: '900', fontSize: 12, backgroundColor: ui.accent, borderRadius: 6, paddingHorizontal: 9, paddingVertical: 7 },
  root: { flex: 1, backgroundColor: ui.background },
  background: { position: 'absolute', width: '100%', height: '100%' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 8 },
  eyebrow: { color: ui.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 }, title: { color: ui.text, fontWeight: '900', fontSize: 26 },
  wallet: { color: ui.muted, fontSize: 12, fontWeight: '700', marginTop: 2 },
  done: { minHeight: 46, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: ui.accent, borderRadius: 6 },
  doneText: { color: ui.ink, fontWeight: '800' },
  content: { flex: 1, flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingBottom: 10 },
  contentPortrait: { flexDirection: 'column', gap: 8 },
  vehicleArea: { flex: 1.15, minWidth: 0 },
  vehicleAreaPortrait: { flex: 0.9, minHeight: 180 },
  stage: { flex: 1, minHeight: 100, borderRadius: 4, overflow: 'hidden', ...{ touchAction: 'none' } },
  vehicleImage: { width: '100%', height: '100%', resizeMode: 'contain' },
  upgrades: { flex: 0.85, maxWidth: 420, backgroundColor: ui.surface, borderRadius: 4, padding: 12 },
  upgradesPortrait: { flex: 1.1, maxWidth: '100%', width: '100%' },
  upgradesHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingBottom: 2 },
  upgradesTitle: { color: ui.text, fontSize: 20, fontWeight: '900' },
  sectionHint: { color: ui.muted, fontSize: 11, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 8 },
  caption: { alignItems: 'center', flexShrink: 1 },
  name: { color: ui.text, fontSize: 24, fontWeight: '900', textAlign: 'center' },
  swipeHint: { color: ui.muted, fontSize: 11, textAlign: 'center', marginTop: 2 },
  arrow: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: ui.raised, borderRadius: 6 },
  glyph: { color: ui.accent, fontSize: 30, fontWeight: '800' },
});
