import { Ionicons } from '@expo/vector-icons';
import { Audio, type AVPlaybackStatus } from 'expo-av';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatarDuracao, obterUriAudio } from '../services/audioMotorista';
import { observarMicrofone, radioOcupado } from '../services/radio/audioFocus';

// Cada toque no play toca o áudio uma vez, do início ao fim; para ouvir de novo, toca-se no play outra vez.
// grande: o tocador da corrida por áudio (botão redondo preto, a onda que vai escurecendo e o tempo que resta).
type Props = { audioId: string; duracaoMs?: number | null; grande?: boolean; cor?: string; rotulo?: string };
// Alturas das 39 barras da onda (o mesmo desenho da prévia).
const BARRAS = Array.from({ length: 39 }, (_, n) => 7 + Math.round(Math.abs(Math.sin(n * 4.48) * Math.sin(n * 0.36)) * 21));

export default function PlayerAudio({ audioId, duracaoMs, grande = false, cor = '#047857', rotulo = 'Instruções da agência' }: Props) {
  const [estado, setEstado] = useState<'parado' | 'carregando' | 'tocando' | 'erro'>('parado');
  const [posicao, setPosicao] = useState(0);
  const [duracao, setDuracao] = useState(duracaoMs || 0);
  const somRef = useRef<Audio.Sound | null>(null);
  const montadoRef = useRef(true);
  useEffect(() => observarMicrofone((tipo: string | null) => { if (tipo === 'radio') { somRef.current?.pauseAsync().catch(() => {}); setEstado('parado'); } }), []);

  // Guarda o áudio no celular assim que ele aparece, mesmo antes de ser ouvido.
  useEffect(() => { obterUriAudio(audioId).catch(() => {}); }, [audioId]);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      somRef.current?.unloadAsync().catch(() => {});
      somRef.current = null;
    };
  }, [audioId]);

  const aoAtualizar = useCallback((status: AVPlaybackStatus) => {
    if (!status.isLoaded || !montadoRef.current) return;
    setPosicao(status.positionMillis);
    if (status.durationMillis) setDuracao(status.durationMillis);
    if (status.didJustFinish) {
      // stopAsync encerra a reprodução e volta ao início; só setPositionAsync(0) faria o áudio recomeçar sozinho.
      somRef.current?.stopAsync().catch(() => {});
      setEstado('parado');
      setPosicao(0);
    }
  }, []);

  const alternar = useCallback(async () => {
    if (estado === 'carregando' || radioOcupado()) return;
    try {
      if (estado === 'tocando') {
        await somRef.current?.pauseAsync();
        setEstado('parado');
        return;
      }
      if (!somRef.current) {
        setEstado('carregando');
        const uri = await obterUriAudio(audioId);
        const { sound } = await Audio.Sound.createAsync({ uri }, { progressUpdateIntervalMillis: 250 }, aoAtualizar);
        if (!montadoRef.current) { await sound.unloadAsync(); return; }
        somRef.current = sound;
      }
      if (radioOcupado()) return;
      await somRef.current.playAsync();
      setEstado('tocando');
    } catch {
      if (montadoRef.current) setEstado('erro');
    }
  }, [audioId, estado, aoAtualizar]);

  const tempo = estado === 'tocando' || posicao > 0 ? `${formatarDuracao(posicao)} / ${formatarDuracao(duracao)}` : formatarDuracao(duracao);
  const icone = estado === 'tocando' ? 'pause' : estado === 'erro' ? 'refresh' : 'play';

  if (grande) {
    const tocado = duracao ? Math.min(1, posicao / duracao) : 0;
    const resta = estado === 'tocando' || posicao > 0 ? Math.max(0, duracao - posicao) : duracao;
    return (
      <View style={styles.grande}>
        <Pressable accessibilityRole="button" accessibilityLabel={estado === 'tocando' ? 'Pausar áudio da corrida' : estado === 'erro' ? 'Tentar ouvir de novo' : 'Ouvir áudio da corrida'} onPress={alternar} hitSlop={8}
          style={({ pressed }) => [styles.botaoGrande, pressed && { opacity: 0.7 }]}>
          {estado === 'carregando' ? <ActivityIndicator color="#fff" /> : <Ionicons name={icone} size={24} color="#fff" style={icone === 'play' ? { marginLeft: 3 } : undefined} />}
        </Pressable>
        <View style={styles.faixaGrande}>
          <Text numberOfLines={1} style={styles.rotuloGrande}>{estado === 'erro' ? 'Áudio indisponível. Toque para tentar.' : rotulo}</Text>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.onda}>
            {BARRAS.map((altura, i) => <View key={i} style={[styles.barraOnda, { height: altura, backgroundColor: i / BARRAS.length < tocado ? '#141416' : '#bebec6' }]} />)}
          </View>
        </View>
        <Text style={styles.tempoGrande}>{formatarDuracao(resta)}</Text>
      </View>
    );
  }

  return (
    <View style={styles.pequeno}>
      <Pressable accessibilityRole="button" accessibilityLabel={estado === 'tocando' ? 'Pausar áudio' : 'Ouvir áudio'} onPress={alternar} hitSlop={8}
        style={[styles.botaoPequeno, { backgroundColor: cor }]}>
        {estado === 'carregando' ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name={icone} size={20} color="#fff" />}
      </Pressable>
      <View style={styles.trilha}><View style={[styles.progresso, { backgroundColor: cor, width: `${duracao ? Math.min(100, (posicao / duracao) * 100) : 0}%` }]} /></View>
      <Text style={styles.tempoPequeno}>{estado === 'erro' ? 'Indisponível' : tempo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grande: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 68 },
  botaoGrande: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#0e0e10', alignItems: 'center', justifyContent: 'center' },
  faixaGrande: { flex: 1, minWidth: 0 },
  rotuloGrande: { fontFamily: 'Archivo-SemiBold', fontSize: 15, color: '#141416' },
  onda: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 30, marginTop: 6 },
  barraOnda: { flex: 1, borderRadius: 3 },
  tempoGrande: { fontFamily: 'Archivo-Regular', fontSize: 14, color: '#141416', fontVariant: ['tabular-nums'] },
  pequeno: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200 },
  botaoPequeno: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  trilha: { flex: 1, height: 4, borderRadius: 2, backgroundColor: '#cbd5e1', overflow: 'hidden' },
  progresso: { height: 4 },
  tempoPequeno: { fontSize: 12, color: '#475569', minWidth: 34, textAlign: 'right' },
});
