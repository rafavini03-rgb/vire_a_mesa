import type { Carta } from './cartas.ts';
import { espiadas, jogaveis, podeComprar, podePassar, topoDe, type Estado, type Evento, type Fase, type Resultado } from './regras.ts';

/**
 * Tudo o que um assento pode saber, e nada além disso. É o que a interface
 * desenha, o que o servidor envia e a única entrada dos bots.
 */
export interface Visao {
  versao: number;
  assento: number;
  mao: Carta[];
  /** Quantas cartas cada assento tem. */
  contagem: number[];
  /** A pilha central inteira, que todos viram ser formada. O topo é a última. */
  descarte: Carta[];
  topo: Carta;
  naCompra: number;
  vez: number;
  /** A fase detalhada só aparece para quem está na vez. */
  fase: Fase;
  jogaveis: number[];
  podeComprar: boolean;
  podePassar: boolean;
  /** Cartas reveladas por Espiar, só para quem usou a ação. */
  espiadas: Carta[];
  historico: Evento[];
  resultado: Resultado | null;
}

export function visaoDe(e: Estado, assento: number): Visao {
  const minhaVez = e.vez === assento && e.fase.tipo !== 'fim';
  const comprada = e.fase.tipo === 'comprada';
  return {
    versao: e.versao,
    assento,
    mao: e.maos[assento]!,
    contagem: e.maos.map((m) => m.length),
    descarte: e.descarte,
    topo: topoDe(e),
    naCompra: e.compra.length,
    vez: e.vez,
    // Dizer aos outros que a carta comprada serve revelaria algo sobre ela.
    fase: comprada && !minhaVez ? { tipo: 'jogar' } : e.fase,
    jogaveis: minhaVez ? jogaveis(e) : [],
    podeComprar: minhaVez && podeComprar(e),
    podePassar: minhaVez && podePassar(e),
    espiadas: minhaVez && e.fase.tipo === 'espiando' ? espiadas(e) : [],
    historico: e.historico,
    resultado: e.resultado,
  };
}
