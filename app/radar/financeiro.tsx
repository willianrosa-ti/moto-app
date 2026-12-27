import { motoristaFetch } from '../../services/motoristaApi';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import TelaInterna from '../../components/TelaInterna';
import { CANTOS, fontes, moeda, texto, useWr } from '../../components/wr';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const PERIODOS = [['hoje', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês']] as const;
type Periodo = typeof PERIODOS[number][0];
type Horario = { hora: string; valor: number; corridas: number };
type Dados = { consulta: string; totalGanho: number; totalCorridas: number; horarios: Horario[]; erro?: boolean };

// Financeiro do motorista: ganhos, corridas concluídas e os horários de maior faturamento, por Hoje, Semana ou Mês.
export default function FinanceiroMotorista() {
  const { c } = useWr();
  const t = texto(c);
  const [periodo, setPeriodo] = useState<Periodo>('hoje');
  const [mes, setMes] = useState(new Date().getMonth()); // 0 a 11
  const [resultado, setResultado] = useState<Dados | null>(null);
  const consulta = `${periodo}|${mes}`;
  const dados = resultado?.consulta === consulta ? resultado : null;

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
          <Text accessibilityRole="header" style={[t.h2, { marginTop: 8 }]}>Picos de faturamento</Text>
          <Text style={t.pequeno}>Ganhos por horário em reais</Text>
          {dados.horarios.length === 0 ? <Text style={[t.p, { textAlign: 'center', paddingVertical: 20 }]}>Sem corridas concluídas neste período.</Text> : (
            <View style={s.barras}>
              {dados.horarios.map(h => (
                <View key={h.hora} style={s.barra} accessibilityLabel={`${h.hora}: ${moeda(h.valor)} em ${h.corridas} corridas`}>
                  <Text style={[s.valorBarra, { color: c.tinta }]}>{Math.round(h.valor)}</Text>
                  <View style={[s.coluna, { height: `${Math.max(6, (h.valor / maior) * 100)}%`, backgroundColor: h.valor === maior ? c.tinta : '#29292c' }]} />
                  <Text style={[s.horaBarra, { color: c.suave }]}>{horaCurta(h.hora)}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </TelaInterna>
  );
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
  valorBarra: { fontFamily: fontes.negrito, fontSize: 13 },
  horaBarra: { fontFamily: fontes.texto, fontSize: 12 },
});
