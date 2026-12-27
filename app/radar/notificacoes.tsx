import { motoristaFetch } from '../../services/motoristaApi';
import { avisoValido, buscarAvisos, observarAvisos, VALIDADE_AVISO_MS, type AvisoMotorista } from '../../services/avisos';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import TelaInterna from '../../components/TelaInterna';
import { Botao, Folha, fontes, texto, useWr } from '../../components/wr';

const VERSAO_APP_MOTORISTA = Constants.expoConfig?.version || '1.0.6';
// Cada mensagem ao suporte (e cada resposta) tem até 300 caracteres.
const LIMITE_SUPORTE = 300;

type Chamado = { id: number; tipoProblema: string; descricao?: string | null; status: string; dataEnvio: string; respostaAgencia?: string | null; dataResposta?: string | null; lidaPeloMotorista: boolean };
type AtualizacaoBackend = { versao?: string; changelog?: string | null; link?: string | null; linkDownload?: string | null };

const hora = (valor?: string | null, utc = false) => {
  if (!valor) return '';
  const data = new Date(utc && !/Z|[+-]\d\d:\d\d$/.test(valor) ? `${valor}Z` : valor);
  return Number.isNaN(data.getTime()) ? '' : data.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
// A resposta da agência é um texto dela: some do app 24 horas depois de enviada.
const respostaValida = (c: Chamado) => !!c.respostaAgencia && (!c.dataResposta || Date.now() - new Date(c.dataResposta).getTime() < VALIDADE_AVISO_MS);

// Notificações e suporte: avisos da agência (últimas 24 horas) e os chamados de suporte do motorista. Responder a um
// aviso ou escrever ao suporte abre um chamado para a própria agência; não existe conversa livre.
export default function NotificacoesAgencia() {
  const { c } = useWr();
  const t = texto(c);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [chamados, setChamados] = useState<Chamado[]>([]);
  const [avisos, setAvisos] = useState<AvisoMotorista[]>([]);
  const [agencia, setAgencia] = useState('Agência');
  const [escrevendo, setEscrevendo] = useState<{ aviso?: AvisoMotorista } | null>(null);
  const [mensagem, setMensagem] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [atualizacao, setAtualizacao] = useState<{ disponivel: boolean; dados: AtualizacaoBackend | null }>({ disponivel: false, dados: null });
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    setErro('');
    try {
      buscarAvisos().then(dados => { setAvisos(dados.avisos); setAgencia(dados.nomeAgencia); }).catch(() => {});
      const resposta = await motoristaFetch('/api/Suporte/minhas-respostas');
      if (!resposta.ok) { setErro('Não foi possível carregar o suporte. Tente de novo.'); return; }
      const lista: Chamado[] = await resposta.json();
      setChamados(Array.isArray(lista) ? lista : []);
      if (Array.isArray(lista) && lista.some(item => item.lidaPeloMotorista === false)) motoristaFetch('/api/Suporte/marcar-lidas-motorista', { method: 'POST' }).catch(() => {});
    } catch { setErro('Sem conexão. Verifique a internet e tente de novo.'); }
    finally { setCarregando(false); }
  }, []);

  const verificarAtualizacao = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      const expo = Updates.isEnabled ? (await Updates.checkForUpdateAsync()).isAvailable : false;
      const params = new URLSearchParams({ produto: 'app-motorista', versaoAtual: VERSAO_APP_MOTORISTA, canal: 'main' });
      const resposta = await motoristaFetch(`/api/Atualizacoes/mais-recente?${params.toString()}`);
      const dados = resposta.ok ? await resposta.json() : null;
      const nova = dados?.atualizacaoDisponivel ? dados.atualizacao : null;
      setAtualizacao({ disponivel: expo || Boolean(nova), dados: nova });
    } catch { /* sem conexão: confere na próxima abertura */ }
  }, []);
  const atualizarApp = async () => {
    setAtualizando(true);
    try {
      if (Updates.isEnabled && (await Updates.fetchUpdateAsync()).isNew) { await Updates.reloadAsync(); return; }
      const link = atualizacao.dados?.linkDownload || atualizacao.dados?.link;
      if (link) { await Linking.openURL(link); return; }
      setAtualizacao({ disponivel: false, dados: null }); setConfirmacao('Seu app já está atualizado.');
    } catch { setErro('Não foi possível atualizar o app agora.'); }
    finally { setAtualizando(false); }
  };

  useEffect(() => { carregar(); verificarAtualizacao(); }, [carregar, verificarAtualizacao]);
  useEffect(() => observarAvisos(aviso => setAvisos(lista => [aviso, ...lista.filter(a => a.id !== aviso.id)])), []);
  // Aviso vencido sai da tela na hora em que completa 24 horas, sem precisar recarregar.
  const [, repintar] = useState(0);
  useEffect(() => { const relogio = setInterval(() => repintar(n => n + 1), 60000); return () => clearInterval(relogio); }, []);
  useEffect(() => { if (!confirmacao) return; const fim = setTimeout(() => setConfirmacao(''), 3000); return () => clearTimeout(fim); }, [confirmacao]);

  const enviar = async () => {
    const conteudo = mensagem.trim();
    if (!conteudo) { setErroEnvio('Escreva a mensagem.'); return; }
    if (conteudo.length > LIMITE_SUPORTE) { setErroEnvio(`A mensagem pode ter até ${LIMITE_SUPORTE} caracteres.`); return; }
    setEnviando(true); setErroEnvio('');
    try {
      const resposta = await motoristaFetch('/api/Suporte/enviar', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipoProblema: escrevendo?.aviso ? 'Resposta a um aviso' : 'Suporte', descricao: conteudo }) });
      if (!resposta.ok) { setErroEnvio((await resposta.json().catch(() => ({}))).mensagem || 'Não foi possível enviar. Tente de novo.'); return; }
      setEscrevendo(null); setMensagem(''); setConfirmacao('Mensagem enviada ao suporte da agência.'); carregar();
    } catch { setErroEnvio('Sem conexão. Verifique a internet e tente de novo.'); }
    finally { setEnviando(false); }
  };

  const validos = avisos.filter(a => avisoValido(a));
  return (
    <TelaInterna titulo="Notificações" acao={<Pressable accessibilityRole="button" accessibilityLabel="Atualizar" hitSlop={12} style={s.recarregar} onPress={() => { setCarregando(true); carregar(); }}><Ionicons name="refresh" size={22} color={c.tinta} /></Pressable>}>
      {!!confirmacao && <Text accessibilityLiveRegion="polite" style={[s.confirmacao, { backgroundColor: c.verdeClaro, color: c.verde }]}>{confirmacao}</Text>}
      {!!erro && <Text accessibilityRole="alert" style={[t.pequeno, { color: c.vermelho, fontFamily: fontes.forte }]}>{erro}</Text>}
      {atualizacao.disponivel && (
        <View style={[s.caixa, { borderColor: c.tinta }]}>
          <Text style={t.rotulo}>Nova versão do app{atualizacao.dados?.versao ? ` · ${atualizacao.dados.versao}` : ''}</Text>
          {!!atualizacao.dados?.changelog && <Text style={t.pequeno}>{atualizacao.dados.changelog}</Text>}
          <Botao tipo="escuro" titulo={atualizando ? 'Atualizando…' : 'Atualizar o app'} desabilitado={atualizando} onPress={atualizarApp} />
        </View>
      )}

      <Text accessibilityRole="header" style={t.h2}>Avisos da agência</Text>
      <Text style={t.pequeno}>Os textos da agência ficam disponíveis por 24 horas.</Text>
      {carregando && !validos.length ? <ActivityIndicator color={c.tinta} /> : validos.length === 0 ? <Text style={[t.p, s.vazio]}>Sem avisos nas últimas 24 horas.</Text> : validos.map(aviso => (
        <View key={aviso.id} style={[s.item, { borderBottomColor: c.linha }]}>
          <Text style={t.pequeno}>{hora(aviso.criadoEm, true)} • {aviso.nomeAgencia || agencia}</Text>
          <Text style={[s.textoAviso, { color: c.tinta }]} selectable>{aviso.texto}</Text>
          <Botao tipo="texto" titulo="Responder ao suporte" onPress={() => { setEscrevendo({ aviso }); setMensagem(''); setErroEnvio(''); }} estilo={s.aEsquerda} />
        </View>
      ))}

      <Text accessibilityRole="header" style={[t.h2, { marginTop: 10 }]}>Suporte</Text>
      <Botao titulo="Escrever ao suporte" icone="create-outline" onPress={() => { setEscrevendo({}); setMensagem(''); setErroEnvio(''); }} />
      {chamados.map(item => (
        <View key={item.id} style={[s.item, { borderBottomColor: c.linha }]}>
          <Text style={[s.textoAviso, { color: c.tinta, fontFamily: fontes.forte }]}>{item.descricao || item.tipoProblema}</Text>
          <Text style={t.pequeno}>{hora(item.dataEnvio)}</Text>
          {item.respostaAgencia
            ? respostaValida(item)
              ? <View style={[s.resposta, { borderLeftColor: c.tinta }]}><Text style={t.pequeno}>Resposta da agência{item.dataResposta ? ` • ${hora(item.dataResposta)}` : ''}</Text><Text style={[t.p, { color: c.tinta }]} selectable>{item.respostaAgencia}</Text></View>
              : <Text style={t.pequeno}>Resposta expirada</Text>
            : <Text style={t.pequeno}>Enviado à agência</Text>}
        </View>
      ))}

      <Folha visivel={!!escrevendo} titulo="Mensagem ao suporte" onFechar={() => setEscrevendo(null)}>
        {!!escrevendo?.aviso && <Text style={t.p}>{escrevendo.aviso.texto}</Text>}
        <Text style={t.rotulo}>{escrevendo?.aviso ? 'Resposta' : 'Mensagem'}</Text>
        <TextInput accessibilityLabel={escrevendo?.aviso ? 'Resposta' : 'Mensagem'} multiline maxLength={LIMITE_SUPORTE} value={mensagem} onChangeText={setMensagem} autoFocus textAlignVertical="top"
          placeholder="Escreva para a sua agência" placeholderTextColor={c.suave} style={[s.campo, { borderColor: '#c4c4ca', color: c.tinta, backgroundColor: c.painel }]} />
        <Text accessibilityLiveRegion="polite" style={t.pequeno}>{mensagem.length}/{LIMITE_SUPORTE}</Text>
        {!!erroEnvio && <Text accessibilityRole="alert" style={[t.pequeno, { color: c.vermelho, fontFamily: fontes.forte }]}>{erroEnvio}</Text>}
        <Botao tipo="escuro" titulo={enviando ? 'Enviando…' : 'Enviar ao suporte'} desabilitado={enviando} onPress={enviar} />
      </Folha>
    </TelaInterna>
  );
}

const s = StyleSheet.create({
  recarregar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  confirmacao: { fontFamily: fontes.forte, fontSize: 14, padding: 12, borderRadius: 10, textAlign: 'center' },
  caixa: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 8 },
  item: { borderBottomWidth: 1, paddingBottom: 14, gap: 6 },
  textoAviso: { fontFamily: fontes.medio, fontSize: 16, lineHeight: 23 },
  resposta: { borderLeftWidth: 3, paddingLeft: 12, gap: 4, marginTop: 4 },
  vazio: { textAlign: 'center', paddingVertical: 18 },
  aEsquerda: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  campo: { minHeight: 130, borderWidth: 1, borderRadius: 8, padding: 12, fontFamily: fontes.texto, fontSize: 16, lineHeight: 22 },
});
