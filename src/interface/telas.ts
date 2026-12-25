import { DIFICULDADES, NOME_DIFICULDADE, type Dificuldade } from '../bots/index.ts';
import { CORES, criarBaralho, NOME_COR, type Carta, type Cor, type Face } from '../motor/cartas.ts';
import { limparApelido, limparCodigo, TAMANHO_APELIDO, TAMANHO_CODIGO, type SalaPublica } from '../rede/protocolo.ts';
import { frente, mesaTombada, simbolo, TONS } from './arte.ts';
import { botao, el, escolha, svg } from './dom.ts';
import { guardar, prefs } from './preferencias.ts';

const NIVEIS = DIFICULDADES.map((d) => [d, NOME_DIFICULDADE[d]] as const);
const baralho = criarBaralho();
const carta = (cor: Cor, face: Face): Carta => baralho.find((c) => c.cor === cor && c.face === face)!;

const pagina = (titulo: string, voltar: () => void, ...filhos: (Node | string | null)[]) =>
  el('main', { class: 'pagina' }, el('header', {}, botao('Voltar', voltar, 'botao discreto'), el('h1', {}, titulo)), ...filhos);

export function telaInicial(ir: { solo(): void; online(): void; ajuda(): void; ajustes(): void }): HTMLElement {
  const solta = (c: Carta, classe: string) => el('div', { class: `solta ${classe}` }, frente(c));
  return el(
    'main',
    { class: 'inicio' },
    el(
      'div',
      { class: 'cena', aria: { hidden: true } },
      svg(`<svg class="mesa-grande" viewBox="0 0 100 100">${mesaTombada('#ffc01e', '#8f5fd0')}</svg>`),
      solta(carta('onda', 7), 'a'),
      solta(carta('folha', 3), 'b'),
      solta(carta('caju', 9), 'c'),
    ),
    el(
      'div',
      { class: 'menu' },
      el('h1', {}, el('span', {}, 'Vira a'), el('span', {}, 'Mesa')),
      botao('Jogar contra bots', ir.solo, 'botao principal grande'),
      botao('Multiplayer', ir.online, 'botao grande'),
      el('div', { class: 'linha' }, botao('Como jogar', ir.ajuda, 'botao'), botao('Configurações', ir.ajustes, 'botao')),
      el('p', { class: 'versao' }, `Versão ${__VERSAO__}`),
    ),
  );
}

export function telaSolo(voltar: () => void, comecar: (bots: Dificuldade[]) => void): HTMLElement {
  const lugares = el('div', { class: 'lugares' });
  const desenhar = () =>
    lugares.replaceChildren(
      ...prefs.bots.map((d, i) =>
        el('div', { class: 'assento' }, el('strong', {}, `Bot ${i + 1}`), escolha(`Dificuldade do bot ${i + 1}`, NIVEIS, d, (n) => guardar({ bots: prefs.bots.map((x, k) => (k === i ? n : x)) }))),
      ),
    );
  desenhar();
  const quantos = escolha('Quantos bots', [['1', '1 bot'], ['2', '2 bots'], ['3', '3 bots']] as const, String(prefs.bots.length) as '1' | '2' | '3', (q) => {
    guardar({ bots: Array.from({ length: Number(q) }, (_, i) => prefs.bots[i] ?? 'medio') });
    desenhar();
  });
  return pagina('Contra bots', voltar, quantos, lugares, botao('Começar', () => comecar([...prefs.bots]), 'botao principal grande'));
}

export function telaAjuda(voltar: () => void): HTMLElement {
  const exemplo = (...cs: Carta[]) => el('div', { class: 'exemplo', aria: { hidden: true } }, ...cs.map(frente));
  const legenda = (cor: Cor) => {
    const s = el('span', { class: 'ficha', style: `background:${TONS[cor].cor};color:${TONS[cor].texto}` }, simbolo(cor, TONS[cor].cor), NOME_COR[cor]);
    return s;
  };
  return pagina(
    'Como jogar',
    voltar,
    el('p', { class: 'destaque' }, 'Fique sem cartas antes de todo mundo.'),
    el('h2', {}, 'Na sua vez'),
    el('p', {}, 'Descarte uma carta que combine com a do centro: mesma cor, mesmo número ou mesma ação.'),
    exemplo(carta('caju', 7), carta('caju', 2), carta('onda', 7)),
    el('p', {}, 'Nenhuma serve? Compre uma. Se ela servir, você pode jogar na hora ou guardar.'),
    el('h2', {}, 'As quatro cores'),
    el('div', { class: 'fichas' }, ...CORES.map(legenda)),
    el('h2', {}, 'As duas ações'),
    el('div', { class: 'acao' }, exemplo(carta('folha', 'espiar')), el('p', {}, el('strong', {}, 'Espiar. '), 'Veja as duas próximas cartas do monte e escolha qual fica em cima. Só você vê.')),
    el('div', { class: 'acao' }, exemplo(carta('sol', 'reciclar')), el('p', {}, el('strong', {}, 'Reciclar. '), 'Mande outra carta da sua mão para o fundo do monte e compre uma no lugar.')),
    el('p', {}, 'Os efeitos são opcionais: dá para dispensar.'),
    el('h2', {}, 'Fim da rodada'),
    el('p', {}, 'Quem descarta a última carta vence na hora. Se ninguém puder jogar nem comprar, vence quem tiver menos cartas, e empates dividem a vitória.'),
    el('h2', {}, 'No teclado'),
    el('p', {}, 'Setas escolhem a carta, Enter joga, C compra, E encerra a vez e Esc solta a carta.'),
  );
}

export function telaAjustes(voltar: () => void): HTMLElement {
  const chave = (titulo: string, texto: string, campo: 'som' | 'vibracao' | 'umToque') =>
    el(
      'label',
      { class: 'ajuste' },
      el('span', {}, el('strong', {}, titulo), el('small', {}, texto)),
      el('input', { type: 'checkbox', class: 'chave', checked: prefs[campo], onchange: (e) => guardar({ [campo]: (e.target as HTMLInputElement).checked }) }),
    );
  return pagina(
    'Configurações',
    voltar,
    chave('Sons', 'Descarte, compra e aviso da sua vez.', 'som'),
    'vibrate' in navigator ? chave('Vibração', 'Um toque curto quando chega a sua vez.', 'vibracao') : null,
    chave('Jogar com um toque', 'Sem confirmar. As cartas que não servem só mostram o nome.', 'umToque'),
    el(
      'div',
      { class: 'ajuste coluna' },
      el('span', {}, el('strong', {}, 'Ritmo dos bots'), el('small', {}, 'Vale nas partidas contra bots.')),
      escolha('Ritmo dos bots', [['calmo', 'Calmo'], ['normal', 'Normal'], ['rapido', 'Rápido']] as const, prefs.ritmo, (ritmo) => guardar({ ritmo })),
    ),
  );
}

export function telaMultiplayer(
  voltar: () => void,
  acoes: { criar(apelido: string): void; entrar(codigo: string, apelido: string): void; retomar: (() => void) | null },
): HTMLElement & { falar(texto: string, ocupado?: boolean): void } {
  const recado = el('p', { class: 'recado', role: 'alert' });
  const apelido = el('input', { type: 'text', value: prefs.apelido, maxLength: TAMANHO_APELIDO, autocomplete: 'off', placeholder: 'Como quer aparecer', enterKeyHint: 'done' });
  const codigo = el('input', { type: 'text', class: 'codigo', maxLength: TAMANHO_CODIGO + 3, autocomplete: 'off', spellcheck: false, placeholder: 'ABC23', enterKeyHint: 'go' });
  codigo.autocapitalize = 'characters';
  codigo.oninput = () => (codigo.value = limparCodigo(codigo.value));
  const comApelido = (f: (a: string) => void) => {
    const a = limparApelido(apelido.value);
    if (!a) {
      falar('Escreva um apelido primeiro.');
      return apelido.focus();
    }
    guardar({ apelido: a });
    f(a);
  };
  const entrar = () =>
    comApelido((a) => {
      if (codigo.value.length === TAMANHO_CODIGO) return acoes.entrar(codigo.value, a);
      falar(`O código tem ${TAMANHO_CODIGO} letras e números.`);
      codigo.focus();
    });
  const botoes = [botao('Criar sala', () => comApelido(acoes.criar), 'botao principal grande'), botao('Entrar', entrar, 'botao')];
  const falar = (texto: string, ocupado = false) => {
    recado.textContent = texto;
    for (const b of botoes) b.disabled = ocupado;
  };
  const p = pagina(
    'Multiplayer',
    voltar,
    acoes.retomar ? el('div', { class: 'retomar' }, el('p', {}, 'Você estava em uma sala.'), botao('Voltar para ela', acoes.retomar, 'botao principal')) : null,
    el('label', { class: 'campo' }, el('span', {}, 'Seu apelido'), apelido),
    botoes[0]!,
    el('form', { class: 'campo', onsubmit: (e: SubmitEvent) => (e.preventDefault(), entrar()) }, el('label', {}, el('span', {}, 'Código da sala de um amigo'), codigo), botoes[1]!),
    recado,
  );
  return Object.assign(p, { falar });
}

export function telaSemServidor(voltar: () => void): HTMLElement {
  return pagina(
    'Multiplayer',
    voltar,
    el('p', { class: 'destaque' }, 'As salas online ainda não estão ligadas nesta versão.'),
    el('p', {}, 'Enquanto isso, dá para jogar contra 1, 2 ou 3 bots, até sem internet.'),
  );
}

export function telaSala(
  sala: SalaPublica,
  eu: number,
  aviso: string,
  acoes: { sair(): void; iniciar(): void; porBot(d: Dificuldade): void; mudarBot(a: number, d: Dificuldade): void; tirarBot(a: number): void },
): HTMLElement {
  const mando = sala.anfitriao === eu;
  const copiar = botao('Copiar código', async () => {
    try {
      await navigator.clipboard.writeText(sala.codigo);
      copiar.textContent = 'Código copiado';
    } catch {
      copiar.textContent = 'Copie as letras acima';
    }
  });
  const livres = 4 - sala.assentos.length;
  return el(
    'main',
    { class: 'pagina' },
    el('header', {}, botao('Sair da sala', acoes.sair, 'botao discreto'), el('h1', {}, 'Sala')),
    aviso ? el('p', { class: 'faixa', role: 'status' }, aviso) : null,
    el('div', { class: 'convite' }, el('strong', { class: 'codigo-grande', aria: { label: `Código ${[...sala.codigo].join(' ')}` } }, sala.codigo), copiar),
    el(
      'div',
      { class: 'lugares' },
      ...sala.assentos.map((a, i) =>
        el(
          'div',
          { class: 'assento' },
          el('strong', {}, a.nome, i === eu ? ' (você)' : ''),
          a.bot && mando
            ? el('div', { class: 'linha' }, escolha(`Dificuldade de ${a.nome}`, NIVEIS, a.bot, (d) => acoes.mudarBot(i, d)), botao('Tirar', () => acoes.tirarBot(i), 'botao discreto'))
            : el('span', { class: 'nota' }, a.bot ? `Bot ${NOME_DIFICULDADE[a.bot].toLowerCase()}` : !a.conectado ? 'Sem conexão' : i === sala.anfitriao ? 'Criou a sala' : 'Pronto'),
        ),
      ),
      livres > 0
        ? el('div', { class: 'assento vago' }, el('span', {}, livres === 1 ? '1 lugar livre' : `${livres} lugares livres`), mando ? botao('Pôr um bot', () => acoes.porBot('medio')) : null)
        : null,
    ),
    mando
      ? Object.assign(botao(sala.assentos.length < 2 ? 'Espere alguém ou ponha um bot' : 'Começar partida', acoes.iniciar, 'botao principal grande'), { disabled: sala.assentos.length < 2 || !!aviso })
      : el('p', { class: 'nota' }, `${sala.assentos[sala.anfitriao]?.nome ?? 'Quem criou a sala'} começa a partida.`),
  );
}

/** Pergunta antes de abandonar uma partida em andamento. */
export function confirmar(titulo: string, texto: string, sim: string, nao: string): Promise<boolean> {
  return new Promise((ok) => {
    const d = el('dialog', { class: 'confirmar' });
    const fechar = (r: boolean) => {
      d.close();
      d.remove();
      ok(r);
    };
    d.oncancel = (e) => (e.preventDefault(), fechar(false));
    d.append(el('h2', {}, titulo), el('p', {}, texto), el('div', { class: 'linha' }, botao(nao, () => fechar(false), 'botao principal'), botao(sim, () => fechar(true))));
    document.body.append(d);
    d.showModal();
  });
}
