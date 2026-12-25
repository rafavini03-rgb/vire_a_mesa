import { decidir, type Dificuldade } from './bots/index.ts';
import { sorteioSeguro } from './motor/cartas.ts';
import { aplicar, novaRodada, type Estado, type Jogada } from './motor/regras.ts';
import { visaoDe, type Visao } from './motor/visao.ts';

/** Partida contra bots, inteira no aparelho. O jogador ocupa sempre o assento 0. */
export class PartidaLocal {
  private estado: Estado;
  private relogio: ReturnType<typeof setTimeout> | undefined;
  private readonly bots: readonly Dificuldade[];
  private readonly pausa: () => number;
  private readonly aoMudar: (v: Visao) => void;

  constructor(bots: readonly Dificuldade[], pausa: () => number, aoMudar: (v: Visao) => void) {
    this.bots = bots;
    this.pausa = pausa;
    this.aoMudar = aoMudar;
    this.estado = novaRodada(bots.length + 1, sorteioSeguro);
  }

  comecar(): void {
    this.avisar();
  }
  jogar(jogada: Jogada, versao: number): boolean {
    return this.aplicar(0, jogada, versao);
  }
  revanche(): void {
    this.estado = novaRodada(this.bots.length + 1, sorteioSeguro, this.estado.versao + 1);
    this.avisar();
  }
  encerrar(): void {
    clearTimeout(this.relogio);
  }

  private aplicar(assento: number, jogada: Jogada, versao: number): boolean {
    const r = aplicar(this.estado, assento, jogada, versao, sorteioSeguro);
    if (!r.ok) return false;
    this.estado = r.estado;
    this.avisar();
    return true;
  }
  private avisar(): void {
    this.aoMudar(visaoDe(this.estado, 0));
    clearTimeout(this.relogio);
    const { vez, versao, resultado } = this.estado;
    if (resultado || vez === 0) return;
    this.relogio = setTimeout(() => {
      this.aplicar(vez, decidir(visaoDe(this.estado, vez), this.bots[vez - 1]!, sorteioSeguro), versao);
    }, this.pausa());
  }
}
