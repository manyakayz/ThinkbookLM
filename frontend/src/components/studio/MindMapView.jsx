import { useMemo, useState } from 'react';

const COLORS = ['#a78bfa', '#38bdf8', '#4ade80', '#fb923c', '#f472b6', '#facc15', '#60a5fa'];
const ROW = 34;
const COL = 210;
const BOX_W = 180;

// Horizontal tree layout: root on the left, branches fan out to the right.
// Click a node that has children to collapse or expand it.
function layout(root, collapsed) {
  const nodes = [];
  const edges = [];
  let row = 0;
  function walk(node, depth, path, color) {
    const kids = collapsed[path] ? [] : node.children;
    const myIndex = nodes.length;
    const entry = { path, title: node.title, depth, color, hasKids: node.children.length > 0, collapsed: Boolean(collapsed[path]), y: 0 };
    nodes.push(entry);
    if (!kids.length) {
      entry.y = row * ROW;
      row += 1;
    } else {
      const ys = kids.map((k, i) => {
        const idx = nodes.length;
        walk(k, depth + 1, `${path}.${i}`, depth === 0 ? COLORS[i % COLORS.length] : color);
        edges.push([myIndex, idx]);
        return nodes[idx].y;
      });
      entry.y = (ys[0] + ys[ys.length - 1]) / 2;
    }
  }
  walk(root, 0, '0', '#c084fc');
  return { nodes, edges, rows: row };
}

export default function MindMapView({ root }) {
  const [collapsed, setCollapsed] = useState({});
  const { nodes, edges, rows } = useMemo(() => layout(root, collapsed), [root, collapsed]);
  const maxDepth = Math.max(...nodes.map((n) => n.depth));
  const width = maxDepth * COL + BOX_W + 20;
  const height = Math.max(rows, 1) * ROW + 20;

  const toggle = (n) => {
    if (!n.hasKids) return;
    setCollapsed((c) => ({ ...c, [n.path]: !c[n.path] }));
  };

  return (
    <div className="mm-root" data-testid="mindmap-view">
      <div className="fc-toolbar">
        <span>Click a node to collapse or expand its branch</span>
        <button type="button" className="nlm-pill-btn" onClick={() => setCollapsed({})}>
          Expand all
        </button>
      </div>
      <div className="mm-scroll">
        <svg width={width} height={height} role="img" aria-label={`Mind map: ${root.title}`}>
          <g transform="translate(10,10)">
            {edges.map(([a, b], i) => {
              const p = nodes[a];
              const c = nodes[b];
              const x1 = p.depth * COL + BOX_W;
              const x2 = c.depth * COL;
              const mx = (x1 + x2) / 2;
              return (
                <path
                  key={i}
                  d={`M${x1},${p.y + 14} C${mx},${p.y + 14} ${mx},${c.y + 14} ${x2},${c.y + 14}`}
                  stroke={c.color}
                  strokeWidth="2"
                  fill="none"
                  opacity="0.7"
                />
              );
            })}
            {nodes.map((n) => (
              <g
                key={n.path}
                transform={`translate(${n.depth * COL},${n.y})`}
                onClick={() => toggle(n)}
                style={{ cursor: n.hasKids ? 'pointer' : 'default' }}
                data-testid="mindmap-node"
              >
                <rect
                  width={BOX_W}
                  height="28"
                  rx="14"
                  fill={n.depth === 0 ? n.color : 'rgba(255,255,255,0.05)'}
                  stroke={n.color}
                  strokeWidth="1.5"
                />
                <text x="12" y="18" fontSize="12" fontWeight={n.depth <= 1 ? 600 : 400} fill={n.depth === 0 ? '#111' : 'var(--text-primary, #e5e7eb)'}>
                  {n.title.length > 24 ? `${n.title.slice(0, 23)}…` : n.title}
                  <title>{n.title}</title>
                </text>
                {n.hasKids && (
                  <text x={BOX_W - 16} y="18" fontSize="12" fill={n.depth === 0 ? '#111' : n.color}>
                    {n.collapsed ? '+' : '−'}
                  </text>
                )}
              </g>
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}
