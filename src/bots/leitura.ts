import { combina, criarBaralho, type Carta, type Cor, type Face } from '../motor/cartas.ts';
import type { Visao } from '../motor/visao.ts';

const BARALHO: readonly Carta[] = criarBaralho();

/** Uma carta fechada na mão de alguém e o que se sabe que ela não é. */
interface CartaFechada {
  semCores: Set<Cor>;
  semFaces: Set<Face>;
}
const desconhecida = (): CartaFechada => ({ semCores: new Set(), semFaces: new Set() });
const possivel = (f: CartaFechada, c: Carta) => !f.semCores.has(c.cor) && !f.semFaces.has(c.face);
const certezas = (f: CartaFechada) => f.semCores.size + f.semFaces.size;

/** Cartas que podem estar na mão dos outros ou no monte. */
export function naoVistas(v: Visao): Carta[] {
  const vistas = new Set([...v.mao, ...v.descarte, ...v.espiadas].map((c) => c.id));
  return BARALHO.filter((c) => !vistas.has(c.id));
}

/**
 * Reconstrói o que o histórico público revela sobre a mão de um adversário.
 * Como só compra quem não tem jogada, cada compra prova que nenhuma carta
 * daquela mão combinava com o topo naquele momento.
 */
export function lerMao(v: Visao, assento: number): CartaFechada[] {
  let mao: CartaFechada[] = Array.from({ length: 6 }, desconhecida);
  const tirar = (i: number) => mao.splice(i, 1);
  for (const ev of v.historico) {
    if (!('assento' in ev) || ev.assento !== assento) continue;
    if (ev.tipo === 'comprou') {
      for (const f of mao) {
        f.semCores.add(ev.topo.cor);
        f.semFaces.add(ev.topo.face);
      }
      mao.push(desconhecida());
    } else if (ev.tipo === 'jogou') {
      // Saiu uma das que podiam ser esta carta; a mais recente é o palpite mais seguro.
      const i = mao.findLastIndex((f) => possivel(f, ev.carta));
      tirar(i < 0 ? mao.length - 1 : i);
    } else if (ev.tipo === 'reciclou') {
      // Não se sabe qual foi trocada: descarta a informação mais forte.
      const i = mao.reduce((m, f, k) => (certezas(f) > certezas(mao[m]!) ? k : m), 0);
      tirar(i);
      mao.push(desconhecida());
    }
  }
  // O histórico recebido pode estar cortado; a contagem é sempre exata.
  const total = v.contagem[assento]!;
  while (mao.length < total) mao.push(desconhecida());
  if (mao.length > total) mao = mao.slice(-total);
  return mao;
}

/** Chance de o adversário não ter nenhuma carta que sirva sobre `topo`. */
export function chanceDeTravar(v: Visao, assento: number, topo: Carta): number {
  const fora = naoVistas(v);
  let chance = 1;
  for (const f of lerMao(v, assento)) {
    const candidatas = fora.filter((c) => possivel(f, c));
    if (candidatas.length === 0) continue;
    chance *= candidatas.filter((c) => !combina(c, topo)).length / candidatas.length;
  }
  return chance;
}
