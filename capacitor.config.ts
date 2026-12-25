import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Identificador permanente: mudar isto cria outro aplicativo no Android.
  appId: 'br.com.addes.viraamesa',
  appName: 'Vira a Mesa',
  webDir: 'dist',
  backgroundColor: '#2b1240',
  // Ícones claros na barra de status, sobre o fundo escuro do jogo.
  plugins: { SystemBars: { style: 'DARK' } },
};
export default config;
