import { motoristaFetch } from './motoristaApi';

export type AvisoMotorista = { id: number; texto: string; criadoEm: string; vistoEm?: string | null; nomeAgencia?: string | null };

// A conexão em tempo real do chat repassa os avisos recebidos para quem estiver observando.
const ouvintes = new Set<(aviso: AvisoMotorista) => void>();

// O mesmo aviso pode chegar por mais de uma conexão (radar e conversas): cada um é entregue uma vez só.
const entregues = new Set<number>();
export function emitirAvisoRecebido(aviso: AvisoMotorista) {
  if (!aviso || entregues.has(aviso.id)) return;
  entregues.add(aviso.id);
  if (entregues.size > 200) entregues.delete(entregues.values().next().value!);
  ouvintes.forEach(ouvinte => ouvinte(aviso));
}

// Os textos da agência (alertas e avisos) valem por 24 horas a partir do envio; depois disso somem do app.
export const VALIDADE_AVISO_MS = 24 * 60 * 60 * 1000;
export function avisoValido(aviso: Pick<AvisoMotorista, 'criadoEm'>, agora = Date.now()) {
  const criado = Date.parse(/Z|[+-]\d\d:\d\d$/.test(aviso.criadoEm) ? aviso.criadoEm : `${aviso.criadoEm}Z`);
  return Number.isFinite(criado) && agora - criado < VALIDADE_AVISO_MS;
}

// A resposta da agência a um chamado também some 24 horas depois de enviada (ou do chamado, se ela vier sem data).
// As datas do suporte vêm no horário de Brasília, sem fuso: valem como o horário do celular.
export function respostaValida(item: { dataResposta?: string | null; dataEnvio?: string | null }, agora = Date.now()) {
  const base = item.dataResposta || item.dataEnvio;
  if (!base) return true;
  const quando = new Date(base).getTime();
  return !Number.isFinite(quando) || agora - quando < VALIDADE_AVISO_MS;
}

export function observarAvisos(ouvinte: (aviso: AvisoMotorista) => void) {
  ouvintes.add(ouvinte);
  return () => { ouvintes.delete(ouvinte); };
}

export async function buscarAvisos(): Promise<{ nomeAgencia: string; avisos: AvisoMotorista[] }> {
  const resposta = await motoristaFetch('/api/Avisos/meus');
  if (!resposta.ok) throw new Error('Não foi possível carregar os avisos.');
  const dados = await resposta.json();
  return { nomeAgencia: dados.nomeAgencia || 'Agência', avisos: Array.isArray(dados.avisos) ? dados.avisos : [] };
}

export async function marcarAvisoVisto(id: number) {
  const resposta = await motoristaFetch(`/api/Avisos/${id}/visto`, { method: 'POST' });
  if (!resposta.ok && resposta.status !== 404) throw new Error('Não foi possível confirmar a leitura do aviso.');
}
