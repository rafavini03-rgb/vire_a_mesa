import { Capacitor } from '@capacitor/core';
import { FECHOU_OUTRA_ABA, type DoCliente, type DoServidor } from './protocolo.ts';

/**
 * Onde está o servidor de salas. VITE_SERVIDOR_URL decide; sem ela, vale o
 * servidor local em desenvolvimento e quando o próprio servidor entrega a página
 * por http. Nos builds publicados sem endereço, o multiplayer fica desligado.
 */
export function enderecoDoServidor(): string | null {
  const definido = import.meta.env.VITE_SERVIDOR_URL?.trim();
  const mesma = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
  if (definido === 'mesma-origem') return mesma;
  if (definido) return definido;
  if (import.meta.env.DEV) return `ws://${location.hostname}:8787`;
  return location.protocol === 'http:' && !Capacitor.isNativePlatform() ? mesma : null;
}

interface Sessao {
  codigo: string;
  chave: string;
}
const CHAVE = 'vira-a-mesa:sala';

/** A aba lembra a própria sala; o aparelho lembra a última, para quando o app é fechado. */
export function sessaoGuardada(): Sessao | null {
  try {
    return JSON.parse(sessionStorage.getItem(CHAVE) ?? localStorage.getItem(CHAVE) ?? 'null') as Sessao | null;
  } catch {
    return null;
  }
}
function guardarSessao(s: Sessao | null): void {
  try {
    for (const onde of [sessionStorage, localStorage]) {
      if (s) onde.setItem(CHAVE, JSON.stringify(s));
      else onde.removeItem(CHAVE);
    }
  } catch {
    /* sem armazenamento, a volta só funciona nesta tela */
  }
}

export type Ligacao = 'conectando' | 'aberta' | 'reconectando' | 'outra-aba';
const ESPERAS = [500, 1000, 2000, 4000, 8000];

export class ClienteDeSala {
  private ws: WebSocket | null = null;
  private sessao: Sessao | null = null;
  private tentativas = 0;
  private relogio: ReturnType<typeof setTimeout> | undefined;
  private encerrado = false;
  private readonly url: string;
  private readonly aoReceber: (m: DoServidor) => void;
  private readonly aoLigar: (l: Ligacao) => void;
  private readonly aoVoltarARede = () => {
    if (!this.ws || this.ws.readyState > WebSocket.OPEN) this.conectar();
  };

  constructor(url: string, aoReceber: (m: DoServidor) => void, aoLigar: (l: Ligacao) => void) {
    this.url = url;
    this.aoReceber = aoReceber;
    this.aoLigar = aoLigar;
    addEventListener('online', this.aoVoltarARede);
  }

  /** Abre a conexão e faz o primeiro pedido: criar, entrar ou voltar. */
  abrir(primeiro: DoCliente): void {
    if (primeiro.t === 'voltar') this.sessao = primeiro;
    this.conectar(primeiro);
  }

  enviar(m: DoCliente): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  /** Sai da sala de propósito. */
  sair(): void {
    this.enviar({ t: 'sair' });
    guardarSessao(null);
    this.desligar();
  }
  desligar(): void {
    this.encerrado = true;
    clearTimeout(this.relogio);
    removeEventListener('online', this.aoVoltarARede);
    this.ws?.close();
  }

  private conectar(primeiro?: DoCliente): void {
    if (this.encerrado) return;
    clearTimeout(this.relogio);
    this.aoLigar(this.sessao && !primeiro ? 'reconectando' : 'conectando');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      return this.tentarDepois(primeiro);
    }
    this.ws = ws;
    // Sem resposta em 8 s, desiste desta tentativa e parte para a próxima.
    const prazo = setTimeout(() => ws.close(), 8000);
    ws.onopen = () => {
      clearTimeout(prazo);
      this.tentativas = 0;
      const pedido = this.sessao ? ({ t: 'voltar', codigo: this.sessao.codigo, chave: this.sessao.chave } as const) : primeiro;
      if (pedido) this.enviar(pedido);
      this.aoLigar('aberta');
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(String(ev.data)) as DoServidor;
      if (m.t === 'entrou') {
        this.sessao = { codigo: m.codigo, chave: m.chave };
        guardarSessao(this.sessao);
      } else if (m.t === 'erro' && m.codigo === 'sessao-expirada') {
        this.sessao = null;
        guardarSessao(null);
      }
      this.aoReceber(m);
    };
    ws.onclose = (ev) => {
      clearTimeout(prazo);
      if (this.ws !== ws || this.encerrado) return;
      if (ev.code === FECHOU_OUTRA_ABA) {
        this.desligar();
        this.aoLigar('outra-aba');
      } else this.tentarDepois(primeiro);
    };
  }

  private tentarDepois(primeiro?: DoCliente): void {
    this.aoLigar(this.sessao ? 'reconectando' : 'conectando');
    this.relogio = setTimeout(() => this.conectar(primeiro), ESPERAS[Math.min(this.tentativas++, ESPERAS.length - 1)]);
  }
}
