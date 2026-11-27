export type ThemeName = 'sakura' | 'starlight';

export type CardColor = 'default' | 'sakura' | 'lilac' | 'sky' | 'mint' | 'amber';

export type ShotStatus = 'idea' | 'pending' | 'generated' | 'final';

export interface MediaAttachment {
  mediaType: 'image' | 'video';
  filePath: string;
  fileName: string;
}

export interface TextCardData {
  kind: 'text';
  title: string;
  body: string;
  color: CardColor;
}

export interface ShotCardData {
  kind: 'shot';
  code: string;
  title: string;
  status: ShotStatus;
  duration: string;
  script: string;
  prompt: string;
  showPrompt: boolean;
  media?: MediaAttachment;
  color: CardColor;
}

export interface MediaCardData {
  kind: 'media';
  mediaType: 'image' | 'video';
  filePath: string;
  fileName: string;
  caption: string;
  loop: boolean;
  muted: boolean;
  color: CardColor;
}

export interface GroupCardData {
  kind: 'group';
  title: string;
  subtitle: string;
  color: CardColor;
}

export type CardData = TextCardData | ShotCardData | MediaCardData | GroupCardData;

export type CardKind = CardData['kind'];

export interface CanvasNode {
  id: string;
  type: CardKind;
  position: { x: number; y: number };
  width: number;
  height: number;
  data: CardData;
  zIndex?: number;
}

export interface CanvasEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  label?: string;
  color?: CardColor;
  dashed?: boolean;
}

export interface BoardFile {
  app: 'yumeframe' | 'komacanvas';
  version: 1;
  id: string;
  name: string;
  updatedAt: number;
  viewport?: { x: number; y: number; zoom: number };
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface BoardSummary {
  id: string;
  name: string;
  updatedAt: number;
  nodeCount: number;
}

export interface AppPrefs {
  theme: ThemeName;
  lastBoardId?: string;
}

export interface ImportedMedia {
  mediaType: 'image' | 'video';
  filePath: string;
  fileName: string;
}

export interface CanvasApi {
  boards: {
    list(): Promise<BoardSummary[]>;
    load(id: string): Promise<BoardFile | null>;
    create(name?: string): Promise<BoardFile>;
    save(board: BoardFile): Promise<void>;
    rename(id: string, name: string): Promise<BoardSummary[]>;
    remove(id: string): Promise<BoardSummary[]>;
    exportObsidian(board: BoardFile): Promise<string | null>;
  };
  media: {
    importFile(boardId: string, srcPath: string): Promise<ImportedMedia | null>;
    importBuffer(boardId: string, bytes: Uint8Array, ext: string): Promise<ImportedMedia>;
    pickFiles(boardId: string): Promise<ImportedMedia[]>;
    reveal(filePath: string): Promise<void>;
  };
  prefs: {
    get(): Promise<AppPrefs>;
    set(patch: Partial<AppPrefs>): Promise<AppPrefs>;
  };
  copyText(text: string): Promise<void>;
  mediaUrl(filePath: string): string;
  pathForFile(file: File): string;
}

export const CARD_COLORS: { id: CardColor; label: string; dot: string }[] = [
  { id: 'default', label: '預設', dot: '#94a3b8' },
  { id: 'sakura', label: '櫻粉', dot: '#ec4899' },
  { id: 'lilac', label: '星紫', dot: '#8b5cf6' },
  { id: 'sky', label: '天青', dot: '#0ea5e9' },
  { id: 'mint', label: '薄荷', dot: '#10b981' },
  { id: 'amber', label: '琥珀', dot: '#f59e0b' }
];

export const SHOT_STATUS_META: Record<ShotStatus, { label: string; next: ShotStatus }> = {
  idea: { label: '構想', next: 'pending' },
  pending: { label: '待生成', next: 'generated' },
  generated: { label: '已生成', next: 'final' },
  final: { label: '定稿', next: 'idea' }
};

export const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']);
export const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);

export function detectMediaType(filePath: string): 'image' | 'video' | null {
  const dot = filePath.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = filePath.slice(dot).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (IMAGE_EXTS.has(ext)) return 'image';
  return null;
}
