import { describe, expect, it } from 'vitest';
import { combina, criarBaralho, ehNumero } from '../src/motor/cartas.ts';
import { aplicar, novaRodada, topoDe, type Estado, type Jogada } from '../src/motor/regras.ts';
import { visaoDe } from '../src/motor/visao.ts';
import { decidir, type Dificuldade } from '../src/bots/index.ts';
import { c, mesa, semente } from './apoio.ts';

const s = semente(1);
function jogar(e: Estado, assento: number, j: Jogada): Estado {
  const r = aplicar(e, assento, j, e.versao, s);
  if (!r.ok) throw new Error(r.motivo);
  return r.estado;
}
const recusa = (e: Estado, assento: number, j: Jogada, versao = e.versao) => {
  const r = aplicar(e, assento, j, versao, s);
  return r.ok ? null : r.motivo;
};

describe('baralho e distribuição', () => {
  it('tem 88 cartas, duas de cada por cor', () => {
    const b = criarBaralho();
    expect(b).toHaveLength(88);
    expect(new Set(b.map((x) => x.id)).size).toBe(88);
    const grupos = Map.groupBy(b, (x) => `${x.cor}-${x.face}`);
    expect(grupos.size).toBe(44);
    expect([...grupos.values()].every((g) => g.length === 2)).toBe(true);
  });

  it.each([2, 3, 4])('dá 6 cartas a cada um de %i jogadores e abre com número', (n) => {
    for (let k = 0; k < 200; k++) {
      const e = novaRodada(n, semente(k));
      expect(e.maos.map((m) => m.length)).toEqual(Array(n).fill(6));
      expect(ehNumero(topoDe(e))).toBe(true);
      const todas = [...e.maos.flat(), ...e.compra, ...e.descarte].map((x) => x.id);
      expect(new Set(todas).size).toBe(88);
    }
  });

  it('recusa mesas fora de 2 a 4', () => {
    expect(() => novaRodada(1, s)).toThrow();
    expect(() => novaRodada(5, s)).toThrow();
  });
});

describe('descarte e compra', () => {
  it('aceita mesma cor, mesmo número e mesma ação; recusa o resto', () => {
    expect(combina(c('caju', 3), c('caju', 8))).toBe(true);
    expect(combina(c('caju', 3), c('sol', 3))).toBe(true);
    expect(combina(c('caju', 'espiar'), c('sol', 'espiar'))).toBe(true);
    expect(combina(c('caju', 'espiar'), c('sol', 'reciclar'))).toBe(false);
    expect(combina(c('caju', 3), c('sol', 4))).toBe(false);
  });

  it('passa a vez depois de um número e recusa carta que não serve ou de outra mão', () => {
    const e = mesa({ maos: [[c('caju', 1), c('sol', 9)], [c('caju', 4)]], descarte: [c('caju', 5)] });
    expect(recusa(e, 0, { tipo: 'jogar', carta: c('sol', 9).id })).toBe('jogada-invalida');
    expect(recusa(e, 0, { tipo: 'jogar', carta: c('caju', 4).id })).toBe('jogada-invalida');
    expect(recusa(e, 1, { tipo: 'jogar', carta: c('caju', 4).id })).toBe('nao-e-sua-vez');
    const d = jogar(e, 0, { tipo: 'jogar', carta: c('caju', 1).id });
    expect(d.vez).toBe(1);
    expect(topoDe(d)).toEqual(c('caju', 1));
    expect(e.maos[0]).toHaveLength(2); // o estado anterior fica intacto
  });

  it('recusa a mesma jogada enviada duas vezes', () => {
    const e = mesa({ maos: [[c('caju', 1), c('caju', 2), c('caju', 3)], [c('caju', 4)]], descarte: [c('caju', 5)] });
    const j: Jogada = { tipo: 'jogar', carta: c('caju', 1).id };
    const d = jogar(e, 0, j);
    expect(recusa(d, 0, j, e.versao)).toBe('versao-antiga');
  });

  it('só deixa comprar sem jogada válida', () => {
    const e = mesa({ maos: [[c('caju', 1)], [c('sol', 1)]], descarte: [c('caju', 5)], compra: [c('sol', 2)] });
    expect(recusa(e, 0, { tipo: 'comprar' })).toBe('jogada-invalida');
    expect(recusa(e, 0, { tipo: 'passar' })).toBe('jogada-invalida');
  });

  it('carta comprada que serve pode ser jogada ou guardada, e só ela', () => {
    const e = mesa({ maos: [[c('sol', 1)], [c('sol', 2)]], descarte: [c('caju', 5)], compra: [c('caju', 7)] });
    const d = jogar(e, 0, { tipo: 'comprar' });
    expect(d.vez).toBe(0);
    expect(d.fase).toEqual({ tipo: 'comprada', carta: c('caju', 7).id });
    expect(recusa(d, 0, { tipo: 'comprar' })).toBe('jogada-invalida');
    expect(recusa(d, 0, { tipo: 'jogar', carta: c('sol', 1).id })).toBe('jogada-invalida');
    expect(jogar(d, 0, { tipo: 'encerrar' })).toMatchObject({ vez: 1, fase: { tipo: 'jogar' } });
    expect(topoDe(jogar(d, 0, { tipo: 'jogar', carta: c('caju', 7).id }))).toEqual(c('caju', 7));
  });

  it('carta comprada que não serve encerra a vez', () => {
    const e = mesa({ maos: [[c('sol', 1)], [c('sol', 2)]], descarte: [c('caju', 5)], compra: [c('folha', 7)] });
    expect(jogar(e, 0, { tipo: 'comprar' })).toMatchObject({ vez: 1, fase: { tipo: 'jogar' } });
  });

  it('reembaralha os descartes e mantém o topo quando o monte acaba', () => {
    const antigos = [c('onda', 1), c('onda', 2), c('folha', 3)];
    const e = mesa({ maos: [[c('sol', 1)], [c('sol', 2)]], descarte: [...antigos, c('caju', 5)] });
    const d = jogar(e, 0, { tipo: 'comprar' });
    expect(d.descarte).toEqual([c('caju', 5)]);
    expect(d.compra).toHaveLength(2);
    expect(d.historico.some((h) => h.tipo === 'reembaralhou')).toBe(true);
    const ids = [...d.compra, d.maos[0]!.at(-1)!].map((x) => x.id).sort();
    expect(ids).toEqual(antigos.map((x) => x.id).sort());
  });
});

describe('ações', () => {
  const base = () =>
    mesa({
      maos: [[c('caju', 'espiar'), c('caju', 'reciclar'), c('sol', 1)], [c('sol', 2)]],
      descarte: [c('caju', 5)],
      compra: [c('onda', 9), c('folha', 8), c('folha', 7)],
    });

  it('Espiar mostra duas cartas e põe a escolhida em cima', () => {
    let e = jogar(base(), 0, { tipo: 'jogar', carta: c('caju', 'espiar').id });
    expect(e.vez).toBe(0);
    expect(visaoDe(e, 0).espiadas).toEqual([]);
    e = jogar(e, 0, { tipo: 'espiar' });
    expect(visaoDe(e, 0).espiadas).toEqual([c('folha', 7), c('folha', 8)]);
    expect(visaoDe(e, 1).espiadas).toEqual([]);
    expect(recusa(e, 0, { tipo: 'ordenar', topo: c('onda', 9).id })).toBe('jogada-invalida');
    const troca = jogar(e, 0, { tipo: 'ordenar', topo: c('folha', 8).id });
    expect(troca.compra).toEqual([c('onda', 9), c('folha', 7), c('folha', 8)]);
    expect(troca.vez).toBe(1);
    expect(jogar(e, 0, { tipo: 'ordenar', topo: c('folha', 7).id }).compra).toEqual(e.compra);
  });

  it('Reciclar manda a carta para o fundo e compra outra', () => {
    let e = jogar(base(), 0, { tipo: 'jogar', carta: c('caju', 'reciclar').id });
    e = jogar(e, 0, { tipo: 'reciclar', carta: c('sol', 1).id });
    expect(e.compra[0]).toEqual(c('sol', 1));
    expect(e.maos[0]).toEqual([c('caju', 'espiar'), c('folha', 7)]);
    expect(e.vez).toBe(1);
  });

  it('Reciclar com o monte vazio usa os descartes', () => {
    let e = jogar({ ...base(), compra: [] }, 0, { tipo: 'jogar', carta: c('caju', 'reciclar').id });
    e = jogar(e, 0, { tipo: 'reciclar', carta: c('sol', 1).id });
    expect(e.maos[0]).toEqual([c('caju', 'espiar'), c('caju', 5)]);
    expect(e.compra).toEqual([c('sol', 1)]);
  });

  it('os dois efeitos podem ser dispensados', () => {
    for (const acao of ['espiar', 'reciclar'] as const) {
      const e = jogar(base(), 0, { tipo: 'jogar', carta: c('caju', acao).id });
      const d = jogar(e, 0, { tipo: 'dispensar' });
      expect(d.vez).toBe(1);
      expect(d.compra).toEqual(base().compra);
    }
  });
});

describe('fim de rodada', () => {
  it('descartar a última carta vence na hora, mesmo sendo ação', () => {
    const e = mesa({ maos: [[c('caju', 'espiar')], [c('sol', 2)]], descarte: [c('caju', 5)], compra: [c('sol', 3)] });
    const d = jogar(e, 0, { tipo: 'jogar', carta: c('caju', 'espiar').id });
    expect(d.resultado).toEqual({ motivo: 'descarte', vencedores: [0] });
    expect(recusa(d, 1, { tipo: 'comprar' })).toBe('fim');
  });

  const travada = (maos: Estado['maos']) => mesa({ maos, descarte: [c('caju', 5)] });

  it('bloqueio dá a vitória a quem tem menos cartas', () => {
    let e = travada([[c('sol', 1), c('sol', 2)], [c('onda', 1)], [c('folha', 1), c('folha', 2)]]);
    e = jogar(e, 0, { tipo: 'passar' });
    e = jogar(e, 1, { tipo: 'passar' });
    expect(e.resultado).toBeNull();
    e = jogar(e, 2, { tipo: 'passar' });
    expect(e.resultado).toEqual({ motivo: 'bloqueio', vencedores: [1] });
  });

  it('bloqueio com empate divide a vitória', () => {
    let e = travada([[c('sol', 1)], [c('onda', 1)], [c('folha', 1), c('folha', 2)]]);
    for (const a of [0, 1, 2]) e = jogar(e, a, { tipo: 'passar' });
    expect(e.resultado).toEqual({ motivo: 'bloqueio', vencedores: [0, 1] });
  });

  it('uma jogada no meio zera a sequência de passes', () => {
    let e = travada([[c('sol', 1), c('sol', 2)], [c('caju', 1), c('onda', 7), c('onda', 8)]]);
    e = jogar(e, 0, { tipo: 'passar' });
    e = jogar(e, 1, { tipo: 'jogar', carta: c('caju', 1).id });
    expect(e.passesSeguidos).toBe(0);
    expect(e.resultado).toBeNull();
  });
});

it('partidas inteiras entre bots terminam sem perder nem duplicar cartas', () => {
  const niveis: Dificuldade[] = ['facil', 'medio', 'dificil', 'facil'];
  let reembaralhou = 0;
  for (let k = 0; k < 300; k++) {
    const sorteio = semente(k);
    let e = novaRodada(2 + (k % 3), sorteio);
    if (k % 2) e.compra.splice(16);// monte curto, para o reembaralho entrar em cena
    const total = e.maos.length * 6 + e.compra.length + 1;
    for (let passos = 0; !e.resultado; passos++) {
      expect(passos).toBeLessThan(5000);
      const r = aplicar(e, e.vez, decidir(visaoDe(e, e.vez), niveis[e.vez]!, sorteio), e.versao, sorteio);
      if (!r.ok) throw new Error(r.motivo);
      e = r.estado;
      expect(new Set([...e.maos.flat(), ...e.compra, ...e.descarte].map((x) => x.id)).size).toBe(total);
    }
    if (e.historico.some((h) => h.tipo === 'reembaralhou')) reembaralhou++;
  }
  expect(reembaralhou).toBeGreaterThan(0);
});
