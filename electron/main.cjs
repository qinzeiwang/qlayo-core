const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, protocol, session } = require('electron');
const { randomUUID } = require('node:crypto');
const { readFile, rename, unlink, writeFile } = require('node:fs/promises');
const path = require('node:path');

const scheme = 'qlayo';
const home = 'qlayo://core/index.html';
const dist = path.join(__dirname, '..', 'dist');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};
const csp = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

protocol.registerSchemesAsPrivileged([{ scheme, privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, codeCache: true,
} }]);
app.setName('Qlayo Core');
app.setAppUserModelId('com.qinzeiwang.qlayocore');

let window;
let saveDestination;
let saving = false;

async function serve(request) {
  try {
    const url = new URL(request.url);
    if (url.host !== 'core' || request.method !== 'GET') return new Response(null, { status: 403 });
    const relative = decodeURIComponent(url.pathname).replace(/^\//, '') || 'index.html';
    const file = path.resolve(dist, relative);
    const fromDist = path.relative(dist, file);
    if (!fromDist || fromDist === '..' || fromDist.startsWith('..' + path.sep) || path.isAbsolute(fromDist)) {
      return new Response(null, { status: 403 });
    }
    return new Response(await readFile(file), { headers: {
      'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream',
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function fromWorkbench(event) {
  return event.sender === window?.webContents && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url === home;
}

async function saveProject(event, { content, suggestedName, token }) {
  if (!fromWorkbench(event)) throw new Error('无法确认保存请求来源。');
  if (saving) throw new Error('请先完成当前保存。');
  if (typeof content !== 'string') throw new Error('项目文件内容无效。');
  saving = true;
  try {
    let destination = token && token === saveDestination?.token ? saveDestination : undefined;
    if (!destination) {
      const stem = String(suggestedName || '光伏方案').replace(/\.json$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 100);
      const result = await dialog.showSaveDialog(window, {
        title: '保存光伏项目', defaultPath: path.join(app.getPath('documents'), stem + '.json'),
        filters: [{ name: '光伏项目 JSON', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePath) return null;
      destination = { file: result.filePath, token: randomUUID() };
    }
    const temporary = destination.file + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, content, { flag: 'wx' });
      await rename(temporary, destination.file);
    } finally {
      await unlink(temporary).catch(() => {});
    }
    saveDestination = destination;
    return { name: path.basename(destination.file), path: destination.file, token: destination.token };
  } finally {
    saving = false;
  }
}

async function start() {
  protocol.handle(scheme, serve);
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_request, callback) => callback({ cancel: true }));
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  ipcMain.handle('project:save', saveProject);
  ipcMain.handle('project:copy-path', (event, filePath) => {
    if (!fromWorkbench(event) || typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new Error('项目路径无效。');
    clipboard.writeText(filePath);
  });
  Menu.setApplicationMenu(null);
  window = new BrowserWindow({
    title: 'Qlayo Core', width: 1440, height: 900, minWidth: 760, minHeight: 600, show: false,
    icon: path.join(__dirname, 'qlayo.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false,
      devTools: !app.isPackaged, spellcheck: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  await window.loadURL(home);
  window.show();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('Qlayo Core 无法启动', error.message);
    app.quit();
  });
}
