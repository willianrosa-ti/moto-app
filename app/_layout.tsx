import { Stack, useRouter } from 'expo-router';
import { useFonts } from 'expo-font';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import NativeAppSetup from '../components/NativeAppSetup';
import ChatMotorista from '../components/ChatMotorista';
import AvisoFlutuante from '../components/AvisoFlutuante';
import RadioProvider from '../components/RadioProvider';
import { ARQUIVOS_FONTE } from '../components/wr';
import { useAgenciaComunicacao } from '../services/agenciaComunicacao';
import { observarSessaoEncerrada } from '../services/motoristaApi';
import AppOverlay from '../native/AppOverlay';

// Conversas livres só existem nas contas de comunicação. No MIL-LIN de moto-táxi o motorista fala com a agência pelo
// rádio (quando ela chama), recebe alertas e avisos e escreve ao suporte.
function ConversasComunicacao() {
  return useAgenciaComunicacao() ? <ChatMotorista /> : null;
}

// A sessão acabou neste aparelho (a conta foi aberta em outro celular, por exemplo): em qualquer conta, o app para o
// serviço em segundo plano e volta para a tela de entrar, que mostra o motivo.
function SaidaPelaSessao() {
  const router = useRouter();
  useEffect(() => observarSessaoEncerrada(() => {
    AppOverlay.stopRideMonitor().catch(() => {});
    router.replace('/');
  }), [router]);
  return null;
}

export default function Layout() {
  // Archivo (identidade WR). Se a fonte não carregar, o app segue com a fonte do aparelho.
  const [fontesProntas, erroFontes] = useFonts(ARQUIVOS_FONTE);
  if (!fontesProntas && !erroFontes) return null;
  return (
    <SafeAreaProvider>
      <RadioProvider>
      <NativeAppSetup />
      <Stack
        screenOptions={{
          headerShown: false,
        }}
      />
      <ConversasComunicacao />
      <SaidaPelaSessao />
      <AvisoFlutuante />
      </RadioProvider>
    </SafeAreaProvider>
  );
}
