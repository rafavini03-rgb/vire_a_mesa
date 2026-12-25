import type { Carta, Cor, Face, Sorteio } from '../src/motor/cartas.ts';
import { criarBaralho } from '../src/motor/cartas.ts';
import type { Estado } from '../src/motor/regras.ts';

/** Sorteio com semente (mulberry32), para repetir a mesma partida. */
export function semente(a: number): Sorteio {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const baralho = criarBaralho();
/** Carta real do baralho; `copia` escolhe entre as duas iguais. */
export const c = (cor: Cor, face: Face, copia = 0): Carta => baralho.filter((x) => x.cor === cor && x.face === face)[copia]!;

export function mesa(parcial: Partial<Estado> & Pick<Estado, 'maos' | 'descarte'>): Estado {
  return {
    versao: 0,
    compra: [],
    vez: 0,
    fase: { tipo: 'jogar' },
    passesSeguidos: 0,
    historico: [],
    resultado: null,
    ...parcial,
  };
}
