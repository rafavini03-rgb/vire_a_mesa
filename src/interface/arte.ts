import { NOME_ACAO, type Acao, type Carta, type Cor } from '../motor/cartas.ts';
import { svg } from './dom.ts';

const TINTA = '#2b1240';
export const TONS: Record<Cor, { cor: string; sombra: string; texto: string }> = {
  caju: { cor: '#e4432b', sombra: '#b52b17', texto: '#fff' },
  onda: { cor: '#1d62d1', sombra: '#12449a', texto: '#fff' },
  folha: { cor: '#0f7f55', sombra: '#085a3a', texto: '#fff' },
  sol: { cor: '#ffc01e', sombra: '#eb9a00', texto: TINTA },
};

/** Símbolos em 24 x 24. Usam currentColor e, nos recortes, a cor de fundo recebida. */
const SIMBOLO: Record<Cor, (fundo: string) => string> = {
  caju: () =>
    '<path d="M11 4.6C10 1.4 6 .4 3 1.8 4.4 5 7.8 6.4 11 4.6z"/><path d="M12.5 4.3c4.7-.5 8.3 1.7 8.3 5.2 0 3.7-3.9 6-7.9 6s-7.3-2.1-7.3-5.5 2.9-5.3 6.9-5.7z"/>' +
    '<path fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" d="M7.8 18.9c1.2 3.1 7.3 3.3 9.2.3"/>',
  onda: () =>
    '<path fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" d="M2.5 9c3.2-4.5 6.3-4.5 9.5 0s6.3 4.5 9.5 0M2.5 17c3.2-4.5 6.3-4.5 9.5 0s6.3 4.5 9.5 0"/>',
  folha: (fundo) =>
    `<path d="M21 3C10 2.5 3 7 3 14.5c0 2 .6 3.8 1.5 5C6.5 21 9 21.5 11 21 18.5 19.5 21.5 12 21 3z"/><path fill="none" stroke="${fundo}" stroke-width="2" stroke-linecap="round" d="M3 21.5 15 9.5"/>`,
  sol: () =>
    '<circle cx="12" cy="12" r="5.4"/><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M12 2v1.5M12 20.5V22M2 12h1.5M20.5 12H22M4.9 4.9l1.1 1.1M18 18l1.1 1.1M4.9 19.1 6 18M18 6l1.1-1.1"/>',
};
const ICONE_ACAO: Record<Acao, (fundo: string) => string> = {
  espiar: (fundo) =>
    `<path d="M1.5 12C4 7 7.7 4.5 12 4.5S20 7 22.5 12C20 17 16.3 19.5 12 19.5S4 17 1.5 12z"/><circle cx="12" cy="12" r="4.6" fill="${fundo}"/><circle cx="12" cy="12" r="2"/>`,
  reciclar: () =>
    '<path fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" d="M7 3.5V20M2.5 15.5 7 20l4.5-4.5M17 20.5V4M12.5 8.5 17 4l4.5 4.5"/>',
};

const em = (conteudo: string, x: number, y: number, tamanho: number) =>
  `<svg x="${x}" y="${y}" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="currentColor">${conteudo}</svg>`;

export function simbolo(cor: Cor, fundo = 'transparent'): SVGSVGElement {
  return svg(`<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${SIMBOLO[cor](fundo)}</svg>`);
}

/** Frente da carta em 100 x 140, legível até pela faixa esquerda quando a mão está cheia. */
export function frente(c: Carta): SVGSVGElement {
  const t = TONS[c.cor];
  const numero = typeof c.face === 'number' ? c.face : null;
  const acao = numero === null ? (c.face as Acao) : null;
  // 6 e 9 levam um traço para não se confundirem de cabeça para baixo.
  const traco = (x: number, y: number, w: number, h: number) => (numero === 6 || numero === 9 ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/>` : '');
  return svg(`<svg class="face" viewBox="0 0 100 140" aria-hidden="true" color="${t.texto}">
    <rect width="100" height="140" rx="13" fill="#fff"/>
    <rect x="4" y="4" width="92" height="132" rx="10" fill="${t.cor}"/>
    <path d="M4 104 96 80v46a10 10 0 0 1-10 10H14a10 10 0 0 1-10-10z" fill="${t.sombra}"/>
    <g fill="currentColor" font-family="'Bowlby One'">
      ${
        numero !== null
          ? `<text x="19" y="30" font-size="23" text-anchor="middle">${numero}</text>${traco(12, 32.5, 14, 2.6)}
             <text x="60" y="80" font-size="62" text-anchor="middle">${numero}</text>${traco(42, 85, 36, 5)}
             ${em(SIMBOLO[c.cor](t.sombra), 56, 97, 32)}`
          : `${em(ICONE_ACAO[acao!](t.cor), 9, 12, 20)}
             ${em(ICONE_ACAO[acao!](t.cor), 36, 32, 48)}
             <text x="12" y="127" font-size="11.5">${NOME_ACAO[acao!]}</text>
             ${em(SIMBOLO[c.cor](t.sombra), 71, 91, 19)}`
      }
      ${em(SIMBOLO[c.cor](t.cor), 9.5, 39, 19)}
    </g>
  </svg>`);
}

/** Mesa dobrável de bar, tombada: a marca do jogo. Desenhada em 100 x 100. */
export const mesaTombada = (tampo: string, pernas: string): string =>
  `<g transform="rotate(-24 50 50)"><path d="M28 78 66 42M72 78 34 42" stroke="${pernas}" stroke-width="7" stroke-linecap="round"/><rect x="12" y="30" width="76" height="14" rx="5" fill="${tampo}"/></g>`;

export function verso(): SVGSVGElement {
  return svg(`<svg class="face" viewBox="0 0 100 140" aria-hidden="true">
    <rect width="100" height="140" rx="13" fill="#fff"/>
    <rect x="4" y="4" width="92" height="132" rx="10" fill="#7a45bd"/>
    <path d="M4 104 96 80v46a10 10 0 0 1-10 10H14a10 10 0 0 1-10-10z" fill="#5f2f9c"/>
    <svg x="12" y="28" width="76" height="76" viewBox="0 0 100 100">${mesaTombada('#ffc01e', '#fff')}</svg>
  </svg>`);
}
