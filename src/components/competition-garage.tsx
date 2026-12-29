import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MenuUI as ui } from '@/constants/game-ui';
import type { GarageSnapshot, UpgradeKind } from '@/game/upgrades';
import { vehicles } from '@/game/vehicles';

export type PurchaseAction = { operationId: string; kind: UpgradeKind } | { type: 'reload' };
export default function CompetitionGarage({ state, disabled, onPurchase }: { state?: GarageSnapshot; disabled: boolean; onPurchase: (action: PurchaseAction) => void }) {
  const waiting=!state||state.status==='loading';
  return <View style={styles.panel}>
    <Text style={styles.heading}>Garagem da competição</Text>
    <Text style={styles.text}>Saldo da conta: {state?.balance ?? '-'} moedas · {state ? vehicles[state.vehicleId].name : 'A carregar.'}</Text>
    <Text style={styles.muted}>Todos os carros têm o mesmo desempenho. As moedas e as compras anteriores ficam guardadas; as melhorias de desempenho estão suspensas.</Text>
    {state?.message ? <Text accessibilityLiveRegion="polite" style={styles.accent}>{state.message}</Text> : null}
    {waiting && <Text style={styles.muted}>A carregar garagem.</Text>}
    {state&&!waiting&&<Pressable accessibilityRole="button" disabled={disabled} onPress={()=>onPurchase({type:'reload'})} style={[styles.button,disabled&&styles.disabled]}><Text style={styles.text}>Atualizar saldo</Text></Pressable>}
  </View>;
}
const styles=StyleSheet.create({panel:{gap:10,paddingVertical:12,borderTopWidth:1,borderColor:ui.border},heading:{color:ui.text,fontSize:17,fontWeight:'600'},text:{color:ui.text,fontSize:13,lineHeight:19},muted:{color:ui.muted,fontSize:12,lineHeight:18},accent:{color:ui.accent,fontSize:13},button:{minHeight:44,padding:12,backgroundColor:ui.raised,borderRadius:6,borderWidth:1,borderColor:ui.border,justifyContent:'center'},disabled:{opacity:.45}});
