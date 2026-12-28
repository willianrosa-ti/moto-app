import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import IconeMoto from './IconeMoto';
import { CANTOS, fontes, useWr } from './wr';

// Corridas que a agência deixou na fila: fica na tela o tempo todo, enquanto houver alguma esperando.
export default function AvisoFila({ quantas, texto }: { quantas: number; texto: string }) {
  const { c } = useWr();
  if (quantas <= 0) return null;
  const titulo = quantas === 1 ? '1 corrida na fila' : `${quantas} corridas na fila`;
  return (
    <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`${titulo}. ${texto}`} style={[s.caixa, CANTOS, { backgroundColor: c.painel, borderColor: c.tinta }]}>
      <View style={[s.numero, { backgroundColor: c.escuro }]}><Text allowFontScaling={false} style={[s.textoNumero, { color: c.sobreEscuro }]}>{quantas}</Text></View>
      <View style={s.textos}>
        <Text style={[s.titulo, { color: c.tinta }]}>{titulo}</Text>
        <Text style={[s.texto, { color: c.suave }]}>{texto}</Text>
      </View>
      <IconeMoto tamanho={28} cor="preta" />
    </View>
  );
}

const s = StyleSheet.create({
  caixa: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, paddingVertical: 11, paddingHorizontal: 14 },
  numero: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  textoNumero: { fontFamily: fontes.negrito, fontSize: 18, fontVariant: ['tabular-nums'] },
  textos: { flex: 1, gap: 1 },
  titulo: { fontFamily: fontes.forte, fontSize: 17, lineHeight: 22 },
  texto: { fontFamily: fontes.texto, fontSize: 14, lineHeight: 19 },
});
