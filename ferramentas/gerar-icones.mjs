// Desenha o ícone do app e grava todos os tamanhos. Rode com: npm run icones
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { mesaTombada } from '../src/interface/arte.ts';

const FUNDO = '#2b1240';
const desenho = (escala) =>
  `<g transform="translate(50 50) scale(${escala}) translate(-50 -50)">
    <g transform="rotate(14 66 24)"><rect x="55" y="6" width="25" height="34" rx="4" fill="#fff"/><rect x="57" y="8" width="21" height="30" rx="2.600" fill="#e4432b"/></g>
    <g transform="translate(-2 8)">${mesaTombada('#ffc01e', '#b58ae6')}</g></g>`;
const svg = (dentro, extra = '') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="512" height="512">${extra}${dentro}</svg>`);
const quadrado = svg(desenho(0.82), `<rect width="100" height="100" rx="22" fill="${FUNDO}"/>`);
const redondo = svg(desenho(0.7), `<circle cx="50" cy="50" r="50" fill="${FUNDO}"/>`);
// No ícone adaptável só os 66% centrais têm garantia de aparecer.
const frente = svg(desenho(0.54));

const png = (origem, tamanho, destino) => sharp(origem, { density: 288 }).resize(tamanho, tamanho).png().toFile(destino);

writeFileSync('public/icone.svg', quadrado);
await png(quadrado, 192, 'public/icone-192.png');
await png(quadrado, 512, 'recursos/icone-512.png');
const res = 'android/app/src/main/res';
for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  mkdirSync(`${res}/mipmap-${d}`, { recursive: true });
  await png(quadrado, 48 * k, `${res}/mipmap-${d}/ic_launcher.png`);
  await png(redondo, 48 * k, `${res}/mipmap-${d}/ic_launcher_round.png`);
  await png(frente, 108 * k, `${res}/mipmap-${d}/ic_launcher_foreground.png`);
}
