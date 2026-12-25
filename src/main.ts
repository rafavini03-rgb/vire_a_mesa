import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import '@fontsource/atkinson-hyperlegible/latin-400.css';
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import '@fontsource/bowlby-one/latin-400.css';
import { NOME_DIFICULDADE, type Dificuldade } from './bots/index.ts';
import './interface/estilo.css';
import { Mesa, type Participante } from './interface/mesa.ts';
import { PAUSA_BOT, prefs } from './interface/preferencias.ts';
import * as telas from './interface/telas.ts';
import { PartidaLocal } from './partida-local.ts';
import { ClienteDeSala, enderecoDoServidor, sessaoGuardada } from './rede/cliente.ts';
import { TEXTO_ERRO, type DoCliente, type SalaPublica } from './rede/protocolo.ts';

const app = document.getElementById('app')!;
/** O que o botão voltar do Android faz na tela atual. */
let voltar: () => void = () => {};
let limpar: () => void = () => {};

function mostrar(tela: HTMLElement, aoVoltar: () => void, aoSair: () => void = () => {}): void {
  limpar();
  limpar = aoSair;
  voltar = aoVoltar;
  app.replaceChildren(tela);
  scrollTo(0, 0);
}

function inicio(): void {
  mostrar(
    telas.telaInicial({
      solo: () => mostrar(telas.telaSolo(inicio, jogarSolo), inicio),
      online: multiplayer,
      ajuda: () => mostrar(telas.telaAjuda(inicio), inicio),
      ajustes: () => mostrar(telas.telaAjustes(inicio), inicio),
    }),
    () => void App.exitApp(),
  );
}

function jogarSolo(bots: Dificuldade[]): void {
  let acabou = false;
  const sair = async () => {
    if (acabou || (await telas.confirmar('Sair da partida?', 'Esta rodada não fica guardada.', 'Sair', 'Continuar jogando'))) inicio();
  };
  const mesa = new Mesa({ jogar: (j, versao) => void partida.jogar(j, versao), revanche: () => partida.revanche(), sair });
  const nomes = ['Jambo', 'Pipoca', 'Farofa'];
  mesa.participantes([{ nome: 'Você', nota: '', querRevanche: false }, ...bots.map((d, i) => ({ nome: nomes[i]!, nota: NOME_DIFICULDADE[d], querRevanche: true }))]);
  const partida = new PartidaLocal(bots, () => PAUSA_BOT[prefs.ritmo], (v) => {
    acabou = !!v.resultado;
    mesa.atualizar(v);
  });
  mostrar(mesa.el, sair, () => {
    partida.encerrar();
    mesa.destruir();
  });
  partida.comecar();
}

function multiplayer(): void {
  const url = enderecoDoServidor();
  if (!url) return mostrar(telas.telaSemServidor(inicio), inicio);

  let cliente: ClienteDeSala | null = null;
  let mesa: Mesa | null = null;
  let sala: SalaPublica | null = null;
  let eu = -1;
  let acabou = false;
  let aviso = '';
  let demora: ReturnType<typeof setTimeout> | undefined;

  const abandonar = () => {
    clearTimeout(demora);
    cliente?.desligar();
    mesa?.destruir();
    cliente = null;
    mesa = null;
    sala = null;
  };
  const sairDaSala = async () => {
    if (mesa && !acabou && !(await telas.confirmar('Sair da partida?', 'Um bot assume o seu lugar e você não volta para esta rodada.', 'Sair', 'Continuar jogando'))) return;
    cliente?.sair();
    multiplayer();
  };

  const pedir = (m: DoCliente) => {
    cliente?.desligar();
    clearTimeout(demora);
    entrada.falar('Conectando ao servidor…', true);
    demora = setTimeout(() => entrada.falar('O servidor ainda não respondeu. Ele pode levar até um minuto para acordar; continuo tentando.', true), 6000);
    cliente = new ClienteDeSala(
      url,
      (r) => {
        clearTimeout(demora);
        if (r.t === 'sala') {
          sala = r.sala;
          eu = r.assento;
          if (sala.emJogo) participantes();
          else espera();
        } else if (r.t === 'visao') {
          if (!mesa) abrirMesa();
          acabou = !!r.visao.resultado;
          mesa!.atualizar(r.visao);
        } else if (r.t === 'erro') {
          if (r.codigo === 'sessao-expirada' && sala) {
            multiplayer();
            (app.firstElementChild as ReturnType<typeof telas.telaMultiplayer>).falar(TEXTO_ERRO[r.codigo]);
          } else if (!sala) {
            cliente?.desligar();
            entrada.falar(TEXTO_ERRO[r.codigo]);
          }
        }
      },
      (l) => {
        if (l === 'outra-aba') aviso = 'Esta sala foi aberta em outra janela.';
        else aviso = l === 'aberta' ? '' : 'Sem conexão. Tentando voltar para a sala…';
        if (mesa) mesa.avisar(aviso);
        else if (sala) espera();
      },
    );
    cliente.abrir(m);
  };

  const participantes = () => {
    if (!sala) return;
    const gente = sala.assentos.map(
      (a): Participante => ({ nome: a.nome, nota: a.bot ? NOME_DIFICULDADE[a.bot] : a.conectado ? '' : 'caiu', querRevanche: a.bot !== null || a.querRevanche || !a.conectado }),
    );
    if (!mesa) abrirMesa();
    mesa!.participantes(gente);
  };
  const abrirMesa = () => {
    mesa = new Mesa({
      jogar: (jogada, versao) => void cliente?.enviar({ t: 'jogar', jogada, versao }),
      revanche: () => void cliente?.enviar({ t: 'revanche' }),
      sair: () => void sairDaSala(),
    });
    mesa.avisar(aviso);
    trocar(mesa.el);
  };
  const espera = () => {
    mesa?.destruir();
    mesa = null;
    if (!sala) return;
    trocar(
      telas.telaSala(sala, eu, aviso, {
        sair: () => void sairDaSala(),
        iniciar: () => void cliente?.enviar({ t: 'iniciar' }),
        porBot: (dificuldade) => void cliente?.enviar({ t: 'por-bot', dificuldade }),
        mudarBot: (assento, dificuldade) => void cliente?.enviar({ t: 'mudar-bot', assento, dificuldade }),
        tirarBot: (assento) => void cliente?.enviar({ t: 'tirar-bot', assento }),
      }),
    );
  };
  /** Troca a tela sem encerrar a conexão com a sala. */
  const trocar = (tela: HTMLElement) => {
    voltar = () => void sairDaSala();
    app.replaceChildren(tela);
  };

  const guardada = sessaoGuardada();
  const entrada = telas.telaMultiplayer(inicio, {
    criar: (apelido) => pedir({ t: 'criar', apelido }),
    entrar: (codigo, apelido) => pedir({ t: 'entrar', codigo, apelido }),
    retomar: guardada && (() => pedir({ t: 'voltar', ...guardada })),
  });
  mostrar(entrada, inicio, abandonar);
}

if (Capacitor.isNativePlatform()) void App.addListener('backButton', () => voltar());

// As cartas usam a fonte dentro do SVG: carrega antes de mostrar a primeira.
void document.fonts.load("20px 'Bowlby One'").finally(() => {
  inicio();
  // Recarregar a página no meio de uma sala volta direto para ela.
  let naAba = false;
  try {
    naAba = sessionStorage.getItem('vira-a-mesa:sala') !== null;
  } catch {
    /* sem armazenamento */
  }
  if (naAba) {
    multiplayer();
    document.querySelector<HTMLButtonElement>('.retomar .botao')?.click();
  }
});
