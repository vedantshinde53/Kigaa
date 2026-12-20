const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('kigaDesktop', {
  isElectron: true,
  platform: process.platform,
});
