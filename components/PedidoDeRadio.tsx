import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import IconeRadio from './IconeRadio';
import { useRadio } from './RadioProvider';
import { Botao, fontes, useWr } from './wr';

// Rádio com a agência: o motorista só pede o retorno. O pedido não abre o canal, não liga o microfone e pode ser cancelado.
// destaque: botão verde cheio (tela de início); sem ele, contorno verde (durante a corrida e no menu).
export default function PedidoDeRadio({ destaque = false }: { destaque?: boolean }) {
  const { c } = useWr();
  const { retorno, solicitarRetorno, cancelarRetorno } = useRadio();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const pedir = async () => {
    setOcupado(true); setErro('');
    try { await solicitarRetorno(); }
    catch (e) { setErro((e as Error).message || 'Não foi possível enviar a solicitação.'); }
    finally { setOcupado(false); }
  };
  const cancelar = async () => {
    setOcupado(true); setErro('');
    try { await cancelarRetorno(); }
    catch (e) { setErro((e as Error).message || 'Não foi possível cancelar a solicitação.'); }
    finally { setOcupado(false); }
  };
  if (retorno) return (
    <View style={s.pedido}>
      <View accessibilityRole="text" accessibilityLiveRegion="polite" style={[s.aguardando, { backgroundColor: c.campo }]}>
        <Ionicons name="time-outline" size={22} color={c.tinta} />
        <View style={{ flex: 1 }}>
          <Text style={[s.aguardandoTitulo, { color: c.tinta }]}>Solicitação enviada</Text>
          <Text style={[s.aguardandoTexto, { color: c.suave }]}>Aguardando retorno da agência</Text>
        </View>
      </View>
      {!!erro && <Text accessibilityRole="alert" style={[s.erro, { color: c.vermelho }]}>{erro}</Text>}
      <Botao tipo="contorno" titulo="Cancelar solicitação" desabilitado={ocupado} onPress={cancelar} estilo={[s.cancelar, { borderColor: c.linha }]} corTexto={c.vermelho} />
    </View>
  );
  return (
    <View style={s.pedido}>
      <Botao tipo={destaque ? 'verde' : 'verdeContorno'} titulo={ocupado ? 'Enviando…' : erro ? 'Tentar de novo' : 'Solicitar rádio'} desabilitado={ocupado} onPress={pedir}
        esquerda={<IconeRadio tamanho={22} cor={destaque ? '#ffffff' : c.verde} />} />
      {!!erro && <Text accessibilityRole="alert" style={[s.erro, { color: c.vermelho }]}>{erro}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  pedido: { alignSelf: 'stretch', gap: 8 },
  aguardando: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopLeftRadius: 14, borderTopRightRadius: 14, borderBottomRightRadius: 14, borderBottomLeftRadius: 5, paddingHorizontal: 14, paddingVertical: 11 },
  cancelar: { minHeight: 42 },
  aguardandoTitulo: { fontFamily: fontes.forte, fontSize: 15 },
  aguardandoTexto: { fontFamily: fontes.texto, fontSize: 13 },
  erro: { fontFamily: fontes.forte, fontSize: 13, textAlign: 'center' },
});
