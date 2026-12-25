import { combina, type Carta, type Sorteio } from '../motor/cartas.ts';
import type { Jogada } from '../motor/regras.ts';
import type { Visao } from '../motor/visao.ts';
import { chanceDeTravar, naoVistas } from './leitura.ts';

export const DIFICULDADES = ['facil', 'medio', 'dificil'] as const;
export type Dificuldade = (typeof DIFICULDADES)[number];
export const NOME_DIFICULDADE: Record<Dificuldade, string> = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' };

const sortear = <T>(l: readonly T[], s: Sorteio): T => l[Math.floor(s() * l.length)]!;

/** O item de maior nota; empates são sorteados. */
function melhor<T>(itens: readonly T[], nota: (i: T) => number, s: Sorteio): T {
  const notas = itens.map(nota);
  const max = Math.max(...notas);
  return sortear(itens.filter((_, i) => notas[i]! >= max - 1e-9), s);
}

const semA = (mao: readonly Carta[], c: Carta) => mao.filter((o) => o.id !== c.id);

/** Quantas cartas da mão continuam servindo se `topo` for a carta da mesa. */
const ligacoes = (mao: readonly Carta[], topo: Carta) =>
  mao.reduce((n, c) => n + (c.cor === topo.cor ? 1 : c.face === topo.face ? 0.75 : 0), 0);

const proximo = (v: Visao) => (v.vez + 1) % v.contagem.length;

/** Decide usando só a visão do próprio assento, a mesma que um jogador teria. */
export function decidir(v: Visao, dificuldade: Dificuldade, s: Sorteio): Jogada {
  switch (v.fase.tipo) {
    case 'jogar':
      if (v.jogaveis.length > 0) return { tipo: 'jogar', carta: descartar(v, dificuldade, s).id };
      return v.podeComprar ? { tipo: 'comprar' } : { tipo: 'passar' };
    case 'comprada':
      return { tipo: 'jogar', carta: v.fase.carta };
    case 'espiar':
      return dificuldade === 'facil' && s() < 0.5 ? { tipo: 'dispensar' } : { tipo: 'espiar' };
    case 'espiando':
      return { tipo: 'ordenar', topo: ordenar(v, dificuldade, s).id };
    case 'reciclar':
      return reciclar(v, dificuldade, s);
    case 'fim':
      throw new Error('A rodada já terminou');
  }
}

function descartar(v: Visao, d: Dificuldade, s: Sorteio): Carta {
  const opcoes = v.mao.filter((c) => v.jogaveis.includes(c.id));
  if (d === 'facil') return sortear(opcoes, s);

  const alvo = proximo(v);
  return melhor(opcoes, (c) => {
    const resto = semA(v.mao, c);
    // Jogar uma carta isolada enquanto ela serve preserva as que se apoiam.
    const isolada = -ligacoes(resto, c);
    if (d === 'medio') return isolada + (resto.some((o) => o.cor === c.cor) ? 1.5 : 0);
    // Difícil: aceita trocar de cor se isso tende a deixar o próximo sem jogada,
    // e insiste mais nisso quanto menor for a mão dele.
    const segue = resto.some((o) => combina(o, c)) ? 1 : 0;
    const pressao = [0, 20, 10, 6][v.contagem[alvo]!] ?? 3;
    return isolada + segue + pressao * chanceDeTravar(v, alvo, c);
  }, s);
}

function ordenar(v: Visao, d: Dificuldade, s: Sorteio): Carta {
  if (d === 'facil') return sortear(v.espiadas, s);
  const utilidade = (c: Carta) => ligacoes(v.mao, c);
  if (d === 'medio') return melhor(v.espiadas, utilidade, s);

  // Difícil: se o próximo deve comprar, a carta de cima será dele. Deixa ali
  // uma que não sirva na mesa e guarda a boa logo abaixo.
  const elesCompram = chanceDeTravar(v, proximo(v), v.topo) > 0.5;
  if (!elesCompram) return melhor(v.espiadas, utilidade, s);
  return melhor(v.espiadas, (c) => (combina(c, v.topo) ? -10 : 0) - utilidade(c), s);
}

function reciclar(v: Visao, d: Dificuldade, s: Sorteio): Jogada {
  if (d === 'facil') return s() < 0.5 ? { tipo: 'dispensar' } : { tipo: 'reciclar', carta: sortear(v.mao, s).id };

  const lig = (c: Carta) => ligacoes(semA(v.mao, c), c);
  if (d === 'medio') {
    const pior = melhor(v.mao, (c) => -lig(c), s);
    return lig(pior) < 1 ? { tipo: 'reciclar', carta: pior.id } : { tipo: 'dispensar' };
  }
  // Difícil: também conta quantas cartas ainda em jogo dariam vez a cada uma.
  const fora = naoVistas(v);
  const valor = (c: Carta) => lig(c) + (8 * fora.filter((o) => combina(o, c)).length) / Math.max(1, fora.length);
  const pior = melhor(v.mao, (c) => -valor(c), s);
  const media = fora.reduce((n, c) => n + ligacoes(semA(v.mao, pior), c) + (8 * fora.filter((o) => combina(o, c)).length) / fora.length, 0) / Math.max(1, fora.length);
  return valor(pior) < media ? { tipo: 'reciclar', carta: pior.id } : { tipo: 'dispensar' };
}
