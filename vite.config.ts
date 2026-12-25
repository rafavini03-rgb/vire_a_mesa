import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  // No GitHub Pages o jogo mora em /REPOSITORIO/; o workflow informa o caminho real.
  base: process.env.BASE_WEB || '/',
  define: { __VERSAO__: JSON.stringify(version) },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  server: { host: true },
});
