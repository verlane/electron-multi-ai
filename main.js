require('dotenv').config();
const { app, BrowserWindow, BrowserView, ipcMain, clipboard, globalShortcut, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const handlers = require('./src/platform-handlers.js');

const INPUT_HEIGHT = 70;
const TIMING_SHORTCUT_DELAY = 100;
const VIEW_URLS = {
  chatgpt: 'https://chatgpt.com/',
  perplexity: 'https://www.perplexity.ai/',
  gemini: 'https://gemini.google.com/',
  grok: 'https://grok.com/',
};
const statePath = path.join(app.getPath('userData'), 'window-state.json');

let mainWindow;
const views = {};
let currentSettings = ['chatgpt', 'perplexity', 'grok', ''];
let viewsVisible = true;
let focusReclaimer;

// ===== Window State =====
class WindowStateManager {
  static load() {
    try {
      return JSON.parse(fs.readFileSync(statePath, 'utf8'));
    } catch (e) {
      return { x: undefined, y: undefined, width: 1200, height: 800 };
    }
  }

  static save(bounds) {
    try {
      fs.writeFileSync(statePath, JSON.stringify(bounds));
    } catch (e) {
      console.error('Failed to save window state:', e.message);
    }
  }
}

function isExternalUrl(url, baseUrl) {
  try {
    return new URL(url).hostname !== new URL(baseUrl).hostname;
  } catch {
    return false;
  }
}

// ===== View Layout =====
function calcBounds(count, index, totalW, totalH) {
  if (count === 1) return { x: 0, y: 0, width: totalW, height: totalH };
  if (count <= 3) {
    const w = Math.floor(totalW / count);
    const isLast = index === count - 1;
    return { x: w * index, y: 0, width: isLast ? totalW - w * index : w, height: totalH };
  }
  // 2x2 grid
  const w = Math.floor(totalW / 2);
  const h = Math.floor(totalH / 2);
  const col = index % 2;
  const row = Math.floor(index / 2);
  return {
    x: col * w,
    y: row * h,
    width: col === 1 ? totalW - w : w,
    height: row === 1 ? totalH - h : h,
  };
}

function updateViewLayout(selectedAIs) {
  if (!mainWindow || !viewsVisible) return;
  const activeAIs = selectedAIs.filter(ai => ai !== '');
  const count = activeAIs.length;
  const cb = mainWindow.getContentBounds();
  const viewH = cb.height - INPUT_HEIGHT;

  Object.keys(views).forEach(id => {
    const activeIdx = activeAIs.indexOf(id);
    if (activeIdx === -1) {
      views[id].setBounds({ x: 0, y: 0, width: 0, height: 0 });
    } else {
      views[id].setBounds(calcBounds(count, activeIdx, cb.width, viewH));
    }
  });
}

// ===== Window & Views Setup =====
function createWindow() {
  const savedState = WindowStateManager.load();

  mainWindow = new BrowserWindow({
    ...savedState,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      spellcheck: false,
    }
  });

  mainWindow.loadFile('index.html');
  focusReclaimer = createFocusReclaimer();
  setupWindowEventHandlers();
  createBrowserViews();
  focusReclaimer.start();
}

function createBrowserViews() {
  Object.entries(VIEW_URLS).forEach(([id, url]) => {
    const view = new BrowserView({
      webPreferences: {
        session: session.fromPartition(`persist:${id}`),
        spellcheck: false,
      }
    });
    mainWindow.addBrowserView(view);
    view.webContents.loadURL(url);
    view.webContents.setWindowOpenHandler(({ url }) => {
      shell.openExternal(url);
      return { action: 'deny' };
    });
    view.webContents.on('will-navigate', (event, url) => {
      if (isExternalUrl(url, VIEW_URLS[id])) {
        event.preventDefault();
        shell.openExternal(url);
      }
    });
    view.webContents.on('did-finish-load', () => {
      setTimeout(() => {
        if (!mainWindow?.isDestroyed()) {
          mainWindow.webContents.focus();
          mainWindow.webContents.send('focus-input');
        }
      }, 500);
    });
    view.webContents.on('focus', () => focusReclaimer.pause());
    views[id] = view;
  });

  updateViewLayout(currentSettings);
}

function setupWindowEventHandlers() {
  mainWindow.on('resize', () => {
    WindowStateManager.save(mainWindow.getBounds());
    updateViewLayout(currentSettings);
  });
  mainWindow.on('move', () => WindowStateManager.save(mainWindow.getBounds()));
  mainWindow.on('focus', () => {
    focusReclaimer.resume();
    mainWindow.webContents.focus();
    setTimeout(() => mainWindow.webContents.send('focus-input'), 50);
  });
  mainWindow.on('blur', () => focusReclaimer.pause());
  mainWindow.webContents.on('focus', () => focusReclaimer.resume());
}

// Periodically reclaim TSF context from BrowserViews back to main renderer.
// Pauses when user clicks a BrowserView; resumes when user returns to main input area.
function createFocusReclaimer() {
  let paused = false;
  let timer = null;

  return {
    start() {
      timer = setInterval(() => {
        if (!paused && !mainWindow?.isDestroyed() && mainWindow.isFocused()) {
          mainWindow.webContents.focus();
        }
      }, 3000);
      mainWindow.on('closed', () => clearInterval(timer));
    },
    pause() { paused = true; },
    resume() { paused = false; },
  };
}

// ===== App Initialization =====
app.whenReady().then(() => {
  createWindow();
  setupGlobalShortcuts();
});

function setupGlobalShortcuts() {
  globalShortcut.register('Control+Shift+Alt+H', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    setTimeout(() => {
      mainWindow.webContents.focus();
      mainWindow.webContents.send('focus-input');
    }, TIMING_SHORTCUT_DELAY);
  });
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ===== IPC Handlers =====
ipcMain.on('send-message', async (event, message) => {
  clipboard.writeText(message);
  const activeAIs = currentSettings.filter(ai => ai !== '');
  const dispatchMap = {
    chatgpt: () => handlers.sendToChatGPT(views.chatgpt.webContents, message),
    perplexity: () => handlers.sendToPerplexity(views.perplexity.webContents, message),
    gemini: () => handlers.sendToGemini(views.gemini.webContents, message),
    grok: () => handlers.sendToGrok(views.grok.webContents, message),
  };
  const promises = activeAIs
    .filter(ai => dispatchMap[ai])
    .map(ai => dispatchMap[ai]().catch(err => console.error(`${ai} error:`, err)));
  await Promise.allSettled(promises);
  focusReclaimer.resume();
  mainWindow.webContents.focus();
  mainWindow.webContents.send('focus-input');
});

ipcMain.on('settings-changed', (event, aiArray) => {
  currentSettings = aiArray;
  updateViewLayout(currentSettings);
});

ipcMain.on('reclaim-focus', () => {
  if (!mainWindow?.isDestroyed()) mainWindow.webContents.focus();
});

ipcMain.on('reload-views', () => {
  const activeAIs = currentSettings.filter(ai => ai !== '');
  activeAIs.forEach(id => {
    if (views[id] && VIEW_URLS[id]) {
      views[id].webContents.loadURL(VIEW_URLS[id]);
    }
  });
});

// Hide BrowserViews so the settings modal (HTML) is visible
ipcMain.on('hide-views', () => {
  viewsVisible = false;
  Object.values(views).forEach(v => v.setBounds({ x: 0, y: 0, width: 0, height: 0 }));
});

// Restore BrowserView layout after settings modal is closed
ipcMain.on('show-views', () => {
  viewsVisible = true;
  updateViewLayout(currentSettings);
});

// Auto reload (development)
if (process.env.NODE_ENV === 'development') {
  try {
    require('electron-reload')(__dirname, {
      electron: path.join(__dirname, 'node_modules', '.bin', 'electron')
    });
  } catch (error) {
    console.warn('electron-reload unavailable:', error.message);
  }
}
