import { contextBridge, ipcRenderer } from 'electron';

// Loaded only by Dino's own interface, never by websites.
contextBridge.exposeInMainWorld('dinoHost', {
  invoke: (command: string, args: Record<string, unknown>) => ipcRenderer.invoke('dino', command, args),
  listen: (handler: (event: unknown) => void) => {
    const listener = (_event: unknown, payload: unknown): void => handler(payload);
    ipcRenderer.on('browser-event', listener);
    return () => ipcRenderer.off('browser-event', listener);
  },
});
