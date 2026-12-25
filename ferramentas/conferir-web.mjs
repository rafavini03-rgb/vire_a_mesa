// Abre o site publicado e confere se a página, os scripts, os ícones e as fontes carregam.
// Uso: node ferramentas/conferir-web.mjs https://dono.github.io/repositorio/
const inicio = new URL(process.argv[2]);

async function pegar(url, tipo) {
  for (let i = 1; ; i++) {
    const r = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (r?.ok && (r.headers.get('content-type') ?? '').includes(tipo)) return r.text();
    if (i === 8) throw new Error(`${url}: ${r ? `${r.status} ${r.headers.get('content-type')}` : 'sem resposta'}`);
    await new Promise((ok) => setTimeout(ok, 5000));
  }
}

const html = await pegar(inicio, 'text/html');
if (!html.includes('<title>Vira a Mesa</title>')) throw new Error('A página publicada não é o jogo');
const arquivos = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1], inicio));
for (const a of arquivos) {
  const texto = await pegar(a, a.pathname.endsWith('.js') ? 'javascript' : a.pathname.endsWith('.css') ? 'css' : 'image');
  console.log('ok', a.pathname);
  if (!a.pathname.endsWith('.css')) continue;
  for (const [, f] of texto.matchAll(/url\(["']?([^"')]+\.woff2)/g)) {
    const fonte = new URL(f, a);
    await pegar(fonte, 'font');
    console.log('ok', fonte.pathname);
  }
}
if (!arquivos.some((a) => a.pathname.endsWith('.js'))) throw new Error('Nenhum script na página');
console.log(`Site no ar: ${inicio}`);
