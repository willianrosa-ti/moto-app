import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { motoristaFetch } from '../../services/motoristaApi';
import { NIVEIS_BIPE, VOLUME_BIPE_PADRAO, definirVolumeBipe, lerVolumeBipe } from '../../services/volumeBipe';
import { tocarBipeTeste } from '../../components/RadioProvider';
import PedidoDeRadio from '../../components/PedidoDeRadio';
import IconeRadio from '../../components/IconeRadio';
import TelaInterna from '../../components/TelaInterna';
import { Folha, ItemMenu, fontes, texto, useWr } from '../../components/wr';

type Preferencias = { offlineRadio: boolean; radioDireto: boolean; offlineAlerta: boolean; ocupadoRadio: boolean; ocupadoAlerta: boolean };
const PADRAO: Preferencias = { offlineRadio: false, radioDireto: false, offlineAlerta: false, ocupadoRadio: false, ocupadoAlerta: false };

// Configurações: volume do bipe do rádio, com teste que toca só neste aparelho, e a solicitação de rádio.
// Nas contas só de comunicação ficam também as escolhas do que chega quando o membro está ocupado ou offline.
export default function Configuracoes() {
  const { c } = useWr();
  const t = texto(c);
  const [preferencias, setPreferencias] = useState<Preferencias | null>(null);
  const [comunicacao, setComunicacao] = useState(false);
  const [volume, setVolume] = useState(VOLUME_BIPE_PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [pedidoAberto, setPedidoAberto] = useState(false);

  useEffect(() => {
    lerVolumeBipe().then(setVolume);
    (async () => {
      try {
        const r = await motoristaFetch('/api/Radio/preferencias');
        if (!r.ok) throw new Error();
        const p = await r.json();
        setComunicacao(!!p.comunicacao);
        setPreferencias({ offlineRadio: !!p.offlineRadio, radioDireto: !!p.radioDireto, offlineAlerta: !!p.offlineAlerta, ocupadoRadio: !!p.ocupadoRadio, ocupadoAlerta: !!p.ocupadoAlerta });
      } catch { setPreferencias(PADRAO); }
    })();
  }, []);

  async function alterar(campo: keyof Preferencias, valor: boolean) {
    if (!preferencias) return;
    const anteriores = preferencias;
    const novas = { ...preferencias, [campo]: valor };
    // Rádio direto só faz sentido com o rádio ligado.
    if (campo === 'offlineRadio' && !valor) novas.radioDireto = false;
    setPreferencias(novas); setSalvando(true); setErro('');
    try {
      const r = await motoristaFetch('/api/Radio/preferencias', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(novas) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).mensagem || 'Não foi possível salvar.');
    } catch (e) { setPreferencias(anteriores); setErro((e as Error).message || 'Não foi possível salvar. Tente novamente.'); }
    finally { setSalvando(false); }
  }
  async function escolherVolume(valor: number) {
    setVolume(valor);
    await definirVolumeBipe(valor);
    // Teste local: toca o bipe só neste aparelho, sem abrir o rádio nem o microfone.
    tocarBipeTeste();
  }
  const linha = (campo: keyof Preferencias, titulo: string, descricao: string, desativado = false) => (
    <View style={[s.linha, { borderBottomColor: c.linha }, desativado && { opacity: 0.45 }]}>
      <View style={{ flex: 1 }}><Text style={t.rotulo}>{titulo}</Text><Text style={t.pequeno}>{descricao}</Text></View>
      <Switch value={!!preferencias?.[campo]} disabled={salvando || desativado} onValueChange={v => alterar(campo, v)} trackColor={{ true: c.verde, false: c.borda }} thumbColor="#ffffff" accessibilityLabel={titulo} />
    </View>
  );

  return (
    <TelaInterna titulo="Configurações">
      {/* Tocar em um nível já testa o bipe neste aparelho (só o bipe muda; a voz, não). */}
      <Text accessibilityRole="header" style={s.titulo}>Volume do bipe</Text>
      <View style={[s.niveis, { backgroundColor: c.campo }]} accessibilityRole="radiogroup">
        {NIVEIS_BIPE.map(n => {
          const marcado = Math.abs(volume - n) < 0.01;
          return (
            <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: marcado }} accessibilityLabel={n === 0 ? 'Bipe mudo' : `Bipe ${Math.round(n * 100)}%`}
              onPress={() => escolherVolume(n)} style={[s.nivel, marcado && s.nivelMarcado]}>
              <Text numberOfLines={1} style={[s.nivelTexto, { color: marcado ? c.tinta : c.suave }, marcado && { fontFamily: fontes.negrito }]}>{n === 0 ? 'Mudo' : `${Math.round(n * 100)}%`}</Text>
            </Pressable>
          );
        })}
      </View>

      {!comunicacao && (
        <View style={[s.itens, { borderTopColor: c.linha }]}>
          <ItemMenu esquerda={<IconeRadio tamanho={22} cor={c.tinta} />} titulo="Solicitação de rádio" onPress={() => setPedidoAberto(true)} />
        </View>
      )}
      <Folha visivel={pedidoAberto} titulo="Rádio com a agência" onFechar={() => setPedidoAberto(false)}>
        <PedidoDeRadio />
      </Folha>

      {comunicacao && !!preferencias && (
        <>
          <Text accessibilityRole="header" style={[t.h2, { marginTop: 12 }]}>Quando estiver ocupado</Text>
          {linha('ocupadoRadio', 'Rádio', 'A agência e os colegas podem falar com você.')}
          {linha('ocupadoAlerta', 'Alerta', 'Toca o alerta quando alguém chamar.')}
          <Text accessibilityRole="header" style={[t.h2, { marginTop: 12 }]}>Quando estiver offline</Text>
          {linha('offlineRadio', 'Rádio', 'A agência fala direto; os colegas mandam alerta e, no terceiro, o rádio liga.')}
          {linha('radioDireto', 'Rádio direto', 'A voz sai na hora, sem precisar de alerta antes.', !preferencias.offlineRadio)}
          {linha('offlineAlerta', 'Alerta', 'Toca o alerta quando alguém chamar.')}
        </>
      )}
      {!!erro && <Text accessibilityRole="alert" style={[t.pequeno, { color: c.vermelho, fontFamily: fontes.forte }]}>{erro}</Text>}
    </TelaInterna>
  );
}

const s = StyleSheet.create({
  titulo: { fontFamily: fontes.titulo, fontSize: 19, letterSpacing: -0.3, color: '#141416' },
  // Controle segmentado da prévia: trilho claro e o nível escolhido em branco.
  niveis: { flexDirection: 'row', borderRadius: 10, padding: 4, gap: 2 },
  nivel: { flex: 1, minHeight: 44, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  nivelMarcado: { backgroundColor: '#ffffff', elevation: 2, shadowColor: '#171723', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  nivelTexto: { fontFamily: fontes.medio, fontSize: 13 },
  itens: { borderTopWidth: 1, marginTop: 8 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
});
