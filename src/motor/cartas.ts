export const CORES = ['caju', 'onda', 'folha', 'sol'] as const;
export type Cor = (typeof CORES)[number];

export const ACOES = ['espiar', 'reciclar'] as const;
export type Acao = (typeof ACOES)[number];

/** O que está impresso na carta além da cor: um número de 1 a 9 ou uma ação. */
export type Face = number | Acao;

export interface Carta {
  id: number;
  cor: Cor;
  face: Face;
}

/** Sorteio no intervalo [0, 1). Os testes passam um com semente. */
export type Sorteio = () => number;

export const sorteioSeguro: Sorteio = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

export const ehNumero = (c: Carta): boolean => typeof c.face === 'number';

/** Regra única de encaixe: mesma cor, mesmo número ou mesma ação. */
export const combina = (a: Carta, b: Carta): boolean => a.cor === b.cor || a.face === b.face;

/** 88 cartas: em cada cor, duas de cada número (1 a 9) e duas de cada ação. */
export function criarBaralho(): Carta[] {
  const baralho: Carta[] = [];
  for (const cor of CORES) {
    for (const face of [1, 2, 3, 4, 5, 6, 7, 8, 9, ...ACOES] as Face[]) {
      for (let copia = 0; copia < 2; copia++) baralho.push({ id: baralho.length, cor, face });
    }
  }
  return baralho;
}

export function embaralhar<T>(itens: readonly T[], sorteio: Sorteio): T[] {
  const r = [...itens];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(sorteio() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
}

export const NOME_COR: Record<Cor, string> = { caju: 'Caju', onda: 'Onda', folha: 'Folha', sol: 'Sol' };
export const NOME_ACAO: Record<Acao, string> = { espiar: 'Espiar', reciclar: 'Reciclar' };

export const nomeDaCarta = (c: Carta): string =>
  `${typeof c.face === 'number' ? c.face : NOME_ACAO[c.face]} de ${NOME_COR[c.cor]}`;
