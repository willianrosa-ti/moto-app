// Identidade MIL-LIN · WR Sistemas no app do motorista: Archivo, grafite #141416 e superfícies pretas #0E0E10.
// Padrão WR em preto e branco, sempre no tema claro (mesmo com o celular em modo escuro). A cor fica só em estado:
// verde, vermelho, a bolinha vermelha de aviso e o laranja do botão do rádio enquanto transmite.
// Cartões com cantos assimétricos (18/18/18/6).
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

export const fontes = {
  texto: 'Archivo-Regular', medio: 'Archivo-Medium', forte: 'Archivo-SemiBold', negrito: 'Archivo-Bold',
  titulo: 'ArchivoTitulo-Bold', marca: 'ArchivoMarca-ExtraBold',
};
export const ARQUIVOS_FONTE = {
  'Archivo-Regular': require('../assets/fonts/Archivo-Regular.ttf'),
  'Archivo-Medium': require('../assets/fonts/Archivo-Medium.ttf'),
  'Archivo-SemiBold': require('../assets/fonts/Archivo-SemiBold.ttf'),
  'Archivo-Bold': require('../assets/fonts/Archivo-Bold.ttf'),
  'ArchivoTitulo-Bold': require('../assets/fonts/ArchivoTitulo-Bold.ttf'),
  'ArchivoMarca-ExtraBold': require('../assets/fonts/ArchivoMarca-ExtraBold.ttf'),
};

// radio / transmitindo: o botão de falar (verde parado, laranja enquanto a voz sai). aviso: bolinha de novidade.
const claro = {
  fundo: '#fdfcf8', painel: '#ffffff', tinta: '#141416', suave: '#56565f', linha: '#e3e3e6', campo: '#f4f4f5', borda: '#adadb4',
  escuro: '#0e0e10', sobreEscuro: '#ffffff', suaveSobreEscuro: '#e4e4eb',
  verde: '#087351', verdeForte: '#087957', verdeClaro: '#e2f3ec', vermelho: '#b13732', vermelhoClaro: '#fbe9e7', aviso: '#d92d20',
  radio: '#087c58', transmitindo: '#ff8a34', sobreTransmitindo: '#19140e', onda: '#bebec6', veu: 'rgba(20,19,24,0.4)',
  botao: '#0e0e10', sobreBotao: '#ffffff',
};
export type Cores = typeof claro;
// Um tema só. Fica como gancho para as telas continuarem pedindo as cores do mesmo jeito.
export function useWr() {
  return { c: claro };
}

export const CANTOS = { borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomRightRadius: 18, borderBottomLeftRadius: 6 };
export const moeda = (n: number) => `R$ ${Number(n || 0).toFixed(2).replace('.', ',')}`;

export function Marca({ tamanho = 24, cor, papel }: { tamanho?: number; cor?: string; papel?: string }) {
  const { c } = useWr();
  return (
    <Text accessibilityRole="header" style={{ fontFamily: fontes.marca, fontSize: tamanho, letterSpacing: -0.6, color: cor || c.tinta }}>
      MIL-LIN{papel ? <Text style={{ fontFamily: fontes.texto }}> {papel}</Text> : null}.
    </Text>
  );
}

type BotaoProps = {
  titulo: string; onPress?: () => void; icone?: keyof typeof Ionicons.glyphMap; esquerda?: React.ReactNode;
  // verde: "Solicitar rádio" no início (cheio). verdeContorno: o mesmo pedido durante a corrida.
  tipo?: 'escuro' | 'contorno' | 'perigo' | 'texto' | 'verde' | 'verdeContorno'; desabilitado?: boolean; estilo?: StyleProp<ViewStyle>; rotulo?: string;
  // Dois botões lado a lado em tela estreita: menos margem e letra um pouco menor, sem quebrar o texto.
  compacto?: boolean;
  corTexto?: string;
};
// Botão principal escuro (ações grandes, para usar com uma mão) e o de contorno para a ação secundária.
export function Botao({ titulo, onPress, icone, esquerda, tipo = 'contorno', desabilitado, estilo, rotulo, compacto, corTexto: corPedida }: BotaoProps) {
  const { c } = useWr();
  const cheio = tipo === 'escuro' || tipo === 'verde';
  const fundo = tipo === 'verde' ? c.verdeForte : c.botao;
  const corTexto = corPedida || (cheio ? c.sobreBotao : tipo === 'perigo' ? c.vermelho : tipo === 'verdeContorno' ? c.verde : c.tinta);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={rotulo || titulo} accessibilityState={{ disabled: !!desabilitado }} disabled={desabilitado} onPress={onPress}
      style={({ pressed }) => [e.botao, tipo !== 'texto' && { borderWidth: 1, borderColor: cheio ? fundo : tipo === 'perigo' ? c.vermelho : tipo === 'verdeContorno' ? c.verde : c.borda },
        cheio && { backgroundColor: fundo }, tipo === 'texto' && { minHeight: 40 }, compacto && { paddingHorizontal: 8, gap: 6 }, (pressed || desabilitado) && { opacity: 0.6 }, estilo]}>
      {esquerda}
      {icone && <Ionicons name={icone} size={20} color={corTexto} />}
      <Text numberOfLines={compacto ? 1 : undefined} style={[e.textoBotao, { color: corTexto }, compacto && { fontSize: 15, flexShrink: 1 }, tipo === 'texto' && { textDecorationLine: 'underline', fontFamily: fontes.medio }]}>{titulo}</Text>
    </Pressable>
  );
}

// Folha de diálogo no centro da tela, com título e fechar. preso: só fecha pelos botões de dentro.
export function Folha({ visivel, titulo, onFechar, children, preso = false }: { visivel: boolean; titulo: string; onFechar: () => void; children: React.ReactNode; preso?: boolean }) {
  const { c } = useWr();
  return (
    <Modal visible={visivel} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => { if (!preso) onFechar(); }}>
      <Pressable style={[e.veu, { backgroundColor: c.veu }]} onPress={() => { if (!preso) onFechar(); }} accessible={false}>
        <Pressable style={[e.folha, CANTOS, { backgroundColor: c.painel }]} onPress={() => {}} accessibilityViewIsModal>
          <View style={e.cabecalhoFolha}>
            <Text accessibilityRole="header" style={[e.tituloFolha, { color: c.tinta }]}>{titulo}</Text>
            {!preso && <Pressable accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={12} onPress={onFechar} style={e.fechar}><Ionicons name="close" size={24} color={c.tinta} /></Pressable>}
          </View>
          <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function ItemMenu({ icone, esquerda, titulo, onPress, cor }: { icone?: keyof typeof Ionicons.glyphMap; esquerda?: React.ReactNode; titulo: string; onPress: () => void; cor?: string }) {
  const { c } = useWr();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [e.item, { borderBottomColor: c.linha }, pressed && { backgroundColor: c.campo }]}>
      {esquerda ?? (icone && <Ionicons name={icone} size={21} color={cor || c.tinta} />)}
      <Text style={[e.textoItem, { color: cor || c.tinta }]}>{titulo}</Text>
      <Ionicons name="chevron-forward" size={17} color={c.suave} />
    </Pressable>
  );
}

export const texto = (c: Cores) => ({
  h1: { fontFamily: fontes.titulo, fontSize: 28, lineHeight: 31, letterSpacing: -0.5, color: c.tinta } as TextStyle,
  h2: { fontFamily: fontes.titulo, fontSize: 21, lineHeight: 24, letterSpacing: -0.4, color: c.tinta } as TextStyle,
  p: { fontFamily: fontes.texto, fontSize: 15, lineHeight: 22, color: c.suave } as TextStyle,
  rotulo: { fontFamily: fontes.forte, fontSize: 14, color: c.tinta } as TextStyle,
  pequeno: { fontFamily: fontes.texto, fontSize: 13, lineHeight: 18, color: c.suave } as TextStyle,
});

const e = StyleSheet.create({
  botao: { minHeight: 52, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  textoBotao: { fontFamily: fontes.forte, fontSize: 16 },
  veu: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  folha: { width: '100%', maxWidth: 440, maxHeight: '92%', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 24 },
  cabecalhoFolha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 },
  tituloFolha: { flex: 1, fontFamily: fontes.titulo, fontSize: 23, letterSpacing: -0.4 },
  fechar: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  item: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, paddingVertical: 8 },
  textoItem: { flex: 1, fontFamily: fontes.medio, fontSize: 16 },
});
