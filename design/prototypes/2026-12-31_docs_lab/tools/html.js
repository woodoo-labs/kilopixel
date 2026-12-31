// A small HTML parser: enough for the docs pages (well-formed, hand-written). Returns a tree of {tag, attrs, kids, line} and strings.
const VOID = new Set(['meta', 'link', 'input', 'br', 'img', 'hr']);
function parse(src) {
  const root = { tag: '#root', attrs: {}, kids: [], line: 1 };
  const stack = [root];
  let i = 0;
  const lineOf = (() => { let last = 0, line = 1; return (p) => { while (last < p) { if (src[last++] === '\n') line++; } return line; }; })();
  while (i < src.length) {
    const top = stack[stack.length - 1];
    if (src.startsWith('<!--', i)) {
      const e = src.indexOf('-->', i); const end = e < 0 ? src.length : e + 3;
      top.kids.push({ tag: '#comment', text: src.slice(i + 4, end - 3).trim(), attrs: {}, kids: [], line: lineOf(i) }); i = end; continue;
    }
    if (src.startsWith('<!', i)) { i = src.indexOf('>', i) + 1; continue; }
    const close = /^<\/([\w-]+)\s*>/.exec(src.slice(i, i + 60));
    if (close) {
      let k = stack.length - 1; while (k > 0 && stack[k].tag !== close[1]) k--;
      if (k > 0) stack.length = k; i += close[0].length; continue;
    }
    const open = /^<([a-zA-Z][\w-]*)/.exec(src.slice(i, i + 60));
    if (open) {
      const node = { tag: open[1].toLowerCase(), attrs: {}, kids: [], line: lineOf(i), pos: i };
      i += open[0].length;
      for (;;) {
        while (/\s/.test(src[i])) i++;
        if (src[i] === '>') { i++; break; }
        if (src.startsWith('/>', i)) { i += 2; node.self = true; break; }
        const n = /^[^\s=>\/]+/.exec(src.slice(i, i + 100)); if (!n) { i++; continue; }
        i += n[0].length; while (/\s/.test(src[i])) i++;
        if (src[i] === '=') { i++; while (/\s/.test(src[i])) i++; const q = src[i];
          if (q === '"' || q === '\'') { const e = src.indexOf(q, i + 1); node.attrs[n[0]] = decode(src.slice(i + 1, e)); i = e + 1; }
          else { const v = /^[^\s>]+/.exec(src.slice(i))[0]; node.attrs[n[0]] = v; i += v.length; } }
        else node.attrs[n[0]] = '';
      }
      top.kids.push(node);
      if (node.tag === 'script' || node.tag === 'style') { const e = src.indexOf('</' + node.tag, i); node.kids.push(src.slice(i, e)); i = src.indexOf('>', e) + 1; continue; }
      if (!VOID.has(node.tag) && !node.self) stack.push(node);
      continue;
    }
    let e = src.indexOf('<', i + 1); if (e < 0) e = src.length;
    top.kids.push(src.slice(i, e)); lineOf(i); i = e;
  }
  return root;
}
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&minus;/g, '−').replace(/&deg;/g, '°').replace(/&times;/g, '×').replace(/&hellip;/g, '…').replace(/&amp;/g, '&');
const text = (n) => typeof n === 'string' ? decode(n) : n.tag === '#comment' ? '' : n.kids.map(text).join('');
const md = (n) => typeof n === 'string' ? decode(n) : n.tag === '#comment' ? '' : n.tag === 'code' ? '`' + text(n) + '`' : n.tag === 'strong' ? '**' + n.kids.map(md).join('') + '**' : n.tag === 'a' ? '[' + n.kids.map(md).join('') + '](' + (n.attrs.href || '') + ')' : n.kids.map(md).join('');
const all = (n, f, out = []) => { if (typeof n === 'string') return out; if (f(n)) out.push(n); n.kids.forEach((k) => all(k, f, out)); return out; };
const cls = (n, c) => typeof n !== 'string' && (n.attrs.class || '').split(/\s+/).includes(c);
module.exports = { parse, text, md, all, cls, decode };
