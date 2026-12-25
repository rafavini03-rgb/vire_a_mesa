import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { DIFICULDADES, type Dificuldade } from '../src/bots/index.ts';
import type { Jogada } from '../src/motor/regras.ts';
import { FECHOU_OUTRA_ABA, limparApelido, limparCodigo, type CodigoErro, type DoCliente, type DoServidor } from '../src/rede/protocolo.ts';
import { novoCodigo, Sala, TEMPOS, type Conexao, type Tempos } from './sala.ts';

export interface Opcoes {
  tempos?: Partial<Tempos>;
  maxSalas?: number;
  /** Pasta da versão web compilada, para jogar na rede local sem outro servidor. */
  pastaWeb?: string;
  /** Origens web aceitas; vazio aceita qualquer uma. */
  origens?: string[];
}

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
const MENSAGENS_POR_10S = 80;

const inteiro = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const ehDificuldade = (x: unknown): x is Dificuldade => DIFICULDADES.includes(x as Dificuldade);

function lerJogada(x: unknown): Jogada | null {
  if (typeof x !== 'object' || x === null) return null;
  const j = x as Record<string, unknown>;
  switch (j.tipo) {
    case 'jogar':
    case 'reciclar':
      return inteiro(j.carta) ? { tipo: j.tipo, carta: j.carta } : null;
    case 'ordenar':
      return inteiro(j.topo) ? { tipo: 'ordenar', topo: j.topo } : null;
    case 'comprar':
    case 'encerrar':
    case 'passar':
    case 'espiar':
    case 'dispensar':
      return { tipo: j.tipo };
    default:
      return null;
  }
}

/** Nada do que chega é confiável: só passa adiante o que tem a forma esperada. */
export function lerMensagem(texto: string): DoCliente | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  const texto_ = (k: string) => (typeof m[k] === 'string' ? (m[k] as string).slice(0, 200) : '');
  switch (m.t) {
    case 'criar':
      return { t: 'criar', apelido: limparApelido(texto_('apelido')) };
    case 'entrar':
      return { t: 'entrar', codigo: limparCodigo(texto_('codigo')), apelido: limparApelido(texto_('apelido')) };
    case 'voltar':
      return { t: 'voltar', codigo: limparCodigo(texto_('codigo')), chave: texto_('chave') };
    case 'por-bot':
      return ehDificuldade(m.dificuldade) ? { t: 'por-bot', dificuldade: m.dificuldade } : null;
    case 'mudar-bot':
      return ehDificuldade(m.dificuldade) && inteiro(m.assento) ? { t: 'mudar-bot', assento: m.assento, dificuldade: m.dificuldade } : null;
    case 'tirar-bot':
      return inteiro(m.assento) ? { t: 'tirar-bot', assento: m.assento } : null;
    case 'jogar': {
      const jogada = lerJogada(m.jogada);
      return jogada && inteiro(m.versao) ? { t: 'jogar', jogada, versao: m.versao } : null;
    }
    case 'iniciar':
    case 'revanche':
    case 'sair':
      return { t: m.t };
    default:
      return null;
  }
}

export function criarServidor(opcoes: Opcoes = {}): Server {
  const tempos = { ...TEMPOS, ...opcoes.tempos };
  const maxSalas = opcoes.maxSalas ?? 500;
  const raiz = opcoes.pastaWeb ? resolve(opcoes.pastaWeb) : null;
  const salas = new Map<string, Sala>();

  const http = createServer(async (req, res) => {
    const responder = (codigo: number, corpo: string | Buffer, tipo = 'text/plain; charset=utf-8') =>
      res.writeHead(codigo, { 'Content-Type': tipo, 'X-Content-Type-Options': 'nosniff' }).end(req.method === 'HEAD' ? undefined : corpo);
    if (req.method !== 'GET' && req.method !== 'HEAD') return void responder(405, 'Método não aceito');
    let caminho: string;
    try {
      caminho = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
    } catch {
      return void responder(400, 'Endereço inválido');
    }
    if (caminho === '/saude') return void responder(200, JSON.stringify({ ok: true, salas: salas.size }), 'application/json');
    if (raiz) {
      const arquivo = resolve(raiz, `.${caminho.endsWith('/') ? `${caminho}index.html` : caminho}`);
      if (arquivo.startsWith(raiz + sep)) {
        try {
          return void responder(200, await readFile(arquivo), TIPOS[extname(arquivo)] ?? 'application/octet-stream');
        } catch {
          /* cai no 404 */
        }
      }
    }
    responder(404, raiz ? 'Não encontrado' : 'Servidor do Vira a Mesa. Abra o jogo para entrar em uma sala.');
  });

  const wss = new WebSocketServer({
    server: http,
    maxPayload: 4096,
    verifyClient: ({ origin }: { origin?: string }) => !opcoes.origens?.length || !origin || opcoes.origens.includes(origin),
  });

  const vivos = new WeakSet<WebSocket>();
  const batida = setInterval(() => {
    for (const ws of wss.clients) {
      if (!vivos.has(ws)) ws.terminate();
      vivos.delete(ws);
      ws.ping();
    }
  }, 20_000);
  http.on('close', () => clearInterval(batida));

  wss.on('connection', (ws) => {
    let sala: Sala | null = null;
    let recebidas = 0;
    let janela = Date.now();
    vivos.add(ws);
    ws.on('pong', () => vivos.add(ws));
    ws.on('error', () => ws.terminate());

    const enviar = (m: DoServidor) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    };
    const conexao: Conexao = {
      enviar,
      substituir: () => {
        sala = null;
        ws.close(FECHOU_OUTRA_ABA, 'Aberta em outro lugar');
      },
    };
    const largar = () => {
      const s = sala;
      sala = null;
      s?.sair(conexao);
    };
    const entrarEm = (s: Sala, erro: CodigoErro | null) => {
      if (erro) enviar({ t: 'erro', codigo: erro });
      else sala = s;
    };

    ws.on('message', (dados, binario) => {
      const agora = Date.now();
      if (agora - janela > 10_000) {
        janela = agora;
        recebidas = 0;
      }
      if (++recebidas > MENSAGENS_POR_10S) return ws.close(1008, 'Mensagens demais');

      const m = binario ? null : lerMensagem(String(dados));
      if (!m) return enviar({ t: 'erro', codigo: 'mensagem-invalida' });
      switch (m.t) {
        case 'criar': {
          if (!m.apelido) return enviar({ t: 'erro', codigo: 'apelido-invalido' });
          if (salas.size >= maxSalas) return enviar({ t: 'erro', codigo: 'servidor-cheio' });
          largar();
          let codigo = novoCodigo();
          while (salas.has(codigo)) codigo = novoCodigo();
          const nova = new Sala(codigo, tempos, () => salas.delete(codigo));
          salas.set(codigo, nova);
          return entrarEm(nova, nova.entrar(conexao, m.apelido));
        }
        case 'entrar': {
          if (!m.apelido) return enviar({ t: 'erro', codigo: 'apelido-invalido' });
          const alvo = salas.get(m.codigo);
          if (!alvo) return enviar({ t: 'erro', codigo: 'sala-inexistente' });
          if (alvo === sala) return;
          largar();
          return entrarEm(alvo, alvo.entrar(conexao, m.apelido));
        }
        case 'voltar': {
          const alvo = salas.get(m.codigo);
          if (!alvo) return enviar({ t: 'erro', codigo: 'sessao-expirada' });
          if (sala && sala !== alvo) largar();
          return entrarEm(alvo, alvo.voltar(conexao, m.chave));
        }
        case 'sair':
          return largar();
      }
      if (!sala) return enviar({ t: 'erro', codigo: 'sessao-expirada' });
      let erro: CodigoErro | null = null;
      if (m.t === 'por-bot') erro = sala.porBot(conexao, m.dificuldade);
      else if (m.t === 'mudar-bot') erro = sala.mudarBot(conexao, m.assento, m.dificuldade);
      else if (m.t === 'tirar-bot') erro = sala.mudarBot(conexao, m.assento, null);
      else if (m.t === 'iniciar') erro = sala.iniciar(conexao);
      else if (m.t === 'jogar') sala.jogar(conexao, m.jogada, m.versao);
      else sala.revanche(conexao);
      if (erro) enviar({ t: 'erro', codigo: erro });
    });

    ws.on('close', () => {
      sala?.caiu(conexao);
      sala = null;
    });
  });

  return http;
}
