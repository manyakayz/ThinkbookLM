import { useMemo, useState } from 'react';
import { compareCells, tableToCsv } from './parsers';

function download(table, index) {
  const blob = new Blob([tableToCsv(table)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const name = (table.title || `table-${index + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  a.download = `${name || 'table'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function OneTable({ table, index }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ col: null, dir: 1 });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let r = q ? table.rows.filter((row) => row.some((c) => c.toLowerCase().includes(q))) : table.rows;
    if (sort.col !== null) r = [...r].sort((a, b) => compareCells(a[sort.col], b[sort.col]) * sort.dir);
    return r;
  }, [table, query, sort]);

  const toggleSort = (col) =>
    setSort((s) => (s.col === col ? (s.dir === 1 ? { col, dir: -1 } : { col: null, dir: 1 }) : { col, dir: 1 }));

  return (
    <section className="dt-section" data-testid="datatable-table">
      <div className="fc-toolbar">
        <strong className="dt-title">{table.title || `Table ${index + 1}`}</strong>
        <span>
          {rows.length === table.rows.length ? `${rows.length} rows` : `${rows.length} of ${table.rows.length} rows`}
        </span>
      </div>
      <div className="dt-controls">
        <input
          className="dt-search"
          type="search"
          placeholder="Filter rows..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Filter rows"
        />
        <button type="button" className="nlm-pill-btn" onClick={() => download(table, index)}>
          Download CSV
        </button>
      </div>
      <div className="dt-scroll">
        <table className="dt-table">
          <thead>
            <tr>
              {table.columns.map((c, i) => (
                <th key={i} onClick={() => toggleSort(i)} aria-sort={sort.col === i ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                  <button type="button" className="dt-th" title="Click to sort">
                    {c}
                    <span className="dt-arrow">{sort.col === i ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                {r.map((c, ci) => (
                  <td key={ci}>{c}</td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={table.columns.length} className="dt-empty">
                  No rows match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function DataTableView({ tables }) {
  return (
    <div className="quiz-root" data-testid="datatable-view">
      {tables.map((t, i) => (
        <OneTable key={i} table={t} index={i} />
      ))}
    </div>
  );
}
