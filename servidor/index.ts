import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { criarServidor } from './servidor.ts';

const porta = Number(process.env.PORT ?? 8787);
const pastaWeb = fileURLToPath(new URL('../dist', import.meta.url));
const temWeb = existsSync(pastaWeb);
const origens = (process.env.ORIGENS ?? '').split(',').map((o) => o.trim()).filter(Boolean);

const servidor = criarServidor({ origens, ...(temWeb ? { pastaWeb } : {}) });
servidor.listen(porta, () => {
  console.log(`Servidor do Vira a Mesa na porta ${porta}`);
  if (!temWeb) return console.log('Rode "npm run build" antes para abrir o jogo por este endereço.');
  const redes = Object.values(networkInterfaces()).flatMap((l) => l ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  console.log(`Neste computador: http://localhost:${porta}`);
  for (const i of redes) console.log(`Na mesma rede:     http://${i.address}:${porta}`);
});
for (const sinal of ['SIGINT', 'SIGTERM'] as const) process.on(sinal, () => process.exit(0));
