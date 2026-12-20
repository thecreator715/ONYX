// ONYX sandbox GUI pack — command palette, find/replace, snippets, snapshots, status bar, editing helpers, focus mode, share links.
(function () {
  const $ = id => document.getElementById(id), S = (k, d) => { try { const v = localStorage.getItem('onyx.' + k); return v === null ? d : v; } catch (e) { return d; } }, W = (k, v) => { try { localStorage.setItem('onyx.' + k, v); } catch (e) { } };
  const esc2 = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const css = document.createElement('style'); css.textContent = `
.pal{position:fixed;inset:0;background:#000a;z-index:90;display:flex;justify-content:center;align-items:flex-start;padding-top:12vh}.pal[hidden]{display:none}
.pal .box{width:min(620px,92vw);background:var(--panel);border:1px solid var(--line);border-radius:14px;box-shadow:0 30px 80px #000c;overflow:hidden}
.pal input{width:100%;box-sizing:border-box;background:transparent;border:0;border-bottom:1px solid var(--line);color:var(--txt);font:15px system-ui;padding:14px 16px;outline:none}
.pal .lst{max-height:50vh;overflow:auto}.pal .it{display:flex;gap:10px;padding:8px 16px;cursor:pointer;font-size:13px;align-items:baseline}.pal .it.on{background:var(--panel2);box-shadow:inset 3px 0 var(--acc)}.pal .it b{font-weight:500}.pal .it i{margin-left:auto;font-style:normal;color:var(--dim);font-size:11px}.pal .it mark{background:none;color:var(--acc)}
.fbar{position:absolute;top:6px;right:18px;z-index:5;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;box-shadow:0 8px 30px #0008;max-width:min(560px,92%)}.fbar[hidden]{display:none}.fbar input{background:var(--bg);border:1px solid var(--line);color:var(--txt);border-radius:6px;padding:4px 8px;font:12px ui-monospace,Menlo,monospace;width:150px}.fbar button{padding:3px 8px;font-size:12px}.fbar .tag{min-width:54px}
.sbar{display:flex;gap:16px;padding:3px 14px;background:var(--panel);border-top:1px solid var(--line);font:11px ui-monospace,Menlo,monospace;color:var(--dim);white-space:nowrap;overflow:hidden}.sbar b{color:var(--txt);font-weight:500}.sbar .ok{color:var(--acc)}.sbar .bad{color:var(--err)}.sbar span.sp{flex:1}.sbar a{cursor:pointer;color:var(--dim)}.sbar a:hover{color:var(--acc)}
body.zen header,body.zen .sbar,body.zen #tabs{display:none}body.zen main{height:100vh!important}
body.wrap .code textarea,body.wrap .code pre{white-space:pre-wrap!important;word-break:break-word}
.curline{position:absolute;left:0;right:0;pointer-events:none;background:#ffffff08;border-left:2px solid var(--acc)}
.help{position:fixed;inset:0;background:#000b;z-index:91;display:flex;align-items:center;justify-content:center}.help[hidden]{display:none}.help .box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px 26px;max-width:720px;max-height:80vh;overflow:auto}.help h3{margin:0 0 10px}.help table{border-collapse:collapse;width:100%}.help td{padding:4px 10px;border-bottom:1px solid var(--line);font-size:13px}.help td:first-child{font-family:ui-monospace,Menlo,monospace;color:var(--acc);white-space:nowrap}
.cf{position:fixed;width:8px;height:12px;z-index:99;pointer-events:none}`;
  document.head.appendChild(css);
  const src = window.src || $('src'), isMac = /Mac|iPhone|iPad/.test(navigator.platform), MOD = isMac ? '⌘' : 'Ctrl+';
  const changed = () => { src.dispatchEvent(new Event('input')); try { persist(); } catch (e) { } try { pos(); } catch (e) { } };
  const edit = (v, a, b) => { src.value = v; src.setSelectionRange(a, b == null ? a : b); changed(); src.focus(); };
  const flash = t => { try { toast(t); } catch (e) { } };
  // ── line helpers
  const lineBounds = () => { const v = src.value, a = src.selectionStart, b = src.selectionEnd; const s = v.lastIndexOf('\n', a - 1) + 1; let e = v.indexOf('\n', b > a && v[b - 1] === '\n' ? b - 1 : b); if (e < 0) e = v.length; return [s, e]; };
  const dupLine = () => { const [s, e] = lineBounds(), v = src.value, t = v.slice(s, e); edit(v.slice(0, e) + '\n' + t + v.slice(e), src.selectionStart + t.length + 1, src.selectionEnd + t.length + 1); };
  const delLine = () => { const [s, e] = lineBounds(), v = src.value; edit(v.slice(0, s) + v.slice(e + 1), s); };
  const moveLine = d => { const v = src.value, [s, e] = lineBounds(); if (d < 0 && s === 0) return; if (d > 0 && e >= v.length) return; const blk = v.slice(s, e); if (d < 0) { const ps = v.lastIndexOf('\n', s - 2) + 1, prev = v.slice(ps, s - 1); edit(v.slice(0, ps) + blk + '\n' + prev + v.slice(e), src.selectionStart - prev.length - 1, src.selectionEnd - prev.length - 1); } else { let ne = v.indexOf('\n', e + 1); if (ne < 0) ne = v.length; const nxt = v.slice(e + 1, ne); edit(v.slice(0, s) + nxt + '\n' + blk + v.slice(ne), src.selectionStart + nxt.length + 1, src.selectionEnd + nxt.length + 1); } };
  const toggleComment = () => { const [s, e] = lineBounds(), v = src.value, ls = v.slice(s, e).split('\n'), all = ls.every(l => !l.trim() || /^\s*\/\//.test(l)), o = ls.map(l => !l.trim() ? l : all ? l.replace(/^(\s*)\/\/ ?/, '$1') : l.replace(/^(\s*)/, '$1// ')).join('\n'); edit(v.slice(0, s) + o + v.slice(e), s, s + o.length); };
  const mapSel = f => { const a = src.selectionStart, b = src.selectionEnd; if (a === b) return flash('Select some text first'); const t = f(src.value.slice(a, b)); edit(src.value.slice(0, a) + t + src.value.slice(b), a, a + t.length); };
  const sortLines = () => { const [s, e] = lineBounds(), v = src.value, o = v.slice(s, e).split('\n').sort((x, y) => x.localeCompare(y)).join('\n'); edit(v.slice(0, s) + o + v.slice(e), s, s + o.length); };
  const format = () => { const v = src.value, o = v.replace(/\t/g, '  ').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '\n'); if (o === v) return flash('Already tidy'); const p = src.selectionStart; edit(o, Math.min(p, o.length)); flash('Formatted'); };
  const goLine = n => { const v = src.value.split('\n'); n = Math.max(1, Math.min(v.length, n)); let p = 0; for (let i = 0; i < n - 1; i++) p += v[i].length + 1; edit(src.value, p, p + v[n - 1].length); const lh = parseFloat(getComputedStyle(src).lineHeight) || 20; src.scrollTop = Math.max(0, (n - 6) * lh); };
  // ── auto-close pairs + smart delete
  const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
  src.addEventListener('keydown', e => {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod && !e.altKey && PAIRS[e.key] && S('pairs', '1') === '1') {
      const a = src.selectionStart, b = src.selectionEnd, v = src.value, nx = v[b];
      if (a !== b) { e.preventDefault(); src.setRangeText(e.key + v.slice(a, b) + PAIRS[e.key], a, b, 'preserve'); src.setSelectionRange(a + 1, b + 1); changed(); return; }
      if ((e.key === '"' || e.key === "'") && (/\w/.test(v[a - 1] || '') || nx === e.key)) { if (nx === e.key) { e.preventDefault(); src.setSelectionRange(a + 1, a + 1); } return; }
      e.preventDefault(); src.setRangeText(e.key + PAIRS[e.key], a, b, 'end'); src.setSelectionRange(a + 1, a + 1); changed(); return;
    }
    if (!mod && ')]}'.includes(e.key) && src.value[src.selectionStart] === e.key && src.selectionStart === src.selectionEnd) { e.preventDefault(); src.setSelectionRange(src.selectionStart + 1, src.selectionStart + 1); return; }
    if (e.key === 'Backspace' && src.selectionStart === src.selectionEnd) { const a = src.selectionStart, v = src.value; if (PAIRS[v[a - 1]] && PAIRS[v[a - 1]] === v[a]) { e.preventDefault(); src.setRangeText('', a - 1, a + 1, 'end'); changed(); return; } }
    if (e.key === 'Enter' && !mod && src.selectionStart === src.selectionEnd) { const a = src.selectionStart, v = src.value; if (/[{(\[]/.test(v[a - 1] || '') && PAIRS[v[a - 1]] === v[a]) { const line = v.slice(v.lastIndexOf('\n', a - 1) + 1, a), ind = line.match(/^\s*/)[0]; e.stopImmediatePropagation(); e.preventDefault(); src.setRangeText('\n' + ind + '  \n' + ind, a, a, 'end'); const p = a + 1 + ind.length + 2; src.setSelectionRange(p, p); changed(); return; } }
    if (mod && e.key === '/') { e.preventDefault(); toggleComment(); return; }
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); dupLine(); return; }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); delLine(); return; }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveLine(e.key === 'ArrowUp' ? -1 : 1); return; }
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); format(); return; }
    if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); gotoPrompt(); return; }
    if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(false); return; }
    if (mod && e.key.toLowerCase() === 'h') { e.preventDefault(); openFind(true); return; }
  }, true);
  // ── status bar
  const sb = document.createElement('div'); sb.className = 'sbar'; sb.innerHTML = '<span id="sb-pos"></span><span id="sb-sel"></span><span id="sb-stat"></span><span class="sp"></span><span id="sb-run"></span><span id="sb-snap"></span><a id="sb-pal" title="Command palette">' + MOD + 'K commands</a><a id="sb-help" title="Shortcuts">?</a>';
  document.body.appendChild(sb); const main = document.querySelector('main'); document.body.style.paddingBottom = '0';
  const fit = () => { const h = sb.offsetHeight; main.style.maxHeight = ''; };
  const upd = () => { const v = src.value, a = src.selectionStart, ls = v.slice(0, a).split('\n'), words = (v.match(/\S+/g) || []).length; $('sb-pos').innerHTML = 'Ln <b>' + ls.length + '</b>, Col <b>' + (ls[ls.length - 1].length + 1) + '</b>'; const n = src.selectionEnd - a; $('sb-sel').innerHTML = n ? '<b>' + n + '</b> selected' : ''; $('sb-stat').innerHTML = '<b>' + v.split('\n').length + '</b> lines · <b>' + words + '</b> words · <b>' + v.length + '</b> chars'; const r = window.lastRun || (typeof lastRun !== 'undefined' ? lastRun : null); const errs = (window.__lastErr ? 1 : 0); $('sb-run').innerHTML = r ? '<span class="' + (errs ? 'bad' : 'ok') + '">' + (errs ? '● error' : '● ok') + '</span> ' + r.ms + ' ms · ' + (r.steps || 0) + ' steps' : 'not run yet'; $('sb-snap').innerHTML = snaps.length + ' snapshot' + (snaps.length === 1 ? '' : 's'); };
  ['input', 'keyup', 'click', 'select'].forEach(ev => src.addEventListener(ev, upd)); document.addEventListener('selectionchange', () => { if (document.activeElement === src) upd(); });
  // ── snapshots (version history)
  let snaps = []; try { snaps = JSON.parse(S('snaps', '[]')); } catch (e) { }
  const snapNow = (why) => { const v = src.value; if (!v.trim() || (snaps[0] && snaps[0].code === v)) return false; snaps.unshift({ t: Date.now(), why: why || 'manual', code: v }); snaps = snaps.slice(0, 25); try { W('snaps', JSON.stringify(snaps)); } catch (e) { snaps = snaps.slice(0, 8); try { W('snaps', JSON.stringify(snaps)); } catch (x) { } } upd(); return true; };
  const runBtn = $('run'); runBtn.addEventListener('click', () => { snapNow('run'); setTimeout(upd, 120); }, true);
  addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { snapNow('run'); setTimeout(upd, 150); } }, true);
  const ago = t => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + 's ago' : s < 3600 ? Math.round(s / 60) + 'm ago' : Math.round(s / 3600) + 'h ago'; };
  // ── palette
  const pal = document.createElement('div'); pal.className = 'pal'; pal.hidden = true; pal.innerHTML = '<div class="box"><input id="pin" placeholder="Type a command…" autocomplete="off" spellcheck="false"><div class="lst" id="plst"></div></div>'; document.body.appendChild(pal);
  let items = [], sel = 0, shown = [];
  const score = (q, t) => { q = q.toLowerCase(); t = t.toLowerCase(); if (!q) return 1; let i = 0, s = 0, last = -2; for (let k = 0; k < t.length && i < q.length; k++) if (t[k] === q[i]) { s += (k === last + 1 ? 3 : 1) + (k === 0 || ' :-/'.includes(t[k - 1]) ? 2 : 0); last = k; i++; } return i === q.length ? s : 0; };
  const hi = (q, t) => { if (!q) return esc2(t); let o = '', i = 0; const ql = q.toLowerCase(); for (const c of t) { if (i < ql.length && c.toLowerCase() === ql[i]) { o += '<mark>' + esc2(c) + '</mark>'; i++; } else o += esc2(c); } return o; };
  const drawPal = () => { const q = $('pin').value.trim(); shown = items.map(it => [score(q, it.name), it]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).map(x => x[1]).slice(0, 80); sel = Math.min(sel, Math.max(0, shown.length - 1)); $('plst').innerHTML = shown.map((it, i) => '<div class="it' + (i === sel ? ' on' : '') + '" data-i="' + i + '"><b>' + hi(q, it.name) + '</b><i>' + esc2(it.hint || '') + '</i></div>').join('') || '<div class="it"><b style="color:var(--dim)">No matches</b></div>'; const on = $('plst').querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); };
  const openPal = (list, ph) => { items = list; $('pin').value = ''; $('pin').placeholder = ph || 'Type a command…'; sel = 0; pal.hidden = false; drawPal(); $('pin').focus(); };
  const closePal = () => { pal.hidden = true; src.focus(); };
  const choose = i => { const it = shown[i]; if (!it) return; if (it.sub) { const l = it.sub(); setTimeout(() => openPal(l, it.ph), 0); return; } pal.hidden = true; try { it.run(); } catch (e) { flash('Command failed: ' + e.message); } };
  $('pin').addEventListener('input', () => { sel = 0; drawPal(); });
  $('pin').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closePal(); } else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); drawPal(); } else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); drawPal(); } else if (e.key === 'Enter') { e.preventDefault(); choose(sel); } });
  $('plst').addEventListener('click', e => { const el = e.target.closest('.it'); if (el && el.dataset.i) choose(+el.dataset.i); }); pal.addEventListener('mousedown', e => { if (e.target === pal) closePal(); });
  // ── snippets
  const SNIPS = {
    'function': 'fn name(x) {\n  x * 2\n}\n', 'struct + impl': 'struct Point { x, y = 0 }\nimpl Point {\n  fn dist(self) = math.hypot(self.x, self.y)\n}\nsay Point { x: 3, y: 4 }.dist()\n', 'enum + match': 'enum Mood { Happy, Sad }\nlet m = Mood.Happy\nsay match m {\n  Mood.Happy => "yay",\n  Mood.Sad => "aww",\n}\n',
    'for loop': 'for i in 1..=10 {\n  say i\n}\n', 'list comprehension': 'let squares = [n * n for n in 1..=10]\nsay squares\n', 'map (dictionary)': 'let ages = {"ann": 31, "bob": 27}\nfor (k, v) in ages.items() {\n  say "{k} is {v}"\n}\n',
    'test block': 'test "adds" {\n  assert_eq(1 + 1, 2)\n}\n', 'animation loop': 'canvas.size(600, 400)\nanimate(|t| {\n  ui.backdrop()\n  canvas.circle(300 + math.sin(t) * 150, 200, 30)\n})\n', 'UI button': 'canvas.size(400, 240)\nui.backdrop()\nif ui.button("Click me", 130, 90, 140, 44) {\n  say "clicked"\n}\n',
    'website page': 'emit("index.html", """<!doctype html>\n<html><body style="font-family:system-ui;padding:40px">\n  <h1>Hello from ONYX</h1>\n</body></html>""")\n', 'table + chart': 'let sales = {"Mon": 4, "Tue": 7, "Wed": 3}\nsay table(sales.items(), ("day", "n"))\nsay chart(sales)\n', 'memoized fib': 'let slow = memoize(|n| if n < 2 { n } else { fib(n) })\nsay slow(30)\n',
    'error handling': 'let r = "12x".to_int()\nsay match r {\n  Ok(n) => "got {n}",\n  Err(e) => "bad: {e}",\n}\n', 'benchmark': 'let ms = bench(|| [n * n for n in 0..10000], 20)\nsay "avg {ms.round_to(3)} ms"\n',
  };
  const insert = t => { const a = src.selectionStart, b = src.selectionEnd, v = src.value, pre = a > 0 && v[a - 1] !== '\n' ? '\n' : ''; src.setRangeText(pre + t, a, b, 'end'); changed(); src.focus(); };
  // ── find & replace
  const fb = document.createElement('div'); fb.className = 'fbar'; fb.hidden = true; fb.innerHTML = '<input id="fq" placeholder="Find" spellcheck="false"><input id="fr" placeholder="Replace" spellcheck="false"><span class="tag" id="fc"></span><button id="fprev">↑</button><button id="fnext">↓</button><button id="fcase" title="Match case">Aa</button><button id="frep">Replace</button><button id="fall">All</button><button id="fx">✕</button>';
  const edwrap = document.querySelector('.ed'); (edwrap.parentNode.style.position = 'relative'); edwrap.parentNode.appendChild(fb);
  let cs = false, mi = -1;
  const matches = () => { const q = $('fq').value; if (!q) return []; const v = cs ? src.value : src.value.toLowerCase(), n = cs ? q : q.toLowerCase(), o = []; let i = 0; while ((i = v.indexOf(n, i)) >= 0) { o.push(i); i += Math.max(1, n.length); } return o; };
  const fcount = () => { const m = matches(); $('fc').textContent = $('fq').value ? (m.length ? (mi >= 0 ? mi + 1 + '/' : '') + m.length : 'none') : ''; return m; };
  const fgo = d => { const m = fcount(); if (!m.length) return; const p = src.selectionStart; if (d > 0) { mi = m.findIndex(x => x >= (src.selectionEnd > p ? src.selectionEnd : p + (src.selectionEnd === p ? 0 : 0))); if (mi < 0) mi = 0; if (m[mi] === p && src.selectionEnd === p + $('fq').value.length) mi = (mi + 1) % m.length; } else { mi = m.length - 1; for (let k = m.length - 1; k >= 0; k--) if (m[k] < p) { mi = k; break; } } const a = m[mi]; src.focus(); src.setSelectionRange(a, a + $('fq').value.length); const ln = src.value.slice(0, a).split('\n').length, lh = parseFloat(getComputedStyle(src).lineHeight) || 20; if ((ln - 1) * lh < src.scrollTop || (ln + 2) * lh > src.scrollTop + src.clientHeight) src.scrollTop = Math.max(0, (ln - 5) * lh); fcount(); $('fq').focus(); upd(); };
  const openFind = rep => { fb.hidden = false; $('fr').style.display = rep ? '' : 'none'; $('frep').style.display = $('fall').style.display = rep ? '' : 'none'; const s = src.value.slice(src.selectionStart, src.selectionEnd); if (s && !s.includes('\n')) $('fq').value = s; $('fq').focus(); $('fq').select(); fcount(); };
  const replaceOne = () => { const q = $('fq').value, a = src.selectionStart, b = src.selectionEnd; if (!q) return; const cur = src.value.slice(a, b); if ((cs ? cur : cur.toLowerCase()) === (cs ? q : q.toLowerCase())) { src.setRangeText($('fr').value, a, b, 'end'); changed(); } fgo(1); };
  const replaceAll = () => { const q = $('fq').value; if (!q) return; const m = matches(); if (!m.length) return; let v = src.value, o = '', last = 0; for (const i of m) { o += v.slice(last, i) + $('fr').value; last = i + q.length; } o += v.slice(last); const n = m.length; edit(o, 0); fcount(); flash('Replaced ' + n + (n === 1 ? ' match' : ' matches')); };
  $('fq').oninput = () => { mi = -1; fcount(); }; $('fnext').onclick = () => fgo(1); $('fprev').onclick = () => fgo(-1); $('fx').onclick = () => { fb.hidden = true; src.focus(); }; $('frep').onclick = replaceOne; $('fall').onclick = replaceAll; $('fcase').onclick = () => { cs = !cs; $('fcase').style.color = cs ? 'var(--acc)' : ''; mi = -1; fcount(); };
  fb.addEventListener('keydown', e => { if (e.key === 'Escape') { fb.hidden = true; src.focus(); } else if (e.key === 'Enter') { e.preventDefault(); if (e.target.id === 'fr') replaceOne(); else fgo(e.shiftKey ? -1 : 1); } });
  // ── prompts
  const gotoPrompt = () => { const n = src.value.split('\n').length; openPal([{ name: 'Type a line number (1–' + n + ') then pick this', hint: '', run: () => { } }], 'Go to line…'); $('pin').oninput = null; const h = e => { if (e.key === 'Enter') { const v = parseInt($('pin').value, 10); if (v) { e.stopImmediatePropagation(); pal.hidden = true; goLine(v); } $('pin').removeEventListener('keydown', h, true); } else if (e.key === 'Escape') $('pin').removeEventListener('keydown', h, true); }; $('pin').addEventListener('keydown', h, true); };
  // ── settings
  const bodyFlag = (k, c, on) => { document.body.classList.toggle(c, on); W(k, on ? '1' : '0'); };
  if (S('wrap', '0') === '1') document.body.classList.add('wrap');
  let live = S('live', '0') === '1', liveT = 0; src.addEventListener('input', () => { if (!live) return; clearTimeout(liveT); liveT = setTimeout(() => { try { if (!document.hidden && typeof running !== 'undefined') $('run').click(); } catch (e) { } }, 900); });
  let conf = S('confetti', '1') === '1', hadErr = false;
  const confetti = () => { const cols = ['#7cf5c8', '#9b8cff', '#ffcf70', '#ff6b7a', '#5ad7ff']; for (let i = 0; i < 70; i++) { const d = document.createElement('div'); d.className = 'cf'; const x = innerWidth / 2 + (Math.random() - 0.5) * 200, y = innerHeight * 0.35; d.style.cssText += `left:${x}px;top:${y}px;background:${cols[i % 5]};border-radius:${Math.random() > .5 ? '50%' : '2px'}`; document.body.appendChild(d); const dx = (Math.random() - 0.5) * 700, dy = 200 + Math.random() * 400; d.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }], { duration: 1100 + Math.random() * 700, easing: 'cubic-bezier(.2,.7,.4,1)' }).onfinish = () => d.remove(); } };
  runBtn.addEventListener('click', () => setTimeout(() => { const bad = !!window.__lastErr; if (conf && hadErr && !bad) confetti(); hadErr = bad; upd(); }, 220));
  // ── share links
  const toB64 = s => btoa(unescape(encodeURIComponent(s))), fromB64 = s => decodeURIComponent(escape(atob(s)));
  const shareLink = () => { const u = location.href.split('#')[0] + '#code=' + toB64(src.value); copy(u, 'Share link copied (' + Math.round(u.length / 1024 * 10) / 10 + ' KB)'); };
  const copy = (t, msg) => { const done = () => flash(msg || 'Copied'); try { navigator.clipboard.writeText(t).then(done, () => { fallback(); }); } catch (e) { fallback(); } function fallback() { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { flash('Copy blocked'); } ta.remove(); } };
  const asMarkdown = () => { const o = $('v-out'), t = o ? o.innerText.trim() : ''; copy('```onyx\n' + src.value.replace(/\n$/, '') + '\n```\n' + (t ? '\nOutput:\n```\n' + t + '\n```\n' : ''), 'Copied as Markdown'); };
  try { const m = /#code=([A-Za-z0-9+/=]+)/.exec(location.hash); if (m) { const c = fromB64(m[1]); setTimeout(() => { src.value = c; changed(); flash('Loaded shared code'); }, 400); } } catch (e) { }
  // ── help
  const SC = [[MOD + 'Enter', 'Run'], [MOD + 'K', 'Command palette'], [MOD + 'F / ' + MOD + 'H', 'Find / find & replace'], [MOD + 'G', 'Go to line'], [MOD + 'D', 'Duplicate line'], [MOD + 'Shift+K', 'Delete line'], ['Alt+↑ / Alt+↓', 'Move line up / down'], [MOD + '/', 'Toggle comment'], ['Alt+Shift+F', 'Format document'], [MOD + '.', 'Focus (zen) mode'], ['F1 or ?', 'This list'], ['Tab', 'Indent (2 spaces)'], ['Esc', 'Close palette, find bar or help']];
  const help = document.createElement('div'); help.className = 'help'; help.hidden = true; help.innerHTML = '<div class="box"><h3>Keyboard shortcuts</h3><table>' + SC.map(r => '<tr><td>' + esc2(r[0]) + '</td><td>' + esc2(r[1]) + '</td></tr>').join('') + '</table></div>'; document.body.appendChild(help); help.onmousedown = e => { if (e.target === help) help.hidden = true; };
  // ── command list
  const opts = (id) => [...$(id).options].map(o => ({ v: o.value, t: o.textContent }));
  const cmds = () => {
    const L = []; const add = (name, hint, run, sub, ph) => L.push({ name, hint, run, sub, ph });
    add('Run program', MOD + 'Enter', () => $('run').click()); add('Stop', '', () => $('stop').click()); add('Run tests', '', () => $('tests').click());
    add('Format document', 'Alt+Shift+F', format); add('Find…', MOD + 'F', () => openFind(false)); add('Find and replace…', MOD + 'H', () => openFind(true)); add('Go to line…', MOD + 'G', gotoPrompt);
    add('Duplicate line', MOD + 'D', dupLine); add('Delete line', MOD + 'Shift+K', delLine); add('Toggle comment', MOD + '/', toggleComment); add('Sort selected lines A→Z', '', sortLines);
    add('Selection to UPPERCASE', '', () => mapSel(s => s.toUpperCase())); add('Selection to lowercase', '', () => mapSel(s => s.toLowerCase())); add('Selection to snake_case', '', () => mapSel(s => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[\s-]+/g, '_').toLowerCase()));
    add('Select all', '', () => { src.focus(); src.select(); });
    add('Insert snippet…', '', null, () => Object.keys(SNIPS).map(k => ({ name: k, hint: 'snippet', run: () => insert(SNIPS[k]) })), 'Pick a snippet');
    add('Load example…', '', null, () => EXAMPLES.map((e, i) => ({ name: e.name, hint: 'example', run: () => { $('ex').value = i; $('ex').onchange(); } })), 'Pick an example');
    add('Go to tab…', '', null, () => [...document.querySelectorAll('#tabs .tab')].map(b => ({ name: b.textContent.replace(/\d+$/, '').trim() || b.id, hint: 'tab', run: () => b.click() })), 'Pick a tab');
    add('Theme…', '', null, () => opts('thm').map(o => ({ name: o.t, hint: 'theme', run: () => { $('thm').value = o.v; $('thm').dispatchEvent(new Event('change')); $('thm').onchange && $('thm').onchange(); } })), 'Pick a theme');
    add('Layout…', '', null, () => opts('lay').map(o => ({ name: o.t, hint: 'layout', run: () => { $('lay').value = o.v; $('lay').dispatchEvent(new Event('change')); $('lay').onchange && $('lay').onchange(); } })), 'Pick a layout');
    add('Accent color…', '', null, () => [['Mint', '#7cf5c8'], ['Violet', '#9b8cff'], ['Amber', '#ffcf70'], ['Rose', '#ff7a9c'], ['Sky', '#5ad7ff'], ['Lime', '#b6f56f'], ['Reset', '']].map(([n, c]) => ({ name: n, hint: c || 'default', run: () => { if (c) document.documentElement.style.setProperty('--acc', c); else document.documentElement.style.removeProperty('--acc'); W('accent', c); } })), 'Pick an accent');
    add('Editor font…', '', null, () => [['System mono', 'ui-monospace,Menlo,Consolas,monospace'], ['Courier', '"Courier New",monospace'], ['Serif mono', '"Cascadia Mono","Lucida Console",monospace']].map(([n, f]) => ({ name: n, hint: 'font', run: () => { document.documentElement.style.setProperty('--edfont', f); document.querySelectorAll('.code pre,.code textarea,.gut').forEach(x => x.style.fontFamily = f); W('font', f); } })), 'Pick a font');
    add('Text size bigger', '', () => $('fsp').click()); add('Text size smaller', '', () => $('fsm').click());
    add('Toggle word wrap', '', () => { bodyFlag('wrap', 'wrap', !document.body.classList.contains('wrap')); flash(document.body.classList.contains('wrap') ? 'Word wrap on' : 'Word wrap off'); });
    add('Toggle focus (zen) mode', MOD + '.', () => document.body.classList.toggle('zen'));
    add('Toggle live run (re-run while typing)', '', () => { live = !live; W('live', live ? '1' : '0'); flash(live ? 'Live run on' : 'Live run off'); });
    add('Toggle auto-close brackets', '', () => { const on = S('pairs', '1') !== '1'; W('pairs', on ? '1' : '0'); flash(on ? 'Auto-close on' : 'Auto-close off'); });
    add('Toggle confetti when a fix works', '', () => { conf = !conf; W('confetti', conf ? '1' : '0'); flash(conf ? 'Confetti on' : 'Confetti off'); if (conf) confetti(); });
    add('Save a snapshot now', '', () => flash(snapNow('manual') ? 'Snapshot saved' : 'Nothing new to save'));
    add('Restore snapshot…', snaps.length + ' saved', null, () => snaps.length ? snaps.map(s => ({ name: ago(s.t) + ' · ' + s.why + ' · ' + s.code.split('\n').length + ' lines · ' + (s.code.split('\n').find(l => l.trim()) || '').slice(0, 40), hint: 'restore', run: () => { snapNow('before restore'); edit(s.code, 0); flash('Snapshot restored'); } })) : [{ name: 'No snapshots yet — they are saved each time you run', hint: '', run: () => { } }], 'Pick a snapshot');
    add('Copy share link', '', shareLink); add('Copy code as Markdown (with output)', '', asMarkdown); add('Copy output text', '', () => copy(($('v-out') || {}).innerText || '', 'Output copied'));
    add('Keyboard shortcuts', 'F1', () => help.hidden = false); add('Reset interface settings', '', () => { ['wrap', 'live', 'pairs', 'confetti', 'accent', 'font'].forEach(k => W(k, '')); location.reload(); });
    return L;
  };
  const openCommands = () => openPal(cmds());
  $('sb-pal').onclick = openCommands; $('sb-help').onclick = () => help.hidden = false;
  addEventListener('keydown', e => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.hidden ? openCommands() : closePal(); }
    else if (mod && e.key === '.') { e.preventDefault(); document.body.classList.toggle('zen'); }
    else if (e.key === 'F1' || (e.key === '?' && !typing(e.target))) { e.preventDefault(); help.hidden = !help.hidden; }
    else if (e.key === 'Escape') { if (!pal.hidden) closePal(); else if (!fb.hidden) { fb.hidden = true; src.focus(); } else if (!help.hidden) help.hidden = true; else if (document.body.classList.contains('zen')) document.body.classList.remove('zen'); }
  }, true);
  const af = S('accent', ''); if (af) document.documentElement.style.setProperty('--acc', af);
  const ff = S('font', ''); if (ff) document.querySelectorAll('.code pre,.code textarea,.gut').forEach(x => x.style.fontFamily = ff);
  window.__pack = { cmds, openCommands, snapNow, format, goLine, insert, SNIPS, snaps: () => snaps, openFind, upd };
  upd();
})();

// ═══ v2.2: REPL tab + autocomplete strip ═══
(function () {
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const st = document.createElement('style'); st.textContent = `
#v-repl{display:flex;flex-direction:column;height:100%}#v-repl[hidden]{display:none}.rlog{flex:1;overflow:auto;padding:10px 14px;font:13px/1.55 ui-monospace,Menlo,monospace}.rlog div{white-space:pre-wrap;word-break:break-word}.rlog .in{color:var(--acc)}.rlog .in:before{content:"› ";color:var(--dim)}.rlog .val{color:var(--acc2)}.rlog .er{color:var(--err)}.rlog .hn{color:var(--warn)}
.rin{display:flex;gap:8px;border-top:1px solid var(--line);padding:8px 12px;align-items:flex-end}.rin textarea{flex:1;background:var(--bg);border:1px solid var(--line);color:var(--txt);border-radius:8px;padding:8px 10px;font:13px ui-monospace,Menlo,monospace;resize:none;height:38px;outline:none}.rin textarea:focus{border-color:var(--acc)}
.acs{display:flex;gap:6px;padding:3px 12px;background:var(--panel2);border-top:1px solid var(--line);font:12px ui-monospace,Menlo,monospace;overflow:hidden;white-space:nowrap}.acs[hidden]{display:none}.acs span{padding:1px 8px;border-radius:6px;border:1px solid var(--line);color:var(--dim)}.acs span:first-child{border-color:var(--acc);color:var(--acc)}.acs i{color:var(--dim);font-style:normal;margin-left:auto}`; document.head.appendChild(st);
  // ── REPL
  let R = null, hist = [], hi = -1, logH = '';
  const mk = () => { R = new Onyx.Interp({ print: s => add('', String(s).replace(/\n$/, '')) }); }; const add = (c, t) => { logH += '<div class="' + c + '">' + esc(t) + '</div>'; const l = $('rlog'); if (l) { l.insertAdjacentHTML('beforeend', '<div class="' + c + '">' + esc(t) + '</div>'); l.scrollTop = 1e9; } };
  const evalLine = code => {
    if (!R) mk(); add('in', code.split('\n').join('\n  '));
    if (code.trim() === ':reset') { mk(); add('hn', 'fresh interpreter'); return; } if (code.trim() === ':clear') { logH = ''; draw(); return; }
    if (code.trim() === ':load') { R.run(window.src.value); add('hn', 'loaded the editor program into the REPL'); return; }
    try { R.begin && R.begin(); const v = R.run(code); if (v !== undefined && v !== null && !(v && v.constructor && v.constructor.name === 'Tuple' && !v.a.length)) add('val', R.show(v, true)); }
    catch (e) { add('er', (e.message || String(e)) + (e.line ? '  (line ' + e.line + ')' : '')); if (e.hint) add('hn', '💡 ' + e.hint); }
  };
  const draw = () => {
    const v = $('v-repl'); if (!v) return;
    v.innerHTML = '<div class="rlog" id="rlog">' + (logH || '<div class="hn">ONYX REPL — type code and press Enter (Shift+Enter for a new line). Variables and functions stay defined.\n:load runs your editor program here · :reset starts fresh · :clear empties this log · ↑/↓ recall history</div>') + '</div><div class="rin"><textarea id="rin" placeholder="say 1 + 1" spellcheck="false"></textarea><button id="rrun" class="run">Run</button></div>';
    const ta = $('rin'), go = () => { const c = ta.value; if (!c.trim()) return; hist.push(c); hi = hist.length; ta.value = ''; evalLine(c); };
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } else if (e.key === 'ArrowUp' && !ta.value.includes('\n')) { if (hi > 0) { hi--; ta.value = hist[hi]; e.preventDefault(); } } else if (e.key === 'ArrowDown' && !ta.value.includes('\n')) { if (hi < hist.length - 1) { hi++; ta.value = hist[hi]; } else { hi = hist.length; ta.value = ''; } e.preventDefault(); } };
    $('rrun').onclick = go; const l = $('rlog'); l.scrollTop = 1e9; setTimeout(() => ta.focus(), 30);
  };
  window.__repl = { draw, eval: evalLine, log: () => logH };
  // ── autocomplete strip
  const strip = document.createElement('div'); strip.className = 'acs'; strip.hidden = true; const src = window.src || $('src'); const ed = src.closest('.pane'); ed.appendChild(strip);
  const KW = 'fn let struct enum impl for while if else match return break continue in test say use emit animate'.split(' ');
  let cand = [], pre = '';
  const names = () => { const set = new Set(KW); try { (new Onyx.Interp({ print() { } })).builtinNames.forEach(n => set.add(n)); } catch (e) { } for (const m of src.value.matchAll(/\b(?:fn|let|struct|enum)\s+([A-Za-z_]\w*)/g)) set.add(m[1]); return [...set]; };
  let pool = null;
  const METHODS = 'len map filter reduce sum sort sorted reverse join split contains replace trim upper lower push pop first last take skip unique enumerate zip chunks windows median mode variance stdev sparkline snake_case camel_case slugify levenshtein truncate wrap_text to_int to_float to_str keys values items get_or insert remove pick omit invert'.split(' ');
  const update = () => {
    const a = src.selectionStart; if (a !== src.selectionEnd) { strip.hidden = true; return; }
    const m = /([A-Za-z_]\w*)$/.exec(src.value.slice(0, a)); if (!m || m[1].length < 2) { strip.hidden = true; cand = []; return; }
    pre = m[1]; const dot = src.value[a - pre.length - 1] === '.'; pool = pool || names(); const base = dot ? METHODS : pool.concat(); const l = pre.toLowerCase();
    cand = [...new Set(base)].filter(n => n.toLowerCase().startsWith(l) && n !== pre).sort((x, y) => x.length - y.length || x.localeCompare(y)).slice(0, 8);
    strip.hidden = !cand.length; strip.innerHTML = cand.map(c => '<span>' + esc(c) + '</span>').join('') + '<i>Tab to accept · Esc hides</i>';
  };
  src.addEventListener('input', () => { pool = null; update(); }); src.addEventListener('click', update); src.addEventListener('keyup', e => { if (/^Arrow|Home|End/.test(e.key)) update(); });
  src.addEventListener('keydown', e => { if (strip.hidden || !cand.length) return; if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); const a = src.selectionStart; src.setRangeText(cand[0], a - pre.length, a, 'end'); src.dispatchEvent(new Event('input')); } else if (e.key === 'Escape') { strip.hidden = true; } }, true);
})();

// ═══ v2.3: right-click menu, selection toolbar, type-in actions ═══
(function () {
  const $ = id => document.getElementById(id), src = window.src || $('src'), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const flash = t => { try { toast(t); } catch (e) { } };
  const st = document.createElement('style'); st.textContent = `
.ctx{position:fixed;z-index:95;min-width:250px;max-width:340px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:6px;box-shadow:0 20px 60px #000c;font:13px system-ui;max-height:80vh;overflow:auto}.ctx[hidden]{display:none}
.ctx .h{padding:6px 10px 3px;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}.ctx .m{display:flex;gap:10px;padding:6px 10px;border-radius:7px;cursor:pointer;align-items:baseline}.ctx .m:hover,.ctx .m.on{background:var(--panel2);color:var(--acc)}.ctx .m i{margin-left:auto;color:var(--dim);font-style:normal;font-size:11px}.ctx hr{border:0;border-top:1px solid var(--line);margin:5px 2px}.ctx .m.xq b{color:var(--acc2)}
.seltb{position:fixed;z-index:94;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:6px;box-shadow:0 14px 44px #000b;display:flex;flex-direction:column;gap:6px;width:min(430px,92vw)}.seltb[hidden]{display:none}
.seltb .row{display:flex;gap:5px;flex-wrap:wrap}.seltb button{padding:3px 9px;font-size:12px;border-radius:7px}.seltb .ai{display:flex;gap:6px;align-items:center}.seltb input{flex:1;background:var(--bg);border:1px solid var(--line);color:var(--txt);border-radius:8px;padding:6px 9px;font:13px system-ui;outline:none}.seltb input:focus{border-color:var(--acc)}.seltb .sg{font-size:11px;color:var(--dim);display:flex;gap:6px;flex-wrap:wrap}.seltb .sg a{cursor:pointer;border:1px solid var(--line);border-radius:6px;padding:0 7px}.seltb .sg a:hover{color:var(--acc);border-color:var(--acc)}`; document.head.appendChild(st);
  // ── geometry: where is a text index inside the textarea?
  const mirror = document.createElement('div'); mirror.style.cssText = 'position:fixed;visibility:hidden;white-space:pre-wrap;word-wrap:break-word;top:0;left:0;overflow:hidden'; document.body.appendChild(mirror);
  const coords = idx => { const cs = getComputedStyle(src), r = src.getBoundingClientRect(); ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'tabSize', 'paddingTop', 'paddingLeft', 'paddingRight', 'paddingBottom', 'borderLeftWidth', 'borderTopWidth', 'whiteSpace', 'wordBreak'].forEach(k => mirror.style[k] = cs[k]); mirror.style.width = src.clientWidth + 'px'; mirror.style.boxSizing = 'content-box'; if (cs.whiteSpace === 'pre') mirror.style.whiteSpace = 'pre'; mirror.textContent = src.value.slice(0, idx); const sp = document.createElement('span'); sp.textContent = '\u200b'; mirror.appendChild(sp); const lh = parseFloat(cs.lineHeight) || 20; return { x: r.left + sp.offsetLeft - src.scrollLeft, y: r.top + sp.offsetTop - src.scrollTop, lh }; };
  const sel = () => ({ a: src.selectionStart, b: src.selectionEnd, t: src.value.slice(src.selectionStart, src.selectionEnd) });
  const wordAt = i => { const v = src.value; let a = i, b = i; while (a > 0 && /\w/.test(v[a - 1])) a--; while (b < v.length && /\w/.test(v[b])) b++; return { a, b, w: v.slice(a, b) }; };
  const apply = (a, b, text, keepSel) => { src.focus(); src.setRangeText(text, a, b, 'end'); if (keepSel) src.setSelectionRange(a, a + text.length); src.dispatchEvent(new Event('input')); try { persist(); } catch (e) { } };
  const lineSpan = (a, b) => { const v = src.value, s = v.lastIndexOf('\n', a - 1) + 1; let e = v.indexOf('\n', b); if (e < 0) e = v.length; return [s, e]; };
  const lines = (a, b, f) => { const [s, e] = lineSpan(a, b), o = f(src.value.slice(s, e).split('\n')).join('\n'); apply(s, e, o, true); };
  const casev = { upper: s => s.toUpperCase(), lower: s => s.toLowerCase(), snake: s => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[\s-]+/g, '_').toLowerCase(), kebab: s => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase(), camel: s => s.toLowerCase().replace(/[\s_-]+(.)/g, (_, c) => c.toUpperCase()), pascal: s => s.toLowerCase().replace(/(^|[\s_-]+)(.)/g, (_, __, c) => c.toUpperCase()), title: s => s.replace(/\b\w/g, c => c.toUpperCase()) };
  const lastErrLine = () => window.__lastErr && window.__lastErr.line;
  // ── XQ helpers
  const xq = (label, instr, S) => { if (!window.__aix) return flash('AIX XQ is not loaded'); if (!__aix.S.ready) { flash('Connect AIX XQ first (open the AIX XQ chat)'); return; } const whole = src.value; try { if (!document.body.classList.contains('hybrid') && typeof isTri === 'function' && !isTri()) show('aix'); } catch (e) { } __aix.ask(instr + '\n\n' + (S && S.t ? 'SELECTED CODE (lines ' + (whole.slice(0, S.a).split('\n').length) + '–' + (whole.slice(0, S.b).split('\n').length) + '):\n```onyx\n' + S.t + '\n```\n\n' : '') + 'FULL PROGRAM:\n```onyx\n' + whole + '\n```\n\nReturn the complete updated program in one ```onyx block, and keep it short to explain.', { label }); };
  // ── the action engine (also what you type into the toolbar)
  const wrap = (S, kind, name) => { const body = S.t.split('\n').map(l => '  ' + l).join('\n'); const w = { fn: `fn ${name || 'extracted'}() {\n${body}\n}\n${name ? '' : 'extracted()'}`, test: `test "${name || 'works'}" {\n${body}\n}`, loop: `for i in 0..10 {\n${body}\n}`, say: 'say ' + S.t.trim(), list: '[' + S.t.trim() + ']', if: `if true {\n${body}\n}`, animate: `animate(|t| {\n${body}\n})` }[kind]; apply(S.a, S.b, w, true); };
  const act = raw => {
    const S = sel(), q = raw.trim(), l = q.toLowerCase(); let m;
    if (!q) return false;
    if (/^(run|run it|execute)( selection)?$/.test(l)) { if (!S.t) return flash('Select code first'), true; if (window.__repl) { __repl.eval(S.t); show('repl'); } return true; }
    if ((m = /^(upper|lower|snake|kebab|camel|pascal|title)(?:case| case)?$/.exec(l.replace(/^to /, '')))) { if (!S.t) return flash('Select text first'), true; apply(S.a, S.b, casev[m[1]](S.t), true); return true; }
    if (/^(un)?comment/.test(l)) { const un = /^un/.test(l); lines(S.a, S.b, ls => ls.map(x => !x.trim() ? x : un ? x.replace(/^(\s*)\/\/ ?/, '$1') : x.replace(/^(\s*)/, '$1// '))); return true; }
    if (/^sort/.test(l)) { lines(S.a, S.b, ls => ls.sort((x, y) => x.localeCompare(y))); return true; } if (/^reverse lines/.test(l)) { lines(S.a, S.b, ls => ls.reverse()); return true; }
    if (/^(dedupe|unique|remove duplicate)/.test(l)) { lines(S.a, S.b, ls => [...new Set(ls)]); return true; }
    if (/^(indent|tab)/.test(l)) { lines(S.a, S.b, ls => ls.map(x => '  ' + x)); return true; } if (/^(outdent|unindent|dedent)/.test(l)) { lines(S.a, S.b, ls => ls.map(x => x.replace(/^ {1,2}/, ''))); return true; }
    if (/^(delete|remove|cut)( it| selection)?$/.test(l)) { apply(S.a, S.b, ''); return true; } if (/^(dup|duplicate|copy below)/.test(l)) { apply(S.b, S.b, '\n' + S.t, false); return true; }
    if (/^trim/.test(l)) { lines(S.a, S.b, ls => ls.map(x => x.trimEnd())); return true; }
    if (/^number lines/.test(l)) { lines(S.a, S.b, ls => ls.map((x, i) => (i + 1) + '. ' + x)); return true; }
    if ((m = /^wrap (?:it )?in (?:a )?(fn|function|test|loop|for loop|say|list|if|animate)(?: (?:called|named) (\w+))?$/.exec(l))) { if (!S.t) return flash('Select code first'), true; wrap(S, { function: 'fn', 'for loop': 'loop' }[m[1]] || m[1], m[2]); return true; }
    if ((m = /^(?:extract|make) (?:a )?(?:function|fn)(?: (?:called|named) (\w+))?$/.exec(l))) { if (!S.t) return flash('Select code first'), true; const nm = m[1] || 'extracted', body = S.t.split('\n').map(x => '  ' + x).join('\n'); const [ls] = lineSpan(S.a, S.a); src.setRangeText(`fn ${nm}() {\n${body}\n}\n\n`, ls, ls, 'preserve'); const off = `fn ${nm}() {\n${body}\n}\n\n`.length; src.setRangeText(nm + '()', S.a + off, S.b + off, 'end'); src.dispatchEvent(new Event('input')); return true; }
    if ((m = /^rename (\w+) (?:to|as|->) (\w+)$/.exec(q)) || (m = /^rename (?:it |this )?(?:to|as) (\w+)$/.exec(q))) { const from = m.length === 3 ? m[1] : (S.t.trim() || wordAt(S.a).w), to = m[m.length - 1]; if (!from) return flash('Put the cursor on a name first'), true; const re = new RegExp('\\b' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), n = (src.value.match(re) || []).length; src.value = src.value.replace(re, to); src.dispatchEvent(new Event('input')); flash('Renamed ' + n + ' place' + (n === 1 ? '' : 's')); return true; }
    if ((m = /^replace (.+?) with (.+)$/.exec(q))) { const n = src.value.split(m[1]).length - 1; src.value = src.value.split(m[1]).join(m[2]); src.dispatchEvent(new Event('input')); flash('Replaced ' + n); return true; }
    if (/^(format|tidy)/.test(l)) { __pack.format(); return true; } if (/^find\b/.test(l)) { __pack.openFind(false); return true; }
    if (/^to (text )?block$/.test(l) && /^["'][\s\S]*["']$/.test(S.t.trim())) { apply(S.a, S.b, '"""\n' + S.t.trim().slice(1, -1) + '\n"""', true); return true; }
    return false;
  };
  const xqVerb = (q, S) => { const l = q.toLowerCase(); let label = q.length > 36 ? q.slice(0, 34) + '…' : q, instr; if (/^explain/.test(l)) instr = 'Explain what the selected code does, step by step, in plain language. Do not change the program unless something is wrong.'; else if (/^(fix|debug)/.test(l)) instr = 'Fix the bug in the selected code' + (window.__lastErr ? '. The last run failed with: ' + window.__lastErr.message : '') + '.'; else instr = 'Do this to the selected code: ' + q + '.'; xq(label, instr, S); };
  const doAction = raw => { const q = raw.trim(); if (!q) return; if (!act(q)) xqVerb(q, sel()); };
  // ── selection toolbar
  const tb = document.createElement('div'); tb.className = 'seltb'; tb.hidden = true; document.body.appendChild(tb);
  const suggestions = S => { const o = [], t = S.t, one = !t.includes('\n'); if (lastErrLine() && src.value.slice(0, S.a).split('\n').length <= lastErrLine() && src.value.slice(0, S.b).split('\n').length >= lastErrLine()) o.push(['fix the error on this line', '🛠 fix error']); if (!one) o.push(['extract function', 'extract function'], ['wrap in test', 'wrap in test']); else if (/^["'].*["']$/.test(t.trim())) o.push(['to text block', 'to text block']); else if (/^[\w. ()+*/-]+$/.test(t)) o.push(['wrap in say', 'say it']); if (/\w+_\w+|[a-z][A-Z]/.test(t)) o.push(['camel', 'camelCase'], ['snake', 'snake_case']); if (!one) o.push(['sort', 'sort lines'], ['comment', 'comment']); o.push(['explain', 'explain'], ['make it faster', 'optimize'], ['add comments explaining it', 'document'], ['write tests for it', 'tests']); return o.slice(0, 8); };
  const showTb = () => { const S = sel(); if (!S.t.trim() || S.b - S.a > 6000 || document.activeElement !== src && !tb.contains(document.activeElement)) { if (!tb.contains(document.activeElement)) tb.hidden = true; return; } const sg = suggestions(S); tb.innerHTML = '<div class="row"><button data-a="run">▶ Run</button><button data-a="explain">Explain</button><button data-a="fix it">Fix</button><button data-a="comment">// Comment</button><button data-a="wrap in function">fn Wrap</button><button data-a="upper">Aa</button><button data-a="copy">Copy</button></div><div class="ai"><input id="tbin" placeholder="Type an action: rename x to y, wrap in test, make it faster…" spellcheck="false"><button class="run" data-a="go">Do it</button></div><div class="sg">' + sg.map(s => '<a data-a="' + esc(s[0]) + '">' + esc(s[1]) + '</a>').join('') + '</div>'; tb.hidden = false; const c = coords(S.a), w = tb.offsetWidth, h = tb.offsetHeight; let x = Math.max(8, Math.min(innerWidth - w - 8, c.x)), y = c.y - h - 10; if (y < 8) y = coords(S.b).y + c.lh + 10; tb.style.left = x + 'px'; tb.style.top = Math.min(innerHeight - h - 8, y) + 'px'; };
  tb.addEventListener('mousedown', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
  const keep = { a: 0, b: 0 };
  tb.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; if (a === 'go') { const v = $('tbin').value; tb.hidden = true; doAction(v); return; } tb.hidden = true; if (a === 'copy') { src.focus(); document.execCommand('copy'); flash('Copied'); return; } if (a === 'explain' || a === 'fix it') return xqVerb(a, sel()); doAction(a); });
  tb.addEventListener('focusin', e => { if (e.target.id === 'tbin') { keep.a = src.selectionStart; keep.b = src.selectionEnd; } });
  tb.addEventListener('keydown', e => { if (e.target.id === 'tbin') { if (e.key === 'Enter') { e.preventDefault(); const v = e.target.value; tb.hidden = true; src.focus(); src.setSelectionRange(keep.a, keep.b); doAction(v); } else if (e.key === 'Escape') { tb.hidden = true; src.focus(); src.setSelectionRange(keep.a, keep.b); } e.stopPropagation(); } });
  let tbT = 0; const sched = () => { clearTimeout(tbT); tbT = setTimeout(showTb, 220); };
  src.addEventListener('mouseup', sched); src.addEventListener('keyup', e => { if (e.shiftKey || /^(Arrow|Home|End)/.test(e.key) && e.shiftKey) sched(); else if (!sel().t) tb.hidden = true; });
  src.addEventListener('input', () => { tb.hidden = true; }); src.addEventListener('scroll', () => { if (!tb.hidden) tb.hidden = true; });
  document.addEventListener('mousedown', e => { if (!tb.contains(e.target) && e.target !== src) tb.hidden = true; ctx.hidden = true; }, true);
  // ── right-click menu
  const ctx = document.createElement('div'); ctx.className = 'ctx'; ctx.hidden = true; document.body.appendChild(ctx);
  let acts = [];
  const defOf = w => { const m = new RegExp('\\b(?:fn|let|var|struct|enum)\\s+' + w + '\\b').exec(src.value); return m ? src.value.slice(0, m.index).split('\n').length : 0; };
  const build = (x, y) => {
    const S = sel(), W = wordAt(S.a), word = S.t.trim() ? '' : W.w, has = !!S.t.trim(), L = []; const add = (label, hint, fn, cls) => L.push({ label, hint, fn, cls }), head = h => L.push({ head: h }), sep = () => L.push({ sep: 1 });
    const el = lastErrLine(), curLn = src.value.slice(0, S.a).split('\n').length;
    if (el && el === curLn) { head('This line has an error'); add('🛠 Fix this error with XQ', '', () => __aix.fixError(), 'xq'); add('Show full error', '', () => show('err')); sep(); }
    head('Edit'); add('Cut', '⌘X', () => { src.focus(); document.execCommand('cut'); }); add('Copy', '⌘C', () => { src.focus(); document.execCommand('copy'); flash('Copied'); }); add('Paste', '⌘V', () => { src.focus(); (navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText().then(t => apply(src.selectionStart, src.selectionEnd, t), () => flash('Press Ctrl/⌘+V to paste')) : flash('Press Ctrl/⌘+V to paste')); }); add('Select all', '⌘A', () => { src.focus(); src.select(); });
    if (has) {
      sep(); head('With the selection');
      add('Run selection', '', () => act('run')); add('Comment / uncomment', '⌘/', () => act('comment'));
      if (S.t.includes('\n')) { add('Extract to a function', '', () => act('extract function')); add('Wrap in a test', '', () => act('wrap in test')); add('Sort lines', '', () => act('sort')); } else add('Print it with say', '', () => act('wrap in say'));
      add('Change case ▸', '', null); L[L.length - 1].sub = [['UPPERCASE', 'upper'], ['lowercase', 'lower'], ['snake_case', 'snake'], ['camelCase', 'camel'], ['PascalCase', 'pascal'], ['kebab-case', 'kebab']];
      sep(); head('Ask AIX XQ'); add('✨ Explain this', '', () => xqVerb('explain', S), 'xq'); add('✨ Fix this', '', () => xqVerb('fix it', S), 'xq'); add('✨ Make it faster', '', () => xqVerb('make it faster', S), 'xq'); add('✨ Add comments', '', () => xqVerb('add comments explaining it', S), 'xq'); add('✨ Write tests for it', '', () => xqVerb('write tests for it', S), 'xq'); add('✨ Do something else…', '', () => { showTb(); setTimeout(() => $('tbin') && $('tbin').focus(), 30); }, 'xq');
    } else if (word && !/^\d/.test(word)) {
      sep(); head('“' + word + '”'); const d = defOf(word); if (d) add('Go to definition', 'line ' + d, () => __pack.goLine(d)); const n = (src.value.match(new RegExp('\\b' + word + '\\b', 'g')) || []).length; add('Find all uses', n + '', () => { __pack.openFind(false); $('fq').value = word; $('fq').dispatchEvent(new Event('input')); }); add('Rename everywhere…', '', () => { src.setSelectionRange(W.a, W.b); showTb(); setTimeout(() => { const i = $('tbin'); if (i) { i.value = 'rename ' + word + ' to '; i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 40); });
      add('✨ What is “' + word + '”?', '', () => xq('Explain ' + word, 'Explain what `' + word + '` is and how to use it in ONYX, with a tiny example. Do not change the program.', null), 'xq');
    }
    sep(); head('Line'); add('Duplicate line', '⌘D', () => src.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true, cancelable: true }))); add('Delete line', '⌘⇧K', () => src.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }))); add('Insert snippet…', '', () => __pack.openCommands && 0 || (window.__pack.cmds().find(c => c.name === 'Insert snippet…') && openSnip()));
    sep(); add('Format document', '⌥⇧F', () => __pack.format()); add('Command palette', '⌘K', () => __pack.openCommands());
    acts = L; ctx.innerHTML = L.map((it, i) => it.head ? '<div class="h">' + esc(it.head) + '</div>' : it.sep ? '<hr>' : '<div class="m ' + (it.cls || '') + '" data-i="' + i + '"><b>' + esc(it.label) + '</b><i>' + esc(it.hint || '') + '</i></div>').join(''); ctx.hidden = false; const w = ctx.offsetWidth, h = ctx.offsetHeight; ctx.style.left = Math.max(6, Math.min(innerWidth - w - 6, x)) + 'px'; ctx.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + 'px';
  };
  const openSnip = () => { const c = __pack.cmds().find(c => c.name === 'Insert snippet…'); if (c) { __pack.openCommands(); setTimeout(() => { const i = $('pin'); i.value = 'snippet'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, 30); } };
  src.addEventListener('contextmenu', e => { e.preventDefault(); tb.hidden = true; setTimeout(() => build(e.clientX, e.clientY), 0); });
  ctx.addEventListener('mousedown', e => e.preventDefault());
  ctx.addEventListener('click', e => { const el = e.target.closest('.m'); if (!el) return; const it = acts[+el.dataset.i]; if (it.sub) { ctx.innerHTML = it.sub.map(([n, k]) => '<div class="m" data-k="' + k + '"><b>' + esc(n) + '</b></div>').join(''); return; } ctx.hidden = true; if (it.fn) it.fn(); });
  ctx.addEventListener('click', e => { const el = e.target.closest('.m[data-k]'); if (el) { ctx.hidden = true; act(el.dataset.k); } });
  addEventListener('keydown', e => { if (e.key === 'Escape') { ctx.hidden = true; tb.hidden = true; } }, true); addEventListener('blur', () => ctx.hidden = true);
  // palette command so it's discoverable
  window.__pack.actions = doAction; window.__pack.menu = build; window.__pack.toolbar = showTb;
})();

// ═══ v4.0: remember where you were — tab, right-frame tab, caret, scroll, open panels ═══
(function () {
  const S = (k, d) => { try { const v = localStorage.getItem('onyx.' + k); return v === null ? d : v; } catch (e) { return d; } }, W = (k, v) => { try { localStorage.setItem('onyx.' + k, v); } catch (e) { } };
  const src = window.src || document.getElementById('src');
  let restoring = true;
  const _show = window.show; if (typeof _show === 'function') window.show = function (id) { const r = _show.apply(this, arguments); if (!restoring && id) W('tab', id); return r; };
  const _pv = window.pvTab; if (typeof _pv === 'function') window.pvTab = function (w) { const r = _pv.apply(this, arguments); if (!restoring && w) W('pvsub', w); return r; };
  const saveView = () => { if (restoring) return; W('caret', src.selectionStart + ',' + src.selectionEnd); W('scroll', String(src.scrollTop)); W('zen', document.body.classList.contains('zen') ? '1' : '0'); };
  ['keyup', 'click', 'scroll', 'select'].forEach(e => src.addEventListener(e, saveView)); setInterval(saveView, 2000); addEventListener('beforeunload', saveView);
  const restore = () => {
    try {
      const tab = S('tab', ''), sub = S('pvsub', '');
      if (tab && typeof TABS !== 'undefined' && TABS.some(t => t[0] === tab)) show(tab);
      if (sub && typeof pvTab === 'function' && document.getElementById('pvpane')) pvTab(sub);
      const c = S('caret', '').split(',').map(Number); if (c.length === 2 && !isNaN(c[0]) && c[1] <= src.value.length) { src.setSelectionRange(c[0], c[1]); } src.scrollTop = +S('scroll', 0) || 0; if (typeof pos === 'function') pos();
      if (S('zen', '0') === '1') document.body.classList.add('zen');
    } catch (e) { }
    restoring = false;
  };
  // start() runs asynchronously and ends on the Output tab; restore after it
  let tries = 0; const wait = setInterval(() => { tries++; if (src.value || tries > 30) { clearInterval(wait); setTimeout(restore, 120); } }, 100);
})();

// ── v4.1 autosave: browser copy + rolling backups + a file on your Mac; reopens your last project, never blank
(function () {
  const src = window.src || document.getElementById('src'); if (!src) return;
  const LS = { g: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, s: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };
  let desk = null, lastDisk = '', lastBak = '', dirty = false, seq = 0;
  const ind = document.createElement('span'); ind.id = 'asv'; ind.style.cssText = 'font-size:11px;opacity:.65;margin:0 8px;white-space:nowrap'; ind.textContent = '● autosave on';
  const anchor = document.getElementById('savebtn'); if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(ind, anchor);
  const stamp = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const baks = () => { try { return JSON.parse(LS.g('onyx.backups') || '[]'); } catch (e) { return []; } };
  function backup(code) {
    if (!code.trim() || code === lastBak) return; lastBak = code;
    const b = baks(); if (!b.length || b[0].c !== code) b.unshift({ t: Date.now(), c: code });
    while (b.length > 12 || JSON.stringify(b).length > 1.5e6) b.pop(); LS.s('onyx.backups', JSON.stringify(b));
  }
  // never let an empty editor overwrite the saved project
  const _persist = window.persist;
  if (typeof _persist === 'function') window.persist = function () { if (!src.value.trim()) { try { window.claude?.hot?.snapshot(() => ({ code: LS.g('onyx.code') || '' })); } catch (e) { } return; } _persist.apply(this, arguments); dirty = true; };
  async function disk(op, path, data) {
    try { if (!desk) desk = await window.claude?.use?.('desktop'); if (!desk || !desk.fs) return null;
      if (op === 'w') { await desk.fs.mkdir('~/.onyx', { recursive: true }); await desk.fs.writeFile(path, data, 'utf8'); return true; }
      if (await desk.fs.exists(path)) return await desk.fs.readFile(path, 'utf8'); } catch (e) { } return null;
  }
  async function flush(force) {
    const code = src.value; if (!code.trim()) return; backup(code);
    if (!dirty && !force) return; dirty = false;
    if (code !== lastDisk) { const ok = await disk('w', '~/.onyx/last.onyx', code); if (ok) { lastDisk = code; if (++seq % 10 === 1) await disk('w', '~/.onyx/last-' + (seq % 3) + '.onyx', code); ind.textContent = '● saved ' + stamp() + ' · Mac'; return; } }
    ind.textContent = '● saved ' + stamp();
  }
  setInterval(() => flush(false), 3000); addEventListener('beforeunload', () => { try { _persist && _persist(); } catch (e) { } backup(src.value); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(true); });
  // reopen the last project: if the editor came up empty or on the stock example, prefer the disk copy, then the newest backup
  const stock = () => { try { return (EXAMPLES[0] && EXAMPLES[0].code) || ''; } catch (e) { return ''; } };
  async function reopen() {
    const cur = src.value, isStock = !cur.trim() || cur === stock();
    if (!isStock) { lastBak = cur; return; }
    let c = await disk('r', '~/.onyx/last.onyx'); if (!c || !c.trim()) { const b = baks().find(x => x.c && x.c.trim() && x.c !== stock()); c = b && b.c; }
    if (c && c.trim() && c !== cur) { src.value = c; if (typeof paint === 'function') paint(); if (typeof pos === 'function') pos(); lastDisk = c; if (typeof toast === 'function') toast('Reopened your last project'); }
  }
  let t = 0; const w = setInterval(() => { if (src.value || ++t > 30) { clearInterval(w); reopen().then(() => { dirty = true; flush(true); }); } }, 120);
  window.__autosave = { flush, backups: baks, reopen };
})();

// ── v4.2 keep the layout as main + never lose the editor text
(function () {
  const src = window.src || document.getElementById('src'); if (!src) return;
  const G = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, Sx = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  let lastGood = src.value || '', lastTyped = 0, allowEmpty = 0, restored = 0;
  ['input', 'keydown', 'paste', 'cut'].forEach(e => src.addEventListener(e, () => { lastTyped = Date.now(); }, true));
  // settings mirror (layout, mode, tab, sizes, theme, font) on the Mac, so a wiped browser copy can't lose the layout
  const KEEP = k => /^onyx\./.test(k) && !/^onyx\.(code|backups|hist|chats|tok|token|key)/.test(k) && !/token|key|pass/i.test(k);
  let desk = null; const dsk = async () => { try { return desk || (desk = await window.claude?.use?.('desktop')); } catch (e) { return null; } };
  const snap = () => { const o = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (KEEP(k)) o[k] = localStorage.getItem(k); } } catch (e) { } return o; };
  let lastSet = '';
  async function saveSettings() { const j = JSON.stringify(snap()); if (j === lastSet || j === '{}') return; const d = await dsk(); if (!d || !d.fs) return; try { await d.fs.mkdir('~/.onyx', { recursive: true }); await d.fs.writeFile('~/.onyx/settings.json', j, 'utf8'); lastSet = j; } catch (e) { } }
  (async function loadSettings() {
    if (G('onyx.lay') || sessionStorage.getItem('onyx.setload')) return; const d = await dsk(); if (!d || !d.fs) return;
    try { if (!(await d.fs.exists('~/.onyx/settings.json'))) return; const o = JSON.parse(await d.fs.readFile('~/.onyx/settings.json', 'utf8')); let n = 0; for (const k in o) if (KEEP(k)) { Sx(k, o[k]); n++; } if (n) { sessionStorage.setItem('onyx.setload', '1'); location.reload(); } } catch (e) { }
  })();
  // main layout is the default and is written down right away
  if (!G('onyx.lay')) Sx('onyx.lay', 'lay-tri'); if (!G('onyx.mode')) Sx('onyx.mode', 'ide');
  setInterval(saveSettings, 5000);
  // guard: if the editor is emptied by code (not by you typing), put the text back
  setInterval(() => {
    const v = src.value;
    if (v.trim()) { lastGood = v; const h = document.getElementById('hl') || window.hl; if (h && h.textContent.trim().length < 2 && typeof paint === 'function') paint(); return; }
    if (lastGood.trim() && Date.now() - lastTyped > 4000 && Date.now() > allowEmpty && !restored) {
      restored = 1; src.value = lastGood; if (typeof paint === 'function') paint(); if (typeof pos === 'function') pos(); if (typeof toast === 'function') toast('Your code came back. It was cleared by something other than you.'); setTimeout(() => { restored = 0; }, 3000);
    }
  }, 700);
  window.__keep = { allowEmpty: () => { allowEmpty = Date.now() + 5000; lastGood = ''; }, saveSettings };
})();

// ── v4.3 layout locked: 3 frames, IDE. Other layouts/modes are removed.
(function () {
  const lay = document.getElementById('lay'), mode = document.getElementById('mode'); if (!lay || !mode) return;
  const st = document.createElement('style'); st.textContent = '#lay,#mode{display:none!important}'; document.head.appendChild(st);
  const lock = () => {
    try { if (mode.value !== 'ide') { mode.value = 'ide'; if (typeof setMode === 'function') setMode('ide'); } } catch (e) { }
    if (lay.value !== 'lay-tri') { lay.value = 'lay-tri'; lay.dispatchEvent(new Event('change')); }
    try { localStorage.setItem('onyx.lay', 'lay-tri'); localStorage.setItem('onyx.mode', 'ide'); } catch (e) { }
  };
  lay.addEventListener('change', lock); mode.addEventListener('change', lock);
  lock(); setInterval(lock, 1500);
})();

/* ───────── v4.4: auto-fix errors ─────────
   1) deterministic repairs for the mistakes XQ and people make most (unclosed text blocks, strings, brackets,
      bare drawing calls, a literal { in a string), applied and re-run up to 5 times;
   2) if an error is still left, XQ is asked once to fix it. A button in the status bar turns it off. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), src = $('src'); if (!src || typeof window.run !== 'function') return;
  const KEY = 'onyx.autofix'; let on = true; try { on = localStorage.getItem(KEY) !== '0'; } catch (e) { }
  const CANVAS = ['rect', 'circle', 'line', 'text', 'push', 'pop', 'stroke', 'clear', 'ellipse', 'triangle', 'polygon', 'translate', 'rotate', 'scale', 'background', 'stroke_width', 'font', 'image', 'arc', 'curve', 'shadow', 'gradient'];
  const TOP = /^(emit\(|let |var |fn |say |print|canvas\.|gui\.|ui\.|for |while |if |match |use |struct |enum |impl |animate)/;
  function fixOne(code, err) {
    if (!err) return null; const L = code.split('\n'), li = (err.line || 1) - 1, m = String(err.message || '');
    if (/text block is never closed/.test(m)) {
      const open = L[li] || ''; const pre = open.slice(0, Math.max(0, open.lastIndexOf('"""')));
      let par = 0; for (const ch of pre) { if (ch === '(') par++; else if (ch === ')') par--; }
      const close = '"""' + ')'.repeat(Math.max(0, par));
      let at = -1; for (let i = li + 1; i < L.length; i++) { if (TOP.test(L[i])) { at = i; break; } }
      if (at < 0) return code.replace(/\s*$/, '') + '\n' + close + '\n';
      while (at > li + 1 && !L[at - 1].trim()) at--; L.splice(at, 0, close); return L.join('\n');
    }
    if (/this string is never closed/.test(m)) { if (L[li] != null) { L[li] = L[li] + '"'; return L.join('\n'); } }
    if (/inside a string is never closed/.test(m) && L[li] != null) { const c = (err.col || 1) - 1; if (L[li][c] === '{') { L[li] = L[li].slice(0, c) + '\\{' + L[li].slice(c + 1); return L.join('\n'); } }
    if (/this `\{` is never closed/.test(m)) return code.replace(/\s*$/, '') + '\n}\n';
    if (/this `\(` is never closed/.test(m)) return code.replace(/\s*$/, '') + ')\n';
    if (/comment is never closed/.test(m)) return code.replace(/\s*$/, '') + '\n*/\n';
    const k = /I don't know what `?([a-z_]+)`? is/.exec(m);
    if (k && CANVAS.includes(k[1]) && L[li] != null) { const re = new RegExp('(^|[^.\\w])' + k[1] + '\\(', 'g'); const n = L[li].replace(re, '$1canvas.' + k[1] + '('); if (n !== L[li]) { L[li] = n; return L.join('\n'); } }
    return null;
  }
  window.__autofix = fixOne;
  const orig = window.run; let busyFix = false, asked = {}, last = '';
  function toast(m) { const t = $('toast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 4200); }
  window.run = function () {
    orig(); if (!on || busyFix) return; let n = 0, notes = [], before = src.value;
    busyFix = true;
    try {
      while (window.__lastErr && n < 5) {
        const e = window.__lastErr, fixed = fixOne(src.value, e); if (!fixed || fixed === src.value) break;
        try { window.__autosave && window.__autosave.flush(); } catch (x) { }
        notes.push(String(e.message).replace(/^this /, '').slice(0, 60)); src.value = fixed; src.dispatchEvent(new Event('input', { bubbles: true })); n++; orig();
      }
    } finally { busyFix = false; }
    window.__afUndo = n ? before : window.__afUndo;
    if (n && !window.__lastErr) toast('Auto-fixed ' + n + (n > 1 ? ' problems' : ' problem') + ': ' + notes.join('; ') + '. Ctrl/Cmd+Z to undo.');
    else if (n) toast('Auto-fixed ' + n + ', one problem left.');
    const e = window.__lastErr;
    if (!e) { asked = {}; return; }
    const sig = e.message + '@' + e.line; const A = window.__aix;
    if (A && A.S && A.S.ready && !A.busy() && !asked[sig] && Object.keys(asked).length < 3) { asked[sig] = 1; toast('Could not repair that by rule. Asking XQ to fix it…'); setTimeout(() => A.fixError(), 250); }
  };
  if ($('run')) $('run').onclick = () => window.run();
  // status bar switch
  const b = document.createElement('button'); b.id = 'afbtn'; b.className = 'run'; b.style.cssText = 'padding:2px 9px;font-size:11px;margin-left:8px';
  const paint = () => { b.textContent = 'Auto-fix: ' + (on ? 'on' : 'off'); b.title = 'Repair errors automatically and ask XQ when a rule cannot'; b.style.opacity = on ? 1 : .6; };
  b.onclick = () => { on = !on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { } paint(); toast('Auto-fix ' + (on ? 'on' : 'off')); }; paint();
  const host = $('sb-pos') && $('sb-pos').parentNode; if (host) host.appendChild(b);
})();
