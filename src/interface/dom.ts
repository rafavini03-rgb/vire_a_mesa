type Filho = Node | string | null | undefined | false;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'dataset'>> & {
  class?: string;
  style?: string;
  data?: Record<string, string | number>;
  aria?: Record<string, string | boolean>;
  role?: string;
};

/** Cria um elemento. Textos entram como nós de texto, nunca como HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...filhos: Filho[]): HTMLElementTagNameMap[K] {
  const { class: classe, style, data, aria, role, ...resto } = props;
  const e = document.createElement(tag);
  Object.assign(e, resto);
  if (classe) e.className = classe;
  if (style) e.style.cssText = style;
  if (role) e.setAttribute('role', role);
  for (const [k, v] of Object.entries(data ?? {})) e.dataset[k] = String(v);
  for (const [k, v] of Object.entries(aria ?? {})) e.setAttribute(`aria-${k}`, String(v));
  e.append(...filhos.filter((f): f is Node | string => f !== null && f !== undefined && f !== false));
  return e;
}

/** Só para SVG escrito neste projeto, nunca para texto vindo de fora. */
export function svg(codigo: string): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = codigo;
  return t.content.firstElementChild as SVGSVGElement;
}

export const botao = (texto: string, aoClicar: () => void, classe = 'botao'): HTMLButtonElement =>
  el('button', { type: 'button', class: classe, onclick: aoClicar }, texto);

/** Grupo de opções em que uma fica marcada. */
export function escolha<T extends string>(rotulo: string, opcoes: readonly (readonly [T, string])[], atual: T, aoMudar: (v: T) => void): HTMLElement {
  const nome = `g${Math.random().toString(36).slice(2)}`;
  return el(
    'div',
    { class: 'escolha', role: 'radiogroup', aria: { label: rotulo } },
    ...opcoes.map(([valor, texto]) =>
      el('label', {}, el('input', { type: 'radio', name: nome, value: valor, checked: valor === atual, onchange: () => aoMudar(valor) }), el('span', {}, texto)),
    ),
  );
}
