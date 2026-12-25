import { describe, expect, it } from 'vitest';
import { decidir, type Dificuldade } from '../src/bots/index.ts';
import { chanceDeTravar, lerMao } from '../src/bots/leitura.ts';
import { aplicar, novaRodada, type Estado } from '../src/motor/regras.ts';
import { visaoDe } from '../src/motor/visao.ts';
import { c, mesa, semente } from './apoio.ts';

/** Todas as escolhas que um bot faz numa situação, em muitos sorteios. */
const escolhas = (e: Estado, d: Dificuldade) =>
  new Set(Array.from({ length: 80 }, (_, k) => JSON.stringify(decidir(visaoDe(e, e.vez), d, semente(k)))));
const jogar = (x: { id: number }) => JSON.stringify({ tipo: 'jogar', carta: x.id });

describe('fácil', () => {
  it('varia entre todas as jogadas válidas e nunca escolhe uma inválida', () => {
    const e = mesa({ maos: [[c('caju', 1), c('caju', 2), c('sol', 5), c('onda', 9)], [c('sol', 1)]], descarte: [c('caju', 5)] });
    expect(escolhas(e, 'facil')).toEqual(new Set([jogar(c('caju', 1)), jogar(c('caju', 2)), jogar(c('sol', 5))]));
  });
});

describe('médio', () => {
  it('prefere mudar para uma cor que ainda tem a gastar a última da cor atual', () => {
    const e = mesa({ maos: [[c('caju', 1), c('sol', 5), c('sol', 7)], [c('onda', 1), c('onda', 2)]], descarte: [c('caju', 5)] });
    expect(escolhas(e, 'medio')).toEqual(new Set([jogar(c('sol', 5))]));
  });

  it('recicla a carta isolada e dispensa quando a mão está boa', () => {
    const fase = { tipo: 'reciclar' } as const;
    const isolada = mesa({ maos: [[c('sol', 5), c('sol', 7), c('onda', 1)], [c('caju', 1)]], descarte: [c('sol', 'reciclar')], compra: [c('folha', 1)], fase });
    expect(escolhas(isolada, 'medio')).toEqual(new Set([JSON.stringify({ tipo: 'reciclar', carta: c('onda', 1).id })]));
    const boa = { ...isolada, maos: [[c('sol', 5), c('sol', 7), c('sol', 1)], [c('caju', 1)]] };
    expect(escolhas(boa, 'medio')).toEqual(new Set([JSON.stringify({ tipo: 'dispensar' })]));
  });
});

describe('difícil', () => {
  // O adversário comprou com Folha na mesa: não tinha Folha. Está com uma carta antiga e a comprada.
  const comprouEmFolha = mesa({
    maos: [[c('folha', 5), c('sol', 4), c('sol', 7)], [c('onda', 1), c('caju', 2)]],
    descarte: [c('folha', 2), c('folha', 4)],
    historico: [
      { n: 0, tipo: 'inicio', assento: 1, carta: c('folha', 2) },
      { n: 1, tipo: 'comprou', assento: 1, topo: c('folha', 2) },
      { n: 2, tipo: 'jogou', assento: 0, carta: c('folha', 4) },
      { n: 3, tipo: 'comprou', assento: 1, topo: c('folha', 4) },
    ],
  });

  it('entende que quem comprou não tinha a cor nem o número do topo', () => {
    const v = visaoDe(comprouEmFolha, 0);
    expect(lerMao(v, 1).some((f) => f.semCores.has('folha'))).toBe(true);
    expect(chanceDeTravar(v, 1, c('folha', 5))).toBeGreaterThan(chanceDeTravar(v, 1, c('sol', 4)));
  });

  it('prefere a cor que falta ao adversário quando o médio seguiria a própria mão', () => {
    expect(escolhas(comprouEmFolha, 'medio')).toEqual(new Set([jogar(c('sol', 4))]));
    expect(escolhas(comprouEmFolha, 'dificil')).toEqual(new Set([jogar(c('folha', 5))]));
  });

  it('sem indícios e com o adversário de mão cheia, deixa de insistir naquela cor', () => {
    const cheia = [c('onda', 1), c('caju', 2), c('caju', 3), c('caju', 6), c('onda', 7), c('onda', 8), c('caju', 9)];
    expect(escolhas({ ...comprouEmFolha, historico: [], maos: [comprouEmFolha.maos[0]!, cheia] }, 'dificil')).toContain(jogar(c('sol', 4)));
  });

  it('ao espiar, não entrega a carta boa a quem vai comprar', () => {
    const e = mesa({
      maos: [[c('sol', 4), c('sol', 7)], [c('onda', 1)]],
      descarte: [c('folha', 2), c('folha', 'espiar')],
      compra: [c('sol', 9), c('caju', 1)],
      fase: { tipo: 'espiando' },
      historico: [
        { n: 0, tipo: 'comprou', assento: 1, topo: c('folha', 2) },
        { n: 1, tipo: 'comprou', assento: 1, topo: c('folha', 2) },
      ],
    });
    expect(escolhas(e, 'medio')).toEqual(new Set([JSON.stringify({ tipo: 'ordenar', topo: c('sol', 9).id })]));
    expect(escolhas(e, 'dificil')).toEqual(new Set([JSON.stringify({ tipo: 'ordenar', topo: c('caju', 1).id })]));
  });
});

it('nenhum bot muda de decisão por causa de cartas que não pode ver', () => {
  for (let k = 0; k < 60; k++) {
    const e = novaRodada(3, semente(k));
    // Troca as mãos escondidas e o monte entre si, mantendo as quantidades.
    const outros = e.maos.map((_, i) => i).filter((i) => i !== e.vez);
    const escondidas = [...e.compra, ...outros.flatMap((i) => e.maos[i]!)].reverse();
    const f = structuredClone(e);
    for (const i of outros) f.maos[i] = escondidas.splice(0, 6);
    f.compra = escondidas;
    for (const d of ['facil', 'medio', 'dificil'] as const) {
      expect(decidir(visaoDe(f, f.vez), d, semente(k))).toEqual(decidir(visaoDe(e, e.vez), d, semente(k)));
    }
  }
});

it('cada nível vence mais que o anterior num confronto direto', () => {
  const placar = (a: Dificuldade, b: Dificuldade, partidas: number) => {
    let vitorias = 0;
    for (let k = 0; k < partidas; k++) {
      const s = semente(k + 1000);
      const niveis = k % 2 ? [a, b] : [b, a];
      let e = novaRodada(2, s);
      while (!e.resultado) {
        const r = aplicar(e, e.vez, decidir(visaoDe(e, e.vez), niveis[e.vez]!, s), e.versao, s);
        if (!r.ok) throw new Error(r.motivo);
        e = r.estado;
      }
      if (niveis[e.resultado.vencedores[0]!] === a) vitorias++;
    }
    return vitorias / partidas;
  };
  const mf = placar('medio', 'facil', 1500);
  const dm = placar('dificil', 'medio', 1500);
  console.log(`médio x fácil: ${(mf * 100).toFixed(1)}%, difícil x médio: ${(dm * 100).toFixed(1)}%`);
  expect(mf).toBeGreaterThan(0.52);
  expect(dm).toBeGreaterThan(0.52);
}, 60_000);
