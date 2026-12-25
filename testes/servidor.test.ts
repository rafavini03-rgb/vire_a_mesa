import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { criarServidor, type Opcoes } from '../servidor/servidor.ts';
import { decidir } from '../src/bots/index.ts';
import type { Jogada } from '../src/motor/regras.ts';
import type { Visao } from '../src/motor/visao.ts';
import type { CodigoErro, DoCliente, DoServidor, SalaPublica } from '../src/rede/protocolo.ts';
import { semente } from './apoio.ts';

let servidor: Server | null = null;
const abertos: WebSocket[] = [];
afterEach(() => {
  for (const ws of abertos.splice(0)) ws.terminate();
  servidor?.close();
  servidor = null;
});

async function ligar(o: Opcoes = {}): Promise<string> {
  servidor = criarServidor({ ...o, tempos: { bot: 5, ausencia: 60, abandono: 300, ...o.tempos } });
  await new Promise<void>((r) => servidor!.listen(0, '127.0.0.1', r));
  return `ws://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}

/** Cliente de teste: guarda tudo que recebeu, cru e interpretado. */
class Jogador {
  cru: string[] = [];
  sala: SalaPublica | null = null;
  assento = -1;
  visao: Visao | null = null;
  chave = '';
  codigo = '';
  erros: CodigoErro[] = [];
  recusas: string[] = [];
  fechou = 0;
  ws: WebSocket;
  constructor(url: string) {
    this.ws = new WebSocket(url);
    abertos.push(this.ws);
    this.ws.on('close', (c) => (this.fechou = c));
    this.ws.on('message', (d) => {
      this.cru.push(String(d));
      const m = JSON.parse(String(d)) as DoServidor;
      if (m.t === 'entrou') [this.chave, this.codigo] = [m.chave, m.codigo];
      else if (m.t === 'sala') [this.sala, this.assento] = [m.sala, m.assento];
      else if (m.t === 'visao') this.visao = m.visao;
      else if (m.t === 'recusada') this.recusas.push(m.motivo);
      else this.erros.push(m.codigo);
    });
  }
  static async abrir(url: string): Promise<Jogador> {
    const j = new Jogador(url);
    await ate(() => j.ws.readyState === WebSocket.OPEN);
    return j;
  }
  manda(m: DoCliente) {
    this.ws.send(JSON.stringify(m));
  }
  joga(jogada: Jogada, versao = this.visao!.versao) {
    this.manda({ t: 'jogar', jogada, versao });
  }
  get minhaVez() {
    return this.visao!.vez === this.assento && !this.visao!.resultado;
  }
}
async function ate(cond: () => unknown, prazo = 4000) {
  const fim = Date.now() + prazo;
  while (!cond()) {
    if (Date.now() > fim) throw new Error(`Não aconteceu a tempo: ${cond}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}
const respiro = (ms = 40) => new Promise((r) => setTimeout(r, ms));

async function dupla(url: string) {
  const a = await Jogador.abrir(url);
  a.manda({ t: 'criar', apelido: 'Ana' });
  await ate(() => a.sala);
  const b = await Jogador.abrir(url);
  b.manda({ t: 'entrar', codigo: a.codigo.toLowerCase(), apelido: 'Beto' });
  await ate(() => a.sala!.assentos.length === 2 && b.sala);
  return [a, b] as const;
}
async function partida(url: string) {
  const [a, b] = await dupla(url);
  a.manda({ t: 'iniciar' });
  await ate(() => a.visao && b.visao);
  return [a, b] as const;
}
/** Leva a partida ao fim com as duas pessoas jogando pela rede. */
async function ateOFim(js: readonly Jogador[], aCada?: () => void) {
  const s = semente(5);
  while (!js[0]!.visao!.resultado) {
    const da = js.find((j) => j.minhaVez);
    const antes = js[0]!.visao!.versao;
    if (da) da.joga(decidir(da.visao!, 'facil', s));
    await ate(() => js.every((j) => j.visao!.versao > antes));
    aCada?.();
  }
}

describe('salas', () => {
  it('trata código inválido, apelido vazio e sala cheia', async () => {
    const url = await ligar();
    const [a, b] = await dupla(url);
    const x = await Jogador.abrir(url);
    x.manda({ t: 'entrar', codigo: 'ZZZZZ', apelido: 'X' });
    await ate(() => x.erros.includes('sala-inexistente'));
    x.manda({ t: 'entrar', codigo: a.codigo, apelido: '   ' });
    await ate(() => x.erros.includes('apelido-invalido'));
    b.manda({ t: 'por-bot', dificuldade: 'facil' });
    await ate(() => b.erros.includes('nao-permitido'));
    a.manda({ t: 'por-bot', dificuldade: 'facil' });
    a.manda({ t: 'por-bot', dificuldade: 'dificil' });
    await ate(() => a.sala!.assentos.length === 4);
    x.manda({ t: 'entrar', codigo: a.codigo, apelido: 'X' });
    await ate(() => x.erros.includes('sala-cheia'));
    a.manda({ t: 'tirar-bot', assento: 3 });
    await ate(() => a.sala!.assentos.length === 3);
    a.manda({ t: 'iniciar' });
    await ate(() => a.visao);
    x.manda({ t: 'entrar', codigo: a.codigo, apelido: 'X' });
    await ate(() => x.erros.includes('partida-em-andamento'));
  });

  it('sobrevive a mensagens malformadas', async () => {
    const url = await ligar();
    const a = await Jogador.abrir(url);
    for (const lixo of ['', '{', 'null', '[]', '{"t":"jogar"}', '{"t":"jogar","versao":-1,"jogada":{"tipo":"jogar","carta":"x"}}', '{"t":"__proto__"}']) a.ws.send(lixo);
    await ate(() => a.erros.length === 7);
    a.manda({ t: 'criar', apelido: 'Ana' });
    await ate(() => a.sala);
  });

  it('não serve arquivos de fora da pasta web', async () => {
    const http = (await ligar({ pastaWeb: 'src' })).replace('ws', 'http');
    expect((await fetch(`${http}/motor/cartas.ts`)).status).toBe(200);
    for (const p of ['/..%2fpackage.json', '/%2e%2e/package.json', '/..%5cpackage.json']) expect((await fetch(http + p)).status).toBe(404);
  });
});

describe('partida pela rede', () => {
  it('dois clientes jogam até o fim e pedem revanche', async () => {
    const url = await ligar();
    const [a, b] = await partida(url);
    await ateOFim([a, b]);
    expect(a.visao!.resultado).toEqual(b.visao!.resultado);
    const fim = a.visao!.versao;
    a.manda({ t: 'revanche' });
    await ate(() => b.sala!.assentos[0]!.querRevanche);
    expect(b.visao!.resultado).not.toBeNull();
    b.manda({ t: 'revanche' });
    await ate(() => !a.visao!.resultado && !b.visao!.resultado);
    expect(a.sala!.assentos.map((x) => x.nome)).toEqual(['Ana', 'Beto']);
    expect(a.visao!.mao).toHaveLength(6);
    expect(a.visao!.versao).toBeGreaterThan(fim);
  });

  it('ninguém recebe as cartas dos outros, nem as do monte, nem as espiadas', async () => {
    const url = await ligar();
    let espiadas = 0;
    for (let k = 0; k < 6; k++) {
      const [a, b] = await partida(url);
      const s = semente(k);
      while (!a.visao!.resultado) {
        for (const [eu, outro] of [[a, b], [b, a]] as const) {
          const v = eu.visao!;
          const permitidas = new Set([...v.mao, ...v.descarte, ...v.espiadas, ...v.historico.flatMap((h) => ('carta' in h ? [h.carta] : 'topo' in h ? [h.topo] : []))].map((c) => c.id));
          // Todo identificador de carta no texto cru precisa ser de uma carta que este jogador pode ver.
          const cruas = [...eu.cru.at(-1)!.matchAll(/"id":(\d+)/g)].map((m) => Number(m[1]));
          expect(cruas.every((id) => permitidas.has(id))).toBe(true);
          const alheias = outro.visao!.mao.map((c) => c.id);
          expect(v.mao.some((c) => alheias.includes(c.id))).toBe(false);
          expect(v.descarte.some((c) => alheias.includes(c.id))).toBe(false);
          if (v.espiadas.length) {
            espiadas++;
            expect(v.vez).toBe(eu.assento);
            expect(outro.visao!.espiadas).toEqual([]);
          }
          expect(Object.keys(v)).not.toContain('maos');
          expect(Object.keys(v)).not.toContain('compra');
          if (v.vez !== eu.assento) expect(v.jogaveis).toEqual([]);
        }
        const da = a.minhaVez ? a : b;
        const antes = a.visao!.versao;
        const j = da.visao!.fase.tipo === 'espiar' ? ({ tipo: 'espiar' } as const) : decidir(da.visao!, 'facil', s);
        da.joga(j);
        await ate(() => a.visao!.versao > antes && b.visao!.versao > antes);
      }
    }
    expect(espiadas).toBeGreaterThan(0);
  });

  it('a mesma jogada enviada duas vezes só vale uma', async () => {
    const url = await ligar();
    const [a, b] = await partida(url);
    const da = a.minhaVez ? a : b;
    const versao = da.visao!.versao;
    const j = decidir(da.visao!, 'facil', semente(1));
    da.joga(j, versao);
    da.joga(j, versao);
    await ate(() => da.recusas.length > 0);
    expect(da.recusas).toEqual(['versao-antiga']);
    expect(da.visao!.versao).toBe(versao + 1);
  });

  it('recusa jogada fora da vez e carta que não está na mão', async () => {
    const url = await ligar();
    const [a, b] = await partida(url);
    const [da, fora] = a.minhaVez ? [a, b] : [b, a];
    fora.joga({ tipo: 'comprar' });
    await ate(() => fora.recusas.includes('nao-e-sua-vez'));
    da.joga({ tipo: 'jogar', carta: fora.visao!.mao[0]!.id });
    await ate(() => da.recusas.includes('jogada-invalida'));
    expect(a.visao!.versao).toBe(1);
  });
});

describe('quedas', () => {
  it('quem cai volta para a mesma mão', async () => {
    const url = await ligar({ tempos: { ausencia: 5000 } });
    const [a, b] = await partida(url);
    const mao = b.visao!.mao;
    b.ws.terminate();
    await ate(() => a.sala!.assentos[1]!.conectado === false);
    const b2 = await Jogador.abrir(url);
    b2.manda({ t: 'voltar', codigo: b.codigo, chave: b.chave });
    await ate(() => b2.visao);
    expect(b2.assento).toBe(1);
    expect(b2.visao!.mao).toEqual(mao);
    await ate(() => a.sala!.assentos[1]!.conectado);
    await ateOFim([a, b2]);
  });

  it('chave errada não devolve o lugar e a volta fecha a conexão antiga', async () => {
    const url = await ligar();
    const [a, b] = await partida(url);
    const x = await Jogador.abrir(url);
    x.manda({ t: 'voltar', codigo: a.codigo, chave: b.chave.replace(/^./, (c) => (c === 'A' ? 'B' : 'A')) });
    await ate(() => x.erros.includes('sessao-expirada'));
    expect(x.visao).toBeNull();
    x.manda({ t: 'voltar', codigo: a.codigo, chave: b.chave });
    await ate(() => x.visao && b.fechou === 4001);
    await respiro();
    expect(a.sala!.assentos[1]!.conectado).toBe(true);
  });

  it('um bot joga por quem não volta, e a partida termina', async () => {
    const url = await ligar();
    const [a, b] = await partida(url);
    b.ws.terminate();
    const s = semente(3);
    await ate(() => {
      if (a.minhaVez && a.ws.readyState === WebSocket.OPEN && jogou !== a.visao!.versao) {
        jogou = a.visao!.versao;
        a.joga(decidir(a.visao!, 'facil', s));
      }
      return a.visao!.resultado;
    }, 20_000);
  }, 25_000);
  let jogou = -1;

  it('quem sai no meio da partida é trocado por um bot; a sala vazia some', async () => {
    const url = await ligar();
    const [a, b] = await partida(url);
    b.manda({ t: 'sair' });
    await ate(() => a.sala!.assentos[1]!.bot === 'medio');
    a.ws.terminate();
    await respiro(500);
    const x = await Jogador.abrir(url);
    x.manda({ t: 'voltar', codigo: a.codigo, chave: a.chave });
    await ate(() => x.erros.includes('sessao-expirada'));
  });
});
