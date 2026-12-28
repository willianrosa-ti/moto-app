// Tempo da chamada nova: 5 s de contagem e, em seguida, a moto saindo da tela. Tudo pelo relógio (e não pelo fim da
// animação), para a corrida começar na hora certa mesmo se o celular atrasar ou pausar o desenho.
export const SEGUNDOS_CHAMADA = 5;
export const SAIDA_MS = 1700;

export type Contagem = { ativa: boolean; segundos: number; terminaEm: number };
export const SEM_CHAMADA: Contagem = { ativa: false, segundos: SEGUNDOS_CHAMADA, terminaEm: 0 };

export const novaContagem = (agora: number): Contagem => ({ ativa: true, segundos: SEGUNDOS_CHAMADA, terminaEm: agora + SEGUNDOS_CHAMADA * 1000 });

// segundos = 0 é a saída da moto. Devolve o mesmo objeto enquanto nada muda, para a tela não redesenhar à toa.
export function andarContagem(atual: Contagem, agora: number): Contagem {
  if (!atual.ativa) return atual;
  const falta = atual.terminaEm - agora;
  if (falta <= -SAIDA_MS) return SEM_CHAMADA;
  const segundos = Math.max(0, Math.ceil(falta / 1000));
  return segundos === atual.segundos ? atual : { ...atual, segundos };
}
