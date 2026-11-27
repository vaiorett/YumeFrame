import { createReadStream, existsSync, statSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { Readable } from 'node:stream';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  protocol,
  shell
} from 'electron';
import { boardToObsidianCanvas } from '../shared/layout';
import type { AppPrefs, BoardFile } from '../shared/types';
import { BoardStore } from './boardStore';

app.setName('YumeFrame');
const appWithDesktop = app as typeof app & { setDesktopName?: (name: string) => void };
appWithDesktop.setDesktopName?.('yumeframe.desktop');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'yume-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true
    }
  }
]);

function mimeByExt(filePath: string): string {
  switch (extname(filePath).toLowerCase()) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.mkv':
      return 'video/x-matroska';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.avif':
      return 'image/avif';
    default:
      return 'application/octet-stream';
  }
}

function registerMediaProtocol(): void {
  protocol.handle('yume-media', (req) => {
    const url = new URL(req.url);
    const filePath = url.searchParams.get('path') ?? '';
    if (!filePath || !existsSync(filePath)) {
      return new Response('Not found', { status: 404 });
    }
    const stat = statSync(filePath);
    const total = stat.size;
    const contentType = mimeByExt(filePath);
    const range = req.headers.get('range');

    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      if (m) {
        const start = m[1] ? parseInt(m[1], 10) : 0;
        const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
        if (start <= end && start < total) {
          const stream = Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream;
          return new Response(stream, {
            status: 206,
            headers: {
              'Content-Type': contentType,
              'Accept-Ranges': 'bytes',
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Content-Length': String(end - start + 1)
            }
          });
        }
      }
    }

    const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream;
    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total)
      }
    });
  });
}

function resolveAppIcon() {
  const candidates = [
    join(app.getAppPath(), 'build', 'yumeframe.png'),
    join(__dirname, '../../build/yumeframe.png')
  ];
  for (const p of candidates) {
    if (existsSync(p)) return nativeImage.createFromPath(p);
  }
  return undefined;
}

let mainWindow: BrowserWindow | null = null;

function createMainWindow(): BrowserWindow {
  const isSmoke = Boolean(process.env['YUME_SMOKE_SCREENSHOT']);
  const win = new BrowserWindow({
    width: 1460,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    show: !isSmoke,
    title: 'YumeFrame 夢映畫布',
    icon: resolveAppIcon(),
    autoHideMenuBar: true,
    backgroundColor: '#fdf7fa',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return win;
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  registerMediaProtocol();

  const customDir = process.env['YUME_DATA_DIR'];
  const dataDir = customDir || join(app.getPath('userData'), 'yumeframe');
  const store = new BoardStore(dataDir);
  if (!customDir) {
    const legacyDir = join(app.getPath('appData'), 'KomaCanvas', 'komacanvas');
    await store.migrateFromLegacyDir(legacyDir);
  }
  await store.init();
  if (process.env['YUME_SMOKE_THEME'] === 'starlight') {
    await store.setPrefs({ theme: 'starlight' });
  }

  ipcMain.handle('boards:list', () => store.listBoards());
  ipcMain.handle('boards:load', (_e, id: string) => store.loadBoard(id));
  ipcMain.handle('boards:create', (_e, name?: string) => store.createBoard(name));
  ipcMain.handle('boards:save', (_e, board: BoardFile) => store.saveBoard(board));
  ipcMain.handle('boards:rename', (_e, id: string, name: string) => store.renameBoard(id, name));
  ipcMain.handle('boards:remove', (_e, id: string) => store.removeBoard(id));
  ipcMain.handle('boards:exportObsidian', async (_e, board: BoardFile) => {
    const res = await dialog.showSaveDialog(mainWindow!, {
      title: '匯出為 Obsidian Canvas',
      defaultPath: `${board.name || 'storyboard'}.canvas`,
      filters: [{ name: 'Obsidian Canvas', extensions: ['canvas'] }]
    });
    if (res.canceled || !res.filePath) return null;
    await writeFile(res.filePath, boardToObsidianCanvas(board), 'utf8');
    return res.filePath;
  });

  ipcMain.handle('media:importFile', (_e, boardId: string, srcPath: string) => store.importFile(boardId, srcPath));
  ipcMain.handle('media:importBuffer', (_e, boardId: string, bytes: Uint8Array, ext: string) =>
    store.importBuffer(boardId, bytes, ext)
  );
  ipcMain.handle('media:pickFiles', async (_e, boardId: string) => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: '選擇影片或圖片加入畫布',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '影片與圖片', extensions: ['mp4', 'mov', 'webm', 'mkv', 'm4v', 'png', 'jpg', 'jpeg', 'webp', 'gif'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return [];
    const imported = [];
    for (const p of res.filePaths) {
      const item = await store.importFile(boardId, p);
      if (item) imported.push(item);
    }
    return imported;
  });
  ipcMain.handle('media:reveal', (_e, filePath: string) => {
    if (existsSync(filePath)) shell.showItemInFolder(filePath);
  });

  ipcMain.handle('prefs:get', () => store.getPrefs());
  ipcMain.handle('prefs:set', (_e, patch: Partial<AppPrefs>) => store.setPrefs(patch));
  ipcMain.handle('clipboard:copy', (_e, text: string) => {
    clipboard.writeText(text);
  });

  mainWindow = createMainWindow();

  const smokeOut = process.env['YUME_SMOKE_SCREENSHOT'];
  if (smokeOut) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await mainWindow!.webContents.capturePage();
          await writeFile(smokeOut, img.toPNG());
          app.exit(0);
        } catch (err) {
          console.error(err);
          app.exit(1);
        }
      }, 1400);
    });
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
