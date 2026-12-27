import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FaixaRadioGeral from './FaixaRadioGeral';
import { fontes, useWr } from './wr';

// Moldura das telas internas (Financeiro, Notificações e suporte, Configurações): voltar, título e conteúdo rolável.
export default function TelaInterna({ titulo, children, acao }: { titulo: string; children: React.ReactNode; acao?: React.ReactNode }) {
  const { c } = useWr();
  const router = useRouter();
  return (
    <SafeAreaView style={[s.tela, { backgroundColor: c.fundo }]} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar backgroundColor={c.fundo} barStyle="dark-content" />
      <View style={[s.cabecalho, { borderBottomColor: c.linha }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12} style={s.voltar} onPress={() => (router.canGoBack() ? router.back() : router.replace('/radar' as any))}>
          <Ionicons name="arrow-back" size={24} color={c.tinta} />
        </Pressable>
        <Text accessibilityRole="header" style={[s.titulo, { color: c.tinta }]} numberOfLines={1}>{titulo}</Text>
        {acao}
      </View>
      <FaixaRadioGeral />
      <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  tela: { flex: 1 },
  cabecalho: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderBottomWidth: 1 },
  voltar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titulo: { flex: 1, fontFamily: fontes.titulo, fontSize: 24, letterSpacing: -0.4 },
  conteudo: { padding: 20, gap: 14, paddingBottom: 32 },
});
