#!/usr/bin/env node
// ONYX command line: run, test, check, ast, svg, repl
const fs = require('fs'), path = require('path'), readline = require('readline');
const Onyx = require('../src/onyx.js');
const [, , cmd, file, ...rest] = process.argv;
const help = `ONYX ${Onyx.version} — the AIX language

  onyx run <file.onyx>        run a program (also: onyx <file.onyx>)
  onyx test <file.onyx>       run the test "..." { } blocks in a file
  onyx check <file.onyx>      find syntax errors without running
  onyx ast <file.onyx>        print the syntax tree as JSON
  onyx svg <file.onyx> <out> [--t secs]  run and save the canvas drawing as an SVG (animations: one frame at t seconds)
  onyx repl                   interactive prompt
  onyx --version | --help

Files created with emit("name", text) are written to ./onyx-out/`;
function load(f) { try { return fs.readFileSync(f, 'utf8'); } catch (e) { console.error(`onyx: can't read "${f}"`); process.exit(2); } }
function writeFiles(I) { if (!I.files.length) return; fs.mkdirSync('onyx-out', { recursive: true }); for (const f of I.files) { const p = path.join('onyx-out', path.basename(f.name)); fs.writeFileSync(p, f.content); console.error(`wrote ${p}`); } }
function run(f, opts = {}) {
  const src = load(f); const I = new Onyx.Interp();
  try { I.run(src); writeFiles(I); if (opts.svg) { if (I.anim) { const ti = process.argv.indexOf('--t'), t = ti > 0 ? +process.argv[ti + 1] || 0 : 1; I.canvas.frame(); I.begin(5000); I.callValue(I.anim, [t], null, null); } fs.writeFileSync(opts.svg, I.canvas.toSVG()); console.error(`wrote ${opts.svg}`); } return I; }
  catch (e) { if (e instanceof Onyx.OnyxError) { console.error(Onyx.formatError(e, src)); process.exit(1); } throw e; }
}
if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') console.log(help);
else if (cmd === '--version' || cmd === '-v') console.log(Onyx.version);
else if (cmd === 'run') run(file);
else if (cmd === 'svg') run(file, { svg: rest[0] || 'onyx.svg' });
else if (cmd === 'check') { const src = load(file); try { Onyx.parse(src); console.log('ok — no syntax errors'); } catch (e) { console.error(Onyx.formatError(e, src)); process.exit(1); } }
else if (cmd === 'ast') { const src = load(file); try { console.log(JSON.stringify(Onyx.parse(src), (k, v) => (k === 'decls' || k === 'hasDefer') ? undefined : v, 2)); } catch (e) { console.error(Onyx.formatError(e, src)); process.exit(1); } }
else if (cmd === 'test') {
  const src = load(file); const I = new Onyx.Interp({ print() { } });
  try { I.run(src, { autoMain: false }); } catch (e) { if (e instanceof Onyx.OnyxError) { console.error(Onyx.formatError(e, src)); process.exit(1); } throw e; }
  const res = I.runTests(); let bad = 0;
  for (const r of res) { console.log(`${r.ok ? '  ok ' : 'FAIL '} ${r.name}${r.ok ? '' : '\n       ' + r.error + (r.line ? ` (line ${r.line})` : '')}`); if (!r.ok) bad++; }
  console.log(`\n${res.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
}
else if (cmd === 'repl') {
  const I = new Onyx.Interp(); const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'onyx> ' });
  console.log(`ONYX ${Onyx.version} — type code, or .exit`); rl.prompt(); let buf = '';
  rl.on('line', line => {
    if (line.trim() === '.exit') return rl.close(); buf += line + '\n';
    const open = (buf.match(/[{(\[]/g) || []).length - (buf.match(/[})\]]/g) || []).length; if (open > 0) { rl.setPrompt('  ... '); return rl.prompt(); }
    try { const v = I.run(buf, { autoMain: false }); if (v !== undefined) console.log(I.show(v, false)); } catch (e) { console.log(e instanceof Onyx.OnyxError ? Onyx.formatError(e, buf) : e); }
    buf = ''; rl.setPrompt('onyx> '); rl.prompt();
  }).on('close', () => process.exit(0));
}
else if (fs.existsSync(cmd)) run(cmd);
else { console.error(`onyx: unknown command "${cmd}"\n`); console.log(help); process.exit(2); }
