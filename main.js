const { app, BrowserWindow, protocol, net, session, ipcMain, dialog, shell } = require('electron');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
protocol.registerSchemesAsPrivileged([{ scheme: 'dart', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// Die Erkennung braucht WebGL, auch auf Rechnern ohne brauchbare Grafikkarte. Es laufen nur eigene Dateien.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
const SRC = path.join(__dirname, 'src');
const testArg = process.argv.find(a => a.startsWith('--selbsttest='));
if (process.env.DART_USERDATA) app.setPath('userData', process.env.DART_USERDATA);

app.whenReady().then(() => {
  protocol.handle('dart', req => {
    const p = path.normalize(path.join(SRC, decodeURIComponent(new URL(req.url).pathname)));
    if (!p.startsWith(SRC + path.sep)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(p).toString());
  });
  const ours = url => String(url).startsWith('dart://app');
  // Nichts verlässt den Rechner, außer die Person verbindet selbst ihren Scolia-Automaten
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, cb) => cb({ cancel: new URL(d.url).origin !== 'wss://game.scoliadarts.com' }));
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'fullscreen'].includes(perm) && ours(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ['media', 'fullscreen'].includes(perm) && ours(origin));
  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 980, minHeight: 640, backgroundColor: '#15191a', autoHideMenuBar: true, title: 'Dartwurf-Analysator',
    icon: path.join(SRC, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false }
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadURL('dart://app/index.html');
  if (testArg) selfTest(win, testArg.slice('--selbsttest='.length));
});
app.on('window-all-closed', () => app.quit());

ipcMain.handle('save-text', async (e, name, text) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: path.join(app.getPath('documents'), name) });
  if (r.canceled) return false;
  fs.writeFileSync(r.filePath, '\ufeff' + text); return true;
});

/* Selbsttest: startet die Erkennung und wertet ein Video aus. Ergebnis landet als JSON neben dem Video. */
async function selfTest(win, video) {
  const out = video + '.ergebnis.json';
  const done = (o, code) => { fs.writeFileSync(out, JSON.stringify(o, null, 1)); app.exit(code); };
  setTimeout(() => done({ fehler: 'Zeitüberschreitung' }, 3), 900000);
  win.webContents.on('did-finish-load', async () => {
    try {
      const b64 = fs.readFileSync(video).toString('base64');
      const r = await win.webContents.executeJavaScript(`window.__selfTest(${JSON.stringify(b64)}, ${process.argv.includes('--use-fake-device-for-media-stream')})`);
      fs.writeFileSync(video + '.png', (await win.webContents.capturePage()).toPNG());
      done(r, r.wuerfe && r.wuerfe.length ? 0 : 2);
    } catch (e) { done({ fehler: String(e) }, 1); }
  });
}
