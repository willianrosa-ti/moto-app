import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter, Modal, ScrollView, StyleSheet, Text, Vibration, View } from 'react-native';
import { avisoValido, buscarAvisos, marcarAvisoVisto, observarAvisos, type AvisoMotorista } from '../services/avisos';
import IconeRadio from './IconeRadio';
import { useRadio } from './RadioProvider';
import { Botao, CANTOS, fontes, useWr } from './wr';

const hora = (valor: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(valor) ? valor : `${valor}Z`).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const ALERTA_SEM_TEXTO = 'A agência está chamando você. Solicite o retorno pelo rádio.';

// Alerta da agência: aparece sobre qualquer tela do app (início, corrida, financeiro…), com a mensagem, "Entendi" e
// "Solicitar rádio". Não muda a etapa em que o motorista está nem mexe numa solicitação de rádio já aberta.
// Os textos valem 24 horas: aviso mais antigo não é mostrado.
export default function AvisoFlutuante() {
  const { c } = useWr();
  const pathname = usePathname();
  const ativo = pathname.startsWith('/radar');
  const { retorno, solicitarRetorno } = useRadio();
  const [fila, setFila] = useState<AvisoMotorista[]>([]);
  const [agencia, setAgencia] = useState('Agência');
  const [erro, setErro] = useState('');
  const [pedindo, setPedindo] = useState(false);
  const fechadosRef = useRef(new Set<number>());
  const pendentesRef = useRef(new Set<number>());
  const consultandoRef = useRef(false);
  const filaRef = useRef<AvisoMotorista[]>([]);
  filaRef.current = fila;

  const adicionar = useCallback((avisos: AvisoMotorista[]) => {
    setFila(atual => {
      const ids = new Set(atual.map(a => a.id));
      const novos = avisos.filter(a => !a.vistoEm && avisoValido(a) && !fechadosRef.current.has(a.id) && !ids.has(a.id));
      // Chegou o texto do alerta: ele toma o lugar do alerta sem texto (id negativo) que estava na tela.
      const base = novos.length ? atual.filter(a => a.id > 0) : atual;
      return novos.length ? [...base, ...novos].sort((x, y) => x.id - y.id) : atual;
    });
  }, []);
  const confirmarLeitura = useCallback((id: number) => {
    if (id <= 0) return;
    pendentesRef.current.add(id);
    marcarAvisoVisto(id).then(() => { pendentesRef.current.delete(id); }).catch(() => {});
  }, []);
  const sincronizar = useCallback(async () => {
    if (consultandoRef.current) return;
    consultandoRef.current = true;
    pendentesRef.current.forEach(confirmarLeitura);
    try {
      const dados = await buscarAvisos();
      setAgencia(dados.nomeAgencia || 'Agência');
      adicionar(dados.avisos);
    } catch { /* Sem conexão: tenta de novo no próximo ciclo. */ }
    finally { consultandoRef.current = false; }
  }, [adicionar, confirmarLeitura]);

  useEffect(() => {
    if (!ativo) { setFila([]); return; }
    AsyncStorage.getItem('nomeAgencia').then(n => { if (n?.trim()) setAgencia(n.trim()); }).catch(() => {});
    sincronizar();
    const parar = observarAvisos(aviso => { adicionar([aviso]); Vibration.vibrate(400); });
    // Alerta sem texto (painel antigo): espera um instante pelo texto; se não vier, mostra a chamada da agência.
    let espera: ReturnType<typeof setTimeout> | undefined;
    const alerta = DeviceEventEmitter.addListener('alertaAgencia', (a?: { id?: string; em?: string }) => {
      clearTimeout(espera);
      espera = setTimeout(() => {
        if (filaRef.current.length) return;
        setFila([{ id: -Date.now(), texto: ALERTA_SEM_TEXTO, criadoEm: a?.em || new Date().toISOString() }]);
      }, 2500);
      sincronizar();
    });
    const intervalo = setInterval(() => { if (AppState.currentState === 'active') sincronizar(); }, 20000);
    const estado = AppState.addEventListener('change', s => { if (s === 'active') sincronizar(); });
    return () => { parar(); alerta.remove(); clearTimeout(espera); clearInterval(intervalo); estado.remove(); };
  }, [ativo, sincronizar, adicionar]);

  const atual = fila.find(a => avisoValido(a));
  const fechar = () => {
    if (!atual) return;
    fechadosRef.current.add(atual.id);
    setFila(lista => lista.filter(a => a.id !== atual.id));
    setErro('');
    confirmarLeitura(atual.id);
  };
  const pedirRadio = async () => {
    setPedindo(true); setErro('');
    try { await solicitarRetorno(); fechar(); }
    catch (e) { setErro((e as Error).message || 'Não foi possível enviar a solicitação. Tente de novo.'); }
    finally { setPedindo(false); }
  };

  if (!ativo || !atual) return null;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      <View style={[s.fundo, { backgroundColor: c.veu }]}>
        <View style={[s.cartao, CANTOS, { backgroundColor: c.painel }]} accessibilityRole="alert" accessibilityViewIsModal>
          <Text accessibilityRole="header" style={[s.titulo, { color: c.tinta }]}>Alerta da agência</Text>
          <View style={[s.icone, { backgroundColor: c.roxoClaro }]}><Ionicons name="notifications-outline" size={34} color={c.roxo} /></View>
          <ScrollView style={s.rolagem} contentContainerStyle={s.rolagemConteudo}>
            <Text style={[s.texto, { color: c.tinta }]} selectable>{atual.texto}</Text>
          </ScrollView>
          <Text style={[s.rodape, { color: c.suave }]}>{agencia} • {hora(atual.criadoEm)}{fila.length > 1 ? ` • mais ${fila.length - 1}` : ''}</Text>
          {!!retorno && <Text style={[s.rodape, { color: c.suave }]}>Solicitação de rádio enviada · aguardando retorno da agência</Text>}
          {!!erro && <Text accessibilityRole="alert" style={[s.rodape, { color: c.vermelho, fontFamily: fontes.forte }]}>{erro}</Text>}
          <View style={s.acoes}>
            <Botao compacto titulo="Entendi" onPress={fechar} estilo={s.acao} />
            {!retorno && <Botao compacto tipo="escuro" titulo={pedindo ? 'Enviando…' : 'Solicitar rádio'} desabilitado={pedindo} onPress={pedirRadio} estilo={s.acao}
              esquerda={<IconeRadio tamanho={18} cor={c.sobreBotao} />} />}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fundo: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
  cartao: { width: '100%', maxWidth: 440, paddingHorizontal: 22, paddingTop: 20, paddingBottom: 22, alignItems: 'center', gap: 12 },
  titulo: { alignSelf: 'stretch', fontFamily: fontes.titulo, fontSize: 23, letterSpacing: -0.4 },
  icone: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  rolagem: { maxHeight: 300, alignSelf: 'stretch' },
  rolagemConteudo: { paddingVertical: 2 },
  texto: { fontFamily: fontes.negrito, fontSize: 19, lineHeight: 26, textAlign: 'center' },
  rodape: { fontFamily: fontes.texto, fontSize: 13, textAlign: 'center' },
  acoes: { flexDirection: 'row', gap: 10, alignSelf: 'stretch', marginTop: 6 },
  acao: { flex: 1 },
});
