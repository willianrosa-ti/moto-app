import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter, Platform, StyleSheet, Text, Vibration, View } from 'react-native';
import { usePathname } from 'expo-router';
import * as signalR from '@microsoft/signalr';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE, motoristaFetch, obterTokenMotorista } from '../services/motoristaApi';
import { RadioClient, retornosValidos, type AlertaAvulso, type EstadoRadio, type RetornoRadio } from '../services/radio/RadioClient';
import { radioMedia } from '../services/radio/media';
import { criarHubNativo, radioNativoDisponivel } from '../services/radio/hubNativo';
import IconeAlerta from './IconeAlerta';
import IconeRadio from './IconeRadio';
import { volumeBipe } from '../services/volumeBipe';
import AppOverlay from '../native/AppOverlay';
import { Audio } from 'expo-av';
import { Botao, Folha, fontes, useWr } from './wr';

const vazio: EstadoRadio = { chamada: null, eu: null, conectado: false, preparando: false, erro: '', apertado: false, retornos: [], geral: null, ouvindoGeral: null };
type Radio = {
  estado: EstadoRadio;
  // Pedido de retorno em aberto deste motorista (nulo = nenhum). O pedido é só um registro: não abre o canal.
  retorno: RetornoRadio | null;
  // Pede que a agência chame. Não capta áudio, não pede o microfone e não ocupa o canal.
  solicitarRetorno: () => Promise<void>;
  cancelarRetorno: () => Promise<void>;
  // Entre membros de uma conta só de comunicação. No MIL-LIN de moto-táxi o motorista nunca abre o rádio.
  chamar: (perfil: string, id: number) => void;
  alertar: (perfil: string, id: number) => Promise<string>;
};
const RadioContext = createContext<Radio>({ estado: vazio, retorno: null, solicitarRetorno: async () => {}, cancelarRetorno: async () => {}, chamar: () => {}, alertar: async () => '' });
export const useRadio = () => useContext(RadioContext);

// Tempo máximo de cada fala (o servidor corta no mesmo tempo).
const LIMITE_FALA_S = 30;
const CHAVE_RETORNO = 'retornoRadio';
function tocarSom(arquivo: number, volume = 1) {
  Audio.Sound.createAsync(arquivo, { shouldPlay: true, volume })
    .then(({ sound }) => sound.setOnPlaybackStatusUpdate(s => { if (s.isLoaded && s.didJustFinish) sound.unloadAsync().catch(() => {}); }))
    .catch(() => {});
}
// PRI RADIO. A fala não espera o bipe: o microfone já guarda a voz desde o toque no botão.
function tocarBipeRadio() {
  // Volume do bipe nas Configurações; mudo = não toca.
  const volume = volumeBipe();
  if (volume <= 0) return;
  // No Android o bipe é nativo (usa o mesmo volume) e não toma o foco de áudio (tomar o foco encerraria o rádio).
  if (Platform.OS === 'android') AppOverlay.tocarBipeRadio().catch(() => {});
  else tocarSom(require('../assets/sounds/pri-radio.mp3'), volume);
}
// Teste local do volume nas Configurações: toca só neste aparelho, sem abrir o rádio.
export function tocarBipeTeste() { tocarBipeRadio(); }
// BIP BIP ALERTA: no Android toca como alarme (inclusive com o motorista em outro app).
function tocarAlertaRadio(chave: string) {
  if (Platform.OS === 'android') AppOverlay.tocarAlertaRadio(chave).catch(() => {});
  else tocarSom(require('../assets/sounds/bip-alerta.mp3'));
}
const ALERTAS_PARA_CONECTAR = 3;

// Botão de segurar para falar, com os segundos que restam da fala (a mesma hora em que o servidor corta).
// O relógio fica aqui dentro: só o botão é redesenhado a cada passo. O botão é sempre o mesmo durante a conversa:
// se ele fosse recriado quando a vez chega, o dedo que já está nele deixaria de ser acompanhado e soltar não pararia
// a fala (era preciso tocar de novo para parar).
function BotaoFalar({ falaAte, falando, ocupado, apertar, soltar }: { falaAte?: string | null; falando: boolean; ocupado: boolean; apertar: () => void; soltar: () => void }) {
  const { c } = useWr();
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!falaAte) return;
    const relogio = setInterval(() => setAgora(Date.now()), 200);
    return () => clearInterval(relogio);
  }, [falaAte]);
  const resta = falaAte ? Math.max(0, Math.min(LIMITE_FALA_S * 1000, Date.parse(falaAte) - agora)) : LIMITE_FALA_S * 1000;
  // Igual a um rádio: fala enquanto o dedo está no botão e para ao soltar. O botão fica com o toque do começo ao
  // fim (não o entrega para a rolagem nem para outro elemento se o dedo escorregar), então a fala não corta sozinha.
  const seguro = useRef(false);
  const comecar = () => { if (ocupado || seguro.current) return; seguro.current = true; apertar(); };
  const terminar = () => { if (!seguro.current) return; seguro.current = false; soltar(); };
  const corFundo = ocupado ? c.campo : falando ? c.transmitindo : c.radio;
  const corFrente = ocupado ? c.suave : falando ? c.sobreTransmitindo : '#ffffff';
  return (
    <View style={[s.anel, { borderColor: falando ? c.transmitindo : ocupado ? c.linha : c.radio }]}>
      <View accessible accessibilityRole="button" accessibilityLabel="Segure para falar" accessibilityState={{ disabled: ocupado, selected: falando }}
        onStartShouldSetResponder={() => !ocupado} onMoveShouldSetResponder={() => !ocupado} onResponderTerminationRequest={() => false}
        onResponderGrant={comecar} onResponderRelease={terminar} onResponderTerminate={terminar}
        style={[s.falar, { backgroundColor: corFundo }]}>
        <IconeRadio tamanho={52} cor={corFrente} />
        <Text accessibilityLabel={`${Math.ceil(resta / 1000)} segundos restantes`} style={[s.tempo, { color: corFrente }]}>{Math.ceil(resta / 1000)} s</Text>
      </View>
    </View>
  );
}

export default function RadioProvider({ children }: { children: React.ReactNode }) {
  const { c } = useWr();
  const ativo = usePathname().startsWith('/radar');
  const [estado, setEstado] = useState(vazio);
  const [alertaColega, setAlertaColega] = useState<AlertaAvulso | null>(null);
  const client = useRef<RadioClient | null>(null);
  useEffect(() => {
    if (!ativo) return;
    // Android: a tela usa a conexão do rádio nativo (que funciona com o app fechado). Navegador: SignalR direto.
    const hub = radioNativoDisponivel
      ? criarHubNativo(API_BASE, async () => (await obterTokenMotorista()) || '')
      : new signalR.HubConnectionBuilder().withUrl(`${API_BASE}/hub-radio`, { accessTokenFactory: async () => await obterTokenMotorista() || '' }).withAutomaticReconnect().build();
    const c = new RadioClient({ hub, media: radioMedia,
      update: novo => {
        // Servidor antigo não guarda o pedido de retorno: ele fica neste aparelho para valer depois de reabrir o app.
        if (c.retornoServidor === false) {
          if (novo.retornos.length) AsyncStorage.setItem(CHAVE_RETORNO, JSON.stringify(novo.retornos)).catch(() => {});
          else AsyncStorage.removeItem(CHAVE_RETORNO).catch(() => {});
        }
        setEstado(novo);
      },
      config: async () => { const r = await motoristaFetch('/api/Radio/config'); if (!r.ok) throw new Error('Rádio indisponível.'); return r.json(); },
      // Quando a agência chama, o rádio conecta sozinho para o motorista ouvir; o microfone só abre com o dedo no botão.
      // Fora do app, no Android quem conecta é o rádio nativo; no navegador, a própria tela.
      autoAtender: chamada => AppState.currentState === 'active' || (!radioNativoDisponivel &&
        (chamada.origem.perfil === 'Agencia' || !!chamada.direto || (chamada.alertas || 0) >= ALERTAS_PARA_CONECTAR)),
      // O bipe de quem começa a falar, no Android, toca pelo rádio nativo.
      bipe: tipo => { if (tipo !== 'ouvir' || !radioNativoDisponivel) tocarBipeRadio(); },
      aoAlertar: chamada => {
        tocarAlertaRadio(`${chamada.id}:${chamada.alertas}`);
        Vibration.vibrate([0, 300, 150, 300]);
      },
      // Alerta: toca o BIP BIP ALERTA (também com o app em segundo plano). O da agência aparece sobre a tela em que o
      // motorista estiver, com o texto que ela enviou; o de um colega (conta de comunicação) abre a conversa.
      aoAlertaAvulso: alerta => {
        tocarAlertaRadio(`avulso:${alerta.id}`);
        Vibration.vibrate([0, 300, 150, 300]);
        if (AppState.currentState !== 'active' && !radioNativoDisponivel) AppOverlay.notifyMessage(`radio-avulso-${alerta.id}`, `Alerta · ${alerta.de.nome}`, 'Toque para abrir o app.').catch(() => {});
        if (alerta.de.perfil === 'Agencia') DeviceEventEmitter.emit('alertaAgencia', alerta);
        else setAlertaColega(alerta);
      },
      invite: chamada => {
        Vibration.vibrate([0, 180, 100, 180]);
        if (AppState.currentState !== 'active' && !radioNativoDisponivel) AppOverlay.notifyMessage(`radio-${chamada.id}`, `Rádio · ${chamada.origem.nome}`,
          chamada.origem.perfil === 'Agencia' ? 'Agência chamando. Toque para responder.' : 'Rádio chamando. Toque para abrir e conectar.').catch(() => {});
      },
    });
    client.current = c;
    c.start().then(async () => {
      // Dá tempo de o servidor dizer se guarda os pedidos; se não guarda, volta o pedido deste aparelho.
      for (let i = 0; i < 40 && c.retornoServidor === null && !c.disposed; i++) await new Promise(resolve => setTimeout(resolve, 250));
      if (c.retornoServidor !== false) return;
      try { c.restaurarRetornos(JSON.parse(await AsyncStorage.getItem(CHAVE_RETORNO) || '[]')); } catch { /* pedido ilegível */ }
    });
    const audioFocus = DeviceEventEmitter.addListener('RadioInterrompido', () => c.end('Rádio interrompido por outro áudio ou ligação.'));
    // Sair do app só solta o botão de falar: a voz continua saindo no celular.
    const listener = AppState.addEventListener('change', estadoApp => {
      // Ao voltar: retoma a conversa que o rádio nativo atendeu e conecta a que estiver chamando.
      if (estadoApp === 'active') { c.sincronizar(); c.atenderPendente(); } else c.release();
    });
    return () => { listener.remove(); audioFocus.remove(); client.current = null; c.dispose(); setEstado(vazio); setAlertaColega(null); };
  }, [ativo]);

  const chamada = estado.chamada;
  const recebendo = chamada?.status === 'Tocando' && chamada.destino.chave === estado.eu?.chave;
  const outro = chamada?.origem.chave === estado.eu?.chave ? chamada?.destino : chamada?.origem;
  const minhaVez = chamada?.falante === estado.eu?.chave && !!chamada?.falante;
  // "Transmitindo" já no toque com o canal livre, sem esperar o servidor: a voz está sendo guardada.
  const falando = minhaVez || estado.apertado;
  const ouvindo = !!chamada?.falante && !minhaVez;
  const daAgencia = outro?.perfil === 'Agencia';
  const situacao = !chamada ? (estado.preparando ? 'Abrindo o rádio…' : '') : chamada.status === 'Tocando' ? (recebendo ? 'Conectando o rádio…' : 'Chamando… conectando o rádio')
    : chamada.status === 'Ativa' ? (falando ? 'Transmitindo…' : ouvindo ? 'Ouvindo…' : 'Segure para falar') : 'Conectando áudio…';
  const meu = estado.eu ? retornosValidos(estado.retornos).find(r => r.motoristaId === estado.eu!.id) || null : null;
  const valor = useMemo<Radio>(() => ({
    estado, retorno: meu,
    solicitarRetorno: async () => { if (!client.current) throw new Error('Rádio sem conexão. Aguarde a reconexão.'); await client.current.solicitarRetorno(); },
    cancelarRetorno: async () => { await client.current?.cancelarRetorno(); },
    chamar: (perfil, id) => { client.current?.call(perfil, id); },
    alertar: async (perfil, id) => { if (!client.current) throw new Error('Rádio indisponível.'); return client.current.alertarAvulso(perfil, id); },
    // O pedido muda de identidade a cada desenho; a hora em que foi feito é a referência estável.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [estado, meu?.em]);

  return <RadioContext.Provider value={valor}>
    {children}
    <Folha visivel={ativo && !!alertaColega && !chamada} titulo="Alerta" onFechar={() => setAlertaColega(null)}>
      <View style={s.centro}>
        <IconeAlerta tamanho={34} />
        <Text style={[s.nome, { color: c.tinta }]}>{alertaColega?.de.nome || 'Alerta'}</Text>
        <Text style={[s.linha, { color: c.suave }]}>Seu colega está chamando você.</Text>
      </View>
      <Botao tipo="escuro" titulo="Abrir conversa" icone="chatbubbles-outline" onPress={() => {
        const a = alertaColega; setAlertaColega(null);
        if (a) DeviceEventEmitter.emit('abrirConversa', { perfil: a.de.perfil, id: a.de.id });
      }} />
    </Folha>
    <Folha visivel={ativo && (!!chamada || !!estado.erro || estado.preparando)} titulo="Rádio" preso={!!chamada} onFechar={() => client.current?.end()}>
      <View style={s.centro}>
        <Text style={[s.nome, { color: c.tinta }]} numberOfLines={2}>{outro?.nome || 'Rádio'}</Text>
        {!!chamada && <Text style={[s.linha, { color: c.suave }]}>{chamada.status === 'Ativa' ? 'Canal individual' : daAgencia ? 'Rádio da agência' : 'Rádio individual'}</Text>}
        {chamada?.status === 'Ativa' && <BotaoFalar falaAte={chamada.falante ? chamada.falaAte : null}
          falando={falando} ocupado={ouvindo} apertar={() => client.current?.press()} soltar={() => client.current?.release()} />}
        {!!situacao && <Text accessibilityLiveRegion="polite" style={[s.situacao, { color: c.tinta }]}>{situacao}</Text>}
        {!!estado.erro && <Text accessibilityRole="alert" style={[s.linha, { color: c.vermelho, fontFamily: fontes.forte }]}>{estado.erro}</Text>}
        {chamada?.status === 'Ativa' && !estado.erro && <Text style={[s.linha, { color: c.suave }]}>Solte para ouvir · até {LIMITE_FALA_S} s por fala</Text>}
      </View>
      <Botao titulo={chamada ? 'Encerrar' : 'Fechar'} esquerda={chamada ? <Ionicons name="close" size={20} color={c.tinta} /> : undefined} onPress={() => client.current?.end()} />
    </Folha>
  </RadioContext.Provider>;
}
const s = StyleSheet.create({
  centro: { alignItems: 'center', gap: 8, paddingVertical: 4 },
  nome: { fontFamily: fontes.titulo, fontSize: 21, letterSpacing: -0.4, textAlign: 'center' },
  linha: { fontFamily: fontes.texto, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  situacao: { fontFamily: fontes.forte, fontSize: 17, textAlign: 'center' },
  anel: { width: 190, height: 190, borderRadius: 95, borderWidth: 4, alignItems: 'center', justifyContent: 'center', marginVertical: 12 },
  falar: { width: 162, height: 162, borderRadius: 81, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tempo: { color: '#fff', fontFamily: fontes.negrito, fontSize: 20, fontVariant: ['tabular-nums'] },
});
