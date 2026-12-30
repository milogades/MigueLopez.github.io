// Conversores: cada uno recibe un archivo y devuelve { md, images, scans }.
// images: [{ name, blob }]   scans: páginas o imágenes sin texto, para el OCR.
const Convert = (() => {
  const MD = 'md markdown mdx mkd'.split(' ');
  const CODE = { json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'ini', js: 'js', mjs: 'js', ts: 'ts', jsx: 'jsx', tsx: 'tsx', css: 'css', scss: 'scss', py: 'python', java: 'java', php: 'php', sql: 'sql', sh: 'bash', c: 'c', cpp: 'cpp', cs: 'csharp', go: 'go', rs: 'rust', rb: 'ruby', kt: 'kotlin', swift: 'swift', vue: 'vue', svelte: 'svelte' };
  const IMG = 'png jpg jpeg webp gif'.split(' ');
  const AUDIO = 'mp3 wav m4a ogg oga opus webm flac aac mp4 mov'.split(' ');
  const SHEET = 'xlsx xls xlsm xlsb ods'.split(' ');
  const OLD = {
    doc: 'Es un Word antiguo (.doc). Ábrelo en Word o LibreOffice y guárdalo como .docx.',
    ppt: 'Es un PowerPoint antiguo (.ppt). Guárdalo como .pptx.',
    pages: 'Es un documento de Pages. Expórtalo a Word o PDF.',
    numbers: 'Es una hoja de Numbers. Expórtala a Excel.',
    key: 'Es una presentación de Keynote. Expórtala a PowerPoint.',
    heic: 'Las fotos HEIC no se pueden abrir aquí. Conviértela a JPG.'
  };

  const ext = n => (n.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  const base = n => n.replace(/\.[^.]+$/, '');
  const slug = n => base(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 50) || 'doc';
  const tidy = s => s.replace(/\r/g, '').replace(/[ \t]+(?=\n|$)/g, (m, i, t) => m.startsWith('  ') && /\S/.test(t[i - 1] || '') && /[^\n]/.test(t[i + m.length + 1] || '') ? '  ' : '').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  const fence = (code, lang) => { const f = '`'.repeat(Math.max(3, ...(code.match(/`+/g) || []).map(x => x.length + 1))); return `${f}${lang}\n${code.replace(/\n+$/, '')}\n${f}\n`; };
  // Solo se escapa lo que Markdown interpretaría: asteriscos, guiones bajos sueltos, etiquetas y enlaces
  const esc = s => s.replace(/([\\*`])/g, '\\$1').replace(/<(?=[a-z/!?])/gi, '\\<').replace(/(^|[^\p{L}\p{N}])(_+)(?=\S)|(\S)(_+)(?![\p{L}\p{N}_])/gu, m => m.replace(/_/g, '\\_')).replace(/\[(?=[^\]\n]*\][([:])/g, '\\[');
  const escLine = t => t.replace(/^(\s*)(#{1,6}\s|>|[-+](?=\s)|={3,}|-{3,}|~{3,})/, '$1\\$2').replace(/^(\s*\d+)([.)]\s)/, '$1\\$2');

  function table(rows) {
    rows = rows.filter(r => r.some(c => String(c ?? '').trim()));
    if (!rows.length) return '';
    const n = rows.reduce((m, r) => { let k = r.length; while (k && !String(r[k - 1] ?? '').trim()) k--; return Math.max(m, k); }, 0);
    const line = r => '| ' + Array.from({ length: n }, (_, i) => String(r[i] ?? '').trim().replace(/\\?\|/g, '\\|').replace(/\s*\n\s*/g, '<br>')).join(' | ') + ' |';
    return [line(rows[0]), '|' + ' --- |'.repeat(n), ...rows.slice(1).map(line)].join('\n') + '\n';
  }

  async function decode(blob) {
    const b = new Uint8Array(await blob.arrayBuffer());
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
    catch { return new TextDecoder('windows-1252').decode(b); }
  }

  /* ---------- HTML ---------- */
  const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
  td.use(turndownPluginGfm.taskListItems);
  td.escape = t => escLine(esc(t));
  td.addRule('s', { filter: ['del', 's', 'strike'], replacement: c => c.trim() ? `~~${c}~~` : c });
  td.addRule('a', { filter: n => n.nodeName === 'A' && n.getAttribute('href'), replacement(c, n) {
    const h = n.getAttribute('href').trim(), t = c.replace(/\s*\n\s*/g, ' ').replace(/^#+ /, '').trim();
    if (!t || /^(javascript|data|vbscript):/i.test(h.replace(/[\s\0-\x1f]/g, ''))) return t;
    const w = c.match(/^\s*/)[0] && ' ', e = c.match(/\s*$/)[0] && ' ';
    return `${w}[${t}](${h.replace(/[ <>]/g, encodeURIComponent).replace(/[()]/g, m => m === '(' ? '%28' : '%29')})${e}`;
  } });
  td.addRule('note', { filter: n => n.nodeName === 'SUP' && n.dataset.fn, replacement: (c, n) => `[^${n.dataset.fn}]` });
  td.remove(['script', 'style', 'noscript', 'iframe', 'template', 'button', 'form', 'svg', 'head', 'title']);
  td.addRule('li', { filter: 'li', replacement(c, node) {
    const p = node.parentNode, ol = p.nodeName === 'OL';
    const mark = ol ? (Number(p.getAttribute('start') || 1) + [...p.children].indexOf(node)) + '. ' : '- ';
    return mark + c.trim().replace(/\n{2,}(?=\s*(-|\d+\.) )/g, '\n').replace(/\n/g, '\n' + ' '.repeat(mark.length)) + (node.nextSibling ? '\n' : '');
  } });
  // Dentro de una celda no caben títulos ni listas de Markdown
  const cell = x => {
    if (x.querySelector('table')) { x = x.cloneNode(true); for (let t; (t = [...x.querySelectorAll('table')].find(t => !t.querySelector('table')));) { const d = x.ownerDocument.createElement('div'); d.innerHTML = [...t.rows].map(r => `<p>${[...r.cells].map(c => c.innerHTML.trim()).filter(Boolean).join(' ')}</p>`).join(''); t.replaceWith(d); } }
    return inCell(x.innerHTML);
  };
  const inCell = h => td.turndown(h || ' ').trim().replace(/^#{1,6} (.+)$/gm, (_, t) => /^\*\*/.test(t) ? t : `**${t}**`).replace(/^(\s*)- /gm, '• ');
  td.addRule('table', { filter: 'table', replacement(c, node) {
    const rows = [...node.rows].map(() => []);
    [...node.rows].forEach((r, i) => { let k = 0; for (const x of r.cells) {
      while (rows[i][k] !== undefined) k++;
      const w = Math.min(50, x.colSpan), h = Math.min(x.rowSpan || rows.length, rows.length - i);
      for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) rows[i + a][k + b] = '';
      rows[i][k] = cell(x); k += w;
    } });
    if (rows.every(r => r.length < 2)) return '\n\n' + rows.map(r => r[0] || '').join('\n\n') + '\n\n';
    return '\n\n' + table(rows) + '\n';
  } });
  td.addRule('img', { filter: 'img', replacement(c, n) {
    const src = n.getAttribute('src') || '';
    return !src || src.startsWith('data:') ? '' : `![${(n.getAttribute('alt') || '').replace(/[\n[\]]/g, ' ').trim()}](${src.replace(/ /g, '%20').replace(/[()]/g, m => m === '(' ? '%28' : '%29')})`;
  } });

  function html(src, { url, article, upload } = {}) {
    const doc = new DOMParser().parseFromString(src, 'text/html');
    const title = doc.title.trim();
    if (upload) { const c = doc.querySelector('link[rel=canonical]')?.getAttribute('href'); if (/^https?:/.test(c || '')) url = c; article = article && !!doc.querySelector('nav,article,main'); }
    if (url) {
      const b = doc.querySelector('base[href]')?.getAttribute('href');
      let root = url; try { if (b) root = new URL(b, url).href; } catch {}
      for (const [sel, at] of [['a[href]', 'href'], ['img', 'src']]) for (const el of doc.querySelectorAll(sel)) {
        const v = (at === 'src' && (el.getAttribute('data-src') || el.getAttribute('data-lazy-src'))) || el.getAttribute(at);
        if (v) try { el.setAttribute(at, new URL(v, root).href); } catch {}
      }
    }
    let body = doc.body.innerHTML, head = '';
    if (article) {
      // Readability completa los enlaces relativos con la dirección de esta app: se protegen y luego se devuelven
      const REL = 'https://rel.invalid/?u=';
      if (!url) for (const [sel, at] of [['a[href]', 'href'], ['img[src]', 'src']]) for (const el of doc.querySelectorAll(sel)) { const v = el.getAttribute(at); if (!/^[a-z][\w+.-]*:/i.test(v)) el.setAttribute(at, REL + encodeURIComponent(v)); }
      let a = null; try { a = new Readability(doc.cloneNode(true)).parse(); } catch {}
      if (a?.content && a.textContent.trim().length > 200) { body = a.content; head = `# ${a.title || title}\n\n`; }
      else doc.querySelectorAll('nav,footer,aside,[role=navigation]').forEach(e => e.remove()), body = doc.body.innerHTML;
      body = body.replace(/https:\/\/rel\.invalid\/\?u=([^"]*)/g, (_, v) => decodeURIComponent(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;'));
    }
    let md = td.turndown(body);
    if (!head && title && !/^# /m.test(md)) head = `# ${title}\n\n`;
    if (url && !upload) head += `Fuente: <${url}>\n\n`;
    return { md: head + md, title };
  }

  /* ---------- Word ---------- */
  async function docx(f) {
    const images = [], s = slug(f.name);
    const r = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() }, {
      styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => p > em:fresh", "p[style-name='Quote'] => blockquote > p:fresh", "p[style-name='Intense Quote'] => blockquote > p:fresh", "p[style-name='Block Text'] => blockquote > p:fresh", ...['Source Code', 'HTML Preformatted', 'Code', 'Código'].map(n => `p[style-name='${n}'] => pre:separator('\n')`), "r[style-name='Verbatim Char'] => code", 'strike => s'],
      convertImage: mammoth.images.imgElement(async im => {
        const name = `${s}-${images.length + 1}.${(im.contentType.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/\W.*/, '')}`;
        const i = images.push({ name }) - 1;
        images[i].blob = new Blob([await im.readAsArrayBuffer()], { type: im.contentType });
        return { src: 'imagenes/' + name };
      })
    });
    const doc = new DOMParser().parseFromString(r.value, 'text/html'); let notes = '';
    doc.querySelectorAll('sup > a[href^="#footnote-"],sup > a[href^="#endnote-"]').forEach(a => {
      const n = a.textContent.replace(/\D/g, ''), li = doc.getElementById(a.getAttribute('href').slice(1));
      a.parentNode.dataset.fn = n; if (!li) return;
      li.querySelectorAll('a[href^="#footnote-ref"],a[href^="#endnote-ref"]').forEach(x => x.remove());
      const ol = li.parentNode; notes += `\n\n[^${n}]: ${td.turndown(li.innerHTML).trim().replace(/\n+/g, '\n    ')}`; li.remove(); if (!ol.children.length) ol.remove();
    });
    doc.querySelectorAll('pre').forEach(p => { if (!p.querySelector('code')) { const c = doc.createElement('code'); c.append(...p.childNodes); c.querySelectorAll('br').forEach(b => b.replaceWith('\n')); p.append(c); } });
    return { md: td.turndown(doc.body.innerHTML) + notes, images };
  }

  /* ---------- PDF ---------- */
  async function pdf(f, { onProgress } = {}) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
    let doc;
    try { doc = await pdfjsLib.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise; }
    catch (e) { throw Error(e.name === 'PasswordException' ? 'El PDF tiene contraseña. Quítasela y vuelve a probar.' : 'El PDF está dañado o no se puede leer.'); }
    const pages = [], scans = [];
    for (let p = 1; p <= doc.numPages; p++) {
      onProgress?.(`Página ${p} de ${doc.numPages}`);
      const page = await doc.getPage(p), vp = page.getViewport({ scale: 1 }), h = vp.height;
      const ops = await page.getOperatorList();
      const { items } = await page.getTextContent();
      const lines = []; let cur = null;
      for (const it of items) {
        if (!it.str) continue;
        const [a, b, , , x, y0] = pdfjsLib.Util.transform(vp.transform, it.transform), y = h - y0, size = Math.round(Math.hypot(a, b) * 2) / 2, side = Math.abs(b) > Math.abs(a);
        if (!it.str.trim()) { if (cur) cur.sp = true; continue; }
        let font = ''; try { font = page.commonObjs.get(it.fontName)?.name || ''; } catch {}
        const seg = { s: it.str, x, end: x + it.width, bold: /bold|black|heavy|medi(?!um)/i.test(font), it: /italic|oblique/i.test(font), mono: /mono|courier|consol/i.test(font) };
        if (cur && !side && !cur.side && Math.abs(cur.y - y) < Math.max(cur.size, size) * .45 && x > cur.end - size * 2) {
          const gap = x - cur.end;
          if (gap > size * 1.4) cur.cells.push([seg]);
          else { if (cur.sp || gap > size * .15) seg.s = ' ' + seg.s.trimStart(); cur.cells.at(-1).push(seg); }
          cur.end = seg.end; cur.size = Math.max(cur.size, size);
        } else lines.push(cur = { y, x, size, end: seg.end, cells: [[seg]], page: p, side, rtl: it.dir === 'rtl', edge: y > h * .92 || y < h * .08 });
        cur.sp = false;
      }
      for (const l of lines) if (l.rtl) l.cells = l.cells.map(c => c.reverse().map((s, i) => ({ ...s, s: (i ? ' ' : '') + s.s.trim() }))).reverse();
      const chars = lines.reduce((n, l) => n + raw(l).length, 0);
      const pic = ops.fnArray.some(o => [pdfjsLib.OPS.paintImageXObject, pdfjsLib.OPS.paintInlineImageXObject, pdfjsLib.OPS.paintJpegXObject].includes(o));
      if (chars < 20 && pic) scans.push({ page: p, render: () => renderPage(page) });
      pages.push(lines); page.cleanup();
    }
    // Encabezados y pies que se repiten en casi todas las páginas
    const key = l => raw(l).replace(/\d+/g, '#'), seen = {};
    if (pages.length > 2) pages.forEach(ls => new Set(ls.filter(l => l.edge).map(key)).forEach(k => seen[k] = (seen[k] || 0) + 1));
    const all = pages.map(ls => ls.filter(l => !(l.edge && seen[key(l)] > pages.length * .6)));
    // Tamaño del texto normal y niveles de título
    const count = {}; all.flat().forEach(l => count[l.size] = (count[l.size] || 0) + raw(l).length);
    const body = +Object.keys(count).sort((a, b) => count[b] - count[a])[0] || 11;
    const level = l => !l.side && l.size > body * 1.12 ? l.size : 0;
    // Interlineado habitual, para saber dónde acaba un párrafo
    const gaps = all.flatMap(ls => ls.slice(1).map((l, i) => l.size === body && ls[i].size === body ? (ls[i].y - l.y) / body : 0)).filter(g => g > .9 && g < 2.2).sort((a, b) => a - b);
    const lead = Math.max(1.1, gaps[gaps.length * .4 | 0] || 1.3);
    const out = [];
    all.forEach((ls, i) => {
      if (scans.some(s => s.page === i + 1)) out.push(`<!-- página ${i + 1}: escaneada -->`);
      out.push(...blocks(ls, body, level, lead));
    });
    // Los tamaños de letra usados en títulos pasan a niveles 1 a 6, sin saltos
    const used = [...new Set(out.map(t => +(t.match(/^\u0001([\d.]+)/)?.[1] || 0)).filter(Boolean))].sort((a, b) => b - a).filter((v, i, a) => !i || a[i - 1] - v > v * .04 || v < body * 1.05);
    const lvl = v => Math.min(6, Math.max(1, used.filter(u => u >= v * .96).length));
    out.forEach((t, i) => out[i] = t.replace(/^\u0001([\d.]+) /, (_, v) => '#'.repeat(lvl(+v)) + ' '));
    // Un párrafo cortado por el salto de página se vuelve a unir
    return { md: out.join('\n\n').replace(/^(?![#|>-])(.*[a-záéíóúñ,])\n\n(?=[a-záéíóúñ])/gm, '$1 '), scans };
  }
  const raw = l => l.cells.map(c => c.map(s => s.s).join('')).join(' ').trim();
  const BUL = /^[•●○◦▪■‣∙·–—*-]\s+|^[\uf0b7\uf0a7o]\s+/, NUM = /^(\d{1,3}|[a-z])[.)]\s+/;
  function rich(segs, plain) {
    if (plain) return esc(segs.map(s => s.s).join('').trim());
    const runs = [];
    for (const s of segs) { const st = s.mono ? '`' : (s.bold ? '**' : '') + (s.it ? '*' : ''); runs.at(-1)?.st === st ? runs.at(-1).t += s.s : runs.push({ st, t: s.s }); }
    return runs.map(({ st, t }) => { const m = t.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] ? m[1] + st + (st === '`' ? m[2] : esc(m[2])) + [...st].reverse().join('') + m[3] : t; }).join('').trim();
  }
  function blocks(ls, body, level, lead) {
    const out = []; let para = null, prev = null;
    const flush = () => { if (para) out.push(para.lv && para.t.length > 200 ? para.t.replace(/^\u0001[\d.]+ /, '') : para.lv || para.list ? para.t : para.t.replace(/^(#{1,6} |>|[-+] )/, '\\$1')); para = null; };
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i], t = raw(l);
      const bullet = BUL.test(t), num = t.match(NUM);
      // Tabla: dos o más líneas seguidas con varias celdas que empiezan a la misma altura
      if (l.cells.length > 1 && !bullet && !num) {
        let j = i; while (ls[j + 1]?.cells.length > 1 && l.y > ls[j + 1].y) j++;
        const group = ls.slice(i, j + 1), xs = [];
        group.flatMap(g => g.cells.map(c => c[0].x)).sort((a, b) => a - b).forEach(x => { if (!xs.length || x - xs.at(-1) > body * 2) xs.push(x); });
        if (group.length > 1 && xs.length <= Math.max(...group.map(g => g.cells.length)) + 2) {
          flush();
          out.push(table(group.map(g => { const r = Array(xs.length).fill(''); g.cells.forEach(c => { let k = xs.length - 1; while (k && c[0].x < xs[k] - body) k--; r[k] += (r[k] ? ' ' : '') + rich(c, g === group[0]); }); return r; })).trim());
          i = j; prev = null; continue;
        }
      }
      const segs = l.cells.flatMap((c, k) => k ? [{ s: ' ' }, ...c] : c);
      const sub = !bullet && t.length < 90 && /^\d{1,2}(\.\d{1,2})+\.?\s+\p{L}/u.test(t) && !/[.,;:]$/.test(t) && segs.every(s => s.bold || !s.s.trim());
      const lv = (/\p{L}{2}|\d/u.test(t) && level(l)) || (sub ? body : 0), gap = prev ? prev.y - l.y : 0;
      const near = prev && gap > 0 && gap < Math.max(l.size, prev.size) * lead * 1.22 && !(l.x - prev.x > body * .7 && l.x - prev.x < body * 4 && /[.!?:]$/.test(raw(prev)));
      if (lv && t.length < 200 && !(bullet || (num && t.length > 90))) {
        if (para?.lv === lv && !sub && prev && prev.y > l.y && prev.y - l.y < l.size * 1.75) para.t += ' ' + rich(segs, true);
        else { flush(); para = { lv, t: `\u0001${lv} ` + rich(segs, true) }; }
      } else if (bullet || num) {
        const item = (num ? num[0].trim().replace(')', '.') + ' ' : '- ') + rich(segs).replace(/^(\*{0,3}|`)\\?[•●○◦▪■‣∙·–—*\uf0b7\uf0a7o-]\1?\s+/, '$1').replace(num ? NUM : /^$/, '').trim();
        const kind = num ? 'n' : 'b';
        if (para?.list) { while (para.xs.length > 1 && l.x < para.xs.at(-1) - 4) { para.xs.pop(); para.ks.pop(); } if (l.x > para.xs.at(-1) + 8) { para.xs.push(l.x); para.ks.push(kind); } }
        if (para?.list && para.ks.at(-1) === kind) para.t += '\n' + '   '.repeat(para.xs.length - 1) + item; else { flush(); para = { list: true, t: item, xs: [l.x], ks: [kind] }; }
        para.x = l.x;
      } else if (para && !para.lv && near && !(para.list && l.x < para.x + 2)) {
        const s = rich(segs);
        para.t = /[a-záéíóúñ]-$/.test(para.t) && /^[a-záéíóúñ]/.test(s) ? para.t.slice(0, -1) + s : (para.t + ' ' + s).replace(/\*\* \*\*/g, ' ');
      } else { flush(); para = { t: rich(segs) }; }
      prev = l;
    }
    flush();
    return out;
  }
  async function renderPage(page) {
    const v0 = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: Math.min(3, 1800 / Math.max(v0.width, v0.height)) });
    const c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    return new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  }

  /* ---------- Office y OpenDocument (XML dentro de zip) ---------- */
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const kids = (el, ...n) => [...(el?.children || [])].filter(c => n.includes(c.localName));
  const all = (el, n) => [...el.getElementsByTagNameNS('*', n)];
  const openZip = async f => { try { return await JSZip.loadAsync(f); } catch { throw Error('El archivo está dañado o protegido con contraseña.'); } };
  const join = (dir, p) => { const o = p.startsWith('/') ? [] : dir.split('/').filter(Boolean); for (const s of p.split('/')) s === '..' ? o.pop() : s && s !== '.' && o.push(s); return o.join('/'); };
  async function rels(zip, path) {
    const m = path.match(/^(.*\/)?([^/]+)$/), dir = m[1] || '', r = await zip.file(`${dir}_rels/${m[2]}.rels`)?.async('string'), o = {};
    if (r) all(xml(r), 'Relationship').forEach(e => o[e.getAttribute('Id')] = { type: e.getAttribute('Type').split('/').pop(), ext: e.getAttribute('TargetMode') === 'External', to: e.getAttribute('TargetMode') === 'External' ? e.getAttribute('Target') : join(dir, e.getAttribute('Target')) });
    return o;
  }
  const mime = e => 'image/' + ({ jpg: 'jpeg', svg: 'svg+xml' }[e] || e);
  const wrap = (t, m) => t.trim() && m ? t.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, a, b, c) => a + m + b + m + c) : t;

  // Los datos de un gráfico, como tabla
  function chart(d) {
    const vals = el => el ? all(el, 'pt').reduce((o, p) => (o[p.getAttribute('idx')] = kids(p, 'v')[0]?.textContent || '', o), []) : [];
    const ser = all(d, 'ser'), cats = vals(kids(ser[0], 'cat', 'xVal')[0]), cols = ser.map(s => vals(kids(s, 'val', 'yVal')[0])), n = Math.max(0, cats.length, ...cols.map(c => c.length));
    return n ? table([['', ...ser.map(s => vals(kids(s, 'tx')[0])[0] || 'Serie')], ...Array.from({ length: n }, (_, i) => [cats[i] ?? i + 1, ...cols.map(c => c[i] ?? '')])]) : '';
  }

  async function pptx(f) {
    const zip = await openZip(f), images = [], s = slug(f.name), out = [];
    const pres = zip.file('ppt/presentation.xml'); if (!pres) throw Error('No parece un PowerPoint válido.');
    const pr = await rels(zip, 'ppt/presentation.xml'), R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const list = all(xml(await pres.async('string')), 'sldId').map(e => pr[e.getAttributeNS(R, 'id')]?.to).filter(Boolean);
    const para = (p, rl) => kids(p, 'r', 'br', 'fld').map(r => {
      if (r.localName === 'br') return '\n';
      const t = esc(kids(r, 't')[0]?.textContent || ''), rp = kids(r, 'rPr')[0], link = rl[kids(rp, 'hlinkClick')[0]?.getAttributeNS(R, 'id')];
      const m = wrap(t, (rp?.getAttribute('b') === '1' ? '**' : '') || (rp?.getAttribute('i') === '1' ? '*' : ''));
      return link?.ext ? `[${m}](${link.to})` : m;
    }).join('');
    for (let i = 0; i < list.length; i++) {
      const file = zip.file(list[i]); if (!file) continue;
      const rl = await rels(zip, list[i]), d = xml(await file.async('string')); let title = ''; const parts = [];
      const walk = async el => {
        for (const n of kids(el, 'sp', 'pic', 'graphicFrame', 'grpSp', 'AlternateContent', 'Choice')) {
          if (['grpSp', 'AlternateContent', 'Choice'].includes(n.localName)) await walk(n);
          else if (n.localName === 'sp') {
            const ph = all(n, 'ph')[0]?.getAttribute('type'), ps = all(n, 'p').map(p => ({ t: para(p, rl).trim(), l: +(kids(p, 'pPr')[0]?.getAttribute('lvl') || 0), none: kids(kids(p, 'pPr')[0], 'buNone').length })).filter(p => p.t);
            if (['sldNum', 'dt', 'ftr'].includes(ph) || !ps.length) continue;
            if (/title/i.test(ph || '') && !/sub/i.test(ph) && !title) title = ps.map(p => p.t.replace(/\*\*|\n/g, x => x === '\n' ? ' ' : '')).join(' ');
            else if (all(n, 'ph').length && ph !== 'subTitle') parts.push(ps.map(p => p.none ? p.t + '\n' : '  '.repeat(p.l) + '- ' + p.t.replace(/\n/g, ' ')).join('\n'));
            else parts.push(ps.map(p => escLine(p.t)).join('\n\n'));
          } else if (n.localName === 'graphicFrame') {
            const id = (el, a) => zip.file(rl[el?.getAttributeNS(R, a)]?.to || '-')?.async('string');
            const dm = await id(all(n, 'relIds')[0], 'dm'); if (dm) { const t = all(xml(dm), 'pt').filter(p => !['pres', 'parTrans', 'sibTrans'].includes(p.getAttribute('type'))).map(p => all(p, 'p').map(x => para(x, {})).join(' ').trim()).filter(Boolean); if (t.length) parts.push(t.map(x => '- ' + x).join('\n')); }
            const ch = await id(all(n, 'chart')[0], 'id'); if (ch) parts.push(chart(xml(ch)));
            all(n, 'tbl').forEach(t => parts.push(table(all(t, 'tr').map(r => kids(r, 'tc').map(c => all(c, 'p').map(p => para(p, rl)).join('\n'))))));
          }
          else {
            const to = rl[all(n, 'blip')[0]?.getAttributeNS(R, 'embed')]?.to, im = to && zip.file(to), e = to && ext(to);
            if (im && [...IMG, 'svg'].includes(e)) { const name = `${s}-${images.length + 1}.${e}`; images.push({ name, blob: new Blob([await im.async('arraybuffer')], { type: mime(e) }) }); parts.push(`![${(all(n, 'cNvPr')[0]?.getAttribute('descr') || '').replace(/[\n[\]]/g, ' ')}](imagenes/${name})`); }
          }
        }
      };
      await walk(all(d, 'spTree')[0]);
      const np = Object.values(rl).find(r => r.type === 'notesSlide')?.to;
      if (np && zip.file(np)) {
        const nt = all(xml(await zip.file(np).async('string')), 'sp').filter(x => all(x, 'ph')[0]?.getAttribute('type') === 'body').flatMap(x => all(x, 'p').map(p => para(p, {}).trim())).filter(Boolean);
        if (nt.length) parts.push('> **Notas:** ' + nt.join('\n>\n> ').replace(/\n(?!>)/g, '\n> '));
      }
      out.push(`## ${title || 'Diapositiva ' + (i + 1)}\n\n${parts.join('\n\n')}`);
    }
    return { md: out.join('\n\n---\n\n'), images };
  }

  async function odf(f) {
    const zip = await openZip(f), d = zip.file('content.xml'); if (!d) throw Error('El documento OpenDocument no tiene contenido.');
    const doc = xml(await d.async('string')), images = [], s = slug(f.name), st = {}, lists = {};
    const parent = {}; const cls = e => { let n = at(e, 'style-name') || ''; for (let i = 0; parent[n] && i < 5; i++) n = parent[n]; return n.replace(/_20_/g, ' '); };
    all(doc, 'style').forEach(e => { if (/^(P|T)\d+$/.test(at(e, 'name'))) parent[at(e, 'name')] = at(e, 'parent-style-name'); const p = kids(e, 'text-properties')[0], g = n => p && [...p.attributes].find(a => a.localName === n)?.value; st[at(e, 'name')] = (g('font-weight') === 'bold' ? '**' : '') || (g('font-style') === 'italic' ? '*' : ''); });
    const sty = await zip.file('styles.xml')?.async('string');
    [...(sty ? all(xml(sty), 'list-style') : []), ...all(doc, 'list-style')].forEach(e => lists[at(e, 'name')] = !!kids(e, 'list-level-style-number').some(l => at(l, 'level') === '1' && at(l, 'num-format')));
    const pics = [], foot = [], seen = {};
    const inl = n => [...n.childNodes].map(c => {
      if (c.nodeType === 3) return esc(c.data.replace(/\s+/g, ' '));
      switch (c.localName) {
        case 's': return ' '.repeat(+(at(c, 'c') || 1)); case 'tab': return ' '; case 'line-break': return '  \n';
        case 'span': return wrap(inl(c), st[at(c, 'style-name')]);
        case 'a': { const h = at(c, 'href') || ''; return /^(https?|mailto):/i.test(h) ? `[${inl(c)}](${h.replace(/[()]/g, m => m === '(' ? '%28' : '%29')})` : inl(c); }
        case 'frame': { const h = at(kids(c, 'image')[0], 'href'), e = h && ext(h); if (h && zip.file(h) && [...IMG, 'svg'].includes(e)) { const name = `${s}-${pics.length + 1}.${e}`; pics.push([name, h, e]); return `![](imagenes/${name})`; } return kids(c, 'text-box').map(b => blk(b)).join('\n\n'); }
        case 'note': { const n = foot.length + 1; foot.push(''); foot[n - 1] = kids(kids(c, 'note-body')[0], 'p').map(p => inl(p).trim()).join(' '); return `[^${n}]`; }
        case 'annotation': case 'bookmark': return ''; default: return c.nodeType === 1 ? inl(c) : '';
      }
    }).join('');
    const li = (l, depth, num, from = 0) => { num = lists[at(l, 'style-name')] ?? num; return kids(l, 'list-item').map((it, i) => [...it.children].map(c => c.localName === 'list' ? li(c, depth + 1, num) : '   '.repeat(depth) + (num ? from + i + 1 + '. ' : '- ') + inl(c).trim()).join('\n')).join('\n'); };
    const blk = el => [...el.children].map(c => {
      switch (c.localName) {
        case 'h': return '#'.repeat(Math.min(6, +(at(c, 'outline-level') || 1))) + ' ' + inl(c).trim().replace(/\*\*/g, '');
        case 'p': {
          const k = cls(c);
          if (/^(Preformatted Text|Source Code)$/i.test(k)) { // líneas de código seguidas, en un solo bloque
            const code = x => x?.localName === 'p' && cls(x) === k; if (code(c.previousElementSibling)) return '';
            const plain = n => [...n.childNodes].map(y => y.nodeType === 3 ? y.data : y.localName === 's' ? ' '.repeat(+(at(y, 'c') || 1)) : y.localName === 'tab' ? '\t' : y.localName === 'line-break' ? '\n' : plain(y)).join('');
            const o = []; for (let x = c; code(x); x = x.nextElementSibling) o.push(plain(x)); return fence(o.join('\n'), '').trim();
          }
          const t = inl(c).trim(); return !t ? '' : k === 'Title' ? '# ' + t.replace(/\*\*/g, '') : /^(Quotations|Block Text|Quote|Intense Quote)$/.test(k) ? '> ' + t : escLine(t); }
        case 'list': { // LibreOffice parte una misma lista en varias seguidas: aquí se vuelven a juntar
          const num = x => !!lists[at(x, 'style-name')], same = x => x?.localName === 'list' && num(x) === num(c); if (same(c.previousElementSibling)) return '';
          const parts = [], cnt = {};
          for (let x = c; x === c || same(x); x = x.nextElementSibling) {
            const st = at(x, 'style-name'), dep = +(cls(all(x, 'p')[0] || x).match(/^(?:List|Numbering)\D* ([2-5])/)?.[1] || 1) - 1, from = seen[at(x, 'continue-list')] ?? cnt[st] ?? 0;
            parts.push(li(x, dep, false, from)); const n = from + kids(x, 'list-item').filter(i => kids(i, 'p', 'h').length).length;
            cnt[st] = n; for (const id of [at(x, 'id'), at(x, 'continue-list')]) if (id) seen[id] = n;
          }
          return parts.filter(Boolean).join('\n'); }
        case 'table': return table(all(c, 'table-row').map(r => kids(r, 'table-cell', 'covered-table-cell').map(x => kids(x, 'p', 'h').map(inl).join('\n'))));
        case 'page': {
          const f = kids(c, 'frame').find(x => at(x, 'class') === 'title'), t = f && all(f, 'p').map(p => inl(p).trim()).join(' ').replace(/\*\*/g, ''); if (t) f.remove();
          const nt = kids(c, 'notes')[0], n = nt && all(nt, 'frame').filter(x => at(x, 'class') === 'notes').flatMap(x => all(x, 'p').map(p => inl(p).trim())).filter(Boolean);
          return `## ${t || 'Diapositiva ' + (kids(c.parentNode, 'page').indexOf(c) + 1)}\n\n${blk(c)}${n?.length ? '\n\n> **Notas:** ' + n.join('\n>\n> ') : ''}`; }
        case 'section': case 'index-body': case 'g': return blk(c);
        case 'frame': return kids(c, 'text-box').map(blk).join('\n\n') || inl({ childNodes: [c] });
        default: return '';
      }
    }).filter(Boolean).join('\n\n');
    const root = all(doc, 'body')[0]?.children[0], md = blk(root) + foot.map((t, i) => `\n\n[^${i + 1}]: ${t}`).join('');
    for (const [name, h, e] of pics) images.push({ name, blob: new Blob([await zip.file(h).async('arraybuffer')], { type: mime(e) }) });
    return { md, images };
  }
  const at = (e, n) => e && [...e.attributes].find(a => a.localName === n)?.value;

  async function epub(f) {
    const zip = await openZip(f), images = [], s = slug(f.name), out = [];
    const c = await zip.file('META-INF/container.xml')?.async('string'); if (!c) throw Error('El EPUB no es válido.');
    const opf = at(all(xml(c), 'rootfile')[0], 'full-path'), dir = opf.includes('/') ? opf.replace(/[^/]+$/, '') : '';
    const d = xml(await zip.file(opf).async('string')), man = {};
    all(d, 'item').forEach(e => man[e.getAttribute('id')] = e.getAttribute('href'));
    const names = {};
    for (const r of all(d, 'itemref')) {
      const p = join(dir, decodeURIComponent(man[r.getAttribute('idref')] || '')), file = zip.file(p); if (!file) continue;
      const doc = new DOMParser().parseFromString(await file.async('string'), 'text/html'), here = p.replace(/[^/]+$/, '');
      for (const im of doc.querySelectorAll('img')) {
        const q = join(here, decodeURIComponent(im.getAttribute('src') || '')), z = zip.file(q); if (!z) { im.remove(); continue; }
        if (!names[q]) { names[q] = `${s}-${images.length + 1}.${ext(q)}`; images.push({ name: names[q], blob: new Blob([await z.async('arraybuffer')], { type: mime(ext(q)) }) }); }
        im.setAttribute('src', 'imagenes/' + names[q]);
      }
      doc.querySelectorAll('a[href]').forEach(a => { if (!/^https?:/.test(a.getAttribute('href'))) a.replaceWith(...a.childNodes); });
      const md = td.turndown(doc.body.innerHTML); if (md.trim()) out.push(md);
    }
    const t = all(d, 'title')[0]?.textContent, a = all(d, 'creator')[0]?.textContent;
    return { md: (t && !out[0]?.startsWith('# ' + t) ? `# ${t}\n\n` : '') + (a && !out[0]?.startsWith('# ' + t) ? `*${a}*\n\n` : '') + out.join('\n\n'), images };
  }

  /* ---------- Hojas de cálculo ---------- */
  const sheet = async f => {
    const w = new Worker('xlsx-worker.js'), data = new Uint8Array(await f.arrayBuffer());
    try {
      const r = await new Promise((ok, no) => {
        const t = setTimeout(() => no(Error('La hoja tarda demasiado en leerse.')), 90000);
        w.onmessage = e => { clearTimeout(t); ok(e.data); }; w.onerror = () => { clearTimeout(t); no(Error('No se pudo abrir el lector de hojas de cálculo.')); };
        w.postMessage(data);
      });
      if (r.error) throw Error('La hoja de cálculo está dañada o tiene contraseña.');
      const s = r.sheets.map(s => ({ n: s.name, t: table(s.rows) })).filter(s => s.t);
      return { md: s.map(x => (s.length > 1 ? `## ${x.n}\n\n` : '') + x.t).join('\n') };
    } finally { w.terminate(); }
  };
  function csv(src, tab) {
    const first = src.split('\n')[0], sep = tab ? '\t' : [';', ',', '\t', '|'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = [[]]; let c = '', q = false;
    for (let i = 0; i < src.length; i++) {
      const h = src[i];
      if (q) { if (h === '"') src[i + 1] === '"' ? (c += '"', i++) : q = false; else c += h; }
      else if (h === '"' && !c) q = true;
      else if (h === sep) { rows.at(-1).push(c); c = ''; }
      else if (h === '\n') { rows.at(-1).push(c); c = ''; rows.push([]); }
      else if (h !== '\r') c += h;
    }
    rows.at(-1).push(c);
    return table(rows);
  }

  /* ---------- Otros ---------- */
  function rtf(src) {
    let out = '', st = { b: 0, i: 0, skip: 0, uc: 1, h: 0 }, skipN = 0, row = null, rows = [];
    const heads = {}; for (const m of src.matchAll(/\{\\s(\d+)\\[^{};]*?(?:heading|título) (\d);\}/gi)) heads[m[1]] = +m[2];
    for (const m of src.matchAll(/\{\\s(\d+)\\[^{};]*? (?:Title|Título|Puesto);\}/g)) heads[m[1]] = 1;
    const stack = [], cp = new TextDecoder('windows-1252');
    let par = '', open = '';
    const mark = () => { const m = st.b ? '**' : st.i ? '*' : ''; if (m !== open) { if (open) par = par.replace(/(\s*)$/, open + '$1'); if (m) par += m; open = m; } };
    const put = t => { if (st.skip) return; if (skipN) { skipN--; return; } if (t.trim()) mark(); par += '*`\\'.includes(t) ? '\\' + t : t === '<' ? '\\<' : t; };
    const close = () => { if (open) par = par.replace(/(\s*)$/, open + '$1'); open = ''; const p = par.replace(/\*{4}/g, '').trim(); par = ''; return p; };
    const endRows = () => { if (rows.length) out += table(rows) + '\n'; rows = []; };
    for (const m of src.matchAll(/\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z'])|([{}])|([\r\n]+)|([^\\{}\r\n])/gi)) {
      const [, w, n, hex, sym, br, , ch] = m;
      if (br === '{') stack.push({ ...st }); else if (br === '}') st = stack.pop() || st;
      else if (hex) put(cp.decode(new Uint8Array([parseInt(hex, 16)])));
      else if (sym) { if (sym === '*') st.skip = 1; else if (sym === '~') put(' '); else if ('\\{}'.includes(sym)) put(sym); }
      else if (ch) put(ch);
      else if (w) {
        if (/^(fonttbl|colortbl|stylesheet|info|pict|header|footer|headerl|headerr|footerl|footerr|listtable|listoverridetable|generator|themedata|datastore|latentstyles|fldinst)$/.test(w)) st.skip = 1;
        else if (w === 'b') st.b = n !== '0'; else if (w === 'i') st.i = n !== '0'; else if (w === 'plain') st.b = st.i = 0;
        else if (w === 'uc') st.uc = +n; else if (w === 'u') { put(String.fromCharCode((+n + 65536) % 65536)); if (!st.skip) skipN = st.uc; }
        else if (w === 'tab') put(' '); else if (w === 'line') put('\n');
        else if (w === 'emdash') put('—'); else if (w === 'endash') put('–'); else if (w === 'bullet') put('- ');
        else if (w === 'lquote') put('‘'); else if (w === 'rquote') put('’'); else if (w === 'ldblquote') put('“'); else if (w === 'rdblquote') put('”');
        else if (w === 'outlinelevel') st.h = +n + 1; else if (w === 'pard') st.h = 0; else if (w === 's' && n) st.h = heads[n] || 0;
        else if (w === 'cell') (row ??= []).push(close()); else if (w === 'row') { if (row) rows.push(row); row = null; }
        else if (w === 'par' && !st.skip) { const p = close(); if (p && !row) { endRows(); out += (st.h ? '#'.repeat(Math.min(6, st.h)) + ' ' + p.replace(/\*\*/g, '') : p.replace(/^(\*{0,2})[•·\uf0b7\uf0a7]\s*/, '- $1')) + '\n\n'; } }
      }
    }
    endRows(); return (out + close()).replace(/^#(?=#* )/gm, m => m).replace(/^(- .*)\n\n(?=- )/gm, '$1\n').replace(/^(\d+[.)] .*)\n\n(?=\d+[.)] )/gm, '$1\n');
  }

  function ipynb(src) {
    const nb = JSON.parse(src), lang = nb.metadata?.kernelspec?.language || nb.metadata?.language_info?.name || 'python', j = x => Array.isArray(x) ? x.join('') : x || '';
    return nb.cells.map(c => c.cell_type !== 'code' ? j(c.source) : fence(j(c.source), lang) + (c.outputs || []).map(o => { const t = j(o.text || o.data?.['text/plain'] || (o.traceback || []).join('\n').replace(/\x1b\[[\d;]*m/g, '')); return t ? '\n' + fence(t, 'text') : ''; }).join('')).join('\n\n');
  }

  async function eml(f) {
    const src = new TextDecoder('latin1').decode(await f.arrayBuffer());
    const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0)), dec = (b, cs) => { try { return new TextDecoder(cs || 'utf-8').decode(b); } catch { return new TextDecoder().decode(b); } };
    const qp = s => s.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    const word = s => dec(bytes(s.replace(/\?=\s+=\?/g, '?==?')), 'utf-8').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_, cs, e, t) => dec(bytes(/b/i.test(e) ? atob(t) : qp(t.replace(/_/g, ' '))), cs));
    const part = s => { const k = s.search(/\r?\n\r?\n/), h = {}; s.slice(0, k < 0 ? 0 : k).replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(l => { const m = l.match(/^([\w-]+):\s*(.*)/); if (m) h[m[1].toLowerCase()] ??= m[2]; }); return { h, b: s.slice(k).replace(/^\r?\n\r?\n/, '') }; };
    const find = ({ h, b }) => {
      const ct = h['content-type'] || 'text/plain', bd = ct.match(/boundary="?([^";]+)/i)?.[1];
      if (/^multipart/i.test(ct) && bd) { const r = b.split('--' + bd).slice(1, -1).map(p => find(part(p.replace(/^\r?\n/, '')))).filter(Boolean); return r.find(x => x.html) || r[0]; }
      if (!/^text\/(html|plain)/i.test(ct) || /^attachment/i.test(h['content-disposition'] || '')) return null;
      const e = (h['content-transfer-encoding'] || '').toLowerCase(), t = dec(bytes(e === 'base64' ? atob(b.replace(/\s/g, '')) : e === 'quoted-printable' ? qp(b) : b), ct.match(/charset="?([^";\s]+)/i)?.[1]);
      return { html: /html/i.test(ct), t };
    };
    const p = part(src), r = find(p), H = p.h, row = (k, v) => v ? `**${k}:** ${word(v).replace(/</g, '\\<')}  \n` : '';
    return `# ${word(H.subject || 'Sin asunto')}\n\n${row('De', H.from)}${row('Para', H.to)}${row('Fecha', H.date)}\n${r ? r.html ? td.turndown(r.t) : r.t : ''}`;
  }

  // Punto de entrada
  async function file(f, opt = {}) {
    const e = ext(f.name);
    if (OLD[e]) throw Error(OLD[e]);
    if (!f.size) throw Error('El archivo está vacío.');
    let r;
    if (AUDIO.includes(e)) return { md: '', images: [], scans: [], audio: f };
    if (IMG.includes(e)) return { md: '', images: [], scans: [{ page: 0, render: async () => f }] };
    if (e === 'docx' || e === 'dotx' || e === 'docm') r = await docx(f).catch(x => { throw Error(/zip|central/i.test(x.message) ? 'El Word está dañado o tiene contraseña.' : 'No se pudo leer el Word.'); });
    else if (e === 'pdf') r = await pdf(f, opt);
    else if (e === 'pptx' || e === 'ppsx') r = await pptx(f);
    else if (SHEET.includes(e)) r = await sheet(f);
    else if (e === 'odt' || e === 'odp') r = await odf(f);
    else if (e === 'epub') r = await epub(f);
    else if (e === 'eml') r = { md: await eml(f) };
    else {
      const t = await decode(f);
      if (t.slice(0, 4000).includes('\0')) throw Error(`No sé leer archivos .${e || '(sin extensión)'}.`);
      if (/^(html?|xhtml|mhtml)$/.test(e)) r = html(t, opt.url ? opt : { ...opt, upload: true });
      else if (e === 'csv' || e === 'tsv') r = { md: csv(t, e === 'tsv') };
      else if (e === 'srt' || e === 'vtt') { const x = Fuentes.subs(t); r = { md: x ? `# ${base(f.name)}\n\n${x}` : t }; }
      else if (e === 'rtf') r = { md: rtf(t) };
      else if (e === 'ipynb') { try { r = { md: ipynb(t) }; } catch { throw Error('El notebook está dañado.'); } }
      else if (CODE[e]) { let c = t; if (e === 'json') try { c = JSON.stringify(JSON.parse(t), null, 2); } catch {} r = { md: fence(c, CODE[e]) }; }
      else r = { md: t };
    }
    return { images: [], scans: [], ...r, md: MD.includes(e) ? r.md : tidy(r.md) };
  }
  return { file, html, ext, base, slug, tidy, openZip };
})();
