'use strict';
/* Ledger Control: control panel for rippled nodes. Config text comes from ONYX (xrpl.cfg). */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'ledgerctl.v1';
const DEF = { mode: 'demo', url: 'http://127.0.0.1:5005', saved: [], hist: [],
  vote: { fee: 10, res: 1, own: 0.2 },
  txq: { target: 256, mult: 500, ledgers: 20, minq: 2000, acc: 10 },
  vals: [], sites: ['https://vl.ripple.com'], pubs: ['ED2677ABFFD1B33AC6FBC3062B71F1E8397C1505E1C42C64D11AD1B28FF73F4734'],
  vetoes: [],
  cfg: { peer_port: 51235, rpc_port: 5005, ws_port: 6006, rpc_ip: '127.0.0.1', admin: '127.0.0.1', node_size: 'medium', network_id: 0, online_delete: 2000, ledger_history: 256, fetch_depth: 'full', node_db_path: '/var/lib/rippled/db/nudb', database_path: '/var/lib/rippled/db', debug_logfile: '/var/log/rippled/debug.log', ips: '', ips_fixed: '', ssl_verify: 1 } };
let S = JSON.parse(JSON.stringify(DEF));
try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j) { S = Object.assign(S, j); S.cfg = Object.assign({}, DEF.cfg, j.cfg); S.vote = Object.assign({}, DEF.vote, j.vote); S.txq = Object.assign({}, DEF.txq, j.txq); } } catch (e) { /* first run */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ } };
const toast = (m, ms = 2600) => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); };
const drops2xrp = d => (d / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 });
const fmtN = n => Number(n).toLocaleString('en-US');
const upt = s => { s = +s || 0; const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + (h || d ? h + 'h ' : '') + m + 'm'; };
const hexid = n => { let s = ''; for (let i = 0; i < n; i++) s += '0123456789ABCDEF'[Math.random() * 16 | 0]; return s; };

/* ───────── ONYX bridge ───────── */
function onyxRun(src) {
  let out = ''; const I = new Onyx.Interp({ print: s => { out += s; } });
  try { I.run(src); return { out, files: I.files || [], err: null }; } catch (e) { return { out, files: I.files || [], err: (e && e.message) || String(e) }; }
}
const lit = v => { // JS value to ONYX literal (no braces inside strings, ONYX has no escape for them)
  if (Array.isArray(v)) return '[' + v.map(lit).join(', ') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).map(k => k + ': ' + lit(v[k])).join(', ') + '}';
  if (typeof v === 'string') return JSON.stringify(v.replace(/[{}]/g, ''));
  return String(v);
};
const lines = s => String(s || '').split(/\n/).map(x => x.trim()).filter(Boolean);

/* ───────── transport ───────── */
let desk = null, deskOK = false;
const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + '"';
async function fullAccess(ask) {
  if (!desk) return false;
  try { let st = await desk.permissions.state('full-access'); if (st === 'prompt' && ask) { await desk.permissions.request(['full-access']); st = await desk.permissions.state('full-access'); } return st === 'granted'; } catch (e) { return false; }
}
async function httpJson(url, body) {
  const payload = JSON.stringify(body);
  if (deskOK && await fullAccess(true)) {
    const cfg = ['url = ' + q(url), 'request = "POST"', 'silent', 'show-error', 'max-time = 15', 'header = "content-type: application/json"', 'data-binary = ' + q(payload), 'write-out = ' + q('\n[[HTTP:%{http_code}]]')].join('\n') + '\n';
    const r = await desk.childProcess.exec('curl -K -', { input: cfg, timeout: 20000 });
    const m = /\n?\[\[HTTP:(\d+)\]\]\s*$/.exec(r.stdout || ''); const status = m ? +m[1] : 0; const text = m ? r.stdout.slice(0, m.index) : (r.stdout || '');
    if (!status) throw new Error((r.stderr || 'No answer from ' + url).trim());
    return { status, text };
  }
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
  try { const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload, signal: ctl.signal }); return { status: res.status, text: await res.text() }; }
  catch (e) { throw new Error('The browser could not reach ' + url + '. Install the Mac app so requests go out through curl, or allow CORS on the node.'); }
  finally { clearTimeout(tm); }
}

/* ───────── demo node ───────── */
const FEATURES = ['AMM', 'Clawback', 'DID', 'Checks', 'DepositAuth', 'DepositPreauth', 'DisallowIncoming', 'EnforceInvariants', 'Escrow', 'ExpandedSignerList', 'FlowCross', 'MultiSignReserve', 'NegativeUNL', 'NFTokenMinter', 'PayChan', 'RequireFullyCanonicalSig', 'SortedDirectories', 'TicketBatch', 'XChainBridge', 'fixAMMOverflowOffer', 'fixNFTokenRemint', 'fixQualityUpperBound', 'fixReducedOffersV2', 'PriceOracle', 'MPTokensV1', 'Credentials', 'PermissionedDomains', 'TokenEscrow'];
const sim = {
  seq: 91250100, up: 4 * 86400, base: 10, res: 10000000, inc: 2000000, size: 41, hist: [], state: 'full', stopped: false, load: 256,
  feats: FEATURES.map((n, i) => ({ name: n, hash: hexid(64), enabled: i < 19, supported: i !== 25, vetoed: false })),
  peers: Array.from({ length: 11 }, (_, i) => ({ address: '10.0.' + (i % 4) + '.' + (20 + i * 7) + ':51235', version: 'rippled-2.' + (i % 3 + 2) + '.0', complete_ledgers: '', latency: 18 + (i * 13) % 90, uptime: 3600 * (i + 3), inbound: i % 3 === 0 })),
  pending: null, trusted: Array.from({ length: 7 }, () => 'n9' + hexid(50)),
  tick() { if (this.stopped) return; this.seq++; this.up += 4; const t = this.txq || S.txq; this.size = Math.max(5, Math.min(900, Math.round(this.size + (Math.random() - .45) * 40 + (Math.random() < .05 ? 250 : 0)))); this.hist.push(this.size); if (this.hist.length > 90) this.hist.shift();
    this.load = this.size > t.target ? Math.round(256 * Math.pow(this.size / t.target, 2)) : 256;
    if (this.seq % 256 === 0 && this.pending) { Object.assign(this, this.pending); this.pending = null; } },
  nextFlag() { return (Math.floor(this.seq / 256) + 1) * 256; },
  call(method, p) {
    if (this.stopped && method !== 'ping') throw new Error('The demo node is stopped. Press Reset demo in the header to start it again.');
    const ok = r => ({ result: Object.assign({ status: 'success' }, r) });
    switch (method) {
      case 'server_info': case 'server_state': return ok({ info: { build_version: '2.5.0', complete_ledgers: '91200000-' + this.seq, hostid: 'DEMO', io_latency_ms: 1, jq_trans_overflow: '0', load_factor: this.load / 256, network_id: 1234, peers: this.peers.length, pubkey_node: 'n9' + 'DEMOKEY'.padEnd(50, 'x'), server_state: this.state, uptime: this.up, validation_quorum: Math.ceil(this.trusted.length * .8), validated_ledger: { age: 3, base_fee_xrp: this.base / 1e6, hash: hexid(64), reserve_base_xrp: this.res / 1e6, reserve_inc_xrp: this.inc / 1e6, seq: this.seq }, validator_list: { count: this.trusted.length, expiration: 'in 21 days', status: 'active' } } });
      case 'fee': return ok({ current_ledger_size: String(this.size), current_queue_size: String(Math.max(0, this.size - 256) >> 3), drops: { base_fee: String(this.base), median_fee: String(this.base * 500), minimum_fee: String(this.base), open_ledger_fee: String(Math.ceil(Math.max(256, this.load) * this.base / 256)) }, expected_ledger_size: String((this.txq || S.txq).target), ledger_current_index: this.seq + 1, max_queue_size: '5120' });
      case 'feature': { const a = (p && p[0]) || {}; if (a.feature) { const f = this.feats.find(x => x.name === a.feature || x.hash === a.feature); if (!f) return { result: { status: 'error', error: 'badFeature', error_message: 'Feature unknown or invalid' } }; if (a.vetoed !== undefined) f.vetoed = !!a.vetoed; return ok({ [f.hash]: { enabled: f.enabled, name: f.name, supported: f.supported, vetoed: f.vetoed } }); }
        const o = {}; this.feats.forEach(f => { o[f.hash] = { enabled: f.enabled, name: f.name, supported: f.supported, vetoed: f.vetoed }; }); return ok({ features: o }); }
      case 'peers': return ok({ peers: this.peers });
      case 'validators': return ok({ local_static_keys: [], trusted_validator_keys: this.trusted, validation_quorum: Math.ceil(this.trusted.length * .8) });
      case 'ledger_accept': this.tick(); return ok({ ledger_current_index: this.seq + 1 });
      case 'ledger_current': return ok({ ledger_current_index: this.seq + 1 });
      case 'ping': return ok({});
      case 'log_level': return ok({});
      case 'can_delete': return ok({ can_delete: 0 });
      case 'stop': this.stopped = true; return ok({ message: 'ripple server stopping' });
      case 'account_info': { const a = (p && p[0] && p[0].account) || ''; if (!xrplValid(a)) return { result: { status: 'error', error: 'actMalformed', error_message: 'Account malformed.' } }; return ok({ account_data: { Account: a, Balance: '25000000', OwnerCount: 3, Sequence: 12 }, ledger_current_index: this.seq + 1, validated: false }); }
      default: return { result: { status: 'error', error: 'unknownCmd', error_message: 'Unknown method.' } };
    }
  }
};
function xrplValid(a) { const r = onyxRun('say xrpl.valid_address(' + JSON.stringify(a) + ')'); return /true/.test(r.out); }

/* ───────── rpc ───────── */
async function rpc(method, params) {
  const t0 = performance.now(); let res;
  if (S.mode === 'demo') { await new Promise(r => setTimeout(r, 25)); res = sim.call(method, params || [{}]); }
  else { const r = await httpJson(S.url, { method, params: params || [{}] }); let j; try { j = JSON.parse(r.text); } catch (e) { throw new Error('HTTP ' + r.status + ': ' + r.text.slice(0, 160)); } res = j; }
  rpc.ms = Math.round(performance.now() - t0); return res;
}

/* ───────── node status ───────── */
const N = { info: null, fee: null, ok: false, sizeHist: [], loadHist: [], feats: [], peers: [] };
function setConn(kind, txt) { $('connDot').className = 'dot ' + kind; $('connTxt').textContent = txt; }
async function poll() {
  if (S.mode === 'live' && !S.connected) return;
  try {
    const [a, b] = await Promise.all([rpc('server_info'), rpc('fee')]);
    const info = a.result && a.result.info; if (!info) throw new Error((a.result && (a.result.error_message || a.result.error)) || 'Unexpected answer');
    N.info = info; N.fee = b.result; N.ok = true;
    const sz = +(b.result.current_ledger_size || 0); N.sizeHist.push(sz); if (N.sizeHist.length > 90) N.sizeHist.shift();
    N.loadHist.push(+info.load_factor || 1); if (N.loadHist.length > 90) N.loadHist.shift();
    setConn(info.server_state === 'full' || info.server_state === 'proposing' || info.server_state === 'validating' ? 'ok' : 'am', (S.mode === 'demo' ? 'Demo · ' : '') + info.server_state + ' · ledger ' + fmtN(info.validated_ledger ? info.validated_ledger.seq : 0));
    renderOverview(); renderVoteStatus();
  } catch (e) { N.ok = false; setConn('bad', S.mode === 'demo' ? 'demo node stopped' : 'unreachable'); $('tiles').dataset.err = e.message; renderOverview(e.message); }
}
function spark(cv, data, color, fill) {
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!w) return; cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
  if (data.length < 2) return; const mx = Math.max(...data, 1), mn = Math.min(...data, 0); const X = i => i / (data.length - 1) * (w - 6) + 3, Y = v => h - 4 - (v - mn) / (mx - mn || 1) * (h - 8);
  g.beginPath(); data.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.strokeStyle = color; g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke();
  g.lineTo(X(data.length - 1), h); g.lineTo(X(0), h); g.closePath(); const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, fill); gr.addColorStop(1, 'transparent'); g.fillStyle = gr; g.fill();
  g.beginPath(); g.arc(X(data.length - 1), Y(data[data.length - 1]), 3, 0, 7); g.fillStyle = color; g.fill();
}
function chart(cv, series, o) { // line chart with grid, axes labels, last-point marker
  const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (!w) return; cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
  const L = 46, R = 12, T = 10, B = 24; const xs = series.flatMap(s => s.pts.map(p => p[0])), ys = series.flatMap(s => s.pts.map(p => p[1])); if (!xs.length) return;
  const x0 = o.x0 ?? Math.min(...xs), x1 = o.x1 ?? Math.max(...xs), y0 = o.y0 ?? 0, y1 = o.y1 ?? Math.max(...ys, 1) * 1.1;
  const X = v => L + (v - x0) / (x1 - x0 || 1) * (w - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0 || 1)) * (h - T - B);
  g.font = '11px "IBM Plex Mono",monospace'; g.fillStyle = '#5b6a89'; g.strokeStyle = 'rgba(46,61,94,.55)'; g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4, y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke(); g.textAlign = 'right'; g.fillText(o.fy ? o.fy(v) : Math.round(v), L - 6, y + 4); }
  for (let i = 0; i <= 4; i++) { const v = x0 + (x1 - x0) * i / 4; g.textAlign = 'center'; g.fillText(o.fx ? o.fx(v) : Math.round(v), X(v), h - 6); }
  (o.marks || []).forEach(m => { g.setLineDash([4, 4]); g.strokeStyle = m.c; g.beginPath(); g.moveTo(X(m.x), T); g.lineTo(X(m.x), h - B); g.stroke(); g.setLineDash([]); g.fillStyle = m.c; g.textAlign = 'left'; g.fillText(m.t, Math.min(X(m.x) + 5, w - 90), T + 12); });
  series.forEach(s => { g.beginPath(); s.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.strokeStyle = s.c; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
    if (s.fill) { g.lineTo(X(s.pts[s.pts.length - 1][0]), Y(y0)); g.lineTo(X(s.pts[0][0]), Y(y0)); g.closePath(); const gr = g.createLinearGradient(0, T, 0, h - B); gr.addColorStop(0, s.fill); gr.addColorStop(1, 'transparent'); g.fillStyle = gr; g.fill(); }
    const p = s.pts[s.pts.length - 1]; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 4, 0, 7); g.fillStyle = s.c; g.fill(); });
  return { X, Y };
}
function renderOverview(err) {
  const i = N.info, f = N.fee; const T = $('tiles');
  if (!i) { T.innerHTML = '<div class="card" style="grid-column:1/-1"><b>' + (S.mode === 'live' ? 'Not connected.' : 'Starting demo node…') + '</b> ' + (err ? esc(err) : '') + '</div>'; return; }
  const v = i.validated_ledger || {}, st = i.server_state; const sc = ['full', 'proposing', 'validating'].includes(st) ? 'ok' : (st === 'disconnected' ? 'bad' : 'am');
  const baseDrops = Math.round((v.base_fee_xrp || 0) * 1e6), resX = v.reserve_base_xrp, incX = v.reserve_inc_xrp;
  const tile = (k, val, d, id) => '<div class="card tile"><div class="k">' + k + '</div><div class="v">' + val + '</div><div class="d">' + d + '</div>' + (id ? '<canvas id="' + id + '"></canvas>' : '') + '</div>';
  T.innerHTML = tile('Validated ledger', fmtN(v.seq || 0), 'age ' + (v.age ?? '?') + ' s · ' + esc(i.complete_ledgers || ''), '') +
    tile('Server state', '<span class="st ' + sc + '">' + esc(st) + '</span>', 'quorum ' + (i.validation_quorum ?? '?') + ' · network ' + (i.network_id ?? 'n/a'), '') +
    tile('Load factor', (+i.load_factor || 1).toFixed(2) + '×', 'open-ledger fee ' + (f && f.drops ? fmtN(f.drops.open_ledger_fee) + ' drops' : ''), 'spLoad') +
    tile('Peers', i.peers ?? '?', 'uptime ' + upt(i.uptime), '') +
    tile('Base fee', fmtN(baseDrops) + '<small style="font-size:13px;color:var(--mu)"> drops</small>', drops2xrp(baseDrops) + ' XRP per reference tx', '') +
    tile('Account reserve', (resX ?? '?') + '<small style="font-size:13px;color:var(--mu)"> XRP</small>', 'owner reserve ' + (incX ?? '?') + ' XRP', '') +
    tile('Open ledger', f ? fmtN(f.current_ledger_size) : '?', 'expected ' + (f ? fmtN(f.expected_ledger_size) : '?') + ' · queue ' + (f ? fmtN(f.current_queue_size) : '?') + ' / ' + (f ? fmtN(f.max_queue_size) : '?'), 'spSize') +
    tile('Build', esc(i.build_version || '?'), 'host ' + esc(i.hostid || ''), '');
  spark($('spLoad'), N.loadHist, '#f2b155', 'rgba(242,177,85,.25)'); spark($('spSize'), N.sizeHist, '#5b9dff', 'rgba(91,157,255,.25)');
  const pts = N.sizeHist.map((y, x) => [x, y]); const tg = f ? +f.expected_ledger_size : S.txq.target;
  chart($('chSize'), [{ pts, c: '#5b9dff', fill: 'rgba(91,157,255,.22)' }], { y0: 0, x0: 0, x1: Math.max(pts.length - 1, 10), fx: v => { const k = pts.length - 1 - Math.round(v); return k ? '-' + k : 'now'; }, marks: [{ x: 0, c: 'transparent', t: '' }] });
  $('ols').textContent = f ? 'now ' + f.current_ledger_size + ' · target ' + tg : '';
  $('nodeKv').innerHTML = [['Version', i.build_version], ['Host', i.hostid], ['Node key', (i.pubkey_node || '').slice(0, 14) + '…'], ['Network id', i.network_id ?? 'n/a'], ['Ledgers held', i.complete_ledgers], ['I/O latency', (i.io_latency_ms ?? '?') + ' ms'], ['Validator list', i.validator_list ? i.validator_list.status + ' · ' + i.validator_list.count : 'n/a'], ['Endpoint', S.mode === 'demo' ? 'demo (simulated)' : S.url]].map(r => '<dt>' + r[0] + '</dt><dd>' + esc(r[1] ?? '') + '</dd>').join('');
}
async function loadPeers() {
  try { const r = await rpc('peers'); N.peers = (r.result && r.result.peers) || [];
    $('peerCount').textContent = N.peers.length + ' connected'; $('peerBody').innerHTML = N.peers.length ? N.peers.map(p => '<tr><td class="m">' + esc(p.address) + '</td><td>' + esc(p.version || '') + '</td><td class="m">' + esc(p.complete_ledgers || p.ledger || '') + '</td><td>' + (p.latency ?? '') + (p.latency != null ? ' ms' : '') + '</td><td>' + upt(p.uptime) + '</td><td>' + (p.inbound ? 'in' : 'out') + '</td></tr>').join('') : '<tr><td colspan="6" style="color:var(--mu)">No peers reported. Standalone nodes have none; peers also need an admin port.</td></tr>';
  } catch (e) { $('peerBody').innerHTML = '<tr><td colspan="6" style="color:var(--bad)">' + esc(e.message) + '</td></tr>'; }
}

/* ───────── fees ───────── */
const PRESETS = [['Classic defaults', 10, 10, 2], ['Free to start', 10, 0, 0], ['Spam resistant', 100, 20, 5], ['Micro payments', 1, 1, .2], ['Enterprise ledger', 50, 50, 10]];
function feeInputs() { return { fee: Math.max(1, Math.round(+$('vFee').value || 1)), res: Math.max(0, +$('vRes').value || 0), own: Math.max(0, +$('vOwn').value || 0) }; }
function renderFees() {
  const v = S.vote; $('vFee').value = v.fee; $('vFeeR').value = Math.min(1000, v.fee); $('vRes').value = v.res; $('vOwn').value = v.own;
  Object.entries({ qTarget: 'target', qMult: 'mult', qLed: 'ledgers', qMin: 'minq', qAcc: 'acc' }).forEach(([id, k]) => { $(id).value = S.txq[k]; });
  const c = feeInputs(), x = n => drops2xrp(n);
  const tiles = [['One transaction', x(c.fee) + ' XRP', fmtN(c.fee) + ' drops'], ['New account (reserve)', c.res + ' XRP', 'plus the first transaction fee'], ['Each trust line or offer', c.own + ' XRP', 'locked while it exists'], ['Account with 10 objects', (c.res + c.own * 10).toFixed(2).replace(/\.?0+$/, '') + ' XRP', 'reserve held'], ['1,000 transactions', x(c.fee * 1000) + ' XRP', 'at the base fee'], ['Burned per day', x(c.fee * 100000) + ' XRP', 'if 100,000 tx per day (example)']];
  $('costTiles').innerHTML = tiles.map(t => '<div class="card tile" style="padding:12px 14px;background:var(--s1)"><div class="k">' + t[0] + '</div><div class="v" style="font-size:19px">' + t[1] + '</div><div class="d">' + t[2] + '</div></div>').join('');
  drawCurve(); renderVoteStatus();
}
function escalate(n, t) { if (n + 1 <= t.target) return t.base; const lvl = Math.max(256, Math.floor(t.mult * (n + 1) * (n + 1) / (t.target * t.target))); return Math.max(t.base, Math.ceil(lvl * t.base / 256)); }
function drawCurve() {
  const t = { target: S.txq.target, mult: S.txq.mult, base: S.vote.fee }; const mx = Math.max(t.target * 3, 300), pts = []; const step = Math.max(1, Math.round(mx / 160));
  for (let n = 0; n <= mx; n += step) pts.push([n, escalate(n, t)]);
  const cur = N.fee ? +N.fee.current_ledger_size : null; const marks = [{ x: t.target, c: '#f2b155', t: 'target ' + t.target }]; if (cur != null && cur <= mx) marks.push({ x: cur, c: '#4fd1a1', t: 'now ' + cur });
  chart($('chCurve'), [{ pts, c: '#9b8cff', fill: 'rgba(155,140,255,.2)' }], { x0: 0, x1: mx, y0: 0, fy: v => fmtN(Math.round(v)), fx: v => Math.round(v), marks });
  $('curveNow').textContent = cur != null ? 'now ' + cur + ' tx → ' + fmtN(escalate(cur, t)) + ' drops' : 'target ' + t.target;
}
function renderVoteStatus() {
  const el = $('voteStatus'); if (!el) return; const v = N.info && N.info.validated_ledger; const c = S.vote; if (!v) { el.textContent = 'Connect to see what the network uses now.'; return; }
  const cur = { fee: Math.round(v.base_fee_xrp * 1e6), res: v.reserve_base_xrp, own: v.reserve_inc_xrp }; const same = cur.fee === c.fee && cur.res === c.res && cur.own === c.own; const seq = v.seq; const nf = (Math.floor(seq / 256) + 1) * 256;
  el.innerHTML = '<div class="row" style="margin-bottom:6px"><span class="st ' + (same ? 'ok' : 'am') + '">' + (same ? 'Network matches your vote' : 'Your vote differs') + '</span></div>Network now: <span class="mono">' + cur.fee + ' drops · ' + cur.res + ' / ' + cur.own + ' XRP</span><br>Your vote: <span class="mono">' + c.fee + ' drops · ' + c.res + ' / ' + c.own + ' XRP</span><br>Next flag ledger: <span class="mono">' + fmtN(nf) + '</span> (' + (nf - seq) + ' ledgers away)' + (S.mode === 'demo' ? '<div class="row" style="margin-top:8px"><button class="btn sm" id="demoFlag">Jump to flag ledger (demo)</button></div>' : '<div class="hint">The change only takes effect if enough validators vote the same way.</div>');
  const b = $('demoFlag'); if (b) b.onclick = () => { sim.pending = sim.pending || { base: c.fee, res: Math.round(c.res * 1e6), inc: Math.round(c.own * 1e6) }; while (sim.seq % 256 !== 0) sim.tick(); poll(); toast('Demo network adopted your vote at ledger ' + fmtN(sim.seq)); };
}
function applyVote() { const c = feeInputs(); S.vote = c; S.txq = { target: +$('qTarget').value || 256, mult: +$('qMult').value || 500, ledgers: +$('qLed').value || 20, minq: +$('qMin').value || 2000, acc: +$('qAcc').value || 10 }; save(); if (S.mode === 'demo') sim.pending = { base: c.fee, res: Math.round(c.res * 1e6), inc: Math.round(c.own * 1e6) }; renderFees(); renderCfg(); toast('Vote saved to the config. ' + (S.mode === 'demo' ? 'The demo node adopts it on the next flag ledger.' : 'Restart the node with the new file to cast it.')); }

/* ───────── amendments ───────── */
let amF = 'all';
async function loadFeatures() {
  try { const r = await rpc('feature'); const f = (r.result && r.result.features) || null; if (!f) throw new Error((r.result && (r.result.error_message || r.result.error)) || 'No feature list (admin port needed)');
    N.feats = Object.entries(f).map(([h, o]) => ({ hash: h, name: o.name || h.slice(0, 12), enabled: !!o.enabled, supported: o.supported !== false, vetoed: !!o.vetoed })).sort((a, b) => a.name.localeCompare(b.name)); $('amHint').textContent = '';
  } catch (e) { N.feats = []; $('amHint').textContent = e.message; } renderAmend();
}
function renderAmend() {
  const s = $('amSearch').value.toLowerCase(); const rows = N.feats.filter(f => (amF === 'all' || (amF === 'enabled' && f.enabled) || (amF === 'open' && !f.enabled) || (amF === 'vetoed' && f.vetoed)) && f.name.toLowerCase().includes(s));
  $('amBody').innerHTML = rows.map(f => '<tr><td><b>' + esc(f.name) + '</b></td><td><span class="st ' + (f.enabled ? 'ok' : f.vetoed ? 'bad' : 'mu') + '">' + (f.enabled ? 'enabled' : f.vetoed ? 'vetoed' : 'voting') + '</span></td><td>' + (f.supported ? 'yes' : '<span style="color:var(--am)">not by this build</span>') + '</td><td class="m" style="color:var(--dim)">' + f.hash.slice(0, 10) + '…</td><td style="text-align:right">' + (f.enabled ? '<span style="color:var(--dim)">locked in</span>' : '<button class="btn sm ' + (f.vetoed ? '' : 'bad') + '" data-h="' + f.hash + '">' + (f.vetoed ? 'Remove veto' : 'Veto') + '</button>') + '</td></tr>').join('') || '<tr><td colspan="5" style="color:var(--mu)">Nothing to show.</td></tr>';
  document.querySelectorAll('#amBody button[data-h]').forEach(b => b.onclick = async () => { const f = N.feats.find(x => x.hash === b.dataset.h); try { const r = await rpc('feature', [{ feature: f.hash, vetoed: !f.vetoed }]); if (r.result && r.result.status === 'error') throw new Error(r.result.error_message || r.result.error); toast((f.vetoed ? 'Veto removed: ' : 'Vetoed: ') + f.name); await loadFeatures(); } catch (e) { toast(e.message, 4000); } });
  S.vetoes = N.feats.filter(f => f.vetoed).map(f => f.name); save(); $('amCfg').textContent = S.vetoes.length ? '[veto_amendments]\n' + S.vetoes.join('\n') : '# No vetoes. Vetoed amendments will be listed here and in the config builder.'; renderCfg();
}

/* ───────── validators ───────── */
function renderVals() {
  const n = S.vals.length; $('vList').innerHTML = S.vals.map((v, i) => '<div class="vrow"><span>' + esc(v) + '</span><button data-i="' + i + '" aria-label="Remove">×</button></div>').join('') || '<div class="hint">No validators yet. Add keys, or pull the list from the connected node.</div>';
  document.querySelectorAll('#vList button').forEach(b => b.onclick = () => { S.vals.splice(+b.dataset.i, 1); save(); renderVals(); renderCfg(); });
  const qm = n ? Math.ceil(n * .8) : 0; $('vQuorum').textContent = n ? qm + ' of ' + n : '0 of 0'; $('vTol').textContent = n ? 'Up to ' + (n - qm) + ' can be offline and the network still validates.' : '';
  $('vHint').innerHTML = '<div class="row" style="margin-top:8px"><button class="btn sm" id="vPull">Pull from node</button></div>'; $('vPull').onclick = pullVals;
  const cv = $('vRing'), g = cv.getContext('2d'); g.clearRect(0, 0, 300, 300); const cx = 150, cy = 150, R = 118; const m = Math.max(n, 1);
  for (let i = 0; i < m; i++) { const a0 = -Math.PI / 2 + i / m * 2 * Math.PI + .03, a1 = -Math.PI / 2 + (i + 1) / m * 2 * Math.PI - .03; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.lineWidth = 22; g.lineCap = 'butt'; g.strokeStyle = !n ? '#233049' : i < qm ? '#5b9dff' : '#2e3d5e'; g.stroke(); }
  g.fillStyle = '#e3e9f6'; g.font = '500 46px "IBM Plex Mono",monospace'; g.textAlign = 'center'; g.fillText(n ? qm : 0, cx, cy + 10); g.font = '400 18px "IBM Plex Sans",sans-serif'; g.fillStyle = '#8795b3'; g.fillText('needed', cx, cy + 40);
  $('vSites').value = S.sites.join('\n'); $('vPub').value = S.pubs.join('\n'); renderVTxt(); renderFail();
}
function renderVTxt() { const r = onyxRun('say xrpl.validators_txt(' + lit(S.vals) + ', ' + lit({ sites: S.sites, list_keys: S.pubs }) + ')'); $('vTxt').textContent = r.err ? 'ONYX error: ' + r.err : r.out.replace(/\n$/, ''); }
function renderFail() { const n = S.vals.length; if (!n) { $('voteSim').innerHTML = ''; return; } const qm = Math.ceil(n * .8);
  $('voteSim').innerHTML = '<h2 style="margin-top:6px">Failure test</h2><label class="f"><span>Validators offline <em id="offN">0</em></span><input type="range" id="offR" min="0" max="' + n + '" value="0" aria-label="Validators offline"></label><div id="offRes"></div>';
  const upd = () => { const off = +$('offR').value, up = n - off; $('offN').textContent = off + ' of ' + n; $('offRes').innerHTML = up >= qm ? '<span class="st ok">Network keeps validating</span> <span class="hint">' + up + ' online, needs ' + qm + '</span>' : '<span class="st bad">Network halts</span> <span class="hint">' + up + ' online, needs ' + qm + '. It stops rather than risk a fork.</span>'; }; $('offR').oninput = upd; upd(); }
async function pullVals() { try { const r = await rpc('validators'); const k = r.result && r.result.trusted_validator_keys; if (!k) throw new Error((r.result && (r.result.error_message || r.result.error)) || 'No list returned (admin port needed)'); S.vals = k.slice(); save(); renderVals(); renderCfg(); toast('Loaded ' + k.length + ' trusted validators'); } catch (e) { toast(e.message, 4000); } }

/* ───────── config ───────── */
const FIELDS = [['Network', [['peer_port', 'Peer port', 'number'], ['rpc_port', 'JSON-RPC port', 'number'], ['ws_port', 'WebSocket port', 'number'], ['rpc_ip', 'RPC bind address', 'text'], ['admin', 'Admin allowed from', 'text'], ['network_id', 'Network id (0 = default)', 'number']]],
  ['Storage', [['node_size', 'Node size', 'select', ['tiny', 'small', 'medium', 'large', 'huge']], ['online_delete', 'Online delete (ledgers, 0 = keep all)', 'number'], ['ledger_history', 'Ledger history', 'text'], ['fetch_depth', 'Fetch depth', 'text'], ['node_db_path', 'Node DB path', 'text'], ['database_path', 'Database path', 'text'], ['debug_logfile', 'Debug log file', 'text']]],
  ['Peers', [['ips', 'Peers to connect to (one per line: host port)', 'area'], ['ips_fixed', 'Fixed peers (one per line)', 'area']]]];
const CFG_PRESETS = { 'Stock node': {}, 'Standalone dev': { network_id: 1234, online_delete: 0, node_size: 'tiny', ips: '', ips_fixed: '' }, 'Private network node': { network_id: 1234, ips_fixed: '10.0.0.2 51235\n10.0.0.3 51235', node_size: 'medium' } };
function renderCfgForm() {
  $('cfgForm').innerHTML = FIELDS.map(([t, fs]) => '<h2' + (t === 'Network' ? '' : ' style="margin-top:18px"') + '>' + t + '</h2>' + fs.map(([k, l, ty, o]) => '<label class="f"><span>' + l + '</span>' + (ty === 'select' ? '<select id="c_' + k + '">' + o.map(x => '<option>' + x + '</option>').join('') + '</select>' : ty === 'area' ? '<textarea id="c_' + k + '" rows="2" spellcheck="false"></textarea>' : '<input id="c_' + k + '" type="' + ty + '">') + '</label>').join('')).join('') + '<h2 style="margin-top:18px">Safety</h2><label class="f row sb"><span style="margin:0">Verify TLS certificates (ssl_verify)</span><span class="sw"><input type="checkbox" id="c_ssl_verify"><i></i></span></label><div class="hint">A validator token is a secret, so this page never asks for it. Paste your <span class="mono">[validator_token]</span> into the saved file yourself.</div>';
  FIELDS.forEach(([, fs]) => fs.forEach(([k]) => { const e = $('c_' + k); e.value = S.cfg[k] ?? ''; e.oninput = () => { S.cfg[k] = e.type === 'number' ? +e.value : e.value; save(); renderCfg(); }; }));
  const c = $('c_ssl_verify'); c.checked = !!S.cfg.ssl_verify; c.onchange = () => { S.cfg.ssl_verify = c.checked ? 1 : 0; save(); renderCfg(); };
}
function cfgSrc() {
  const c = S.cfg, v = S.vote, o = { peer_port: c.peer_port, rpc_port: c.rpc_port, ws_port: c.ws_port, rpc_ip: c.rpc_ip, admin: c.admin, node_size: c.node_size, online_delete: c.online_delete, ledger_history: String(c.ledger_history), fetch_depth: String(c.fetch_depth), node_db_path: c.node_db_path, database_path: c.database_path, debug_logfile: c.debug_logfile, ips: lines(c.ips), ips_fixed: lines(c.ips_fixed), ssl_verify: c.ssl_verify ? 1 : 0, veto_amendments: S.vetoes || [],
    voting: { reference_fee: v.fee, account_reserve: Math.round(v.res * 1e6), owner_reserve: Math.round(v.own * 1e6) } };
  if (c.network_id) o.network_id = c.network_id; return o;
}
function txqText() { const t = S.txq; return '\n[transaction_queue]\nledgers_in_queue = ' + t.ledgers + '\nminimum_queue_size = ' + t.minq + '\nretry_sequence_percent = 25\nminimum_escalation_multiplier = ' + t.mult + '\ntarget_txn_in_ledger = ' + t.target + '\nnormal_consensus_increase_percent = 20\nslow_consensus_decrease_percent = 50\nmaximum_txn_per_account = ' + t.acc + '\n'; }
let CFG_TEXT = '';
function renderCfg() {
  const r = onyxRun('say xrpl.cfg(' + lit(cfgSrc()) + ')'); if (r.err) { $('cfgOut').textContent = 'ONYX error: ' + r.err; return; }
  CFG_TEXT = r.out.replace(/\n+$/, '\n') + txqText(); $('cfgOut').textContent = CFG_TEXT;
  const a = CFG_TEXT.split('\n').filter(l => /^\[/.test(l)).length; $('cfgHint').textContent = a + ' sections. Values for fees and reserves are in drops.';
  if ($('p-onyx').classList.contains('on')) genOnyx(); else ONYX_STALE = true;
}
let ONYX_STALE = true;

/* ───────── console ───────── */
const CHIPS = [['server_info', {}], ['fee', {}], ['ledger_current', {}], ['feature', {}], ['peers', {}], ['validators', {}], ['server_state', {}], ['ledger_accept', {}], ['can_delete', {}], ['log_level', {}], ['ping', {}], ['account_info', { account: 'rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh', ledger_index: 'current' }]];
function renderHist() { $('rpcHist').innerHTML = S.hist.slice(0, 12).map((h, i) => '<div class="vrow"><span>' + esc(h) + '</span><button data-i="' + i + '" aria-label="Use">↺</button></div>').join('') || '<div class="hint">Nothing sent yet.</div>'; document.querySelectorAll('#rpcHist button').forEach(b => b.onclick = () => { $('rpcIn').value = S.hist[+b.dataset.i]; }); }
async function sendRpc() {
  let req; try { req = JSON.parse($('rpcIn').value); } catch (e) { $('rpcOut').textContent = 'Request is not valid JSON: ' + e.message; return; }
  if (!req.method) { $('rpcOut').textContent = 'The request needs a "method".'; return; }
  const txt = JSON.stringify(req); S.hist = [txt].concat(S.hist.filter(x => x !== txt)).slice(0, 20); save(); renderHist();
  if (/\b(sign|submit|wallet_propose|sign_for|submit_multisigned)\b/.test(req.method)) { $('rpcOut').textContent = 'This panel does not sign or submit transactions, so no secret key ever passes through it.'; return; }
  try { const r = await rpc(req.method, req.params || [{}]); $('rpcOut').textContent = JSON.stringify(r, null, 2); $('rpcMs').textContent = rpc.ms + ' ms'; } catch (e) { $('rpcOut').textContent = e.message; $('rpcMs').textContent = ''; }
}
function confirm2(title, text, label, fn) { $('mT').textContent = title; $('mP').textContent = text; $('mYes').textContent = label; $('modal').classList.add('on'); $('mNo').onclick = () => $('modal').classList.remove('on'); $('mYes').onclick = () => { $('modal').classList.remove('on'); fn(); }; }

/* ───────── ONYX script page ───────── */
function genOnyx() {
  ONYX_STALE = false; const v = S.vote, c = S.cfg;
  $('oSrc').value = '// Ledger Control settings as an ONYX program.\n// Run here to produce the files. On the command line, xrpl.rpc can also talk to your node.\n\nlet cfg = xrpl.cfg(' + lit(cfgSrc()) + ')\nemit("rippled.cfg", cfg)\n\nlet vl = xrpl.validators_txt(' + lit(S.vals) + ', ' + lit({ sites: S.sites, list_keys: S.pubs }) + ')\nemit("validators.txt", vl)\n\nlet fee = ' + v.fee + '\nsay "A transaction costs", xrpl.fmt(fee), "and an account holds", xrpl.fmt(' + Math.round(v.res * 1e6) + '), "in reserve"\nsay "Quorum:", xrpl.quorum(' + Math.max(S.vals.length, 1) + '), "of", ' + Math.max(S.vals.length, 1) + '\nfor n in [100, 256, 400, 800] {\n  say n, "tx in the open ledger ->", xrpl.open_ledger_fee(n, {target: ' + S.txq.target + ', multiplier: ' + S.txq.mult + ', base_fee: fee}), "drops"\n}\n\n// Needs the command line (node bin/onyx.js run file.onyx):\n// let live = xrpl.rpc("' + (S.url || 'http://127.0.0.1:5005') + '", "fee", {})\n// say live\n';
}
let oFiles = [];
function runOnyx() { const r = onyxRun($('oSrc').value); oFiles = r.files; $('oOut').textContent = (r.out || '') + (r.err ? '\n' + r.err : '') || '(no output)'; $('oFiles').innerHTML = r.files.map((f, i) => '<div class="vrow"><span>' + esc(f.name) + '</span><button data-i="' + i + '" aria-label="Show">▸</button></div>').join('') || '<div class="hint">No files yet.</div>'; document.querySelectorAll('#oFiles button').forEach(b => b.onclick = () => { const f = oFiles[+b.dataset.i]; const e = $('oFile'); e.style.display = 'block'; e.textContent = f.content; }); }

/* ───────── save to Mac ───────── */
async function saveFile(name, text) {
  if (!deskOK || !(await fullAccess(true))) { try { await navigator.clipboard.writeText(text); toast('Saving needs the Mac app. Copied to the clipboard instead.', 4000); } catch (e) { toast('Saving needs the Mac app. Use Copy.', 4000); } return; }
  try { const dir = '~/ONYX/rippled'; await desk.fs.mkdir(dir, { recursive: true }); const dot = name.lastIndexOf('.'), base = name.slice(0, dot), ext = name.slice(dot); let n = name, i = 2; while (await desk.fs.exists(dir + '/' + n)) n = base + '-' + i++ + ext; await desk.fs.writeFile(dir + '/' + n, text, 'utf8'); toast('Saved ' + dir + '/' + n + '. Earlier files were left alone.', 5000); } catch (e) { toast('Could not save: ' + e.message, 5000); }
}
const copy = async (t, m) => { try { await navigator.clipboard.writeText(t); toast(m || 'Copied'); } catch (e) { toast('Copy was blocked here. Select the text and copy it by hand.', 4000); } };

/* ───────── wiring ───────── */
function show(p) { document.querySelectorAll('.page').forEach(x => x.classList.toggle('on', x.id === 'p-' + p)); document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.p === p)); $('main').scrollTop = 0; location.hash = p === 'overview' ? '' : p;
  if (p === 'overview') { renderOverview(); loadPeers(); } if (p === 'fees') renderFees(); if (p === 'amend') loadFeatures(); if (p === 'vals') renderVals(); if (p === 'cfg') renderCfg(); if (p === 'cons') renderHist(); if (p === 'onyx') { if (ONYX_STALE || !$('oSrc').value) genOnyx(); } }
function setMode(m) {
  S.mode = m; save(); document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); $('demoBanner').style.display = m === 'demo' ? '' : 'none';
  $('navNote').textContent = m === 'demo' ? 'Demo mode runs a simulated node. Nothing leaves this page.' : 'Live mode sends JSON-RPC to ' + S.url + '. Admin commands need an admin port.';
  N.info = null; N.sizeHist = m === 'demo' ? sim.hist.slice() : []; N.loadHist = []; S.connected = false;
  if (m === 'demo') { setConn('', 'starting…'); poll(); } else { setConn('', 'not connected'); renderOverview(); openConn(); }
}
function openConn() { $('cUrl').value = S.url; $('cMsg').textContent = ''; $('cSaved').innerHTML = S.saved.map(u => '<span class="chip" data-u="' + esc(u) + '">' + esc(u) + '</span>').join(''); document.querySelectorAll('#cSaved .chip').forEach(c => c.onclick = () => { $('cUrl').value = c.dataset.u; }); $('connModal').classList.add('on'); }
async function connect() {
  const u = $('cUrl').value.trim(); if (!/^https?:\/\//.test(u)) { $('cMsg').textContent = 'Enter a full address that starts with http:// or https://'; return; }
  S.url = u; $('cMsg').textContent = 'Connecting…'; S.connected = true;
  try { const r = await rpc('server_info'); if (!(r.result && r.result.info)) throw new Error((r.result && (r.result.error_message || r.result.error)) || 'The node answered, but not with server_info.'); S.saved = [u].concat(S.saved.filter(x => x !== u)).slice(0, 6); save(); $('connModal').classList.remove('on'); toast('Connected to ' + u); poll(); show('overview'); }
  catch (e) { S.connected = false; $('cMsg').textContent = e.message; setConn('bad', 'unreachable'); }
}
async function boot() {
  try { desk = await window.claude.use('desktop'); deskOK = !!desk; } catch (e) { desk = null; deskOK = false; }
  document.querySelectorAll('#nav button').forEach(b => b.onclick = () => show(b.dataset.p));
  document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => setMode(b.dataset.m));
  $('cNo').onclick = () => { $('connModal').classList.remove('on'); if (!S.connected) setMode('demo'); }; $('cGo').onclick = connect; $('cUrl').onkeydown = e => { if (e.key === 'Enter') connect(); };
  $('connPill').style.cursor = 'pointer'; $('connPill').onclick = () => { if (S.mode === 'live') openConn(); };
  // fees
  $('presets').innerHTML = PRESETS.map((p, i) => '<span class="chip" data-i="' + i + '">' + p[0] + '</span>').join(''); document.querySelectorAll('#presets .chip').forEach(c => c.onclick = () => { const p = PRESETS[+c.dataset.i]; $('vFee').value = p[1]; $('vRes').value = p[2]; $('vOwn').value = p[3]; $('vFeeR').value = Math.min(1000, p[1]); S.vote = feeInputs(); renderFees(); });
  ['vFee', 'vRes', 'vOwn', 'qTarget', 'qMult', 'qLed', 'qMin', 'qAcc'].forEach(id => $(id).oninput = () => { const t = { target: +$('qTarget').value || 1, mult: +$('qMult').value || 1 }; S.txq = Object.assign(S.txq, { target: t.target, mult: t.mult, ledgers: +$('qLed').value || 1, minq: +$('qMin').value || 1, acc: +$('qAcc').value || 1 }); if (id[0] === 'v') { S.vote = feeInputs(); $('vFeeR').value = Math.min(1000, S.vote.fee); } save(); const keep = document.activeElement; const vals = ['vFee', 'vRes', 'vOwn'].map(i => $(i).value); renderFees(); ['vFee', 'vRes', 'vOwn'].forEach((i, k) => { if (document.getElementById(i) !== keep) return; $(i).value = vals[k]; }); if (keep && keep.id) keep.focus(); });
  $('vFeeR').oninput = () => { $('vFee').value = $('vFeeR').value; $('vFee').oninput(); };
  $('btnApplyFees').onclick = applyVote; $('btnResetFees').onclick = () => { const v = N.info && N.info.validated_ledger; if (!v) { toast('Connect first to read the network values.'); return; } S.vote = { fee: Math.round(v.base_fee_xrp * 1e6), res: v.reserve_base_xrp, own: v.reserve_inc_xrp }; save(); renderFees(); renderCfg(); };
  // amendments
  document.querySelectorAll('#amFilter .chip').forEach(c => c.onclick = () => { amF = c.dataset.f; document.querySelectorAll('#amFilter .chip').forEach(x => x.classList.toggle('on', x === c)); renderAmend(); }); $('amSearch').oninput = renderAmend;
  // validators
  $('vAdd').onclick = () => { const k = $('vIn').value.trim(); if (!/^n[1-9A-HJ-NP-Za-km-z]{20,60}$/.test(k)) { toast('A validator key starts with n and is base58 text.'); return; } if (!S.vals.includes(k)) S.vals.push(k); $('vIn').value = ''; save(); renderVals(); renderCfg(); };
  $('vSites').oninput = () => { S.sites = lines($('vSites').value); save(); renderVTxt(); }; $('vPub').oninput = () => { S.pubs = lines($('vPub').value); save(); renderVTxt(); };
  $('vCopy').onclick = () => copy($('vTxt').textContent); $('vSave').onclick = () => saveFile('validators.txt', $('vTxt').textContent + '\n');
  // config
  renderCfgForm(); $('cfgPresets').innerHTML = Object.keys(CFG_PRESETS).map(k => '<span class="chip" data-k="' + k + '">' + k + '</span>').join(''); document.querySelectorAll('#cfgPresets .chip').forEach(c => c.onclick = () => { S.cfg = Object.assign({}, DEF.cfg, CFG_PRESETS[c.dataset.k]); save(); renderCfgForm(); renderCfg(); toast('Loaded preset: ' + c.dataset.k); });
  $('cfgCopy').onclick = () => copy(CFG_TEXT); $('cfgSave').onclick = () => saveFile('rippled.cfg', CFG_TEXT);
  // console
  $('rpcChips').innerHTML = CHIPS.map((c, i) => '<span class="chip" data-i="' + i + '">' + c[0] + '</span>').join(''); document.querySelectorAll('#rpcChips .chip').forEach(c => c.onclick = () => { const h = CHIPS[+c.dataset.i]; $('rpcIn').value = JSON.stringify({ method: h[0], params: [h[1]] }, null, 2); });
  $('rpcSend').onclick = sendRpc; $('rpcCopy').onclick = () => copy($('rpcOut').textContent);
  $('dzAccept').onclick = async () => { try { const r = await rpc('ledger_accept'); $('rpcOut').textContent = JSON.stringify(r, null, 2); toast(r.result && r.result.status === 'error' ? (r.result.error_message || r.result.error) : 'Ledger closed'); poll(); } catch (e) { toast(e.message, 4000); } };
  $('dzStop').onclick = () => confirm2('Stop this node?', (S.mode === 'demo' ? 'The demo node will halt until you press Reset demo.' : 'rippled at ' + S.url + ' will shut down. You will need shell access to start it again.'), 'Stop the node', async () => { try { const r = await rpc('stop'); $('rpcOut').textContent = JSON.stringify(r, null, 2); toast('Stop sent'); poll(); } catch (e) { toast(e.message, 4000); } });
  // onyx
  $('oGen').onclick = genOnyx; $('oCopy').onclick = () => copy($('oSrc').value); $('oRun').onclick = runOnyx;
  // header reset for demo
  const rb = document.createElement('button'); rb.className = 'btn sm'; rb.textContent = 'Reset demo'; rb.onclick = () => { sim.stopped = false; sim.seq = 91250100; sim.base = 10; sim.res = 10000000; sim.inc = 2000000; sim.pending = null; sim.feats.forEach(f => { f.vetoed = false; }); N.sizeHist = []; poll(); toast('Demo node reset'); }; $('modeSeg').after(rb);
  // install button
  if (desk && desk.install) { try { const st = await desk.install.state(); const b = document.createElement('button'); b.className = 'btn sm pri'; if (st === 'available') { b.textContent = 'Install as Mac app'; b.onclick = async () => { const r = await desk.install.request(); if (r === 'installed') toast('Installing Ledger Control…'); }; rb.after(b); } else if (st === 'installed' && desk.install.open) { b.textContent = 'Open the Mac app'; b.onclick = () => desk.install.open(); rb.after(b); } } catch (e) { /* not offered here */ } }
  if (!deskOK) { const n = $('navNote'); n.innerHTML += '<br><br>Browser mode: live requests need CORS on the node. Install the Mac app for direct access.'; }
  // demo ticker
  for (let i = 0; i < 40; i++) sim.tick(); N.sizeHist = sim.hist.slice();
  setInterval(() => { if (S.mode === 'demo') sim.tick(); }, 3500); setInterval(() => { if (document.visibilityState !== 'hidden') { poll(); if ($('p-overview').classList.contains('on')) loadPeers(); } }, 3000);
  addEventListener('resize', () => { renderOverview(); if ($('p-fees').classList.contains('on')) drawCurve(); });
  renderCfg(); setMode(S.mode === 'live' && S.connected ? 'live' : (S.mode === 'live' ? 'live' : 'demo'));
  const h = location.hash.slice(1); if (h && $('p-' + h)) show(h); else loadPeers();
  window.__ctl = { S, sim, N, show, onyxRun, rpc };
}
boot();
