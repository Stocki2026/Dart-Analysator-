const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pc', { saveText: (name, text) => ipcRenderer.invoke('save-text', name, text) });
