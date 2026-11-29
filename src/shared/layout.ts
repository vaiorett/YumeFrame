import type { BoardFile, CanvasEdge, CanvasNode } from './types';

export interface OutlineItem {
  id: string;
  kind: CanvasNode['type'];
  code?: string;
  title: string;
  subtitle?: string;
  status?: string;
  hasMedia?: boolean;
}

export interface OutlineSection {
  groupId: string | null;
  title: string;
  subtitle?: string;
  color: string;
  items: OutlineItem[];
}

export function isInsideGroup(card: CanvasNode, group: CanvasNode): boolean {
  if (card.id === group.id || card.type === 'group') return false;
  const cx = card.position.x + card.width / 2;
  const cy = card.position.y + card.height / 2;
  return (
    cx >= group.position.x &&
    cx <= group.position.x + group.width &&
    cy >= group.position.y &&
    cy <= group.position.y + group.height
  );
}

/** 計算同一批卡片依連線方向的拓撲層級（左→右） */
export function computeLayers(cards: CanvasNode[], edges: CanvasEdge[]): Map<string, number> {
  const ids = new Set(cards.map((c) => c.id));
  const indeg = new Map<string, number>();
  const next = new Map<string, string[]>();
  for (const c of cards) {
    indeg.set(c.id, 0);
    next.set(c.id, []);
  }
  for (const e of edges) {
    if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target) continue;
    next.get(e.source)!.push(e.target);
    indeg.set(e.target, (indeg.get(e.target) ?? 0) + 1);
  }

  const layer = new Map<string, number>();
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const queue = cards
    .filter((c) => (indeg.get(c.id) ?? 0) === 0)
    .sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y)
    .map((c) => c.id);

  for (const id of queue) layer.set(id, 0);

  while (queue.length) {
    const u = queue.shift()!;
    const lu = layer.get(u) ?? 0;
    for (const v of next.get(u) ?? []) {
      layer.set(v, Math.max(layer.get(v) ?? 0, lu + 1));
      const d = (indeg.get(v) ?? 1) - 1;
      indeg.set(v, d);
      if (d === 0) queue.push(v);
    }
  }

  // 若存在環路，未分配者依原本 X 位置給定層級
  for (const c of cards) {
    if (!layer.has(c.id)) {
      const ref = cardById.get(c.id)!;
      layer.set(c.id, Math.max(0, Math.round(ref.position.x / 360)));
    }
  }
  return layer;
}

function summarizeCard(n: CanvasNode): OutlineItem {
  if (n.data.kind === 'shot') {
    return {
      id: n.id,
      kind: 'shot',
      code: n.data.code || 'S',
      title: n.data.title || n.data.script.split('\n')[0]?.slice(0, 26) || '未命名鏡頭',
      subtitle: n.data.duration || undefined,
      status: n.data.status,
      hasMedia: Boolean(n.data.media)
    };
  }
  if (n.data.kind === 'text') {
    const firstLine = n.data.body.trim().split('\n')[0]?.slice(0, 28) ?? '';
    return {
      id: n.id,
      kind: 'text',
      title: n.data.title || firstLine || '空白文字卡',
      subtitle: n.data.title && firstLine ? firstLine : undefined
    };
  }
  if (n.data.kind === 'media') {
    return {
      id: n.id,
      kind: 'media',
      title: n.data.caption || n.data.fileName || (n.data.mediaType === 'video' ? '影片畫面' : '圖片畫面'),
      subtitle: n.data.mediaType === 'video' ? '影片' : '圖片',
      hasMedia: true
    };
  }
  return { id: n.id, kind: 'group', title: n.data.title || '場次分組' };
}

/** 依場次分組 + 邏輯流順序產生大綱清單 */
export function computeOutline(nodes: CanvasNode[], edges: CanvasEdge[]): OutlineSection[] {
  const groups = nodes
    .filter((n) => n.type === 'group')
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  const cards = nodes.filter((n) => n.type !== 'group');
  const assigned = new Set<string>();
  const sections: OutlineSection[] = [];

  const sortCards = (list: CanvasNode[]) => {
    const layers = computeLayers(list, edges);
    return [...list].sort((a, b) => {
      const la = layers.get(a.id) ?? 0;
      const lb = layers.get(b.id) ?? 0;
      if (la !== lb) return la - lb;
      if (a.data.kind === 'shot' && b.data.kind === 'shot' && a.data.code !== b.data.code) {
        return a.data.code.localeCompare(b.data.code, undefined, { numeric: true });
      }
      return a.position.y - b.position.y || a.position.x - b.position.x;
    });
  };

  for (const g of groups) {
    const inside = cards.filter((c) => !assigned.has(c.id) && isInsideGroup(c, g));
    inside.forEach((c) => assigned.add(c.id));
    sections.push({
      groupId: g.id,
      title: g.data.kind === 'group' ? g.data.title || '未命名場次' : '場次',
      subtitle: g.data.kind === 'group' ? g.data.subtitle : undefined,
      color: g.data.color,
      items: sortCards(inside).map(summarizeCard)
    });
  }

  const loose = cards.filter((c) => !assigned.has(c.id));
  if (loose.length > 0 || sections.length === 0) {
    sections.push({
      groupId: null,
      title: groups.length > 0 ? '未分組卡片' : '畫布內容',
      color: 'default',
      items: sortCards(loose).map(summarizeCard)
    });
  }

  return sections;
}

export type ArrangeMode = 'flow' | 'horizontal';

function compareLogicalOrder(a: CanvasNode, b: CanvasNode, layers: Map<string, number>): number {
  const la = layers.get(a.id) ?? 0;
  const lb = layers.get(b.id) ?? 0;
  if (la !== lb) return la - lb;
  if (a.data.kind === 'shot' && b.data.kind === 'shot' && a.data.code !== b.data.code) {
    return a.data.code.localeCompare(b.data.code, undefined, { numeric: true });
  }
  return a.position.x - b.position.x || a.position.y - b.position.y;
}

/**
 * 依連線方向與場次分組自動整理卡片排版：
 * - mode = 'horizontal'：將卡片依邏輯順序（連線層級 → 鏡號 → 左到右）排成單一俐落橫列
 * - mode = 'flow'：有內部連線時依拓撲層級由左到右分欄；無連線時改為橫向網格排列，不再疊成超長縱欄
 * - 各場次依序由上而下排列，並自動貼齊分組框大小
 */
export function autoArrangeNodes(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  targetGroupId?: string,
  mode: ArrangeMode = 'flow'
): CanvasNode[] {
  const cloned = nodes.map((n) => ({ ...n, position: { ...n.position } }));
  const byId = new Map(cloned.map((n) => [n.id, n]));

  const arrangeHorizontal = (cluster: CanvasNode[], originX: number, originY: number): { width: number; height: number } => {
    if (!cluster.length) return { width: 420, height: 240 };
    const layers = computeLayers(cluster, edges);
    const ordered = [...cluster].sort((a, b) => compareLogicalOrder(a, b, layers));
    const gapX = 44;
    let cursorX = originX;
    let maxHeight = 0;

    for (const c of ordered) {
      c.position.x = Math.round(cursorX);
      c.position.y = Math.round(originY);
      cursorX += c.width + gapX;
      maxHeight = Math.max(maxHeight, c.height);
    }

    return {
      width: Math.max(320, cursorX - originX - gapX),
      height: Math.max(200, maxHeight)
    };
  };

  const arrangeCluster = (
    cluster: CanvasNode[],
    originX: number,
    originY: number,
    clusterMode: ArrangeMode
  ): { width: number; height: number } => {
    if (!cluster.length) return { width: 420, height: 240 };
    if (clusterMode === 'horizontal') {
      return arrangeHorizontal(cluster, originX, originY);
    }

    const ids = new Set(cluster.map((c) => c.id));
    const hasInternalEdges = edges.some((e) => ids.has(e.source) && ids.has(e.target) && e.source !== e.target);

    // 若場次內卡片彼此尚未連線，預設以橫向每列最多 4 張排列，避免全部堆成一縱欄
    if (!hasInternalEdges) {
      const ordered = [...cluster].sort((a, b) => {
        if (a.data.kind === 'shot' && b.data.kind === 'shot' && a.data.code !== b.data.code) {
          return a.data.code.localeCompare(b.data.code, undefined, { numeric: true });
        }
        return a.position.y - b.position.y || a.position.x - b.position.x;
      });
      const perRow = 4;
      const gapX = 44;
      const gapY = 36;
      let cursorY = originY;
      let maxRowW = 0;

      for (let i = 0; i < ordered.length; i += perRow) {
        const row = ordered.slice(i, i + perRow);
        let cursorX = originX;
        let rowH = 0;
        for (const c of row) {
          c.position.x = Math.round(cursorX);
          c.position.y = Math.round(cursorY);
          cursorX += c.width + gapX;
          rowH = Math.max(rowH, c.height);
        }
        maxRowW = Math.max(maxRowW, cursorX - originX - gapX);
        cursorY += rowH + gapY;
      }

      return {
        width: Math.max(320, maxRowW),
        height: Math.max(200, cursorY - originY - gapY)
      };
    }

    const layers = computeLayers(cluster, edges);
    const cols = new Map<number, CanvasNode[]>();
    for (const c of cluster) {
      const l = layers.get(c.id) ?? 0;
      const arr = cols.get(l) ?? [];
      arr.push(c);
      cols.set(l, arr);
    }

    const colKeys = [...cols.keys()].sort((a, b) => a - b);
    const gapX = 84;
    const gapY = 34;
    let cursorX = originX;
    let maxHeight = 0;

    for (const k of colKeys) {
      const col = cols.get(k)!.sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
      const colWidth = Math.max(...col.map((c) => c.width));
      let cursorY = originY;
      for (const c of col) {
        c.position.x = Math.round(cursorX);
        c.position.y = Math.round(cursorY);
        cursorY += c.height + gapY;
      }
      maxHeight = Math.max(maxHeight, cursorY - originY - gapY);
      cursorX += colWidth + gapX;
    }

    return {
      width: Math.max(320, cursorX - originX - gapX),
      height: Math.max(200, maxHeight)
    };
  };

  if (targetGroupId) {
    const group = byId.get(targetGroupId);
    if (!group || group.type !== 'group') return cloned;
    const inside = cloned.filter((c) => isInsideGroup(c, group));
    const padX = 36;
    const padTop = 70;
    const padBottom = 36;
    const size = arrangeCluster(inside, group.position.x + padX, group.position.y + padTop, mode);
    group.width = Math.round(size.width + padX * 2);
    group.height = Math.round(size.height + padTop + padBottom);
    return cloned;
  }

  const groups = cloned
    .filter((n) => n.type === 'group')
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
  const cards = cloned.filter((n) => n.type !== 'group');
  const assigned = new Set<string>();

  let cursorY = 80;
  const startX = 80;
  const groupGapY = 64;

  for (const g of groups) {
    const inside = cards.filter((c) => !assigned.has(c.id) && isInsideGroup(c, g));
    inside.forEach((c) => assigned.add(c.id));
    g.position.x = startX;
    g.position.y = Math.round(cursorY);
    const padX = 36;
    const padTop = 70;
    const padBottom = 36;
    const size = arrangeCluster(inside, g.position.x + padX, g.position.y + padTop, mode);
    g.width = Math.round(size.width + padX * 2);
    g.height = Math.round(size.height + padTop + padBottom);
    cursorY += g.height + groupGapY;
  }

  const loose = cards.filter((c) => !assigned.has(c.id));
  if (loose.length > 0) {
    arrangeCluster(loose, startX, cursorY, mode);
  }

  return cloned;
}

/** 轉換成相容 Obsidian Canvas 的 JSON 結構 */
export function boardToObsidianCanvas(board: BoardFile): string {
  const colorIdx: Record<string, string> = {
    sakura: '1',
    amber: '2',
    mint: '4',
    sky: '5',
    lilac: '6'
  };

  const nodes = board.nodes.map((n) => {
    const base: Record<string, unknown> = {
      id: n.id,
      x: Math.round(n.position.x),
      y: Math.round(n.position.y),
      width: Math.round(n.width),
      height: Math.round(n.height)
    };
    if (n.data.color !== 'default' && colorIdx[n.data.color]) {
      base.color = colorIdx[n.data.color];
    }
    if (n.data.kind === 'group') {
      return { ...base, type: 'group', label: n.data.title };
    }
    if (n.data.kind === 'media') {
      return { ...base, type: 'file', file: n.data.fileName };
    }
    if (n.data.kind === 'shot') {
      const text = [
        `### ${n.data.code} ${n.data.title}`.trim(),
        n.data.script,
        n.data.prompt ? `\n> Prompt: ${n.data.prompt}` : ''
      ]
        .filter(Boolean)
        .join('\n\n');
      return { ...base, type: 'text', text };
    }
    const text = n.data.title ? `### ${n.data.title}\n\n${n.data.body}` : n.data.body;
    return { ...base, type: 'text', text };
  });

  const side = (h: string) => (['top', 'right', 'bottom', 'left'].includes(h) ? h : 'right');
  const edges = board.edges.map((e) => ({
    id: e.id,
    fromNode: e.source,
    fromSide: side(e.sourceHandle),
    toNode: e.target,
    toSide: side(e.targetHandle),
    ...(e.label ? { label: e.label } : {})
  }));

  return JSON.stringify({ nodes, edges }, null, 2);
}

/** 首次啟動時的清爽示範畫布，展示劇本與鏡頭的邏輯對應 */
export function createStarterBoard(id: string): BoardFile {
  return {
    app: 'yumeframe',
    version: 1,
    id,
    name: '第一部企劃・夢映畫布',
    updatedAt: Date.now(),
    nodes: [
      {
        id: 'grp_act1',
        type: 'group',
        position: { x: 60, y: 60 },
        width: 1210,
        height: 525,
        zIndex: -10,
        data: {
          kind: 'group',
          title: '第一幕・雨夜初遇',
          subtitle: '可直接拖動場次框整組移動，或雙擊空白處新增文字卡',
          color: 'sakura'
        }
      },
      {
        id: 'txt_outline',
        type: 'text',
        position: { x: 96, y: 142 },
        width: 280,
        height: 398,
        data: {
          kind: 'text',
          title: '本幕劇本大綱',
          body: '傍晚的東京小巷下起細雨，霓虹倒映在積水中。\n\n少女撐著透明雨傘在十字路口回頭，遠方列車駛過高架橋，帶起一陣風與光影。\n\n操作提示：\n• 把生成的影片或圖片直接拖進畫布或右側鏡頭卡\n• 雙擊空白處隨時建立文字卡打字\n• 拖拉卡片四邊圓點建立邏輯連線',
          color: 'lilac'
        }
      },
      {
        id: 'shot_01',
        type: 'shot',
        position: { x: 468, y: 142 },
        width: 332,
        height: 398,
        data: {
          kind: 'shot',
          code: 'S01',
          title: '雨中霓虹空鏡',
          status: 'pending',
          duration: '5s',
          script: '緩慢推進的街景空鏡，細雨落在柏油路積水上泛起漣漪，遠處車站招牌透出淡粉與淡紫色光暈。',
          prompt: 'Anime cinematic wide shot, rainy Tokyo backstreet at twilight, soft pink and violet neon reflections on wet asphalt, gentle dolly in, Makoto Shinkai lighting',
          showPrompt: true,
          color: 'sakura'
        }
      },
      {
        id: 'shot_02',
        type: 'shot',
        position: { x: 896, y: 142 },
        width: 332,
        height: 398,
        data: {
          kind: 'shot',
          code: 'S02',
          title: '撐傘回眸特寫',
          status: 'idea',
          duration: '4s',
          script: '中近景。少女握著透明傘柄微微轉頭，髮絲隨列車經過的微風輕揚，背景失焦光斑流動。',
          prompt: 'Anime medium close-up, girl holding a clear vinyl umbrella turning toward camera, wind blowing hair softly, bokeh street lights in rain, 24fps cel-shaded aesthetic',
          showPrompt: true,
          color: 'sky'
        }
      }
    ],
    edges: [
      {
        id: 'edge_1',
        source: 'txt_outline',
        sourceHandle: 'right',
        target: 'shot_01',
        targetHandle: 'left',
        label: '拆鏡'
      },
      {
        id: 'edge_2',
        source: 'shot_01',
        sourceHandle: 'right',
        target: 'shot_02',
        targetHandle: 'left',
        label: '接續鏡頭'
      }
    ]
  };
}
