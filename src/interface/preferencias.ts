import type { Dificuldade } from '../bots/index.ts';

export type Ritmo = 'calmo' | 'normal' | 'rapido';
export interface Preferencias {
  som: boolean;
  vibracao: boolean;
  umToque: boolean;
  ritmo: Ritmo;
  apelido: string;
  /** Dificuldade de cada bot da última partida solo. */
  bots: Dificuldade[];
}
const PADRAO: Preferencias = { som: true, vibracao: true, umToque: false, ritmo: 'normal', apelido: '', bots: ['medio', 'medio'] };
const CHAVE = 'vira-a-mesa:preferencias';

export const prefs: Preferencias = (() => {
  try {
    const p = { ...PADRAO, ...(JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<Preferencias>) };
    return Array.isArray(p.bots) && p.bots.length >= 1 && p.bots.length <= 3 ? p : { ...p, bots: PADRAO.bots };
  } catch {
    return { ...PADRAO };
  }
})();

export function guardar(mudanca: Partial<Preferencias>): void {
  Object.assign(prefs, mudanca);
  try {
    localStorage.setItem(CHAVE, JSON.stringify(prefs));
  } catch {
    /* sem armazenamento, vale só para esta sessão */
  }
}

export const PAUSA_BOT: Record<Ritmo, number> = { calmo: 1700, normal: 1100, rapido: 550 };
export const semMovimento = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
