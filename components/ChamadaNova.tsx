import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SAIDA_MS, SEGUNDOS_CHAMADA } from '../services/chamada';
import IconeMoto from './IconeMoto';
import { fontes, useWr } from './wr';

// Chamada nova: toma a tela inteira e mostra só o título e a contagem de 5 s, na mesma faixa preta do início. O arco
// preto se fecha em volta do número; no fim, a moto aparece no lugar dele, empina e sai pela direita, com o vento.
const nativo = Platform.OS !== 'web';
const FAIXA = 176, DISCO = 128, ARCO = 108, TRACO = 9, MOTO = 108;
// Centro da roda de trás no desenho da moto (24 x 24): é em volta dela que a moto empina.
const RODA_X = MOTO * (5 / 24), RODA_Y = MOTO * (16.5 / 24);
// Vento que cruza a faixa, por cima e por baixo da moto (altura, comprimento, começo), e os riscos que saem de trás
// dela (altura, comprimento).
const VENTO = [[-60, 70, 0.26], [56, 96, 0.3], [-72, 120, 0.38], [70, 130, 0.44], [-56, 100, 0.52], [60, 84, 0.58], [-68, 90, 0.63]];
const RASTRO = [[-30, 54], [-12, 86], [6, 64], [22, 96]];

const suave = (t: number, de: number, ate: number) => { const x = Math.min(1, Math.max(0, (t - de) / (ate - de))); return x * x * (3 - 2 * x); };
// Curva qualquer sobre um único valor animado: funciona no motor nativo, que só aceita interpolação por pontos.
const curva = (v: Animated.Value, f: (t: number) => number, sufixo = '') => {
  const pontos = Array.from({ length: 41 }, (_, i) => i / 40);
  return v.interpolate({ inputRange: pontos, outputRange: pontos.map(t => sufixo ? `${f(t).toFixed(3)}${sufixo}` : f(t)) as any });
};

function MeioArco({ direita, giro }: { direita: boolean; giro: Animated.AnimatedInterpolation<string> }) {
  const desloca = direita ? -ARCO / 2 : 0;
  return (
    <View style={[s.meio, { left: direita ? ARCO / 2 : 0 }]}>
      <Animated.View style={[s.inteiro, { left: desloca, transform: [{ rotate: giro }] }]}>
        <View style={[s.meio, { left: direita ? ARCO / 2 : 0 }]}><View style={[s.inteiro, s.aro, { left: desloca }]} /></View>
      </Animated.View>
    </View>
  );
}

export default function ChamadaNova({ segundos, terminaEm }: { segundos: number; terminaEm: number }) {
  const { c } = useWr();
  const { width } = useWindowDimensions();
  const tempo = useRef(new Animated.Value(0)).current;
  const pulo = useRef(new Animated.Value(1)).current;
  const saida = useRef(new Animated.Value(0)).current;
  const saindo = segundos <= 0;

  useEffect(() => {
    const falta = Math.max(0, terminaEm - Date.now());
    tempo.setValue(1 - Math.min(1, falta / (SEGUNDOS_CHAMADA * 1000)));
    saida.setValue(0);
    const anda = Animated.timing(tempo, { toValue: 1, duration: falta, easing: Easing.linear, useNativeDriver: nativo });
    anda.start();
    return () => anda.stop();
  }, [terminaEm, tempo, saida]);
  useEffect(() => {
    if (segundos <= 0) return undefined;
    pulo.setValue(0);
    const bate = Animated.timing(pulo, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: nativo });
    bate.start();
    return () => bate.stop();
  }, [segundos, pulo]);
  useEffect(() => {
    if (!saindo) return undefined;
    const sai = Animated.timing(saida, { toValue: 1, duration: SAIDA_MS, easing: Easing.linear, useNativeDriver: nativo });
    sai.start();
    return () => sai.stop();
  }, [saindo, saida]);

  // A moto recua um pouco, empina e arranca acelerando até passar da borda direita (com o rastro).
  const distancia = width / 2 + MOTO + 120;
  const anda = curva(saida, t => -8 * suave(t, 0.16, 0.32) + (t > 0.34 ? distancia * Math.min(1, (t - 0.34) / 0.58) ** 2.1 : 0));
  const empina = curva(saida, t => -31 * suave(t, 0.2, 0.42) - (t > 0.42 ? 2.5 * Math.sin((t - 0.42) * 45) : 0), 'deg');

  return (
    <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, s.tela, { backgroundColor: c.fundo, opacity: curva(saida, t => 1 - suave(t, 0.91, 1)) }]}>
      <View style={s.alto}>
        <Text accessibilityRole="header" accessibilityLiveRegion="assertive" style={[s.titulo, { color: c.tinta }]}>Nova chamada encaminhada</Text>
      </View>
      <View accessible accessibilityLabel={saindo ? 'A corrida começou' : `A corrida começa em ${segundos} segundos`} style={[s.faixa, { backgroundColor: c.escuro }]}>
        <View style={[s.anel, s.anelFora]} />
        <View style={[s.anel, s.anelDentro]} />

        <Animated.View style={[s.disco, { opacity: curva(saida, t => 1 - suave(t, 0, 0.12)), transform: [{ scale: curva(saida, t => 1 - 0.35 * suave(t, 0, 0.12)) }] }]}>
          <View style={s.arco}>
            <View style={[s.inteiro, s.aro, s.aroVazio]} />
            <MeioArco direita giro={tempo.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '180deg', '180deg'] })} />
            <MeioArco direita={false} giro={tempo.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '0deg', '180deg'] })} />
            <Animated.Text allowFontScaling={false} style={[s.numero, { color: c.tinta, transform: [{ scale: pulo.interpolate({ inputRange: [0, 1], outputRange: [1.28, 1] }) }] }]}>{Math.max(1, segundos)}</Animated.Text>
          </View>
        </Animated.View>

        {saindo && VENTO.map(([y, largura, comeca], i) => (
          <Animated.View key={i} style={[s.risco, { width: largura, top: FAIXA / 2 + y,
            opacity: curva(saida, t => 0.75 * suave(t, comeca, comeca + 0.06) * (1 - suave(t, comeca + 0.22, comeca + 0.3))),
            transform: [{ translateX: curva(saida, t => (width / 2 + largura) * (1 - 2 * Math.min(1, Math.max(0, (t - comeca) / 0.3)))) }] }]} />
        ))}
        {saindo && (
          <Animated.View style={[s.moto, { opacity: curva(saida, t => suave(t, 0.03, 0.14)), transform: [{ translateX: anda }, { scale: curva(saida, t => 0.65 + 0.35 * suave(t, 0.03, 0.16)) }] }]}>
            {RASTRO.map(([y, largura], i) => (
              <Animated.View key={i} style={[s.risco, { width: largura, right: MOTO + 6 + (i % 2) * 10, top: MOTO / 2 + y,
                opacity: curva(saida, t => 0.95 * suave(t, 0.36 + i * 0.02, 0.48 + i * 0.02)) }]} />
            ))}
            <Animated.View style={[s.pivo, { transform: [{ rotate: empina }] }]}>
              <View style={s.desenho}><IconeMoto tamanho={MOTO} /></View>
            </Animated.View>
          </Animated.View>
        )}
      </View>
      <View style={s.alto} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  tela: { zIndex: 20, elevation: 20, shadowColor: 'transparent' },
  // Duas metades iguais em volta da faixa: a contagem fica exatamente no meio da tela.
  alto: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 30 },
  titulo: { fontFamily: fontes.titulo, fontSize: 28, lineHeight: 32, letterSpacing: -0.5, textAlign: 'center' },
  // A mesma faixa do início: arredondada à esquerda e encostada na borda direita.
  faixa: { height: FAIXA, marginLeft: 20, borderTopLeftRadius: 96, borderBottomLeftRadius: 96, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  anel: { position: 'absolute', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.2)' },
  anelFora: { width: 330, height: 330, borderRadius: 165 },
  anelDentro: { width: 214, height: 214, borderRadius: 107 },
  disco: { width: DISCO, height: DISCO, borderRadius: DISCO / 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  arco: { width: ARCO, height: ARCO, alignItems: 'center', justifyContent: 'center' },
  meio: { position: 'absolute', top: 0, width: ARCO / 2, height: ARCO, overflow: 'hidden' },
  inteiro: { position: 'absolute', top: 0, width: ARCO, height: ARCO },
  aro: { borderRadius: ARCO / 2, borderWidth: TRACO, borderColor: '#0e0e10' },
  aroVazio: { left: 0, borderColor: '#e3e3e6' },
  numero: { fontFamily: fontes.titulo, fontSize: 58, lineHeight: 66, fontVariant: ['tabular-nums'], textAlign: 'center' },
  risco: { position: 'absolute', height: 3, borderRadius: 2, backgroundColor: '#ffffff' },
  moto: { position: 'absolute', width: MOTO, height: MOTO },
  // Quadro com o centro na roda de trás: girar o quadro é empinar a moto.
  pivo: { position: 'absolute', width: MOTO * 2, height: MOTO * 2, left: RODA_X - MOTO, top: RODA_Y - MOTO },
  desenho: { position: 'absolute', left: MOTO - RODA_X, top: MOTO - RODA_Y },
});
