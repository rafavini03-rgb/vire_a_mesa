import { combina, criarBaralho, ehNumero, embaralhar, type Acao, type Carta, type Sorteio } from './cartas.ts';

export const CARTAS_INICIAIS = 6;
export const MIN_JOGADORES = 2;
export const MAX_JOGADORES = 4;

export type Fase =
  | { tipo: 'jogar' }
  /** Comprou uma carta que serve: joga essa carta ou encerra a vez. */
  | { tipo: 'comprada'; carta: number }
  /** Descartou Espiar: decide se usa o efeito. */
  | { tipo: 'espiar' }
  /** Está vendo as próximas cartas da compra. */
  | { tipo: 'espiando' }
  /** Descartou Reciclar: escolhe uma carta da mão ou dispensa o efeito. */
  | { tipo: 'reciclar' }
  | { tipo: 'fim' };

export type Jogada =
  | { tipo: 'jogar'; carta: number }
  | { tipo: 'comprar' }
  | { tipo: 'encerrar' }
  | { tipo: 'passar' }
  | { tipo: 'espiar' }
  | { tipo: 'ordenar'; topo: number }
  | { tipo: 'reciclar'; carta: number }
  | { tipo: 'dispensar' };

/** Registro público: só o que todos à mesa veem acontecer. */
export type Evento = { n: number } & (
  | { tipo: 'inicio'; assento: number; carta: Carta }
  | { tipo: 'jogou'; assento: number; carta: Carta }
  | { tipo: 'comprou'; assento: number; topo: Carta }
  | { tipo: 'passou'; assento: number }
  | { tipo: 'espiou'; assento: number }
  | { tipo: 'reciclou'; assento: number }
  | { tipo: 'dispensou'; assento: number; acao: Acao }
  | { tipo: 'reembaralhou' }
);
type SemNumero<T> = T extends unknown ? Omit<T, 'n'> : never;

export interface Resultado {
  motivo: 'descarte' | 'bloqueio';
  vencedores: number[];
}

/** Estado completo da rodada. Contém segredos: nunca sai do motor sem passar por `visaoDe`. */
export interface Estado {
  /** Sobe a cada jogada aceita. Jogadas feitas sobre uma versão antiga são recusadas. */
  versao: number;
  maos: Carta[][];
  /** Monte de compra; a próxima carta é a última da lista. */
  compra: Carta[];
  /** Pilha central; o topo é a última da lista. */
  descarte: Carta[];
  vez: number;
  fase: Fase;
  passesSeguidos: number;
  historico: Evento[];
  resultado: Resultado | null;
}

export type Recusa = 'fim' | 'nao-e-sua-vez' | 'versao-antiga' | 'jogada-invalida';
export type Aplicacao = { ok: true; estado: Estado } | { ok: false; motivo: Recusa };

const ultima = <T>(l: readonly T[]): T => l[l.length - 1]!;
export const topoDe = (e: Estado): Carta => ultima(e.descarte);

export function novaRodada(jogadores: number, sorteio: Sorteio, versaoInicial = 0): Estado {
  if (!Number.isInteger(jogadores) || jogadores < MIN_JOGADORES || jogadores > MAX_JOGADORES) {
    throw new RangeError('A mesa aceita de 2 a 4 jogadores');
  }
  const compra = embaralhar(criarBaralho(), sorteio);
  const maos = Array.from({ length: jogadores }, () => compra.splice(-CARTAS_INICIAIS));
  const [primeira] = compra.splice(compra.findLastIndex(ehNumero), 1);
  const vez = Math.floor(sorteio() * jogadores);
  return {
    versao: versaoInicial,
    maos,
    compra,
    descarte: [primeira!],
    vez,
    fase: { tipo: 'jogar' },
    passesSeguidos: 0,
    historico: [{ n: 0, tipo: 'inicio', assento: vez, carta: primeira! }],
    resultado: null,
  };
}

const temJogada = (e: Estado): boolean => e.maos[e.vez]!.some((c) => combina(c, topoDe(e)));
const haOQueComprar = (e: Estado): boolean => e.compra.length > 0 || e.descarte.length > 1;

/** Cartas que o jogador da vez pode descartar agora. */
export function jogaveis(e: Estado): number[] {
  if (e.fase.tipo === 'comprada') return [e.fase.carta];
  if (e.fase.tipo !== 'jogar') return [];
  return e.maos[e.vez]!.filter((c) => combina(c, topoDe(e))).map((c) => c.id);
}
export const podeComprar = (e: Estado): boolean => e.fase.tipo === 'jogar' && !temJogada(e) && haOQueComprar(e);
export const podePassar = (e: Estado): boolean => e.fase.tipo === 'jogar' && !temJogada(e) && !haOQueComprar(e);

/** As próximas cartas da compra, da primeira para a segunda. */
export const espiadas = (e: Estado): Carta[] => e.compra.slice(-2).reverse();

/** Aplica uma jogada sem alterar o estado recebido. */
export function aplicar(anterior: Estado, assento: number, jogada: Jogada, versao: number, sorteio: Sorteio): Aplicacao {
  if (anterior.fase.tipo === 'fim') return { ok: false, motivo: 'fim' };
  if (versao !== anterior.versao) return { ok: false, motivo: 'versao-antiga' };
  if (assento !== anterior.vez) return { ok: false, motivo: 'nao-e-sua-vez' };

  const e = structuredClone(anterior);
  const mao = e.maos[assento]!;
  const invalida: Aplicacao = { ok: false, motivo: 'jogada-invalida' };
  const fase = e.fase;

  const registrar = (ev: SemNumero<Evento>) => e.historico.push({ ...ev, n: e.historico.length } as Evento);
  const repor = () => {
    if (e.compra.length > 0 || e.descarte.length < 2) return;
    const topo = e.descarte.pop()!;
    e.compra = embaralhar(e.descarte, sorteio);
    e.descarte = [topo];
    registrar({ tipo: 'reembaralhou' });
  };
  const passarAVez = () => {
    e.vez = (e.vez + 1) % e.maos.length;
    e.fase = { tipo: 'jogar' };
  };

  switch (jogada.tipo) {
    case 'jogar': {
      if (!jogaveis(e).includes(jogada.carta)) return invalida;
      const carta = mao.splice(mao.findIndex((c) => c.id === jogada.carta), 1)[0]!;
      e.descarte.push(carta);
      e.passesSeguidos = 0;
      registrar({ tipo: 'jogou', assento, carta });
      if (mao.length === 0) {
        e.fase = { tipo: 'fim' };
        e.resultado = { motivo: 'descarte', vencedores: [assento] };
      } else if (typeof carta.face === 'number') {
        passarAVez();
      } else {
        e.fase = { tipo: carta.face };
      }
      break;
    }
    case 'comprar': {
      if (!podeComprar(e)) return invalida;
      registrar({ tipo: 'comprou', assento, topo: topoDe(e) });
      repor();
      const carta = e.compra.pop()!;
      mao.push(carta);
      e.passesSeguidos = 0;
      if (combina(carta, topoDe(e))) e.fase = { tipo: 'comprada', carta: carta.id };
      else passarAVez();
      break;
    }
    case 'encerrar':
      if (fase.tipo !== 'comprada') return invalida;
      passarAVez();
      break;
    case 'passar': {
      if (!podePassar(e)) return invalida;
      registrar({ tipo: 'passou', assento });
      e.passesSeguidos++;
      if (e.passesSeguidos < e.maos.length) {
        passarAVez();
        break;
      }
      const menor = Math.min(...e.maos.map((m) => m.length));
      e.fase = { tipo: 'fim' };
      e.resultado = { motivo: 'bloqueio', vencedores: e.maos.flatMap((m, i) => (m.length === menor ? [i] : [])) };
      break;
    }
    case 'espiar':
      if (fase.tipo !== 'espiar') return invalida;
      registrar({ tipo: 'espiou', assento });
      repor();
      e.fase = { tipo: 'espiando' };
      break;
    case 'ordenar': {
      if (fase.tipo !== 'espiando') return invalida;
      const vistas = espiadas(e);
      const escolhida = vistas.findIndex((c) => c.id === jogada.topo);
      if (escolhida < 0) return invalida;
      if (escolhida === 1) e.compra.splice(-2, 2, vistas[0]!, vistas[1]!);
      passarAVez();
      break;
    }
    case 'reciclar': {
      if (fase.tipo !== 'reciclar') return invalida;
      const i = mao.findIndex((c) => c.id === jogada.carta);
      if (i < 0) return invalida;
      registrar({ tipo: 'reciclou', assento });
      repor();
      e.compra.unshift(mao.splice(i, 1)[0]!);
      mao.push(e.compra.pop()!);
      passarAVez();
      break;
    }
    case 'dispensar':
      if (fase.tipo !== 'espiar' && fase.tipo !== 'reciclar') return invalida;
      registrar({ tipo: 'dispensou', assento, acao: fase.tipo });
      passarAVez();
      break;
    default:
      return invalida;
  }
  e.versao++;
  return { ok: true, estado: e };
}
