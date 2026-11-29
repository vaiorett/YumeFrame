import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type OnNodeDrag
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useKomaStore, type KomaFlowNode } from './store';
import { KOMA_NODE_TYPES } from './components/CanvasCards';
import { KOMA_EDGE_TYPES } from './components/LabeledEdge';
import {
  BottomDock,
  ContextMenu,
  MediaLightbox,
  OutlineDrawer,
  PromptEditorModal,
  ToastBanner,
  TopFloatingHud
} from './components/Overlays';

function InfiniteCanvas() {
  const boardId = useKomaStore((s) => s.boardId);
  const theme = useKomaStore((s) => s.theme);
  const nodes = useKomaStore((s) => s.nodes);
  const edges = useKomaStore((s) => s.edges);

  const onNodesChange = useKomaStore((s) => s.onNodesChange);
  const onEdgesChange = useKomaStore((s) => s.onEdgesChange);
  const onConnect = useKomaStore((s) => s.onConnect);
  const shiftHeld = useKomaStore((s) => s.shiftHeld);
  const setShiftHeld = useKomaStore((s) => s.setShiftHeld);
  const setMarqueeSelecting = useKomaStore((s) => s.setMarqueeSelecting);
  const beginGroupDrag = useKomaStore((s) => s.beginGroupDrag);
  const updateGroupDrag = useKomaStore((s) => s.updateGroupDrag);
  const endGroupDrag = useKomaStore((s) => s.endGroupDrag);
  const addTextCard = useKomaStore((s) => s.addTextCard);
  const addMediaCards = useKomaStore((s) => s.addMediaCards);
  const showToast = useKomaStore((s) => s.showToast);

  const { screenToFlowPosition, fitView } = useReactFlow();
  const [ctxMenu, setCtxMenu] = useState<{ screen: { x: number; y: number }; flow: { x: number; y: number } } | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const lastPaneClickRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const prevBoardIdRef = useRef<string>(boardId);

  // 切換畫布後平滑自動置中檢視
  useEffect(() => {
    if (!boardId || prevBoardIdRef.current === boardId) return;
    prevBoardIdRef.current = boardId;
    const raf = requestAnimationFrame(() => {
      void fitView({ padding: 0.16, duration: 220 });
    });
    return () => cancelAnimationFrame(raf);
  }, [boardId, fitView]);

  // 全域外部拖放遮罩生命週期保護：無論移出視窗、按 Esc 取消或放入鏡頭卡，皆立刻清除提示
  useEffect(() => {
    const clearDrop = () => setDropActive(false);

    const onWindowDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        setDropActive(true);
      }
    };

    const onWindowDragLeave = (e: DragEvent) => {
      if (
        !e.relatedTarget ||
        e.clientX <= 0 ||
        e.clientY <= 0 ||
        e.clientX >= window.innerWidth ||
        e.clientY >= window.innerHeight
      ) {
        setDropActive(false);
      }
    };

    window.addEventListener('dragover', onWindowDragOver, true);
    window.addEventListener('dragleave', onWindowDragLeave, true);
    window.addEventListener('drop', clearDrop, true);
    window.addEventListener('dragend', clearDrop, true);
    window.addEventListener('blur', clearDrop);
    window.addEventListener('pointermove', clearDrop);
    window.addEventListener('mousedown', clearDrop);
    return () => {
      window.removeEventListener('dragover', onWindowDragOver, true);
      window.removeEventListener('dragleave', onWindowDragLeave, true);
      window.removeEventListener('drop', clearDrop, true);
      window.removeEventListener('dragend', clearDrop, true);
      window.removeEventListener('blur', clearDrop);
      window.removeEventListener('pointermove', clearDrop);
      window.removeEventListener('mousedown', clearDrop);
    };
  }, []);

  // 鍵盤快捷鍵（復原 / 重做 / Shift 框選穿透場次框 / 貼上圖片或文字）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const inInput = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.isContentEditable;
      if (e.key === 'Shift' && !inInput) {
        setShiftHeld(true);
      }
      if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) useKomaStore.getState().redo();
        else useKomaStore.getState().undo();
      } else if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useKomaStore.getState().redo();
      } else if (e.key === 'Escape') {
        setCtxMenu(null);
        setDropActive(false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
    };

    const onWindowBlur = () => {
      setShiftHeld(false);
      setMarqueeSelecting(false);
    };

    const onPaste = async (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      const inInput = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.isContentEditable;
      if (inInput) return;

      const items = Array.from(e.clipboardData?.items ?? []);
      const imgItem = items.find((i) => i.type.startsWith('image/'));
      const pos = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
      const origin = { x: pos.x - 160, y: pos.y - 120 };

      if (imgItem) {
        e.preventDefault();
        const blob = imgItem.getAsFile();
        if (!blob) return;
        const buf = new Uint8Array(await blob.arrayBuffer());
        const ext = imgItem.type.split('/')[1] || 'png';
        const imported = await window.yume.media.importBuffer(useKomaStore.getState().boardId, buf, ext);
        useKomaStore.getState().addMediaCards([imported], origin);
        useKomaStore.getState().showToast('已貼上剪貼簿圖片');
        return;
      }

      const plain = e.clipboardData?.getData('text/plain')?.trim();
      if (plain) {
        e.preventDefault();
        useKomaStore.getState().addTextCard(origin, plain, false);
        useKomaStore.getState().showToast('已貼上為文字卡');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('paste', onPaste);
    };
  }, [screenToFlowPosition, setMarqueeSelecting, setShiftHeld]);

  // 雙擊畫布空白處立即建立文字卡並進入打字狀態（Obsidian Canvas 體驗）
  const onPaneClick = useCallback(
    (e: React.MouseEvent) => {
      setCtxMenu(null);
      const now = Date.now();
      const prev = lastPaneClickRef.current;
      const dist = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      if (now - prev.time < 340 && dist < 14) {
        const flowPos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        addTextCard({ x: flowPos.x - 140, y: flowPos.y - 40 }, '', true);
        lastPaneClickRef.current = { time: 0, x: 0, y: 0 };
      } else {
        lastPaneClickRef.current = { time: now, x: e.clientX, y: e.clientY };
      }
    },
    [screenToFlowPosition, addTextCard]
  );

  const onPaneContextMenu = useCallback(
    (e: MouseEvent | React.MouseEvent) => {
      e.preventDefault();
      const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      setCtxMenu({ screen: { x: e.clientX, y: e.clientY }, flow });
    },
    [screenToFlowPosition]
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setDropActive(true);
    }
  }, []);

  const onDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      setDropActive(false);
      const files = Array.from(e.dataTransfer.files ?? []);
      if (!files.length) return;
      const flowPos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const imported = [];
      for (const file of files) {
        const path = window.yume.pathForFile(file);
        if (!path) continue;
        const res = await window.yume.media.importFile(boardId, path);
        if (res) imported.push(res);
      }
      if (imported.length) {
        addMediaCards(imported, { x: flowPos.x - 170, y: flowPos.y - 110 });
      } else {
        showToast('請拖入圖片或影片檔（mp4 / mov / webm / png / jpg / webp）');
      }
    },
    [boardId, screenToFlowPosition, addMediaCards, showToast]
  );

  const onNodeDragStart: OnNodeDrag<KomaFlowNode> = useCallback(
    (_e, node) => {
      if (node.type === 'group') beginGroupDrag(node.id);
    },
    [beginGroupDrag]
  );

  const onNodeDrag: OnNodeDrag<KomaFlowNode> = useCallback(
    (_e, node) => {
      if (node.type === 'group') updateGroupDrag(node.id, node.position.x, node.position.y);
    },
    [updateGroupDrag]
  );

  const onNodeDragStop: OnNodeDrag<KomaFlowNode> = useCallback(
    (_e, node) => {
      if (node.type === 'group') endGroupDrag();
    },
    [endGroupDrag]
  );

  return (
    <div
      className={`canvas-root ${dropActive ? 'is-drop-active' : ''} ${shiftHeld ? 'is-shift-held' : ''}`}
      onDragOver={onDragOver}
      onDrop={(e) => void onDrop(e)}
      onMouseDown={() => ctxMenu && setCtxMenu(null)}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={KOMA_NODE_TYPES}
        edgeTypes={KOMA_EDGE_TYPES}
        connectionMode={ConnectionMode.Loose}
        selectionMode={SelectionMode.Partial}
        panOnDrag
        zoomOnDoubleClick={false}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onPaneClick={onPaneClick}
        onPaneContextMenu={onPaneContextMenu}
        onSelectionStart={() => setMarqueeSelecting(true)}
        onSelectionEnd={() => requestAnimationFrame(() => setMarqueeSelecting(false))}
        onNodeDragStart={onNodeDragStart}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        forceColorMode={theme === 'sakura' ? 'light' : 'dark'}
        minZoom={0.18}
        maxZoom={2.4}
        deleteKeyCode={['Delete', 'Backspace']}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.3}
          color={theme === 'sakura' ? '#e7bfd4' : '#383059'}
        />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(n) => (n.type === 'group' ? 'transparent' : theme === 'sakura' ? '#f472b6' : '#a78bfa')}
          nodeStrokeColor={theme === 'sakura' ? '#ec4899' : '#c4b5fd'}
          maskColor={theme === 'sakura' ? 'rgba(253, 247, 250, 0.72)' : 'rgba(21, 19, 34, 0.72)'}
        />
      </ReactFlow>

      {dropActive && (
        <div className="drop-scrim">
          <div className="drop-scrim-pill">放開滑鼠，將影片或圖片直接放入畫布</div>
        </div>
      )}

      <TopFloatingHud />
      <BottomDock />
      <OutlineDrawer />
      <ContextMenu pos={ctxMenu?.screen ?? null} flowPos={ctxMenu?.flow ?? { x: 0, y: 0 }} onClose={() => setCtxMenu(null)} />
      <MediaLightbox />
      <PromptEditorModal />
      <ToastBanner />
    </div>
  );
}

export function App() {
  const ready = useKomaStore((s) => s.ready);
  const init = useKomaStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  if (!ready) {
    return <div className="koma-boot">載入畫布中…</div>;
  }

  return (
    <ReactFlowProvider>
      <InfiniteCanvas />
    </ReactFlowProvider>
  );
}
