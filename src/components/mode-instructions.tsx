import { StyleSheet, Text, View } from 'react-native';
import { MenuUI as ui } from '@/constants/game-ui';

const instructions = [
  ['Rota dos Cumes', 'Completa três voltas com nove checkpoints por volta. Renascer devolve-te ao último checkpoint sem acrescentar tempo. Usa Q/E ou os botões de flip para rodar no ar.'],
  ['Cidade Néon', 'Três voltas entre prédios iluminados, cruzamentos, curvas e seis rampas. Segue os checkpoints azuis; usa Q/E para flips.'],
  ['Vale Dourado', 'Três voltas entre encostas outonais e o rio. Acelera na ponte aberta para saltar os 24 m de vão. O regresso faz-se pela ponte contínua.'],
  ['Circuito Lunar', 'Três voltas entre crateras e rochas sólidas. Segue as marcas no pó lunar. A gravidade reduzida permite saltos mais compridos e flips.'],
  ['Competição', 'Entra com a tua conta. Na sala, escolhe carro e marca Pronto. O anfitrião inicia com 2–4 jogadores, todos prontos. Cada vitória vale 1 ponto; o objetivo normal é 15.'],
  ['Saltos e garagem', 'Só no ar: Rodar atrás / Rodar frente ou Q/E. Voltas completas de 360° ficam pendentes até uma aterragem estável; queda ou recuperação anulam o prémio. Moedas e combustível são individuais por ronda. Acelerar consome combustível; recuperar não reabastece. O desempenho dos carros é igual; as melhorias de desempenho estão suspensas.'],
] as const;
export default function ModeInstructions() {
  return <View style={styles.container}>{instructions.map(([title, text]) => <View key={title} style={styles.item}>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text><Text style={styles.text}>{text}</Text>
  </View>)}<Text style={styles.text}>Câmara 1 e 2 seguem o carro. Na câmara livre, arrasta fora dos painéis e zonas dos polegares. Podes manter os pedais premidos com outros dedos.</Text></View>;
}
const styles = StyleSheet.create({ container: { gap: 12 }, item: { gap: 4 }, title: { color: ui.accent, fontWeight: '700', fontSize: 13 }, text: { color: ui.muted, fontSize: 13, lineHeight: 20 } });
