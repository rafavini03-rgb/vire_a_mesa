// Abre o programa do computador, corta a internet dele e joga uma partida solo até o fim.
// Uso: node ferramentas/testar-computador.mjs CAMINHO/ViraAMesa[.exe] [foto.png]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const [, , programa, foto] = process.argv;
const PORTA = 9333;
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
const jogo = spawn(programa, [`--remote-debugging-port=${PORTA}`], { stdio: ['ignore', 'inherit', 'inherit'] });
let fechou = null;
jogo.on('exit', (c) => (fechou = c));
jogo.on('error', (e) => (fechou = e.message));

function parar(texto) {
  console.error(`::error::${texto}`);
  jogo.kill();
  process.exit(1);
}
async function janela() {
  for (let i = 0; i < 60; i++) {
    if (fechou !== null) parar(`O programa fechou ao abrir (${fechou})`);
    const abas = await fetch(`http://127.0.0.1:${PORTA}/json`).then((r) => r.json()).catch(() => []);
    const a = abas.find((x) => x.url.startsWith('app://jogo'));
    if (a) return a.webSocketDebuggerUrl;
    await pausa(1000);
  }
  parar('A janela do jogo não abriu em 60 s');
}

const ws = new WebSocket(await janela());
await new Promise((ok) => (ws.onopen = ok));
const respostas = new Map();
let n = 0;
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  respostas.get(m.id)?.(m);
};
const pedir = (method, params = {}) => new Promise((ok) => (respostas.set(++n, ok), ws.send(JSON.stringify({ id: n, method, params }))));
const js = async (expression) => {
  const r = await pedir('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) parar(r.result.exceptionDetails.exception?.description ?? 'erro na página');
  return r.result?.result?.value;
};
async function ate(expression, prazo = 20_000) {
  for (const fim = Date.now() + prazo; Date.now() < fim; await pausa(150)) if (await js(expression)) return;
  parar(`Não aconteceu: ${expression}`);
}
const clicar = (texto) => js(`[...document.querySelectorAll('button')].find((b) => b.textContent === ${JSON.stringify(texto)}).click()`);

await pedir('Network.enable');
await pedir('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
await ate(`document.querySelector('.menu') !== null`);
console.log('abriu:', await js(`document.querySelector('.versao').textContent + ', fonte ' + document.fonts.check("20px 'Bowlby One'")`));
await clicar('Jogar contra bots');
await clicar('Começar');
await ate(`document.querySelectorAll('.carta').length === 6`);

const inicio = Date.now();
let jogadas = 0;
while (!(await js(`document.querySelector('.acabou') !== null`))) {
  if (Date.now() - inicio > 600_000) parar('A partida não terminou em 10 minutos');
  jogadas += await js(`(() => {
    if (!document.querySelector('.comando.minha')) return 0;
    const alvo = document.querySelector('.espiada') ?? document.querySelector('.painel .principal') ?? document.querySelector('.comando .principal:not(:disabled)');
    if (alvo) return alvo.click(), 1;
    document.querySelector('.carta.serve:not(.marcada)')?.click();
    return 0;
  })()`);
  if (jogadas === 2 && foto) writeFileSync(foto, Buffer.from((await pedir('Page.captureScreenshot')).result.data, 'base64'));
  await pausa(200);
}
console.log(`partida terminada sem internet, ${jogadas} jogadas minhas:`, await js(`document.querySelector('.fim h2').textContent`));
await clicar('Revanche');
await ate(`document.querySelector('.fim').hidden && document.querySelectorAll('.carta').length === 6`);
console.log('revanche começou');
void pedir('Browser.close'); // o programa fecha sem responder
for (let i = 0; i < 20 && fechou === null; i++) await pausa(500);
if (fechou === null) parar('O programa não fechou');
console.log('fechou normalmente');
process.exit(0);
