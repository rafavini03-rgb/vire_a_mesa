import type { Dificuldade } from '../bots/index.ts';
import type { Jogada, Recusa } from '../motor/regras.ts';
import type { Visao } from '../motor/visao.ts';

export const TAMANHO_CODIGO = 5;
/** Sem I, O, 0 e 1, que se confundem ao ditar o código. */
export const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TAMANHO_APELIDO = 14;

export const limparCodigo = (t: string): string => t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, TAMANHO_CODIGO);
export const limparApelido = (t: string): string =>
  [...t.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, TAMANHO_APELIDO).join('').trim();

export interface Assento {
  nome: string;
  /** Preenchido quando o assento é de um bot. */
  bot: Dificuldade | null;
  conectado: boolean;
  querRevanche: boolean;
}

export interface SalaPublica {
  codigo: string;
  /** Assento de quem pode montar a mesa e iniciar. */
  anfitriao: number;
  assentos: Assento[];
  emJogo: boolean;
}

export type DoCliente =
  | { t: 'criar'; apelido: string }
  | { t: 'entrar'; codigo: string; apelido: string }
  | { t: 'voltar'; codigo: string; chave: string }
  | { t: 'por-bot'; dificuldade: Dificuldade }
  | { t: 'mudar-bot'; assento: number; dificuldade: Dificuldade }
  | { t: 'tirar-bot'; assento: number }
  | { t: 'iniciar' }
  | { t: 'jogar'; jogada: Jogada; versao: number }
  | { t: 'revanche' }
  | { t: 'sair' };

export type CodigoErro =
  | 'mensagem-invalida'
  | 'apelido-invalido'
  | 'sala-inexistente'
  | 'sala-cheia'
  | 'partida-em-andamento'
  | 'sessao-expirada'
  | 'nao-permitido'
  | 'servidor-cheio';

export type DoServidor =
  /** Enviada só ao dono do assento. A chave permite voltar depois de uma queda. */
  | { t: 'entrou'; codigo: string; chave: string }
  | { t: 'sala'; sala: SalaPublica; assento: number }
  | { t: 'visao'; visao: Visao }
  | { t: 'recusada'; motivo: Recusa }
  | { t: 'erro'; codigo: CodigoErro };

export const TEXTO_ERRO: Record<CodigoErro, string> = {
  'mensagem-invalida': 'O servidor não entendeu o pedido. Atualize o jogo e tente de novo.',
  'apelido-invalido': 'Escreva um apelido para entrar.',
  'sala-inexistente': 'Não existe sala com esse código. Confira as letras com quem criou.',
  'sala-cheia': 'Essa sala já tem 4 participantes.',
  'partida-em-andamento': 'A partida dessa sala já começou. Peça para criarem outra.',
  'sessao-expirada': 'Seu lugar nessa sala não existe mais.',
  'nao-permitido': 'Só quem criou a sala pode fazer isso.',
  'servidor-cheio': 'O servidor está sem salas livres. Tente de novo em alguns minutos.',
};

/** Fechamentos em que o cliente não deve tentar voltar sozinho. */
export const FECHOU_OUTRA_ABA = 4001;
