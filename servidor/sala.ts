import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { decidir, type Dificuldade } from '../src/bots/index.ts';
import type { Sorteio } from '../src/motor/cartas.ts';
import { aplicar, MAX_JOGADORES, MIN_JOGADORES, novaRodada, type Estado, type Jogada } from '../src/motor/regras.ts';
import { visaoDe } from '../src/motor/visao.ts';
import { ALFABETO_CODIGO, TAMANHO_CODIGO, type CodigoErro, type DoServidor, type SalaPublica } from '../src/rede/protocolo.ts';

export interface Tempos {
  /** Pausa antes de cada jogada de bot. */
  bot: number;
  /** Quanto se espera por quem caiu antes de um bot jogar no lugar. */
  ausencia: number;
  /** Quanto dura uma sala sem ninguém conectado. */
  abandono: number;
}
export const TEMPOS: Tempos = { bot: 1100, ausencia: 20_000, abandono: 10 * 60_000 };

/** O que a sala precisa de uma conexão. */
export interface Conexao {
  enviar(m: DoServidor): void;
  substituir(): void;
}

interface Lugar {
  nome: string;
  bot: Dificuldade | null;
  /** Segredo de reconexão; null em assentos de bot. */
  chave: string | null;
  conexao: Conexao | null;
  caiuEm: number;
  querRevanche: boolean;
}

/** Eventos recentes bastam para a interface animar; os bots do servidor leem tudo. */
const HISTORICO_ENVIADO = 24;
const NOMES_BOT = ['Jambo', 'Pipoca', 'Farofa', 'Cuscuz', 'Moqueca', 'Paçoca'];

const sorteio: Sorteio = () => randomInt(2 ** 32) / 2 ** 32;

export const novoCodigo = (): string =>
  Array.from({ length: TAMANHO_CODIGO }, () => ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)]).join('');

export class Sala {
  readonly codigo: string;
  private readonly lugares: Lugar[] = [];
  private estado: Estado | null = null;
  private relogio: NodeJS.Timeout | null = null;
  private fim: NodeJS.Timeout | null = null;
  private readonly tempos: Tempos;
  private readonly aoFechar: () => void;

  constructor(codigo: string, tempos: Tempos, aoFechar: () => void) {
    this.codigo = codigo;
    this.tempos = tempos;
    this.aoFechar = aoFechar;
  }

  private get emAndamento(): boolean {
    return this.estado !== null && this.estado.resultado === null;
  }
  private get anfitriao(): number {
    const conectado = this.lugares.findIndex((l) => l.chave && l.conexao);
    return conectado >= 0 ? conectado : this.lugares.findIndex((l) => l.chave);
  }
  private indice(conexao: Conexao): number {
    return this.lugares.findIndex((l) => l.conexao === conexao);
  }

  entrar(conexao: Conexao, apelido: string): CodigoErro | null {
    if (this.estado) return 'partida-em-andamento';
    if (this.lugares.length >= MAX_JOGADORES) return 'sala-cheia';
    const chave = randomBytes(24).toString('base64url');
    this.lugares.push({ nome: this.nomeLivre(apelido), bot: null, chave, conexao, caiuEm: 0, querRevanche: false });
    this.manter();
    conexao.enviar({ t: 'entrou', codigo: this.codigo, chave });
    this.publicar();
    return null;
  }

  voltar(conexao: Conexao, chave: string): CodigoErro | null {
    const dada = Buffer.from(chave);
    const lugar = this.lugares.find((l) => {
      const certa = l.chave && Buffer.from(l.chave);
      return certa && certa.length === dada.length && timingSafeEqual(certa, dada);
    });
    if (!lugar) return 'sessao-expirada';
    const antiga = lugar.conexao;
    lugar.conexao = conexao;
    if (antiga && antiga !== conexao) antiga.substituir();
    this.manter();
    conexao.enviar({ t: 'entrou', codigo: this.codigo, chave });
    this.publicar();
    return null;
  }

  /** A conexão caiu: o lugar fica guardado. */
  caiu(conexao: Conexao): void {
    const lugar = this.lugares[this.indice(conexao)];
    if (!lugar) return;
    lugar.conexao = null;
    lugar.caiuEm = Date.now();
    this.publicar();
    this.talvezRevanche();
    this.talvezAbandonar();
  }

  /** Saída por vontade própria: em jogo, um bot assume o lugar de vez. */
  sair(conexao: Conexao): void {
    const i = this.indice(conexao);
    const lugar = this.lugares[i];
    if (!lugar) return;
    if (this.emAndamento) Object.assign(lugar, { bot: 'medio', chave: null, conexao: null });
    else {
      this.lugares.splice(i, 1);
      // Sem esse participante o placar da rodada encerrada não vale mais: volta à espera.
      this.estado = null;
      for (const l of this.lugares) l.querRevanche = false;
    }
    if (!this.lugares.some((l) => l.chave)) return this.fechar();
    this.publicar();
    this.talvezAbandonar();
  }

  porBot(conexao: Conexao, dificuldade: Dificuldade): CodigoErro | null {
    const erro = this.soAnfitriao(conexao);
    if (erro) return erro;
    if (this.lugares.length >= MAX_JOGADORES) return 'sala-cheia';
    const nome = NOMES_BOT.find((n) => this.lugares.every((l) => l.nome !== n))!;
    this.lugares.push({ nome, bot: dificuldade, chave: null, conexao: null, caiuEm: 0, querRevanche: false });
    this.publicar();
    return null;
  }

  mudarBot(conexao: Conexao, assento: number, dificuldade: Dificuldade | null): CodigoErro | null {
    const erro = this.soAnfitriao(conexao);
    if (erro) return erro;
    const lugar = this.lugares[assento];
    if (!lugar?.bot) return 'mensagem-invalida';
    if (dificuldade) lugar.bot = dificuldade;
    else this.lugares.splice(assento, 1);
    this.publicar();
    return null;
  }

  iniciar(conexao: Conexao): CodigoErro | null {
    const erro = this.soAnfitriao(conexao);
    if (erro) return erro;
    if (this.lugares.length < MIN_JOGADORES) return 'mensagem-invalida';
    this.distribuir();
    return null;
  }

  jogar(conexao: Conexao, jogada: Jogada, versao: number): void {
    const assento = this.indice(conexao);
    if (!this.estado || assento < 0) return;
    const r = aplicar(this.estado, assento, jogada, versao, sorteio);
    if (!r.ok) {
      conexao.enviar({ t: 'recusada', motivo: r.motivo });
      // A visão atual corrige um cliente que tenha ficado para trás.
      conexao.enviar(this.visaoPara(assento));
      return;
    }
    this.estado = r.estado;
    this.publicar();
  }

  revanche(conexao: Conexao): void {
    const lugar = this.lugares[this.indice(conexao)];
    if (!lugar || !this.estado?.resultado) return;
    lugar.querRevanche = true;
    if (!this.talvezRevanche()) this.publicar();
  }

  fechar(): void {
    if (this.relogio) clearTimeout(this.relogio);
    if (this.fim) clearTimeout(this.fim);
    this.relogio = this.fim = null;
    this.aoFechar();
  }

  /** Mesmos participantes: começa quando todos os conectados aceitarem. */
  private talvezRevanche(): boolean {
    const presentes = this.lugares.filter((l) => l.conexao);
    if (!this.estado?.resultado || presentes.length === 0 || !presentes.every((l) => l.querRevanche)) return false;
    this.distribuir();
    return true;
  }

  private distribuir(): void {
    for (const l of this.lugares) l.querRevanche = false;
    // A versão segue de uma rodada para outra: uma jogada atrasada não vale na revanche.
    this.estado = novaRodada(this.lugares.length, sorteio, (this.estado?.versao ?? 0) + 1);
    this.publicar();
  }

  private soAnfitriao(conexao: Conexao): CodigoErro | null {
    if (this.indice(conexao) !== this.anfitriao) return 'nao-permitido';
    return this.estado ? 'partida-em-andamento' : null;
  }

  private nomeLivre(apelido: string): string {
    let nome = apelido;
    for (let n = 2; this.lugares.some((l) => l.nome === nome); n++) nome = `${apelido} ${n}`;
    return nome;
  }

  private visaoPara(assento: number): DoServidor {
    const visao = visaoDe(this.estado!, assento);
    return { t: 'visao', visao: { ...visao, historico: visao.historico.slice(-HISTORICO_ENVIADO) } };
  }

  private publicar(): void {
    const sala: SalaPublica = {
      codigo: this.codigo,
      anfitriao: this.anfitriao,
      emJogo: this.estado !== null,
      assentos: this.lugares.map((l) => ({
        nome: l.nome,
        bot: l.bot,
        conectado: l.bot !== null || l.conexao !== null,
        querRevanche: l.querRevanche,
      })),
    };
    this.lugares.forEach((l, assento) => {
      l.conexao?.enviar({ t: 'sala', sala, assento });
      if (this.estado) l.conexao?.enviar(this.visaoPara(assento));
    });
    this.agendar();
  }

  /** Se a vez é de um bot, ou de alguém que caiu, marca a jogada automática. */
  private agendar(): void {
    if (this.relogio) clearTimeout(this.relogio);
    this.relogio = null;
    const e = this.estado;
    if (!e || e.resultado || !this.lugares.some((l) => l.conexao)) return;
    const lugar = this.lugares[e.vez]!;
    if (!lugar.bot && lugar.conexao) return;
    const espera = lugar.bot ? 0 : Math.max(0, lugar.caiuEm + this.tempos.ausencia - Date.now());
    this.relogio = setTimeout(() => {
      const assento = e.vez;
      const r = aplicar(e, assento, decidir(visaoDe(e, assento), lugar.bot ?? 'medio', sorteio), e.versao, sorteio);
      if (r.ok) this.estado = r.estado;
      this.publicar();
    }, this.tempos.bot + espera);
  }

  private manter(): void {
    if (this.fim) clearTimeout(this.fim);
    this.fim = null;
  }
  private talvezAbandonar(): void {
    if (this.lugares.some((l) => l.conexao)) return;
    this.manter();
    this.fim = setTimeout(() => this.fechar(), this.tempos.abandono);
  }
}
