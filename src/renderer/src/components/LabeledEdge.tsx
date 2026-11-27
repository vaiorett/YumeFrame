import { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  EdgeToolbar,
  getBezierPath,
  type EdgeProps
} from '@xyflow/react';
import { CARD_COLORS } from '@shared/types';
import { useKomaStore, type KomaFlowEdge } from '../store';
import { IconTrash } from './Icons';

const EDGE_COLOR_MAP: Record<string, string> = {
  default: 'var(--edge-default)',
  sakura: '#ec4899',
  lilac: '#8b5cf6',
  sky: '#0ea5e9',
  mint: '#10b981',
  amber: '#f59e0b'
};

export const LabeledEdge = memo(function LabeledEdge(props: EdgeProps<KomaFlowEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, selected, data } = props;
  const updateEdgeData = useKomaStore((s) => s.updateEdgeData);
  const deleteEdge = useKomaStore((s) => s.deleteEdge);

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition
  });

  const colorKey = data?.color ?? 'default';
  const stroke = selected ? 'var(--accent-pink)' : (EDGE_COLOR_MAP[colorKey] ?? 'var(--edge-default)');

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: selected ? 2.6 : 1.9,
          strokeDasharray: data?.dashed ? '6 4' : undefined
        }}
      />

      {data?.label && !selected && (
        <EdgeLabelRenderer>
          <div
            className="koma-edge-label"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`
            }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}

      <EdgeToolbar edgeId={id} x={labelX} y={labelY} isVisible={selected}>
        <div className="koma-edge-toolbar nodrag">
          <input
            className="edge-label-input"
            value={data?.label ?? ''}
            placeholder="連線標籤（如：拆鏡、轉場）"
            onChange={(e) => updateEdgeData(id, { label: e.target.value })}
          />
          <div className="color-dots">
            {CARD_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`color-dot ${colorKey === c.id ? 'active' : ''}`}
                style={{ background: c.dot }}
                title={c.label}
                onClick={() => updateEdgeData(id, { color: c.id })}
              />
            ))}
          </div>
          <button
            type="button"
            className={`tb-text-btn ${data?.dashed ? 'is-on' : ''}`}
            title="虛線樣式"
            onClick={() => updateEdgeData(id, { dashed: !data?.dashed })}
          >
            虛線
          </button>
          <button type="button" className="tb-icon-btn danger" title="刪除連線" onClick={() => deleteEdge(id)}>
            <IconTrash size={13} />
          </button>
        </div>
      </EdgeToolbar>
    </>
  );
});

export const KOMA_EDGE_TYPES = {
  labeled: LabeledEdge
};
