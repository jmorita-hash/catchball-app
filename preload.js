const { contextBridge, ipcRenderer } = require('electron');

// レンダラー（画面側JS）から安全に呼べる関数だけを公開する
contextBridge.exposeInMainWorld('api', {
  loadTasks: () => ipcRenderer.invoke('load-tasks'),
  saveTasks: (tasks) => ipcRenderer.invoke('save-tasks', tasks),
  toggleOnTop: () => ipcRenderer.invoke('toggle-on-top'),
  getOnTop: () => ipcRenderer.invoke('get-on-top'),
  notify: (title, body) => ipcRenderer.invoke('notify', { title, body }),
  copyText: (text) => ipcRenderer.invoke('copy-text', text),
  // 設定（ボール種類・メニューバー表示）
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setBall: (ball) => ipcRenderer.invoke('set-ball', ball),
  setMenuVisible: (visible) => ipcRenderer.invoke('set-menu-visible', visible),
  setLogin: (on) => ipcRenderer.invoke('set-login', on),
  setTemplates: (tmpls) => ipcRenderer.invoke('set-templates', tmpls),
  // メインからの「入力欄にフォーカスして」通知（クイック追加用）
  onFocusInput: (cb) => ipcRenderer.on('focus-input', cb),
  // メニュー「マニュアル」からの表示通知
  onOpenManual: (cb) => ipcRenderer.on('open-manual', cb)
});
