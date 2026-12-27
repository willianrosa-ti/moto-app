import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { useRadio } from './RadioProvider';
import { fontes } from './wr';

// Rádio para todos: enquanto a agência fala com a frota, esta faixa preta fica no alto da tela. O motorista só
// escuta (quem quiser falar pede o retorno em "Solicitar rádio"). A voz e o bipe saem pelo rádio do aparelho.
export default function FaixaRadioGeral() {
  const { estado } = useRadio();
  const ouvindo = !!estado.ouvindoGeral;
  const pulso = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!ouvindo) return undefined;
    const laco = Animated.loop(Animated.sequence([
      Animated.timing(pulso, { toValue: 1, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pulso, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]));
    laco.start();
    return () => { laco.stop(); pulso.setValue(0); };
  }, [ouvindo, pulso]);
  if (!ouvindo) return null;
  const barra = (de: number, ate: number) => ({ transform: [{ scaleY: pulso.interpolate({ inputRange: [0, 1], outputRange: [de, ate] }) }] });
  return (
    <View accessibilityRole="text" accessibilityLiveRegion="polite" accessibilityLabel="Ouvindo a agência, rádio coletivo" style={s.faixa}>
      <View style={s.barras}>
        <Animated.View style={[s.barra, barra(0.35, 1)]} />
        <Animated.View style={[s.barra, barra(1, 0.4)]} />
        <Animated.View style={[s.barra, barra(0.55, 0.9)]} />
      </View>
      <Text style={s.texto}>Ouvindo a agência · rádio coletivo</Text>
    </View>
  );
}

const s = StyleSheet.create({
  faixa: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: '#0e0e10', paddingVertical: 9, paddingHorizontal: 12 },
  barras: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 },
  barra: { width: 3, height: 14, borderRadius: 2, backgroundColor: '#ffffff' },
  texto: { color: '#ffffff', fontFamily: fontes.forte, fontSize: 14 },
});
