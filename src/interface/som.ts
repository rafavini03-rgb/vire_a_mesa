import { prefs } from './preferencias.ts';

let audio: AudioContext | null = null;

/** Sons gerados na hora: nada para baixar e nada para licenciar. */
function nota(freq: number, inicio: number, dura: number, tipo: OscillatorType, volume: number, ate = freq): void {
  const osc = audio!.createOscillator();
  const ganho = audio!.createGain();
  const t = audio!.currentTime + inicio;
  osc.type = tipo;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(ate, t + dura);
  ganho.gain.setValueAtTime(volume, t);
  ganho.gain.exponentialRampToValueAtTime(0.0001, t + dura);
  osc.connect(ganho).connect(audio!.destination);
  osc.start(t);
  osc.stop(t + dura);
}

const SONS = {
  descartar: () => nota(320, 0, 0.09, 'triangle', 0.25, 130),
  comprar: () => nota(180, 0, 0.1, 'triangle', 0.2, 330),
  vez: () => (nota(523, 0, 0.1, 'sine', 0.12), nota(784, 0.09, 0.14, 'sine', 0.12)),
  vitoria: () => [523, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.11, 0.22, 'triangle', 0.2)),
  derrota: () => [392, 330, 262].forEach((f, i) => nota(f, i * 0.14, 0.24, 'triangle', 0.15)),
};

export function tocar(som: keyof typeof SONS): void {
  if (!prefs.som) return;
  try {
    audio ??= new AudioContext();
    // Antes do primeiro toque na tela o navegador mantém o áudio suspenso.
    if (audio.state === 'suspended') void audio.resume();
    if (audio.state === 'running') SONS[som]();
  } catch {
    /* sem áudio neste aparelho */
  }
}

export function vibrar(ms: number): void {
  if (prefs.vibracao) navigator.vibrate?.(ms);
}
