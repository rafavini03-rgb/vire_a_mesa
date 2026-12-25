import { CORES, nomeDaCarta, type Carta } from '../motor/cartas.ts';
import type { Evento, Jogada } from '../motor/regras.ts';
import type { Visao } from '../motor/visao.ts';
import { frente, verso } from './arte.ts';
import { botao, el } from './dom.ts';
import { prefs, semMovimento } from './preferencias.ts';
import { tocar, vibrar } from './som.ts';

export interface Participante {
  nome: string;
  /** Texto curto ao lado do nome: dificuldade do bot ou "caiu". */
  nota: string;
  querRevanche: boolean;
}
export interface Ganchos {
  jogar(j: Jogada, versao: number): void;
  revanche(): void;
  sair(): void;
}

/** Intervalo mínimo entre confirmações, para um toque duplo não valer por duas. */
const RESPIRO = 350;

const ORDEM = (c: Carta) => CORES.indexOf(c.cor) * 20 + (typeof c.face === 'number' ? c.face : c.face === 'espiar' ? 10 : 11);

export class Mesa {
  readonly el: HTMLElement;
  private v: Visao | null = null;
  private gente: Participante[] = [];
  private aviso = '';
  private esperandoRevanche = false;

  private selecionada: number | null = null;
  /** Versão sobre a qual já saiu uma jogada; até ela mudar, nada mais é enviado. */
  private enviada = -1;
  private ultimaConfirmacao = 0;
  private vistoAte = -1;
  private nova: number | null = null;

  private readonly ganchos: Ganchos;
  private readonly cartas = new Map<number, HTMLButtonElement>();
  private readonly adversarios = el('div', { class: 'adversarios' });
  private readonly monte = el('button', { type: 'button', class: 'pilha monte', onclick: () => this.comprar() }, verso());
  private readonly naCompra = el('span', { class: 'conta' });
  private readonly descarte = el('div', { class: 'pilha descarte', role: 'img' });
  private readonly registro = el('div', { class: 'registro', aria: { live: 'polite' } });
  private readonly faixa = el('div', { class: 'faixa', role: 'status', hidden: true });
  private readonly painel = el('div', { class: 'painel' });
  private readonly comando = el('div', { class: 'comando' });
  private readonly mao = el('div', { class: 'mao', role: 'group', aria: { label: 'Sua mão' } });
  private readonly tampo: HTMLElement;
  private readonly fim = el('div', { class: 'fim', hidden: true, role: 'dialog', aria: { label: 'Fim da rodada' } });
  private readonly medidor = new ResizeObserver(() => this.arrumarMao());
  private readonly aoTeclar = (ev: KeyboardEvent) => this.teclar(ev);

  constructor(ganchos: Ganchos) {
    this.ganchos = ganchos;
    this.tampo = el(
      'div',
      { class: 'tampo' },
      el('div', { class: 'pilhas' }, el('div', { class: 'lugar' }, this.monte, this.naCompra), el('div', { class: 'lugar' }, this.descarte)),
      this.registro,
      this.painel,
    );
    this.el = el(
      'main',
      { class: 'jogo' },
      el('header', { class: 'topo' }, botao('Sair', () => ganchos.sair(), 'botao discreto'), this.adversarios),
      this.faixa,
      this.tampo,
      el('section', { class: 'rodape' }, this.comando, this.mao),
      this.fim,
    );
    this.medidor.observe(this.mao);
    addEventListener('keydown', this.aoTeclar);
  }

  destruir(): void {
    this.medidor.disconnect();
    removeEventListener('keydown', this.aoTeclar);
    this.el.remove();
  }

  /** Faixa de aviso, como a de reconexão. Vazia, some. */
  avisar(texto: string): void {
    this.aviso = texto;
    this.faixa.textContent = texto;
    this.faixa.hidden = !texto;
    if (this.v) this.desenharComando();
  }

  participantes(gente: Participante[]): void {
    this.gente = gente;
    if (!this.v) return;
    this.desenharAdversarios();
    if (this.v.resultado) this.desenharFim();
  }

  atualizar(v: Visao): void {
    const antes = this.v;
    const novaRodada = !antes || v.versao < antes.versao || (antes.resultado !== null && !v.resultado);
    if (novaRodada) {
      this.vistoAte = v.historico.at(-1)!.n;
      this.selecionada = null;
      this.nova = null;
      this.esperandoRevanche = false;
      this.registro.replaceChildren();
    }
    this.enviada = -1;
    this.v = v;
    if (antes && !novaRodada) this.nova = v.mao.find((c) => !antes.mao.some((a) => a.id === c.id))?.id ?? (v.vez === v.assento ? null : this.nova);
    if (this.selecionada !== null && !v.mao.some((c) => c.id === this.selecionada)) this.selecionada = null;
    // Só a carta comprada pode sair agora: já fica escolhida.
    if (v.fase.tipo === 'comprada') this.selecionada = v.fase.carta;

    const eventos = v.historico.filter((e) => e.n > this.vistoAte);
    this.vistoAte = v.historico.at(-1)!.n;
    const origens = this.origens(eventos);

    this.desenharAdversarios();
    this.desenharCentro();
    this.desenharMao();
    this.desenharComando();
    this.narrar(eventos);
    this.animar(eventos, origens);

    const minhaVez = this.minhaVez;
    if (minhaVez && (novaRodada || antes?.vez !== v.assento)) {
      tocar('vez');
      vibrar(25);
    }
    if (v.resultado && !antes?.resultado) {
      tocar(v.resultado.vencedores.includes(v.assento) ? 'vitoria' : 'derrota');
      this.desenharFim();
      this.fim.querySelector('button')?.focus({ preventScroll: true });
    }
    this.fim.hidden = !v.resultado;
    this.el.classList.toggle('acabou', !!v.resultado);
  }

  private get minhaVez(): boolean {
    return !!this.v && !this.v.resultado && this.v.vez === this.v.assento;
  }
  /** Fala com quem joga; os outros são chamados pelo nome. */
  private nome(assento: number): string {
    return assento === this.v!.assento ? 'Você' : (this.gente[assento]?.nome ?? `Jogador ${assento + 1}`);
  }

  // --- entrada ---------------------------------------------------------------

  private podeAgir(): boolean {
    return this.minhaVez && this.enviada !== this.v!.versao && !this.aviso;
  }
  private enviar(j: Jogada): void {
    const agora = performance.now();
    if (!this.podeAgir() || agora - this.ultimaConfirmacao < RESPIRO) return;
    this.ultimaConfirmacao = agora;
    this.enviada = this.v!.versao;
    this.ganchos.jogar(j, this.v!.versao);
  }
  private comprar(): void {
    if (this.v?.podeComprar) this.enviar({ tipo: 'comprar' });
  }
  private tocarNaCarta(id: number): void {
    const reciclando = this.minhaVez && this.v!.fase.tipo === 'reciclar';
    const serve = this.v!.jogaveis.includes(id);
    if (serve && !reciclando && (prefs.umToque || this.selecionada === id)) return this.enviar({ tipo: 'jogar', carta: id });
    if (this.selecionada !== id) this.selecionar(id);
    else if (!reciclando && this.v!.fase.tipo !== 'comprada') this.selecionar(null);
  }
  private selecionar(id: number | null): void {
    this.selecionada = id;
    this.marcarMao();
    this.desenharComando();
  }
  private teclar(ev: KeyboardEvent): void {
    if (!this.v || this.v.resultado || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const ids = this.ordenada().map((c) => c.id);
    const mover = (d: number) => {
      const i = this.selecionada === null ? (d > 0 ? -1 : 0) : ids.indexOf(this.selecionada);
      const id = ids[(i + d + ids.length) % ids.length]!;
      this.selecionar(id);
      this.cartas.get(id)?.focus({ preventScroll: true });
    };
    const tecla = ev.key.toLowerCase();
    if (tecla === 'arrowright') mover(1);
    else if (tecla === 'arrowleft') mover(-1);
    else if (tecla === 'escape' && this.v.fase.tipo !== 'comprada') this.selecionar(null);
    else if (tecla === 'c') this.comprar();
    else if (tecla === 'e' && this.v.fase.tipo === 'comprada') this.enviar({ tipo: 'encerrar' });
    else if ((tecla === 'enter' || tecla === ' ') && !ev.repeat && !(ev.target instanceof HTMLButtonElement) && this.selecionada !== null) {
      this.comando.querySelector<HTMLButtonElement>('.principal:not(:disabled)')?.click();
    } else return;
    ev.preventDefault();
  }

  // --- desenho ---------------------------------------------------------------

  private desenharAdversarios(): void {
    const v = this.v!;
    const n = v.contagem.length;
    const ordem = Array.from({ length: n - 1 }, (_, i) => (v.assento + 1 + i) % n);
    this.adversarios.replaceChildren(
      ...ordem.map((a) => {
        const cartas = v.contagem[a]!;
        const vez = v.vez === a && !v.resultado;
        return el(
          'div',
          { class: `adversario${vez ? ' na-vez' : ''}`, data: { assento: a }, aria: { label: `${this.nome(a)}, ${cartas} ${cartas === 1 ? 'carta' : 'cartas'}${vez ? ', é a vez' : ''}` } },
          el('div', { class: `leque${cartas === 1 ? ' ultima' : ''}` }, verso(), el('strong', {}, String(cartas))),
          el('div', { class: 'quem' }, el('span', { class: 'nome' }, this.nome(a)), el('span', { class: 'nota' }, vez ? 'jogando' : (this.gente[a]?.nota ?? ''))),
        );
      }),
    );
  }

  private desenharCentro(): void {
    const v = this.v!;
    this.monte.disabled = !v.podeComprar;
    this.monte.classList.toggle('chama', v.podeComprar);
    this.monte.setAttribute('aria-label', v.podeComprar ? 'Comprar uma carta' : `Monte de compra, ${v.naCompra} cartas`);
    this.naCompra.textContent = v.podeComprar ? 'Comprar' : String(v.naCompra);
    const anterior = v.descarte.at(-2);
    this.descarte.setAttribute('aria-label', `Na mesa: ${nomeDaCarta(v.topo)}`);
    this.descarte.replaceChildren(...(anterior ? [frente(anterior)] : []), frente(v.topo));
    this.desenharPainel();
  }

  private desenharPainel(): void {
    const v = this.v!;
    const fase = this.minhaVez ? v.fase.tipo : 'jogar';
    if (fase === 'espiar') {
      this.painel.replaceChildren(
        el('p', {}, 'Espiar as duas próximas cartas do monte?'),
        el('div', { class: 'linha' }, botao('Espiar', () => this.enviar({ tipo: 'espiar' }), 'botao principal'), botao('Dispensar', () => this.enviar({ tipo: 'dispensar' }))),
      );
    } else if (fase === 'espiando') {
      const [primeira, segunda] = v.espiadas;
      const opcao = (c: Carta, legenda: string) =>
        el('button', { type: 'button', class: 'espiada', onclick: () => this.enviar({ tipo: 'ordenar', topo: c.id }), aria: { label: `Deixar ${nomeDaCarta(c)} em cima` } }, frente(c), el('span', {}, legenda));
      this.painel.replaceChildren(
        el('p', {}, segunda ? 'Toque na carta que fica em cima do monte.' : 'Só resta esta carta no monte.'),
        el('div', { class: 'linha' }, primeira ? opcao(primeira, segunda ? 'Já está em cima' : 'Manter') : null, segunda ? opcao(segunda, 'Passar para cima') : null),
      );
    } else {
      this.painel.replaceChildren();
    }
    this.painel.hidden = !this.painel.hasChildNodes();
    this.registro.hidden = !this.painel.hidden;
  }

  private ordenada(): Carta[] {
    return [...this.v!.mao].sort((a, b) => ORDEM(a) - ORDEM(b) || a.id - b.id);
  }

  private desenharMao(): void {
    const mao = this.ordenada();
    for (const [id, b] of this.cartas) {
      if (mao.some((c) => c.id === id)) continue;
      if (b === document.activeElement) b.blur();
      b.remove();
      this.cartas.delete(id);
    }
    mao.forEach((c, i) => {
      let b = this.cartas.get(c.id);
      if (!b) {
        b = el('button', { type: 'button', class: 'carta', onclick: () => this.tocarNaCarta(c.id) }, frente(c));
        this.cartas.set(c.id, b);
      }
      if (this.mao.children[i] !== b) this.mao.insertBefore(b, this.mao.children[i] ?? null);
    });
    this.arrumarMao();
    this.marcarMao();
  }

  /** Sobrepõe as cartas até a faixa do índice; se ainda não couber, abre outra fileira. */
  private arrumarMao(): void {
    const total = this.mao.children.length;
    const largura = this.mao.clientWidth;
    if (!total || !largura) return;
    const w = parseFloat(getComputedStyle(this.mao).getPropertyValue('--carta')) || 80;
    const faixa = w * 0.42;
    const cabem = Math.max(2, Math.floor((largura - w) / faixa) + 1);
    const fileiras = Math.ceil(total / cabem);
    const porFileira = Math.ceil(total / fileiras);
    const descida = w * 0.68;
    this.mao.style.height = `${w * 1.4 + descida * (fileiras - 1) + 18}px`;
    [...this.mao.children].forEach((c, i) => {
      const f = Math.floor(i / porFileira);
      const nela = Math.min(porFileira, total - f * porFileira);
      const passo = nela > 1 ? Math.min(w + 6, (largura - w) / (nela - 1)) : 0;
      const inicio = (largura - (passo * (nela - 1) + w)) / 2;
      (c as HTMLElement).style.left = `${inicio + passo * (i % porFileira)}px`;
      (c as HTMLElement).style.top = `${18 + f * descida}px`;
      (c as HTMLElement).style.zIndex = String(i);
    });
  }

  private marcarMao(): void {
    const v = this.v!;
    const reciclando = this.minhaVez && v.fase.tipo === 'reciclar';
    const escolhendo = this.minhaVez && !v.fase.tipo.startsWith('espi');
    const primeira = this.ordenada()[0]?.id;
    for (const c of v.mao) {
      const b = this.cartas.get(c.id)!;
      const serve = v.jogaveis.includes(c.id) || reciclando;
      const marcada = this.selecionada === c.id;
      b.classList.toggle('serve', serve);
      b.classList.toggle('apagada', escolhendo && !serve);
      b.classList.toggle('marcada', marcada);
      b.classList.toggle('nova', this.nova === c.id);
      b.setAttribute('aria-pressed', String(marcada));
      b.setAttribute('aria-label', `${nomeDaCarta(c)}${this.minhaVez ? (serve ? ', serve' : ', não serve agora') : ''}`);
      b.tabIndex = marcada || (this.selecionada === null && c.id === primeira) ? 0 : -1;
    }
  }

  private desenharComando(): void {
    const v = this.v!;
    const c = v.mao.find((x) => x.id === this.selecionada);
    const serve = !!c && v.jogaveis.includes(c.id);
    let titulo = `Vez de ${this.nome(v.vez)}`;
    let dica = c ? nomeDaCarta(c) : '';
    const botoes: HTMLButtonElement[] = [];
    if (v.resultado) titulo = 'Fim da rodada';
    else if (this.minhaVez) {
      titulo = 'Sua vez';
      switch (v.fase.tipo) {
        case 'comprada':
          dica = c ? `${nomeDaCarta(c)} serve.` : '';
          botoes.push(
            botao('Jogar', () => c && this.enviar({ tipo: 'jogar', carta: c.id }), 'botao principal'),
            botao('Guardar', () => this.enviar({ tipo: 'encerrar' })),
          );
          break;
        case 'reciclar':
          dica = c ? `Trocar ${nomeDaCarta(c)}?` : 'Escolha uma carta para trocar.';
          botoes.push(
            Object.assign(botao('Trocar', () => c && this.enviar({ tipo: 'reciclar', carta: c.id }), 'botao principal'), { disabled: !c }),
            botao('Dispensar', () => this.enviar({ tipo: 'dispensar' })),
          );
          break;
        case 'espiar':
        case 'espiando':
          dica ||= 'Você jogou Espiar.';
          break;
        default:
          if (v.podePassar) {
            dica = 'Sem jogada e sem cartas para comprar.';
            botoes.push(botao('Passar a vez', () => this.enviar({ tipo: 'passar' }), 'botao principal'));
          } else if (v.podeComprar) {
            dica = c ? `${nomeDaCarta(c)} não serve agora.` : 'Nenhuma carta serve.';
            botoes.push(botao('Comprar', () => this.comprar(), 'botao principal'));
          } else {
            dica = c ? nomeDaCarta(c) + (serve ? '' : ' não serve agora.') : 'Escolha uma carta em destaque.';
            botoes.push(Object.assign(botao('Jogar', () => c && this.enviar({ tipo: 'jogar', carta: c.id }), 'botao principal'), { disabled: !serve }));
          }
      }
    }
    if (this.aviso) for (const b of botoes) b.disabled = true;
    this.comando.classList.toggle('minha', this.minhaVez);
    this.comando.replaceChildren(el('div', { class: 'fala' }, el('strong', {}, titulo), el('span', {}, dica)), el('div', { class: 'linha' }, ...botoes));
  }

  private frase(e: Evento): string {
    if (e.tipo === 'reembaralhou') return 'O monte acabou: os descartes foram embaralhados.';
    const q = this.nome(e.assento);
    switch (e.tipo) {
      case 'inicio':
        return `${q} começa a rodada.`;
      case 'jogou':
        return `${q} jogou ${nomeDaCarta(e.carta)}.`;
      case 'comprou':
        return `${q} comprou uma carta.`;
      case 'passou':
        return `${q} passou a vez.`;
      case 'espiou':
        return `${q} espiou o monte.`;
      case 'reciclou':
        return `${q} trocou uma carta.`;
      case 'dispensou':
        return `${q} dispensou o efeito.`;
    }
  }
  private narrar(eventos: Evento[]): void {
    const novos = this.registro.hasChildNodes() ? eventos : this.v!.historico.slice(-1);
    for (const e of novos) this.registro.append(el('p', {}, this.frase(e)));
    while (this.registro.children.length > 2) this.registro.firstChild!.remove();
  }

  private desenharFim(): void {
    const { vencedores, motivo } = this.v!.resultado!;
    const eu = vencedores.includes(this.v!.assento);
    const nomes = new Intl.ListFormat('pt-BR').format(vencedores.map((a) => (a === this.v!.assento ? 'você' : this.nome(a))));
    const titulo = vencedores.length > 1 ? 'Empate!' : eu ? 'Você virou a mesa!' : `${this.nome(vencedores[0]!)} virou a mesa!`;
    const texto =
      motivo === 'descarte'
        ? eu
          ? 'Você ficou sem cartas primeiro.'
          : `Ficou sem cartas primeiro. Você terminou com ${this.v!.mao.length}.`
        : vencedores.length > 1
          ? `Ninguém tinha jogada. A vitória é dividida entre ${nomes}.`
          : `Ninguém tinha jogada. Vence quem ficou com menos cartas: ${nomes}.`;
    const faltam = this.gente.filter((g, a) => a !== this.v!.assento && !g.querRevanche).map((g) => g.nome);
    const querem = this.gente.filter((g, a) => a !== this.v!.assento && g.querRevanche && g.nota === '').map((g) => g.nome);
    const lista = (l: string[]) => new Intl.ListFormat('pt-BR').format(l);
    const revanche = botao(this.esperandoRevanche ? 'Revanche pedida' : 'Revanche', () => {
      this.esperandoRevanche = true;
      revanche.disabled = true;
      this.ganchos.revanche();
    }, 'botao principal');
    revanche.disabled = this.esperandoRevanche;
    const espera = this.esperandoRevanche && faltam.length ? `Aguardando ${lista(faltam)}.` : querem.length ? `${lista(querem)} quer revanche.` : '';
    this.fim.replaceChildren(
      el('h2', {}, titulo),
      el('p', {}, texto),
      el('p', { class: 'nota', hidden: !espera }, espera),
      el('div', { class: 'linha' }, revanche, botao('Sair', () => this.ganchos.sair())),
    );
  }

  // --- movimento -------------------------------------------------------------

  private caixa(assento: number): DOMRect | undefined {
    return this.adversarios.querySelector(`[data-assento="${assento}"] .leque`)?.getBoundingClientRect();
  }
  /** Posições de saída, medidas antes de a tela mudar. */
  private origens(eventos: Evento[]): Map<number, DOMRect> {
    const m = new Map<number, DOMRect>();
    for (const e of eventos) {
      if (e.tipo !== 'jogou') continue;
      const de = e.assento === this.v!.assento ? this.cartas.get(e.carta.id)?.getBoundingClientRect() : this.caixa(e.assento);
      if (de) m.set(e.n, de);
    }
    return m;
  }
  private animar(eventos: Evento[], origens: Map<number, DOMRect>): void {
    for (const e of eventos) {
      if (e.tipo === 'jogou') {
        tocar('descartar');
        const de = origens.get(e.n);
        const topo = this.descarte.lastElementChild as SVGElement;
        if (de) this.voar(frente(e.carta), de, this.descarte.getBoundingClientRect(), topo);
      } else if (e.tipo === 'comprou' || e.tipo === 'reciclou') {
        tocar('comprar');
        const minha = this.nova === null ? undefined : this.cartas.get(this.nova);
        const para = e.assento === this.v!.assento ? minha?.getBoundingClientRect() : this.caixa(e.assento);
        if (para) this.voar(verso(), this.monte.getBoundingClientRect(), para, e.assento === this.v!.assento ? minha : undefined);
      }
    }
  }
  private voar(carta: SVGElement, de: DOMRect, para: DOMRect, esconder?: HTMLElement | SVGElement): void {
    if (semMovimento() || !de.width || !para.width) return;
    const v = el('div', { class: 'voando', style: `left:${para.left}px;top:${para.top}px;width:${para.width}px` });
    v.append(carta);
    document.body.append(v);
    if (esconder) esconder.style.visibility = 'hidden';
    const a = v.animate(
      [{ transform: `translate(${de.left - para.left}px, ${de.top - para.top}px) scale(${de.width / para.width})` }, { transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
    const acabar = () => {
      v.remove();
      if (esconder) esconder.style.visibility = '';
    };
    a.onfinish = a.oncancel = acabar;
  }
}
