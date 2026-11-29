import { memo, useEffect, useRef, useState } from 'react';
import { Handle, NodeResizer, NodeToolbar, Position, type NodeProps } from '@xyflow/react';
import {
  CARD_COLORS,
  SHOT_STATUS_META,
  type CardColor,
  type GroupCardData,
  type MediaCardData,
  type ShotCardData,
  type TextCardData
} from '@shared/types';
import { useKomaStore, type KomaFlowNode } from '../store';
import {
  IconArrange,
  IconCopy,
  IconDuplicate,
  IconExpand,
  IconFolder,
  IconMedia,
  IconPause,
  IconPlay,
  IconPrompt,
  IconRepeat,
  IconRow,
  IconTrash,
  IconVolume,
  IconVolumeOff
} from './Icons';

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * 可整片拖移卡片的影片播放器：
 * - 畫面任意區域按住拖動 → 直接移動卡片位置（不設 nodrag）
 * - 畫面輕點（未拖移）→ 切換播放 / 暫停
 * - 畫面雙擊 → 全螢幕燈箱檢視
 * - 僅最下方極簡進度控制條加上 nodrag，方便精準拉動時間軸
 */
function DraggableVideo({
  src,
  loop,
  muted,
  onToggleMuted,
  onOpenLightbox
}: {
  src: string;
  loop?: boolean;
  muted?: boolean;
  onToggleMuted?: () => void;
  onOpenLightbox: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const downPos = useRef<{ x: number; y: number } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [localMuted, setLocalMuted] = useState(Boolean(muted));

  const isMuted = muted ?? localMuted;

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };

  return (
    <div
      className="drag-video-wrap"
      onPointerDown={(e) => {
        downPos.current = { x: e.clientX, y: e.clientY };
      }}
      onClick={(e) => {
        const start = downPos.current;
        downPos.current = null;
        if (!start) return;
        // 只有原地輕點才切換播放，按住拖移卡片不誤觸
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) {
          togglePlay();
        }
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onOpenLightbox();
      }}
    >
      <video
        ref={videoRef}
        src={src}
        loop={loop ?? true}
        muted={isMuted}
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
      />

      {!playing && (
        <div className="video-center-badge" aria-hidden="true">
          <IconPlay size={18} />
        </div>
      )}

      <div
        className="video-ctrl-bar nodrag"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="vctrl-btn" title={playing ? '暫停' : '播放'} onClick={togglePlay}>
          {playing ? <IconPause size={13} /> : <IconPlay size={13} />}
        </button>
        <input
          type="range"
          className="vctrl-range"
          min={0}
          max={duration || 1}
          step={0.05}
          value={Math.min(current, duration || 1)}
          onChange={(e) => {
            const t = Number(e.target.value);
            if (videoRef.current) videoRef.current.currentTime = t;
            setCurrent(t);
          }}
        />
        <span className="vctrl-time">
          {formatSec(current)}/{formatSec(duration)}
        </span>
        <button
          type="button"
          className="vctrl-btn"
          title={isMuted ? '取消靜音' : '靜音'}
          onClick={() => {
            if (onToggleMuted) onToggleMuted();
            else setLocalMuted((m) => !m);
          }}
        >
          {isMuted ? <IconVolumeOff size={13} /> : <IconVolume size={13} />}
        </button>
      </div>
    </div>
  );
}

function FourHandles() {
  return (
    <>
      <Handle id="top" type="source" position={Position.Top} className="koma-handle" />
      <Handle id="right" type="source" position={Position.Right} className="koma-handle" />
      <Handle id="bottom" type="source" position={Position.Bottom} className="koma-handle" />
      <Handle id="left" type="source" position={Position.Left} className="koma-handle" />
    </>
  );
}

function CardToolbar({
  id,
  selected,
  color,
  extra
}: {
  id: string;
  selected?: boolean;
  color: CardColor;
  extra?: React.ReactNode;
}) {
  const updateNodeData = useKomaStore((s) => s.updateNodeData);
  const duplicateNode = useKomaStore((s) => s.duplicateNode);
  const deleteNode = useKomaStore((s) => s.deleteNode);

  return (
    <NodeToolbar isVisible={selected} position={Position.Top} offset={10} className="koma-node-toolbar">
      <div className="color-dots">
        {CARD_COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`color-dot ${color === c.id ? 'active' : ''}`}
            style={{ background: c.dot }}
            title={c.label}
            onClick={() => updateNodeData(id, { color: c.id })}
          />
        ))}
      </div>
      <span className="toolbar-sep" />
      {extra}
      <button type="button" className="tb-icon-btn" title="複製卡片" onClick={() => duplicateNode(id)}>
        <IconDuplicate size={14} />
      </button>
      <button type="button" className="tb-icon-btn danger" title="刪除" onClick={() => deleteNode(id)}>
        <IconTrash size={14} />
      </button>
    </NodeToolbar>
  );
}

/* ──────────────── 1. 劇本 / 文字卡 ──────────────── */
export const TextCard = memo(function TextCard({ id, data, selected }: NodeProps<KomaFlowNode>) {
  const d = data as TextCardData;
  const updateNodeData = useKomaStore((s) => s.updateNodeData);
  const focusNodeId = useKomaStore((s) => s.focusNodeId);
  const clearFocusNode = useKomaStore((s) => s.clearFocusNode);
  const showToast = useKomaStore((s) => s.showToast);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (focusNodeId === id && bodyRef.current) {
      bodyRef.current.focus();
      clearFocusNode();
    }
  }, [focusNodeId, id, clearFocusNode]);

  const copyAll = () => {
    const content = d.title ? `${d.title}\n\n${d.body}` : d.body;
    if (!content.trim()) return;
    void window.yume.copyText(content).then(() => showToast('已複製文字內容'));
  };

  return (
    <div className={`koma-card koma-text-card tint-${d.color} ${selected ? 'is-selected' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={200} minHeight={130} lineClassName="koma-resize-line" handleClassName="koma-resize-handle" />
      <CardToolbar
        id={id}
        selected={selected}
        color={d.color}
        extra={
          <button type="button" className="tb-icon-btn" title="複製文字" onClick={copyAll}>
            <IconCopy size={14} />
          </button>
        }
      />
      <FourHandles />

      <div className="text-card-head">
        <input
          className="text-card-title nodrag"
          value={d.title}
          placeholder="標題（選填）"
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        <button type="button" className="card-subtle-btn nodrag" title="複製內容" onClick={copyAll}>
          <IconCopy size={13} />
        </button>
      </div>
      <textarea
        ref={bodyRef}
        className="text-card-body nodrag nowheel"
        value={d.body}
        placeholder="直接輸入劇本、對白、分鏡想法或提示詞…"
        onChange={(e) => updateNodeData(id, { body: e.target.value })}
      />
    </div>
  );
});

/* ──────────────── 2. 分鏡鏡頭卡（劇本 × 畫面二合一） ──────────────── */
export const ShotCard = memo(function ShotCard({ id, data, selected }: NodeProps<KomaFlowNode>) {
  const d = data as ShotCardData;
  const boardId = useKomaStore((s) => s.boardId);
  const updateNodeData = useKomaStore((s) => s.updateNodeData);
  const openLightbox = useKomaStore((s) => s.openLightbox);
  const openPromptEditor = useKomaStore((s) => s.openPromptEditor);
  const showToast = useKomaStore((s) => s.showToast);
  const [dropHover, setDropHover] = useState(false);
  const emptyDownPos = useRef<{ x: number; y: number } | null>(null);

  const statusMeta = SHOT_STATUS_META[d.status] ?? SHOT_STATUS_META.idea;

  const attachMedia = async (srcPath: string) => {
    const imported = await window.yume.media.importFile(boardId, srcPath);
    if (!imported) {
      showToast('僅支援拖入圖片或影片檔');
      return;
    }
    updateNodeData(id, {
      media: imported,
      status: d.status === 'idea' || d.status === 'pending' ? 'generated' : d.status
    });
  };

  const pickMedia = async () => {
    const picked = await window.yume.media.pickFiles(boardId);
    if (!picked[0]) return;
    updateNodeData(id, {
      media: picked[0],
      status: d.status === 'idea' || d.status === 'pending' ? 'generated' : d.status
    });
  };

  const onDropMedia = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHover(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const p = window.yume.pathForFile(file);
    if (p) void attachMedia(p);
  };

  const copyPrompt = () => {
    const text = d.prompt.trim() || d.script.trim();
    if (!text) return;
    void window.yume.copyText(text).then(() => showToast('已複製鏡頭提示詞'));
  };

  return (
    <div className={`koma-card koma-shot-card tint-${d.color} ${selected ? 'is-selected' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={270} minHeight={270} lineClassName="koma-resize-line" handleClassName="koma-resize-handle" />
      <CardToolbar
        id={id}
        selected={selected}
        color={d.color}
        extra={
          <>
            <button
              type="button"
              className={`tb-icon-btn ${d.showPrompt ? 'is-on' : ''}`}
              title="顯示 / 隱藏提示詞欄"
              onClick={() => updateNodeData(id, { showPrompt: !d.showPrompt })}
            >
              <IconPrompt size={14} />
            </button>
            <button type="button" className="tb-icon-btn" title="複製提示詞" onClick={copyPrompt}>
              <IconCopy size={14} />
            </button>
            {d.media && (
              <button
                type="button"
                className="tb-icon-btn"
                title="在檔案管理員顯示"
                onClick={() => void window.yume.media.reveal(d.media!.filePath)}
              >
                <IconFolder size={14} />
              </button>
            )}
          </>
        }
      />
      <FourHandles />

      {/* 頂部鏡號・名稱・狀態・時長 */}
      <div className="shot-head">
        <input
          className="shot-code nodrag"
          value={d.code}
          placeholder="S01"
          onChange={(e) => updateNodeData(id, { code: e.target.value })}
        />
        <input
          className="shot-title nodrag"
          value={d.title}
          placeholder="鏡頭名稱…"
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        <input
          className="shot-duration nodrag"
          value={d.duration}
          placeholder="5s"
          title="預估時長"
          onChange={(e) => updateNodeData(id, { duration: e.target.value })}
        />
        <button
          type="button"
          className={`shot-status status-${d.status} nodrag`}
          title="點擊切換進度狀態"
          onClick={() => updateNodeData(id, { status: statusMeta.next })}
        >
          {statusMeta.label}
        </button>
      </div>

      {/* 畫面預覽 / 拖放槽（整個畫面區可直接按住拖移卡片） */}
      <div
        className={`shot-media-slot ${dropHover ? 'is-drop-hover' : ''} ${d.media ? 'has-media' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropHover(true);
        }}
        onDragLeave={() => setDropHover(false)}
        onDrop={onDropMedia}
      >
        {d.media ? (
          <>
            {d.media.mediaType === 'video' ? (
              <DraggableVideo
                src={window.yume.mediaUrl(d.media.filePath)}
                loop
                onOpenLightbox={() =>
                  openLightbox({
                    mediaType: 'video',
                    filePath: d.media!.filePath,
                    title: `${d.code} ${d.title || d.media!.fileName}`
                  })
                }
              />
            ) : (
              <img
                src={window.yume.mediaUrl(d.media.filePath)}
                alt={d.title || d.code}
                draggable={false}
                onDoubleClick={() =>
                  openLightbox({
                    mediaType: 'image',
                    filePath: d.media!.filePath,
                    title: `${d.code} ${d.title || d.media!.fileName}`
                  })
                }
              />
            )}
            <div className="shot-media-overlay nodrag">
              <button
                type="button"
                className="overlay-chip"
                title="全螢幕放大檢視"
                onClick={() =>
                  openLightbox({
                    mediaType: d.media!.mediaType,
                    filePath: d.media!.filePath,
                    title: `${d.code} ${d.title || d.media!.fileName}`
                  })
                }
              >
                <IconExpand size={13} />
              </button>
              <button type="button" className="overlay-chip" title="替換畫面" onClick={() => void pickMedia()}>
                替換
              </button>
              <button
                type="button"
                className="overlay-chip"
                title="移除畫面"
                onClick={() => updateNodeData(id, { media: undefined })}
              >
                清除
              </button>
            </div>
          </>
        ) : (
          <div
            className="shot-drop-empty"
            role="button"
            tabIndex={0}
            onPointerDown={(e) => {
              emptyDownPos.current = { x: e.clientX, y: e.clientY };
            }}
            onClick={(e) => {
              const start = emptyDownPos.current;
              emptyDownPos.current = null;
              if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) {
                void pickMedia();
              }
            }}
          >
            <IconMedia size={20} />
            <span>將生成的影片或圖片拖放到此處</span>
          </div>
        )}
      </div>

      {/* 劇本與運鏡區 */}
      <div className="shot-script-wrap">
        <textarea
          className="shot-script nodrag nowheel"
          value={d.script}
          placeholder="填寫此鏡頭劇本、台詞、運鏡或情緒…"
          onChange={(e) => updateNodeData(id, { script: e.target.value })}
        />
      </div>

      {/* 生成提示詞區（點擊即在畫面中央浮出檢視／編輯全部 Prompt） */}
      {d.showPrompt && (
        <div
          className="shot-prompt-wrap is-clickable nodrag"
          role="button"
          tabIndex={0}
          title="點擊於畫面中央展開檢視與編輯完整 Prompt"
          onClick={() => openPromptEditor(id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openPromptEditor(id);
            }
          }}
        >
          <div className="shot-prompt-head">
            <span>PROMPT</span>
            <div className="shot-prompt-actions">
              <button
                type="button"
                className="card-subtle-btn"
                title="於中央展開完整 Prompt"
                onClick={(e) => {
                  e.stopPropagation();
                  openPromptEditor(id);
                }}
              >
                <IconExpand size={11} />
                <span>展開</span>
              </button>
              <button
                type="button"
                className="card-subtle-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  copyPrompt();
                }}
              >
                <IconCopy size={12} />
                <span>複製</span>
              </button>
            </div>
          </div>
          <div className={`shot-prompt-preview ${d.prompt.trim() ? '' : 'is-empty'}`}>
            {d.prompt.trim() || '點擊此處在中央浮出框輸入完整 Prompt…'}
          </div>
        </div>
      )}
    </div>
  );
});

/* ──────────────── 3. 畫面卡（直接拖放影片 / 圖片，整張畫面皆可按住拖移） ──────────────── */
export const MediaCard = memo(function MediaCard({ id, data, selected }: NodeProps<KomaFlowNode>) {
  const d = data as MediaCardData;
  const updateNodeData = useKomaStore((s) => s.updateNodeData);
  const openLightbox = useKomaStore((s) => s.openLightbox);

  return (
    <div className={`koma-card koma-media-card tint-${d.color} ${selected ? 'is-selected' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={180} minHeight={140} lineClassName="koma-resize-line" handleClassName="koma-resize-handle" />
      <CardToolbar
        id={id}
        selected={selected}
        color={d.color}
        extra={
          <>
            <button
              type="button"
              className="tb-icon-btn"
              title="放大檢視"
              onClick={() => openLightbox({ mediaType: d.mediaType, filePath: d.filePath, title: d.caption || d.fileName })}
            >
              <IconExpand size={14} />
            </button>
            {d.mediaType === 'video' && (
              <>
                <button
                  type="button"
                  className={`tb-icon-btn ${d.loop ? 'is-on' : ''}`}
                  title={d.loop ? '循環播放：開' : '循環播放：關'}
                  onClick={() => updateNodeData(id, { loop: !d.loop })}
                >
                  <IconRepeat size={14} />
                </button>
                <button
                  type="button"
                  className={`tb-icon-btn ${d.muted ? 'is-on' : ''}`}
                  title={d.muted ? '目前靜音' : '有聲音'}
                  onClick={() => updateNodeData(id, { muted: !d.muted })}
                >
                  {d.muted ? <IconVolumeOff size={14} /> : <IconVolume size={14} />}
                </button>
              </>
            )}
            <button
              type="button"
              className="tb-icon-btn"
              title="在檔案管理員顯示"
              onClick={() => void window.yume.media.reveal(d.filePath)}
            >
              <IconFolder size={14} />
            </button>
          </>
        }
      />
      <FourHandles />

      <div
        className="media-stage"
        onDoubleClick={() =>
          openLightbox({ mediaType: d.mediaType, filePath: d.filePath, title: d.caption || d.fileName })
        }
      >
        {d.mediaType === 'video' ? (
          <DraggableVideo
            src={window.yume.mediaUrl(d.filePath)}
            loop={d.loop}
            muted={d.muted}
            onToggleMuted={() => updateNodeData(id, { muted: !d.muted })}
            onOpenLightbox={() =>
              openLightbox({ mediaType: 'video', filePath: d.filePath, title: d.caption || d.fileName })
            }
          />
        ) : (
          <img src={window.yume.mediaUrl(d.filePath)} alt={d.caption || d.fileName} draggable={false} />
        )}
      </div>

      <div className="media-caption-bar">
        <input
          className="media-caption-input nodrag"
          value={d.caption}
          placeholder={d.fileName || '輸入畫面備註…'}
          onChange={(e) => updateNodeData(id, { caption: e.target.value })}
        />
      </div>
    </div>
  );
});

/* ──────────────── 4. 場次分組框（Act / Scene Group） ──────────────── */
export const GroupCard = memo(function GroupCard({ id, data, selected }: NodeProps<KomaFlowNode>) {
  const d = data as GroupCardData;
  const updateNodeData = useKomaStore((s) => s.updateNodeData);
  const arrangeBoard = useKomaStore((s) => s.arrangeBoard);

  return (
    <div className={`koma-group-card tint-${d.color} ${selected ? 'is-selected' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={320} minHeight={220} lineClassName="koma-resize-line" handleClassName="koma-resize-handle" />
      <CardToolbar
        id={id}
        selected={selected}
        color={d.color}
        extra={
          <>
            <button
              type="button"
              className="tb-icon-btn"
              title="單列橫向排版框內卡片"
              onClick={() => arrangeBoard(id, 'horizontal')}
            >
              <IconRow size={14} />
            </button>
            <button
              type="button"
              className="tb-icon-btn"
              title="依連線自動整理框內卡片並貼齊邊框"
              onClick={() => arrangeBoard(id, 'flow')}
            >
              <IconArrange size={14} />
            </button>
          </>
        }
      />
      <FourHandles />

      <div className="group-head">
        <div className="group-head-left">
          <input
            className="group-title nodrag"
            value={d.title}
            placeholder="場次名稱…"
            onChange={(e) => updateNodeData(id, { title: e.target.value })}
          />
          <input
            className="group-subtitle nodrag"
            value={d.subtitle}
            placeholder="簡短場次說明（選填）"
            onChange={(e) => updateNodeData(id, { subtitle: e.target.value })}
          />
        </div>
        <div className="group-head-actions nodrag">
          <button
            type="button"
            className="group-arrange-btn"
            title="將此場次內的所有卡片排成單一橫列"
            onClick={() => arrangeBoard(id, 'horizontal')}
          >
            <IconRow size={13} />
            <span>橫排</span>
          </button>
          <button
            type="button"
            className="group-arrange-btn"
            title="依連線層級自動整理此場次內的卡片"
            onClick={() => arrangeBoard(id, 'flow')}
          >
            <IconArrange size={13} />
            <span>整理</span>
          </button>
        </div>
      </div>
    </div>
  );
});

export const KOMA_NODE_TYPES = {
  text: TextCard,
  shot: ShotCard,
  media: MediaCard,
  group: GroupCard
};
