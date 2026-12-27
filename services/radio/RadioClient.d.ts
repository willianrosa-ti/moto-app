export type Pessoa = { perfil: string; id: number; agenciaId: number; nome: string; chave: string };
export type Chamada = { id: string; origem: Pessoa; destino: Pessoa; status: string; falante: string | null; falaAte: string | null; expiraEm: string; versao: number; alertas?: number; servidor?: boolean; direto?: boolean };
// grupoId/grupoNome: alerta mandado para o grupo todo por um administrador.
export type AlertaAvulso = { id: string; de: Pessoa; em: string; grupoId?: number | null; grupoNome?: string | null };
// Pedido de retorno: o motorista pede que a agência o chame (só um registro; não abre o canal).
export type RetornoRadio = { motoristaId: number; agenciaId: number; nome: string; em: string };
// Rádio para todos. geral (agência): { apertado, falando, falaAte, ouvintes }. ouvindoGeral (motorista): a agência
// está falando com a frota; o motorista só escuta.
export type RadioGeral = { apertado: boolean; falando: boolean; falaAte: string | null; ouvintes: number | null };
export type OuvindoGeral = { nome: string; falaAte: string | null; fala: number };
export type EstadoRadio = { chamada: Chamada | null; eu: Pessoa | null; conectado: boolean; preparando: boolean; erro: string; apertado: boolean; retornos: RetornoRadio[];
  geral: RadioGeral | null; ouvindoGeral: OuvindoGeral | null };
export type PedacoVoz = { fala: number; codec: 'opus' | 'pcmu'; dados: string };
export type ModoMicrofone = 'parado' | 'pronto' | 'enviando';
export type MidiaRadio = {
  // soOuvir: rádio para todos no navegador (o motorista só escuta): não reserva nem abre o microfone.
  abrir(opcoes?: { soOuvir?: boolean }): Promise<void>;
  // Verdadeiro quando o próprio aparelho toca a voz do rádio para todos (rádio nativo do Android).
  nativo?: boolean;
  microfone(modo: ModoMicrofone, aoPedaco: (p: PedacoVoz) => void): Promise<PedacoVoz | null>;
  // Opcional (Android): a voz sai direto do microfone para o servidor. alvo: 'Voz' (conversa) ou 'GrupoVoz'; chave: o id
  // da conversa ou do grupo; fala: no grupo, o número da fala dado pelo servidor. Devolve se o envio direto ficou ligado.
  destino?(alvo: 'Voz' | 'GrupoVoz' | null, chave?: string | number | null, fala?: number): boolean;
  tocar(p: PedacoVoz & { id: string; seq: number }): void;
  fimFala(): void;
  clear(): void;
};
export class RadioClient {
  constructor(options: { hub: any; config: () => Promise<any>; media: MidiaRadio; update: (state: EstadoRadio) => void; invite?: (c: Chamada) => void;
    autoAtender?: (c: Chamada) => boolean; bipe?: (tipo: 'falar' | 'ouvir') => void; aoAlertar?: (c: Chamada) => void; aoAlertaAvulso?: (a: AlertaAvulso) => void });
  state: EstadoRadio;
  start(): Promise<void>; sincronizar(): Promise<void>; call(perfil: string, id: number): Promise<void>; accept(automatico?: boolean): Promise<void>; atenderPendente(): void; alertar(): Promise<void>; alertarAvulso(perfil: string, id: number): Promise<string>; end(message?: string): Promise<void>;
  press(): Promise<void>; release(): Promise<void>; dispose(): Promise<void>; emit(patch: Partial<EstadoRadio>): void;
  pressGeral(motoristas?: number[] | null): Promise<void>; releaseGeral(): Promise<void>; fecharGeral(): Promise<void>;
  retornoServidor: boolean | null; disposed: boolean;
  solicitarRetorno(): Promise<RetornoRadio>; cancelarRetorno(): Promise<void>; dispensarRetorno(motoristaId: number): Promise<void>; restaurarRetornos(lista: RetornoRadio[]): void;
}
export function uuid(): string;
export const VALIDADE_RETORNO_MS: number;
export const RADIO_GERAL: number;
export function retornosValidos(lista: RetornoRadio[], agora?: number): RetornoRadio[];
export function cleanError(e: unknown, padrao?: string): string;
