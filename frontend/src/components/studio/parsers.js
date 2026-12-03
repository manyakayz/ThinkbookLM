// Turns the text a studio tool returns into structured data for the UI.
// New generations are JSON (see backend studio.py). Older saved artifacts and
// models that ignore the format fall back to text parsing. Every parser returns
// null when it cannot make sense of the input; callers then show Markdown.

export function stripThink(text) {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export function extractJson(text) {
  let t = stripThink(text);
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const candidates = [t];
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a !== -1 && b > a) candidates.push(t.slice(a, b + 1));
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === 'object') return v;
    } catch {
      /* try next */
    }
  }
  return null;
}

const clean = (s) => String(s ?? '').replace(/\*\*/g, '').trim();

// ---------- Flashcards ----------
export function parseFlashcards(content) {
  const json = extractJson(content);
  const raw = json && (json.cards || json.flashcards);
  if (Array.isArray(raw)) {
    const cards = raw
      .map((c) => ({
        front: clean(c.front ?? c.question ?? c.q ?? c.term),
        back: clean(c.back ?? c.answer ?? c.a ?? c.definition),
      }))
      .filter((c) => c.front && c.back);
    if (cards.length) return cards;
  }
  const text = stripThink(content);
  const cards = [];
  const re = /(?:^|\n)\s*(?:\*\*)?(?:Card\s*\d+:?)?(?:\*\*)?\s*\n?\s*(?:\*\*)?Q:(?:\*\*)?\s*([\s\S]*?)\n\s*(?:\*\*)?A:(?:\*\*)?\s*([\s\S]*?)(?=\n\s*(?:\*\*)?(?:Card\s*\d+|Q:)|$)/gi;
  let m;
  while ((m = re.exec(text))) {
    const front = clean(m[1]);
    const back = clean(m[2]);
    if (front && back) cards.push({ front, back });
  }
  return cards.length ? cards : null;
}

// ---------- Quiz ----------
const LETTERS = 'ABCDEFGH';

function stripOptionPrefix(o) {
  return clean(o).replace(/^[A-H][.):]\s+/, '');
}

function answerIndex(q, options) {
  const v = q.answer_index ?? q.correct_index ?? q.answerIndex ?? q.correct ?? q.answer;
  if (typeof v === 'number' && v >= 0 && v < options.length) return v;
  if (typeof v === 'string') {
    const s = v.trim();
    const letter = s.match(/^\(?([A-H])\)?(?:[.):\s]|$)/i);
    if (letter) {
      const i = LETTERS.indexOf(letter[1].toUpperCase());
      if (i >= 0 && i < options.length) return i;
    }
    if (/^\d+$/.test(s)) {
      const n = Number(s);
      if (n >= 0 && n < options.length) return n;
    }
    const byText = options.findIndex((o) => o.toLowerCase() === stripOptionPrefix(s).toLowerCase());
    if (byText >= 0) return byText;
  }
  return -1;
}

export function parseQuiz(content) {
  const json = extractJson(content);
  const raw = json && (json.questions || json.quiz);
  if (Array.isArray(raw)) {
    const questions = raw
      .map((q) => {
        const options = (Array.isArray(q.options) ? q.options : Array.isArray(q.choices) ? q.choices : []).map(stripOptionPrefix);
        return {
          question: clean(q.question ?? q.q),
          options,
          answer: answerIndex(q, options),
          explanation: clean(q.explanation ?? q.rationale ?? ''),
        };
      })
      .filter((q) => q.question && q.options.length >= 2 && q.answer >= 0);
    if (questions.length) return questions;
  }
  return parseLegacyQuiz(stripThink(content));
}

function parseLegacyQuiz(text) {
  const keyPos = text.search(/\n[#*\s]*(Answer\s*Key|Answers)\b/i);
  const body = keyPos > -1 ? text.slice(0, keyPos) : text;
  const key = keyPos > -1 ? text.slice(keyPos) : '';
  const questions = [];
  let cur = null;
  for (const line of body.split('\n')) {
    const q = line.match(/^\s*(?:#+\s*)?(?:\*\*)?(?:Question\s*|Q\s*)?(\d+)[.):]\s*(?:\*\*)?\s*(.+)$/i);
    const o = line.match(/^\s*[-*]?\s*(?:\*\*)?\(?([A-D])[.)]\s*(?:\*\*)?\s*(.+)$/);
    if (q && !o) {
      cur = { question: clean(q[2]), options: [], answer: -1, explanation: '', n: Number(q[1]) };
      questions.push(cur);
    } else if (o && cur) {
      cur.options.push(clean(o[2]));
    }
  }
  const lines = key.split('\n');
  for (const line of lines) {
    const k = line.match(/(\d+)[.):\s-]+\**\s*(?:Answer:?\s*)?\**\s*\(?([A-D])\)?\b[.:)\s-]*(.*)$/i);
    if (!k) continue;
    const q = questions.find((x) => x.n === Number(k[1]));
    if (q) {
      q.answer = LETTERS.indexOf(k[2].toUpperCase());
      q.explanation = clean(k[3]).replace(/^(?:Explanation:?\s*)/i, '');
    }
  }
  const valid = questions.filter((q) => q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length);
  return valid.length ? valid.map(({ n: _n, ...rest }) => rest) : null;
}

// ---------- Mind map ----------
function normalizeNode(n, depth = 0) {
  if (typeof n === 'string') return { title: clean(n), children: [] };
  if (!n || typeof n !== 'object' || depth > 6) return null;
  const title = clean(n.title ?? n.name ?? n.label ?? n.topic ?? n.text);
  const kids = n.children ?? n.branches ?? n.subtopics ?? n.nodes ?? [];
  if (!title) return null;
  return {
    title,
    children: (Array.isArray(kids) ? kids : []).map((k) => normalizeNode(k, depth + 1)).filter(Boolean),
  };
}

export function parseMindmap(content) {
  const json = extractJson(content);
  if (json) {
    const root = normalizeNode(json.title || json.name || json.label || json.topic ? json : { title: 'Mind Map', children: json.children || json.branches || [] });
    if (root && root.children.length) return root;
  }
  // Markdown outline: headings and indented bullets.
  const lines = stripThink(content).split('\n').filter((l) => l.trim());
  let rootTitle = null;
  const stack = [];
  const top = { title: '', children: [] };
  for (const line of lines) {
    const h = line.match(/^(#{1,6})\s+(.+)$/);
    const b = line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/);
    let level;
    let title;
    if (h) {
      level = h[1].length - 1;
      title = clean(h[2]);
      if (level === 0 && rootTitle === null) {
        rootTitle = title;
        continue;
      }
      level = Math.max(0, level - (rootTitle !== null ? 1 : 0));
    } else if (b) {
      level = Math.floor(b[1].replace(/\t/g, '    ').length / 2) + (stack.length && stack[0].fromHeading ? 1 : 0);
      title = clean(b[2]);
    } else {
      continue;
    }
    const node = { title: title.replace(/:$/, ''), children: [], fromHeading: Boolean(h) };
    while (stack.length > level) stack.pop();
    (stack.length ? stack[stack.length - 1] : top).children.push(node);
    stack.push(node);
  }
  const strip = (n) => ({ title: n.title, children: n.children.map(strip) });
  if (!top.children.length) return null;
  if (rootTitle === null && top.children.length === 1) return strip(top.children[0]);
  return { title: rootTitle || 'Mind Map', children: top.children.map(strip) };
}

// ---------- Slides ----------
export function parseSlides(content) {
  const text = stripThink(content);
  const parts = text.split(/\n(?=\s*(?:#{1,4}\s*)?\**\s*Slide\s*\d+)/i).filter((p) => /Slide\s*\d+/i.test(p.split('\n')[0]));
  if (parts.length < 2) return null;
  return parts.map((p) => {
    const [first, ...rest] = p.trim().split('\n');
    const title = clean(first.replace(/^#+\s*/, '')).replace(/^Slide\s*\d+\s*[:.\-–]?\s*/i, '') || clean(first);
    return { title, body: rest.join('\n').trim() };
  });
}

// ---------- Data table ----------
// Returns [{ title, columns: string[], rows: string[][] }] or null.
function normalizeTable(t) {
  if (!t || typeof t !== 'object') return null;
  let columns = Array.isArray(t.columns || t.headers) ? (t.columns || t.headers).map(clean) : null;
  let rows = Array.isArray(t.rows || t.data) ? t.rows || t.data : null;
  if (!rows || !rows.length) return null;
  if (!columns) {
    const first = rows[0];
    if (first && !Array.isArray(first) && typeof first === 'object') columns = Object.keys(first);
    else return null;
  }
  if (!columns.length) return null;
  const out = rows
    .map((r) => {
      const cells = Array.isArray(r) ? r : columns.map((c) => (r && typeof r === 'object' ? r[c] : ''));
      return columns.map((_, i) => clean(typeof cells[i] === 'object' && cells[i] !== null ? JSON.stringify(cells[i]) : cells[i]));
    })
    .filter((r) => r.some(Boolean));
  if (!out.length) return null;
  return { title: clean(t.title || t.name), columns, rows: out };
}

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => clean(c));

export function parseDataTable(content) {
  const json = extractJson(content);
  const raw = json && (json.tables || (json.columns ? [json] : null));
  if (Array.isArray(raw)) {
    const tables = raw.map(normalizeTable).filter(Boolean);
    if (tables.length) return tables;
  }
  // Legacy: Markdown pipe tables, with the nearest heading or bold line as title.
  const lines = stripThink(content).split('\n');
  const tables = [];
  let title = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const columns = splitRow(line);
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes('|') && lines[j].trim()) {
        const cells = splitRow(lines[j]);
        rows.push(columns.map((_, k) => cells[k] ?? ''));
        j++;
      }
      if (rows.length) tables.push({ title, columns, rows });
      title = '';
      i = j - 1;
    } else if (line.trim()) {
      title = clean(line.replace(/^#+\s*/, '')).replace(/:$/, '');
    }
  }
  return tables.length ? tables : null;
}

// Quoted CSV for the Download button.
export function tableToCsv(table) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [table.columns, ...table.rows].map((r) => r.map(q).join(',')).join('\r\n');
}

// Numbers sort numerically, everything else as text.
export function compareCells(a, b) {
  const na = Number(String(a).replace(/[,%$\s]/g, ''));
  const nb = Number(String(b).replace(/[,%$\s]/g, ''));
  if (a !== '' && b !== '' && !Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

// One-line description for lists of saved creations.
export function summarizeArtifact(art) {
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (art.tool_id === 'flashcards') {
    const c = parseFlashcards(art.content);
    if (c) return plural(c.length, 'flashcard');
  } else if (art.tool_id === 'quiz') {
    const q = parseQuiz(art.content);
    if (q) return plural(q.length, 'question') + ' · multiple choice';
  } else if (art.tool_id === 'mindmap') {
    const m = parseMindmap(art.content);
    if (m) return `${m.title} · ${plural(m.children.length, 'branch')}`;
  } else if (art.tool_id === 'datatable') {
    const t = parseDataTable(art.content);
    if (t) {
      const rows = t.reduce((n, x) => n + x.rows.length, 0);
      return `${plural(t.length, 'table')} · ${plural(rows, 'row')}`;
    }
  }
  return clean(art.content).replace(/[#>`|]/g, '').slice(0, 160);
}
