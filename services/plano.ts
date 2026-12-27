import { useEffect, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Plano da agência (vem no acesso do motorista). 0 Essencial: disponibilidade, monitoramento, alertas da agência e
// solicitação de rádio. 1 Avançado e 2 Pro: também corridas direcionadas, ganhos, avisos, suporte e configurações.
// Conta antiga ou plano desconhecido não é rebaixado: só "Essencial" e "Avançado" escritos no cadastro limitam o app.
export function nivelPlano(texto?: string | null) {
  const plano = String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (plano.includes('essencial')) return 0;
  if (plano.includes('avancado')) return 1;
  return 2;
}

export async function guardarPlano(texto?: string | null) {
  await AsyncStorage.setItem('planoAgencia', String(texto || ''));
  DeviceEventEmitter.emit('planoAgencia', nivelPlano(texto));
}

export function usePlano() {
  const [nivel, setNivel] = useState(2);
  useEffect(() => {
    AsyncStorage.getItem('planoAgencia').then(v => setNivel(nivelPlano(v))).catch(() => {});
    const sub = DeviceEventEmitter.addListener('planoAgencia', (n: number) => setNivel(n));
    return () => sub.remove();
  }, []);
  return { nivel, essencial: nivel === 0 };
}
