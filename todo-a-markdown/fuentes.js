// Enlaces especiales: YouTube, Google Drive y Notion. También transcripciones con tiempos.
const Fuentes = (() => {
  const OFFICE = 'application/vnd.openxmlformats-officedocument.';
  const NATIVE = {
    document: { e: 'docx', m: OFFICE + 'wordprocessingml.document', p: 'export?format=docx' },
    spreadsheets: { e: 'xlsx', m: OFFICE + 'spreadsheetml.sheet', p: 'export?format=xlsx' },
    presentation: { e: 'pptx', m: OFFICE + 'presentationml.presentation', p: 'export/pptx' }
  };
  const BYMIME = { 'application/vnd.google-apps.document': 'document', 'application/vnd.google-apps.spreadsheet': 'spreadsheets', 'application/vnd.google-apps.presentation': 'presentation' };

  function kind(url) {
    const u = new URL(url), h = u.hostname.replace(/^(www|m)\./, '');
    if (h === 'youtu.be' || /(^|\.)youtube\.com$/.test(h)) { const v = h === 'youtu.be' ? u.pathname.slice(1).split('/')[0] : u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1]; return v ? { type: 'youtube', id: v } : { type: 'web' }; }
    const g = h === 'docs.google.com' && u.pathname.match(/\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([\w-]{20,})/);
    if (g) return { type: 'drive', app: g[1], id: g[2] };
    if (h === 'drive.google.com') { if (/\/folders\//.test(u.pathname)) return { type: 'folder' }; const id = u.pathname.match(/\/file\/(?:u\/\d+\/)?d\/([\w-]{20,})/)?.[1] || u.searchParams.get('id'); if (id) return { type: 'drive', id }; }
    if (/(^|\.)notion\.(so|site|com)$/.test(h)) return { type: 'notion' };
    return { type: 'web' };
  }
  const driveUrl = k => k.app ? `https://docs.google.com/${k.app}/d/${k.id}/${NATIVE[k.app].p}` : `https://drive.google.com/uc?export=download&id=${k.id}`;

  /* ---------- Transcripciones ---------- */
  const secs = t => t.replace(',', '.').split(':').reduce((a, b) => a * 60 + parseFloat(b), 0);
  const clock = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  // cues: [{ t: segundos, s: texto }]. Un párrafo por minuto, más o menos, cortando en final de frase.
  function paragraphs(cues, link) {
    const out = []; let cur = null;
    for (const c of cues) {
      const s = c.s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); if (!s) continue;
      if (!cur || c.t - cur.t > 90 || (c.t - cur.t > 45 && /[.!?…]$/.test(cur.s))) out.push(cur = { t: c.t, s: '' });
      if (!cur.s.endsWith(s)) cur.s += (cur.s ? ' ' : '') + s;
    }
    return out.map(p => (link ? `[${clock(p.t)}](${link}&t=${Math.floor(p.t)}s)` : `**${clock(p.t)}**`) + ' ' + p.s).join('\n\n');
  }
  // Panel de YouTube copiado: una línea con el tiempo y debajo el texto
  function youtube(text, id, title) {
    const cues = []; let cur = null;
    for (const l of text.split('\n').map(x => x.trim())) {
      const m = l.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2})(?:\s+(.*))?$/);
      if (m) { cues.push(cur = { t: secs(m[1]), s: m[2] || '' }); continue; }
      if (!cur || !l || /^(\d+ (horas?|minutos?|segundos?|hours?|minutes?|seconds?)(,? (y |and )?)?)+$/i.test(l)) continue;
      cur.s += ' ' + l;
    }
    const link = 'https://www.youtube.com/watch?v=' + id;
    return `# ${title || 'Transcripción de YouTube'}\n\nFuente: <${link}>\n\n${cues.length > 1 ? paragraphs(cues, link) : text.trim()}\n`;
  }
  function subs(text) {
    const cues = [];
    for (const b of text.replace(/\r/g, '').split(/\n{2,}/)) {
      const m = b.match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->.*\n([\s\S]+)/); if (m) cues.push({ t: secs(m[1]), s: m[2] });
    }
    return cues.length ? paragraphs(cues) : null;
  }

  /* ---------- Notion: de su Markdown con etiquetas a Markdown normal ---------- */
  function notion(text, title, url) {
    const a = text.indexOf('<content>'), b = text.lastIndexOf('</content>');
    let t = (a >= 0 ? text.slice(a + 9, b > a ? b : undefined) : text).trim(); const code = [];
    t = t.replace(/^(`{3,})[^\n]*\n[\s\S]*?\n\1[ \t]*$/gm, m => `\u0000${code.push(m) - 1}\u0000`);
    const attr = (s, n) => s.match(new RegExp(`\\b${n}="([^"]*)"`))?.[1] || '';
    const q = s => s.trim().split('\n').map(l => ('> ' + l).trimEnd()).join('\n');
    t = t.replace(/<br\s*\/?>/g, '<br>').replace(/<b>([\s\S]*?)<\/b>/g, '**$1**').replace(/<i>([\s\S]*?)<\/i>/g, '*$1*').replace(/<s>([\s\S]*?)<\/s>/g, '~~$1~~')
      .replace(/<\/?(u|span|columns|column|tabs|synced-block|synced-block-reference|ul|ol|meeting-notes[\w-]*)\b[^>]*>/g, '')
      .replace(/<mention ([^>]*?)\/>/g, (_, s) => `<${attr(s, 'url')}>`).replace(/<mention ([^>]*)>([\s\S]*?)<\/mention>/g, (_, s, x) => `[${x.trim()}](${attr(s, 'url')})`)
      .replace(/<date ([^>]*?)\/>/g, (_, s) => [attr(s, 'start'), attr(s, 'end')].filter(Boolean).join(' a '))
      .replace(/<(page|folder|database|file|pdf|audio|video|bookmark|embed)\b([^>]*)>([\s\S]*?)<\/\1>/g, (_, n, s, x) => { const h = attr(s, 'url') || attr(s, 'source'); return /^https?:/.test(h) ? `[${x.trim() || h}](${h})` : x.trim(); })
      .replace(/<image ([^>]*)>([\s\S]*?)<\/image>/g, (_, s, x) => `![${x.trim()}](${attr(s, 'source')})`)
      .replace(/<equation[^>]*>([\s\S]*?)<\/equation>/g, (_, x) => `$$\n${x.trim()}\n$$`)
      .replace(/<tab\b[^>]*>\s*([^\n]*)/g, '**$1**').replace(/<\/tab>/g, '')
      .replace(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/g, (_, n, x) => '#'.repeat(n) + ' ' + x.trim())
      .replace(/<toggle([^>]*)>\s*([^\n]*)/g, (_, s, x) => (attr(s, 'heading') ? '#'.repeat(+attr(s, 'heading')[1]) + ' ' + x : `**${x.trim()}**`) + '\n').replace(/<\/toggle>/g, '')
      .replace(/<todo ([^>]*)>([\s\S]*?)<\/todo>/g, (_, s, x) => `- [${attr(s, 'checked') === 'true' ? 'x' : ' '}] ${x.trim()}`).replace(/<li[^>]*>([\s\S]*?)<\/li>/g, (_, x) => '- ' + x.trim())
      .replace(/<p\s*\/>/g, '').replace(/<\/?p\b[^>]*>/g, '');
    for (let i = 0; i < 5; i++) t = t.replace(/<(callout|quote)\b([^>]*)>((?:(?!<\1\b)[\s\S])*?)<\/\1>/g, (_, n, s, x) => { const ic = attr(s, 'icon'); return q((ic && !/^(notion|https?):|\//.test(ic) ? ic + ' ' : '') + x.trim()); });
    t = t.replace(/<table\b[\s\S]*?<\/table>/g, h => Convert.html(h).md.trim()).replace(/<(unknown|table-of-contents|link-preview|custom-block)\b[^>]*\/>/g, '');
    t = t.replace(/<br>\n/g, '  \n').replace(/^(>.*?)<br>/gm, '$1  \n> ').replace(/^([^|\n].*?)<br>/gm, '$1  \n').replace(/\u0000(\d+)\u0000/g, (_, i) => code[i]);
    return Convert.tidy(`# ${title || 'Página de Notion'}\n\nFuente: <${url}>\n\n${t}`);
  }

  // Lee con los conectores de Claude. Devuelve { file } o { md, name }.
  async function connector(mcp, k, url) {
    const call = async (server, tool, input) => mcp.callTool(server, tool, input);
    const obj = r => { let p = r?.payload; if (typeof p === 'string') try { p = JSON.parse(p); } catch {} if (p == null) for (const c of r?.content || []) if (c.text) try { return JSON.parse(c.text); } catch {} return p; };
    const txt = r => { const p = obj(r); return typeof p === 'string' ? p : p?.text || p?.fileContent || p?.content || (r?.content || []).map(c => c.text || '').join('\n'); };
    if (k.type === 'notion') {
      const r = await call('Notion', 'notion-fetch', { id: url }), p = obj(r), t = txt(r);
      if (!t) throw Error('Notion no ha devuelto contenido.');
      return { name: p?.title || 'Página de Notion', md: notion(t, p?.title, p?.url || url) };
    }
    let meta = {}; try { meta = obj(await call('Google Drive', 'get_file_metadata', { fileId: k.id, excludeContentSnippets: true })) || {}; } catch (e) { if (e.code !== 'tool_error') throw e; }
    if (meta.mimeType === 'application/vnd.google-apps.folder') throw Error('Ese enlace es una carpeta de Drive. Pega el enlace de cada documento.');
    const nat = NATIVE[BYMIME[meta.mimeType] || k.app], name = meta.title || 'Documento de Drive';
    try {
      const r = await call('Google Drive', 'download_file_content', { fileId: k.id, ...(nat && { exportMimeType: nat.m }) }), p = obj(r);
      const b64 = (r?.content || []).map(c => c.resource?.blob || c.blob).find(Boolean) || p?.blob || p?.resource?.blob || p?.content || p?.data;
      if (typeof b64 === 'string' && b64.length > 20 && /^[\w+/=\s-]+$/.test(b64.slice(0, 400))) {
        const bytes = Uint8Array.from(atob(b64.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
        const has = /\.[a-z0-9]{2,5}$/i.test(name);
        return { file: new File([bytes], nat ? `${name}.${nat.e}` : has ? name : name + (meta.mimeType === 'application/pdf' ? '.pdf' : '.txt')), name };
      }
    } catch (e) { if (e.code && e.code !== 'tool_error') throw e; }
    const t = txt(await call('Google Drive', 'read_file_content', { fileId: k.id }));
    if (!t) throw Error('Drive no ha devuelto contenido.');
    return { name, md: Convert.tidy(`# ${name}\n\n${t}`) };
  }
  return { kind, driveUrl, NATIVE, youtube, subs, notion, paragraphs, connector };
})();
