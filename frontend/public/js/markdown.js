/**
 * Small, SAFE Markdown renderer for Codex replies (no dependencies, never uses innerHTML).
 * parseMarkdown() is pure (testable without a DOM); renderMarkdown() builds DOM nodes from the AST only,
 * so raw HTML in a reply is shown as text, never interpreted. Links: http(s)/mailto only; images are shown as links.
 * Supports: headings, paragraphs (single newline = line break, like chat apps), **bold**, *italic*, ~~strike~~, `code`,
 * fenced code, links and bare URLs, nested bullet/numbered/task lists (with code and paragraphs inside), quotes, rules, tables.
 */
export const MAX_CHARS = 20000;
const MAX_DEPTH = 6;
const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const FENCE_RE = /^(\s{0,3})(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*)$/;
const HR_RE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const SEP_RE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const indentOf = (l) => l.length - l.trimStart().length;
const isOrdered = (marker) => /\d/.test(marker[0]);

export function safeUrl(u) {
  const s = String(u).trim();
  if (!/^(https?:\/\/|mailto:)/i.test(s) || /[\u0000-\u0020\u007f]/.test(s)) return null; // no spaces / control chars
  try { const p = new URL(s); return ['http:', 'https:', 'mailto:'].includes(p.protocol) ? s : null; } catch { return null; }
}

// ---------------------------------------------------------------------------------------------------------- inline
const URL_RE = /https?:\/\/[^\s<>]+/y;
const AUTO_RE = /<((?:https?:\/\/|mailto:)[^\s<>]+)>/y;
const at = (re, s, i) => { re.lastIndex = i; return re.exec(s); };
const isSpace = (c) => c === undefined || /\s/.test(c);
const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

function skipCode(src, j) { // j is at a backtick: index of the last char of the code span (or of the run if unterminated)
  let k = j; while (src[k] === '`') k++;
  const run = src.slice(j, k), end = src.indexOf(run, k);
  return end < 0 ? k - 1 : end + run.length - 1;
}
function findClose(src, from, marker) {
  const n = marker.length;
  for (let j = from; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') { j++; continue; }
    if (c === '`') { j = skipCode(src, j); continue; }
    if (!src.startsWith(marker, j) || j === from) continue;
    if (n === 1 && src[j + 1] === marker) { j++; continue; } // part of a ** run
    if (isSpace(src[j - 1])) continue;
    if (marker[0] === '_' && isWord(src[j + n])) continue; // snake_case is not emphasis
    return j;
  }
  return -1;
}
function matchBracket(src, i) {
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') { j++; continue; }
    if (c === '`') { j = skipCode(src, j); continue; }
    if (c === '[') depth++;
    else if (c === ']' && --depth === 0) return j;
  }
  return -1;
}
function parseLink(src, i) { // src[i] === '['
  const close = matchBracket(src, i);
  if (close < 0 || src[close + 1] !== '(') return null;
  let j = close + 2;
  while (src[j] === ' ') j++;
  let url;
  if (src[j] === '<') { const e = src.indexOf('>', j); if (e < 0) return null; url = src.slice(j + 1, e); j = e + 1; }
  else { let depth = 0; const s = j; while (j < src.length && !/\s/.test(src[j])) { if (src[j] === '(') depth++; else if (src[j] === ')') { if (depth === 0) break; depth--; } j++; } url = src.slice(s, j); }
  while (src[j] === ' ') j++;
  if (src[j] === '"' || src[j] === "'") { const e = src.indexOf(src[j], j + 1); if (e < 0) return null; j = e + 1; while (src[j] === ' ') j++; } // title is ignored
  if (src[j] !== ')') return null;
  return { end: j + 1, text: src.slice(i + 1, close), url };
}

export function parseInline(src, depth = 0) {
  const out = []; let buf = '', i = 0;
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  const push = (n) => { flush(); out.push(n); };
  const nest = depth < MAX_DEPTH;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\' && i + 1 < src.length) {
      if (src[i + 1] === '\n') { push({ t: 'br' }); i += 2; continue; }
      if (/[\\`*_{}\[\]()#+\-.!|~<>]/.test(src[i + 1])) { buf += src[i + 1]; i += 2; continue; }
    }
    if (c === '\n') { buf = buf.replace(/ +$/, ''); push({ t: 'br' }); i++; continue; }
    if (c === '`') {
      let k = i; while (src[k] === '`') k++;
      const run = src.slice(i, k), end = src.indexOf(run, k);
      if (end > 0) { let v = src.slice(k, end); if (v.length > 1 && v.startsWith(' ') && v.endsWith(' ') && v.trim()) v = v.slice(1, -1); push({ t: 'code', v }); i = end + run.length; }
      else { buf += run; i = k; }
      continue;
    }
    if (nest && (c === '[' || (c === '!' && src[i + 1] === '['))) {
      const img = c === '!', l = parseLink(src, img ? i + 1 : i);
      if (l) {
        const href = safeUrl(l.url);
        const kids = img ? [{ t: 'text', v: '🖼 ' + (l.text || l.url) }] : parseInline(l.text, depth + 1);
        if (href) push({ t: 'link', href, children: kids }); else { flush(); out.push(...kids); }
        i = l.end; continue;
      }
    }
    if (c === '<') { const m = at(AUTO_RE, src, i); if (m && safeUrl(m[1])) { push({ t: 'link', href: m[1], children: [{ t: 'text', v: m[1] }] }); i += m[0].length; continue; } }
    if (c === 'h' && !isWord(src[i - 1])) {
      const m = at(URL_RE, src, i);
      if (m) {
        let u = m[0]; while (/[.,;:!?'"\]}]$/.test(u) || (u.endsWith(')') && (u.match(/\(/g) || []).length < (u.match(/\)/g) || []).length)) u = u.slice(0, -1);
        if (safeUrl(u)) { push({ t: 'link', href: u, children: [{ t: 'text', v: u }] }); i += u.length; continue; }
      }
    }
    if (nest && (c === '*' || c === '_' || (c === '~' && src[i + 1] === '~'))) {
      let n = 1; while (src[i + n] === c && n < 3) n++;
      if (c === '~') n = n >= 2 ? 2 : 1;
      const marker = c.repeat(n), after = src[i + n];
      const okOpen = n >= (c === '~' ? 2 : 1) && !isSpace(after) && !(c === '_' && isWord(src[i - 1]));
      const close = okOpen ? findClose(src, i + n, marker) : -1;
      if (close > 0) {
        const kids = parseInline(src.slice(i + n, close), depth + 1);
        push(c === '~' ? { t: 'del', children: kids } : n === 3 ? { t: 'strong', children: [{ t: 'em', children: kids }] } : { t: n === 2 ? 'strong' : 'em', children: kids });
        i = close + n; continue;
      }
      buf += marker; i += n; continue;
    }
    buf += c; i++;
  }
  flush();
  return out;
}

// ----------------------------------------------------------------------------------------------------------- block
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = []; let cur = '';
  for (let k = 0; k < s.length; k++) {
    if (s[k] === '\\' && s[k + 1] === '|') { cur += '|'; k++; }
    else if (s[k] === '|') { cells.push(cur.trim()); cur = ''; }
    else cur += s[k];
  }
  cells.push(cur.trim());
  return cells;
}
const tableStarts = (lines, i) => lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && SEP_RE.test(lines[i + 1]) && splitRow(lines[i]).length === splitRow(lines[i + 1]).length;
const startsBlock = (lines, i) => FENCE_RE.test(lines[i]) || HEADING_RE.test(lines[i]) || HR_RE.test(lines[i]) || QUOTE_RE.test(lines[i]) || LIST_RE.test(lines[i]) || tableStarts(lines, i);

function parseList(lines, i, depth) {
  const first = LIST_RE.exec(lines[i]), base = first[1].length, ordered = isOrdered(first[2]);
  const node = { t: 'list', ordered, start: ordered ? parseInt(first[2], 10) : 1, items: [] };
  const sibling = (l) => { const m = LIST_RE.exec(l); return m && !HR_RE.test(l) && m[1].length >= base && m[1].length < base + 2 && isOrdered(m[2]) === ordered; };
  while (i < lines.length && sibling(lines[i])) {
    const m = LIST_RE.exec(lines[i]), rest = lines[i].slice(m[1].length + m[2].length);
    const contentIndent = m[1].length + m[2].length + Math.min(rest.length - rest.trimStart().length, 4);
    const body = [m[3]]; i++;
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) { // a blank line stays inside the item only when indented content follows
        let k = i; while (k < lines.length && !lines[k].trim()) k++;
        if (k < lines.length && indentOf(lines[k]) >= base + 2) { body.push(''); i++; continue; }
        break;
      }
      if (indentOf(l) >= base + 2) { body.push(l.slice(Math.min(indentOf(l), contentIndent))); i++; continue; }
      break;
    }
    let task = null; const t = /^\[( |x|X)\]\s+(.*)$/s.exec(body[0]);
    if (t) { task = t[1] !== ' '; body[0] = t[2]; }
    node.items.push({ task, blocks: parseBlocks(body, depth + 1) });
    let k = i; while (k < lines.length && !lines[k].trim()) k++;
    if (k > i && k < lines.length && sibling(lines[k])) i = k; // loose list: blank line between items
  }
  return { node, next: i };
}

function parseBlocks(lines, depth) {
  const out = []; let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (depth > MAX_DEPTH) { out.push({ t: 'p', inl: [{ t: 'text', v: lines.slice(i).join('\n').trim() }] }); break; } // absurd nesting: show as text
    let m;
    if ((m = FENCE_RE.exec(line))) {
      const ch = m[2][0], close = new RegExp(`^\\s{0,3}${ch === '`' ? '`' : '~'}{${m[2].length},}\\s*$`), body = []; i++;
      while (i < lines.length && !close.test(lines[i])) { body.push(lines[i].slice(Math.min(m[1].length, indentOf(lines[i])))); i++; }
      i++; out.push({ t: 'code', lang: m[3] || '', text: body.join('\n') }); continue;
    }
    if (HR_RE.test(line)) { out.push({ t: 'hr' }); i++; continue; }
    if ((m = HEADING_RE.exec(line))) { out.push({ t: 'h', level: m[1].length, inl: parseInline(m[2].replace(/\s+#+\s*$/, '').trim()) }); i++; continue; }
    if (QUOTE_RE.test(line)) { const inner = []; while (i < lines.length && (m = QUOTE_RE.exec(lines[i]))) { inner.push(m[1]); i++; } out.push({ t: 'quote', blocks: parseBlocks(inner, depth + 1) }); continue; }
    if (LIST_RE.test(line)) { const r = parseList(lines, i, depth); out.push(r.node); i = r.next; continue; }
    if (tableStarts(lines, i)) {
      const head = splitRow(line), align = splitRow(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : ''));
      const rows = []; i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) { const r = splitRow(lines[i++]); rows.push(head.map((_, c) => parseInline(r[c] ?? ''))); }
      out.push({ t: 'table', align, head: head.map((h) => parseInline(h)), rows }); continue;
    }
    const buf = [line.trim()]; i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) buf.push(lines[i++].trim());
    out.push({ t: 'p', inl: parseInline(buf.join('\n')) });
  }
  return out;
}

export function parseMarkdown(text) {
  let s = String(text ?? '').replace(/\r\n?/g, '\n'), truncated = false;
  if (s.length > MAX_CHARS) { s = s.slice(0, MAX_CHARS); truncated = true; }
  return { blocks: parseBlocks(s.split('\n'), 0), truncated };
}

// -------------------------------------------------------------------------------------------------------------- DOM
/** Builds a <div class="md"> from text. copy:true adds a "Salin" button to code blocks. */
export function renderMarkdown(text, { doc = globalThis.document, copy = false } = {}) {
  const { blocks, truncated } = parseMarkdown(text);
  const mk = (tag, cls) => { const e = doc.createElement(tag); if (cls) e.className = cls; return e; };
  const inline = (nodes, parent) => {
    for (const n of nodes) {
      if (n.t === 'text') parent.appendChild(doc.createTextNode(n.v));
      else if (n.t === 'br') parent.appendChild(mk('br'));
      else if (n.t === 'code') { const e = mk('code'); e.textContent = n.v; parent.appendChild(e); }
      else if (n.t === 'link') {
        const a = mk('a'); a.setAttribute('href', n.href); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer nofollow');
        inline(n.children, a); parent.appendChild(a);
      } else { const e = mk({ strong: 'strong', em: 'em', del: 'del' }[n.t]); inline(n.children, e); parent.appendChild(e); }
    }
  };
  const block = (b, parent) => {
    if (b.t === 'p') { const e = mk('p'); inline(b.inl, e); parent.appendChild(e); }
    else if (b.t === 'h') { const e = mk(`h${Math.min(b.level + 2, 6)}`, 'md-h'); inline(b.inl, e); parent.appendChild(e); }
    else if (b.t === 'hr') parent.appendChild(mk('hr'));
    else if (b.t === 'quote') { const e = mk('blockquote'); b.blocks.forEach((x) => block(x, e)); parent.appendChild(e); }
    else if (b.t === 'code') {
      const box = mk('div', 'md-code'), pre = mk('pre'), code = mk('code'), bar = mk('div', 'md-code-bar');
      code.textContent = b.text; pre.appendChild(code);
      const lang = mk('span'); lang.textContent = b.lang; bar.appendChild(lang);
      if (copy) {
        const btn = mk('button'); btn.setAttribute('type', 'button'); btn.textContent = 'Salin';
        btn.addEventListener('click', () => { Promise.resolve(globalThis.navigator?.clipboard?.writeText(b.text)).then(() => { btn.textContent = 'Tersalin ✓'; setTimeout(() => { btn.textContent = 'Salin'; }, 1500); }).catch(() => {}); });
        bar.appendChild(btn);
      }
      if (b.lang || copy) box.appendChild(bar);
      box.appendChild(pre); parent.appendChild(box);
    } else if (b.t === 'list') {
      const e = mk(b.ordered ? 'ol' : 'ul');
      if (b.ordered && b.start !== 1) e.setAttribute('start', String(b.start));
      for (const it of b.items) {
        const li = mk('li', it.task === null ? '' : 'md-task');
        if (it.task !== null) { const cb = mk('input'); cb.setAttribute('type', 'checkbox'); cb.setAttribute('disabled', ''); if (it.task) cb.setAttribute('checked', ''); li.appendChild(cb); }
        it.blocks.forEach((x) => block(x, li)); e.appendChild(li);
      }
      parent.appendChild(e);
    } else if (b.t === 'table') {
      const wrap = mk('div', 'md-table'), table = mk('table'), thead = mk('thead'), tbody = mk('tbody'), hr = mk('tr');
      const cell = (tag, nodes, c) => { const e = mk(tag); inline(nodes, e); if (b.align[c]) e.style.textAlign = b.align[c]; return e; };
      b.head.forEach((h, c) => hr.appendChild(cell('th', h, c))); thead.appendChild(hr);
      for (const r of b.rows) { const tr = mk('tr'); r.forEach((x, c) => tr.appendChild(cell('td', x, c))); tbody.appendChild(tr); }
      table.appendChild(thead); table.appendChild(tbody); wrap.appendChild(table); parent.appendChild(wrap);
    }
  };
  const root = mk('div', 'md');
  blocks.forEach((b) => block(b, root));
  if (truncated) { const p = mk('p', 'md-note'); p.textContent = '… teks dipotong karena terlalu panjang.'; root.appendChild(p); }
  return root;
}
