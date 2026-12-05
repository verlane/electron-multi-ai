require('dotenv').config();
const { app, BrowserWindow, BrowserView, ipcMain, clipboard, globalShortcut, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const handlers = require('./src/platform-handlers.js');
const { AUTH_HOSTNAMES } = require('./src/constants.js');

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
const pendingDispatches = new Map();
let currentSettings = [];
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

// OAuth/login navigations stay inside the app so auth cookies land in the
// view's session partition instead of leaking to the system browser.
function isAuthUrl(url) {
  try {
    const host = new URL(url).hostname;
    return AUTH_HOSTNAMES.some(h => host === h || host.endsWith('.' + h));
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

function updateViewLayout() {
  if (!mainWindow || mainWindow.isDestroyed() || !viewsVisible) return;
  const cb = mainWindow.getContentBounds();
  const viewH = cb.height - INPUT_HEIGHT;

  currentSettings.forEach((id, index) => {
    views[id]?.setBounds(calcBounds(currentSettings.length, index, cb.width, viewH));
  });
}

function getMainContents() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const contents = mainWindow.webContents;
  return contents && !contents.isDestroyed() ? contents : null;
}

function focusMainInput() {
  const contents = getMainContents();
  contents?.focus();
  contents?.send('focus-input');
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

  focusReclaimer = createFocusReclaimer();
  setupWindowEventHandlers();
  focusReclaimer.start();
  mainWindow.loadFile('index.html').catch(error => {
    if (getMainContents()) console.error('Failed to load main window:', error);
  });
}

function createBrowserView(id) {
  const view = new BrowserView({
    webPreferences: {
      session: session.fromPartition(`persist:${id}`),
      spellcheck: false,
    }
  });
  const contents = view.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    // Keep OAuth popups in-app (same session); send real external links out.
    if (isAuthUrl(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isExternalUrl(url, VIEW_URLS[id]) && !isAuthUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
  contents.on('did-finish-load', () => {
    setTimeout(() => {
      if (viewsVisible && views[id] === view) focusMainInput();
    }, 500);
  });
  contents.on('focus', () => focusReclaimer.pause());

  views[id] = view;
  mainWindow.addBrowserView(view);
  loadProvider(id, contents);
}

function loadProvider(id, contents) {
  contents.loadURL(VIEW_URLS[id]).catch(error => {
    if (!contents.isDestroyed() && error.code !== 'ERR_ABORTED') {
      console.error(`Failed to load ${id}:`, error);
    }
  });
}

function removeBrowserView(id) {
  const view = views[id];
  const contents = view.webContents;
  delete views[id];
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.removeBrowserView(view);
    const pending = pendingDispatches.get(contents);
    if (pending) {
      // Electron 24 keeps the reply listener until the renderer responds.
      pending.closeWhenDone = true;
      return;
    }
  }
  closeContents(contents);
}

function closeContents(contents) {
  if (contents && !contents.isDestroyed()) contents.close();
}

function syncBrowserViews() {
  if (!mainWindow || mainWindow.isDestroyed() || !viewsVisible) return;
  Object.keys(views).filter(id => !currentSettings.includes(id)).forEach(removeBrowserView);
  currentSettings.filter(id => !views[id]).forEach(createBrowserView);
  updateViewLayout();
}

function setupWindowEventHandlers() {
  const window = mainWindow;
  const saveBounds = () => {
    if (!window.isDestroyed()) WindowStateManager.save(window.getBounds());
  };
  window.on('resize', () => {
    saveBounds();
    updateViewLayout();
  });
  window.on('move', saveBounds);
  window.on('focus', () => {
    focusReclaimer.resume();
    getMainContents()?.focus();
    setTimeout(() => getMainContents()?.send('focus-input'), 50);
  });
  window.on('blur', () => focusReclaimer.pause());
  window.webContents.on('focus', () => focusReclaimer.resume());
  window.once('closed', () => {
    mainWindow = null;
    Object.keys(views).forEach(removeBrowserView);
    pendingDispatches.forEach((_, contents) => closeContents(contents));
    pendingDispatches.clear();
  });
}

// Periodically reclaim TSF context from BrowserViews back to main renderer.
// Pauses when user clicks a BrowserView; resumes when user returns to main input area.
function createFocusReclaimer() {
  let paused = false;
  let timer = null;

  return {
    start() {
      timer = setInterval(() => {
        if (!paused && mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) {
          getMainContents()?.focus();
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
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    setTimeout(focusMainInput, TIMING_SHORTCUT_DELAY);
  });
}

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ===== IPC Handlers =====
ipcMain.on('send-message', async (event, message) => {
  clipboard.writeText(message);
  const dispatchMap = {
    chatgpt: handlers.sendToChatGPT,
    perplexity: handlers.sendToPerplexity,
    gemini: handlers.sendToGemini,
    grok: handlers.sendToGrok,
  };
  await Promise.allSettled(currentSettings.map(async id => {
    const contents = views[id]?.webContents;
    if (!contents || contents.isDestroyed()) return;
    const pending = pendingDispatches.get(contents) || { count: 0, closeWhenDone: false };
    pendingDispatches.set(contents, pending);
    pending.count += 1;
    try {
      const result = await dispatchMap[id](contents, message);
      if (result && !result.success) console.warn(`${id} send failed:`, result.error);
    } catch (error) {
      if (!contents.isDestroyed()) console.error(`${id} error:`, error);
    } finally {
      pending.count -= 1;
      if (pending.count === 0) {
        pendingDispatches.delete(contents);
        if (pending.closeWhenDone) closeContents(contents);
      }
    }
  }));
  focusReclaimer.resume();
  focusMainInput();
});

ipcMain.on('settings-changed', (event, aiArray) => {
  if (!Array.isArray(aiArray)) return;
  currentSettings = [...new Set(aiArray.filter(id => typeof id === 'string' && Object.hasOwn(VIEW_URLS, id)))];
  syncBrowserViews();
});

ipcMain.on('reclaim-focus', () => {
  getMainContents()?.focus();
});

ipcMain.on('reload-views', () => {
  currentSettings.forEach(id => {
    const contents = views[id]?.webContents;
    if (contents && !contents.isDestroyed()) loadProvider(id, contents);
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
  syncBrowserViews();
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
