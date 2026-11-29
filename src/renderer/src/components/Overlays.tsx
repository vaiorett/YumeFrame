import { useEffect, useMemo, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { computeOutline } from '@shared/layout';
import { SHOT_STATUS_META, type ShotCardData, type ShotStatus } from '@shared/types';
import { flowToCanvasEdges, flowToCanvasNodes, useKomaStore } from '../store';
import {
  BrandLogo,
  IconArrange,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconExport,
  IconFit,
  IconFolder,
  IconGroup,
  IconMedia,
  IconMoon,
  IconOutline,
  IconPlus,
  IconRedo,
  IconShot,
  IconSun,
  IconText,
  IconTrash,
  IconUndo
} from './Icons';

export function TopFloatingHud() {
  const boards = useKomaStore((s) => s.boards);
  const boardId = useKomaStore((s) => s.boardId);
  const boardName = useKomaStore((s) => s.boardName);
  const saveState = useKomaStore((s) => s.saveState);
  const theme = useKomaStore((s) => s.theme);
  const outlineOpen = useKomaStore((s) => s.outlineOpen);

  const renameBoard = useKomaStore((s) => s.renameBoard);
  const switchBoard = useKomaStore((s) => s.switchBoard);
  const cycleBoard = useKomaStore((s) => s.cycleBoard);
  const createBoard = useKomaStore((s) => s.createBoard);
  const removeBoard = useKomaStore((s) => s.removeBoard);
  const exportObsidian = useKomaStore((s) => s.exportObsidian);
  const toggleTheme = useKomaStore((s) => s.toggleTheme);
  const setOutlineOpen = useKomaStore((s) => s.setOutlineOpen);
  const arrangeBoard = useKomaStore((s) => s.arrangeBoard);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const lastWheelAt = useRef(0);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  // 游標停在左上角畫布切換區時，滑動滑鼠滾輪可直接切換畫布（並阻擋畫布縮放）
  useEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastWheelAt.current < 160) return;
      lastWheelAt.current = now;
      const delta = (e.deltaY || e.deltaX) > 0 ? 1 : -1;
      void cycleBoard(delta);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [cycleBoard]);

  const currentBoardIdx = boards.findIndex((b) => b.id === boardId);

  return (
    <>
      <div className="hud-top-left" ref={menuRef}>
        <div
          ref={pillRef}
          className="glass-pill brand-pill"
          title="滾動滑鼠滾輪可直接切換上／下一張畫布"
        >
          <BrandLogo size={22} />
          <input
            className="board-name-input"
            value={boardName}
            aria-label="畫布名稱"
            onChange={(e) => void renameBoard(e.target.value)}
          />
          {boards.length > 1 && currentBoardIdx >= 0 && (
            <span className="board-index-pill" title="滑動滾輪切換畫布">
              {currentBoardIdx + 1}/{boards.length}
            </span>
          )}
          <button
            type="button"
            className="hud-icon-btn"
            title="展開畫布清單（或直接滾動滑鼠滾輪切換）"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <IconChevronDown size={14} />
          </button>
          <span
            className={`save-dot ${saveState === 'saving' ? 'is-saving' : ''}`}
            title={saveState === 'saving' ? '自動儲存中…' : '已自動儲存'}
          />
        </div>

        {menuOpen && (
          <div className="board-dropdown glass-card">
            <div className="dropdown-head">
              <span>所有畫布</span>
              <button
                type="button"
                className="mini-action-btn"
                onClick={() => {
                  setMenuOpen(false);
                  void createBoard();
                }}
              >
                <IconPlus size={13} />
                <span>新畫布</span>
              </button>
            </div>
            <div className="dropdown-list">
              {boards.map((b) => (
                <div
                  key={b.id}
                  className={`dropdown-item ${b.id === boardId ? 'is-active' : ''}`}
                  onClick={() => {
                    setMenuOpen(false);
                    if (b.id !== boardId) void switchBoard(b.id);
                  }}
                >
                  <div className="dropdown-item-meta">
                    <span className="dropdown-item-name">{b.name}</span>
                    <small>{b.nodeCount} 張卡片</small>
                  </div>
                  {boards.length > 1 && (
                    <button
                      type="button"
                      className="tb-icon-btn danger"
                      title="刪除此畫布"
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeBoard(b.id);
                      }}
                    >
                      <IconTrash size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="dropdown-foot">
              <button
                type="button"
                className="dropdown-foot-btn"
                onClick={() => {
                  setMenuOpen(false);
                  void exportObsidian();
                }}
              >
                <IconExport size={14} />
                <span>匯出為 Obsidian .canvas</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="hud-top-right">
        <div className="glass-pill">
          <button
            type="button"
            className={`hud-pill-btn ${outlineOpen ? 'is-active' : ''}`}
            onClick={() => setOutlineOpen(!outlineOpen)}
            title="展開 / 收合劇本與分鏡大綱"
          >
            <IconOutline size={14} />
            <span>大綱</span>
          </button>
          <button
            type="button"
            className="hud-pill-btn"
            onClick={() => arrangeBoard()}
            title="依場次與連線方向自動整齊排版"
          >
            <IconArrange size={14} />
            <span>排整</span>
          </button>
          <span className="hud-divider" />
          <button
            type="button"
            className="hud-pill-btn"
            onClick={() => void toggleTheme()}
            title={theme === 'sakura' ? '切換至星夜琉璃（深色）' : '切換至櫻霧輕透（亮色）'}
          >
            {theme === 'sakura' ? <IconMoon size={14} /> : <IconSun size={14} />}
            <span>{theme === 'sakura' ? '星夜' : '櫻霧'}</span>
          </button>
        </div>
      </div>
    </>
  );
}

export function BottomDock() {
  const boardId = useKomaStore((s) => s.boardId);
  const pastLen = useKomaStore((s) => s.past.length);
  const futureLen = useKomaStore((s) => s.future.length);
  const addTextCard = useKomaStore((s) => s.addTextCard);
  const addShotCard = useKomaStore((s) => s.addShotCard);
  const addGroupCard = useKomaStore((s) => s.addGroupCard);
  const addMediaCards = useKomaStore((s) => s.addMediaCards);
  const undo = useKomaStore((s) => s.undo);
  const redo = useKomaStore((s) => s.redo);

  const { screenToFlowPosition, fitView } = useReactFlow();

  const centerPos = () => {
    const pos = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    return { x: pos.x - 140, y: pos.y - 120 };
  };

  const onImportMedia = async () => {
    const items = await window.yume.media.pickFiles(boardId);
    if (items.length) addMediaCards(items, centerPos());
  };

  return (
    <div className="hud-bottom-dock">
      <div className="glass-pill dock-pill">
        <button type="button" className="dock-btn" onClick={() => addTextCard(centerPos())} title="新增劇本 / 文字卡（雙擊畫布空白處亦可）">
          <IconText size={15} />
          <span>文字</span>
        </button>
        <button type="button" className="dock-btn accent" onClick={() => addShotCard(centerPos())} title="新增分鏡鏡頭卡（含畫面槽 + 劇本 + 提示詞）">
          <IconShot size={15} />
          <span>鏡頭卡</span>
        </button>
        <button type="button" className="dock-btn" onClick={() => addGroupCard({ x: centerPos().x - 160, y: centerPos().y - 80 })} title="新增場次分組框">
          <IconGroup size={15} />
          <span>場次框</span>
        </button>
        <button type="button" className="dock-btn" onClick={() => void onImportMedia()} title="匯入影片或圖片（亦可直接拖進畫布）">
          <IconMedia size={15} />
          <span>畫面</span>
        </button>

        <span className="hud-divider" />

        <button type="button" className="hud-icon-btn" disabled={!pastLen} onClick={undo} title="復原 (Ctrl+Z)">
          <IconUndo size={15} />
        </button>
        <button type="button" className="hud-icon-btn" disabled={!futureLen} onClick={redo} title="重做 (Ctrl+Y)">
          <IconRedo size={15} />
        </button>
        <button type="button" className="hud-icon-btn" onClick={() => void fitView({ padding: 0.16, duration: 300 })} title="檢視整張畫布">
          <IconFit size={15} />
        </button>
      </div>
    </div>
  );
}

export function OutlineDrawer() {
  const open = useKomaStore((s) => s.outlineOpen);
  const setOpen = useKomaStore((s) => s.setOutlineOpen);
  const nodes = useKomaStore((s) => s.nodes);
  const edges = useKomaStore((s) => s.edges);
  const { fitView } = useReactFlow();

  const sections = useMemo(() => {
    if (!open) return [];
    return computeOutline(flowToCanvasNodes(nodes), flowToCanvasEdges(edges));
  }, [open, nodes, edges]);

  if (!open) return null;

  const shotCount = nodes.filter((n) => n.type === 'shot').length;
  const readyShots = nodes.filter(
    (n) => n.data.kind === 'shot' && (n.data.status === 'generated' || n.data.status === 'final' || Boolean(n.data.media))
  ).length;

  const jumpTo = (id: string) => {
    void fitView({ nodes: [{ id }], padding: 0.55, duration: 320, maxZoom: 1.15 });
  };

  return (
    <aside className="outline-drawer glass-card">
      <div className="outline-head">
        <div>
          <h3>劇本與分鏡大綱</h3>
          <small>
            {shotCount > 0 ? `鏡頭進度 ${readyShots} / ${shotCount}` : `共 ${nodes.length} 張卡片`}
          </small>
        </div>
        <button type="button" className="hud-icon-btn" onClick={() => setOpen(false)} title="收合大綱">
          <IconClose size={14} />
        </button>
      </div>

      <div className="outline-scroll">
        {sections.map((sec, idx) => (
          <div key={sec.groupId ?? `loose-${idx}`} className="outline-section">
            <div
              className={`outline-sec-title ${sec.groupId ? 'clickable' : ''}`}
              onClick={() => sec.groupId && jumpTo(sec.groupId)}
            >
              <span className={`sec-dot dot-${sec.color}`} />
              <span>{sec.title}</span>
              <small>{sec.items.length}</small>
            </div>
            {sec.items.length === 0 ? (
              <div className="outline-empty">此場次內尚未放入卡片</div>
            ) : (
              <ul className="outline-list">
                {sec.items.map((item) => (
                  <li key={item.id} onClick={() => jumpTo(item.id)}>
                    {item.kind === 'shot' && <span className="outline-code">{item.code}</span>}
                    {item.kind === 'text' && <span className="outline-tag">文</span>}
                    {item.kind === 'media' && <span className="outline-tag">畫</span>}
                    <span className="outline-item-title">{item.title}</span>
                    {item.status && (
                      <span className={`outline-status status-${item.status}`}>
                        {SHOT_STATUS_META[item.status as ShotStatus]?.label}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}

export function ContextMenu({
  pos,
  flowPos,
  onClose
}: {
  pos: { x: number; y: number } | null;
  flowPos: { x: number; y: number };
  onClose: () => void;
}) {
  const boardId = useKomaStore((s) => s.boardId);
  const addTextCard = useKomaStore((s) => s.addTextCard);
  const addShotCard = useKomaStore((s) => s.addShotCard);
  const addGroupCard = useKomaStore((s) => s.addGroupCard);
  const addMediaCards = useKomaStore((s) => s.addMediaCards);
  const arrangeBoard = useKomaStore((s) => s.arrangeBoard);
  const { fitView } = useReactFlow();

  if (!pos) return null;

  return (
    <div
      className="ctx-menu glass-card"
      style={{ left: Math.min(pos.x, window.innerWidth - 200), top: Math.min(pos.y, window.innerHeight - 240) }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => {
          addTextCard(flowPos);
          onClose();
        }}
      >
        <IconText size={14} />
        <span>新增文字卡</span>
      </button>
      <button
        type="button"
        onClick={() => {
          addShotCard(flowPos);
          onClose();
        }}
      >
        <IconShot size={14} />
        <span>新增分鏡鏡頭卡</span>
      </button>
      <button
        type="button"
        onClick={() => {
          addGroupCard(flowPos);
          onClose();
        }}
      >
        <IconGroup size={14} />
        <span>新增場次分組框</span>
      </button>
      <button
        type="button"
        onClick={async () => {
          onClose();
          const items = await window.yume.media.pickFiles(boardId);
          if (items.length) addMediaCards(items, flowPos);
        }}
      >
        <IconMedia size={14} />
        <span>匯入影片或圖片…</span>
      </button>
      <div className="ctx-sep" />
      <button
        type="button"
        onClick={() => {
          arrangeBoard();
          onClose();
        }}
      >
        <IconArrange size={14} />
        <span>自動排整分鏡</span>
      </button>
      <button
        type="button"
        onClick={() => {
          void fitView({ padding: 0.16, duration: 280 });
          onClose();
        }}
      >
        <IconFit size={14} />
        <span>檢視全部</span>
      </button>
    </div>
  );
}

export function MediaLightbox() {
  const lb = useKomaStore((s) => s.lightbox);
  const openLightbox = useKomaStore((s) => s.openLightbox);

  useEffect(() => {
    if (!lb) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lb, openLightbox]);

  if (!lb) return null;

  return (
    <div className="lightbox-backdrop" onClick={() => openLightbox(null)}>
      <div className="lightbox-box" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-head">
          <span>{lb.title}</span>
          <div className="lightbox-actions">
            <button
              type="button"
              className="mini-action-btn"
              onClick={() => void window.yume.media.reveal(lb.filePath)}
            >
              <IconFolder size={13} />
              <span>開啟檔案位置</span>
            </button>
            <button type="button" className="hud-icon-btn" onClick={() => openLightbox(null)}>
              <IconClose size={16} />
            </button>
          </div>
        </div>
        <div className="lightbox-media">
          {lb.mediaType === 'video' ? (
            <video src={window.yume.mediaUrl(lb.filePath)} controls autoPlay loop />
          ) : (
            <img src={window.yume.mediaUrl(lb.filePath)} alt={lb.title} />
          )}
        </div>
      </div>
    </div>
  );
}

export function PromptEditorModal() {
  const nodeId = useKomaStore((s) => s.promptModalNodeId);
  const openPromptEditor = useKomaStore((s) => s.openPromptEditor);
  const updateNodeData = useKomaStore((s) => s.updateNodeData);
  const showToast = useKomaStore((s) => s.showToast);
  const node = useKomaStore((s) => (s.promptModalNodeId ? s.nodes.find((n) => n.id === s.promptModalNodeId) : undefined));
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!nodeId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openPromptEditor(null);
    };
    window.addEventListener('keydown', onKey);
    const t = setTimeout(() => {
      const el = areaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 20);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [nodeId, openPromptEditor]);

  if (!nodeId || !node || node.data.kind !== 'shot') return null;

  const d = node.data as ShotCardData;
  const copyPrompt = () => {
    if (!d.prompt.trim()) return;
    void window.yume.copyText(d.prompt).then(() => showToast('已複製完整 Prompt'));
  };

  return (
    <div className="prompt-modal-backdrop" onClick={() => openPromptEditor(null)}>
      <div className="prompt-modal-box glass-card" onClick={(e) => e.stopPropagation()}>
        <div className="prompt-modal-head">
          <div className="prompt-modal-title-group">
            <span className="shot-code">{d.code || 'SHOT'}</span>
            <h3>{d.title || '鏡頭 Prompt 檢視與編輯'}</h3>
            <span className="prompt-char-count">{d.prompt.length} 字</span>
          </div>
          <div className="prompt-modal-actions">
            <button type="button" className="dock-btn accent" onClick={copyPrompt}>
              <IconCopy size={14} />
              <span>複製 Prompt</span>
            </button>
            <button type="button" className="hud-icon-btn" title="關閉 (Esc)" onClick={() => openPromptEditor(null)}>
              <IconClose size={16} />
            </button>
          </div>
        </div>

        {d.script.trim() && (
          <div className="prompt-modal-script-ref">
            <span className="prompt-ref-label">對應劇本</span>
            <p>{d.script}</p>
          </div>
        )}

        <div className="prompt-modal-body">
          <textarea
            ref={areaRef}
            className="prompt-modal-textarea"
            value={d.prompt}
            placeholder="輸入或檢視完整生成提示詞（支援自動即時儲存，按 Esc 或點擊外部關閉）…"
            onChange={(e) => updateNodeData(nodeId, { prompt: e.target.value })}
          />
        </div>

        <div className="prompt-modal-foot">
          <span className="prompt-foot-hint">內容會即時同步至鏡頭卡並自動存檔（按 Esc 關閉）</span>
          <button type="button" className="mini-action-btn" onClick={() => openPromptEditor(null)}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastBanner() {
  const toast = useKomaStore((s) => s.toast);
  if (!toast) return null;
  return <div className="koma-toast glass-pill">{toast}</div>;
}
