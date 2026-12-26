// Monta os pacotes de Windows e Linux em saida/. Rode com: npm run computador
// Funciona em qualquer sistema com tar e zip; os nomes seguem o que o Addes Launcher procura.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ELECTRON = '45.8.2';
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const saida = resolve('saida');
const tmp = resolve('build-computador');
// Junta as bibliotecas de reserva do Linux. Precisa de Docker; o GitHub Actions usa.
const comReserva = process.argv.includes('--com-reserva');

if (!existsSync('dist/index.html')) throw new Error('Rode "npm run build" antes.');
rmSync(tmp, { recursive: true, force: true });
mkdirSync(join(tmp, 'app'), { recursive: true });
mkdirSync(saida, { recursive: true });
cpSync('dist', join(tmp, 'app/web'), { recursive: true });
cpSync('computador/principal.cjs', join(tmp, 'app/principal.cjs'));
cpSync('recursos/icone-512.png', join(tmp, 'app/icone.png'));
writeFileSync(join(tmp, 'app/package.json'), JSON.stringify({ name: 'vira-a-mesa', productName: 'Vira a Mesa', version, main: 'principal.cjs' }));

for (const [platform, sistema, executavel] of [['win32', 'Windows', 'ViraAMesa'], ['linux', 'Linux', 'viraamesa-programa']]) {
  const [feita] = await packager({
    dir: join(tmp, 'app'),
    out: join(tmp, platform),
    name: 'Vira a Mesa',
    executableName: executavel,
    platform,
    arch: 'x64',
    electronVersion: ELECTRON,
    appVersion: version,
    asar: true,
    prune: false,
    quiet: true,
    ...(platform === 'win32' ? { icon: 'recursos/icone.ico', win32metadata: { CompanyName: 'Addes', FileDescription: 'Vira a Mesa' } } : {}),
  });
  const pasta = join(tmp, platform, 'ViraAMesa');
  renameSync(feita, pasta);
  for (const l of readdirSync(join(pasta, 'locales'))) if (!/^(pt-BR|en-US)\.pak$/.test(l)) rmSync(join(pasta, 'locales', l));

  const nome = `ViraAMesa-${sistema}-${version}`;
  if (platform === 'win32') {
    rmSync(join(saida, `${nome}.zip`), { force: true });
    execFileSync('zip', ['-qr9', join(saida, `${nome}.zip`), 'ViraAMesa'], { cwd: join(tmp, platform) });
  } else {
    cpSync('computador/ViraAMesa.sh', join(pasta, 'ViraAMesa'));
    chmodSync(join(pasta, 'ViraAMesa'), 0o755);
    if (comReserva) {
      const roteiro = resolve('ferramentas/reserva-linux.sh');
      execFileSync('docker', ['run', '--rm', '-v', `${pasta}:/jogo`, '-v', `${roteiro}:/reserva.sh:ro`, 'debian:12', 'sh', '/reserva.sh'], { stdio: 'inherit' });
    }
    execFileSync('tar', ['--owner=0', '--group=0', '-czf', join(saida, `${nome}.tar.gz`), 'ViraAMesa'], { cwd: join(tmp, platform) });
  }
  console.log(`saida/${nome}`);
}
rmSync(tmp, { recursive: true, force: true });
