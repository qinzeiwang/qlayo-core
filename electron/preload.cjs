const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('qlayoDesktop', {
  saveProject: (content, suggestedName, token) => ipcRenderer.invoke('project:save', { content, suggestedName, token }),
  getProjectPath: file => webUtils.getPathForFile(file),
  copyProjectPath: filePath => ipcRenderer.invoke('project:copy-path', filePath),
});
