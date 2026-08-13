const { app, BrowserWindow, ipcMain, Notification, Menu, Tray, globalShortcut, nativeImage, clipboard, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let tray = null;
let isQuitting = false;
let hotkeyLabel = '';
let settings = {};
// クイック追加のグローバルホットキー候補（上から順に空いてる方を使う）
const HOTKEYS = ['CommandOrControl+Shift+Space', 'CommandOrControl+Alt+C'];
const BALLS = ['default', 'baseball', 'soccer', 'volleyball', 'basketball', 'tennis'];
// ログイン時に自動起動された場合は隠して（トレイのみで）立ち上げる
const startHidden = process.argv.includes('--hidden');

// ---- 上部メニューを日本語化 ----
function buildMenu() {
  const template = [
    {
      label: 'ファイル',
      submenu: [
        { role: 'quit', label: '終了' }
      ]
    },
    {
      label: '編集',
      submenu: [
        { role: 'undo', label: '元に戻す' },
        { role: 'redo', label: 'やり直し' },
        { type: 'separator' },
        { role: 'cut', label: '切り取り' },
        { role: 'copy', label: 'コピー' },
        { role: 'paste', label: '貼り付け' },
        { role: 'selectAll', label: 'すべて選択' }
      ]
    },
    {
      label: '表示',
      submenu: [
        { role: 'reload', label: '再読み込み' },
        { role: 'toggleDevTools', label: '開発者ツール' },
        { type: 'separator' },
        { role: 'resetZoom', label: '標準サイズ' },
        { role: 'zoomIn', label: '拡大' },
        { role: 'zoomOut', label: '縮小' }
      ]
    },
    {
      label: 'マニュアル',
      submenu: [
        { label: '使い方を開く', click: () => showManual() }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---- データ永続保存（ユーザーのデータフォルダにJSONで保存）----
const dataFile = () => path.join(app.getPath('userData'), 'tasks.json');

function loadTasks() {
  try {
    return JSON.parse(fs.readFileSync(dataFile(), 'utf-8'));
  } catch (e) {
    return [];
  }
}
function saveTasks(tasks) {
  try {
    fs.writeFileSync(dataFile(), JSON.stringify(tasks), 'utf-8');
  } catch (e) {}
}

// ---- 設定の永続保存（ボール種類・メニューバー表示）----
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function loadSettings() {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(settingsFile(), 'utf-8')); } catch (e) {}
  return {
    ball: BALLS.includes(s.ball) ? s.ball : 'default',
    menuBar: s.menuBar !== false,
    autoLaunch: !!s.autoLaunch,
    templates: (s.templates && typeof s.templates === 'object') ? s.templates : {}
  };
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings), 'utf-8'); } catch (e) {}
}

// PC起動時の自動起動をOSに反映（有効時は --hidden 付きでトレイ常駐）
function applyLoginItem(on) {
  try {
    app.setLoginItemSettings({ openAtLogin: !!on, openAsHidden: !!on, args: on ? ['--hidden'] : [] });
  } catch (e) {}
}

// 選択中ボールのアイコンパス（無ければデフォルト）
function ballPath(v) {
  const f = path.join(__dirname, 'ball-' + (v || 'default') + '.png');
  return fs.existsSync(f) ? f : path.join(__dirname, 'ball-default.png');
}
// トレイ・ウィンドウのアイコンを差し替え
function applyBall(v) {
  const img = nativeImage.createFromPath(ballPath(v));
  if (tray) tray.setImage(img);
  if (win && !win.isDestroyed()) win.setIcon(img);
}

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 380,
    height: 560,
    minWidth: 300,
    minHeight: 300,
    alwaysOnTop: true, // 起動時から最前面ON
    show: !startHidden, // 自動起動時はトレイのみで待機
    icon: ballPath(settings.ball),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile('renderer.html');

  // ×で閉じても終了せずトレイに隠す（明示終了時のみ本当に閉じる）
  win.on('close', (e) => {
    if (!isQuitting) { e.preventDefault(); win.hide(); }
  });
}

// ウィンドウを前面に出して入力欄へフォーカス（ホットキー／トレイ共通）
function showWindow() {
  if (!win || win.isDestroyed()) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
  win.webContents.send('focus-input'); // 入力欄にカーソルを入れる
}

// マニュアルを表示（メニューから）
function showManual() {
  if (!win || win.isDestroyed()) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.send('open-manual');
}

// ---- 自動アップデート（配布元：GitHub Releases）----
// リリースページのURL（app-update.yml から owner/repo を読む）
function releasesUrl() {
  try {
    const y = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf-8');
    const o = (y.match(/owner:\s*(.+)/) || [])[1];
    const r = (y.match(/repo:\s*(.+)/) || [])[1];
    if (o && r) return 'https://github.com/' + o.trim() + '/' + r.trim() + '/releases/latest';
  } catch (e) {}
  return 'https://github.com/';
}

// 手動フォールバック通知（署名なしmacで自動更新が使えないとき）
function notifyManualUpdate(version) {
  if (!Notification.isSupported()) return;
  const n = new Notification({
    title: '新しいバージョンあるで！',
    body: (version ? 'v' + version + ' が出とるで。' : '更新があるで。') + ' ここ押したらダウンロードページ開くわ'
  });
  n.on('click', () => shell.openExternal(releasesUrl()));
  n.show();
}

function setupUpdater() {
  if (!app.isPackaged) return; // 開発中（npm start）は動かさない
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch (e) { return; }

  const isMac = process.platform === 'darwin';
  // macは署名なしだとDL/インストールが失敗するので、自動DLせず通知だけにする
  autoUpdater.autoDownload = !isMac;
  autoUpdater.autoInstallOnAppQuit = !isMac;

  autoUpdater.on('update-available', (info) => {
    if (isMac) notifyManualUpdate(info && info.version); // 手動フォールバック
  });
  autoUpdater.on('update-downloaded', (info) => {
    if (isMac || !Notification.isSupported()) return;
    const n = new Notification({
      title: '更新の準備できたで',
      body: '再起動したら新しいバージョン（' + (info && info.version) + '）になるで。ここ押したら今すぐ再起動'
    });
    n.on('click', () => { isQuitting = true; autoUpdater.quitAndInstall(); });
    n.show();
  });
  autoUpdater.on('error', () => { if (isMac) notifyManualUpdate(null); });

  const check = () => autoUpdater.checkForUpdates().catch(() => { if (isMac) notifyManualUpdate(null); });
  check();
  setInterval(check, 6 * 60 * 60 * 1000); // 6時間ごとに確認
}

// クイック追加のホットキーを登録（空いてる候補を採用）
function registerHotkey() {
  for (const acc of HOTKEYS) {
    if (globalShortcut.register(acc, () => showWindow())) {
      hotkeyLabel = acc.replace('CommandOrControl', 'Ctrl');
      return;
    }
  }
  hotkeyLabel = '(登録失敗)';
}

// システムトレイに常駐
function createTray() {
  const icon = nativeImage.createFromPath(ballPath(settings.ball));
  tray = new Tray(icon);
  tray.setToolTip('CatchBall — クイック追加: ' + hotkeyLabel);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'CatchBallを開く', click: () => showWindow() },
    { label: 'クイック追加（' + hotkeyLabel + '）', click: () => showWindow() },
    { type: 'separator' },
    { label: '終了', click: () => { isQuitting = true; app.quit(); } }
  ]));
  tray.on('click', () => showWindow());        // 左クリックで開く
  tray.on('double-click', () => showWindow());
}

// ---- 多重起動を防止（常に1つだけ）----
// ロックが取れない＝既に起動中 → この2個目は即終了し、既存ウィンドウを前面に出す
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    settings = loadSettings();
    buildMenu();
    createWindow();
    registerHotkey();
    createTray();
    if (!settings.menuBar) win.setMenuBarVisibility(false); // 保存設定に合わせてメニューバー表示
    applyLoginItem(settings.autoLaunch);                    // 自動起動設定をOSへ同期
    setupUpdater();                                         // 自動アップデート開始
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showWindow();
    });
  });
}

// トレイ常駐するので、ウィンドウを閉じても終了しない（終了は明示操作のときだけ）
app.on('window-all-closed', () => {
  if (isQuitting && process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => { isQuitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); });

// ---- レンダラーとのやりとり（IPC）----

// タスクの読み書き
ipcMain.handle('load-tasks', () => loadTasks());
ipcMain.handle('save-tasks', (e, tasks) => { saveTasks(tasks); return true; });

// 常に最前面 ON/OFF トグル → 現在の状態を返す
ipcMain.handle('toggle-on-top', () => {
  const next = !win.isAlwaysOnTop();
  win.setAlwaysOnTop(next);
  return next;
});
ipcMain.handle('get-on-top', () => win.isAlwaysOnTop());

// 催促文などをクリップボードにコピー
ipcMain.handle('copy-text', (e, text) => { clipboard.writeText(String(text || '')); return true; });

// ---- 設定 ----
ipcMain.handle('get-settings', () => settings);
ipcMain.handle('set-ball', (e, ball) => {
  settings.ball = BALLS.includes(ball) ? ball : 'default';
  applyBall(settings.ball);
  saveSettings();
  return settings.ball;
});
ipcMain.handle('set-menu-visible', (e, visible) => {
  settings.menuBar = !!visible;
  if (win && !win.isDestroyed()) win.setMenuBarVisibility(settings.menuBar);
  saveSettings();
  return settings.menuBar;
});
ipcMain.handle('set-login', (e, on) => {
  settings.autoLaunch = !!on;
  applyLoginItem(settings.autoLaunch);
  saveSettings();
  return settings.autoLaunch;
});
ipcMain.handle('set-templates', (e, tmpls) => {
  if (tmpls && typeof tmpls === 'object') settings.templates = tmpls;
  saveSettings();
  return true;
});

// OS通知を出す
ipcMain.handle('notify', (e, { title, body }) => {
  if (Notification.isSupported()) {
    const n = new Notification({ title, body });
    n.on('click', () => { win.show(); win.focus(); });
    n.show();
  }
  return true;
});
