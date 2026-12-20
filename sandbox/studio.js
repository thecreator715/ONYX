// Build + History for the ONYX sandbox.
// Compiles the program in the editor into a macOS app (.app), a command-line tool or a single HTML file, and keeps a history of everything done here.
// Compiling writes files, so it needs the ONYX Mac app (desktop capability, full access).
(function () {
  const el = id => document.getElementById(id);
  const e2 = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const HIST_PATH = '~/.onyx/history.json', MAX = 300;
  let desk = null, hist = [], filter = 'all', last = null, building = false, steps = [], clearArm = 0;

  async function getDesk() { try { return (await window.claude?.use?.('desktop')) || null; } catch (e) { return null; } }
  const canRun = () => !!(desk && desk.childProcess && desk.fs);
  async function fa(ask) {
    if (!canRun()) return false;
    try { let st = await desk.permissions.state('full-access'); if (st === 'prompt' && ask) { await desk.permissions.request(['full-access']); st = await desk.permissions.state('full-access'); } return st === 'granted'; } catch (e) { return false; }
  }
  const sq = p => "'" + String(p).replace(/'/g, "'\\''") + "'";
  const clean = s => String(s).replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const slugOf = s => clean(s).toLowerCase().replace(/[ ._]+/g, '-').replace(/^-+|-+$/g, '') || 'onyx-app';
  const fmtT = ms => { const d = new Date(ms), z = n => String(n).padStart(2, '0'); const today = new Date().toDateString() === d.toDateString(); return (today ? '' : (d.getMonth() + 1) + '/' + d.getDate() + ' ') + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); };
  const titleOf = code => { const m = /^\s*\/\/\s*(.+)$/m.exec(code || ''); const t = m ? m[1].split(/[:.\u2014\u2013]\s/)[0].replace(/[.:]+$/, '').slice(0, 40) : ''; return clean(t) || 'ONYX App'; };

  // ── history
  async function loadHist() {
    try { if (await fa(false)) { hist = JSON.parse(await desk.fs.readFile(HIST_PATH, 'utf8')); return; } } catch (e) { /* none yet */ }
    try { hist = JSON.parse(localStorage.getItem('onyx.hist') || '[]'); } catch (e) { hist = []; }
  }
  let saveT = 0;
  function persistHist() {
    clearTimeout(saveT); saveT = setTimeout(async () => {
      try { if (await fa(false)) { await desk.fs.mkdir('~/.onyx', { recursive: true }); await desk.fs.writeFile(HIST_PATH, JSON.stringify(hist), 'utf8'); return; } } catch (e) { /* fall back */ }
      try { localStorage.setItem('onyx.hist', JSON.stringify(hist.slice(0, 60).map(h => ({ ...h, code: h.code ? h.code.slice(0, 4000) : undefined })))); } catch (e) { /* full or blocked */ }
    }, 400);
  }
  function log(e) {
    const prev = hist[0];
    if (e.type === 'run' && prev && prev.type === 'run' && prev.title === e.title && prev.ok === e.ok && Date.now() - prev.at < 2000) return;
    hist.unshift({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), at: Date.now(), ...e, code: e.code ? e.code.slice(0, 60000) : undefined });
    if (hist.length > MAX) hist.length = MAX;
    persistHist(); if (visible()) draw();
  }
  const visible = () => { const v = el('v-build'); return v && !v.hidden; };

  // ── what gets built
  const runtimeSrc = () => { const s = el('onyxsrc'); return s ? s.textContent : ''; };
  const SC = '<' + '/script>';
  function playerHtml(name, code) {
    const rt = runtimeSrc().replace(/<\/script/gi, '<\\/script'), j = JSON.stringify(code).replace(/</g, '\\u003c'), key = JSON.stringify('onyxapp.' + name.replace(/[^\w]+/g, '_'));
    const css = 'html,body{margin:0;height:100%;background:#07080b;color:#e7e9ee;font:14px/1.5 ui-sans-serif,system-ui,-apple-system,sans-serif;overflow:hidden}body{display:flex;align-items:center;justify-content:center}#st{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:auto}canvas{display:block;outline:none;touch-action:none;user-select:none}#again{position:fixed;top:8px;right:8px;opacity:0;transition:opacity .2s;font:12px system-ui;color:#e7e9ee;background:rgba(18,21,28,.85);border:1px solid #1f2430;border-radius:8px;padding:4px 10px;cursor:pointer}body:hover #again{opacity:.7}#again:hover{opacity:1}pre{white-space:pre-wrap;word-break:break-word;font:13px/1.55 ui-monospace,Menlo,monospace;margin:12px;max-width:min(900px,94vw)}.err{color:#ffc2c9}.f{border:1px solid #1f2430;border-radius:8px;padding:6px 10px;margin:0 12px 8px;display:flex;gap:10px;align-items:center}.f b{flex:1;font:13px ui-monospace,Menlo,monospace}a{color:#7cf5c8}';
    const js = 'const CODE=' + j + ',KEY=' + key + ';let I,raf=0,run=false;const st=document.getElementById("st");' +
      'const HOST={beep(f,d,v){try{const A=window.__ac||(window.__ac=new(window.AudioContext||window.webkitAudioContext)()),o=A.createOscillator(),g=A.createGain();o.frequency.value=f;g.gain.setValueAtTime(v,A.currentTime);g.gain.exponentialRampToValueAtTime(.0001,A.currentTime+Math.max(.03,d));o.connect(g);g.connect(A.destination);o.start();o.stop(A.currentTime+Math.max(.03,d)+.02)}catch(e){}},store:{get:k=>{try{return localStorage.getItem(KEY+"."+k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(KEY+"."+k,v)}catch(e){}},remove:k=>{try{localStorage.removeItem(KEY+"."+k)}catch(e){}}}};' +
      '{const mc=document.createElement("canvas").getContext("2d");Onyx.Canvas.measureHook=(f,s)=>{mc.font=f;return mc.measureText(s).width}}' +
      'addEventListener("keydown",e=>{if(!I||!run||e.metaKey||e.ctrlKey)return;if(e.key===" "||e.key.startsWith("Arrow"))e.preventDefault();I.keyEvent(e.key,true)});addEventListener("keyup",e=>{if(I)I.keyEvent(e.key,false)});addEventListener("blur",()=>{if(I)I.keys.clear()});' +
      'let cv=null,fitFn=null;function fit(){if(!cv||!I)return;const c=I.canvas,k=Math.min(innerWidth/c.w,innerHeight/c.h);cv.style.width=Math.floor(c.w*k)+"px";cv.style.height=Math.floor(c.h*k)+"px"}addEventListener("resize",fit);' +
      'function fail(e,text){const d=document.createElement("pre");d.className="err";d.textContent=e instanceof Onyx.OnyxError?Onyx.formatError(e,CODE):String(e);if(text){const p=document.createElement("pre");p.textContent=text;st.appendChild(p)}st.appendChild(d)}' +
      'function go(){cancelAnimationFrame(raf);run=false;let text="";st.innerHTML="";cv=null;I=new Onyx.Interp({print:s=>{text+=s},beep:HOST.beep,store:HOST.store});' +
      'try{I.run(CODE,{timeout:8000})}catch(e){fail(e,text);return}' +
      'const c=I.canvas;let ctx=null,dpr=Math.min(2,devicePixelRatio||1);' +
      'if(I.anim||c.count){cv=document.createElement("canvas");cv.tabIndex=0;cv.width=c.w*dpr;cv.height=c.h*dpr;st.appendChild(cv);fit();ctx=cv.getContext("2d");' +
      'const ev=e=>{const r=cv.getBoundingClientRect();I.mouse.x=(e.clientX-r.left)*c.w/r.width;I.mouse.y=(e.clientY-r.top)*c.h/r.height};cv.onpointermove=ev;cv.onpointerdown=e=>{ev(e);I.mouse.down=true;I.mouse.hit=true;try{cv.focus();cv.setPointerCapture(e.pointerId)}catch(x){}};cv.onpointerup=cv.onpointercancel=()=>{I.mouse.down=false}}' +
      'if(text){const p=document.createElement("pre");p.textContent=text;st.appendChild(p)}' +
      'for(const f of I.files){const d=document.createElement("div");d.className="f";const b=document.createElement("b");b.textContent=f.name;const a=document.createElement("a");a.textContent="Save";a.href=URL.createObjectURL(new Blob([f.content]));a.download=f.name.split("/").pop();d.append(b,a);st.appendChild(d)}' +
      'if(I.anim){run=true;const f=I.anim,t0=performance.now();(function loop(now){if(!run)return;try{c.frame();I.begin(1500);I.callValue(f,[(now-t0)/1000],null,null);I.endFrame()}catch(e){run=false;fail(e,"");return}c.replay(ctx,dpr);raf=requestAnimationFrame(loop)})(t0)}else if(cv){c.replay(ctx,dpr)}}' +
      'document.getElementById("again").onclick=go;go();';
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + e2(name) + '</title><style>' + css + '</style></head><body><button id="again">Restart</button><div id="st"></div><script>' + rt + SC + '<script>' + js + SC + '</body></html>';
  }
  function cliScript(name, code) {
    return '#!/usr/bin/env node\n// ' + name.replace(/[\r\n]/g, ' ') + ' — compiled with ONYX, the AIX language\n"use strict";\nconst Onyx = (function () { var module = { exports: {} };\n' + runtimeSrc() + '\nreturn module.exports; })();\nconst CODE = ' + JSON.stringify(code) + ';\nconst fs = require("fs"), path = require("path");\nconst I = new Onyx.Interp();\ntry { I.run(CODE); } catch (e) { if (e instanceof Onyx.OnyxError) { console.error(Onyx.formatError(e, CODE)); process.exit(1); } throw e; }\nif (I.files.length) { fs.mkdirSync("onyx-out", { recursive: true }); for (const f of I.files) fs.writeFileSync(path.join("onyx-out", path.basename(f.name)), f.content); }\n';
  }
  function launcher(slug) {
    return '#!/bin/bash\nDIR="$(cd "$(dirname "$0")/../Resources" && pwd)"\nURL="file://$DIR/app.html"\nfor B in "Brave Browser" "Google Chrome" "Microsoft Edge" "Chromium"; do\n  if [ -x "/Applications/$B.app/Contents/MacOS/$B" ]; then\n    exec "/Applications/$B.app/Contents/MacOS/$B" --app="$URL" --user-data-dir="$HOME/Library/Application Support/ONYX/' + slug + '" --window-size=1040,760 --no-first-run --no-default-browser-check\n  fi\ndone\nexec open "$URL"\n';
  }
  function plist(name, slug) {
    const n = e2(name);
    return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n<key>CFBundleName</key><string>' + n + '</string>\n<key>CFBundleDisplayName</key><string>' + n + '</string>\n<key>CFBundleIdentifier</key><string>app.onyx.' + slug + '</string>\n<key>CFBundleExecutable</key><string>launch</string>\n<key>CFBundleIconFile</key><string>icon</string>\n<key>CFBundlePackageType</key><string>APPL</string>\n<key>CFBundleShortVersionString</key><string>1.0</string>\n<key>CFBundleVersion</key><string>1</string>\n<key>LSMinimumSystemVersion</key><string>11.0</string>\n<key>NSHighResolutionCapable</key><true/>\n</dict></plist>\n';
  }
  function iconPng(name) {
    const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d');
    let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
    const g = x.createLinearGradient(0, 0, 1024, 1024); g.addColorStop(0, 'hsl(' + h + ',55%,16%)'); g.addColorStop(1, '#07080b');
    x.fillStyle = g; x.beginPath(); x.roundRect(40, 40, 944, 944, 210); x.fill();
    const f = x.createLinearGradient(240, 160, 800, 880); f.addColorStop(0, '#7cf5c8'); f.addColorStop(.55, 'hsl(' + ((h + 170) % 360) + ',90%,65%)'); f.addColorStop(1, '#9b8cff');
    x.fillStyle = f; x.beginPath(); x.moveTo(512, 160); x.lineTo(824, 400); x.lineTo(720, 824); x.lineTo(304, 824); x.lineTo(200, 400); x.closePath(); x.fill();
    x.fillStyle = '#0b0d1288'; x.beginPath(); x.moveTo(512, 160); x.lineTo(600, 472); x.lineTo(512, 824); x.lineTo(424, 472); x.closePath(); x.fill();
    return c.toDataURL('image/png').split(',')[1];
  }

  // ── compile
  const step = (s, bad) => { steps.push({ s, bad: !!bad }); draw(); };
  async function freeName(dir, base, ext) {
    let n = base + ext, i = 2; while (await desk.fs.exists(dir + '/' + n)) n = base + ' ' + i++ + ext; return n;   // never replaces an earlier build
  }
  async function compile(o) {
    if (building) return 'A build is already running.';
    const code = src.value; building = true; steps = []; last = null; draw();
    const name = clean(o.name || titleOf(code)) || 'ONYX App', slug = slugOf(name), target = o.target || 'app';
    try {
      if (!code.trim()) { step('The editor is empty. Write or generate a program first.', true); return fail('empty'); }
      try { Onyx.parse(code); step('Checked the program: no syntax errors'); } catch (e) { step('Fix this error first:\n' + Onyx.formatError(e, code), true); return fail('syntax error'); }
      if (!runtimeSrc()) { step('The ONYX runtime was not found in this page.', true); return fail('no runtime'); }
      if (!canRun()) { step('Compiling needs the ONYX Mac app. Install it from the Claude desktop app, open it, then try again.', true); return fail('no desktop'); }
      step('Asking for permission to write files on this Mac…');
      if (!(await fa(true))) { step('Full access was not allowed, so nothing was written.', true); return fail('no access'); }
      const home = await desk.os.homedir(), ex = (c, t) => desk.childProcess.exec(c, { timeout: t || 60000 });
      let out, kind;
      if (target === 'app') {
        const dir = home + '/ONYX/apps'; await desk.fs.mkdir(dir, { recursive: true });
        const fn = await freeName(dir, name, '.app'), app = dir + '/' + fn;
        step('Creating ' + fn);
        await desk.fs.mkdir(app + '/Contents/MacOS', { recursive: true }); await desk.fs.mkdir(app + '/Contents/Resources', { recursive: true });
        await desk.fs.writeFile(app + '/Contents/Info.plist', plist(name, slug), 'utf8');
        await desk.fs.writeFile(app + '/Contents/MacOS/launch', launcher(slug), 'utf8');
        await desk.fs.writeFile(app + '/Contents/Resources/app.html', playerHtml(name, code), 'utf8');
        await ex('chmod +x ' + sq(app + '/Contents/MacOS/launch'));
        step('Wrote the app: runtime, your program and launcher (' + Math.round(playerHtml(name, code).length / 1024) + ' KB)');
        try {
          const tmp = (await desk.os.tmpdir()) + '/onyx-icon-' + Date.now(), set = tmp + '/icon.iconset';
          await desk.fs.mkdir(set, { recursive: true }); await desk.fs.writeFile(tmp + '/icon.png', iconPng(name), 'base64');
          const sizes = [[16, 'icon_16x16'], [32, 'icon_16x16@2x'], [32, 'icon_32x32'], [64, 'icon_32x32@2x'], [128, 'icon_128x128'], [256, 'icon_128x128@2x'], [256, 'icon_256x256'], [512, 'icon_256x256@2x'], [512, 'icon_512x512'], [1024, 'icon_512x512@2x']];
          const cmd = sizes.map(([s, n]) => 'sips -z ' + s + ' ' + s + ' ' + sq(tmp + '/icon.png') + ' --out ' + sq(set + '/' + n + '.png') + ' >/dev/null').join(' && ') + ' && iconutil -c icns ' + sq(set) + ' -o ' + sq(app + '/Contents/Resources/icon.icns') + '; rm -rf ' + sq(tmp);
          const r = await ex(cmd); step(r.code === 0 ? 'Made the app icon' : 'Icon step skipped (' + (r.stderr || 'sips/iconutil unavailable').trim().slice(0, 80) + ')');
        } catch (e) { step('Icon step skipped: ' + e.message); }
        const cs = await ex('codesign --force --deep --sign - ' + sq(app)); step(cs.code === 0 ? 'Signed the app on this Mac (ad hoc)' : 'Signing skipped; the app still runs because it was made on this Mac');
        out = app; kind = 'Mac app';
      } else if (target === 'cli') {
        const dir = home + '/ONYX/bin'; await desk.fs.mkdir(dir, { recursive: true });
        const fn = await freeName(dir, slug, ''), p = dir + '/' + fn; step('Creating command ' + fn);
        await desk.fs.writeFile(p, cliScript(name, code), 'utf8'); await ex('chmod +x ' + sq(p));
        const n = await ex('command -v node'); if (n.code === 0 && n.stdout.trim()) { const c = await ex('node --check ' + sq(p)); step(c.code === 0 ? 'Checked with node: the tool is valid' : 'node reported a problem: ' + c.stderr.trim().slice(0, 160), c.code !== 0); } else step('Node.js was not found on this Mac. The tool needs it (nodejs.org) to run.');
        out = p; kind = 'command-line tool';
      } else {
        const dir = home + '/ONYX/apps'; await desk.fs.mkdir(dir, { recursive: true });
        const fn = await freeName(dir, name, '.html'), p = dir + '/' + fn; step('Creating ' + fn);
        await desk.fs.writeFile(p, playerHtml(name, code), 'utf8'); out = p; kind = 'HTML app';
      }
      if (o.zip && target === 'app') { const z = out.replace(/\.app$/, '.zip'); const r = await ex('ditto -c -k --keepParent ' + sq(out) + ' ' + sq(z)); step(r.code === 0 ? 'Zipped for sharing: ' + z.split('/').pop() : 'Zip failed: ' + r.stderr.trim().slice(0, 100), r.code !== 0); }
      last = { path: out, kind, name }; step('Done: ' + out);
      log({ type: 'compile', title: name, detail: kind + ' → ' + out.replace(home, '~'), path: out, target, code });
      building = false; draw(); return 'Compiled “' + name + '” as a ' + kind + ' at ' + out.replace(home, '~') + '.';
    } catch (e) { step('Build failed: ' + e.message, true); return fail(e.message); }
    function fail(why) { building = false; log({ type: 'compile', title: name, detail: 'failed: ' + why, ok: false }); draw(); return 'Build stopped: ' + why + '. See the Build tab.'; }
  }
  async function openLast(mode) {
    if (!last) return;
    try {
      if (mode === 'reveal') await desk.shell.showItemInFolder(last.path);
      else if (mode === 'terminal') await desk.childProcess.exec('open -a Terminal ' + sq(last.path));
      else await desk.childProcess.exec('open ' + sq(last.path));
    } catch (e) { toast('Could not open it: ' + e.message); }
  }

  // ── drawing
  function draw() {
    const v = el('v-build'); if (!v) return;
    const nameVal = el('stName') ? el('stName').value : '', tgt = el('stTarget') ? el('stTarget').value : 'app', zip = el('stZip') ? el('stZip').checked : false;
    let h = '<div class="aixwrap"><div class="aixhead"><b>BUILD</b><span class="tag">compile what is in the editor into an app for your Mac</span></div>';
    h += '<div class="aixcard">';
    if (!canRun()) h += '<p>Compiling writes files, so it runs from the <b>ONYX Mac app</b>. In the Claude desktop app, open this artifact and choose <b>Install as app</b>, then open ONYX from your apps.</p>';
    h += '<div class="aixform"><input id="stName" placeholder="App name" value="' + e2(nameVal || titleOf(src.value)) + '" maxlength="50"><select id="stTarget" style="flex:0 0 auto"><option value="app">Mac app (.app)</option><option value="cli">Command-line tool</option><option value="html">Single HTML file</option></select><button id="stGo" class="run"' + (building ? ' disabled' : '') + '>' + (building ? 'Compiling…' : 'Compile') + '</button></div>' +
      '<label class="tag"><input type="checkbox" id="stZip"> Also make a .zip to share (Mac app only)</label>' +
      '<div class="tag">Apps go to ~/ONYX/apps, tools to ~/ONYX/bin. A new build never replaces an older one; it gets a number instead. The Mac app opens in a window of Brave (or Chrome or Edge if Brave is missing).</div></div>';
    if (steps.length) h += '<div class="aixcard"><pre class="out">' + steps.map(s => (s.bad ? '✗ ' : '✓ ') + e2(s.s)).join('\n') + '</pre>' + (last ? '<div class="row" style="margin-top:8px;margin-bottom:0"><button id="stOpen" class="run">' + (last.kind === 'command-line tool' ? 'Run in Terminal' : 'Open') + '</button><button id="stReveal">Show in Finder</button></div>' : '') + '</div>';
    const rows = hist.filter(x => filter === 'all' || (filter === 'xq' && x.type === 'xq') || (filter === 'run' && x.type === 'run') || (filter === 'build' && (x.type === 'compile' || x.type === 'save')));
    const day = Date.now() - 864e5, td = hist.filter(x => x.at > day);
    const used = td.reduce((n, x) => n + (+x.used || 0), 0);
    h += '<div class="aixhead" style="margin-top:6px"><b>HISTORY</b><span class="tag">last 24 h: ' + td.filter(x => x.type === 'xq').length + ' XQ requests · ' + (used ? used.toFixed(2) + ' credits' : '0 credits') + ' · ' + td.filter(x => x.type === 'run').length + ' runs · ' + td.filter(x => x.type === 'compile' && x.ok !== false).length + ' builds</span></div>';
    h += '<div class="row">' + [['all', 'All'], ['xq', 'XQ'], ['run', 'Runs'], ['build', 'Builds & saves']].map(([k, l]) => '<button class="chip' + (filter === k ? ' on' : '') + '" data-f="' + k + '"' + (filter === k ? ' style="border-color:var(--acc);color:var(--acc)"' : '') + '>' + l + '</button>').join('') + '<span class="sp"></span><button id="stClear">' + (clearArm > Date.now() ? 'Really clear history?' : 'Clear history') + '</button></div>';
    h += rows.length ? '<div class="hist">' + rows.slice(0, 120).map(x => '<div class="hrow ' + (x.ok === false ? 'bad' : '') + '"><span class="ht">' + fmtT(x.at) + '</span><span class="hk">' + ({ xq: 'XQ', run: 'RUN', compile: 'BUILD', save: 'SAVE', connect: 'LINK', gui: 'GUI' }[x.type] || x.type) + '</span><span class="hb"><b>' + e2(x.title || '') + '</b><small>' + e2(x.detail || '') + (x.used ? ' · ' + (+x.used).toFixed(2) + ' credits' : '') + '</small></span><span class="ha">' + (x.code ? '<button data-r="' + x.id + '">Restore</button>' : '') + (x.type === 'compile' && x.code ? '<button data-c="' + x.id + '">Rebuild</button>' : '') + '</span></div>').join('') + '</div>' : '<div class="empty">Nothing here yet. Runs, XQ requests, builds and saves show up as you work.</div>';
    h += '</div>'; v.innerHTML = h;
    if (el('stTarget')) el('stTarget').value = tgt; if (el('stZip')) el('stZip').checked = zip;
    el('stGo').onclick = () => compile({ name: el('stName').value, target: el('stTarget').value, zip: el('stZip').checked });
    if (el('stOpen')) el('stOpen').onclick = () => openLast(last.kind === 'command-line tool' ? 'terminal' : 'open');
    if (el('stReveal')) el('stReveal').onclick = () => openLast('reveal');
    v.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; draw(); });
    v.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { const x = hist.find(y => y.id === b.dataset.r); if (!x) return; stopAnim(); src.value = x.code; errLine = 0; paint(); pos(); toast('Restored into the editor'); log({ type: 'gui', title: 'Restored ' + x.title, detail: 'from history' }); });
    v.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { const x = hist.find(y => y.id === b.dataset.c); if (!x) return; src.value = x.code; errLine = 0; paint(); compile({ name: x.title, target: x.target || 'app', zip: false }); });
    el('stClear').onclick = () => { if (clearArm > Date.now()) { hist = []; clearArm = 0; persistHist(); draw(); } else { clearArm = Date.now() + 4000; draw(); setTimeout(draw, 4100); } };
  }
  async function compileCmd(arg) {
    const a = String(arg || '').trim(); let target = 'app', name = a;
    const m = /^(?:as\s+)?(cli|tool|html|app)\b\s*(.*)$/i.exec(a); if (m) { target = /cli|tool/i.test(m[1]) ? 'cli' : /html/i.test(m[1]) ? 'html' : 'app'; name = m[2]; }
    show('build'); return compile({ name: name.replace(/^(called|named)\s+/i, ''), target });
  }
  async function init() {
    desk = await getDesk(); await loadHist(); draw();
    const b = el('tab-build'); if (b) b.addEventListener('click', draw);
  }
  window.__studio = { playerHtml, cliScript, log, compile, compileCmd, draw, titleOf, history: () => hist };
  const css = document.createElement('style'); css.textContent = '.hist{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--panel)}.hrow{display:flex;gap:10px;align-items:flex-start;padding:8px 10px;border-bottom:1px solid var(--line)}.hrow:last-child{border:0}.hrow.bad .hb b{color:var(--err)}.ht{color:var(--dim);font:12px ui-monospace,Menlo,monospace;min-width:62px}.hk{font:700 10px ui-monospace,Menlo,monospace;letter-spacing:.08em;color:var(--acc);border:1px solid var(--line);border-radius:5px;padding:1px 5px;min-width:44px;text-align:center}.hb{flex:1;min-width:0;display:flex;flex-direction:column}.hb b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hb small{color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ha{display:flex;gap:6px}.ha button{padding:2px 8px;font-size:12px}';
  document.head.appendChild(css);
  init();
})();
