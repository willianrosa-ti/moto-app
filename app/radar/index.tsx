import { API_BASE, motoristaFetch, obterTokenMotorista, obterRefreshToken, encerrarSessao } from '../../services/motoristaApi';
import WebPwaNotice from '../../components/WebPwaNotice';
import PlayerAudio from '../../components/PlayerAudio';
import AppOverlay from '../../native/AppOverlay';
import { Ionicons } from '@expo/vector-icons';
import * as signalR from '@microsoft/signalr';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from 'expo-av';
import Constants from 'expo-constants';
import { useKeepAwake } from 'expo-keep-awake';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Updates from 'expo-updates';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AppStateStatus } from 'react-native';
import { Alert, AppState, Linking, PermissionsAndroid, Platform, Pressable, ScrollView, Share, StatusBar, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { avisarAgenciaComunicacao } from '../../services/agenciaComunicacao';
import { emitirAvisoRecebido } from '../../services/avisos';
import { usePlano } from '../../services/plano';
import ChatColegas from '../../components/ChatColegas';
import EvitaTeclado from '../../components/EvitaTeclado';
import { useRadio } from '../../components/RadioProvider';
import PedidoDeRadio from '../../components/PedidoDeRadio';
import RadarInicio from '../../components/RadarInicio';
import FaixaRadioGeral from '../../components/FaixaRadioGeral';
import IconeMoto from '../../components/IconeMoto';
import { Botao, CANTOS, Folha, ItemMenu, Marca, fontes, moeda, texto, useWr } from '../../components/wr';

const ficheiroBuzina = require('../../assets/sounds/buzina.mp3');
const VERSAO_APP_MOTORISTA = Constants.expoConfig?.version || '1.0.6';
const CHAVE_AVISO_GPS_BACKGROUND = 'avisoGpsBackgroundMotorista';
// Contagem que apresenta a corrida já atribuída ao motorista; ao fim dela o app segue para buscar o passageiro.
const SEGUNDOS_CHAMADA = 5;

type Contagem = { ativa: boolean; segundos: number; terminaEm: number };
type Confirmacao = { titulo: string; texto: string; rotulo: string; acao: () => void } | null;

const solicitarPermissoesGpsMotorista = async (pedirSegundoPlano = false) => {
  const permissaoFrente = await Location.requestForegroundPermissionsAsync();
  if (permissaoFrente.status !== 'granted') {
    Alert.alert('Localização', 'Precisamos do GPS para a agência acompanhar a sua moto enquanto você estiver online.');
    return false;
  }
  if (Platform.OS === 'android' && pedirSegundoPlano) {
    const permissaoAtual = await Location.getBackgroundPermissionsAsync();
    if (permissaoAtual.status !== 'granted') {
      const permissaoSegundoPlano = await Location.requestBackgroundPermissionsAsync();
      if (permissaoSegundoPlano.status !== 'granted' && !(await AsyncStorage.getItem(CHAVE_AVISO_GPS_BACKGROUND))) {
        await AsyncStorage.setItem(CHAVE_AVISO_GPS_BACKGROUND, 'true');
        Alert.alert('GPS em segundo plano', 'Para a agência acompanhar a sua moto com o app minimizado, permita a localização o tempo todo nas configurações do Android.');
      }
    }
  }
  return true;
};

const solicitarPermissaoNotificacaoAndroid = async () => {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return true;
  const permissao = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permissao)) return true;
  return (await PermissionsAndroid.request(permissao)) === PermissionsAndroid.RESULTS.GRANTED;
};

export default function Radar() {
  useKeepAwake();
  const { c } = useWr();
  const t = texto(c);
  const { essencial } = usePlano();
  const { retorno, cancelarRetorno } = useRadio();
  const navegar = useRouter();

  const [statusOnline, setStatusOnline] = useState(false);
  // Falso até saber se o motorista estava ligado (o app pode ter sido fechado ou recriado pelo Android).
  const [statusCarregado, setStatusCarregado] = useState(false);
  // Corrida atribuída a este motorista (sempre direcionada pela agência; não existe lista de corridas abertas).
  const [corrida, setCorrida] = useState<any>(null);
  const [contagem, setContagem] = useState<Contagem>({ ativa: false, segundos: SEGUNDOS_CHAMADA, terminaEm: 0 });
  // Recado rápido no rodapé (corrida finalizada, próxima da fila): some sozinho e não pede toque.
  const [recado, setRecado] = useState('');
  const recadoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dizer = (mensagem: string) => {
    setRecado(mensagem);
    if (recadoTimer.current) clearTimeout(recadoTimer.current);
    recadoTimer.current = setTimeout(() => setRecado(''), 3500);
  };
  const [menuAberto, setMenuAberto] = useState(false);
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [aviso, setAviso] = useState<{ titulo: string; texto: string } | null>(null);
  const [alterandoEtapa, setAlterandoEtapa] = useState(false);
  const [qtdSuporte, setQtdSuporte] = useState(0);
  // Corridas que a agência deixou na fila deste motorista, para depois da atual.
  const [qtdFila, setQtdFila] = useState(0);
  const filaCarregadaRef = useRef(false);
  // Chamadas já apresentadas neste aparelho. A contagem de 5 s aparece uma vez por corrida, no momento em que o
  // motorista a vê: com o app aberto nesta tela. Chamada que chega com o app em segundo plano (ou em outra tela do
  // app) espera por ele; antes, os 5 s corriam escondidos e a corrida já aparecia iniciada.
  const apresentadasRef = useRef<Set<number>>(new Set());
  const apresentadasProntasRef = useRef(false);
  const telaFocadaRef = useRef(true);
  const [atualizacaoDisponivel, setAtualizacaoDisponivel] = useState(false);
  const [agencia, setAgencia] = useState('Agência');
  const [motorista, setMotorista] = useState({ nome: '', placa: '' });
  const [valorDiario, setValorDiario] = useState(0);
  const [mostrarValor, setMostrarValor] = useState(true);
  // Agência "somente comunicação": sem corridas, só rádio, áudio e texto. Ocupado: ninguém chama no rádio.
  const [comunicacao, setComunicacao] = useState(false);
  const comunicacaoRef = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  const [salvandoOcupado, setSalvandoOcupado] = useState(false);

  const corridaRef = useRef<any>(null);
  const statusOnlineRef = useRef(false);
  const estadoAppRef = useRef<AppStateStatus>(AppState.currentState);
  const ultimaPosicaoRef = useRef<Location.LocationObject | null>(null);
  const verificandoAtualizacaoRef = useRef(false);
  const retornoRef = useRef(retorno);
  retornoRef.current = retorno;
  const avisar = useCallback((titulo: string, mensagem: string) => setAviso({ titulo, texto: mensagem }), []);

  const iniciarContagem = (segundos = SEGUNDOS_CHAMADA) => {
    const total = Math.max(1, segundos);
    setContagem({ ativa: true, segundos: total, terminaEm: Date.now() + total * 1000 });
  };
  const apresentarChamada = (ativa: any) => {
    const id = Number(ativa?.id);
    if (!apresentadasProntasRef.current || !Number.isFinite(id) || apresentadasRef.current.has(id)) return;
    // Já com o passageiro embarcado não há chamada a apresentar; fora da tela, a apresentação espera o motorista voltar.
    const embarcado = ativa.etapa === 'Destino';
    if (!embarcado && (estadoAppRef.current !== 'active' || !telaFocadaRef.current)) return;
    const ultimas = [...apresentadasRef.current, id].slice(-30);
    apresentadasRef.current = new Set(ultimas);
    AsyncStorage.setItem('corridasApresentadas', JSON.stringify(ultimas)).catch(() => {});
    if (!embarcado) iniciarContagem(SEGUNDOS_CHAMADA);
  };
  const atualizarContagem = () => setContagem(atual => {
    if (!atual.ativa) return atual;
    const resta = Math.ceil((atual.terminaEm - Date.now()) / 1000);
    if (resta <= 0) return { ativa: false, segundos: SEGUNDOS_CHAMADA, terminaEm: 0 };
    return resta === atual.segundos ? atual : { ...atual, segundos: resta };
  });

  const verificarAtualizacaoApp = async () => {
    if (Platform.OS === 'web' || verificandoAtualizacaoRef.current) return;
    verificandoAtualizacaoRef.current = true;
    try {
      let expo = false;
      if (Updates.isEnabled) expo = (await Updates.checkForUpdateAsync()).isAvailable;
      const params = new URLSearchParams({ produto: 'app-motorista', versaoAtual: VERSAO_APP_MOTORISTA, canal: 'main' });
      const resposta = await motoristaFetch(`/api/Atualizacoes/mais-recente?${params.toString()}`);
      const dados = resposta.ok ? await resposta.json() : null;
      setAtualizacaoDisponivel(expo || Boolean(dados?.atualizacaoDisponivel));
    } catch { /* sem conexão: confere de novo ao voltar para o app */ }
    finally { verificandoAtualizacaoRef.current = false; }
  };

  // Rádio: no MIL-LIN de moto-táxi o motorista online sempre recebe a agência (não existe "ocupado").
  const preferenciasCarregadas = useRef(false);
  const carregarPreferenciasRadio = useCallback(async () => {
    try {
      const resposta = await motoristaFetch('/api/Radio/preferencias');
      if (!resposta.ok) return;
      const p = await resposta.json();
      preferenciasCarregadas.current = true;
      comunicacaoRef.current = !!p.comunicacao; setComunicacao(!!p.comunicacao);
      avisarAgenciaComunicacao(!!p.comunicacao);
      if (!p.comunicacao && p.ocupado) {
        // Ficou ligado de uma versão antiga do app: desliga para a agência conseguir chamar.
        motoristaFetch('/api/Radio/preferencias', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ocupado: false }) }).catch(() => {});
        setOcupado(false); AsyncStorage.setItem('radioOcupado', 'false').catch(() => {});
      } else {
        setOcupado(!!p.ocupado); AsyncStorage.setItem('radioOcupado', String(!!p.ocupado)).catch(() => {});
      }
    } catch { /* Sem internet: mantém o que está guardado no aparelho. */ }
  }, []);
  useEffect(() => {
    AsyncStorage.multiGet(['agenciaComunicacao', 'radioOcupado', 'nomeAgencia', 'nomeMotorista', 'placaMotorista', 'mostrarGanhosMotorista']).then(([[, com], [, ocu], [, nomeAgencia], [, nome], [, placa], [, mostrar]]) => {
      setAgencia(nomeAgencia?.trim() || 'Agência');
      setMotorista({ nome: nome?.trim() || '', placa: placa?.trim() || '' });
      setMostrarValor(mostrar !== 'false');
      if (preferenciasCarregadas.current) return;
      comunicacaoRef.current = com === 'true'; setComunicacao(com === 'true'); setOcupado(com === 'true' && ocu === 'true');
    }).catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { carregarPreferenciasRadio(); }, [carregarPreferenciasRadio]));
  useFocusEffect(useCallback(() => {
    telaFocadaRef.current = true;
    if (apresentadasProntasRef.current && corridaRef.current) apresentarChamada(corridaRef.current);
    return () => { telaFocadaRef.current = false; };
    // As funções usadas só leem referências: não precisam recriar o efeito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));

  const alternarOcupado = async (novo: boolean) => {
    setOcupado(novo); setSalvandoOcupado(true);
    try {
      const resposta = await motoristaFetch('/api/Radio/preferencias', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ocupado: novo }) });
      if (!resposta.ok) throw new Error();
      AsyncStorage.setItem('radioOcupado', String(novo)).catch(() => {});
    } catch { setOcupado(!novo); avisar('Rádio', 'Não foi possível mudar o Ocupado. Verifique a internet.'); }
    finally { setSalvandoOcupado(false); }
  };

  const abrir = (rota: 'financeiro' | 'notificacoes' | 'configuracoes') => { setMenuAberto(false); navegar.push(`/radar/${rota}` as any); };

  const finalizarLogout = async () => {
    try {
      // O pedido de rádio não fica na fila da agência depois que o motorista sai.
      if (retornoRef.current) await cancelarRetorno().catch(() => {});
      await AppOverlay.stopRideMonitor();
      if (await AsyncStorage.getItem('tokenMotorista')) {
        motoristaFetch('/api/Motorista/alterar-status-online', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(false) }).catch(() => {});
      }
      await encerrarSessao();
      await AsyncStorage.multiRemove(['tokenMotorista', 'nomeMotorista', 'placaMotorista', 'idMotorista', 'manterConectadoMotorista', 'nomeAgencia', 'planoAgencia',
        'corAgenciaPrimaria', 'corAgenciaSecundaria', 'corFonteCabecalhoAgencia', 'logoAgencia', 'telefoneAgencia', 'retornoRadio']);
      setStatusOnline(false); statusOnlineRef.current = false; setCorrida(null); setMenuAberto(false);
      if (Platform.OS === 'web') { (globalThis as any).window?.location?.replace('/'); return; }
      navegar.replace('/');
    } catch { avisar('Sair', 'Não foi possível sair. Tente de novo.'); }
  };
  const fazerLogout = () => {
    setMenuAberto(false);
    if (corridaRef.current) { avisar('Corrida em andamento', 'Finalize a corrida antes de sair do app.'); return; }
    setConfirmacao({ titulo: 'Sair do app?', texto: 'Você fica offline e deixa de receber a agência até entrar de novo.', rotulo: 'Sair', acao: finalizarLogout });
  };

  const buscarGanhosDoDia = async () => {
    try {
      const resposta = await motoristaFetch(`/api/Motorista/financeiro?filtro=hoje&mes=${new Date().getMonth() + 1}`);
      if (resposta.ok) setValorDiario((await resposta.json()).totalGanho || 0);
    } catch { /* o próximo acesso atualiza */ }
  };

  // Corrida em andamento deste motorista (reabrir o app volta para a etapa em que ela está).
  const verificarCorridaAtiva = async () => {
    try {
      const resposta = await motoristaFetch('/api/Corrida/ativa');
      if (resposta.status === 200) {
        const ativa = await resposta.json();
        if (ativa) {
          setCorrida(ativa); corridaRef.current = ativa;
          setStatusOnline(true); statusOnlineRef.current = true;
          // Corrida que o motorista ainda não viu: contagem de 5 s antes de seguir para o embarque.
          apresentarChamada(ativa);
          return true;
        }
      }
    } catch { /* a próxima sincronização recupera */ }
    return false;
  };

  const filaConhecidaRef = useRef(new Set<number>());
  const sincronizandoRef = useRef(false);
  const consultarFila = async () => {
    const res = await motoristaFetch('/api/Corrida/fila');
    if (!res.ok) return;
    const fila: { id: number }[] = await res.json();
    const nova = fila.some(f => !filaConhecidaRef.current.has(f.id));
    filaConhecidaRef.current = new Set(fila.map(f => f.id));
    setQtdFila(fila.length);
    if (nova && Platform.OS !== 'android') tocarBuzina();
    // A fila que já existia ao abrir o app não é novidade.
    if (nova && filaCarregadaRef.current && corridaRef.current) dizer('A agência colocou mais uma corrida na sua fila.');
    filaCarregadaRef.current = true;
  };
  const sincronizarJornada = async () => {
    if (sincronizandoRef.current || estadoAppRef.current !== 'active' || comunicacaoRef.current) return;
    sincronizandoRef.current = true;
    try {
      await consultarFila();
      const res = await motoristaFetch('/api/Motorista/jornada');
      if (!res.ok) return;
      const jornada = await res.json();
      if (!jornada.podeReceber && !jornada.podeContinuar && statusOnlineRef.current) {
        await motoristaFetch('/api/Motorista/alterar-status-online', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'false' });
        statusOnlineRef.current = false; setStatusOnline(false); setCorrida(null); corridaRef.current = null;
        avisar('Horário de atuação', jornada.mensagem || 'Você está fora do seu horário. Fale com a agência.');
      } else if (jornada.podeContinuar) {
        await verificarCorridaAtiva();
      } else if (corridaRef.current) {
        setCorrida(null); corridaRef.current = null;
      }
      if (jornada.podeReceber && !jornada.podeContinuar && statusOnlineRef.current && filaConhecidaRef.current.size) {
        await motoristaFetch('/api/Corrida/retomar-fila', { method: 'POST' });
        await verificarCorridaAtiva();
      }
    } catch { /* A consulta seguinte recupera após a conexão voltar. */ }
    finally { sincronizandoRef.current = false; }
  };
  useEffect(() => {
    sincronizarJornada();
    // Horário de trabalho e corrida em andamento: a cada 1 min (a corrida nova chega na hora pelo aviso do servidor).
    const timer = setInterval(sincronizarJornada, 60000);
    return () => clearInterval(timer);
    // As funções usam só referências estáveis.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buscarRespostasSuporte = async () => {
    try {
      const resposta = await motoristaFetch('/api/Suporte/minhas-respostas');
      if (!resposta.ok) return;
      const lista = await resposta.json();
      setQtdSuporte(Array.isArray(lista) ? lista.filter((item: any) => item.respostaAgencia && item.lidaPeloMotorista === false).length : 0);
    } catch { /* confere de novo em 30 s */ }
  };

  useEffect(() => {
    buscarGanhosDoDia();
    // Corrida que o motorista ainda não viu (app aberto pelo aviso de corrida, por exemplo): apresenta a chamada antes de seguir.
    (async () => {
      try {
        const guardadas = JSON.parse((await AsyncStorage.getItem('corridasApresentadas')) || '[]');
        if (Array.isArray(guardadas)) guardadas.forEach(id => apresentadasRef.current.add(Number(id)));
      } catch { /* sem registro: a corrida atual é apresentada de novo */ }
      apresentadasProntasRef.current = true;
      verificarCorridaAtiva();
    })();
    buscarRespostasSuporte();
    verificarAtualizacaoApp();
    Audio.setAudioModeAsync({
      allowsRecordingIOS: false, interruptionModeIOS: InterruptionModeIOS.DoNotMix, playsInSilentModeIOS: true, staysActiveInBackground: true,
      interruptionModeAndroid: InterruptionModeAndroid.DoNotMix, shouldDuckAndroid: false, playThroughEarpieceAndroid: false,
    }).catch(() => {});
    const intervalo = setInterval(buscarRespostasSuporte, 30000);
    return () => clearInterval(intervalo);
    // Só na abertura da tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ao abrir (inclusive depois de fechado, com a tela bloqueada ou recriado pelo Android), o app volta como o
  // motorista deixou: online continua online. Quem manda é o servidor (o que a agência vê); sem internet, o aparelho.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      let ligado: boolean | null = null;
      try {
        const resposta = await Promise.race([motoristaFetch('/api/Motorista/jornada'), new Promise<null>(resolver => setTimeout(() => resolver(null), 8000))]);
        if (resposta?.ok) { const jornada = await resposta.json(); if (typeof jornada.online === 'boolean') ligado = jornada.online; }
      } catch { /* sem internet: usa o que ficou no aparelho */ }
      if (ligado === null) ligado = (await AsyncStorage.getItem('radarAtivoMotorista').catch(() => null)) === 'true';
      if (cancelado) return;
      if (ligado) { statusOnlineRef.current = true; setStatusOnline(true); }
      setStatusCarregado(true);
    })();
    return () => { cancelado = true; };
  }, []);

  useEffect(() => {
    statusOnlineRef.current = statusOnline;
    // Só depois de saber o estado: senão a abertura do app gravaria "offline" por cima.
    if (statusCarregado) AsyncStorage.setItem('radarAtivoMotorista', String(statusOnline));
  }, [statusOnline, statusCarregado]);
  useEffect(() => { corridaRef.current = corrida; }, [corrida]);

  useEffect(() => {
    const inscricao = AppState.addEventListener('change', estado => {
      estadoAppRef.current = estado;
      AppOverlay.setRideMonitorForeground(estado === 'active').catch(() => {});
      if (estado !== 'active') return;
      atualizarContagem(); verificarAtualizacaoApp(); sincronizarJornada();
      // Corrida que chegou com o app fora da tela: ao voltar, apresenta a chamada antes de seguir para o embarque.
      verificarCorridaAtiva();
    });
    AppOverlay.setRideMonitorForeground(AppState.currentState === 'active').catch(() => {});
    return () => inscricao.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Serviço nativo do Android: mantém online, GPS, rádio e a chegada de corridas com o app em segundo plano.
  useEffect(() => {
    if (Platform.OS !== 'android' || !statusCarregado) return;
    let cancelado = false;
    (async () => {
      try {
        const token = await AsyncStorage.getItem('tokenMotorista');
        if (cancelado) return;
        if (!token) { await AppOverlay.stopRideMonitor(); return; }
        await solicitarPermissaoNotificacaoAndroid();
        await AppOverlay.setRideMonitorForeground(estadoAppRef.current === 'active');
        // Conta de comunicação: o serviço mantém o "online" e o rádio, sem corridas nem localização.
        await AppOverlay.startRideMonitor(token, API_BASE, (await obterRefreshToken()) || '', statusOnline && !comunicacao, statusOnline && comunicacao);
      } catch { /* o serviço é reiniciado na próxima mudança de estado */ }
    })();
    return () => { cancelado = true; };
  }, [statusOnline, comunicacao, statusCarregado]);

  // Posição para o sinal de vida: a do GPS em andamento (até 30 s); senão pede uma nova com limite de 8 s
  // (o sinal não pode ficar travado esperando o GPS); por último, a última conhecida.
  const posicaoParaSinal = async () => {
    const ultima = ultimaPosicaoRef.current;
    if (ultima && Date.now() - ultima.timestamp < 30000) return ultima;
    const nova = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>(resolver => setTimeout(() => resolver(null), 8000)),
    ]).catch(() => null);
    if (nova) { ultimaPosicaoRef.current = nova; return nova; }
    return ultima || await Location.getLastKnownPositionAsync().catch(() => null);
  };
  const enviarLocalizacao = (posicao: Location.LocationObject) => motoristaFetch('/api/Motorista/atualizar-localizacao', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ latitude: posicao.coords.latitude, longitude: posicao.coords.longitude }),
  });
  // Mantém o motorista realmente "online" no painel da agência, mesmo quando o GPS demora a mandar uma posição nova.
  const enviarSinalDeVida = async () => {
    try {
      // Em segundo plano no Android, quem envia a posição é o serviço nativo (sem envio em dobro).
      if (Platform.OS === 'android' && estadoAppRef.current !== 'active' && !comunicacaoRef.current) return;
      if (!(await AsyncStorage.getItem('tokenMotorista'))) return;
      // Conta só de comunicação: avisa que está online, sem enviar a localização.
      if (comunicacaoRef.current) {
        await motoristaFetch('/api/Motorista/alterar-status-online', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(true) });
        return;
      }
      const posicao = await posicaoParaSinal();
      if (posicao && (await enviarLocalizacao(posicao).catch(() => null))?.ok) return;
      // Sem posição (GPS desligado ou sem sinal): só o sinal de vida. Não muda o status de ninguém.
      await motoristaFetch('/api/Motorista/sinal', { method: 'POST' });
    } catch { /* o próximo sinal sai em 15 s */ }
  };

  // GPS e sinal de vida só enquanto online; offline, o acompanhamento fica pausado (o app não consome GPS à toa).
  useEffect(() => {
    if (!statusOnline) return;
    let inscricao: Location.LocationSubscription | undefined;
    let cancelado = false;
    enviarSinalDeVida();
    // A cada 15 s; o painel recebe a posição na hora e o servidor só grava no banco de 30 em 30 s.
    const sinal = setInterval(enviarSinalDeVida, 15000);
    (async () => {
      if (comunicacaoRef.current || !(await solicitarPermissoesGpsMotorista(false)) || cancelado) return;
      const nova = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 10000, distanceInterval: 10 }, posicao => {
        ultimaPosicaoRef.current = posicao;
        const segundoPlanoAndroid = Platform.OS === 'android' && estadoAppRef.current !== 'active';
        if (statusOnlineRef.current && !comunicacaoRef.current && !segundoPlanoAndroid) enviarLocalizacao(posicao).catch(() => {});
      });
      if (cancelado) nova.remove(); else inscricao = nova;
    })();
    return () => { cancelado = true; clearInterval(sinal); inscricao?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusOnline]);

  const tocarBuzina = async () => {
    const expo = async () => {
      const { sound } = await Audio.Sound.createAsync(ficheiroBuzina);
      await sound.setVolumeAsync(1); await sound.playAsync();
      sound.setOnPlaybackStatusUpdate(status => { if (status.isLoaded && status.didJustFinish) sound.unloadAsync(); });
    };
    if (Platform.OS === 'android' && estadoAppRef.current !== 'active') { try { await AppOverlay.playBuzina(); return; } catch { /* tenta pelo app */ } }
    try { await expo(); return; } catch { /* tenta pelo Android */ }
    if (Platform.OS === 'android') AppOverlay.playBuzina().catch(() => {});
  };

  // A agência atribuiu uma corrida a este motorista: apresenta a chamada, toca a buzina e conta 5 s.
  const prepararCorridaAtribuida = async () => {
    if (!(await verificarCorridaAtiva())) return;
    await tocarBuzina();
    if (Platform.OS === 'android') AppOverlay.showOverlay('Corrida').catch(() => {});
  };

  useEffect(() => {
    if (!contagem.ativa) return;
    atualizarContagem();
    const temporizador = setInterval(atualizarContagem, 250);
    return () => clearInterval(temporizador);
  }, [contagem.ativa, contagem.terminaEm]);

  useEffect(() => {
    const conexao = new signalR.HubConnectionBuilder()
      .withUrl(`${API_BASE}/hub-corridas`, { accessTokenFactory: async () => (await obterTokenMotorista()) || '' })
      .withAutomaticReconnect().build();
    let encerrada = false;
    let tentativa: ReturnType<typeof setTimeout> | undefined;
    const conectar = async () => {
      try { await conexao.start(); if (!encerrada) sincronizarJornada(); }
      catch { if (!encerrada) tentativa = setTimeout(conectar, 5000); }
    };
    conexao.onreconnected(() => { verificarCorridaAtiva(); buscarRespostasSuporte(); });
    conexao.onclose(() => { if (!encerrada) tentativa = setTimeout(conectar, 5000); });
    conexao.on('EtapaCorridaAtualizada', () => { verificarCorridaAtiva(); });
    // Chamada nova (motorista livre) ou a próxima da fila (acabou de finalizar a anterior): as duas têm a contagem.
    conexao.on('CorridaAtribuida', () => { prepararCorridaAtribuida(); consultarFila().catch(() => {}); });
    conexao.on('CorridaDirecionadaAguardando', () => { consultarFila().catch(() => {}); });
    // Alertas e avisos da agência chegam por aqui e aparecem sobre qualquer tela (AvisoFlutuante).
    conexao.on('AvisoMotorista', emitirAvisoRecebido);
    conexao.on('RespostaSuporteRecebida', (payload: any) => {
      buscarRespostasSuporte();
      AppOverlay.notifyMessage('suporte-' + payload.id, 'Resposta de suporte', payload.respostaAgencia || 'Sua agência respondeu.').catch(() => {});
    });
    conexao.on('CorridaCancelada', (payload: any) => {
      const atual = corridaRef.current;
      if (!atual || atual.id !== payload?.corridaId) return;
      // Cancelada pela agência: a corrida sai da tela e não soma nos ganhos.
      setCorrida(null); corridaRef.current = null; setContagem({ ativa: false, segundos: SEGUNDOS_CHAMADA, terminaEm: 0 });
      avisar('Corrida cancelada', payload?.mensagem || 'Esta corrida foi cancelada pela agência.');
    });
    conexao.on('ContaMotoristaAtualizada', (payload: any) => {
      buscarRespostasSuporte();
      if (payload?.suspenso === true) {
        setStatusOnline(false); statusOnlineRef.current = false; setCorrida(null); corridaRef.current = null;
        avisar('Conta suspensa', payload?.respostaAgencia || 'Sua conta foi suspensa pela agência. Entre em contato com a central.');
      } else if (payload?.tipoProblema === 'Conta editada') {
        avisar('Cadastro atualizado', payload?.respostaAgencia || 'A agência atualizou o seu cadastro.');
      }
    });
    // Eventos de versões antigas do servidor (lista de corridas abertas): o app não usa mais, mas não deve estranhar.
    conexao.on('NovaCorridaDisponivel', () => {});
    conexao.on('AtualizarCorridas', () => {});
    conectar();
    return () => { encerrada = true; clearTimeout(tentativa); conexao.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sem essa liberação, alguns celulares fecham o app com a tela bloqueada, e o motorista cai.
  const garantirSemRestricaoBateria = async () => {
    if (Platform.OS !== 'android') return;
    try {
      if (await AppOverlay.semRestricaoBateria()) return;
      const ultimoPedido = Number(await AsyncStorage.getItem('pedidoBateriaEm') || 0);
      if (Date.now() - ultimoPedido < 24 * 60 * 60 * 1000) return;
      await AsyncStorage.setItem('pedidoBateriaEm', String(Date.now()));
      Alert.alert('Ficar online com a tela bloqueada',
        'Para o monitoramento, o rádio e os alertas continuarem funcionando com a tela bloqueada ou com o app fechado, permita que o MIL-LIN funcione sem restrição de bateria.',
        [{ text: 'Agora não', style: 'cancel' }, { text: 'Permitir', onPress: () => { AppOverlay.pedirSemRestricaoBateria().catch(() => {}); } }]);
    } catch { /* aparelho sem essa opção */ }
  };

  const alternarStatus = async () => {
    const novo = !statusOnline;
    // Evita ficar offline por engano no meio de uma corrida.
    if (!novo && corridaRef.current) { avisar('Corrida em andamento', 'Finalize a corrida para ficar offline.'); return; }
    if (novo && !comunicacaoRef.current && !(await solicitarPermissoesGpsMotorista(true))) return;
    try {
      const resposta = await motoristaFetch('/api/Motorista/alterar-status-online', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(novo) });
      if (!resposta.ok) {
        const textoErro = await resposta.text();
        let mensagem = 'Não foi possível mudar a disponibilidade.';
        try { mensagem = JSON.parse(textoErro).mensagem || mensagem; } catch { if (textoErro) mensagem = textoErro; }
        avisar('Disponibilidade', mensagem); return;
      }
      setStatusOnline(novo); statusOnlineRef.current = novo; setCorrida(null); corridaRef.current = null;
      if (novo) {
        await enviarSinalDeVida();
        await motoristaFetch('/api/Corrida/retomar-fila', { method: 'POST' });
        await verificarCorridaAtiva();
        garantirSemRestricaoBateria();
      } else if (retornoRef.current) {
        // Offline não fica esperando retorno: o pedido sai da fila da agência.
        cancelarRetorno().catch(() => {});
      }
    } catch { avisar('Sem conexão', 'Verifique a internet e tente de novo.'); }
  };

  const embarcar = async () => {
    const atual = corridaRef.current;
    if (!atual || alterandoEtapa) return;
    setAlterandoEtapa(true);
    try {
      const resposta = await motoristaFetch('/api/Corrida/embarcar/' + atual.id, { method: 'POST' });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(dados.mensagem || 'Não foi possível confirmar o embarque.');
      setCorrida((c0: any) => c0?.id === atual.id ? { ...c0, ...dados } : c0);
    } catch (e) { avisar('Embarque', e instanceof Error ? e.message : 'Sem conexão. Tente novamente.'); }
    finally { setAlterandoEtapa(false); }
  };
  const finalizar = async () => {
    const atual = corridaRef.current;
    if (!atual || alterandoEtapa) return;
    setAlterandoEtapa(true);
    try {
      const resposta = await motoristaFetch(`/api/Corrida/finalizar/${atual.id}`, { method: 'POST' });
      if (!resposta.ok) { avisar('Finalizar corrida', 'Não foi possível finalizar. Tente de novo.'); return; }
      const dados = await resposta.json().catch(() => ({}));
      if (dados.foraDoHorario) { setStatusOnline(false); statusOnlineRef.current = false; }
      // Havendo fila, a próxima corrida entra na hora, com a contagem de 5 s. Sem fila, o app volta para o início.
      const emendou = !!dados?.proximaCorridaAtivada && await verificarCorridaAtiva();
      if (emendou) {
        const proxima = corridaRef.current;
        dizer(`Corrida finalizada. Próxima da fila: ${proxima?.passageiro || 'corrida por áudio'}.`);
      } else {
        setCorrida(null); corridaRef.current = null;
        dizer(`Corrida finalizada. ${moeda(Number(atual.valor) || 0)} somados aos ganhos de hoje.`);
      }
      consultarFila().catch(() => {});
      // Os ganhos do dia vêm do servidor: a corrida entra uma única vez.
      buscarGanhosDoDia();
    } catch { avisar('Sem conexão', 'Verifique a internet e tente de novo.'); }
    finally { setAlterandoEtapa(false); }
  };

  const noDestino = corrida?.etapa === 'Destino';
  const pedirConfirmacao = () => {
    if (!corrida) return;
    setConfirmacao(noDestino
      ? { titulo: 'Finalizar corrida?', texto: `${moeda(corrida.valor)} serão somados aos ganhos de hoje.${qtdFila > 0 ? ' A próxima corrida da fila entra em seguida.' : ''}`, rotulo: 'Finalizar', acao: finalizar }
      : { titulo: 'Confirmar embarque?', texto: 'O passageiro já embarcou?', rotulo: 'Confirmar', acao: embarcar });
  };

  // Navegação sempre em app externo (o app não tem mapa): embarque antes da coleta, destino depois do embarque.
  const endereco = corrida ? String((noDestino ? corrida.destino : corrida.busca) || '').trim() : '';
  const abrirNavegacao = async (app: 'waze' | 'maps') => {
    if (!endereco) return;
    const q = encodeURIComponent(endereco);
    // Endereços https: abrem o Waze ou o Google Maps quando instalados e, sem eles, a rota no navegador.
    const url = app === 'waze' ? `https://waze.com/ul?q=${q}&navigate=yes` : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
    try { await Linking.openURL(url); }
    catch { Share.share({ message: endereco }).catch(() => {}); }
  };

  const online = statusOnline;
  const emChamada = online && !!corrida && contagem.ativa;
  const emCorrida = online && !!corrida && !contagem.ativa;
  const avisos = qtdSuporte + (atualizacaoDisponivel ? 1 : 0);
  const alternarValor = () => setMostrarValor(atual => { AsyncStorage.setItem('mostrarGanhosMotorista', String(!atual)).catch(() => {}); return !atual; });

  const cartaoCorrida = corrida && (
    <View style={[s.bilhete, CANTOS, { backgroundColor: c.escuro }]}>
      <View style={s.entre}>
        <View style={s.linhaIcone}>
          <Ionicons name={emChamada ? 'time-outline' : noDestino ? 'flag-outline' : 'navigate-outline'} size={18} color={c.suaveSobreEscuro} />
          <Text style={[s.etapa, { color: c.suaveSobreEscuro }]}>{emChamada ? 'Chamada direcionada' : noDestino ? 'A caminho do destino' : 'Buscar passageiro'}</Text>
        </View>
        {emChamada
          ? <View accessibilityLabel={`A corrida começa em ${contagem.segundos} segundos`} style={s.relogio}><Text style={s.relogioTexto}>{contagem.segundos}s</Text></View>
          : <IconeMoto tamanho={32} />}
      </View>
      <Text style={[s.valor, { color: c.sobreEscuro }]}>{moeda(corrida.valor)}</Text>
      <View style={s.linhaIcone}>
        <Ionicons name="person-outline" size={17} color={c.suaveSobreEscuro} />
        <Text style={[s.passageiro, { color: c.sobreEscuro }]} numberOfLines={1}>{corrida.passageiro || 'Passageiro não identificado'}</Text>
        {qtdFila > 0 && <Text accessibilityLabel={qtdFila === 1 ? 'Mais uma corrida na fila' : `Mais ${qtdFila} corridas na fila`} style={s.fila}>+{qtdFila} na fila</Text>}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[s.tela, { backgroundColor: c.fundo }]} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar backgroundColor={c.fundo} barStyle="dark-content" />
      <View style={[s.cabecalho, { borderBottomColor: c.linha }]}>
        <View style={s.entre}>
          <Marca />
          <View style={s.disponibilidade}>
            <Text style={[s.rotuloOnline, { color: c.tinta }]}>{online ? 'Online' : 'Offline'}</Text>
            <Switch value={online} onValueChange={alternarStatus} disabled={!statusCarregado} accessibilityLabel="Disponibilidade"
              trackColor={{ true: c.verde, false: '#adadb4' }} thumbColor="#ffffff" />
            <Pressable accessibilityRole="button" accessibilityLabel={avisos ? `Recursos, ${avisos} novidades` : 'Recursos'} hitSlop={10} onPress={() => setMenuAberto(true)} style={s.botaoMenu}>
              <Ionicons name="menu-outline" size={28} color={c.tinta} />
              {avisos > 0 && <View style={[s.ponto, { backgroundColor: c.aviso, borderColor: c.fundo }]} />}
            </Pressable>
          </View>
        </View>
        {!comunicacao && (
          <View style={s.entre}>
            {essencial ? (
              <>
                <View style={s.linhaIcone}><Ionicons name="person-outline" size={18} color={c.suave} /><Text style={[s.resumo, { color: c.tinta }]} numberOfLines={1}>{motorista.nome || 'Motorista'}</Text></View>
                <Text style={[s.resumo, { color: c.suave }]}>{motorista.placa}</Text>
              </>
            ) : (
              <>
                <View style={s.linhaIcone}>
                  <Ionicons name="wallet-outline" size={18} color={c.suave} />
                  <Text style={[s.resumo, { color: c.suave }]}>Hoje</Text>
                  <Text style={[s.resumo, { color: c.tinta, fontFamily: fontes.negrito }]}>{mostrarValor ? moeda(valorDiario) : 'R$ ••••'}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={mostrarValor ? 'Ocultar ganhos' : 'Mostrar ganhos'} hitSlop={12} onPress={alternarValor}>
                    <Ionicons name={mostrarValor ? 'eye-outline' : 'eye-off-outline'} size={20} color={c.suave} />
                  </Pressable>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={qtdSuporte ? `Avisos, ${qtdSuporte} respostas novas` : 'Avisos'} onPress={() => abrir('notificacoes')} style={s.linhaIcone} hitSlop={8}>
                  <View>
                    <Ionicons name="notifications-outline" size={19} color={c.tinta} />
                    {/* Novidade não lida: bolinha vermelha no sino. */}
                    {qtdSuporte > 0 && <View style={[s.pontoSino, { backgroundColor: c.aviso, borderColor: c.fundo }]} />}
                  </View>
                  <Text style={[s.resumo, { color: c.tinta, fontFamily: fontes.forte }]}>Avisos</Text>
                </Pressable>
              </>
            )}
          </View>
        )}
      </View>
      <FaixaRadioGeral />

      {/* Conta só de comunicação: a tela principal é a lista de contatos e conversas. */}
      {comunicacao ? (
        <EvitaTeclado style={{ flex: 1, backgroundColor: c.campo }}>
          <WebPwaNotice corPrimaria={c.escuro} />
          {(!online || ocupado) && <Text style={[s.faixa, { backgroundColor: c.campo, color: c.suave }]}>{ocupado ? 'Você está ocupado · em Configurações você escolhe o que recebe assim' : 'Você está offline · em Configurações você escolhe o que recebe assim'}</Text>}
          <ChatColegas embutido />
        </EvitaTeclado>
      ) : (
        <ScrollView contentContainerStyle={s.conteudo}>
          <WebPwaNotice corPrimaria={c.escuro} />
          {(emChamada || emCorrida) ? (
            <View style={s.corrida}>
              {cartaoCorrida}
              {corrida.audioId ? (
                // Corrida por áudio: as instruções estão na gravação da agência (não é o rádio) e podem ser ouvidas de novo.
                <View style={s.audio}>
                  <PlayerAudio audioId={corrida.audioId} duracaoMs={corrida.duracaoAudioMs} grande />
                </View>
              ) : (
                <>
                  <View style={s.paradas}>
                    <View style={s.parada}>
                      <View style={s.trilho}>
                        <View style={[s.marcaParada, { borderColor: noDestino ? c.verde : c.tinta }]} />
                        {[0, 1, 2, 3, 4, 5].map(i => <View key={i} style={[s.pontilhado, { backgroundColor: c.borda }]} />)}
                      </View>
                      <View style={s.textoParada}>
                        <View style={s.entre}><Text style={[s.rotuloParada, { color: c.suave }]}>{noDestino ? 'Embarque confirmado' : 'Embarque'}</Text>{noDestino && <Ionicons name="checkmark" size={17} color={c.suave} />}</View>
                        <Text style={[s.endereco, { color: noDestino ? c.suave : c.tinta }]}>{corrida.busca || 'Sem endereço'}</Text>
                      </View>
                    </View>
                    <View style={s.parada}>
                      <View style={s.trilho}><View style={[s.marcaParada, s.marcaDestino, { borderColor: c.tinta, backgroundColor: c.tinta }]} /></View>
                      <View style={s.textoParada}>
                        <Text style={[s.rotuloParada, { color: c.suave }]}>Destino</Text>
                        <Text style={[s.endereco, { color: c.tinta }]}>{corrida.destino || 'Sem endereço'}</Text>
                      </View>
                    </View>
                  </View>
                  {emCorrida && !!endereco && (
                    <View style={s.navegacao}>
                      <Botao compacto titulo="Waze" icone="navigate-outline" rotulo={`Abrir ${noDestino ? 'o destino' : 'o embarque'} no Waze`} onPress={() => abrirNavegacao('waze')} estilo={s.metade} />
                      <Botao compacto titulo="Maps" icone="map-outline" rotulo={`Abrir ${noDestino ? 'o destino' : 'o embarque'} no Google Maps`} onPress={() => abrirNavegacao('maps')} estilo={s.metade} />
                    </View>
                  )}
                </>
              )}
              <View style={s.acoes}>
                <PedidoDeRadio />
                {emChamada
                  ? <Botao tipo="escuro" titulo="Iniciar corrida agora" onPress={() => setContagem({ ativa: false, segundos: SEGUNDOS_CHAMADA, terminaEm: 0 })} />
                  : <Botao tipo="escuro" titulo={alterandoEtapa ? 'Salvando…' : noDestino ? 'Finalizar corrida' : 'Passageiro embarcado'} icone={noDestino ? 'flag-outline' : 'checkmark'} desabilitado={alterandoEtapa} onPress={pedirConfirmacao} />}
              </View>
            </View>
          ) : (
            <View style={s.espera}>
              <RadarInicio ativo={online} />
              <View style={s.esperaTextos}>
                <Text accessibilityRole="header" style={[t.h1, s.tituloEspera]}>
                  {!statusCarregado ? 'Carregando…' : !online ? 'Você está offline' : essencial ? 'Monitoramento ativo' : 'Aguardando a agência'}
                </Text>
                <Text style={[t.p, { textAlign: 'center' }]}>
                  {!online ? 'Localização pausada' : [agencia, motorista.placa].filter(Boolean).join(' • ')}
                </Text>
              </View>
              {statusCarregado && (online ? <PedidoDeRadio destaque /> : <Botao tipo="escuro" titulo="Ficar online" onPress={alternarStatus} estilo={s.largo} />)}
            </View>
          )}
        </ScrollView>
      )}

      <Folha visivel={menuAberto} titulo="Recursos" onFechar={() => setMenuAberto(false)}>
        <Text style={t.p}>{[motorista.nome, motorista.placa].filter(Boolean).join(' • ') || agencia}</Text>
        {comunicacao ? (
          <View style={[s.itemOcupado, { borderBottomColor: c.linha }]}>
            <Ionicons name="hand-left-outline" size={21} color={c.tinta} />
            <Text style={[s.textoOcupado, { color: c.tinta }]}>Ocupado</Text>
            <Switch value={ocupado} disabled={salvandoOcupado} onValueChange={alternarOcupado} trackColor={{ true: c.verde, false: c.borda }} thumbColor="#ffffff" accessibilityLabel="Ficar ocupado no rádio" />
          </View>
        ) : online && <View style={{ marginBottom: 4 }}><PedidoDeRadio /></View>}
        {!essencial && !comunicacao && <ItemMenu icone="wallet-outline" titulo="Financeiro" onPress={() => abrir('financeiro')} />}
        {(!essencial || comunicacao) && <ItemMenu icone="notifications-outline" titulo={avisos ? `Notificações e suporte (${avisos})` : 'Notificações e suporte'} onPress={() => abrir('notificacoes')} />}
        {(!essencial || comunicacao) && <ItemMenu icone="options-outline" titulo="Configurações" onPress={() => abrir('configuracoes')} />}
        <ItemMenu icone="log-out-outline" titulo="Sair" onPress={fazerLogout} />
      </Folha>

      <Folha visivel={!!confirmacao} titulo={confirmacao?.titulo || ''} onFechar={() => setConfirmacao(null)}>
        <Text style={t.p}>{confirmacao?.texto}</Text>
        <View style={s.navegacao}>
          <Botao compacto titulo="Voltar" onPress={() => setConfirmacao(null)} estilo={s.metade} />
          <Botao compacto tipo="escuro" titulo={confirmacao?.rotulo || 'Confirmar'} onPress={() => { const acao = confirmacao?.acao; setConfirmacao(null); acao?.(); }} estilo={s.metade} />
        </View>
      </Folha>
      <Folha visivel={!!aviso} titulo={aviso?.titulo || ''} onFechar={() => setAviso(null)}>
        <Text style={t.p}>{aviso?.texto}</Text>
        <Botao tipo="escuro" titulo="Entendi" onPress={() => setAviso(null)} />
      </Folha>
      {!!recado && (
        <View pointerEvents="none" style={s.recadoArea}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={s.recado}>{recado}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1 },
  cabecalho: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 12, borderBottomWidth: 1 },
  entre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  disponibilidade: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rotuloOnline: { fontFamily: fontes.forte, fontSize: 15 },
  botaoMenu: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  ponto: { position: 'absolute', top: 8, right: 6, width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  pontoSino: { position: 'absolute', top: -3, right: -4, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  linhaIcone: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  resumo: { fontFamily: fontes.medio, fontSize: 15 },
  faixa: { fontFamily: fontes.texto, fontSize: 12, paddingVertical: 8, paddingHorizontal: 14, textAlign: 'center' },
  conteudo: { flexGrow: 1, padding: 20, paddingBottom: 28 },
  espera: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 26, paddingVertical: 12 },
  esperaTextos: { gap: 7, alignItems: 'center' },
  tituloEspera: { fontSize: 27, lineHeight: 30, textAlign: 'center' },
  largo: { alignSelf: 'stretch' },
  corrida: { flex: 1, gap: 14 },
  bilhete: { paddingHorizontal: 22, paddingTop: 20, paddingBottom: 21, gap: 10 },
  etapa: { fontFamily: fontes.medio, fontSize: 16 },
  relogio: { width: 58, height: 58, borderRadius: 29, borderWidth: 3, borderColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  fila: { marginLeft: 'auto', borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', borderRadius: 30, paddingHorizontal: 10, paddingVertical: 3, color: '#ffffff', fontFamily: fontes.forte, fontSize: 12, overflow: 'hidden' },
  relogioTexto: { color: '#fff', fontFamily: fontes.negrito, fontSize: 18, fontVariant: ['tabular-nums'] },
  valor: { fontFamily: fontes.titulo, fontSize: 44, letterSpacing: -1, lineHeight: 48 },
  passageiro: { fontFamily: fontes.medio, fontSize: 17, flexShrink: 1 },
  audio: { paddingVertical: 10, paddingHorizontal: 2 },
  paradas: { marginHorizontal: 4, marginVertical: 3 },
  parada: { flexDirection: 'row', gap: 14 },
  // Trilho da esquerda: o marcador de cada parada e a linha pontilhada que liga o embarque ao destino.
  trilho: { width: 16, alignItems: 'center', gap: 3, paddingTop: 3 },
  marcaParada: { width: 16, height: 16, borderRadius: 8, borderWidth: 4, backgroundColor: '#ffffff', marginBottom: 2 },
  marcaDestino: { borderRadius: 4 },
  pontilhado: { width: 2, height: 2, borderRadius: 1 },
  textoParada: { flex: 1, paddingBottom: 16 },
  rotuloParada: { fontFamily: fontes.texto, fontSize: 14 },
  endereco: { fontFamily: fontes.forte, fontSize: 17, lineHeight: 23, marginTop: 4 },
  navegacao: { flexDirection: 'row', gap: 10 },
  metade: { flex: 1 },
  acoes: { gap: 10, marginTop: 'auto' },
  recadoArea: { position: 'absolute', left: 16, right: 16, bottom: '10%', alignItems: 'center' },
  recado: { backgroundColor: '#14141a', color: '#ffffff', fontFamily: fontes.medio, fontSize: 15, lineHeight: 21, textAlign: 'center', paddingVertical: 11, paddingHorizontal: 16, borderRadius: 10, overflow: 'hidden', maxWidth: 420 },
  itemOcupado: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1 },
  textoOcupado: { flex: 1, fontFamily: fontes.medio, fontSize: 16 },
});
