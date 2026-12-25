declare const __VERSAO__: string;

interface ImportMetaEnv {
  /** Endereço wss:// do servidor de salas, ou "mesma-origem". Vazio desliga o multiplayer em builds publicados. */
  readonly VITE_SERVIDOR_URL?: string;
}
