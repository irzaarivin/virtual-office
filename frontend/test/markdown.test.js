import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown, parseInline, renderMarkdown, safeUrl } from '../public/js/markdown.js';

const blocks = (t) => parseMarkdown(t).blocks;
const inl = (t) => parseInline(t);
const kinds = (nodes) => nodes.map((n) => n.t);
const text = (nodes) => nodes.map((n) => n.v ?? text(n.children ?? [])).join('');

class FakeEl { // just enough DOM to render into, with no HTML parsing anywhere
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.style = {}; this.className = ''; }
  appendChild(c) { this.children.push(c); return c; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener() {}
  set textContent(v) { this.children = [{ text: String(v) }]; }
}
const doc = { createElement: (t) => new FakeEl(t), createTextNode: (t) => ({ text: t }) };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = (n) => (n.text !== undefined ? esc(n.text) : `<${n.tag}${n.className ? ` class="${n.className}"` : ''}${Object.entries(n.attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}>${n.children.map(html).join('')}</${n.tag}>`);
const render = (t, o) => renderMarkdown(t, { doc, ...o });
const attrsIn = (n, acc = []) => { if (n.tag) { Object.entries(n.attrs).forEach(([k, v]) => acc.push([n.tag, k, v])); n.children.forEach((c) => attrsIn(c, acc)); } return acc; };
const tagsIn = (n, acc = new Set()) => { if (n.tag) { acc.add(n.tag); n.children.forEach((c) => tagsIn(c, acc)); } return acc; };

test('blocks: headings, paragraphs, rules, quotes, code fences', () => {
  const b = blocks('# Judul ##\n\nParagraf satu\nbaris dua\n\n---\n\n> kutipan\n> lanjut\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\n### Kecil');
  assert.deepEqual(b.map((x) => x.t), ['h', 'p', 'hr', 'quote', 'code', 'h']);
  assert.equal(b[0].level, 1); assert.equal(text(b[0].inl), 'Judul');
  assert.deepEqual(kinds(b[1].inl), ['text', 'br', 'text'], 'single newline = line break, like a chat');
  assert.equal(b[3].blocks[0].t, 'p');
  assert.deepEqual([b[4].lang, b[4].text], ['js', 'const a = 1;\n\nconst b = 2;']);
  for (const hr of ['---', '***', '___', '* * *', '- - -']) assert.deepEqual(blocks(hr).map((x) => x.t), ['hr'], hr);
});

test('lists: nested, numbered, task items, code and paragraphs inside items, loose lists', () => {
  const [list] = blocks('1. Langkah satu\n   - sub a\n   - sub b\n2. Langkah dua:\n   ```bash\n   npm test\n   ```\n3. Terakhir');
  assert.equal(list.ordered, true); assert.equal(list.items.length, 3);
  assert.deepEqual(list.items[0].blocks.map((x) => x.t), ['p', 'list']); assert.equal(list.items[0].blocks[1].items.length, 2);
  assert.deepEqual(list.items[1].blocks.map((x) => x.t), ['p', 'code']); assert.equal(list.items[1].blocks[1].text, 'npm test');
  const [tasks] = blocks('- [x] selesai\n- [ ] belum');
  assert.deepEqual(tasks.items.map((i) => i.task), [true, false]);
  assert.equal(blocks('- a\n\n- b\n\n- c')[0].items.length, 3, 'blank lines between items keep one list');
  assert.deepEqual(blocks('Daftar:\n- a\n- b').map((x) => x.t), ['p', 'list'], 'a list may interrupt a paragraph');
  assert.equal(blocks('5. lima\n6. enam')[0].start, 5);
  assert.deepEqual(blocks('- a\n* b').map((x) => x.t), ['list', 'list'].slice(0, 1).concat(blocks('- a\n* b').length > 1 ? ['list'] : []), 'a different bullet may continue or restart; never crashes');
});

test('inline formatting', () => {
  const n = inl('**tebal** dan *miring* dan ~~coret~~ dan `kode` dan ***keduanya***');
  assert.deepEqual(kinds(n).filter((k) => k !== 'text'), ['strong', 'em', 'del', 'code', 'strong']);
  assert.equal(n.at(-1).children[0].t, 'em');
  assert.deepEqual(kinds(inl('snake_case_name dan 2 * 3 * 4')), ['text'], 'not emphasis');
  assert.deepEqual(inl('\\*bukan miring\\*'), [{ t: 'text', v: '*bukan miring*' }]);
  assert.equal(inl('`` a ` b ``')[0].v, 'a ` b');
  assert.deepEqual(kinds(inl('**tebal *dan miring* lagi**')[0].children), ['text', 'em', 'text']);
  assert.deepEqual(kinds(inl('`*bukan miring*`')), ['code']);
  assert.deepEqual(kinds(inl('*tidak ditutup')), ['text']);
});

test('links: only http(s)/mailto; bare URLs and autolinks; images become links; unsafe ones become plain text', () => {
  assert.equal(safeUrl('https://a.dev/x?y=1'), 'https://a.dev/x?y=1');
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>', 'vbscript:x', '/relatif', 'ftp://x', 'https://a b', ' javascript:x']) assert.equal(safeUrl(bad), null, bad);
  const l = inl('lihat [docs](https://x.dev/a "judul") dan https://y.dev/b. juga <https://z.dev> serta (https://w.dev/c)');
  const links = l.filter((n) => n.t === 'link');
  assert.deepEqual(links.map((n) => n.href), ['https://x.dev/a', 'https://y.dev/b', 'https://z.dev', 'https://w.dev/c']);
  assert.deepEqual(inl('[klik](javascript:alert(1))'), [{ t: 'text', v: 'klik' }]);
  assert.deepEqual(kinds(inl('[x](/lokal)')), ['text']);
  const img = inl('![logo](https://a.dev/l.png)')[0];
  assert.equal(img.t, 'link'); assert.match(text([img]), /logo/);
  assert.equal(inl('[wiki](https://en.wikipedia.org/wiki/Foo_(bar))')[0].href, 'https://en.wikipedia.org/wiki/Foo_(bar)');
});

test('tables: header, alignment, escaped pipes, short rows', () => {
  const [t] = blocks('| Nama | Nilai |\n|:--|--:|\n| a \\| b | `x` |\n| c |');
  assert.equal(t.t, 'table'); assert.deepEqual(t.align, ['left', 'right']);
  assert.equal(text(t.rows[0][0]), 'a | b'); assert.equal(t.rows[0][1][0].t, 'code');
  assert.equal(t.rows[1].length, 2, 'short rows are padded');
  assert.deepEqual(blocks('a | b\nc').map((x) => x.t), ['p'], 'no separator row = not a table');
});

test('DOM output: formatted, links hardened, checkboxes inert', () => {
  const h = html(render('## Hasil\n\n**Selesai**: lihat [PR](https://x.dev/1).\n\n- [x] tes\n- butir\n\n```bash\nnpm test\n```', { copy: true }));
  assert.match(h, /<h4 class="md-h">Hasil<\/h4>/); assert.match(h, /<strong>Selesai<\/strong>/);
  assert.match(h, /<a href="https:\/\/x\.dev\/1" target="_blank" rel="noopener noreferrer nofollow">PR<\/a>/);
  assert.match(h, /<input type="checkbox" disabled="" checked="">/);
  assert.match(h, /<pre><code>npm test<\/code><\/pre>/); assert.match(h, />Salin</);
  assert.doesNotMatch(html(render('```\nx\n```')), /Salin/, 'copy button only when asked');
});

test('SECURITY: raw HTML and script URLs are never turned into elements or links', () => {
  const evil = ['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '<iframe src="https://evil"></iframe>', '<a href="javascript:alert(1)">x</a>', '[x](javascript:alert(1))', '![x](javascript:alert(1))', '<svg onload=alert(1)>', '`<b>`', '```html\n<script>alert(1)</script>\n```', '| <img onerror=x> |\n|--|\n| <b> |', '> <script>', '# <img src=x>', '- <video>'];
  for (const e of evil) {
    const tree = render(e), tags = tagsIn(tree);
    for (const bad of ['img', 'script', 'iframe', 'svg', 'video', 'b']) assert.ok(!tags.has(bad), `${bad} from ${JSON.stringify(e)}`);
    for (const [el, k, v] of attrsIn(tree)) { assert.ok(!/^on/i.test(k), `${k} on <${el}> from ${JSON.stringify(e)}`); if (k === 'href') assert.match(v, /^(https?:|mailto:)/i, e); }
  }
  assert.match(html(render('<img src=x onerror=alert(1)>')), /&lt;img src=x onerror=alert\(1\)>/, 'shown as visible text');
});

test('limits: huge input is cut; adversarial input stays fast and never throws', () => {
  const big = parseMarkdown('x'.repeat(30000)); assert.equal(big.truncated, true);
  assert.match(html(render('x'.repeat(30000))), /dipotong/);
  const cases = ['*a '.repeat(6000), '> '.repeat(5000) + 'x', Array.from({ length: 400 }, (_, i) => ' '.repeat(i * 2) + '- x').join('\n'), '['.repeat(4000), '`'.repeat(5000), '**'.repeat(5000), '![a](' + '('.repeat(3000), '| a |\n|--|\n' + '| b |\n'.repeat(2000)];
  for (const c of cases) { const t = Date.now(); assert.doesNotThrow(() => render(c)); assert.ok(Date.now() - t < 3000, `slow: ${c.slice(0, 12)}`); }
});

test('a realistic Codex answer renders as intended', () => {
  const answer = 'Saya menambahkan **endpoint login** di `src/auth.js:42`.\n\n## Perubahan\n1. Tambah `POST /login`\n2. Hash kata sandi dengan scrypt:\n   ```js\n   await scrypt(pw, salt, 64)\n   ```\n\n| File | Status |\n|---|---|\n| `auth.js` | baru |\n\nJalankan `npm test` untuk memeriksa.';
  const b = blocks(answer);
  assert.deepEqual(b.map((x) => x.t), ['p', 'h', 'list', 'table', 'p']);
  assert.equal(b[2].items[1].blocks[1].lang, 'js');
});
