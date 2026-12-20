const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { app, BrowserWindow, dialog, shell, Menu } = require('electron');

// Guarantee only a single POS instance runs at a time on the café PC
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let serverHandle = null;

const SERVER_PORT = parseInt(process.env.PORT || '3001', 10) || 3001;

function resolveIconPath() {
  const candidates = [
    path.join(app.getAppPath(), 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    path.join(app.getAppPath(), 'build', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createMainWindow() {
  const iconPath = resolveIconPath();

  mainWindow = new BrowserWindow({
    title: 'Kiga Ice-cream POS',
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#F8FAFC',
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Clean native feel: hide Chromium menu bar (F11 toggles true fullscreen kiosk mode)
  Menu.setApplicationMenu(null);

  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
    if (input.type === 'keyDown' && input.key === 'F5') {
      mainWindow.reload();
    }
    if (
      input.type === 'keyDown' &&
      input.key === 'Escape' &&
      mainWindow.isFullScreen()
    ) {
      mainWindow.setFullScreen(false);
    }
  });

  // Open external links (e.g. "Test Page" in QR Codes) in the system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(`http://127.0.0.1:${SERVER_PORT}/`);
}

async function bootEmbeddedServer() {
  // Store SQLite database permanently in Electron's userData folder across app updates
  const userDataDir = app.getPath('userData');
  fs.mkdirSync(userDataDir, { recursive: true });
  const dbPath = path.join(userDataDir, 'kiga_pos.db');

  process.env.DB_PATH = dbPath;
  process.env.PORT = String(SERVER_PORT);

  const serverEntry = path.join(app.getAppPath(), 'server', 'index.js');
  const { startServer } = await import(pathToFileURL(serverEntry).href);
  const distDir = path.join(app.getAppPath(), 'dist-web');

  serverHandle = await startServer({
    port: SERVER_PORT,
    distDir,
    host: '0.0.0.0',
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  try {
    app.setAppUserModelId('com.kigaicecream.pos');
    await bootEmbeddedServer();
    createMainWindow();
  } catch (err) {
    console.error('[Electron] Startup error:', err);
    dialog.showErrorBox(
      'Kiga Ice-cream POS failed to start',
      `Could not start the embedded local server.\n\n${err.message || err}\n\nMake sure no other app is using port ${SERVER_PORT}.`
    );
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow();
  }
});

let shuttingDown = false;
app.on('before-quit', async (event) => {
  if (serverHandle && !shuttingDown) {
    shuttingDown = true;
    event.preventDefault();
    try {
      await serverHandle.stop();
    } catch {
      // ignore close errors
    }
    serverHandle = null;
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
