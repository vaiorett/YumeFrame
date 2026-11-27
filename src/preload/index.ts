import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AppPrefs, BoardFile, CanvasApi } from '../shared/types';

const api: CanvasApi = {
  boards: {
    list: () => ipcRenderer.invoke('boards:list'),
    load: (id: string) => ipcRenderer.invoke('boards:load', id),
    create: (name?: string) => ipcRenderer.invoke('boards:create', name),
    save: (board: BoardFile) => ipcRenderer.invoke('boards:save', board),
    rename: (id: string, name: string) => ipcRenderer.invoke('boards:rename', id, name),
    remove: (id: string) => ipcRenderer.invoke('boards:remove', id),
    exportObsidian: (board: BoardFile) => ipcRenderer.invoke('boards:exportObsidian', board)
  },
  media: {
    importFile: (boardId: string, srcPath: string) => ipcRenderer.invoke('media:importFile', boardId, srcPath),
    importBuffer: (boardId: string, bytes: Uint8Array, ext: string) =>
      ipcRenderer.invoke('media:importBuffer', boardId, bytes, ext),
    pickFiles: (boardId: string) => ipcRenderer.invoke('media:pickFiles', boardId),
    reveal: (filePath: string) => ipcRenderer.invoke('media:reveal', filePath)
  },
  prefs: {
    get: () => ipcRenderer.invoke('prefs:get'),
    set: (patch: Partial<AppPrefs>) => ipcRenderer.invoke('prefs:set', patch)
  },
  copyText: (text: string) => ipcRenderer.invoke('clipboard:copy', text),
  mediaUrl: (filePath: string) => `yume-media://local?path=${encodeURIComponent(filePath)}`,
  pathForFile: (file: File) => webUtils.getPathForFile(file)
};

contextBridge.exposeInMainWorld('yume', api);
