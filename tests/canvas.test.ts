import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BoardStore } from '../src/main/boardStore';
import {
  autoArrangeNodes,
  boardToObsidianCanvas,
  computeOutline,
  createStarterBoard,
  isInsideGroup
} from '../src/shared/layout';

describe('YumeFrame layout & outline logic', () => {
  it('groups cards inside acts and sorts them along directed edge order', () => {
    const board = createStarterBoard('b1');
    const sections = computeOutline(board.nodes, board.edges);

    expect(sections.length).toBe(1);
    expect(sections[0].title).toBe('第一幕・雨夜初遇');
    expect(sections[0].items.map((i) => i.id)).toEqual(['txt_outline', 'shot_01', 'shot_02']);
  });

  it('auto-arranges messy cards neatly left-to-right and fits the parent group frame', () => {
    const board = createStarterBoard('b2');
    board.nodes.find((n) => n.id === 'shot_02')!.position = { x: 120, y: 200 };
    board.nodes.find((n) => n.id === 'shot_01')!.position = { x: 600, y: 180 };

    const arranged = autoArrangeNodes(board.nodes, board.edges, 'grp_act1');
    const g = arranged.find((n) => n.id === 'grp_act1')!;
    const txt = arranged.find((n) => n.id === 'txt_outline')!;
    const s1 = arranged.find((n) => n.id === 'shot_01')!;
    const s2 = arranged.find((n) => n.id === 'shot_02')!;

    expect(txt.position.x).toBeLessThan(s1.position.x);
    expect(s1.position.x).toBeLessThan(s2.position.x);
    expect(isInsideGroup(txt, g)).toBe(true);
    expect(isInsideGroup(s1, g)).toBe(true);
    expect(isInsideGroup(s2, g)).toBe(true);
  });

  it('arranges cards inside a group into a single clean horizontal row in horizontal mode', () => {
    const board = createStarterBoard('b_horiz');
    // 移開連線、打亂 Y 座標，測試無連線卡片橫向排版與單列對齊
    board.edges = [];
    board.nodes.find((n) => n.id === 'txt_outline')!.position = { x: 100, y: 150 };
    board.nodes.find((n) => n.id === 'shot_01')!.position = { x: 120, y: 380 };
    board.nodes.find((n) => n.id === 'shot_02')!.position = { x: 140, y: 520 };
    board.nodes.find((n) => n.id === 'grp_act1')!.height = 900;

    const arranged = autoArrangeNodes(board.nodes, board.edges, 'grp_act1', 'horizontal');
    const g = arranged.find((n) => n.id === 'grp_act1')!;
    const txt = arranged.find((n) => n.id === 'txt_outline')!;
    const s1 = arranged.find((n) => n.id === 'shot_01')!;
    const s2 = arranged.find((n) => n.id === 'shot_02')!;

    expect(txt.position.y).toBe(s1.position.y);
    expect(s1.position.y).toBe(s2.position.y);
    expect(txt.position.x).toBeLessThan(s1.position.x);
    expect(s1.position.x).toBeLessThan(s2.position.x);
    expect(isInsideGroup(txt, g)).toBe(true);
    expect(isInsideGroup(s1, g)).toBe(true);
    expect(isInsideGroup(s2, g)).toBe(true);
  });

  it('exports valid Obsidian Canvas JSON', () => {
    const board = createStarterBoard('b3');
    const json = JSON.parse(boardToObsidianCanvas(board)) as { nodes: unknown[]; edges: unknown[] };
    expect(json.nodes.length).toBe(4);
    expect(json.edges.length).toBe(2);
  });
});

describe('BoardStore persistence, media import & legacy migration', () => {
  let root = '';

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'yumeframe-'));
  });

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('initializes starter board, saves changes, imports media, and persists theme prefs', async () => {
    const store = new BoardStore(root);
    await store.init();

    const list = await store.listBoards();
    expect(list.length).toBe(1);
    const board = (await store.loadBoard(list[0].id))!;
    expect(board.app).toBe('yumeframe');
    expect(board.nodes.length).toBe(4);

    const sampleImg = join(root, 'sample.png');
    const sampleVid = join(root, 'clip.mp4');
    await writeFile(sampleImg, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    await writeFile(sampleVid, Buffer.from('FAKE_MP4'));

    const imgRes = await store.importFile(board.id, sampleImg);
    const vidRes = await store.importFile(board.id, sampleVid);
    expect(imgRes?.mediaType).toBe('image');
    expect(vidRes?.mediaType).toBe('video');
    expect(existsSync(imgRes!.filePath)).toBe(true);
    expect(existsSync(vidRes!.filePath)).toBe(true);

    const pasted = await store.importBuffer(board.id, new Uint8Array([1, 2, 3, 4]), 'png');
    expect(pasted.mediaType).toBe('image');
    expect(existsSync(pasted.filePath)).toBe(true);

    const p1 = await store.getPrefs();
    expect(p1.theme).toBe('sakura');
    const p2 = await store.setPrefs({ theme: 'starlight' });
    expect(p2.theme).toBe('starlight');

    // 確認畫布清單依自然數序穩定排序（方便滑鼠滾輪依序切換）
    await store.createBoard('02｜第二張');
    await store.createBoard('01｜第一張');
    await store.createBoard('10｜第十張');
    const sortedNames = (await store.listBoards()).map((b) => b.name);
    expect(sortedNames.indexOf('01｜第一張')).toBeLessThan(sortedNames.indexOf('02｜第二張'));
    expect(sortedNames.indexOf('02｜第二張')).toBeLessThan(sortedNames.indexOf('10｜第十張'));
  });

  it('non-destructively migrates legacy KomaCanvas boards and rewrites media paths', async () => {
    const legacyDir = join(root, 'legacy-koma');
    const newDir = join(root, 'new-yume');
    const legacyBoardDir = join(legacyDir, 'boards', 'board_ep01');
    const legacyMediaPath = join(legacyBoardDir, 'media', 'shot.jpg');
    await mkdir(join(legacyBoardDir, 'media'), { recursive: true });
    await writeFile(legacyMediaPath, Buffer.from([0xff, 0xd8, 0xff]));
    await writeFile(
      join(legacyBoardDir, 'board.json'),
      JSON.stringify({
        app: 'komacanvas',
        version: 1,
        id: 'board_ep01',
        name: '舊版企劃',
        updatedAt: 1000,
        nodes: [
          {
            id: 'm1',
            type: 'media',
            position: { x: 0, y: 0 },
            width: 300,
            height: 200,
            data: {
              kind: 'media',
              mediaType: 'image',
              filePath: legacyMediaPath,
              fileName: 'shot.jpg',
              caption: '',
              loop: true,
              muted: false,
              color: 'default'
            }
          }
        ],
        edges: []
      }),
      'utf8'
    );

    const store = new BoardStore(newDir);
    const migrated = await store.migrateFromLegacyDir(legacyDir);
    expect(migrated).toBe(true);

    const loaded = (await store.loadBoard('board_ep01'))!;
    expect(loaded.app).toBe('yumeframe');
    expect(loaded.name).toBe('舊版企劃');
    const migratedMediaPath = loaded.nodes[0].data.kind === 'media' ? loaded.nodes[0].data.filePath : '';
    expect(migratedMediaPath).toBe(join(newDir, 'boards', 'board_ep01', 'media', 'shot.jpg'));
    expect(existsSync(migratedMediaPath)).toBe(true);
    expect(existsSync(legacyMediaPath)).toBe(true);
  });
});
