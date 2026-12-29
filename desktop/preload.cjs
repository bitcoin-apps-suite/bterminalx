/** All the page can ask for. main.cjs checks every one of them again. */
const { contextBridge, ipcRenderer: ipc } = require('electron');
contextBridge.exposeInMainWorld('desk', {
  open: (n, cols, rows, folder, copy) => ipc.invoke('shell:open', { n, cols, rows, folder, copy }),
  close: (n) => ipc.invoke('shell:close', { n }),
  type: (n, text) => ipc.send('shell:in', { n, text }),
  size: (n, cols, rows) => ipc.send('shell:size', { n, cols, rows }),
  drawn: (n, count) => ipc.send('shell:drawn', { n, count }),
  choose: () => ipc.invoke('files:choose'),
  list: (id, at) => ipc.invoke('files:list', { id, at }),
  read: (id, at) => ipc.invoke('files:read', { id, at }),
  write: (id, at, text) => ipc.invoke('files:write', { id, at, text }),
  place: () => ipc.invoke('agents:place'),
  about: (folder) => ipc.invoke('agents:about', { folder }),
  look: (n) => ipc.invoke('agents:look', { n }),
  diff: (n) => ipc.invoke('agents:diff', { n }),
  waiting: (count) => ipc.send('agents:waiting', { count }),
  link: (url) => ipc.send('link:open', { url }),
  window: () => ipc.send('window:new'),
  on: (then) => { ipc.on('say', (_e, m) => then(m)); },
});
