// Janela do jogo no Windows e no Linux. Mostra os mesmos arquivos da versão web,
// guardados dentro do programa: funciona sem internet.
const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const RAIZ = path.join(__dirname, 'web');
const ENDERECO = 'app://jogo/';

// Endereço próprio em vez de file://, para módulos e preferências funcionarem como em um site.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let janela = null;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!janela) return;
    if (janela.isMinimized()) janela.restore();
    janela.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(abrir);
}

function abrir() {
  protocol.handle('app', (pedido) => {
    const { pathname } = new URL(pedido.url);
    const arquivo = path.join(RAIZ, path.normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
    if (!arquivo.startsWith(RAIZ + path.sep)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(arquivo).toString()).catch(() => new Response('', { status: 404 }));
  });

  Menu.setApplicationMenu(null);
  janela = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 360,
    minHeight: 420,
    show: false,
    title: 'Vira a Mesa',
    backgroundColor: '#2b1240',
    icon: path.join(__dirname, 'icone.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  janela.once('ready-to-show', () => janela.show());
  // A janela só mostra o jogo; qualquer outro endereço abre no navegador da pessoa.
  janela.webContents.on('will-navigate', (ev, url) => {
    if (!url.startsWith(ENDERECO)) ev.preventDefault();
  });
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('before-input-event', (ev, tecla) => {
    if (tecla.type !== 'keyDown' || tecla.key !== 'F11') return;
    janela.setFullScreen(!janela.isFullScreen());
    ev.preventDefault();
  });
  void janela.loadURL(ENDERECO);
}
