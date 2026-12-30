import { NativeModules, Platform } from 'react-native';

type SuporteSobreposicao = {
  isSupported: boolean;
};

type PermissaoSobreposicao = {
  granted: boolean;
};

type PedidoPermissaoSobreposicao = {
  granted?: boolean;
  openedSettings?: boolean;
  fallback?: string;
};

type AppOverlayNativeModule = {
  isSupported: () => Promise<SuporteSobreposicao>;
  hasPermission: () => Promise<PermissaoSobreposicao>;
  requestPermission: () => Promise<PedidoPermissaoSobreposicao>;
  showOverlay: (label: string) => Promise<void>;
  hideOverlay: () => Promise<void>;
  resetOverlay?: () => Promise<void>;
  playBuzina: () => Promise<void>;
  startRideMonitor: (token: string, apiBase: string, refreshToken: string, radarAtivo: boolean, comunicacaoOnline: boolean) => Promise<void>;
  notifyMessage: (id: string, title: string, text: string) => Promise<void>;
  startRadioAudio: () => Promise<void>;
  tocarBipeRadio: () => Promise<number>;
  semRestricaoBateria: () => Promise<boolean>;
  pedirSemRestricaoBateria: () => Promise<boolean>;
  tocarAlertaRadio: (chave: string) => Promise<boolean>;
  stopRadioAudio: () => Promise<void>;
  stopRideMonitor: () => Promise<void>;
  setRideMonitorForeground: (appEmPrimeiroPlano: boolean) => Promise<void>;
};

const moduloNativo = NativeModules.AppOverlay as AppOverlayNativeModule | undefined;
const mensagensNotificadas = new Set<string>();
let balaoBloqueado = false;
// O app pediu o balão (a permissão foi dada). Quem decide a hora de desenhar é o Android: só com o app fora da tela.
let balaoPedido = false;

const AppOverlay = {
  async tocarAlertaRadio(chave: string) { return Platform.OS === 'android' && moduloNativo?.tocarAlertaRadio ? moduloNativo.tocarAlertaRadio(chave) : false; },
  async tocarBipeRadio() { return Platform.OS === 'android' && moduloNativo?.tocarBipeRadio ? moduloNativo.tocarBipeRadio() : 0; },
  async semRestricaoBateria() { return Platform.OS !== 'android' || !moduloNativo?.semRestricaoBateria ? true : moduloNativo.semRestricaoBateria(); },
  async pedirSemRestricaoBateria() { return Platform.OS === 'android' && moduloNativo?.pedirSemRestricaoBateria ? moduloNativo.pedirSemRestricaoBateria() : false; },
  async startRadioAudio() { if (Platform.OS === 'android' && moduloNativo?.startRadioAudio) await moduloNativo.startRadioAudio(); },
  async stopRadioAudio() { if (Platform.OS === 'android' && moduloNativo?.stopRadioAudio) await moduloNativo.stopRadioAudio(); },
  async isSupported() {
    if (Platform.OS !== 'android' || !moduloNativo) {
      return { isSupported: false };
    }

    return moduloNativo.isSupported();
  },

  async hasPermission() {
    if (Platform.OS !== 'android' || !moduloNativo) {
      return { granted: false };
    }

    return moduloNativo.hasPermission();
  },

  async requestPermission() {
    if (Platform.OS !== 'android' || !moduloNativo) {
      return { granted: false };
    }

    return moduloNativo.requestPermission();
  },

  // Balão de voltar ao app (bola preta com a moto branca): aparece só quando o motorista sai do app.
  async showOverlay(label = 'MIL-LIN') {
    if (Platform.OS !== 'android' || !moduloNativo) return;
    balaoPedido = true;
    if (balaoBloqueado) return;
    await moduloNativo.showOverlay(label);
  },

  // Durante a contagem da chamada nada fica por cima da tela, nem o balão de voltar ao app.
  async bloquearBalao(bloquear: boolean) {
    balaoBloqueado = bloquear;
    if (Platform.OS !== 'android' || !moduloNativo) return;
    if (bloquear) await moduloNativo.hideOverlay();
    else if (balaoPedido) await moduloNativo.showOverlay('MIL-LIN');
  },

  async hideOverlay() {
    balaoPedido = false;
    if (Platform.OS !== 'android' || !moduloNativo) return;
    await moduloNativo.hideOverlay();
  },

  // O motorista ligou o app de novo: o balão fechado no "x" volta a aparecer e recomeça no lugar de origem.
  async reiniciarBalao() {
    if (Platform.OS !== 'android' || !moduloNativo?.resetOverlay) return;
    await moduloNativo.resetOverlay();
  },

  async playBuzina() {
    if (Platform.OS !== 'android') return false;
    if (!moduloNativo) {
      throw new Error('Modulo nativo AppOverlay indisponivel.');
    }

    await moduloNativo.playBuzina();
    return true;
  },

  async startRideMonitor(token: string, apiBase: string, refreshToken = '', radarAtivo = true, comunicacaoOnline = false) {
    if (Platform.OS !== 'android' || !moduloNativo) return;
    await moduloNativo.startRideMonitor(token, apiBase, refreshToken, radarAtivo, comunicacaoOnline);
  },

  async notifyMessage(id: string, title: string, text: string) {
    if (Platform.OS === 'android' && moduloNativo?.notifyMessage) {
      await moduloNativo.notifyMessage(id, title, text);
    } else if (Platform.OS === 'web' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      if (mensagensNotificadas.has(id)) return;
      const destino = id.startsWith('radio-') ? '/radar?radio=1' : id.startsWith('direta-') ? `/radar?colega=${encodeURIComponent(id.split('-')[1])}` : id.startsWith('suporte-') ? '/radar/notificacoes' : '/radar?chat=1';
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration) {
        const tag = `chat-${id}`;
        if (!(await registration.getNotifications({ tag })).length) await registration.showNotification(title, { body: text, tag, data: { url: destino } });
      } else {
        const aviso = new Notification(title, { body: text, tag: `chat-${id}` });
        aviso.onclick = () => { window.focus(); window.location.assign(destino); aviso.close(); };
      }
      mensagensNotificadas.add(id);
      if (mensagensNotificadas.size > 500) mensagensNotificadas.delete(mensagensNotificadas.values().next().value!);
    }
  },

  async stopRideMonitor() {
    if (Platform.OS !== 'android' || !moduloNativo) return;
    await moduloNativo.stopRideMonitor();
  },

  async setRideMonitorForeground(appEmPrimeiroPlano: boolean) {
    if (Platform.OS !== 'android' || !moduloNativo) return;
    await moduloNativo.setRideMonitorForeground(appEmPrimeiroPlano);
  },
};

export default AppOverlay;
