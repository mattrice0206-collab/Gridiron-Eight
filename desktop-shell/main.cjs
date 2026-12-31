'use strict';

// RBC 27 desktop app (Windows, macOS, Linux).
//
// Runs the locally stored game build through an embedded HTTP server.
// Game assets are read from the local content-addressed object store.
// Missing assets are reported locally; automatic game updates are disabled.
// Online API requests remain separately proxied to the live service.
// Startup screens are served from the local __app directory.
const { app, BrowserWindow, Menu, dialog, net, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

function readShellInfo() {
  for (const file of [path.join(__dirname, 'version.json'), path.join(__dirname, '..', 'version.json')]) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) {}
  }
  return { version: '0.0.0', game: 'https://rbc27.pages.dev/' };
}

// Saves live in the player's AppData, so installing an update never touches them.
app.setPath('userData', path.join(app.getPath('appData'), 'GridironEightDynasty'));
const SHELL = readShellInfo();
const SITE = new URL(process.env.RBC27_GAME_URL || SHELL.game);
const HOST = '127.0.0.1';
const PORT = 27328; // Fixed origin: saves (IndexedDB/localStorage) belong to it.
const LOCAL = 'http://' + HOST + ':' + PORT + '/';
const SCREEN = LOCAL + '__app/screen.html';
// /__app/screen.html ships in this folder; the rest of /__app/ (ui-kit.js,
// app-screen.js, the font, version.json) is copied into app/ by
// apps/shared/sync.cjs.
const APP_FILES = { 'screen.html': path.join(__dirname, 'screen.html') };

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.mp4': 'video/mp4',
  '.wasm': 'application/wasm'
};

// ---- local game store ---------------------------------------------------------
// objects/<sha256> holds file contents; state.json maps each path to its sha.
// Switching to a new build is one rename of state.json, so an interrupted
// update never leaves a half-old, half-new game.
let OBJECTS, STATE_FILE;
let state = null; // the manifest of the build being played

function initStore() {
  const store = path.join(app.getPath('userData'), 'game');
  OBJECTS = path.join(store, 'objects');
  STATE_FILE = path.join(store, 'state.json');
  fs.mkdirSync(OBJECTS, { recursive: true });
  try { state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (_) { state = null; }
}

const objectPath = sha => path.join(OBJECTS, sha);
const hasObject = sha => fs.existsSync(objectPath(sha));

// ---- local server ---------------------------------------------------------------
function proxyApi(req, res, pathname) {
  // Online play: forward to the live site as if the page were on it, so
  // functions/api/h2h.js sees its own origin.
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', async () => {
    try {
      const url = new URL(pathname.slice(1) + new URL(req.url, LOCAL).search, SITE);
      const headers = { 'content-type': req.headers['content-type'] || 'application/json', origin: SITE.origin };
      const upstream = await net.fetch(url.href, {
        method: req.method, headers, cache: 'no-store',
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks)
      });
      const body = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(upstream.status, {
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store'
      });
      res.end(body);
    } catch (_) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end('{"ok":false,"error":"Online service unavailable"}');
    }
  });
}

function sendFile(res, file, type) {
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

function serveApp(req, res, name) {
  if (!/^[\w.-]+$/.test(name)) { res.writeHead(404); res.end(); return; }
  sendFile(res, APP_FILES[name] || path.join(__dirname, 'app', name),
    TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream');
}

async function serve(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, LOCAL).pathname); }
  catch (_) { res.writeHead(400); res.end(); return; }
  if (pathname === '/__field-diagnostic' && req.method === 'POST') {
    const chunks = []; let bytes = 0;
    req.on('data', chunk => { bytes += chunk.length; if (bytes <= 65536) chunks.push(chunk); });
    req.on('end', () => {
      try {
        if (bytes > 65536) throw new Error('diagnostic record too large');
        const record = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const logFile = path.join(app.getPath('userData'), 'field-load-diagnostic.log');
        fs.appendFileSync(logFile, JSON.stringify(record) + '\\n', 'utf8');
        res.writeHead(204); res.end();
      } catch (error) { res.writeHead(400); res.end(String(error.message || error)); }
    });
    return;
  }
  if (pathname.startsWith('/api/')) { proxyApi(req, res, pathname); return; }
  if (pathname.startsWith('/__app/')) { serveApp(req, res, pathname.slice(7)); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }

  let file = pathname.slice(1) || 'index.html';
  if (file === 'play' || file === 'play/') file = 'index.html';
  if (require('./dev-source.cjs')(res, file)) return;
  const entry = state && Object.prototype.hasOwnProperty.call(state.files, file) ? state.files[file] : null;
  if (!entry) {
    // The start-up screens use the game's font before the game is installed.
    if (file === 'beta/PixelOperator8-Bold.woff2') { sendFile(res, path.join(__dirname, 'app', 'PixelOperator8-Bold.woff2'), TYPES['.woff2']); return; }
    res.writeHead(404); res.end('Not found'); return;
  }
  if (!hasObject(entry.sha256)) {
    console.error('[RBC27 desktop] Local game asset missing:', file);
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Local game asset missing');
    return;
  }
  res.writeHead(200, {
    'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': entry.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(objectPath(entry.sha256)).on('error', () => res.destroy()).pipe(res);
}

function startServer() {
  const server = http.createServer((req, res) => {
    serve(req, res).catch(() => { try { res.writeHead(500); res.end(); } catch (_) {} });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, () => resolve(server));
  });
}

// ---- launch status --------------------------------------------------------------
function setStatus(win, title, detail, fraction, pct) {
  if (win.isDestroyed()) return;
  win.webContents.executeJavaScript('window.RBC27Screen && RBC27Screen.show(' +
    [title, detail || '', fraction == null ? null : fraction, pct || null].map(v => JSON.stringify(v)).join(',') +
    ')').catch(() => {});
}
function buildMenu(win) {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'Game', submenu: [
      { role: 'togglefullscreen' },
      ...(mac ? [] : [{ role: 'quit' }])
    ] }
  ]));
}

function openOutside(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
}

// Installed copies check this repository's GitHub Releases for a newer version.
function checkForUpdates(win) {
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.on('error', err => console.warn('[update]', err.message));
  autoUpdater.on('update-downloaded', async info => {
    const { response } = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Restart now', 'Later'], defaultId: 1, cancelId: 1,
      message: 'Update ' + info.version + ' is ready.',
      detail: 'Restart to install it. If you choose Later, it installs when you close the game.'
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.checkForUpdates().catch(err => console.warn('[update]', err.message));
}

async function launch(win) {
  await win.loadURL(SCREEN);
  setStatus(win, 'Starting', 'Launching installed game...', null);
  await win.loadURL(LOCAL);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Keep the game running at full speed when the window is behind others.
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

  app.on('second-instance', () => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    initStore();
    try { await startServer(); }
    catch (err) {
      dialog.showErrorBox('Gridiron Eight: Dynasty startup error',
        'Unable to start the local game server on port ' + PORT + ':\n' + err.message);
      app.quit(); return;
    }

    const win = new BrowserWindow({
      width: 1280, height: 720, minWidth: 854, minHeight: 480,
      backgroundColor: '#000000', autoHideMenuBar: true,
      icon: path.join(__dirname, 'icon.png'),
      show: false,
      webPreferences: {
        nodeIntegration: false, contextIsolation: true, sandbox: true,
        webSecurity: true, backgroundThrottling: false
      }
    });
    // The game is drawn at 16:9; keep the window's content area at that shape.
    win.setAspectRatio(16 / 9);
    win.once('ready-to-show', () => win.show());
    buildMenu(win);

    // Ko-fi, Discord and other links open in the player's browser.
    win.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (event, url) => {
      if (url.startsWith(LOCAL)) return;
      event.preventDefault();
      openOutside(url);
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F11') {
        win.setFullScreen(!win.isFullScreen());
        event.preventDefault();
      }
    });

    await launch(win);
    checkForUpdates(win);
  }).catch(err => {
    console.error('[RBC27 desktop] Startup failed:', err);
    app.quit();
  });

  app.on('window-all-closed', () => app.quit());
}



