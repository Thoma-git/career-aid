// Spike S4: the only bridge the page gets. Throwaway.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('s4', {
  action: (name, value) => ipcRenderer.invoke('s4:action', name, value),
  onLog: (fn) => ipcRenderer.on('s4:log', (_e, line) => fn(line)),
  onState: (fn) => ipcRenderer.on('s4:state', (_e, state) => fn(state)),
});
