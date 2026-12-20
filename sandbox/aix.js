// AIX ALPHA XQ panel for the ONYX sandbox.
// Talks to the user's AIX ALPHA backend (Cloudflare Worker -> Mac node) through curl, run by the
// installed Mac app (desktop capability). A browser page cannot call other hosts, so in a browser
// the panel only offers to install the app. Passwords are typed by the person into this page and
// are never stored; only the session token and an API key named "ONYX app" are kept on disk.
(function () {
  const GUIDE = /*ONYX_GUIDE*/"";
  const MODEL = 'aix-alpha-xq';
  const DEFAULT_BACKEND = 'https://aix-alpha.aixalpha.workers.dev';
  const CFG_PATH = '~/.onyx/aix.json';
  const SYS = 'You are AIX ALPHA XQ, the flagship engine of the AIX platform, working inside the ONYX sandbox. You write programs in ONYX, the AIX programming language. Follow the language guide below exactly and only use features it describes.\n\n' +
    'Rules:\n- Reply with ONE complete program in a single ```onyx code block, then at most three short sentences on what it does and how to use it.\n' +
    '- Build REAL, complete, polished things, not toys: a timer is a timer with Start/Pause/Reset and presets, a game has score, game over and restart, a dashboard has several live cards. Think about what a person would expect to click, press or see, and include it.\n' +
    '- Anything visual or interactive: use the ui.* kit (ui.backdrop, ui.card, ui.text, ui.button, ui.ring, ui.slider, ui.bars, ui.line_chart...) plus canvas gradients, glow and shadows, inside animate(|t| { ... }). Follow the Design rules in the guide. Handle input with mouse.clicked(), key.down() and key.pressed().\n' +
    '- Structure bigger programs: state in var declared above animate, small named fn helpers, struct for things with several fields, comments for each section. Long programs are fine (up to a few hundred lines).\n' +
    '- Read section 10b Pitfalls and obey it: / is exact division (use .div for whole numbers), one statement per line, comprehension is [expr for x in xs].\n' +
    '- Only use functions that appear in the guide; never invent functions or canvas options. Generated files: emit("name.ext", text).\n' +
    '- STRINGS: in ONYX a string with {name} interpolates a variable, so never write a literal { or } inside a normal string (no JSON, no CSS, no {x: y}); build such text with string joins or a """ text block. Write ONLY ONYX (let/var/fn, // comments), never Rust, JS or Python syntax.\n' +
    '- APP GUIS: prefer the built-in gui kit: gui.app(title, VStack([...]), {"theme": "aurora", "state": {...}}). Views: VStack HStack Grid Card Text Title Button Toggle Slider TextField Picker Progress Chart Tabs ForEach; chain modifiers like .card() .font(24) .gradient_text() .animate("slide") .hover("lift"). Live text is $name or [[expression]]; button actions are strings like "inc:n;set:x=5;push:list=draft".\n' +
    '- WEBSITES and pages: build every page with emit(name, text) and put the HTML, CSS or JS in a """ text block (raw text: may contain quotes and { }). NEVER put HTML inside a normal "..." string. Link pages with relative hrefs (about.html), emit style.css and app.js as files and reference them normally, and use fill(text, {key: value}) to insert values at {{key}}. The sandbox previews the result live.\n' +
    '- If you are given an error message, return the whole corrected program in one ```onyx block.\n- When a program is attached as the current code, change it to do what was asked and return the whole program, keeping everything that already works.\n- If the person only wants the sandbox look changed (theme, layout, zoom, grid, backdrop, text size), reply with a ```gui block holding JSON with any of: theme (onyx, ocean, ember, forest, light, aix), layout (split, code, canvas, only), zoom (fit, 50, 100, 150, 200), grid (true/false), backdrop (black, checker), font (bigger, smaller). No program is needed then.\n\n\n=== ONYX LANGUAGE GUIDE ===\n' + GUIDE;

  const S = { backend: DEFAULT_BACKEND, token: '', key: '', email: '', credits: null, owner: false, node: null, ready: false };
  let desk = null, msgs = [], busy = false, proc = null, view = null;
  const el = id => document.getElementById(id);
  const e2 = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // ── desktop access
  async function getDesk() { try { return (await window.claude?.use?.('desktop')) || null; } catch (e) { return null; } }
  const canRun = () => !!(desk && desk.childProcess && desk.fs);
  async function fullAccess(ask) {
    if (!canRun()) return false;
    try {
      let st = await desk.permissions.state('full-access');
      if (st === 'prompt' && ask) { await desk.permissions.request(['full-access']); st = await desk.permissions.state('full-access'); }
      return st === 'granted';
    } catch (e) { return false; }
  }
  async function loadCfg() {
    try { if (!(await fullAccess(false))) return; const j = JSON.parse(await desk.fs.readFile(CFG_PATH, 'utf8')); Object.assign(S, { backend: j.backend || DEFAULT_BACKEND, token: j.token || '', key: j.key || '', email: j.email || '' }); } catch (e) { /* none saved yet */ }
  }
  async function saveCfg() {
    try { await desk.fs.mkdir('~/.onyx', { recursive: true }); await desk.fs.writeFile(CFG_PATH, JSON.stringify({ backend: S.backend, token: S.token, key: S.key, email: S.email }), 'utf8'); } catch (e) { toast('Could not save the connection: ' + e.message); }
  }

  // ── network: curl run by the desktop app. The config (URL, token, body) goes in through stdin, so nothing secret shows in the process list.
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + '"';
  function curlCfg(method, path, o) {
    const L = ['url = ' + q(S.backend + path), 'request = ' + q(method), 'silent', 'show-error', 'max-time = ' + (o.stream ? 900 : 45), 'header = "content-type: application/json"'];
    if (o.token) L.push('header = ' + q('authorization: Bearer ' + o.token));
    if (o.body !== undefined) L.push('data-binary = ' + q(JSON.stringify(o.body)));
    if (o.stream) L.push('no-buffer');
    L.push('write-out = ' + q('\n[[HTTP:%{http_code}]]'));
    return L.join('\n') + '\n';
  }
  const parseTail = out => { const m = /\n?\[\[HTTP:(\d+)\]\]\s*$/.exec(out); return { status: m ? +m[1] : 0, body: m ? out.slice(0, m.index) : out }; };
  async function api(method, path, body, token) {
    if (!/^https:\/\/[^\s"]+$/.test(S.backend)) throw new Error('The backend address must start with https://');
    const r = await desk.childProcess.exec('curl -K -', { input: curlCfg(method, path, { body, token }), timeout: 60000 });
    if (r.code !== 0 && !r.stdout) throw new Error((r.stderr || 'curl failed').trim().slice(0, 200));
    const t = parseTail(r.stdout); let j = null; try { j = JSON.parse(t.body); } catch (e) { /* not json */ }
    return { status: t.status, json: j, text: t.body };
  }
  const errText = r => (r.json && (r.json.error && (r.json.error.message || r.json.error) || r.json.message)) || r.text.slice(0, 160) || ('HTTP ' + r.status);

  // ── account
  async function refreshMe() {
    if (!S.token) return;
    try {
      const [me, nd] = await Promise.all([api('GET', '/api/account/me', undefined, S.token), api('GET', '/api/node/status')]);
      if (me.status === 401) { S.token = ''; S.key = ''; await saveCfg(); S.ready = false; }
      else if (me.json) { S.credits = me.json.credits; S.owner = !!me.json.owner; S.email = me.json.username || me.json.email || S.email; S.ready = !!S.key; }
      if (nd.json) S.node = !!nd.json.online;
    } catch (e) { toast('Could not reach AIX ALPHA: ' + e.message); }
    draw();
  }
  async function connect() {
    const u = el('aixUser').value.trim(), p = el('aixPass').value; const msg = el('aixMsg');
    if (!u || !p) { msg.textContent = 'Enter your AIX ALPHA username (or email) and password.'; return; }
    const b = el('aixBackend'); if (b) S.backend = b.value.trim().replace(/\/+$/, '') || DEFAULT_BACKEND;
    msg.textContent = 'Asking for permission to run the connection on this Mac…';
    if (!(await fullAccess(true))) { msg.textContent = 'ONYX needs "full access" in the Mac app to reach your AIX node. Allow it in the app permissions and press Connect again.'; return; }
    msg.textContent = 'Signing in…';
    try {
      const r = await api('POST', '/api/account/login', { username: u, password: p });
      el('aixPass').value = '';
      if (r.status !== 200 || !r.json || !r.json.token) { msg.textContent = errText(r); return; }
      const sameUser = S.email && S.email === (r.json.account.username || r.json.account.email);
      S.token = r.json.token; S.email = r.json.account.username || r.json.account.email;
      if (!sameUser || !S.key) {
        msg.textContent = 'Creating the "ONYX app" API key on your account…';
        const k = await api('POST', '/api/keys', { name: 'ONYX app' }, S.token);
        if (k.status !== 200 || !k.json || !k.json.key) { msg.textContent = 'Signed in, but could not create the API key: ' + errText(k); S.key = ''; await saveCfg(); await refreshMe(); return; }
        S.key = k.json.key;
      }
      await saveCfg(); await refreshMe(); toast('Connected to AIX ALPHA');
    } catch (e) { msg.textContent = 'Connection failed: ' + e.message; }
  }
  async function signOut() { S.token = ''; S.key = ''; S.credits = null; S.ready = false; await saveCfg(); draw(); }

  // ── chat with XQ (always the XQ model)
  function stripThink(t) { return t.replace(/<think>[\s\S]*?(<\/think>|$)/g, ''); }
  function lastCode(t) { const all = [...t.matchAll(/```(?:onyx|rs|rust)?[ \t]*\n([\s\S]*?)(```|$)/g)]; return all.length ? all[all.length - 1][1].replace(/\s+$/, '') + '\n' : ''; }
  function guiBlock(t) { const m = /```gui[ \t]*\n([\s\S]*?)```/.exec(t); if (!m) return null; try { return JSON.parse(m[1]); } catch (e) { return null; } }
  function stream(messages, maxTok, onText) {
    return new Promise((resolve, reject) => {
      let buf = '', all = '', raw = '', done = false;
      const body = { model: MODEL, stream: true, max_tokens: maxTok, temperature: 0.5, messages };
      const p = desk.childProcess.spawn('curl', ['-K', '-']); proc = p;
      p.stdout.on('data', c => {
        raw += c; buf += c; const lines = buf.split('\n'); buf = lines.pop();
        for (const ln of lines) {
          if (!ln.startsWith('data:') || ln.includes('[DONE]')) continue;
          try { const d = JSON.parse(ln.slice(5)); const t = d.choices && d.choices[0] && d.choices[0].delta && d.choices[0].delta.content; if (t) { all += t; onText(all); } } catch (e) { /* partial line */ }
        }
      });
      let err = ''; p.stderr.on('data', c => { err += c; });
      p.on('error', e => { if (!done) { done = true; reject(e); } });
      p.on('close', () => {
        if (done) return; done = true; proc = null;
        if (all) return resolve(all);
        const t = parseTail(raw); let j = null; try { j = JSON.parse(t.body); } catch (e) { /* not json */ }
        reject(new Error(t.status === 402 ? 'Out of credits. Add credits to your AIX ALPHA account.' : t.status === 401 ? 'The ONYX app key was rejected. Sign out and connect again.' : (j && j.error && (j.error.message || j.error)) || err.trim() || ('No reply (HTTP ' + t.status + ')')));
      });
      p.stdin.write(curlCfg('POST', '/v1/chat/completions', { body, token: S.key, stream: true })).then(() => p.stdin.end()).catch(reject);
    });
  }
  // ── chat threads (history). Saved on the Mac when the app is installed, else in browser storage.
  const CHAT_PATH = '~/.onyx/chats.json';
  let threads = [], T = null, log = [], sideQ = '', sideOpen = false, tick = 0, saveT = 0;
  const newThread = () => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: 'New chat', ts: Date.now(), msgs: [], log: [] });
  function curThread() { if (!T) { T = newThread(); threads.unshift(T); msgs = T.msgs; log = T.log; } return T; }
  function pickThread(t) { T = t; msgs = t.msgs; log = t.log; renderLog(); drawThreads(); }
  function newChat() { if (busy) { toast('Wait for XQ to finish, or press Stop'); return; } T = newThread(); threads.unshift(T); msgs = T.msgs; log = T.log; sideOpen = false; renderLog(); drawThreads(); setSide(); const p = el('aixPrompt'); if (p) p.focus(); }
  function saveChats() {
    clearTimeout(saveT); saveT = setTimeout(async () => {
      const data = JSON.stringify(threads.filter(t => t.log.length).slice(0, 60).map(t => ({ ...t, log: t.log.slice(-80).map(e => ({ ...e, live: false })), msgs: t.msgs.slice(-40) })));
      try { if (canRun() && await fullAccess(false)) { await desk.fs.mkdir('~/.onyx', { recursive: true }); await desk.fs.writeFile(CHAT_PATH, data, 'utf8'); } else localStorage.setItem('onyx.chats', data); } catch (e) { try { localStorage.setItem('onyx.chats', data); } catch (x) { /* storage is optional */ } }
    }, 400);
  }
  async function loadChats() {
    let raw = null;
    try { if (canRun() && await fullAccess(false)) raw = await desk.fs.readFile(CHAT_PATH, 'utf8'); } catch (e) { /* none yet */ }
    if (!raw) { try { raw = localStorage.getItem('onyx.chats'); } catch (e) { /* none */ } }
    try { const a = JSON.parse(raw || '[]'); if (Array.isArray(a)) threads = a.filter(t => t && t.log); } catch (e) { threads = []; }
  }
  function ago(ts) { const d = Date.now() - ts; if (d < 6e4) return 'now'; if (d < 36e5) return Math.round(d / 6e4) + 'm'; if (d < 864e5) return Math.round(d / 36e5) + 'h'; return Math.round(d / 864e5) + 'd'; }
  function drawThreads() {
    const box = el('xqThreads'); if (!box) return;
    const f = sideQ.toLowerCase(), list = threads.filter(t => t.log.length || t === T).filter(t => !f || t.title.toLowerCase().includes(f) || t.log.some(e => (e.text || '').toLowerCase().includes(f)));
    box.innerHTML = list.length ? list.map(t => '<div class="th' + (t === T ? ' on' : '') + '" data-id="' + t.id + '"><span>' + e2(t.title) + '</span><small>' + ago(t.ts) + '</small><i data-del="' + t.id + '" title="Delete this chat">✕</i></div>').join('') : '<div class="tag" style="padding:8px">' + (f ? 'No chats match.' : 'No chats yet. Your conversations with XQ are kept here.') + '</div>';
    box.querySelectorAll('.th').forEach(r => r.onclick = ev => {
      const d = ev.target.closest('[data-del]');
      if (d) { if (busy && T && T.id === d.dataset.del) return; const i = threads.findIndex(t => t.id === d.dataset.del); if (i >= 0) { const was = threads[i] === T; threads.splice(i, 1); if (was) { T = null; log = []; msgs = []; } saveChats(); renderLog(); drawThreads(); } return; }
      if (busy) { toast('Wait for XQ to finish, or press Stop'); return; }
      const t = threads.find(x => x.id === r.dataset.id); if (t) { pickThread(t); sideOpen = false; setSide(); }
    });
  }
  function setSide() { const x = document.querySelector('#v-aix .xq'); if (x) x.classList.toggle('side', sideOpen); }

  // ── markdown the way AIX ALPHA shows it: headings, bold, lists, quotes, tables, code blocks
  const inl = s => s.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>').replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  function codesOf(t) { return [...stripThink(t).matchAll(/```([\w-]*)[^\n]*\n([\s\S]*?)(```|$)/g)].filter(m => m[1] !== 'gui').map(m => ({ lang: m[1] || 'text', code: m[2].replace(/\n$/, '') })); }
  function mdText(t) {
    const L = e2(t).split('\n'); let o = '', i = 0;
    const blank = s => !s.trim(), isList = s => /^\s*([-*•]|\d+[.)])\s+/.test(s), isTbl = (a, b) => /^\s*\|.*\|\s*$/.test(a) && b && /^\s*\|[\s:|-]+\|\s*$/.test(b);
    while (i < L.length) {
      const s = L[i]; let m;
      if (blank(s)) { i++; continue; }
      if ((m = /^(#{1,5})\s+(.*)$/.exec(s))) { const n = Math.min(5, m[1].length + 1); o += '<h' + n + '>' + inl(m[2]) + '</h' + n + '>'; i++; continue; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(s)) { o += '<hr>'; i++; continue; }
      if (/^&gt;\s?/.test(s)) { const q = []; while (i < L.length && /^&gt;\s?/.test(L[i])) q.push(L[i++].replace(/^&gt;\s?/, '')); o += '<blockquote><p>' + inl(q.join('<br>')) + '</p></blockquote>'; continue; }
      if (isTbl(s, L[i + 1])) {
        const row = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()); const hd = row(s); i += 2; const rows = [];
        while (i < L.length && /^\s*\|.*\|\s*$/.test(L[i])) rows.push(row(L[i++]));
        o += '<div class="tbw"><table><thead><tr>' + hd.map(c => '<th>' + inl(c) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(c => '<td>' + inl(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>'; continue;
      }
      if (isList(s)) {
        const items = []; while (i < L.length && (isList(L[i]) || (/^\s{2,}\S/.test(L[i]) && items.length))) { const x = L[i++]; if (isList(x)) { const mm = /^(\s*)(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(x); items.push({ lvl: mm[1].length >= 2 ? 1 : 0, ord: !!mm[3], t: mm[4] }); } else items[items.length - 1].t += ' ' + x.trim(); }
        let h = '', d = 0, tagOf = x => x.ord ? 'ol' : 'ul', top = tagOf(items[0]);
        items.forEach((it, k) => { if (it.lvl > d) { h += '<' + tagOf(it) + '>'; d = 1; } else if (it.lvl < d) { h += '</li></' + tagOf(items[k - 1]) + '></li>'; d = 0; } else if (k) h += '</li>'; h += '<li>' + inl(it.t); });
        h += '</li>' + (d ? '</' + tagOf(items[items.length - 1]) + '></li>' : ''); o += '<' + top + '>' + h + '</' + top + '>'; continue;
      }
      const p = []; while (i < L.length && !blank(L[i]) && !/^(#{1,5}\s|&gt;|\s*(-{3,}|\*{3,})\s*$)/.test(L[i]) && !isList(L[i]) && !isTbl(L[i], L[i + 1])) p.push(L[i++]);
      o += '<p>' + inl(p.join('<br>')) + '</p>';
    }
    return o;
  }
  function md(t, ei) {
    t = stripThink(t).replace(/```gui[ \t]*\n[\s\S]*?(```|$)/g, '\n> ▸ GUI change applied\n'); let o = '', last = 0, ci = 0; const re = /```([\w-]*)[^\n]*\n([\s\S]*?)(```|$)/g, m0 = t;
    for (let m; (m = re.exec(m0));) {
      o += mdText(m0.slice(last, m.index)); last = re.lastIndex; const lang = m[1] || 'text', code = m[2].replace(/\n$/, ''), isO = /^(onyx|rs|rust)$/.test(lang);
      o += '<div class="cb"><div class="cbh"><span>' + e2(lang) + ' · ' + code.split('\n').length + ' lines</span><span class="grow"></span><button data-act="copy" data-e="' + ei + '" data-c="' + ci + '">Copy</button>' + (isO ? '<button data-act="load" data-e="' + ei + '" data-c="' + ci + '">Load</button><button data-act="run" data-e="' + ei + '" data-c="' + ci + '">Run</button>' : '') + '</div><pre>' + e2(code) + '</pre></div>'; ci++;
    }
    return o + mdText(t.slice(last));
  }

  // ── messages
  function actHTML(en) {
    const st = en.steps || []; if (!st.length && !en.live) return '';
    const head = en.live ? '<span class="spin"><i></i><i></i><i></i><i></i></span><span>' + e2(en.phase || 'Working…') + '</span><span class="el">' + en.secs + 's</span>' : '<span class="adot">✓</span><span>Worked for ' + en.secs + 's</span><span class="el">' + st.length + ' steps</span>';
    return '<details class="act2' + (en.live ? ' live' : '') + '"' + (en.live ? ' open' : '') + '><summary>' + head + '<span class="chev">▾</span></summary><div class="alist">' + st.map(s => '<div class="ar2 ' + (s.cls || '') + '">' + e2(s.t) + '</div>').join('') + '</div></details>';
  }
  function entryHTML(ei) {
    const en = log[ei]; if (!en) return '';
    if (en.k === 'me') return '<div class="msg u" data-i="' + ei + '"><div class="who"><b>YOU</b></div><div class="body">' + (en.html || e2(en.text || '').replace(/\n/g, '<br>')) + '</div></div>';
    if (en.k === 'sys' || en.k === 'err') return '<div class="msg sysn" data-i="' + ei + '"><div class="body ' + en.k + '">' + (en.html || e2(en.text || '')) + '</div></div>';
    const has = codesOf(en.text || '').some(c => /^(onyx|rs|rust)$/.test(c.lang));
    return '<div class="msg" data-i="' + ei + '"><div class="who"><b>AIX ALPHA XQ</b><span class="chip">' + MODEL + '</span>' + (!en.live && en.secs != null ? '<span class="chip g">' + en.secs + 's</span>' : '') + (en.cr != null ? '<span class="chip a">' + (en.cr === 'admin' ? 'admin · unlimited' : en.cr + ' credits') + '</span>' : '') + '</div>' +
      actHTML(en) + '<div class="body">' + md(en.text || '', ei) + (en.live && !(en.text || '').trim() ? '<span class="typing"><i></i><i></i><i></i></span>' : '') + '</div>' +
      (en.live ? '' : '<div class="act"><button data-act="copyall" data-e="' + ei + '">Copy answer</button>' + (has ? '<button data-act="load" data-e="' + ei + '" data-c="-1">Load code</button><button data-act="run" data-e="' + ei + '" data-c="-1">Run code</button>' : '') + '<button data-act="retry" data-e="' + ei + '">Try again</button></div>') + '</div>';
  }
  function nearBottom() { const l = el('aixLog'); return !l || l.scrollHeight - l.scrollTop - l.clientHeight < 140; }
  function renderLog() {
    const l = el('aixLog'); if (!l) return;
    l.innerHTML = log.length ? '<div class="wrap">' + log.map((_, i) => entryHTML(i)).join('') + '</div>' : emptyHTML();
    l.querySelectorAll('[data-tile]').forEach(b => b.onclick = () => { const p = el('aixPrompt'); if (p) { p.value = b.dataset.tile; p.focus(); } });
    l.scrollTop = l.scrollHeight;
  }
  function emptyHTML() {
    const hy = document.body.classList.contains('hybrid'), tiles = ['A focus timer with presets and a progress ring', 'A two-page website for a coffee shop', 'A snake game with score and game over', 'A dashboard with live charts'];
    return '<div class="empty"><h2>AIX ALPHA XQ</h2><div>' + (hy ? 'Type anything: the code, canvas, preview and look all change.' : 'Tell XQ what to build in ONYX. It writes the program, runs it, and fixes its own errors.') + '</div><div class="tiles">' + tiles.map(t => '<div class="tile" data-tile="' + e2(t) + '"><b>' + e2(t.split(' ').slice(0, 3).join(' ')) + '</b>' + e2(t) + '</div>').join('') + '</div></div>';
  }
  function pushLog(en) { curThread(); log.push(en); const l = el('aixLog'); if (l) { if (log.length === 1) l.innerHTML = '<div class="wrap"></div>'; l.firstElementChild.insertAdjacentHTML('beforeend', entryHTML(log.length - 1)); l.scrollTop = l.scrollHeight; } saveChats(); return en; }
  function paintEntry(en) {
    const i = log.indexOf(en), l = el('aixLog'); if (i < 0 || !l) return; const old = l.querySelector('[data-i="' + i + '"]'), stick = nearBottom();
    if (old) { const keep = [...old.querySelectorAll('details.act2')].map(d => d.open); old.outerHTML = entryHTML(i); if (!en.live) { const n = l.querySelector('[data-i="' + i + '"] details.act2'); if (n && keep[0] === false) n.open = false; } }
    if (stick) l.scrollTop = l.scrollHeight;
  }
  function bubble(kind, html) { const en = pushLog({ k: kind === 'me' ? 'me' : kind, html }); const c = T; if (c && c.title === 'New chat' && kind === 'me') c.title = html.replace(/<[^>]*>/g, '').slice(0, 48) || c.title; drawThreads(); return en; }
  function setTop() { try { src.setSelectionRange(0, 0); src.scrollTop = 0; src.scrollLeft = 0; if (typeof sync === 'function') sync(); } catch (e) {} }
  function useCode(code, runIt) { stopAnim(); src.value = code; errLine = 0; paint(); setTop(); pos(); if (runIt) run(); }
  function logClick(ev) {
    const b = ev.target.closest('button[data-act]'); if (!b) return; const ei = +b.dataset.e, en = log[ei]; if (!en) return; const ci = +b.dataset.c, cs = codesOf(en.text || '');
    const pick = () => ci >= 0 ? cs[ci] : [...cs].reverse().find(c => /^(onyx|rs|rust)$/.test(c.lang));
    if (b.dataset.act === 'copy') { const c = cs[ci]; if (c) copyText(c.code); }
    else if (b.dataset.act === 'copyall') copyText(stripThink(en.text || ''));
    else if (b.dataset.act === 'load') { const c = pick(); if (c) { useCode(c.code, false); toast('Loaded into the editor'); } }
    else if (b.dataset.act === 'run') { const c = pick(); if (c) { useCode(c.code, true); } }
    else if (b.dataset.act === 'retry') { const u = log.slice(0, ei).reverse().find(x => x.k === 'me'); const ta = el('aixPrompt'); if (u && ta) { ta.value = u.text || (u.html || '').replace(/<[^>]*>/g, ''); ta.focus(); toast('Edit it if you like, then Send'); } }
  }
  function setBusy() { const b = el('aixGo'); if (b) { b.disabled = busy; b.textContent = busy ? 'Working…' : (document.body.classList.contains('hybrid') ? 'Send' : 'Build with XQ'); } const s = el('aixStop'); if (s) s.disabled = !busy; }

  async function ask(userText, opts) {
    if (busy || !S.ready) return; busy = true; setBusy();
    const o = opts || {}; let tries = 0, wrote = false, gd = '', errMsg = '', lastEn = null;
    const startCr = S.credits, label0 = o.label || userText.split('\n')[0].slice(0, 80), t0 = Date.now(); let text = userText;
    const th = curThread(); if (th.title === 'New chat') { th.title = label0.slice(0, 48); } th.ts = Date.now(); drawThreads();
    clearInterval(tick);
    try {
      while (true) {
        msgs.push({ role: 'user', content: text });
        pushLog({ k: 'me', text: o.label || text });
        const hasCur = /The program currently|CURRENT PROGRAM|Start from this code/.test(text);
        const en = pushLog({ k: 'xq', text: '', live: true, phase: 'Thinking…', secs: 0, steps: [{ t: 'Read your request' + (hasCur ? ' and the code in the editor' : '') }, { t: 'Sent it to AIX ALPHA XQ on your node' }] }); lastEn = en;
        const ts = Date.now(); tick = setInterval(() => { en.secs = Math.round((Date.now() - ts) / 1000); paintEntry(en); }, 1000);
        const hist = msgs.slice(-9).map((m, i, arr) => i === arr.length - 1 ? m : { role: m.role, content: m.role === 'user' ? m.content.replace(/\n\nThe program currently[\s\S]*$/, '').replace(/\n\nStart from this code:[\s\S]*$/, '') : m.content.replace(/```onyx[\s\S]*?```/g, '[program]') });
        let lastPaint = 0, lastCodePaint = 0;
        let reply;
        try {
          reply = await stream([{ role: 'system', content: SYS }, ...hist], +(el('aixTok') ? el('aixTok').value : 16384), t => {
            en.text = t; const c = lastCode(stripThink(t));
            en.phase = c ? 'Writing the program (' + c.split('\n').length + ' lines)…' : 'Thinking…';
            if (c && Date.now() - lastCodePaint > 250) { lastCodePaint = Date.now(); src.value = c; paint(); src.scrollTop = src.scrollHeight; if (typeof sync === 'function') sync(); }
            if (Date.now() - lastPaint > 120) { lastPaint = Date.now(); paintEntry(en); }
          });
        } finally { clearInterval(tick); }
        const clean = stripThink(reply); msgs.push({ role: 'assistant', content: clean }); en.text = clean; en.secs = Math.round((Date.now() - ts) / 1000);
        const gb = guiBlock(clean); const gdone = gb ? gui(gb) : ''; if (gdone) { gd = gdone; en.steps.push({ t: 'Changed the look: ' + gdone, cls: 'ok' }); }
        const code = lastCode(clean);
        if (!code) { en.steps.push({ t: 'Answered in words' }); en.live = false; paintEntry(en); break; }
        wrote = true; en.steps.push({ t: 'Loaded ' + code.split('\n').length + ' lines into the editor', cls: 'ok' });
        src.value = code; errLine = 0; paint(); setTop(); pos(); run();
        const bad = window.__lastErr ? Onyx.formatError(window.__lastErr, code) : '';
        if (!bad) { en.steps.push({ t: 'Ran the program: no errors' + (I && I.files && I.files.length ? ', ' + I.files.length + ' files built' : ''), cls: 'ok' }); en.live = false; paintEntry(en); break; }
        en.steps.push({ t: 'Ran the program: ' + bad.split('\n')[0], cls: 'bad' });
        if (++tries > 2) { en.steps.push({ t: 'Gave up after 2 fix attempts. See the Debug tab.', cls: 'bad' }); en.live = false; paintEntry(en); bubble('sys', 'XQ could not fix it in 2 tries. Open the Debug tab for the error.'); break; }
        en.steps.push({ t: 'Sent the error back to XQ to fix (try ' + tries + ' of 2)', cls: 'warn' }); en.live = false; paintEntry(en);
        text = 'Running the program gave this error:\n' + bad + '\nReturn the whole corrected program.'; o.label = 'Auto-fix: ' + bad.split('\n')[0];
      }
    } catch (e) { errMsg = e.message; if (lastEn) { lastEn.live = false; lastEn.steps.push({ t: 'Failed: ' + e.message, cls: 'bad' }); paintEntry(lastEn); } bubble('err', e2(e.message)); }
    clearInterval(tick); busy = false; proc = null; setBusy(); await refreshMe();
    const used = !S.owner && typeof startCr === 'number' && typeof S.credits === 'number' ? Math.max(0, +(startCr - S.credits).toFixed(2)) : 0;
    if (lastEn) { lastEn.cr = S.owner ? 'admin' : used; paintEntry(lastEn); } saveChats(); drawThreads();
    try { window.__studio && window.__studio.log({ type: 'xq', title: label0, ok: !errMsg, detail: errMsg ? 'failed: ' + errMsg : (wrote ? 'program written and run' : gd ? 'GUI: ' + gd : 'answered') + (tries ? ' · auto-fixed ' + tries + '×' : '') + (S.owner ? ' · admin, unlimited' : ''), used, code: wrote ? src.value : undefined }); } catch (e) { /* history is optional */ }
  }

  // ── drawing the page: history on the left, conversation in the middle, composer at the bottom
  function draw() {
    if (!view) return;
    const kept = el('aixPrompt') ? el('aixPrompt').value : '', hy = document.body.classList.contains('hybrid');
    let top = '<div class="xqtop"><button id="xqMenu" title="Chat history">☰ History</button><b>AIX ALPHA XQ</b><span class="chip">' + MODEL + '</span>';
    let setup = '';
    if (!canRun()) {
      setup = '<div class="aixcard"><p>XQ talks to your AIX node from the <b>ONYX Mac app</b>. A web page cannot call other servers, so the app runs the connection for it.</p><div class="row"><button id="aixInst" class="run" hidden>Install as Mac app</button></div><p class="tag" id="aixInstNote">In the Claude desktop app, open this artifact and choose “Install as Mac app”. Until then, look and run commands work here: type help.</p></div>';
    } else if (!S.token) {
      setup = '<div class="aixcard"><p>Sign in with your AIX ALPHA account. Credits and the API key come from that account, and XQ runs on your node.</p>' +
        '<div class="aixform"><input id="aixUser" placeholder="Username or email" autocomplete="username"><input id="aixPass" type="password" placeholder="Password" autocomplete="current-password"><button id="aixConn" class="run">Connect</button></div>' +
        '<details><summary class="tag">Backend address</summary><input id="aixBackend" value="' + e2(S.backend) + '" style="width:100%;margin-top:6px"></details>' +
        '<p class="tag">Connect signs in and creates one API key named “ONYX app” on your account (revoke it any time on the API page). Your password is not saved.</p><div id="aixMsg" class="tag" role="status"></div></div>';
    } else {
      top += '<span class="dot ' + (S.node ? 'on' : 'off') + '"></span><span class="tag">' + (S.node ? 'node online' : 'node offline') + '</span><span class="sp"></span><span class="tag">' + e2(S.email) + '</span><span class="aixcr">' + (S.owner ? 'ADMIN · unlimited credits' : (S.credits == null ? '…' : S.credits + ' credits')) + '</span><button id="aixRef" title="Refresh balance">↻</button><button id="aixOut">Sign out</button>';
      if (!S.key) setup = '<div class="errbox">Signed in, but there is no ONYX app key yet. Sign out and connect again.</div>';
    }
    top += '</div>';
    const side = '<aside class="xqside"><div class="xqs1"><button id="xqNew" class="run">＋ New chat</button><input id="xqSearch" placeholder="Search chats" value="' + e2(sideQ) + '"></div><div id="xqThreads"></div><div class="tag" style="padding:8px 10px">' + (canRun() ? 'Saved on this Mac in ~/.onyx' : 'Saved in this browser') + '</div></aside>';
    let comp = '';
    if (S.token || hy) {
      comp = '<div class="xqin"><div class="row xqchips">' + (S.ready ? '<button class="chip" data-a="explain">Explain</button><button class="chip" data-a="fix">Fix errors</button><button class="chip" data-a="tests">Add tests</button><button class="chip" data-a="improve">Improve it</button><button class="chip" data-a="compile">Compile app</button><label class="tag">Reply size <select id="aixTok"><option value="4096">4k</option><option value="8192">8k</option><option value="16384" selected>16k</option><option value="32768">32k</option></select></label>' : '') + (S.ready && !hy ? '<label class="tag"><input type="checkbox" id="aixCur" checked> Start from the code in the editor</label>' : '') + '</div>' +
        '<form id="xqForm" onsubmit="return false"><textarea id="aixPrompt" rows="2" placeholder="' + (hy ? 'Type what you want: “make it a galaxy”, “theme ocean”, “run”, or “help”' : 'Tell XQ what to build in ONYX. For example: a glowing galaxy animation, or a two-page website.') + '"></textarea><button id="aixStop" disabled>Stop</button><button id="aixGo" class="run">' + (hy ? 'Send' : 'Build with XQ') + '</button></form>' +
        '<div class="tag">' + (S.ready ? 'XQ output costs 2.5× the normal credit rate. Commands like “theme ocean”, “run” or “step” are free.' : 'Not connected: look and run commands work (type help). Connect to let XQ write code.') + '</div></div>';
    }
    view.innerHTML = '<div class="xq' + (sideOpen ? ' side' : '') + '">' + side + '<section class="xqmain">' + top + setup + '<div id="aixLog" class="xqlog"></div>' + comp + '</section></div>';
    if (el('aixPrompt')) el('aixPrompt').value = kept;
    renderLog(); drawThreads(); wire(); setBusy();
  }
  function wire() {
    if (el('aixConn')) { el('aixConn').onclick = connect; el('aixPass').onkeydown = e => { if (e.key === 'Enter') connect(); }; }
    if (el('aixOut')) el('aixOut').onclick = signOut;
    if (el('aixRef')) el('aixRef').onclick = refreshMe;
    if (el('aixStop')) el('aixStop').onclick = () => { try { proc && proc.kill(); } catch (e) { /* gone */ } };
    if (el('aixGo')) el('aixGo').onclick = send;
    if (el('xqMenu')) el('xqMenu').onclick = () => { sideOpen = !sideOpen; setSide(); };
    if (el('xqNew')) el('xqNew').onclick = newChat;
    if (el('xqSearch')) el('xqSearch').oninput = e => { sideQ = e.target.value; drawThreads(); };
    if (el('aixLog')) el('aixLog').onclick = logClick;
    if (el('aixPrompt')) { const ta = el('aixPrompt'); ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }; ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(220, ta.scrollHeight) + 'px'; }; }
    document.querySelectorAll('#v-aix .chip[data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a, code = '\n```onyx\n' + src.value + '\n```';
      if (a === 'compile') { bubble('me', 'compile'); bubble('sys', e2(local('compile'))); return; }
      const T2 = { explain: ['Explain what this ONYX program does in plain words, in a short list. Do not return code.' + code, 'Explain this code'], fix: ['Find and fix any bugs or errors in this program. Return the whole program.' + code, 'Fix errors'], tests: ['Add test "name" { } blocks that cover the main functions of this program, keep everything else the same, and return the whole program.' + code, 'Add tests'], improve: ['Make this program noticeably better: a more polished design, smoother feel and useful extra features, without breaking anything that works. Return the whole program.' + code, 'Improve it'] }[a];
      if (T2) ask(T2[0], { label: T2[1] });
    });
    const ib = el('aixInst'); if (ib) installButton(ib, el('aixInstNote'));
  }
  async function installButton(btn, note) {
    try {
      const st = await desk?.install?.state?.();
      if (st === 'available') { btn.hidden = false; btn.onclick = async () => { const r = await desk.install.request(); if (r === 'installed') toast('Installing ONYX…'); }; }
      else if (st === 'installed' && desk.install.open) { btn.hidden = false; btn.textContent = 'Open the ONYX app'; btn.onclick = () => desk.install.open(); }
    } catch (e) { /* no install here */ }
  }

  // ── send: free local commands first, then XQ
  function send() {
    const ta = el('aixPrompt'), t = ta.value.trim(); if (!t) { toast('Type something'); return; }
    if (busy) { toast('XQ is still working. Press Stop to cancel.'); return; }
    const hy = document.body.classList.contains('hybrid'), loc = local(t), reset = () => { ta.value = ''; ta.style.height = ''; };
    if (loc !== null) { reset(); bubble('me', e2(t)); bubble('sys', e2(loc)); return; }
    if (!S.ready) { reset(); bubble('me', e2(t)); bubble('sys', canRun() ? 'Connect your AIX ALPHA account so XQ can change the code. Look and run commands still work: type help.' : 'XQ needs the ONYX Mac app: install it from the Claude desktop app. Look and run commands work here: type help.'); return; }
    const useCur = (hy || (el('aixCur') && el('aixCur').checked)) && src.value.trim();
    const cur = useCur ? '\n\nThe program currently in the editor (change it to do what I asked and keep everything else; return the whole program):\n```onyx\n' + src.value + '\n```' : '';
    reset(); ask(t + cur, { label: t });
  }
  const THEMES = { onyx: '', ocean: 't-ocean', ember: 't-ember', forest: 't-forest', light: 'light', aix: 't-aix', 'aix alpha': 't-aix' };
  const LAYS = { split: '', code: 'lay-code', 'code wide': 'lay-code', canvas: 'lay-canvas', 'canvas wide': 'lay-canvas', only: 'lay-only', 'canvas only': 'lay-only' };
  function setSel(id, v) { const s = el(id); if (!s || ![...s.options].some(o => o.value === v)) return false; s.value = v; s.dispatchEvent(new Event('change')); return true; }
  function gui(o) {
    const d = [];
    if (o.theme != null) { const v = THEMES[String(o.theme).toLowerCase()]; if (v !== undefined && setSel('thm', v)) d.push('theme ' + o.theme); }
    if (o.layout != null) { const v = LAYS[String(o.layout).toLowerCase()]; if (v !== undefined && setSel('lay', v)) d.push('layout ' + o.layout); }
    if (o.mode != null && setSel('mode', /hyb/i.test(o.mode) ? 'hybrid' : 'ide')) d.push('mode ' + o.mode);
    if (o.zoom != null) { const s = String(o.zoom).toLowerCase().replace('%', ''), n = s === 'fit' ? 'fit' : String([0.5, 1, 1.5, 2].reduce((b, x) => Math.abs(x - +s / 100) < Math.abs(b - +s / 100) ? x : b)); if (el('czoom')) { el('czoom').value = n; el('czoom').dispatchEvent(new Event('change')); } else { cview.z = n; try { localStorage.setItem('onyx.cview', JSON.stringify(cview)); } catch (e) { } } d.push('zoom ' + o.zoom); }
    if (o.grid != null) { const on = o.grid === true || /^(on|true|yes)$/i.test(String(o.grid)); if (el('cgrid')) { el('cgrid').checked = on; el('cgrid').dispatchEvent(new Event('change')); } else { cview.g = on; } d.push('grid ' + (on ? 'on' : 'off')); }
    if (o.backdrop != null) { const v = /check/i.test(o.backdrop) ? 'chk' : ''; if (el('cbg')) { el('cbg').value = v; el('cbg').dispatchEvent(new Event('change')); } else { cview.bg = v; } d.push('backdrop ' + o.backdrop); }
    if (o.font != null) { const b = el(/small|less|down/i.test(o.font) ? 'fsm' : 'fsp'); if (b) { b.click(); b.click(); d.push('text ' + o.font); } }
    if (o.focus != null) { const on = o.focus === true || /^(on|true|yes)$/i.test(String(o.focus)); if (document.body.classList.contains('full') !== on) { document.body.classList.toggle('full'); if (el('cfull')) el('cfull').textContent = on ? 'Unfocus' : 'Focus'; } d.push('focus ' + (on ? 'on' : 'off')); }
    return d.join(', ');
  }
  function local(raw) {
    const t = raw.trim().toLowerCase().replace(/[.!]+$/, ''); let m;
    if (t === 'help' || t === '?') return 'Free commands: run · stop · preview · debug · errors · trace on/off · step · new · save · compile [as cli/html] [name] · history · example <name> · examples · theme onyx/ocean/ember/forest/light/aix · layout split/code/canvas/only · mode ide/hybrid · zoom fit/50/100/150/200 · grid on/off · backdrop black/checker · text bigger/smaller · focus on/off. Anything else goes to XQ, which edits the code and canvas for you.';
    if (t === 'preview' || t === 'site' || t === 'show site') { show('prev'); return 'Showing the preview.'; }
    if (t === 'errors' || t === 'error' || t === 'full errors') { show('err'); return 'Showing the full error report.'; }
    if (t === 'debug' || t === 'problems') { show('dbg'); return 'Showing the debugger.'; }
    if (t === 'time travel' || t === 'step' || t === 'steps') { try { localStorage.setItem('onyx.rec', '1'); } catch (e) { } run(); show('dbg'); return 'Recorded the run. Use the slider in Debug to step through it.'; }
    if (t === 'trace on' || t === 'trace off') { try { localStorage.setItem('onyx.trace', t === 'trace on' ? '1' : '0'); } catch (e) { } return 'Call tracing is ' + (t === 'trace on' ? 'on' : 'off') + '. Press run, then open Debug.'; }
    if (t === 'run' || t === 'go' || t === 'run it') { run(); return 'Ran the program.'; }
    if (t === 'stop') { stopAnim(); return 'Stopped.'; }
    if (t === 'new' || t === 'clear' || t === 'new project') { stopAnim(); window.__keep && window.__keep.allowEmpty(); src.value = ''; errLine = 0; paint(); pos(); return 'Cleared the editor. Tell me what to build.'; }
    if (t === 'history' || t === 'activity') { show('build'); return 'Showing your history in the Build tab.'; }
    if ((m = /^compile(?:\s+(.*))?$/.exec(t))) { if (!window.__studio) return 'Build tools are not loaded.'; window.__studio.compileCmd(m[1]).then(r => bubble('sys', e2(r))); return 'Compiling… (details in the Build tab)'; }
    if (t === 'save') { saveProject(); return 'Saving to ~/ONYX/projects…'; }
    if (t === 'examples') return 'Examples: ' + EXAMPLES.map(e => e.name).join(', ') + '. Type: example <name>';
    if ((m = /^(?:example|load|open)\s+(.+)$/.exec(t))) { const e = EXAMPLES.find(x => x.name.toLowerCase().includes(m[1])); if (!e) return 'No example called “' + m[1] + '”. Type examples.'; stopAnim(); src.value = e.code; errLine = 0; paint(); pos(); run(); return 'Loaded and ran “' + e.name + '”.'; }
    if ((m = /^theme\s+(.+)$/.exec(t))) return gui({ theme: m[1] }) || 'Themes: onyx, ocean, ember, forest, light, aix.';
    if ((m = /^layout\s+(.+)$/.exec(t))) return gui({ layout: m[1] }) || 'Layouts: split, code, canvas, only.';
    if ((m = /^mode\s+(.+)$/.exec(t))) return gui({ mode: m[1] }) || 'Modes: ide, hybrid.';
    if ((m = /^zoom\s+(\S+)$/.exec(t))) return gui({ zoom: m[1] }) || 'Zoom: fit, 50, 100, 150, 200.';
    if ((m = /^grid\s+(on|off)$/.exec(t))) return gui({ grid: m[1] });
    if ((m = /^backdrop\s+(black|checker)$/.exec(t))) return gui({ backdrop: m[1] });
    if ((m = /^(?:text|font)\s+(bigger|smaller)$/.exec(t))) return gui({ font: m[1] });
    if ((m = /^focus(?:\s+(on|off))?$/.exec(t))) return gui({ focus: m[1] || (document.body.classList.contains('full') ? 'off' : 'on') });
    return null;
  }

  // ── save to the Mac
  async function saveProject() {
    if (!(await fullAccess(true))) { toast('Saving needs the ONYX Mac app'); return; }
    try {
      const d = new Date(), z = n => String(n).padStart(2, '0');
      const name = 'onyx-' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '.onyx';
      await desk.fs.mkdir('~/ONYX/projects', { recursive: true });
      await desk.fs.writeFile('~/ONYX/projects/' + name, src.value, 'utf8');
      toast('Saved to ~/ONYX/projects/' + name); window.__studio && window.__studio.log({ type: 'save', title: name, detail: '~/ONYX/projects/' + name, code: src.value, path: '~/ONYX/projects/' + name });
    } catch (e) { toast('Could not save: ' + e.message); }
  }

  // The app icon, drawn on a square canvas.
  function icon() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, '#12141c'); g.addColorStop(1, '#07080b');
    x.fillStyle = g; x.beginPath(); x.roundRect(8, 8, 240, 240, 52); x.fill();
    const f = x.createLinearGradient(60, 40, 200, 220); f.addColorStop(0, '#7cf5c8'); f.addColorStop(.55, '#5ad7ff'); f.addColorStop(1, '#9b8cff');
    x.fillStyle = f; x.beginPath(); x.moveTo(128, 40); x.lineTo(206, 100); x.lineTo(180, 206); x.lineTo(76, 206); x.lineTo(50, 100); x.closePath(); x.fill();
    x.fillStyle = '#0b0d1288'; x.beginPath(); x.moveTo(128, 40); x.lineTo(150, 118); x.lineTo(128, 206); x.lineTo(106, 118); x.closePath(); x.fill();
    return c.toDataURL('image/png');
  }

  async function init() {
    view = el('v-aix'); desk = await getDesk();
    if (canRun()) {
      try { desk.app.dock.setIcon(icon()).catch(() => { }); } catch (e) { /* optional */ }
      el('savebtn').hidden = false; el('savebtn').onclick = saveProject;
      await loadCfg(); if (S.token) await refreshMe();
    } else if (desk && desk.install) {
      try { const st = await desk.install.state(); const b = el('installbtn'); if (st === 'available' && b) { b.hidden = false; b.onclick = async () => { const r = await desk.install.request(); if (r === 'installed') toast('Installing ONYX…'); }; } } catch (e) { /* none */ }
    }
    await loadChats(); draw();
  }
  function fixError() {
    if (!S.ready) { toast('Connect to AIX XQ first (AIX XQ tab)'); if (!document.body.classList.contains('hybrid')) show('aix'); return; }
    const e = window.__lastErr; if (!e) { toast('There is no error to fix'); return; }
    if (!document.body.classList.contains('hybrid')) show('aix');
    ask('This program fails. Fix it and return the whole corrected program in one ```onyx block.\n\nERROR:\n' + Onyx.formatError(e, src.value) + '\n\nCURRENT PROGRAM:\n```onyx\n' + src.value + '\n```', { label: 'Fix the error' });
  }
  window.__aix = { S, draw, ask, fixError, newChat, busy: () => busy };
  init();
})();
