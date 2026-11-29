import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { nanoid } from 'nanoid';
import { createStarterBoard } from '../shared/layout';
import { detectMediaType, type AppPrefs, type BoardFile, type BoardSummary, type ImportedMedia } from '../shared/types';

function isSupportedBoardApp(appId: unknown): appId is BoardFile['app'] {
  return appId === 'yumeframe' || appId === 'komacanvas';
}

export class BoardStore {
  private readonly boardsRoot: string;
  private readonly prefsFile: string;

  constructor(private readonly dataRoot: string) {
    this.boardsRoot = join(dataRoot, 'boards');
    this.prefsFile = join(dataRoot, 'prefs.json');
  }

  /**
   * 若新目錄尚無畫布且偵測到舊版（KomaCanvas）資料，執行非破壞性複製並修正媒體路徑。
   */
  async migrateFromLegacyDir(legacyRoot: string): Promise<boolean> {
    const legacyBoards = join(legacyRoot, 'boards');
    if (!existsSync(legacyBoards)) return false;

    await mkdir(this.boardsRoot, { recursive: true });
    const existing = await this.listBoards();
    if (existing.length > 0) return false;

    const entries = await readdir(legacyBoards, { withFileTypes: true });
    const dirs = entries.filter((e) => e.isDirectory());
    if (dirs.length === 0) return false;

    const absLegacy = resolve(legacyRoot);
    const absNew = resolve(this.dataRoot);

    for (const ent of dirs) {
      const srcDir = join(legacyBoards, ent.name);
      const dstDir = join(this.boardsRoot, ent.name);
      await cp(srcDir, dstDir, { recursive: true });

      const boardPath = join(dstDir, 'board.json');
      if (!existsSync(boardPath)) continue;
      try {
        const raw = await readFile(boardPath, 'utf8');
        const rewritten = raw.split(absLegacy).join(absNew);
        const parsed = JSON.parse(rewritten) as BoardFile;
        parsed.app = 'yumeframe';
        await writeFile(boardPath, JSON.stringify(parsed, null, 2), 'utf8');
      } catch {
        // 保留原始複製檔案
      }
    }

    const legacyPrefs = join(legacyRoot, 'prefs.json');
    if (existsSync(legacyPrefs) && !existsSync(this.prefsFile)) {
      await copyFile(legacyPrefs, this.prefsFile);
    }
    return true;
  }

  async init(): Promise<void> {
    await mkdir(this.boardsRoot, { recursive: true });
    const list = await this.listBoards();
    if (list.length === 0) {
      const starter = createStarterBoard(`board_${nanoid(8)}`);
      await this.saveBoard(starter);
      await this.setPrefs({ lastBoardId: starter.id });
    }
  }

  private boardDir(id: string): string {
    const safe = id.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safe) throw new Error('無效的畫布 ID');
    return join(this.boardsRoot, safe);
  }

  async listBoards(): Promise<BoardSummary[]> {
    await mkdir(this.boardsRoot, { recursive: true });
    const entries = await readdir(this.boardsRoot, { withFileTypes: true });
    const summaries: BoardSummary[] = [];
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const file = join(this.boardsRoot, ent.name, 'board.json');
      if (!existsSync(file)) continue;
      try {
        const parsed = JSON.parse(await readFile(file, 'utf8')) as BoardFile;
        if (isSupportedBoardApp(parsed?.app)) {
          summaries.push({
            id: parsed.id || ent.name,
            name: parsed.name || '未命名畫布',
            updatedAt: parsed.updatedAt || 0,
            nodeCount: Array.isArray(parsed.nodes) ? parsed.nodes.length : 0
          });
        }
      } catch {
        // 跳過損毀檔案
      }
    }
    return summaries.sort(
      (a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true }) || a.id.localeCompare(b.id)
    );
  }

  async loadBoard(id: string): Promise<BoardFile | null> {
    const file = join(this.boardDir(id), 'board.json');
    if (!existsSync(file)) return null;
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as BoardFile;
      if (!isSupportedBoardApp(parsed?.app)) return null;
      return { ...parsed, app: 'yumeframe' };
    } catch {
      return null;
    }
  }

  async createBoard(name?: string): Promise<BoardFile> {
    const board: BoardFile = {
      app: 'yumeframe',
      version: 1,
      id: `board_${nanoid(8)}`,
      name: name?.trim() || '新分鏡畫布',
      updatedAt: Date.now(),
      nodes: [],
      edges: []
    };
    await this.saveBoard(board);
    return board;
  }

  async saveBoard(board: BoardFile): Promise<void> {
    const dir = this.boardDir(board.id);
    await mkdir(join(dir, 'media'), { recursive: true });
    const dest = join(dir, 'board.json');
    const tmp = `${dest}.tmp`;
    const payload: BoardFile = { ...board, app: 'yumeframe', updatedAt: Date.now() };
    await writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8');
    await rename(tmp, dest);
  }

  async renameBoard(id: string, name: string): Promise<BoardSummary[]> {
    const board = await this.loadBoard(id);
    if (board) {
      board.name = name.trim() || '未命名畫布';
      await this.saveBoard(board);
    }
    return this.listBoards();
  }

  async removeBoard(id: string): Promise<BoardSummary[]> {
    await rm(this.boardDir(id), { recursive: true, force: true });
    const remaining = await this.listBoards();
    if (remaining.length === 0) {
      const fresh = await this.createBoard('新分鏡畫布');
      return [{ id: fresh.id, name: fresh.name, updatedAt: fresh.updatedAt, nodeCount: 0 }];
    }
    return remaining;
  }

  async importFile(boardId: string, srcPath: string): Promise<ImportedMedia | null> {
    const mediaType = detectMediaType(srcPath);
    if (!mediaType || !existsSync(srcPath)) return null;

    const abs = resolve(srcPath);
    const mediaDir = join(this.boardDir(boardId), 'media');
    await mkdir(mediaDir, { recursive: true });

    if (abs.startsWith(mediaDir + '/')) {
      return { mediaType, filePath: abs, fileName: basename(abs) };
    }

    const ext = extname(abs).toLowerCase();
    const stem = basename(abs, ext).replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 48) || 'media';
    let dest = join(mediaDir, `${stem}${ext}`);
    let idx = 1;
    while (existsSync(dest)) {
      dest = join(mediaDir, `${stem}-${idx++}${ext}`);
    }
    await copyFile(abs, dest);
    return { mediaType, filePath: dest, fileName: basename(abs) };
  }

  async importBuffer(boardId: string, bytes: Uint8Array, ext: string): Promise<ImportedMedia> {
    const cleanExt = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
    const mediaDir = join(this.boardDir(boardId), 'media');
    await mkdir(mediaDir, { recursive: true });
    const name = `clip-${Date.now()}-${nanoid(4)}${cleanExt}`;
    const dest = join(mediaDir, name);
    await writeFile(dest, Buffer.from(bytes));
    return { mediaType: 'image', filePath: dest, fileName: name };
  }

  async getPrefs(): Promise<AppPrefs> {
    const defaults: AppPrefs = { theme: 'sakura' };
    if (!existsSync(this.prefsFile)) return defaults;
    try {
      const loaded = JSON.parse(await readFile(this.prefsFile, 'utf8')) as Partial<AppPrefs>;
      return {
        theme: loaded.theme === 'starlight' ? 'starlight' : 'sakura',
        lastBoardId: loaded.lastBoardId
      };
    } catch {
      return defaults;
    }
  }

  async setPrefs(patch: Partial<AppPrefs>): Promise<AppPrefs> {
    const next = { ...(await this.getPrefs()), ...patch };
    await mkdir(this.dataRoot, { recursive: true });
    await writeFile(this.prefsFile, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }
}
