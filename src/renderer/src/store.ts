import { create } from 'zustand';
import {
  MarkerType,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange
} from '@xyflow/react';
import { nanoid } from 'nanoid';
import { autoArrangeNodes, isInsideGroup, type ArrangeMode } from '@shared/layout';
import type {
  BoardFile,
  BoardSummary,
  CanvasEdge,
  CanvasNode,
  CardColor,
  CardData,
  ImportedMedia,
  MediaAttachment,
  ThemeName
} from '@shared/types';

export type KomaFlowNode = Node<CardData & Record<string, unknown>, CanvasNode['type']>;

export interface KomaEdgeData extends Record<string, unknown> {
  label?: string;
  color?: CardColor;
  dashed?: boolean;
}

export type KomaFlowEdge = Edge<KomaEdgeData, 'labeled'>;

interface Snapshot {
  nodes: KomaFlowNode[];
  edges: KomaFlowEdge[];
}

export interface LightboxState {
  mediaType: 'image' | 'video';
  filePath: string;
  title: string;
}

function toFlowNodes(list: CanvasNode[]): KomaFlowNode[] {
  return list.map((n) => ({
    id: n.id,
    type: n.type,
    position: { ...n.position },
    width: n.width,
    height: n.height,
    style: { width: n.width, height: n.height },
    zIndex: n.type === 'group' ? -10 : (n.zIndex ?? 1),
    data: { ...n.data } as CardData & Record<string, unknown>
  }));
}

function toFlowEdges(list: CanvasEdge[]): KomaFlowEdge[] {
  return list.map((e) => ({
    id: e.id,
    type: 'labeled',
    source: e.source,
    sourceHandle: e.sourceHandle || 'right',
    target: e.target,
    targetHandle: e.targetHandle || 'left',
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
    data: { label: e.label ?? '', color: e.color ?? 'default', dashed: e.dashed ?? false }
  }));
}

export function flowToCanvasNodes(nodes: KomaFlowNode[]): CanvasNode[] {
  return nodes.map((n) => {
    const w = n.measured?.width ?? n.width ?? (typeof n.style?.width === 'number' ? n.style.width : 280);
    const h = n.measured?.height ?? n.height ?? (typeof n.style?.height === 'number' ? n.style.height : 220);
    return {
      id: n.id,
      type: (n.type ?? n.data.kind) as CanvasNode['type'],
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      width: Math.round(w),
      height: Math.round(h),
      zIndex: n.type === 'group' ? -10 : 1,
      data: { ...n.data } as CardData
    };
  });
}

export function flowToCanvasEdges(edges: KomaFlowEdge[]): CanvasEdge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    sourceHandle: e.sourceHandle ?? 'right',
    target: e.target,
    targetHandle: e.targetHandle ?? 'left',
    label: e.data?.label || undefined,
    color: e.data?.color && e.data.color !== 'default' ? e.data.color : undefined,
    dashed: e.data?.dashed || undefined
  }));
}

function nextShotCode(nodes: KomaFlowNode[]): string {
  let max = 0;
  for (const n of nodes) {
    if (n.data.kind === 'shot') {
      const m = /(\d+)/.exec(n.data.code);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
  }
  return `S${String(max + 1).padStart(2, '0')}`;
}

export interface KomaState {
  ready: boolean;
  theme: ThemeName;
  boards: BoardSummary[];
  boardId: string;
  boardName: string;
  saveState: 'saved' | 'saving';

  nodes: KomaFlowNode[];
  edges: KomaFlowEdge[];
  past: Snapshot[];
  future: Snapshot[];

  focusNodeId: string | null;
  outlineOpen: boolean;
  lightbox: LightboxState | null;
  promptModalNodeId: string | null;
  marqueeSelecting: boolean;
  shiftHeld: boolean;
  toast: string | null;

  init(): Promise<void>;
  toggleTheme(): Promise<void>;
  switchBoard(id: string): Promise<void>;
  cycleBoard(delta: 1 | -1): Promise<void>;
  createBoard(name?: string): Promise<void>;
  renameBoard(name: string): Promise<void>;
  removeBoard(id: string): Promise<void>;
  exportObsidian(): Promise<void>;

  onNodesChange: OnNodesChange<KomaFlowNode>;
  onEdgesChange: OnEdgesChange<KomaFlowEdge>;
  onConnect(conn: Connection): void;
  setMarqueeSelecting(active: boolean): void;
  setShiftHeld(held: boolean): void;

  beginGroupDrag(groupId: string): void;
  updateGroupDrag(groupId: string, dx: number, dy: number): void;
  endGroupDrag(): void;

  pushHistory(): void;
  undo(): void;
  redo(): void;

  addTextCard(pos: { x: number; y: number }, initialBody?: string, autoFocus?: boolean): string;
  addShotCard(pos: { x: number; y: number }, media?: MediaAttachment): string;
  addGroupCard(pos: { x: number; y: number }): string;
  addMediaCards(items: ImportedMedia[], origin: { x: number; y: number }): void;

  updateNodeData(nodeId: string, patch: Record<string, unknown>): void;
  duplicateNode(nodeId: string): void;
  deleteNode(nodeId: string): void;
  updateEdgeData(edgeId: string, patch: Partial<KomaEdgeData>): void;
  deleteEdge(edgeId: string): void;

  arrangeBoard(targetGroupId?: string, mode?: ArrangeMode): void;
  clearFocusNode(): void;
  setOutlineOpen(open: boolean): void;
  openLightbox(lb: LightboxState | null): void;
  openPromptEditor(nodeId: string | null): void;
  showToast(msg: string): void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let draggedGroupChildren: { id: string; startX: number; startY: number }[] = [];
let draggedGroupOrigin: { x: number; y: number } | null = null;

async function persistNow(get: () => KomaState, set: (p: Partial<KomaState>) => void) {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const s = get();
  if (!s.boardId) return;
  const file: BoardFile = {
    app: 'yumeframe',
    version: 1,
    id: s.boardId,
    name: s.boardName,
    updatedAt: Date.now(),
    nodes: flowToCanvasNodes(s.nodes),
    edges: flowToCanvasEdges(s.edges)
  };
  await window.yume.boards.save(file);
  const boards = await window.yume.boards.list();
  set({ saveState: 'saved', boards });
}

function scheduleSave(get: () => KomaState, set: (p: Partial<KomaState>) => void) {
  set({ saveState: 'saving' });
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void persistNow(get, set);
  }, 350);
}

export const useKomaStore = create<KomaState>((set, get) => ({
  ready: false,
  theme: 'sakura',
  boards: [],
  boardId: '',
  boardName: '',
  saveState: 'saved',

  nodes: [],
  edges: [],
  past: [],
  future: [],

  focusNodeId: null,
  outlineOpen: false,
  lightbox: null,
  promptModalNodeId: null,
  marqueeSelecting: false,
  shiftHeld: false,
  toast: null,

  async init() {
    const [prefs, boards] = await Promise.all([window.yume.prefs.get(), window.yume.boards.list()]);
    document.documentElement.setAttribute('data-theme', prefs.theme);

    const targetId =
      (prefs.lastBoardId && boards.some((b) => b.id === prefs.lastBoardId) ? prefs.lastBoardId : boards[0]?.id) ?? '';
    let board = targetId ? await window.yume.boards.load(targetId) : null;
    if (!board) {
      board = await window.yume.boards.create('新分鏡畫布');
    }
    const refreshed = await window.yume.boards.list();

    set({
      ready: true,
      theme: prefs.theme,
      boards: refreshed,
      boardId: board.id,
      boardName: board.name,
      nodes: toFlowNodes(board.nodes),
      edges: toFlowEdges(board.edges),
      past: [],
      future: [],
      saveState: 'saved'
    });
  },

  async toggleTheme() {
    const next: ThemeName = get().theme === 'sakura' ? 'starlight' : 'sakura';
    document.documentElement.setAttribute('data-theme', next);
    set({ theme: next });
    await window.yume.prefs.set({ theme: next });
  },

  async switchBoard(id) {
    if (get().boardId === id) return;
    if (saveTimer) await persistNow(get, set);
    const board = await window.yume.boards.load(id);
    if (!board) return;
    await window.yume.prefs.set({ lastBoardId: board.id });
    set({
      boardId: board.id,
      boardName: board.name,
      nodes: toFlowNodes(board.nodes),
      edges: toFlowEdges(board.edges),
      past: [],
      future: [],
      promptModalNodeId: null,
      lightbox: null,
      saveState: 'saved'
    });
  },

  async cycleBoard(delta) {
    const { boards, boardId } = get();
    if (boards.length <= 1) return;
    const idx = boards.findIndex((b) => b.id === boardId);
    const nextIdx = idx < 0 ? 0 : (idx + delta + boards.length) % boards.length;
    const target = boards[nextIdx];
    if (!target || target.id === boardId) return;
    await get().switchBoard(target.id);
    get().showToast(`${target.name}（${nextIdx + 1}/${boards.length}）`);
  },

  async createBoard(name) {
    const board = await window.yume.boards.create(name);
    const boards = await window.yume.boards.list();
    await window.yume.prefs.set({ lastBoardId: board.id });
    set({
      boards,
      boardId: board.id,
      boardName: board.name,
      nodes: [],
      edges: [],
      past: [],
      future: [],
      saveState: 'saved'
    });
    get().showToast('已建立新畫布');
  },

  async renameBoard(name) {
    set({ boardName: name });
    const id = get().boardId;
    if (!id) return;
    const boards = await window.yume.boards.rename(id, name);
    set({ boards });
  },

  async removeBoard(id) {
    const boards = await window.yume.boards.remove(id);
    set({ boards });
    if (get().boardId === id && boards[0]) {
      await get().switchBoard(boards[0].id);
    }
    get().showToast('已刪除畫布');
  },

  async exportObsidian() {
    const s = get();
    const file: BoardFile = {
      app: 'yumeframe',
      version: 1,
      id: s.boardId,
      name: s.boardName,
      updatedAt: Date.now(),
      nodes: flowToCanvasNodes(s.nodes),
      edges: flowToCanvasEdges(s.edges)
    };
    const out = await window.yume.boards.exportObsidian(file);
    if (out) get().showToast('已匯出 Obsidian .canvas 檔');
  },

  pushHistory() {
    const { nodes, edges, past } = get();
    set({
      past: [...past.slice(-39), { nodes: structuredClone(nodes), edges: structuredClone(edges) }],
      future: []
    });
  },

  undo() {
    const { past, future, nodes, edges } = get();
    if (!past.length) return;
    const prev = past[past.length - 1];
    set({
      past: past.slice(0, -1),
      future: [{ nodes: structuredClone(nodes), edges: structuredClone(edges) }, ...future.slice(0, 39)],
      nodes: prev.nodes,
      edges: prev.edges
    });
    scheduleSave(get, set);
  },

  redo() {
    const { past, future, nodes, edges } = get();
    if (!future.length) return;
    const next = future[0];
    set({
      past: [...past.slice(-39), { nodes: structuredClone(nodes), edges: structuredClone(edges) }],
      future: future.slice(1),
      nodes: next.nodes,
      edges: next.edges
    });
    scheduleSave(get, set);
  },

  setMarqueeSelecting(active) {
    set({ marqueeSelecting: active });
  },

  setShiftHeld(held) {
    set({ shiftHeld: held });
  },

  onNodesChange(changes) {
    const hasRemove = changes.getByType('remove').length > 0;
    const posChanges = changes.getByType('position');
    const dimChanges = changes.getByType('dimensions');
    const selectChanges = changes.getByType('select');
    if (hasRemove) get().pushHistory();

    set((s) => {
      let nextNodes = changes.applyTo(s.nodes);

      // 按 Shift 框選或同時批次選取時，排除場次分組框（直接單點場次框仍可正常選取）
      if (selectChanges.length > 0) {
        const groupIds = new Set(s.nodes.filter((n) => n.type === 'group').map((n) => n.id));
        const selectsNonGroup = selectChanges.some((c) => c.selected && !groupIds.has(c.id));
        if (s.marqueeSelecting || s.shiftHeld || selectsNonGroup) {
          const blockedGroups = new Set(
            selectChanges.filter((c) => c.selected && groupIds.has(c.id)).map((c) => c.id)
          );
          if (blockedGroups.size > 0) {
            nextNodes = nextNodes.map((n) => (blockedGroups.has(n.id) ? { ...n, selected: false } : n));
          }
        }
      }

      // 同步更新 NodeResizer 變更後的寬高
      if (dimChanges.length) {
        nextNodes = nextNodes.map((n) => {
          const ch = dimChanges.find((d) => d.id === n.id && d.dimensions);
          if (!ch?.dimensions) return n;
          return {
            ...n,
            width: Math.round(ch.dimensions.width),
            height: Math.round(ch.dimensions.height),
            style: { ...n.style, width: Math.round(ch.dimensions.width), height: Math.round(ch.dimensions.height) }
          };
        });
      }
      return { nodes: nextNodes };
    });

    const settledPos = posChanges.some((p) => !p.dragging);
    const settledDim = dimChanges.some((d) => d.resizing === false);
    if (hasRemove || settledPos || settledDim) {
      scheduleSave(get, set);
    }
  },

  onEdgesChange(changes) {
    const hasRemove = changes.getByType('remove').length > 0;
    if (hasRemove) get().pushHistory();
    set((s) => ({ edges: changes.applyTo(s.edges) }));
    if (hasRemove) scheduleSave(get, set);
  },

  onConnect(conn) {
    if (!conn.source || !conn.target || conn.source === conn.target) return;
    get().pushHistory();
    const edge: KomaFlowEdge = {
      id: `e_${nanoid(7)}`,
      type: 'labeled',
      source: conn.source,
      sourceHandle: conn.sourceHandle ?? 'right',
      target: conn.target,
      targetHandle: conn.targetHandle ?? 'left',
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
      data: { label: '', color: 'default', dashed: false }
    };
    set((s) => ({ edges: [...s.edges, edge] }));
    scheduleSave(get, set);
  },

  beginGroupDrag(groupId) {
    const canvasNodes = flowToCanvasNodes(get().nodes);
    const group = canvasNodes.find((n) => n.id === groupId && n.type === 'group');
    if (!group) {
      draggedGroupChildren = [];
      draggedGroupOrigin = null;
      return;
    }
    draggedGroupOrigin = { x: group.position.x, y: group.position.y };
    draggedGroupChildren = canvasNodes
      .filter((c) => isInsideGroup(c, group))
      .map((c) => ({ id: c.id, startX: c.position.x, startY: c.position.y }));
  },

  updateGroupDrag(groupId, x, y) {
    if (!draggedGroupOrigin || !draggedGroupChildren.length) return;
    const dx = x - draggedGroupOrigin.x;
    const dy = y - draggedGroupOrigin.y;
    const childMap = new Map(draggedGroupChildren.map((c) => [c.id, c]));
    set((s) => ({
      nodes: s.nodes.map((n) => {
        if (n.id === groupId) return n;
        const c = childMap.get(n.id);
        if (!c) return n;
        return { ...n, position: { x: c.startX + dx, y: c.startY + dy } };
      })
    }));
  },

  endGroupDrag() {
    const had = draggedGroupChildren.length > 0;
    draggedGroupChildren = [];
    draggedGroupOrigin = null;
    if (had) scheduleSave(get, set);
  },

  addTextCard(pos, initialBody = '', autoFocus = true) {
    get().pushHistory();
    const id = `txt_${nanoid(6)}`;
    const node: KomaFlowNode = {
      id,
      type: 'text',
      position: { x: Math.round(pos.x), y: Math.round(pos.y) },
      width: 280,
      height: 220,
      style: { width: 280, height: 220 },
      selected: true,
      zIndex: 1,
      data: {
        kind: 'text',
        title: '',
        body: initialBody,
        color: 'default'
      }
    };
    set((s) => ({
      nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), node],
      focusNodeId: autoFocus ? id : null
    }));
    scheduleSave(get, set);
    return id;
  },

  addShotCard(pos, media) {
    get().pushHistory();
    const id = `shot_${nanoid(6)}`;
    const code = nextShotCode(get().nodes);
    const node: KomaFlowNode = {
      id,
      type: 'shot',
      position: { x: Math.round(pos.x), y: Math.round(pos.y) },
      width: 320,
      height: 370,
      style: { width: 320, height: 370 },
      selected: true,
      zIndex: 1,
      data: {
        kind: 'shot',
        code,
        title: '',
        status: media ? 'generated' : 'idea',
        duration: '5s',
        script: '',
        prompt: '',
        showPrompt: true,
        media,
        color: 'sakura'
      }
    };
    set((s) => ({
      nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), node]
    }));
    scheduleSave(get, set);
    return id;
  },

  addGroupCard(pos) {
    get().pushHistory();
    const id = `grp_${nanoid(6)}`;
    const count = get().nodes.filter((n) => n.type === 'group').length + 1;
    const node: KomaFlowNode = {
      id,
      type: 'group',
      position: { x: Math.round(pos.x), y: Math.round(pos.y) },
      width: 720,
      height: 440,
      style: { width: 720, height: 440 },
      selected: true,
      zIndex: -10,
      data: {
        kind: 'group',
        title: `第 ${count} 幕・場景標題`,
        subtitle: '',
        color: 'sakura'
      }
    };
    set((s) => ({
      nodes: [node, ...s.nodes.map((n) => ({ ...n, selected: false }))]
    }));
    scheduleSave(get, set);
    return id;
  },

  addMediaCards(items, origin) {
    if (!items.length) return;
    get().pushHistory();
    const created: KomaFlowNode[] = items.map((item, idx) => {
      const w = 340;
      const h = item.mediaType === 'video' ? 248 : 260;
      return {
        id: `med_${nanoid(6)}`,
        type: 'media',
        position: { x: Math.round(origin.x + idx * (w + 28)), y: Math.round(origin.y) },
        width: w,
        height: h,
        style: { width: w, height: h },
        selected: idx === items.length - 1,
        zIndex: 1,
        data: {
          kind: 'media',
          mediaType: item.mediaType,
          filePath: item.filePath,
          fileName: item.fileName,
          caption: '',
          loop: true,
          muted: false,
          color: 'default'
        }
      };
    });
    set((s) => ({
      nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), ...created]
    }));
    scheduleSave(get, set);
  },

  updateNodeData(nodeId, patch) {
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n))
    }));
    scheduleSave(get, set);
  },

  duplicateNode(nodeId) {
    const src = get().nodes.find((n) => n.id === nodeId);
    if (!src) return;
    get().pushHistory();
    const copy = structuredClone(src);
    copy.id = `${src.type}_${nanoid(6)}`;
    copy.position = { x: src.position.x + 36, y: src.position.y + 36 };
    copy.selected = true;
    if (copy.data.kind === 'shot') {
      copy.data.code = nextShotCode(get().nodes);
    }
    set((s) => ({
      nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), copy]
    }));
    scheduleSave(get, set);
  },

  deleteNode(nodeId) {
    get().pushHistory();
    set((s) => ({
      nodes: s.nodes.filter((n) => n.id !== nodeId),
      edges: s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId)
    }));
    scheduleSave(get, set);
  },

  updateEdgeData(edgeId, patch) {
    set((s) => ({
      edges: s.edges.map((e) => (e.id === edgeId ? { ...e, data: { ...e.data, ...patch } } : e))
    }));
    scheduleSave(get, set);
  },

  deleteEdge(edgeId) {
    get().pushHistory();
    set((s) => ({ edges: s.edges.filter((e) => e.id !== edgeId) }));
    scheduleSave(get, set);
  },

  arrangeBoard(targetGroupId, mode = 'flow') {
    get().pushHistory();
    const canvasNodes = flowToCanvasNodes(get().nodes);
    const canvasEdges = flowToCanvasEdges(get().edges);
    const arranged = autoArrangeNodes(canvasNodes, canvasEdges, targetGroupId, mode);
    set({ nodes: toFlowNodes(arranged) });
    scheduleSave(get, set);
    const msg =
      mode === 'horizontal'
        ? '已橫向排整此場次卡片'
        : targetGroupId
          ? '已整理此場次卡片'
          : '已依邏輯順序排整全畫布';
    get().showToast(msg);
  },

  clearFocusNode() {
    set({ focusNodeId: null });
  },

  setOutlineOpen(open) {
    set({ outlineOpen: open });
  },

  openLightbox(lb) {
    set({ lightbox: lb });
  },

  openPromptEditor(nodeId) {
    set({ promptModalNodeId: nodeId });
  },

  showToast(msg) {
    set({ toast: msg });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 2200);
  }
}));
