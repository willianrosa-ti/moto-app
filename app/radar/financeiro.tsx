import { motoristaFetch } from '../../services/motoristaApi';
import { buscarMeta, guardarMeta, lerMeta, reaisCurto, resumoMeta } from '../../services/metaDiaria';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import TelaInterna from '../../components/TelaInterna';
import { Botao, CANTOS, Folha, fontes, moeda, texto, useWr } from '../../components/wr';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const PERIODOS = [['hoje', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês']] as const;
type Periodo = typeof PERIODOS[number][0];
type Horario = { hora: string; valor: number; corridas: number };
type Dados = { consulta: string; totalGanho: number; totalCorridas: number; horarios: Horario[]; erro?: boolean };

// Financeiro do motorista: ganhos, corridas concluídas e os horários de maior faturamento, por Hoje, Semana ou Mês.
// Em "Hoje" aparece a meta diária que o motorista definiu e quanto falta para bater.
export default function FinanceiroMotorista() {
  const { c } = useWr();
  const t = texto(c);
  const [periodo, setPeriodo] = useState<Periodo>('hoje');
  const [mes, setMes] = useState(new Date().getMonth()); // 0 a 11
  const [resultado, setResultado] = useState<Dados | null>(null);
  const consulta = `${periodo}|${mes}`;
  const dados = resultado?.consulta === consulta ? resultado : null;
  // Meta diária: undefined enquanto lê do celular; null = sem meta.
  const [meta, setMeta] = useState<number | null | undefined>(undefined);
  const [editandoMeta, setEditandoMeta] = useState(false);
  const [valorMeta, setValorMeta] = useState('');
  const [erroMeta, setErroMeta] = useState('');

  useEffect(() => {
    let ativo = true;
    buscarMeta().then(valor => { if (ativo) setMeta(valor); }).catch(() => { if (ativo) setMeta(null); });
    return () => { ativo = false; };
  }, []);

  const abrirMeta = () => { setValorMeta(meta ? String(meta).replace('.', ',') : ''); setErroMeta(''); setEditandoMeta(true); };
  const salvarMeta = async () => {
    const valor = lerMeta(valorMeta);
    if (valor == null) { setErroMeta('Digite o valor da meta, por exemplo 150.'); return; }
    try { await guardarMeta(valor); setMeta(valor); setEditandoMeta(false); }
    catch { setErroMeta('Não foi possível guardar a meta. Tente de novo.'); }
  };
  const removerMeta = async () => {
    try { await guardarMeta(null); setMeta(null); setEditandoMeta(false); }
    catch { setErroMeta('Não foi possível remover a meta. Tente de novo.'); }
  };

  useEffect(() => {
    let ativo = true;
    const chave = `${periodo}|${mes}`;
    (async () => {
      try {
        const resposta = await motoristaFetch(`/api/Motorista/financeiro?filtro=${periodo}&mes=${mes + 1}`);
        if (!resposta.ok) throw new Error();
        const reais = await resposta.json();
        // Os seis horários de maior faturamento, na ordem do dia.
        const horarios: Horario[] = [...(reais.melhoresHorarios || [])].sort((a: Horario, b: Horario) => b.valor - a.valor).slice(0, 6).sort((a: Horario, b: Horario) => a.hora.localeCompare(b.hora));
        if (ativo) setResultado({ consulta: chave, totalGanho: reais.totalGanho || 0, totalCorridas: reais.totalCorridas || 0, horarios });
      } catch { if (ativo) setResultado({ consulta: chave, totalGanho: 0, totalCorridas: 0, horarios: [], erro: true }); }
    })();
    return () => { ativo = false; };
  }, [periodo, mes]);

  const maior = Math.max(...(dados?.horarios || []).map(h => h.valor), 1);
  const resumo = meta ? resumoMeta(meta, dados?.totalGanho || 0) : null;
  return (
    <TelaInterna titulo="Financeiro">
      <View style={[s.segmentos, { backgroundColor: c.campo }]} accessibilityRole="tablist">
        {PERIODOS.map(([id, rotulo]) => (
          <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: periodo === id }} onPress={() => setPeriodo(id)} style={[s.segmento, periodo === id && { backgroundColor: c.painel }]}>
            <Text style={[s.textoSegmento, { color: periodo === id ? c.tinta : c.suave }, periodo === id && { fontFamily: fontes.negrito }]}>{rotulo}</Text>
          </Pressable>
        ))}
      </View>
      {periodo === 'mes' && (
        <View style={s.mes}>
          <Pressable accessibilityRole="button" accessibilityLabel="Mês anterior" hitSlop={12} onPress={() => setMes(m => (m + 11) % 12)}><Ionicons name="chevron-back" size={24} color={c.tinta} /></Pressable>
          <Text style={[t.rotulo, { fontSize: 17 }]}>{MESES[mes]}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Próximo mês" hitSlop={12} onPress={() => setMes(m => (m + 1) % 12)}><Ionicons name="chevron-forward" size={24} color={c.tinta} /></Pressable>
        </View>
      )}
      {!dados ? <ActivityIndicator color={c.tinta} style={{ marginTop: 40 }} /> : dados.erro ? <Text accessibilityRole="alert" style={[t.p, { textAlign: 'center' }]}>Não foi possível carregar o financeiro. Verifique a internet.</Text> : (
        <>
          <View style={[s.caixa, CANTOS, { backgroundColor: c.escuro }]}>
            <Text style={[s.caixaRotulo, { color: c.suaveSobreEscuro }]}>Ganhos no período</Text>
            <Text style={[s.caixaValor, { color: c.sobreEscuro }]}>{moeda(dados.totalGanho)}</Text>
            <Text style={[s.caixaRotulo, { color: c.suaveSobreEscuro }]}>{dados.totalCorridas} {dados.totalCorridas === 1 ? 'corrida finalizada' : 'corridas finalizadas'}</Text>
          </View>
          {periodo === 'hoje' && meta !== undefined && (
            <View style={[s.meta, { borderColor: c.linha, backgroundColor: c.painel }]}>
              <View style={s.metaTopo}>
                <Text style={t.rotulo}>Meta de hoje</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={meta ? 'Alterar a meta diária' : 'Definir a meta diária'} hitSlop={12} onPress={abrirMeta}>
                  <Text style={[s.metaAcao, { color: c.tinta }]}>{meta ? 'Alterar' : 'Definir meta'}</Text>
                </Pressable>
              </View>
              {resumo ? (
                <>
                  <Text style={[s.metaFalta, { color: resumo.batida ? c.verde : c.tinta }]}>{resumo.batida ? 'Meta batida' : `Faltam ${moeda(resumo.falta)}`}</Text>
                  <View style={[s.trilho, { backgroundColor: c.campo }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(resumo.fracao * 100) }}>
                    <View style={[s.avanco, { width: `${Math.round(resumo.fracao * 100)}%`, backgroundColor: resumo.batida ? c.verde : c.tinta }]} />
                  </View>
                  <Text style={t.pequeno}>{moeda(resumo.feito)} de {moeda(resumo.meta)}{resumo.passou > 0 ? ` • ${moeda(resumo.passou)} acima da meta` : ''}</Text>
                </>
              ) : <Text style={t.pequeno}>Defina quanto você quer fazer por dia e veja aqui quanto falta.</Text>}
            </View>
          )}
          <Text accessibilityRole="header" style={[t.h2, { marginTop: 8 }]}>Picos de faturamento</Text>
          <Text style={t.pequeno}>Ganhos por horário em reais</Text>
          {dados.horarios.length === 0 ? <Text style={[t.p, { textAlign: 'center', paddingVertical: 20 }]}>Sem corridas concluídas neste período.</Text> : (
            <View style={s.barras}>
              {dados.horarios.map(h => (
                <View key={h.hora} style={s.barra} accessibilityLabel={`${h.hora}: ${moeda(h.valor)} em ${h.corridas} corridas`}>
                  <Text style={[s.valorBarra, { color: c.tinta }, tamanhoDoValor(reaisCurto(h.valor))]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{reaisCurto(h.valor)}</Text>
                  <View style={[s.coluna, { height: `${Math.max(6, (h.valor / maior) * 100)}%`, backgroundColor: h.valor === maior ? c.tinta : '#29292c' }]} />
                  <Text style={[s.horaBarra, { color: c.suave }]}>{horaCurta(h.hora)}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      <Folha visivel={editandoMeta} titulo="Meta diária" onFechar={() => setEditandoMeta(false)}>
        <Text style={t.p}>Quanto você quer fazer por dia? O Financeiro mostra quanto falta para chegar lá.</Text>
        <Text style={t.rotulo}>Valor da meta (R$)</Text>
        <TextInput accessibilityLabel="Valor da meta em reais" keyboardType="decimal-pad" value={valorMeta} onChangeText={valor => { setValorMeta(valor); setErroMeta(''); }} autoFocus maxLength={10}
          placeholder="Ex.: 150" placeholderTextColor={c.suave} onSubmitEditing={salvarMeta} returnKeyType="done"
          style={[s.campoMeta, { borderColor: '#c4c4ca', color: c.tinta, backgroundColor: c.painel }]} />
        {!!erroMeta && <Text accessibilityRole="alert" style={[t.pequeno, { color: c.vermelho, fontFamily: fontes.forte }]}>{erroMeta}</Text>}
        <Botao tipo="escuro" titulo="Salvar meta" onPress={salvarMeta} />
        {!!meta && <Botao tipo="texto" titulo="Remover meta" onPress={removerMeta} />}
      </Folha>
    </TelaInterna>
  );
}

// Valor grande (R$ 1.250, comum na visão do mês) diminui a letra para caber inteiro em cima da barra.
function tamanhoDoValor(rotulo: string) {
  return rotulo.length > 7 ? { fontSize: 10, letterSpacing: -0.4 } : rotulo.length > 6 ? { fontSize: 11.5, letterSpacing: -0.2 } : null;
}

// "07:00" vira "7h", como na prévia; o que não for hora cheia fica como veio.
function horaCurta(hora: string) {
  const partes = /^(\d{1,2}):00$/.exec(String(hora));
  return partes ? `${Number(partes[1])}h` : hora;
}

const s = StyleSheet.create({
  segmentos: { flexDirection: 'row', borderRadius: 10, padding: 4, gap: 3 },
  segmento: { flex: 1, minHeight: 40, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  textoSegmento: { fontFamily: fontes.medio, fontSize: 15 },
  mes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  caixa: { padding: 20, gap: 6 },
  caixaRotulo: { fontFamily: fontes.medio, fontSize: 14 },
  caixaValor: { fontFamily: fontes.titulo, fontSize: 40, letterSpacing: -1 },
  barras: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 210, marginTop: 8 },
  barra: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  coluna: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6, maxHeight: 150 },
  valorBarra: { fontFamily: fontes.negrito, fontSize: 13, alignSelf: 'stretch', textAlign: 'center' },
  meta: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
  metaTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  metaAcao: { fontFamily: fontes.medio, fontSize: 14, textDecorationLine: 'underline' },
  metaFalta: { fontFamily: fontes.titulo, fontSize: 26, letterSpacing: -0.5 },
  trilho: { height: 10, borderRadius: 5, overflow: 'hidden' },
  avanco: { height: '100%', borderRadius: 5 },
  campoMeta: { minHeight: 52, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, fontFamily: fontes.negrito, fontSize: 20 },
  horaBarra: { fontFamily: fontes.texto, fontSize: 12 },
});
