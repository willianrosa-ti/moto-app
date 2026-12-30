import AsyncStorage from '@react-native-async-storage/async-storage';

// Meta diária: quanto o motorista quer fazer por dia. Fica guardada neste celular, separada por conta.
const CHAVE = 'metaDiariaMotorista';
export const META_MAXIMA = 99999;

// "150", "150,50" e "R$ 1.200,00" viram número. Sem valor, zero ou valor fora do limite = sem meta.
export function lerMeta(texto: string): number | null {
  const limpo = String(texto ?? '').replace(/[^\d.,]/g, '');
  if (!limpo) return null;
  // A vírgula separa os centavos. Sem vírgula, um ponto seguido de 1 ou 2 números no fim também são centavos.
  const numero = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : /\.\d{1,2}$/.test(limpo) ? limpo.replace(/\.(?=.*\.)/g, '') : limpo.replace(/\./g, '');
  const valor = Math.round(Number(numero) * 100) / 100;
  return Number.isFinite(valor) && valor > 0 && valor <= META_MAXIMA ? valor : null;
}

export type ResumoMeta = { meta: number; feito: number; falta: number; passou: number; fracao: number; batida: boolean };

// Quanto falta hoje para a meta, ou quanto o motorista já passou dela.
export function resumoMeta(meta: number, ganhoHoje: number): ResumoMeta {
  const feito = Math.max(0, Number(ganhoHoje) || 0);
  const centavos = (n: number) => Math.round(n * 100) / 100;
  return {
    meta, feito,
    falta: Math.max(0, centavos(meta - feito)),
    passou: Math.max(0, centavos(feito - meta)),
    fracao: meta > 0 ? Math.min(1, feito / meta) : 0,
    batida: meta > 0 && feito >= meta,
  };
}

// Valor inteiro com "R$" na frente, para caber em cima de cada barra do gráfico: 96 -> "R$ 96", 1250 -> "R$ 1.250".
export function reaisCurto(valor: number) {
  return `R$ ${String(Math.round(Number(valor) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

const chaveDaConta = async () => `${CHAVE}:${(await AsyncStorage.getItem('idMotorista')) || 'conta'}`;

export async function buscarMeta(): Promise<number | null> {
  const guardada = Number(await AsyncStorage.getItem(await chaveDaConta()));
  return Number.isFinite(guardada) && guardada > 0 && guardada <= META_MAXIMA ? guardada : null;
}

// null remove a meta.
export async function guardarMeta(valor: number | null) {
  const chave = await chaveDaConta();
  if (valor == null) await AsyncStorage.removeItem(chave);
  else await AsyncStorage.setItem(chave, String(valor));
}
