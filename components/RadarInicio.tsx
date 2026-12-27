import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import IconeMoto from './IconeMoto';

const DIAMETRO = 330;
const FASES = [0, 1 / 3, 2 / 3];

// Radar da tela de início: a faixa preta que encosta na borda direita, com a moto num disco branco no centro e três
// ondas brancas que saem dele e se espalham (as mesmas do radar do app antigo, defasadas em 1/3 do ciclo e
// dirigidas por um único valor animado). Parado, sem ondas, quando o motorista está offline.
export default function RadarInicio({ ativo }: { ativo: boolean }) {
  const ciclo = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    ciclo.stopAnimation();
    ciclo.setValue(0);
    if (!ativo) return undefined;
    const laco = Animated.loop(Animated.timing(ciclo, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    laco.start();
    return () => { laco.stop(); ciclo.stopAnimation(); };
  }, [ativo, ciclo]);
  const onda = (fase: number, inicio: number, fim: number) => {
    if (fase === 0) return ciclo.interpolate({ inputRange: [0, 1], outputRange: [inicio, fim] });
    const corte = 1 - fase;
    const ponto = inicio + (fim - inicio) * fase;
    return ciclo.interpolate({ inputRange: [0, corte, corte + 0.0001, 1], outputRange: [ponto, fim, inicio, ponto] });
  };
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={s.faixa}>
      <View style={[s.anel, s.anelFora, !ativo && s.anelParado]} />
      <View style={[s.anel, s.anelDentro, !ativo && s.anelParado]} />
      {ativo && FASES.map(fase => (
        <Animated.View key={fase} style={[s.onda, { transform: [{ scale: onda(fase, 0.18, 1) }], opacity: onda(fase, 0.55, 0) }]} />
      ))}
      <View style={[s.centro, !ativo && s.centroParado]}>
        {ativo ? <IconeMoto tamanho={46} cor="preta" /> : <Ionicons name="remove-circle-outline" size={46} color="#ffffff" />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // marginRight negativo: a faixa passa da margem do conteúdo e encosta na borda direita da tela.
  faixa: { alignSelf: 'stretch', height: 163, marginRight: -20, borderTopLeftRadius: 90, borderBottomLeftRadius: 90, backgroundColor: '#0e0e10', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  anel: { position: 'absolute', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.28)' },
  anelFora: { width: DIAMETRO, height: DIAMETRO, borderRadius: DIAMETRO / 2 },
  anelDentro: { width: DIAMETRO * 0.62, height: DIAMETRO * 0.62, borderRadius: DIAMETRO * 0.31 },
  anelParado: { borderColor: 'rgba(255,255,255,0.14)' },
  onda: { position: 'absolute', width: DIAMETRO, height: DIAMETRO, borderRadius: DIAMETRO / 2, backgroundColor: '#ffffff' },
  centro: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center',
    elevation: 6, shadowColor: '#ffffff', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } },
  centroParado: { backgroundColor: '#2b2b31', elevation: 0, shadowOpacity: 0 },
});
