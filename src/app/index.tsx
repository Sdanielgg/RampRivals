import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useAuth } from '@/auth/auth-provider';
import type { CompetitionResult } from '@/auth/profile';
import { vehicles,defaultVehicleId,vehicleName,type VehicleId } from '@/game/vehicles';
import MenuGarage, { vehiclePreviews } from '@/components/menu-garage';
import { useGameSettings } from '@/hooks/use-game-settings';
import { MenuUI as ui } from '@/constants/game-ui';

const courses = {
  garage: { name: 'Condução livre', description: 'Explora a serra sem cronómetro.' },
  race: { name: 'Circuito', description: 'Testa o teu carro nas curvas da serra.' },
  trail: { name: 'Todo-o-terreno', description: 'Enfrenta rampas e terrenos difíceis.' },
  challenge: { name: 'Desafio da Serra', description: '30 checkpoints contra o relógio.' },
  city: { name: 'Cidade Néon', description: 'Corrida urbana noturna · 3 voltas · 6 saltos e cruzamentos.' },
  stunt: { name: 'Rota dos Cumes', description: '1,56 km por volta · 3 voltas · 6 saltos e 2 montes.' },
};
const subscribe = () => () => {};
const onDevice = () => true;
const onServer = () => false;
const panels = { car: 'Garagem', course: 'Percurso', lobby: 'Lobby online', settings: 'Definições', times: 'Os meus tempos' };

function Button({ title, onPress, primary, selected, disabled, detail }: {
  title: string; onPress: () => void; primary?: boolean; selected?: boolean; disabled?: boolean; detail?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [s.button, primary && s.primary, selected && s.selected, pressed && s.pressed, disabled && s.disabled]}>
      <View style={s.buttonCopy}>
        <Text style={[s.buttonText, primary && s.darkText]}>{title}</Text>
        {detail && <Text style={[s.detail, primary && s.darkText]}>{detail}</Text>}
      </View>
      <Text accessible={false} style={[s.arrow, primary && s.darkText]}>{selected ? '✓' : '›'}</Text>
    </Pressable>
  );
}

export default function MainMenu() {
  const auth=useAuth();
  const {settings,loaded,saved,updateSettings}=useGameSettings();
  const [car,setCar]=useState<VehicleId>(defaultVehicleId);
  const [course,setCourse]=useState<keyof typeof courses>('race');
  const [panel,setPanel]=useState<keyof typeof panels|null>(null);
  const [address,setAddress]=useState(process.env.EXPO_PUBLIC_MULTIPLAYER_URL || 'https://serrarunner.onrender.com');
  const [code,setCode]=useState('');
  const [balance,setBalance]=useState<number|null>(null);
  const [times,setTimes]=useState<CompetitionResult[]>([]);
  const [message,setMessage]=useState('');
  const authRef=useRef(auth);
  const user=auth.session?.user.id;
  // Auth actions are recreated by the provider. Refresh account data on focus or identity change.
  useFocusEffect(useCallback(()=>{ authRef.current=auth; },[auth]));
  useFocusEffect(useCallback(()=>{
    let active=true;
    setBalance(null);
    if (user) void authRef.current.balance().then(value => { if (active) setBalance(value); }).catch(() => {});
    return () => { active = false; };
  }, [user]));
  useFocusEffect(useCallback(() => {
    let active = true;
    setTimes([]);setMessage('');
    if(user && panel === 'times'){
      setMessage('A carregar tempos…');
      void authRef.current.results().then(rows=>{
        if(active){setTimes(rows.slice().sort((a,b)=>a.elapsed_ms-b.elapsed_ms));setMessage('');}
      }).catch(()=>{if(active)setMessage('Não foi possível carregar os tempos.');});
    }
    return ()=>{active=false;};
  },[user,panel]));
  const { width, height } = useWindowDimensions();
  const mounted = useSyncExternalStore(subscribe, onDevice, onServer);
  const portrait = mounted && width < height;
  const compact = mounted && height < 500;
  const spec = vehicles[car];
  const account = () => { setPanel(null); router.push('/account'); };
  const play = (online = false, join = false) => {
    setPanel(null);
    router.push({ pathname: '/play', params: online
      ? { mode: 'online', address: address.trim(), code: join ? code : '', car }
      : { car, course } });
  };

  return (
    <SafeAreaView style={s.root}>
      <View style={[s.header, compact && s.headerCompact]}>
        <View style={s.brand}>
          <View style={s.brandMark}><Text style={s.markText}>RR</Text></View>
          <Text style={s.brandText}>RAMP <Text style={s.accent}>RIVALS</Text></Text>
        </View>
        <View style={s.headerActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="A minha conta" onPress={account} style={s.profile}>
            <View style={s.profileDot} />
            <Text numberOfLines={1} style={s.profileText}>{auth.profile?.display_name ?? (user ? 'A minha conta' : 'Visitante')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Saldo e perfil" onPress={account} style={s.wallet}>
            <Text style={s.coin}>◈</Text><Text style={s.profileText}>{balance ?? '—'}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView style={s.scroll} contentContainerStyle={[s.menuContent, compact && s.compactContent]} showsVerticalScrollIndicator={false}>
        <View style={[s.stage, portrait && s.vertical]}>
          <View style={[s.controls, portrait && s.controlsPortrait, compact && s.controlsCompact]}>
            <View style={s.intro}>
              {!compact && <Text style={s.kicker}>SERRA / MENU PRINCIPAL</Text>}
              <Text accessibilityRole="header" style={[s.heading, compact && s.headingCompact]}>Escolhe a pista.</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Percurso: ${courses[course].name}`} onPress={() => setPanel('course')}
              style={({ pressed }) => [s.course, compact && s.courseCompact, pressed && s.pressed]}>
              <View style={s.buttonCopy}>
                <Text style={s.kicker}>PERCURSO SELECIONADO</Text>
                <Text style={s.courseName}>{courses[course].name}</Text>
                {!compact && <Text style={s.detail}>{courses[course].description}</Text>}
              </View>
              <Text accessible={false} style={s.arrow}>›</Text>
            </Pressable>
            <Button primary title="JOGAR" onPress={() => play()} />
            <View style={s.menuGrid}>
              <View style={s.menuCell}><Button title="Garagem" onPress={() => setPanel('car')} /></View>
              <View style={s.menuCell}><Button title="Lobby" onPress={() => setPanel('lobby')} /></View>
              <View style={s.menuCell}><Button title="Os meus tempos" onPress={() => setPanel('times')} /></View>
              <View style={s.menuCell}><Button title="Definições" onPress={() => setPanel('settings')} /></View>
            </View>
          </View>
          <View style={[s.preview, portrait && s.previewPortrait, compact && s.previewCompact]}>
            <Image accessible={false} source={require('../../assets/menu/mountains.png')} resizeMode="cover" style={StyleSheet.absoluteFill} />
            <View style={s.previewTint} />
            <View style={s.previewHead}>
              <Text style={s.previewLabel}>VEÍCULO ATIVO</Text>
              <Text style={s.previewTag}>{spec.category}</Text>
            </View>
            <View style={s.vehicleStage}>
              <View style={s.shadow} />
              <Image source={vehiclePreviews[car]} accessibilityLabel={spec.name} resizeMode="contain" style={s.carImage} />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Trocar veículo: ${spec.name}`} onPress={() => setPanel('car')}
              style={({ pressed }) => [s.vehicleFooter, pressed && s.pressed]}>
              <View style={s.buttonCopy}>
                <Text style={s.vehicleName}>{spec.name}</Text>
                <Text style={s.detail}>Trocar veículo</Text>
              </View>
              <View style={s.speed}><Text style={s.speedValue}>{Math.round(spec.high.forwardLimit * 3.6)}</Text><Text style={s.kicker}>KM/H</Text></View>
              <Text accessible={false} style={s.arrow}>›</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {panel === 'car' && <MenuGarage car={car} balance={balance} onChange={setCar} onClose={() => setPanel(null)} />}
      <Modal visible={panel !== null && panel !== 'car'} transparent animationType="fade" supportedOrientations={['portrait', 'landscape']} onRequestClose={() => setPanel(null)}>
        <SafeAreaView style={s.backdrop}>
          <View style={s.sheet}>
            <View style={s.sheetHead}>
              <View style={s.buttonCopy}>
                <Text style={s.kicker}>RAMP RIVALS</Text>
                <Text accessibilityRole="header" style={s.sheetTitle}>{panel && panels[panel]}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={() => setPanel(null)} style={s.close}>
                <Text style={s.closeText}>Fechar ×</Text>
              </Pressable>
            </View>
            <ScrollView style={s.sheetScroll} contentContainerStyle={s.options} keyboardShouldPersistTaps="handled">
              {panel === 'course' && (Object.keys(courses) as (keyof typeof courses)[]).map(k =>
                <Button key={k} selected={k === course} title={courses[k].name} detail={courses[k].description} onPress={() => { setCourse(k); setPanel(null); }} />
              )}
              {panel === 'settings' && <>
                {([['sound', 'Som'], ['vibration', 'Vibração'], ['reducedGraphics', 'Gráficos reduzidos']] as const).map(([k, label]) =>
                  <Button key={k} disabled={!loaded} selected={settings[k]} title={label} detail={settings[k] ? 'Ativado' : 'Desativado'} onPress={() => void updateSettings({ [k]: !settings[k] })} />
                )}
                {!saved && <Text style={s.notice}>Não foi possível guardar as definições.</Text>}
              </>}
              {panel === 'times' && (user ? <>
                <Text style={s.detail}>Resultados pessoais recentes, por ordem de tempo.</Text>
                {times.map((r, i) => <View key={r.id} style={s.result}>
                  <Text style={s.rank}>{String(i + 1).padStart(2, '0')}</Text>
                  <View style={s.buttonCopy}><Text style={s.buttonText}>{vehicleName(r.vehicle_id)}</Text><Text style={s.detail}>{r.course_id}</Text></View>
                  <Text style={s.time}>{(r.elapsed_ms / 1000).toFixed(2)} s</Text>
                </View>)}
                {!times.length && <Text style={s.notice}>{message || 'Ainda não terminaste uma corrida online.'}</Text>}
              </> : <>
                <Text style={s.detail}>Inicia sessão para consultar os teus resultados das corridas online.</Text>
                <Button primary title="Entrar para ver os meus tempos" onPress={account} />
              </>)}
              {panel === 'lobby' && (auth.session && auth.profile ? <>
                <Text style={s.detail}>Cria uma sala para 2–4 jogadores ou entra com um código de convite.</Text>
                <Text style={s.kicker}>SERVIDOR</Text>
                <TextInput style={s.input} accessibilityLabel="Endereço do servidor" value={address} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
                <Button primary disabled={!address.trim()} title="Criar sala" onPress={() => play(true)} />
                <Text style={s.kicker}>CÓDIGO DE CONVITE</Text>
                <TextInput accessibilityLabel="Código de convite" style={s.input} value={code} onChangeText={v => setCode(v.toUpperCase().replace(/[^A-F0-9]/g, ''))} maxLength={8} placeholder="8 caracteres" placeholderTextColor={ui.muted} autoCapitalize="characters" autoCorrect={false} />
                <Button disabled={!address.trim() || code.length !== 8} title="Entrar na sala" onPress={() => play(true, true)} />
              </> : <>
                <Text style={s.detail}>Compete com amigos, guarda tempos e ganha moedas. Inicia sessão para jogar online.</Text>
                <Button primary title="Entrar / Registar" onPress={account} />
              </>)}
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ui.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: '4%', paddingVertical: 16, borderBottomWidth: 1, borderColor: ui.border, gap: 12 },
  headerCompact: { paddingVertical: 6 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  brandMark: { backgroundColor: ui.accent, width: 40, height: 34, justifyContent: 'center', alignItems: 'center', transform: [{ skewX: '-8deg' }] },
  markText: { color: ui.ink, fontWeight: '900', fontSize: 20, fontStyle: 'italic' },
  brandText: { color: ui.text, fontSize: 20, fontWeight: '900', fontStyle: 'italic', flexShrink: 1 },
  accent: { color: ui.accent },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '51%' },
  profile: { minHeight: 44, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: ui.border, backgroundColor: ui.surface },
  profileDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: ui.accent },
  profileText: { color: ui.text, fontWeight: '700', fontSize: 13, flexShrink: 1 },
  wallet: { minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: ui.raised },
  coin: { color: ui.accent, fontSize: 18 },
  scroll: { flex: 1 },
  menuContent: { flexGrow: 1, paddingHorizontal: '4%', paddingVertical: 24 },
  compactContent: { paddingVertical: 8 },
  stage: { flex: 1, flexDirection: 'row', gap: 18, maxWidth: 1440, width: '100%', alignSelf: 'center' },
  vertical: { flexDirection: 'column', flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  controls: { flex: 0.9, minWidth: 0, justifyContent: 'center', gap: 12 },
  controlsPortrait: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  controlsCompact: { gap: 7 },
  intro: { gap: 6 },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, color: ui.accent },
  heading: { color: ui.text, fontWeight: '900', fontSize: 36, lineHeight: 40 },
  headingCompact: { fontSize: 24, lineHeight: 29 },
  button: { minHeight: 46, justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: ui.raised, borderWidth: 1, borderColor: ui.border, borderRadius: 3 },
  buttonCopy: { flex: 1, minWidth: 0, gap: 3 },
  buttonText: { color: ui.text, fontSize: 13, fontWeight: '800' },
  detail: { color: ui.muted, fontSize: 12, lineHeight: 17 },
  arrow: { color: ui.accent, fontSize: 22, fontWeight: '900' },
  primary: { backgroundColor: ui.accent, borderColor: ui.accent, minHeight: 50, borderLeftWidth: 5, borderLeftColor: '#c69a05' },
  darkText: { color: ui.ink, fontSize: 16 },
  selected: { borderColor: ui.accent, borderLeftWidth: 4 },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.48 },
  course: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, backgroundColor: ui.surface, borderLeftWidth: 4, borderColor: ui.accent, borderRadius: 3 },
  courseCompact: { padding: 8 },
  courseName: { color: ui.text, fontSize: 22, fontWeight: '900' },
  menuGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  menuCell: { flexBasis: '47%', flexGrow: 1, minWidth: 0 },
  preview: { flex: 1.4, minHeight: 350, overflow: 'hidden', borderWidth: 1, borderColor: ui.border, backgroundColor: '#cbd0cc', borderRadius: 4 },
  previewPortrait: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: 290, minHeight: 0 },
  previewCompact: { minHeight: 240 },
  previewTint: { ...StyleSheet.absoluteFill, backgroundColor: '#63755e26' },
  previewHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, gap: 6 },
  previewLabel: { color: '#202125', fontSize: 11, letterSpacing: 1.5, fontWeight: '900' },
  previewTag: { color: ui.text, backgroundColor: ui.background, paddingHorizontal: 10, paddingVertical: 6, fontSize: 11, fontWeight: '800' },
  vehicleStage: { flex: 1, minHeight: 120, justifyContent: 'flex-end', alignItems: 'center' },
  shadow: { width: '54%', height: '5%', marginBottom: 8, backgroundColor: '#0000001f', borderRadius: 90 },
  carImage: { position: 'absolute', width: '100%', height: '100%' },
  vehicleFooter: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 12, backgroundColor: ui.surface, borderTopWidth: 3, borderTopColor: ui.accent },
  vehicleName: { color: ui.text, fontSize: 22, fontWeight: '900' },
  speed: { alignItems: 'flex-end' },
  speedValue: { color: ui.text, fontWeight: '900', fontSize: 23, fontVariant: ['tabular-nums'] },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: ui.overlay, padding: 12 },
  sheet: { maxHeight: '96%', width: '100%', maxWidth: 540, backgroundColor: ui.background, padding: 16, borderTopWidth: 4, borderColor: ui.accent, borderRadius: 4 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: ui.border },
  sheetTitle: { color: ui.text, fontSize: 24, fontWeight: '900' },
  close: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: ui.raised, borderWidth: 1, borderColor: ui.border },
  closeText: { color: ui.text, fontWeight: '700', fontSize: 13 },
  sheetScroll: { flexShrink: 1 },
  options: { paddingTop: 12, paddingBottom: 4, gap: 10 },
  input: { borderWidth: 1, borderColor: ui.border, backgroundColor: ui.surface, minHeight: 44, padding: 10, color: ui.text, borderRadius: 3 },
  notice: { color: ui.accent, fontSize: 13, lineHeight: 20 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: ui.surface, borderBottomWidth: 1, borderColor: ui.border },
  rank: { color: ui.accent, fontSize: 18, fontWeight: '900' },
  time: { color: ui.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
