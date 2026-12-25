// Prepara a publicação uma única vez, no seu computador:
//   1. cria a chave de assinatura do app, fora do repositório (ou reutiliza a que já existe);
//   2. cadastra a chave e a senha nos secrets do GitHub;
//   3. liga o GitHub Pages e publica a versão web.
// Nenhuma senha aparece na tela. Rode com: node ferramentas/preparar-publicacao.mjs
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const pasta = process.env.PASTA_DA_CHAVE || join(homedir(), 'Documents', 'Chaves', 'vira-a-mesa');
const chave = join(pasta, 'viraamesa.jks');
const senha = join(pasta, 'senha.txt');

const rodar = (cmd, args, opcoes = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opcoes });
const existe = (cmd, arg) => rodar(cmd, [arg]).error === undefined;
function parar(texto) {
  console.error(`\n${texto}`);
  process.exit(1);
}

const origem = rodar('git', ['remote', 'get-url', 'origin']).stdout?.trim() ?? '';
const repo = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/.exec(origem)?.[1];
if (!repo) parar('Rode este comando dentro da pasta do repositório clonado do GitHub.');

// 1. Chave
if (existsSync(chave) !== existsSync(senha)) parar(`A pasta ${pasta} está incompleta: precisa ter viraamesa.jks e senha.txt. Recupere a cópia que falta antes de continuar.`);
if (existsSync(chave)) console.log(`Usando a chave que já existe em ${pasta}`);
else {
  const sufixo = process.platform === 'win32' ? '.exe' : '';
  const keytool = [
    'keytool',
    process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin', `keytool${sufixo}`),
    'C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\keytool.exe',
    'C:\\Program Files\\Android\\Android Studio\\jre\\bin\\keytool.exe',
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool',
    '/opt/android-studio/jbr/bin/keytool',
  ].find((k) => k && existe(k, '-help'));
  if (!keytool) parar('Não encontrei o keytool. Instale o Android Studio ou um Java (JDK) e rode de novo.');
  mkdirSync(pasta, { recursive: true, mode: 0o700 });
  const nova = randomBytes(24).toString('base64url');
  const r = rodar(
    keytool,
    ['-genkeypair', '-keystore', chave, '-storetype', 'PKCS12', '-alias', 'viraamesa', '-keyalg', 'RSA', '-keysize', '4096', '-validity', '36500', '-dname', 'CN=Vira a Mesa, O=Addes, C=BR', '-storepass:env', 'SENHA_DA_CHAVE'],
    { env: { ...process.env, SENHA_DA_CHAVE: nova } },
  );
  if (r.status !== 0) parar(`O keytool não criou a chave:\n${r.stderr || r.stdout}`);
  writeFileSync(senha, nova, { mode: 0o600 });
  console.log(`Chave criada em ${pasta}\nGuarde uma cópia dessa pasta em outro lugar: sem ela, ninguém consegue atualizar o app instalado.`);
}

// 2 e 3. GitHub
const ajustes = `https://github.com/${repo}/settings`;
if (!existe('gh', '--version') || rodar('gh', ['auth', 'status']).status !== 0) {
  const base64 = join(pasta, 'chave-base64.txt');
  writeFileSync(base64, readFileSync(chave).toString('base64'), { mode: 0o600 });
  parar(`Falta o GitHub CLI conectado à sua conta. Há dois caminhos:

A) Instale em https://cli.github.com, rode "gh auth login" e repita este comando.

B) Faça pelo site:
   1. Em ${ajustes}/secrets/actions crie dois secrets:
        ANDROID_CHAVE_BASE64  com o conteúdo de ${base64}
        ANDROID_SENHA         com o conteúdo de ${senha}
   2. Em ${ajustes}/pages escolha Source: GitHub Actions.
   3. Em https://github.com/${repo}/actions/workflows/verificar.yml clique em Run workflow.`);
}
const secret = (nome, valor) => {
  const r = rodar('gh', ['secret', 'set', nome, '--repo', repo], { input: valor });
  if (r.status !== 0) parar(`O GitHub não aceitou o secret ${nome}:\n${r.stderr}`);
  console.log(`Secret ${nome} cadastrado em ${repo}`);
};
secret('ANDROID_CHAVE_BASE64', readFileSync(chave).toString('base64'));
secret('ANDROID_SENHA', readFileSync(senha, 'utf8').trim());

const ligado = rodar('gh', ['api', `repos/${repo}/pages`]).status === 0;
const pages = rodar('gh', ['api', '-X', ligado ? 'PUT' : 'POST', `repos/${repo}/pages`, '-f', 'build_type=workflow']);
if (pages.status !== 0) parar(`Os secrets estão prontos, mas o Pages não ligou. Em ${ajustes}/pages escolha Source: GitHub Actions.\n${pages.stderr}`);
console.log('GitHub Pages ligado com a origem GitHub Actions');

const web = rodar('gh', ['workflow', 'run', 'verificar.yml', '--repo', repo]);
console.log(web.status === 0 ? `Publicação web iniciada: https://github.com/${repo}/actions` : `Inicie a publicação web em https://github.com/${repo}/actions/workflows/verificar.yml`);
console.log('\nTudo pronto. Para lançar a versão do package.json: git tag vX.Y.Z e git push origin vX.Y.Z');
