/* ONYX language v1.0 — the AIX language. Rust-shaped, human-friendly.
   Lexer + parser + interpreter + stdlib + canvas. Works in Node and the browser. */
(function (root) {
'use strict';

// ───────────────────────── errors ─────────────────────────
class OnyxError extends Error {
  constructor(msg, line, col, hint) { super(msg); this.name = 'OnyxError'; this.line = line || 0; this.col = col || 0; this.hint = hint || ''; }
}
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let pp = null, prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
    }
    pp = prev; prev = cur;
  }
  return prev[n];
}
function didYouMean(name, list) {
  let best = null, bd = 1e9;
  for (const c of list) { if (c === name) continue; const d = lev(name.toLowerCase(), c.toLowerCase()); if (d < bd) { bd = d; best = c; } }
  return best !== null && bd <= Math.max(1, Math.ceil(name.length / 3)) ? best : null;
}
function formatError(err, src) {
  const lines = (src || '').split('\n'); let out = `error: ${err.message}`;
  if (err.line) {
    const L = lines[err.line - 1] ?? '', pad = ' '.repeat(String(err.line).length);
    out += `\n ${pad}--> line ${err.line}${err.col ? ':' + err.col : ''}\n ${pad} |\n ${err.line} | ${L}`;
    if (err.col) out += `\n ${pad} | ${' '.repeat(Math.max(0, err.col - 1))}^`;
  }
  if (err.hint) out += `\n help: ${err.hint}`;
  return out;
}

// ───────────────────────── lexer ─────────────────────────
const KW = new Set(['fn', 'let', 'var', 'const', 'if', 'else', 'while', 'loop', 'for', 'in', 'match', 'return', 'break', 'continue', 'struct', 'enum', 'impl', 'trait', 'true', 'false', 'and', 'or', 'not', 'import', 'use', 'defer', 'as', 'is', 'pub']);
const MACROS = new Set(['println', 'print', 'eprintln', 'eprint', 'format', 'vec', 'assert', 'assert_eq', 'assert_ne', 'panic', 'dbg', 'todo', 'unreachable']);
const OPS2 = ['|>', '==', '!=', '<=', '>=', '&&', '||', '??', '->', '=>', '::', '..', '**', '+=', '-=', '*=', '/=', '%='];
const isDigit = c => c >= '0' && c <= '9';
const isIdS = c => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c > '\x7f';
const isIdC = c => isIdS(c) || isDigit(c);
const SPEC = /^(#\?|([<>^])?(0)?(\d+)?(,)?(\.\d+)?([xXbeo%?])?)$/;

function splitSpec(inner) {
  let depth = 0, idx = -1;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === '"' || c === "'") { const q = c; i++; while (i < inner.length && inner[i] !== q) { if (inner[i] === '\\') i++; i++; } continue; }
    if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--;
    else if (c === ':' && depth === 0 && inner[i + 1] !== ':' && inner[i - 1] !== ':') idx = i;
  }
  if (idx >= 0) { const spec = inner.slice(idx + 1); if (spec !== '' && SPEC.test(spec)) return [inner.slice(0, idx), spec]; }
  return [inner, null];
}

function lex(src, line0 = 1) {
  const T = [], n = src.length, stack = []; let i = 0, line = line0, ls = 0;
  const add = (t, v, s, extra) => { const k = { t, v, line, col: s - ls + 1 }; if (extra) Object.assign(k, extra); T.push(k); return k; };
  const prevTok = () => T[T.length - 1];
  function readStr(q, interp) {
    const s = i, sl = line, sc = i - ls + 1; i++; const parts = []; let cur = '';
    for (;;) {
      if (i >= n) throw new OnyxError('this string is never closed', sl, sc, 'add a closing quote');
      const ch = src[i];
      if (ch === q) { i++; break; }
      if (ch === '\\') {
        const e = src[i + 1]; i += 2;
        if (e === 'n') cur += '\n'; else if (e === 't') cur += '\t'; else if (e === 'r') cur += '\r'; else if (e === '0') cur += '\0';
        else if (e === 'u' && src[i] === '{') { const j = src.indexOf('}', i); cur += String.fromCodePoint(parseInt(src.slice(i + 1, j), 16)); i = j + 1; }
        else cur += e; continue;
      }
      if (interp && ch === '{' && /[A-Za-z_0-9(\[\-!:}"']/.test(src[i + 1] || ' ')) {
        let depth = 1, j = i + 1;
        while (j < n && depth > 0) {
          const d = src[j];
          if (d === '{') depth++; else if (d === '}') depth--;
          else if (d === '"') { j++; while (j < n && src[j] !== '"') { if (src[j] === '\\') j++; j++; } }
          if (depth > 0) j++;
        }
        if (depth !== 0) throw new OnyxError('this { inside a string is never closed', line, i - ls + 1, 'write \\{ for a literal brace, or use a single-quoted string \'...\'');
        const [e, spec] = splitSpec(src.slice(i + 1, j));
        if (cur) parts.push(cur); cur = ''; parts.push({ src: e, spec, line }); i = j + 1; continue;
      }
      if (ch === '\n') { line++; ls = i + 1; }
      cur += ch; i++;
    }
    if (cur || !parts.length) parts.push(cur);
    add('str', null, s, { parts, line: sl, col: sc });
  }
  while (i < n) {
    const c = src[i];
    if (c === '\n') { if (!(stack.length && stack[stack.length - 1] !== '{')) add('nl', '\n', i); i++; line++; ls = i; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === ';') { add('nl', ';', i); i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const sl = line, sc = i - ls + 1; i += 2; let d = 1;
      while (i < n && d > 0) { if (src[i] === '/' && src[i + 1] === '*') { d++; i += 2; } else if (src[i] === '*' && src[i + 1] === '/') { d--; i += 2; } else { if (src[i] === '\n') { line++; ls = i + 1; } i++; } }
      if (d > 0) throw new OnyxError('this /* comment is never closed', sl, sc); continue;
    }
    if (c === '#' && src[i + 1] === '!' && i === 0) { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '#' && src[i + 1] === '[') { let d = 0; while (i < n) { if (src[i] === '[') d++; else if (src[i] === ']') { d--; if (d === 0) { i++; break; } } i++; } continue; } // #[derive(..)] ignored
    if (isDigit(c)) {
      const s = i; const afterDot = prevTok() && prevTok().t === 'op' && prevTok().v === '.';
      let v;
      if (c === '0' && /[xX]/.test(src[i + 1] || '')) { i += 2; while (/[0-9a-fA-F_]/.test(src[i] || '')) i++; v = parseInt(src.slice(s + 2, i).replace(/_/g, ''), 16); }
      else if (c === '0' && /[bB]/.test(src[i + 1] || '')) { i += 2; while (/[01_]/.test(src[i] || '')) i++; v = parseInt(src.slice(s + 2, i).replace(/_/g, ''), 2); }
      else {
        while (isDigit(src[i] || '') || src[i] === '_') i++;
        if (!afterDot) {
          if (src[i] === '.' && isDigit(src[i + 1] || '')) { i++; while (isDigit(src[i] || '') || src[i] === '_') i++; }
          if ((src[i] === 'e' || src[i] === 'E') && (isDigit(src[i + 1] || '') || ((src[i + 1] === '-' || src[i + 1] === '+') && isDigit(src[i + 2] || '')))) { i += 2; while (isDigit(src[i] || '')) i++; }
        }
        v = Number(src.slice(s, i).replace(/_/g, ''));
      }
      add('num', v, s); continue;
    }
    if ((c === '"' && src[i + 1] === '"' && src[i + 2] === '"') || (c === 'r' && src[i + 1] === '"' && src[i + 2] === '"' && src[i + 3] === '"')) { // """text block""": raw, spans lines, may hold quotes and { }
      const s = i, sl = line, sc = i - ls + 1; i += c === 'r' ? 4 : 3; const b = i;
      while (i < n && !(src[i] === '"' && src[i + 1] === '"' && src[i + 2] === '"')) { if (src[i] === '\n') { line++; ls = i + 1; } i++; }
      if (i >= n) throw new OnyxError('this """ text block is never closed', sl, sc, 'end it with three quotes: """');
      let txt = src.slice(b, i); i += 3; if (txt[0] === '\n') txt = txt.slice(1);
      add('str', null, s, { parts: [txt], line: sl, col: sc }); continue;
    }
    if (c === 'r' && src[i + 1] === '"') { // raw string
      const s = i, sl = line, sc = i - ls + 1; i += 2; const b = i;
      while (i < n && src[i] !== '"') { if (src[i] === '\n') { line++; ls = i + 1; } i++; }
      if (i >= n) throw new OnyxError('this raw string is never closed', sl, sc);
      add('str', null, s, { parts: [src.slice(b, i)], line: sl, col: sc }); i++; continue;
    }
    if (isIdS(c)) {
      const s = i; while (i < n && isIdC(src[i])) i++;
      const w = src.slice(s, i);
      if (MACROS.has(w) && src[i] === '!' && (src[i + 1] === '(' || src[i + 1] === '[')) { i++; add('id', w, s, { macro: true }); continue; }
      add(KW.has(w) ? 'kw' : 'id', w, s); continue;
    }
    if (c === '"') { readStr('"', true); continue; }
    if (c === "'") { readStr("'", false); continue; }
    const s = i; let op = null;
    if (src.startsWith('..=', i)) op = '..=';
    else { const two = src.substr(i, 2); if (OPS2.includes(two)) op = two; }
    if (!op) { if ('+-*/%=<>!?.,:(){}[]|&@'.includes(c)) op = c; else { const L = src.slice(ls, src.indexOf('\n', ls) < 0 ? n : src.indexOf('\n', ls)); throw new OnyxError(`I don't understand the character \`${c}\``, line, i - ls + 1, /<\/?[a-zA-Z][^>]*>/.test(L) ? 'this line looks like HTML. A " inside HTML ends a normal "…" string early. Put the page in a text block instead: emit("index.html", """<html>…</html>""")' : /[\u2018\u2019\u201c\u201d]/.test(c) ? 'that is a curly quote; use a straight quote "' : undefined); } }
    i += op.length;
    if (op === '(' || op === '[' || op === '{') stack.push(op); else if (op === ')' || op === ']' || op === '}') stack.pop();
    add('op', op, s);
  }
  add('eof', null, i);
  // join continuation lines
  const contPrev = new Set(['+', '-', '*', '/', '%', '**', '==', '!=', '<=', '>=', '&&', '||', '??', '|>', '=', '+=', '-=', '*=', '/=', '%=', '->', '=>', ',', '.', '(', '[', '{', ':', '::', '|']);
  const contNext = new Set(['.', '|>', '&&', '??']);
  const out = [];
  for (let k = 0; k < T.length; k++) {
    const t = T[k];
    if (t.t !== 'nl') { out.push(t); continue; }
    const p = out[out.length - 1]; if (!p || p.t === 'nl') continue;
    if ((p.t === 'op' && contPrev.has(p.v)) || (p.t === 'kw' && ['and', 'or', 'not', 'in'].includes(p.v))) continue;
    let q = k + 1; while (T[q].t === 'nl') q++;
    const nx = T[q];
    if ((nx.t === 'op' && contNext.has(nx.v)) || (nx.t === 'kw' && ['and', 'or', 'else'].includes(nx.v))) continue;
    out.push(t);
  }
  return out;
}

// ───────────────────────── parser ─────────────────────────
const PREC = { '|>': 1, '??': 2, '||': 2, 'or': 2, '&&': 3, 'and': 3, '==': 4, '!=': 4, '<': 4, '>': 4, '<=': 4, '>=': 4, 'in': 4, 'is': 4, '..': 5, '..=': 5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7, '**': 8, 'as': 9 };
const CONV_TYPES = new Set(['int', 'float', 'num', 'str', 'bool', 'list', 'map', 'string', 'integer', 'number', 'decimal', 'text', 'boolean', 'hex', 'bin', 'binary', 'octal', 'json', 'roman', 'chars', 'words']);
const DECL = new Set(['Fn', 'Struct', 'Enum', 'Trait', 'Impl', 'Test']);
const isUpper = c => c >= 'A' && c <= 'Z';
const desc = t => t.t === 'nl' ? 'the end of the line' : t.t === 'eof' ? 'the end of the file' : t.t === 'str' ? 'a string' : t.t === 'num' ? `the number ${t.v}` : `\`${t.v}\``;

class Parser {
  constructor(toks) { this.t = toks; this.p = 0; this.ns = false; }
  get cur() { return this.t[this.p]; }
  peek(o = 1) { return this.t[Math.min(this.p + o, this.t.length - 1)]; }
  is(t, v) { const k = this.cur; return k.t === t && (v === undefined || k.v === v); }
  isOp(v) { return this.is('op', v); }
  isKw(v) { return this.is('kw', v); }
  eatOp(v) { if (this.isOp(v)) { this.p++; return true; } return false; }
  eatKw(v) { if (this.isKw(v)) { this.p++; return true; } return false; }
  err(msg, tok = this.cur, hint) { return new OnyxError(msg, tok.line, tok.col, hint); }
  expectOp(v, ctx) { if (!this.isOp(v)) throw this.err(`expected \`${v}\`${ctx ? ' ' + ctx : ''}, but found ${desc(this.cur)}`); return this.t[this.p++]; }
  ident(what = 'a name') { const t = this.cur; if (t.t !== 'id') throw this.err(`expected ${what}, but found ${desc(t)}`); this.p++; return t.v; }
  skipNL() { while (this.cur.t === 'nl') this.p++; }
  endStmt() { if (this.is('nl')) { this.skipNL(); return; } if (this.is('eof') || this.isOp('}')) return; throw this.err(`unexpected ${desc(this.cur)} — each statement goes on its own line`); }
  stmtEnd() { return this.is('nl') || this.is('eof') || this.isOp('}') || this.isOp(')') || this.isOp(',') || this.isOp(']') || this.isKw('else'); }

  program() { const body = []; this.skipNL(); while (!this.is('eof')) { body.push(this.stmt()); this.endStmt(); this.skipNL(); } return this.mkBlock(body, 1); }
  mkBlock(body, line) { return { k: 'Block', body, line, decls: body.filter(s => DECL.has(s.k)), hasDefer: body.some(s => s.k === 'Defer') }; }
  block() {
    const open = this.cur; this.expectOp('{'); const sv = this.ns; this.ns = false; const body = []; this.skipNL();
    while (!this.isOp('}')) { if (this.is('eof')) throw this.err('this `{` is never closed', open, 'add a matching `}`'); body.push(this.stmt()); this.endStmt(); this.skipNL(); }
    this.p++; this.ns = sv; return this.mkBlock(body, open.line);
  }
  stmt() {
    const t = this.cur, line = t.line;
    if (t.t === 'kw') switch (t.v) {
      case 'pub': this.p++; return this.stmt();
      case 'fn': if (this.peek().t === 'id') return this.fnDecl(); break;
      case 'let': case 'var': case 'const': return this.letStmt();
      case 'struct': return this.structDecl();
      case 'enum': return this.enumDecl();
      case 'impl': return this.implDecl();
      case 'trait': return this.traitDecl();
      case 'import': case 'use': while (!this.is('nl') && !this.is('eof')) this.p++; return { k: 'Nop' };
      case 'defer': this.p++; return { k: 'Defer', e: this.expr(), line };
    }
    if (t.t === 'id' && t.v === 'test' && this.peek().t === 'str') { this.p++; const nm = this.cur; this.p++; return { k: 'Test', name: nm.parts.join(''), body: this.block(), line }; }
    const e = this.expr();
    if (this.cur.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(this.cur.v)) {
      if (!['Id', 'Field', 'Index'].includes(e.k)) throw this.err('you can only assign to a variable, a field or a list item');
      const op = this.cur.v; this.p++; return { k: 'Assign', target: e, op, value: this.expr(), line };
    }
    return e;
  }
  letStmt() {
    const kw = this.cur.v, line = this.cur.line; this.p++; let mut = kw === 'var';
    if (this.is('id', 'mut') && this.peek().t === 'id') { this.p++; mut = true; }
    const pat = this.pattern(); let ty = null;
    if (this.eatOp(':')) ty = this.parseType();
    if (!this.isOp('=')) throw this.err(`\`${kw}\` needs a value`, this.cur, `write: ${kw} name = value`);
    this.p++; this.skipNL(); const init = this.expr();
    return { k: 'Let', pat, init, mut, ty, line };
  }
  skipGenerics() { if (this.isOp('<')) { let d = 0; do { if (this.isOp('<')) d++; else if (this.isOp('>')) d--; this.p++; } while (d > 0 && !this.is('eof')); } }
  parseType() {
    this.eatOp('&'); if (this.is('id', 'mut')) this.p++;
    if (this.eatOp('[')) { const a = this.parseType(); if (this.eatOp(';')) this.expr(); this.expectOp(']'); return { name: 'list', args: [a] }; }
    if (this.eatOp('(')) { const a = []; while (!this.isOp(')')) { a.push(this.parseType()); if (!this.eatOp(',')) break; } this.expectOp(')'); return { name: 'tuple', args: a }; }
    if (this.eatKw('fn')) { this.expectOp('('); while (!this.isOp(')')) { this.parseType(); if (!this.eatOp(',')) break; } this.expectOp(')'); if (this.eatOp('->')) this.parseType(); return { name: 'fn' }; }
    let name = this.ident('a type name'); while (this.eatOp('::')) name = this.ident();
    let args = [];
    if (this.isOp('<')) { this.p++; while (!this.isOp('>')) { args.push(this.parseType()); if (!this.eatOp(',')) break; } this.expectOp('>'); }
    if (this.eatOp('?')) return { name: 'Option', args: [{ name, args }] };
    return { name, args };
  }
  params() {
    this.expectOp('('); const ps = [];
    while (!this.isOp(')')) {
      this.eatOp('&'); if (this.is('id', 'mut') || this.isKw('var')) this.p++;
      const name = this.ident('a parameter name'); let ty = null, def = null;
      if (this.eatOp(':')) ty = this.parseType();
      if (this.eatOp('=')) def = this.expr();
      ps.push({ name, ty, def }); if (!this.eatOp(',')) break;
    }
    this.expectOp(')', 'to close the parameter list'); return ps;
  }
  fnDecl(allowNoBody) {
    const line = this.cur.line; this.p++; const name = this.ident('a function name'); this.skipGenerics();
    const params = this.params(); let ret = null;
    if (this.eatOp('->')) ret = this.parseType();
    if (this.is('id', 'where')) { while (!this.isOp('{') && !this.isOp('=') && !this.is('nl')) this.p++; }
    const requires = [], ensures = []; let hadC = false;
    for (;;) {
      const sv = this.p; this.skipNL();
      if (this.is('id', 'requires') || this.is('id', 'ensures')) {
        const w = this.cur.v; this.p++; const s2 = this.ns; this.ns = true; const e = this.expr(); this.ns = s2;
        (w === 'requires' ? requires : ensures).push({ e, line: this.t[this.p - 1].line }); hadC = true; this.eatOp(',');
      } else { this.p = sv; break; }
    }
    let body = null; if (hadC) this.skipNL();
    if (this.isOp('{')) body = this.block();
    else if (this.eatOp('=')) { this.skipNL(); body = this.expr(); }
    else if (!allowNoBody) throw this.err(`function \`${name}\` needs a body`, this.cur, `write: fn ${name}(...) { ... }  or  fn ${name}(...) = expr`);
    return { k: 'Fn', name, params, ret, body, requires, ensures, line };
  }
  structDecl() {
    const line = this.cur.line; this.p++; const name = this.ident('a struct name'); this.skipGenerics();
    if (!this.isOp('{')) throw this.err(`struct \`${name}\` needs { fields }`, this.cur, `write: struct ${name} { x, y }`);
    this.p++; const fields = []; this.skipNL();
    while (!this.isOp('}')) {
      if (this.isKw('pub')) this.p++;
      const fname = this.ident('a field name'); let ty = null, def = null;
      if (this.eatOp(':')) ty = this.parseType();
      if (this.eatOp('=')) def = this.expr();
      fields.push({ name: fname, ty, def }); this.eatOp(','); this.skipNL();
    }
    this.p++; return { k: 'Struct', name, fields, line };
  }
  enumDecl() {
    const line = this.cur.line; this.p++; const name = this.ident('an enum name'); this.skipGenerics();
    this.expectOp('{'); const variants = []; this.skipNL();
    while (!this.isOp('}')) {
      const vn = this.ident('a variant name'); let arity = 0, tys = [];
      if (this.eatOp('(')) { while (!this.isOp(')')) { tys.push(this.parseType()); if (!this.eatOp(',')) break; } this.expectOp(')'); arity = tys.length; }
      else if (this.isOp('{')) throw this.err('struct-style variants are not needed in ONYX', this.cur, `write ${vn}(a, b) and match on it positionally`);
      variants.push({ name: vn, arity, tys }); this.eatOp(','); this.skipNL();
    }
    this.p++; return { k: 'Enum', name, variants, line };
  }
  implDecl() {
    const line = this.cur.line; this.p++; this.skipGenerics(); let a = this.ident('a type name'); while (this.eatOp('::')) a = this.ident(); this.skipGenerics();
    let trait = null, target = a; if (this.eatKw('for')) { trait = a; target = this.ident('a type name'); this.skipGenerics(); }
    this.expectOp('{'); const methods = []; this.skipNL();
    while (!this.isOp('}')) { this.eatKw('pub'); if (!this.isKw('fn')) throw this.err(`expected \`fn\` inside impl, found ${desc(this.cur)}`); methods.push(this.fnDecl()); this.endStmt(); this.skipNL(); }
    this.p++; return { k: 'Impl', target, trait, methods, line };
  }
  traitDecl() {
    const line = this.cur.line; this.p++; const name = this.ident('a trait name'); this.skipGenerics(); this.expectOp('{'); const methods = []; this.skipNL();
    while (!this.isOp('}')) { this.eatKw('pub'); methods.push(this.fnDecl(true)); this.endStmt(); this.skipNL(); }
    this.p++; return { k: 'Trait', name, methods, line };
  }

  // expressions
  expr() { return this.binary(0); }
  exprOrAssign() {
    const line = this.cur.line, e = this.expr();
    if (this.cur.t === 'op' && ['=', '+=', '-=', '*=', '/=', '%='].includes(this.cur.v) && ['Id', 'Field', 'Index'].includes(e.k)) { const op = this.cur.v; this.p++; return { k: 'Assign', target: e, op, value: this.expr(), line }; }
    return e;
  }
  rangeEnd() { const t = this.cur; return t.t === 'nl' || t.t === 'eof' || (t.t === 'op' && (t.v === ']' || t.v === ')' || t.v === ',' || t.v === '}' || (this.ns && t.v === '{'))); }
  binary(minPrec) {
    let left = this.unary();
    for (;;) {
      const t = this.cur; let op = null;
      if (t.t === 'op') op = t.v; else if (t.t === 'kw' && ['and', 'or', 'in', 'as', 'is'].includes(t.v)) op = t.v;
      else if (t.t === 'id' && t.v === 'to' && this.peek().t === 'id' && CONV_TYPES.has(this.peek().v)) op = 'as'; else break;
      const prec = PREC[op]; if (prec === undefined || prec < minPrec) break;
      this.p++; const line = t.line;
      if (op === 'as') { left = { k: 'Cast', e: left, ty: this.parseType(), line }; continue; }
      if (op === 'is') { left = { k: 'IsPat', e: left, pat: this.pattern(), line }; continue; }
      if (op === '..' || op === '..=') { let hi = null; if (!this.rangeEnd()) hi = this.binary(prec + 1); left = { k: 'Range', lo: left, hi, incl: op === '..=', line }; continue; }
      const right = op === '**' ? this.binary(prec) : this.binary(prec + 1);
      left = { k: 'Bin', op: op === 'and' ? '&&' : op === 'or' ? '||' : op, l: left, r: right, line };
    }
    return left;
  }
  unary() {
    const t = this.cur;
    if (t.t === 'op') {
      if (t.v === '-') { this.p++; return { k: 'Neg', e: this.binary(8), line: t.line }; }
      if (t.v === '!') { this.p++; return { k: 'Not', e: this.unary(), line: t.line }; }
      if (t.v === '&') { this.p++; if (this.is('id', 'mut')) this.p++; return this.unary(); }
      if (t.v === '*' ) { this.p++; return this.unary(); }
      if (t.v === '..' || t.v === '..=') { this.p++; return { k: 'Range', lo: null, hi: this.rangeEnd() ? null : this.binary(6), incl: t.v === '..=', line: t.line }; }
    }
    if (t.t === 'kw' && t.v === 'not') { this.p++; return { k: 'Not', e: this.binary(4), line: t.line }; }
    return this.postfix(this.primary());
  }
  args() {
    const open = this.expectOp('('); const sv = this.ns; this.ns = false; const args = [], named = [];
    while (!this.isOp(')')) {
      if (this.is('eof')) throw this.err('this `(` is never closed', open);
      if (this.cur.t === 'id' && this.peek().t === 'op' && this.peek().v === ':') { const name = this.cur.v; this.p += 2; named.push({ name, e: this.expr() }); }
      else args.push(this.expr());
      if (!this.eatOp(',')) break;
    }
    this.expectOp(')', 'to close this call'); this.ns = sv; return { args, named };
  }
  postfix(e) {
    for (;;) {
      const t = this.cur; if (t.t !== 'op') break;
      if (t.v === '(') { const { args, named } = this.args(); e = { k: 'Call', f: e, args, named, line: t.line }; continue; }
      if (t.v === '[') { this.p++; const sv = this.ns; this.ns = false; const i = this.expr(); this.ns = sv; this.expectOp(']'); e = { k: 'Index', o: e, i, line: t.line }; continue; }
      if (t.v === '.') {
        this.p++; const n = this.cur;
        if (n.t === 'num') { this.p++; e = { k: 'Field', o: e, name: String(n.v), line: t.line }; continue; }
        if (n.t !== 'id') throw this.err(`expected a field or method name after \`.\`, found ${desc(n)}`);
        this.p++;
        if (this.isOp('(')) { const { args, named } = this.args(); e = { k: 'MCall', o: e, name: n.v, args, named, line: n.line }; }
        else e = { k: 'Field', o: e, name: n.v, line: n.line };
        continue;
      }
      if (t.v === '?') { this.p++; e = { k: 'Try', e, line: t.line }; continue; }
      break;
    }
    return e;
  }
  strNode(t) {
    const parts = t.parts.map(p => typeof p === 'string' ? p : p.src.trim() === '' ? { pos: true, spec: p.spec } : { e: subParse(p.src, p.line), spec: p.spec });
    if (parts.every(p => typeof p === 'string')) return { k: 'Lit', v: parts.join(''), line: t.line };
    return { k: 'Str', parts, line: t.line };
  }
  isMapStart() {
    let i = this.p + 1; while (this.t[i].t === 'nl') i++; const a = this.t[i], b = this.t[i + 1];
    if (a.t === 'op' && a.v === '}') return true;
    if (a.t === 'str' || a.t === 'id' || a.t === 'num') return b.t === 'op' && (b.v === ':' || ((b.v === ',' || b.v === '}') && a.t === 'id' && !this.blockLike));
    if (a.t === 'op' && a.v === '[') { let d = 0, j = i; for (; j < this.t.length; j++) { const x = this.t[j]; if (x.t === 'op' && x.v === '[') d++; else if (x.t === 'op' && x.v === ']') { d--; if (!d) break; } } const c = this.t[j + 1]; return c && c.t === 'op' && c.v === ':'; }
    return false;
  }
  mapLit() {
    const open = this.cur; this.p++; const sv = this.ns; this.ns = false; const entries = []; this.skipNL();
    while (!this.isOp('}')) {
      if (this.is('eof')) throw this.err('this `{` is never closed', open);
      let key;
      if (this.cur.t === 'id' && this.peek().t === 'op' && this.peek().v === ':') { key = { k: 'Lit', v: this.cur.v }; this.p++; }
      else if (this.cur.t === 'id' && this.peek().t === 'op' && (this.peek().v === ',' || this.peek().v === '}')) { const nm = this.cur.v; this.p++; entries.push({ key: { k: 'Lit', v: nm }, v: { k: 'Id', name: nm, line: open.line } }); this.eatOp(','); this.skipNL(); continue; }
      else if (this.eatOp('[')) { key = this.expr(); this.expectOp(']'); }
      else key = this.primary();
      this.expectOp(':', 'after a map key'); this.skipNL(); entries.push({ key, v: this.expr() }); this.eatOp(','); this.skipNL();
    }
    this.p++; this.ns = sv; return { k: 'Map', entries, line: open.line };
  }
  looksLikeStructLit() {
    let i = this.p + 1; while (this.t[i].t === 'nl') i++; const a = this.t[i]; if (a.t === 'op' && a.v === '}') return true; if (a.t === 'op' && a.v === '..') return true;
    if (a.t === 'id') { const b = this.t[i + 1]; return (b.t === 'op' && [':', ',', '}'].includes(b.v)) || b.t === 'nl'; } return false;
  }
  primary() {
    const t = this.cur, line = t.line;
    switch (t.t) {
      case 'num': this.p++; return { k: 'Num', v: t.v, line };
      case 'str': this.p++; return this.strNode(t);
      case 'id': return this.identExpr();
      case 'kw':
        switch (t.v) {
          case 'true': this.p++; return { k: 'Lit', v: true, line };
          case 'false': this.p++; return { k: 'Lit', v: false, line };
          case 'if': return this.ifExpr();
          case 'match': return this.matchExpr();
          case 'loop': this.p++; return { k: 'Loop', body: this.block(), line };
          case 'while': return this.whileExpr();
          case 'for': return this.forExpr();
          case 'return': { this.p++; let e = null; if (!this.stmtEnd()) e = this.expr(); return { k: 'Return', e, line }; }
          case 'break': { this.p++; let e = null; if (!this.stmtEnd()) e = this.expr(); return { k: 'Break', e, line }; }
          case 'continue': this.p++; return { k: 'Continue', line };
          case 'fn': { this.p++; const params = this.params(); if (this.eatOp('->')) this.parseType(); const body = this.isOp('{') ? this.block() : (this.expectOp('='), this.expr()); return { k: 'Lambda', params, body, line }; }
        }
        break;
      case 'op':
        if (t.v === '(') {
          this.p++; const sv = this.ns; this.ns = false;
          if (this.eatOp(')')) { this.ns = sv; return { k: 'Lit', v: undefined, line }; }
          const first = this.expr();
          if (this.isOp(',')) { const items = [first]; while (this.eatOp(',')) { if (this.isOp(')')) break; items.push(this.expr()); } this.expectOp(')'); this.ns = sv; return { k: 'Tuple', items, line }; }
          this.expectOp(')', 'to close this `(`'); this.ns = sv; return first;
        }
        if (t.v === '[') return this.listLit();
        if (t.v === '{') { if (this.isMapStart()) return this.mapLit(); return this.block(); }
        if (t.v === '|' || t.v === '||') {
          this.p++; const params = [];
          if (t.v === '|') { while (!this.isOp('|')) { this.eatOp('&'); const name = this.ident('a parameter name'); let ty = null; if (this.eatOp(':')) ty = this.parseType(); params.push({ name, ty }); if (!this.eatOp(',')) break; } this.expectOp('|', 'to end the closure parameters'); }
          let body; if (this.isOp('{') && !this.isMapStart()) body = this.block(); else body = this.expr();
          return { k: 'Lambda', params, body, line };
        }
    }
    throw this.err(`I expected a value here, but found ${desc(t)}`);
  }
  listLit() {
    const open = this.cur; this.p++; const sv = this.ns; this.ns = false; this.skipNL();
    if (this.eatOp(']')) { this.ns = sv; return { k: 'List', items: [], line: open.line }; }
    const first = this.expr();
    if (this.isKw('for')) {
      const clauses = [];
      while (this.eatKw('for')) { const pat = this.pattern(); if (!this.eatKw('in')) throw this.err('expected `in` in this comprehension'); const iter = this.binary(5); let cond = null; if (this.eatKw('if')) cond = this.expr(); clauses.push({ pat, iter, cond }); }
      this.expectOp(']'); this.ns = sv; return { k: 'Comp', body: first, clauses, line: open.line };
    }
    const items = [first];
    while (this.eatOp(',')) { this.skipNL(); if (this.isOp(']')) break; items.push(this.expr()); }
    this.skipNL(); if (!this.isOp(']')) throw this.err(`expected \`,\` or \`]\` in this list, found ${desc(this.cur)}`, this.cur, 'put a comma between items'); this.p++; this.ns = sv; return { k: 'List', items, line: open.line };
  }
  identExpr() {
    const t = this.cur, line = t.line; this.p++;
    if (t.macro) {
      if (t.v === 'vec' && this.isOp('[')) return this.listLit();
      const { args, named } = this.args(); return { k: 'Call', f: { k: 'Id', name: t.v === 'vec' ? 'list' : t.v === 'eprintln' ? 'println' : t.v === 'eprint' ? 'print' : t.v, line }, args, named, line };
    }
    if ((t.v === 'say' || t.v === 'show') && !(this.isOp('(') && this.cur.col === t.col + t.v.length && this.cur.line === t.line) && !this.stmtEnd() && !(this.cur.t === 'op' && ['=', '.', '+=', '-=', ':', '|>'].includes(this.cur.v))) {
      const args = [this.expr()]; while (this.isOp(',')) { const c = this.cur; this.p++; if (this.cur.line !== c.line || this.stmtEnd()) break; args.push(this.expr()); }
      return { k: 'Call', f: { k: 'Id', name: 'say', line }, args, named: [], line };
    }
    let node = { k: 'Id', name: t.v, line };
    if (this.isOp('::')) { const parts = [t.v]; while (this.eatOp('::')) parts.push(this.ident('a name after `::`')); node = { k: 'Path', parts, line }; }
    const last = node.k === 'Path' ? node.parts[0] : t.v;
    if (!this.ns && isUpper(last[0]) && this.isOp('{') && this.looksLikeStructLit()) return this.structLit(node);
    return node;
  }
  structLit(path) {
    const open = this.cur; this.p++; const sv = this.ns; this.ns = false; const fields = []; let base = null; this.skipNL();
    while (!this.isOp('}')) {
      if (this.is('eof')) throw this.err('this `{` is never closed', open);
      if (this.eatOp('..')) { base = this.expr(); this.skipNL(); continue; }
      const name = this.ident('a field name'); let value;
      if (this.eatOp(':')) value = this.expr(); else value = { k: 'Id', name, line: open.line };
      fields.push({ name, value }); this.eatOp(','); this.skipNL();
    }
    this.p++; this.ns = sv; return { k: 'StructLit', path, fields, base, line: open.line };
  }
  condExpr() {
    const sv = this.ns; this.ns = true; let c;
    if (this.eatKw('let')) { const pat = this.pattern(); this.expectOp('='); c = { k: 'LetCond', pat, val: this.expr() }; } else c = this.expr();
    this.ns = sv; return c;
  }
  ifExpr() {
    const line = this.cur.line; this.p++; const cond = this.condExpr();
    if (!this.isOp('{')) throw this.err(`expected \`{\` after the if condition, found ${desc(this.cur)}`);
    const then = this.block(); let els = null;
    if (this.eatKw('else')) els = this.isKw('if') ? this.ifExpr() : this.block();
    return { k: 'If', cond, then, els, line };
  }
  whileExpr() { const line = this.cur.line; this.p++; const cond = this.condExpr(); return { k: 'While', cond, body: this.block(), line }; }
  forExpr() {
    const line = this.cur.line; this.p++; const pat = this.pattern();
    if (!this.eatKw('in')) throw this.err('expected `in` after the loop variable', this.cur, 'write: for x in list { ... }');
    const sv = this.ns; this.ns = true; const iter = this.expr(); this.ns = sv; return { k: 'For', pat, iter, body: this.block(), line };
  }
  matchExpr() {
    const line = this.cur.line; this.p++; const sv = this.ns; this.ns = true; const subject = this.expr(); this.ns = sv;
    const open = this.expectOp('{', 'to start the match arms'); const arms = []; this.skipNL();
    while (!this.isOp('}')) {
      if (this.is('eof')) throw this.err('this match is never closed', open);
      const pat = this.pattern(); let guard = null; if (this.eatKw('if')) guard = this.expr();
      this.expectOp('=>', 'after the pattern'); this.skipNL();
      let body; if (this.isOp('{')) { this.blockLike = true; body = this.isMapStart() && !this.t.slice(this.p + 1, this.p + 3).some(x => x.t === 'op' && x.v === '}') ? this.mapLit() : this.block(); this.blockLike = false; } else body = this.exprOrAssign();
      arms.push({ pat, guard, body }); this.eatOp(','); this.skipNL();
    }
    this.p++; return { k: 'Match', subject, arms, line };
  }

  // patterns
  pattern() {
    const first = this.pat1(); if (!this.isOp('|')) return first;
    const alts = [first]; while (this.eatOp('|')) alts.push(this.pat1()); return { k: 'POr', alts };
  }
  patLit() {
    const t = this.cur;
    if (t.t === 'num') { this.p++; return t.v; }
    if (t.t === 'op' && t.v === '-' && this.peek().t === 'num') { this.p += 2; return -this.t[this.p - 1].v; }
    if (t.t === 'str') { this.p++; return t.parts.join(''); }
    return undefined;
  }
  pat1() {
    const t = this.cur;
    if (t.t === 'num' || t.t === 'str' || (t.t === 'op' && t.v === '-')) {
      const lo = this.patLit(); if (lo === undefined) throw this.err(`bad pattern ${desc(t)}`);
      if (this.isOp('..=') || this.isOp('..')) { const incl = this.cur.v === '..='; this.p++; const hi = this.patLit(); return { k: 'PRange', lo, hi, incl }; }
      return { k: 'PLit', v: lo };
    }
    if (t.t === 'kw' && (t.v === 'true' || t.v === 'false')) { this.p++; return { k: 'PLit', v: t.v === 'true' }; }
    if (t.t === 'op' && t.v === '(') {
      this.p++; const items = []; while (!this.isOp(')')) { items.push(this.pattern()); if (!this.eatOp(',')) break; } this.expectOp(')'); return { k: 'PTuple', items };
    }
    if (t.t === 'op' && t.v === '[') {
      this.p++; const items = [];
      while (!this.isOp(']')) { if (this.eatOp('..')) { let name = null; if (this.cur.t === 'id') name = this.ident(); items.push({ k: 'PRest', name }); } else items.push(this.pattern()); if (!this.eatOp(',')) break; }
      this.expectOp(']'); return { k: 'PList', items };
    }
    if (t.t === 'op' && t.v === '&') { this.p++; return this.pat1(); }
    if (t.t === 'id') {
      if (t.v === 'mut' && this.peek().t === 'id') { this.p++; return this.pat1(); }
      this.p++;
      if (t.v === '_') return { k: 'PWild' };
      const path = [t.v]; while (this.isOp('::')) { this.p++; path.push(this.ident()); }
      const last = path[path.length - 1];
      if (this.isOp('(')) { this.p++; const args = []; while (!this.isOp(')')) { args.push(this.pattern()); if (!this.eatOp(',')) break; } this.expectOp(')'); return { k: 'PCtor', path, args, line: t.line }; }
      if (this.isOp('{') && isUpper(last[0])) {
        this.p++; const fields = []; let rest = false; this.skipNL();
        while (!this.isOp('}')) { if (this.eatOp('..')) { rest = true; } else { const name = this.ident(); let pat = { k: 'PBind', name }; if (this.eatOp(':')) pat = this.pattern(); fields.push({ name, pat }); } this.eatOp(','); this.skipNL(); }
        this.p++; return { k: 'PStruct', name: last, fields, rest, line: t.line };
      }
      if (path.length > 1 || isUpper(last[0])) return { k: 'PName', path, line: t.line };
      if (this.eatOp('@')) return { k: 'PAt', name: last, pat: this.pattern() };
      return { k: 'PBind', name: last };
    }
    throw this.err(`I expected a pattern here, but found ${desc(t)}`);
  }
}
function subParse(src, line) {
  const p = new Parser(lex(src, line)); p.skipNL(); const e = p.expr(); p.skipNL();
  if (!p.is('eof')) throw p.err(`unexpected ${desc(p.cur)} inside {…} in a string`);
  return e;
}
function parse(src) { return new Parser(lex(src)).program(); }

// ───────────────────────── values ─────────────────────────
class Env {
  constructor(p) { this.m = new Map(); this.p = p || null; }
  get(n) { let e = this; while (e) { const c = e.m.get(n); if (c) return c; e = e.p; } return undefined; }
  def(n, v, mut) { this.m.set(n, { v, mut: !!mut }); }
  names() { const s = new Set(); let e = this; while (e) { for (const k of e.m.keys()) s.add(k); e = e.p; } return [...s]; }
}
class Tuple { constructor(a) { this.a = a; } }
class Range { constructor(lo, hi, incl) { this.lo = lo; this.hi = hi; this.incl = incl; } }
class Variant { constructor(def, name, vals) { this.def = def; this.name = name; this.vals = vals; } }
class Struct { constructor(def, f) { this.def = def; this.f = f; } }
class Fn { constructor(name, params, body, env, ret, requires, ensures) { this.name = name; this.params = params; this.body = body; this.env = env; this.ret = ret; this.requires = requires; this.ensures = ensures; } }
class StructDef { constructor(name, fields, env) { this.name = name; this.fields = fields; this.env = env; this.methods = new Map(); } }
class EnumDef { constructor(name) { this.name = name; this.variants = new Map(); this.methods = new Map(); } }
class TraitDef { constructor(name, methods) { this.name = name; this.methods = methods; } }
class VariantCtor { constructor(def, name, arity) { this.def = def; this.name = name; this.arity = arity; } }
class Namespace { constructor(name, members) { this.name = name; this.members = members; } }
class Ambiguous { constructor(names) { this.names = names; } }
class RetSig { constructor(v) { this.v = v; } }
class BreakSig { constructor(v) { this.v = v; } }
class ContSig { }

const OptionDef = new EnumDef('Option'); OptionDef.variants.set('Some', 1); OptionDef.variants.set('None', 0);
const ResultDef = new EnumDef('Result'); ResultDef.variants.set('Ok', 1); ResultDef.variants.set('Err', 1);
const NONE = new Variant(OptionDef, 'None', []);
const Some = v => new Variant(OptionDef, 'Some', [v]);
const Ok = v => new Variant(ResultDef, 'Ok', [v]);
const Err = v => new Variant(ResultDef, 'Err', [v]);

const fmtNum = n => Number.isInteger(n) ? (Object.is(n, -0) ? '0' : String(n)) : Number.isNaN(n) ? 'NaN' : !Number.isFinite(n) ? (n > 0 ? 'inf' : '-inf') : String(parseFloat(n.toPrecision(12)));
const NUMT = { int: 'num', float: 'num', num: 'num', i8: 'num', i16: 'num', i32: 'num', i64: 'num', i128: 'num', isize: 'num', u8: 'num', u16: 'num', u32: 'num', u64: 'num', u128: 'num', usize: 'num', f32: 'num', f64: 'num', str: 'str', String: 'str', char: 'str', list: 'list', Vec: 'list', map: 'map', HashMap: 'map', bool: 'bool', tuple: 'tuple' };
const tyKey = n => ({ string: 'str', text: 'str', integer: 'int', number: 'float', decimal: 'float', boolean: 'bool', i8: 'int', i16: 'int', i32: 'int', i64: 'int', i128: 'int', isize: 'int', u8: 'int', u16: 'int', u32: 'int', u64: 'int', u128: 'int', usize: 'int', f32: 'float', f64: 'float', String: 'str', char: 'str', Vec: 'list', HashMap: 'map' }[n] || n);

// ───────────────────────── canvas recorder ─────────────────────────
// Every canvas.* call is recorded as a command; the host replays them (canvas 2D) or exports them (SVG).
// Paints are plain strings: "red", "#fff", "hsl(..)" or a self-describing gradient "@lin(x0,y0,x1,y1)~0=c~1=c".
const GRAD_RE = /^@(lin|rad)\(([^)]*)\)((?:~.*)?)$/;
const gradStops = s => s.split('~').filter(Boolean).map(p => { const i = p.indexOf('='); return [Math.max(0, Math.min(1, +p.slice(0, i))), p.slice(i + 1)]; });
const FONT_SIZE_RE = /(\d+(?:\.\d+)?)\s*(px|pt|em|rem)\b/;
class Canvas {
  constructor() { this.reset(); }
  static defaults() { return { fill: '#ffffff', stroke: null, lw: 1, a: 1, font: 'sans-serif', align: 'left', base: 'alphabetic', sh: null, cap: 'butt', join: 'miter', dash: null, blend: 'source-over' }; }
  reset() { this.w = 640; this.h = 640; this.cmds = []; this.bg = '#0b0d12'; this.st = Canvas.defaults(); this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.path = []; }
  frame() { const { w, h, bg } = this; this.reset(); this.w = w; this.h = h; this.bg = bg; }
  get count() { let n = 0; for (const c of this.cmds) if (c.t !== 'save' && c.t !== 'restore' && c.t !== 'clip') n++; return n; }
  mul(B) { const [a, b, c, d, e, f] = this.m, [A, Bb, C, D, E, F] = B; this.m = [a * A + c * Bb, b * A + d * Bb, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f]; }
  push(c) { c.s = this.st; c.m = this.m; this.cmds.push(c); this.st = { ...this.st }; }   // styles are copy-on-write per command
  save() { this.stack.push({ m: this.m, st: this.st }); this.st = { ...this.st }; this.cmds.push({ t: 'save' }); }
  restore() { const s = this.stack.pop(); if (!s) return; this.m = s.m; this.st = { ...s.st }; this.cmds.push({ t: 'restore' }); }
  static css(font, size) { const f = String(font || 'sans-serif'); if (FONT_SIZE_RE.test(f)) return size ? f.replace(FONT_SIZE_RE, size + 'px') : f; return (size || 16) + 'px ' + f; }
  static sizeOf(font, size) { if (size) return size; const m = FONT_SIZE_RE.exec(String(font)); return m ? +m[1] : 16; }
  measure(str, font, size) { if (Canvas.measureHook) { try { return Canvas.measureHook(Canvas.css(font, size), str); } catch (e) { } } return String(str).length * Canvas.sizeOf(font, size) * 0.56; }
  static mkGrad(ctx, s) {
    const m = GRAD_RE.exec(s); if (!m) return null; const a = m[2].split(',').map(Number); if (!a.every(Number.isFinite)) return null;
    const g = m[1] === 'lin' ? ctx.createLinearGradient(a[0], a[1], a[2], a[3]) : ctx.createRadialGradient(a[0], a[1], a[2] || 0, a[0], a[1], a[3] || 0);
    for (const [o, c] of gradStops(m[3])) { try { g.addColorStop(Number.isFinite(o) ? o : 0, c); } catch (e) { } } return g;
  }
  rrPath(ctx, x, y, w, h, r) { r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  replay(ctx, k = 1) {
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.setLineDash([]);
    const cache = new Map(), P = v => { if (typeof v === 'string' && v.charCodeAt(0) === 64) { if (!cache.has(v)) cache.set(v, Canvas.mkGrad(ctx, v)); return cache.get(v) || 'transparent'; } return v; };
    ctx.fillStyle = P(this.bg) || '#000'; ctx.fillRect(0, 0, this.w, this.h);
    let depth = 0;
    for (const c of this.cmds) {
      if (c.t === 'save') { ctx.save(); depth++; continue; } if (c.t === 'restore') { if (depth > 0) { ctx.restore(); depth--; } continue; }
      const s = c.s, m = c.m; ctx.setTransform(k * m[0], k * m[1], k * m[2], k * m[3], k * m[4], k * m[5]);
      if (c.t === 'clip') { ctx.beginPath(); if (c.shape === 'circle') ctx.arc(c.x, c.y, Math.max(0, c.r), 0, Math.PI * 2); else if (c.shape === 'round') this.rrPath(ctx, c.x, c.y, c.w, c.h, c.r); else ctx.rect(c.x, c.y, c.w, c.h); ctx.clip(); continue; }
      const fs = s.fill ? P(s.fill) : null, ss = s.stroke ? P(s.stroke) : null;
      ctx.globalAlpha = s.a; ctx.globalCompositeOperation = s.blend; ctx.fillStyle = fs || '#000'; ctx.strokeStyle = ss || fs || '#fff'; ctx.lineWidth = s.lw; ctx.lineCap = s.cap; ctx.lineJoin = s.join; ctx.setLineDash(s.dash || []);
      if (s.sh) { ctx.shadowColor = s.sh.c; ctx.shadowBlur = s.sh.b * k; ctx.shadowOffsetX = s.sh.x * k; ctx.shadowOffsetY = s.sh.y * k; } else { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; }
      ctx.beginPath(); let fillIt = !!s.fill, strokeIt = !!s.stroke;
      switch (c.t) {
        case 'rect': ctx.rect(c.x, c.y, c.w, c.h); break;
        case 'rrect': this.rrPath(ctx, c.x, c.y, c.w, c.h, c.r); break;
        case 'circle': ctx.arc(c.x, c.y, Math.max(0, c.r), 0, Math.PI * 2); break;
        case 'ellipse': ctx.ellipse(c.x, c.y, Math.abs(c.rx), Math.abs(c.ry), 0, 0, Math.PI * 2); break;
        case 'line': ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2); fillIt = false; strokeIt = true; break;
        case 'poly': case 'polyline': c.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); if (c.t === 'poly') ctx.closePath(); else fillIt = false; break;
        case 'arc': ctx.arc(c.x, c.y, Math.max(0, c.r), c.a0, c.a1, c.a1 < c.a0); fillIt = false; strokeIt = true; break;
        case 'pie': ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, Math.max(0, c.r), c.a0, c.a1, c.a1 < c.a0); ctx.closePath(); break;
        case 'ring': ctx.arc(c.x, c.y, Math.max(0, c.r1), c.a0, c.a1, c.a1 < c.a0); ctx.arc(c.x, c.y, Math.max(0, c.r0), c.a1, c.a0, c.a1 >= c.a0); ctx.closePath(); break;
        case 'path': for (const o of c.ops) { switch (o[0]) { case 'M': ctx.moveTo(o[1], o[2]); break; case 'L': ctx.lineTo(o[1], o[2]); break; case 'C': ctx.bezierCurveTo(o[1], o[2], o[3], o[4], o[5], o[6]); break; case 'Q': ctx.quadraticCurveTo(o[1], o[2], o[3], o[4]); break; case 'A': ctx.arc(o[1], o[2], Math.max(0, o[3]), o[4], o[5], o[5] < o[4]); break; case 'Z': ctx.closePath(); break; } } fillIt = fillIt && c.mode !== 'stroke'; strokeIt = (strokeIt && c.mode !== 'fill') || (c.mode === 'stroke' && !s.stroke); if (c.mode === 'stroke' && !s.stroke) ctx.strokeStyle = fs || '#fff'; break;
        case 'text': {
          ctx.font = Canvas.css(s.font, c.size); ctx.textAlign = s.align; ctx.textBaseline = s.base;
          if (c.mode === 'outline') ctx.strokeText(c.str, c.x, c.y); else if (s.fill) ctx.fillText(c.str, c.x, c.y);   // text is FILLED only; stroke never turns glyphs into blobs
          continue;
        }
      }
      if (fillIt) ctx.fill(); if (strokeIt) ctx.stroke();
    }
    while (depth-- > 0) ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.setLineDash([]);
  }
  toSVG() {
    const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const r = x => Math.round(x * 1000) / 1000, defs = [], gid = new Map(), fid = new Map(); let cid = 0;
    const paint = v => {
      if (typeof v === 'string' && v.charCodeAt(0) === 64) {
        if (!gid.has(v)) { const m = GRAD_RE.exec(v), id = 'g' + gid.size; gid.set(v, id); if (m) { const a = m[2].split(',').map(Number), st = gradStops(m[3]).map(([o, c]) => `<stop offset="${o}" style="stop-color:${esc(c)}"/>`).join('');
          defs.push(m[1] === 'lin' ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${a[0]}" y1="${a[1]}" x2="${a[2]}" y2="${a[3]}">${st}</linearGradient>` : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${a[0]}" cy="${a[1]}" fx="${a[0]}" fy="${a[1]}" r="${a[3]}">${st}</radialGradient>`); } }
        return `url(#${gid.get(v)})`;
      } return esc(v);
    };
    let body = '', opens = [0]; const bgp = paint(this.bg);
    for (const c of this.cmds) {
      if (c.t === 'save') { opens.push(0); continue; } if (c.t === 'restore') { const n = opens.pop() || 0; body += '</g>'.repeat(n); if (!opens.length) opens = [0]; continue; }
      const s = c.s, tf = `transform="matrix(${c.m.map(r).join(' ')})"`;
      if (c.t === 'clip') { const id = 'c' + cid++; const shape = c.shape === 'circle' ? `<circle cx="${r(c.x)}" cy="${r(c.y)}" r="${r(c.r)}" ${tf}/>` : `<rect x="${r(c.x)}" y="${r(c.y)}" width="${r(c.w)}" height="${r(c.h)}" rx="${c.shape === 'round' ? r(c.r) : 0}" ${tf}/>`; defs.push(`<clipPath id="${id}">${shape}</clipPath>`); body += `<g clip-path="url(#${id})">`; opens[opens.length - 1]++; continue; }
      let fl = s.fill ? paint(s.fill) : 'none', st = s.stroke ? paint(s.stroke) : 'none';
      if (c.t === 'line' || c.t === 'arc') { fl = 'none'; if (!s.stroke) st = s.fill ? paint(s.fill) : '#fff'; } if (c.t === 'polyline') fl = 'none';
      if (c.t === 'path' && c.mode === 'stroke') { fl = 'none'; if (!s.stroke) st = s.fill ? paint(s.fill) : '#fff'; } if (c.t === 'path' && c.mode === 'fill') st = 'none';
      if (c.t === 'text') { if (c.mode === 'outline') { fl = 'none'; st = s.stroke ? paint(s.stroke) : (s.fill ? paint(s.fill) : '#fff'); } else st = 'none'; }
      let at = ` fill="${fl}" stroke="${st}" stroke-width="${s.lw}" opacity="${s.a}" stroke-linecap="${s.cap}" stroke-linejoin="${s.join}"${s.dash ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''} ${tf}`;
      if (s.sh) { const key = [s.sh.c, s.sh.b, s.sh.x, s.sh.y].join('|'); if (!fid.has(key)) { const id = 'f' + fid.size; fid.set(key, id); defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${s.sh.x}" dy="${s.sh.y}" stdDeviation="${r(s.sh.b / 2)}" flood-color="${esc(s.sh.c)}"/></filter>`); } at += ` filter="url(#${fid.get(key)})"`; }
      if (s.blend !== 'source-over') at += ` style="mix-blend-mode:${s.blend === 'lighter' ? 'plus-lighter' : esc(s.blend)}"`;
      const arcD = (x, y, rr, a0, a1, mv) => { const sw = a1 - a0; if (Math.abs(sw) >= Math.PI * 2 - 1e-6) { return `${mv ? 'M' : 'L'}${r(x + rr)} ${r(y)} A${r(rr)} ${r(rr)} 0 1 ${sw > 0 ? 1 : 0} ${r(x - rr)} ${r(y)} A${r(rr)} ${r(rr)} 0 1 ${sw > 0 ? 1 : 0} ${r(x + rr)} ${r(y)}`; } const x0 = x + Math.cos(a0) * rr, y0 = y + Math.sin(a0) * rr, x1 = x + Math.cos(a1) * rr, y1 = y + Math.sin(a1) * rr; return `${mv ? 'M' : 'L'}${r(x0)} ${r(y0)} A${r(rr)} ${r(rr)} 0 ${Math.abs(sw) > Math.PI ? 1 : 0} ${sw > 0 ? 1 : 0} ${r(x1)} ${r(y1)}`; };
      switch (c.t) {
        case 'rect': body += `<rect x="${r(c.x)}" y="${r(c.y)}" width="${r(c.w)}" height="${r(c.h)}"${at}/>\n`; break;
        case 'rrect': body += `<rect x="${r(c.x)}" y="${r(c.y)}" width="${r(c.w)}" height="${r(c.h)}" rx="${r(Math.min(c.r, Math.abs(c.w) / 2, Math.abs(c.h) / 2))}"${at}/>\n`; break;
        case 'circle': body += `<circle cx="${r(c.x)}" cy="${r(c.y)}" r="${r(c.r)}"${at}/>\n`; break;
        case 'ellipse': body += `<ellipse cx="${r(c.x)}" cy="${r(c.y)}" rx="${r(c.rx)}" ry="${r(c.ry)}"${at}/>\n`; break;
        case 'line': body += `<line x1="${r(c.x1)}" y1="${r(c.y1)}" x2="${r(c.x2)}" y2="${r(c.y2)}"${at}/>\n`; break;
        case 'poly': body += `<polygon points="${c.pts.map(p => r(p[0]) + ',' + r(p[1])).join(' ')}"${at}/>\n`; break;
        case 'polyline': body += `<polyline points="${c.pts.map(p => r(p[0]) + ',' + r(p[1])).join(' ')}"${at}/>\n`; break;
        case 'arc': body += `<path d="${arcD(c.x, c.y, c.r, c.a0, c.a1, true)}"${at}/>\n`; break;
        case 'pie': body += `<path d="M${r(c.x)} ${r(c.y)} ${arcD(c.x, c.y, c.r, c.a0, c.a1, false)} Z"${at}/>\n`; break;
        case 'ring': body += `<path d="${arcD(c.x, c.y, c.r1, c.a0, c.a1, true)} ${arcD(c.x, c.y, c.r0, c.a1, c.a0, false)} Z" fill-rule="evenodd"${at}/>\n`; break;
        case 'path': body += `<path d="${c.ops.map(o => o[0] === 'A' ? arcD(o[1], o[2], o[3], o[4], o[5], false) : o[0] === 'Z' ? 'Z' : o[0] + o.slice(1).map(r).join(' ')).join(' ')}"${at}/>\n`; break;
        case 'text': body += `<text x="${r(c.x)}" y="${r(c.y)}" style="font:${esc(Canvas.css(s.font, c.size))}" text-anchor="${s.align === 'center' ? 'middle' : s.align === 'right' || s.align === 'end' ? 'end' : 'start'}" dominant-baseline="${s.base === 'middle' ? 'central' : s.base === 'top' || s.base === 'hanging' ? 'hanging' : s.base === 'bottom' ? 'text-after-edge' : 'auto'}"${at}>${esc(c.str)}</text>\n`; break;
      }
    }
    for (const n of opens) body += '</g>'.repeat(n);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}">\n${defs.length ? '<defs>' + defs.join('') + '</defs>\n' : ''}<rect width="${this.w}" height="${this.h}" fill="${bgp}"/>\n${body}</svg>\n`;
  }
}

// ───────────────────────── interpreter ─────────────────────────
const FMT_IDX = new Map([['say', 0], ['print', 0], ['println', 0], ['write', 0], ['format', 0], ['panic', 0], ['assert', 1], ['assert_eq', 2], ['assert_ne', 2]]);
const MUT_LIST = new Set(['add', 'push', 'pop', 'insert', 'remove', 'clear', 'sort', 'sort_by', 'reverse', 'extend', 'swap', 'truncate', 'retain', 'rotate', 'shuffle', 'fill', 'dedup', 'append']);
const MUT_MAP = new Set(['insert', 'set', 'remove', 'clear', 'extend']);
const NF = Symbol('notfound');

class Interp {
  constructor(host) {
    this.host = host || {}; this.global = new Env(); this.steps = 0; this.depth = 0; this.line = 0; this.maxSteps = 4e7; this.deadline = Infinity;
    this.tests = []; this.ext = { num: new Map(), str: new Map(), list: new Map(), map: new Map(), bool: new Map(), tuple: new Map() };
    this.canvas = this.host.canvas || new Canvas(); this.files = []; this.anim = null; this.mouse = { x: 0, y: 0, down: false, hit: false }; this.keys = new Set(); this.keyHit = new Set(); this.store = new Map(); this.bare = new Map();
    this.out = this.host.print || (s => { if (typeof process !== 'undefined') process.stdout.write(s); });
    this.rngState = (Date.now() ^ 0x9e3779b9) >>> 0;
    installBuiltins(this); this.builtinNames = new Set(this.global.m.keys()); this.trace = null;
  }
  err(msg, n, hint) { return new OnyxError(msg, n && n.line || this.line, 0, hint); }
  tick() { if (++this.steps > this.maxSteps) throw new OnyxError('this program ran too long (step limit reached) — is there an infinite loop?', this.line, 0, 'check your `while`/`loop` has a way to stop'); if ((this.steps & 0x3fff) === 0 && Date.now() > this.deadline) throw new OnyxError('this program ran longer than the time limit — is there an infinite loop?', this.line, 0, 'check your `while`/`loop` has a way to stop'); }
  userGlobals() { const out = []; for (const [k, c] of this.global.m) { if (this.builtinNames.has(k)) continue; const v = c.v; let show = ''; try { show = this.show(v, false); } catch (e) { show = '?'; } out.push({ name: k, type: this.typeOf(v), value: show.length > 120 ? show.slice(0, 120) + '…' : show, mut: c.mut }); } return out; }
  keyEvent(k, down) { k = String(k).toLowerCase(); if (down) { if (!this.keys.has(k)) this.keyHit.add(k); this.keys.add(k); } else this.keys.delete(k); }
  endFrame() { this.mouse.hit = false; this.keyHit.clear(); }
  begin(ms) { this.cs = []; this.steps = 0; this.deadline = Date.now() + (ms || 5000); }

  run(src, opts = {}) {
    this.begin(opts.timeout); const ast = parse(src); this.ast = ast;
    try {
      let v = this.evalBlockIn(ast, this.global);
      if (opts.autoMain !== false) { const m = this.global.get('main'); if (m && m.v instanceof Fn && !ast.body.some(s => s.k === 'Call' && s.f.k === 'Id' && s.f.name === 'main')) v = this.callFn(m.v, [], null, 0); }
      return v;
    } catch (e) {
      if (e instanceof RetSig) return e.v;
      if (e instanceof RangeError && /call stack/i.test(e.message)) throw new OnyxError('recursion went too deep (stack overflow)', this.line, 0, 'make sure your recursive function has a base case that stops');
      if (e instanceof OnyxError && !e.line) e.line = this.line;
      throw e;
    }
  }
  runTests() {
    const results = [];
    for (const t of this.tests) {
      this.begin(); try { this.evalBlockIn(t.node.body, new Env(t.env)); results.push({ name: t.node.name, ok: true }); }
      catch (e) { if (e instanceof OnyxError) results.push({ name: t.node.name, ok: false, error: e.message, line: e.line }); else throw e; }
    }
    return results;
  }

  // ---- declarations
  hoist(decls, env) {
    for (const d of decls) {
      if (d.k === 'Struct') env.def(d.name, new StructDef(d.name, d.fields, env), false);
      else if (d.k === 'Enum') this.defEnum(d, env);
      else if (d.k === 'Trait') env.def(d.name, new TraitDef(d.name, new Map(d.methods.map(m => [m.name, m]))), false);
    }
    for (const d of decls) if (d.k === 'Fn') env.def(d.name, this.mkFn(d, env), false);
    for (const d of decls) if (d.k === 'Impl') this.defImpl(d, env);
    for (const d of decls) if (d.k === 'Test') this.tests.push({ node: d, env });
  }
  mkFn(d, env) { return new Fn(d.name, d.params, d.body, env, d.ret, d.requires, d.ensures); }
  defEnum(d, env) {
    const def = new EnumDef(d.name); env.def(d.name, def, false);
    for (const v of d.variants) {
      def.variants.set(v.name, v.arity);
      const val = v.arity === 0 ? new Variant(def, v.name, []) : new VariantCtor(def, v.name, v.arity);
      const prev = this.bare.get(v.name);
      if (prev && prev !== d.name && !['Some', 'None', 'Ok', 'Err'].includes(v.name)) { const ex = env.get(v.name); const names = ex && ex.v instanceof Ambiguous ? [...ex.v.names, d.name] : [prev, d.name]; env.def(v.name, new Ambiguous(names), false); }
      else { this.bare.set(v.name, d.name); env.def(v.name, val, false); }
    }
  }
  extKey(name) { return NUMT[name]; }
  defImpl(d, env) {
    const c = env.get(d.target); let methods, def = null;
    if (c && (c.v instanceof StructDef || c.v instanceof EnumDef)) { def = c.v; methods = def.methods; }
    else { const k = this.extKey(d.target); if (!k) throw this.err(`I don't know a type called \`${d.target}\` to attach methods to`, d, 'declare it first with `struct` or `enum`'); methods = this.ext[k]; }
    const menv = new Env(env); if (def) menv.def('Self', def, false);
    const have = new Set();
    for (const m of d.methods) { methods.set(m.name, this.mkFn(m, menv)); have.add(m.name); }
    if (d.trait) {
      const tc = env.get(d.trait);
      if (tc && tc.v instanceof TraitDef) {
        const missing = [...tc.v.methods.values()].filter(m => !m.body && !have.has(m.name)).map(m => m.name);
        if (missing.length) throw this.err(`\`impl ${d.trait} for ${d.target}\` is missing: ${missing.join(', ')}`, d, `add fn ${missing[0]}(...) { ... } inside the impl`);
        for (const m of tc.v.methods.values()) if (m.body && !have.has(m.name)) methods.set(m.name, this.mkFn(m, menv));
        if (def) (def.traits ||= new Set()).add(d.trait);
      } else if (!['Display', 'Debug', 'Clone', 'Eq', 'PartialEq', 'Default', 'From', 'Iterator', 'Ord', 'PartialOrd', 'Hash', 'Drop', 'Add', 'Sub', 'Mul'].includes(d.trait)) throw this.err(`I don't know a trait called \`${d.trait}\``, d, 'declare it with `trait ' + d.trait + ' { ... }` first');
    }
  }

  evalBlockIn(b, env) {
    if (b.decls.length) this.hoist(b.decls, env);
    const body = b.body; let v;
    if (b.hasDefer) {
      env.defers = [];
      try { for (let i = 0; i < body.length; i++) { const s = body[i]; if (DECL.has(s.k)) { v = undefined; continue; } v = this.eval(s, env); } }
      finally { for (let i = env.defers.length - 1; i >= 0; i--) this.eval(env.defers[i], env); }
      return v;
    }
    if (this.rec) { for (let i = 0; i < body.length; i++) { const s = body[i]; if (DECL.has(s.k)) { v = undefined; continue; } v = this.eval(s, env); this.snap(s.line || this.line, env); } return v; }
    for (let i = 0; i < body.length; i++) { const s = body[i]; if (DECL.has(s.k)) { v = undefined; continue; } v = this.eval(s, env); }
    return v;
  }
  // time-travel recorder: after each statement, remember where we were and what every variable held
  snap(line, env) {
    const r = this.rec; if (r.length >= 3000) { r.full = true; return; }
    const vars = {}; let e = env, d = 0;
    while (e) { for (const [k, c] of e.m) { if (k in vars || this.builtinNames.has(k)) continue; const v = c.v; if (v instanceof Fn || v instanceof StructDef) continue; let t = ''; try { t = this.show(v, true); } catch (x) { t = '?'; } vars[k] = t.length > 80 ? t.slice(0, 80) + '…' : t; } e = e.p; d++; }
    r.push({ n: r.length, line, depth: this.depth, vars, out: this.host.outLen ? this.host.outLen() : 0 });
  }

  cond(v, what, n) { if (typeof v !== 'boolean') throw this.err(`${what} needs true or false, but got ${this.show(v, false)} (${this.typeOf(v)})`, n, typeof v === 'number' ? 'write a comparison, for example `x != 0`' : undefined); return v; }
  typeOf(v) {
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float'; if (typeof v === 'string') return 'str'; if (typeof v === 'boolean') return 'bool'; if (v === undefined) return 'unit';
    if (Array.isArray(v)) return 'list'; if (v instanceof Map) return 'map'; if (v instanceof Tuple) return 'tuple'; if (v instanceof Range) return 'range';
    if (v instanceof Fn || typeof v === 'function') return 'fn'; if (v instanceof Struct) return v.def.name; if (v instanceof Variant) return v.def.name; if (v instanceof StructDef) return 'struct'; if (v instanceof EnumDef) return 'enum'; return 'value';
  }
  tkey(v) { const t = this.typeOf(v); return t === 'int' || t === 'float' ? 'num' : t; }

  // ---- formatting
  show(v, top) {
    if (typeof v === 'string') return top ? v : JSON.stringify(v);
    if (typeof v === 'number') return fmtNum(v); if (typeof v === 'boolean') return String(v); if (v === undefined) return '()';
    if (Array.isArray(v)) return '[' + v.map(x => this.show(x, false)).join(', ') + ']';
    if (v instanceof Map) return '{' + [...v].map(([k, x]) => this.show(k, false) + ': ' + this.show(x, false)).join(', ') + '}';
    if (v instanceof Tuple) return '(' + v.a.map(x => this.show(x, false)).join(', ') + (v.a.length === 1 ? ',' : '') + ')';
    if (v instanceof Range) return (v.lo === null ? '' : fmtNum(v.lo)) + (v.incl ? '..=' : '..') + (v.hi === null ? '' : fmtNum(v.hi));
    if (v instanceof Variant || v instanceof Struct) {
      const m = v.def.methods.get('to_str'); if (m) return String(this.callFn(m, [v], null, 0));
      if (v instanceof Variant) return v.vals.length ? `${v.name}(${v.vals.map(x => this.show(x, false)).join(', ')})` : v.name;
      return `${v.def.name} { ${v.def.fields.map(f => f.name + ': ' + this.show(v.f[f.name], false)).join(', ')} }`;
    }
    if (v instanceof Fn) return `<fn ${v.name}>`; if (typeof v === 'function') return '<builtin fn>';
    if (v instanceof StructDef) return `<struct ${v.name}>`; if (v instanceof EnumDef) return `<enum ${v.name}>`; if (v instanceof Namespace) return `<module ${v.name}>`; if (v instanceof VariantCtor) return `<variant ${v.name}>`;
    return String(v);
  }
  pretty(v, ind = 0) {
    const one = this.show(v, false); if (one.length <= 60 || !(Array.isArray(v) || v instanceof Map || v instanceof Struct)) return one;
    const pad = '  '.repeat(ind + 1), end = '  '.repeat(ind);
    if (Array.isArray(v)) return '[\n' + v.map(x => pad + this.pretty(x, ind + 1)).join(',\n') + '\n' + end + ']';
    if (v instanceof Map) return '{\n' + [...v].map(([k, x]) => pad + this.show(k, false) + ': ' + this.pretty(x, ind + 1)).join(',\n') + '\n' + end + '}';
    return v.def.name + ' {\n' + v.def.fields.map(f => pad + f.name + ': ' + this.pretty(v.f[f.name], ind + 1)).join(',\n') + '\n' + end + '}';
  }
  fmtSpec(v, spec) {
    if (!spec) return this.show(v, true);
    if (spec === '?') return this.show(v, false); if (spec === '#?') return this.pretty(v);
    const m = SPEC.exec(spec); let [, , align, zero, width, comma, prec, type] = m; let s;
    if (type === '?') s = this.show(v, false);
    else if (typeof v === 'number') {
      if (type === 'x') s = Math.trunc(v).toString(16); else if (type === 'X') s = Math.trunc(v).toString(16).toUpperCase(); else if (type === 'b') s = Math.trunc(v).toString(2); else if (type === 'o') s = Math.trunc(v).toString(8);
      else if (type === 'e') s = v.toExponential(prec ? +prec.slice(1) : 3);
      else if (type === '%') s = (v * 100).toFixed(prec ? +prec.slice(1) : 0) + '%';
      else s = prec ? v.toFixed(+prec.slice(1)) : fmtNum(v);
      if (comma) { const [a, b] = s.split('.'); s = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : ''); }
    } else { s = this.show(v, true); if (prec) s = s.slice(0, +prec.slice(1)); }
    if (width) { const w = +width, num = typeof v === 'number'; if (s.length < w) { const al = align || (num ? '>' : '<'); if (zero && num) { const neg = s[0] === '-'; s = (neg ? '-' : '') + s.slice(neg ? 1 : 0).padStart(w - (neg ? 1 : 0), '0'); } else if (al === '<') s = s.padEnd(w); else if (al === '>') s = s.padStart(w); else { const t = w - s.length, l = Math.floor(t / 2); s = ' '.repeat(l) + s + ' '.repeat(t - l); } } }
    return s;
  }
  evalStr(n, env, pos) {
    let s = '', pi = 0;
    for (const p of n.parts) {
      if (typeof p === 'string') s += p;
      else if (p.pos) { if (!pos || pi >= pos.length) throw this.err('this string has more `{}` than values', n); s += this.fmtSpec(pos[pi++], p.spec); }
      else s += this.fmtSpec(this.eval(p.e, env), p.spec);
    }
    return s;
  }

  // ---- equality / order
  eq(a, b) {
    if (a === b) return true; if (typeof a !== typeof b) return false;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => this.eq(x, b[i]));
    if (a instanceof Tuple) return b instanceof Tuple && a.a.length === b.a.length && a.a.every((x, i) => this.eq(x, b.a[i]));
    if (a instanceof Map) return b instanceof Map && a.size === b.size && [...a].every(([k, v]) => b.has(k) && this.eq(v, b.get(k)));
    if (a instanceof Variant) return b instanceof Variant && a.def === b.def && a.name === b.name && a.vals.every((x, i) => this.eq(x, b.vals[i]));
    if (a instanceof Struct) return b instanceof Struct && a.def === b.def && a.def.fields.every(f => this.eq(a.f[f.name], b.f[f.name]));
    if (a instanceof Range) return b instanceof Range && a.lo === b.lo && a.hi === b.hi && a.incl === b.incl;
    return false;
  }
  cmp(a, b, n) {
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
    if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
    if (typeof a === 'boolean' && typeof b === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
    if (Array.isArray(a) && Array.isArray(b)) { for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = this.cmp(a[i], b[i], n); if (c) return c; } return a.length - b.length; }
    if (a instanceof Tuple && b instanceof Tuple) return this.cmp(a.a, b.a, n);
    throw this.err(`can't compare ${this.typeOf(a)} with ${this.typeOf(b)}`, n);
  }
  clone(v) {
    if (Array.isArray(v)) return v.map(x => this.clone(x)); if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, this.clone(x)]));
    if (v instanceof Tuple) return new Tuple(v.a.map(x => this.clone(x))); if (v instanceof Variant) return new Variant(v.def, v.name, v.vals.map(x => this.clone(x)));
    if (v instanceof Struct) { const f = Object.create(null); for (const k in v.f) f[k] = this.clone(v.f[k]); return new Struct(v.def, f); } return v;
  }
  toList(v, n) {
    if (Array.isArray(v)) return v; if (typeof v === 'string') return Array.from(v);
    if (v instanceof Range) { if (v.lo === null || v.hi === null) throw this.err('can\'t loop over an open-ended range here', n, 'give it an end, like 0..10'); const hi = v.incl ? v.hi : v.hi - 1; if (hi - v.lo > 1e7) throw this.err('this range is too big', n); const o = []; for (let i = v.lo; i <= hi; i++) o.push(i); return o; }
    if (v instanceof Map) return [...v].map(([k, x]) => new Tuple([k, x])); if (v instanceof Tuple) return v.a;
    throw this.err(`can't loop over a ${this.typeOf(v)}`, n, 'use a list, a range like 0..10, a string or a map');
  }
  checkType(v, ty, what, n) {
    const t = tyKey(ty.name); let ok = true;
    switch (t) {
      case 'int': ok = typeof v === 'number' && Number.isInteger(v); break; case 'float': case 'num': ok = typeof v === 'number'; break;
      case 'str': ok = typeof v === 'string'; break; case 'bool': ok = typeof v === 'boolean'; break; case 'list': ok = Array.isArray(v); break; case 'map': ok = v instanceof Map; break;
      case 'unit': ok = v === undefined; break; case 'fn': ok = v instanceof Fn || typeof v === 'function'; break; case 'tuple': ok = v instanceof Tuple; break;
      case 'Option': ok = v instanceof Variant && v.def === OptionDef; break; case 'Result': ok = v instanceof Variant && v.def === ResultDef; break;
      default: { const c = this.global.get(t); if (c && c.v instanceof StructDef) ok = v instanceof Struct && v.def === c.v; else if (c && c.v instanceof EnumDef) ok = v instanceof Variant && v.def === c.v; }
    }
    if (!ok) throw this.err(`${what} should be ${t}, but got ${this.show(v, false)} (${this.typeOf(v)})`, n);
  }

  // ---- patterns
  matchPat(p, v, env, mut = true) {
    switch (p.k) {
      case 'PWild': return true;
      case 'PBind': env.def(p.name, v, mut); return true;
      case 'PLit': return this.eq(v, p.v) || (p.v === undefined && v === undefined);
      case 'PRange': { if (typeof v !== typeof p.lo) return false; return v >= p.lo && (p.hi === undefined ? true : p.incl ? v <= p.hi : v < p.hi); }
      case 'PTuple': return v instanceof Tuple && v.a.length === p.items.length && p.items.every((q, i) => this.matchPat(q, v.a[i], env, mut));
      case 'PList': {
        if (!Array.isArray(v)) return false; const ri = p.items.findIndex(q => q.k === 'PRest');
        if (ri < 0) return v.length === p.items.length && p.items.every((q, i) => this.matchPat(q, v[i], env, mut));
        const bef = p.items.slice(0, ri), aft = p.items.slice(ri + 1); if (v.length < bef.length + aft.length) return false;
        if (!bef.every((q, i) => this.matchPat(q, v[i], env, mut))) return false; if (!aft.every((q, i) => this.matchPat(q, v[v.length - aft.length + i], env, mut))) return false;
        const rn = p.items[ri].name; if (rn) env.def(rn, v.slice(bef.length, v.length - aft.length), mut); return true;
      }
      case 'PCtor': {
        const name = p.path[p.path.length - 1];
        if (!(v instanceof Variant)) { const c = env.get(name); if (!c && !v) return false; return false; }
        if (v.name !== name || (p.path.length > 1 && v.def.name !== p.path[p.path.length - 2])) {
          if (!v.def.variants.has(name) && p.path.length === 1 && !env.get(name)) throw this.err(`I don't know a variant called \`${name}\``, p, didYouMean(name, [...v.def.variants.keys()]) ? `did you mean \`${didYouMean(name, [...v.def.variants.keys()])}\`?` : undefined);
          return false;
        }
        if (p.args.length !== v.vals.length) throw this.err(`\`${name}\` holds ${v.vals.length} value(s) but this pattern has ${p.args.length}`, p);
        return p.args.every((q, i) => this.matchPat(q, v.vals[i], env, mut));
      }
      case 'PName': {
        const name = p.path[p.path.length - 1];
        if (v instanceof Variant) { if (v.name === name && (p.path.length === 1 || v.def.name === p.path[p.path.length - 2])) return v.vals.length === 0; if (v.def.variants.has(name) || p.path.length > 1) return false; }
        const c = p.path.length === 1 ? env.get(name) : null;
        if (c) return this.eq(c.v, v);
        if (v instanceof Variant) throw this.err(`I don't know a variant called \`${name}\``, p, didYouMean(name, [...v.def.variants.keys()]) ? `did you mean \`${didYouMean(name, [...v.def.variants.keys()])}\`?` : undefined);
        return false;
      }
      case 'PStruct': {
        if (!(v instanceof Struct) || v.def.name !== p.name) return false;
        for (const f of p.fields) { if (!(f.name in v.f)) throw this.err(`${p.name} has no field \`${f.name}\``, p, didYouMean(f.name, v.def.fields.map(x => x.name)) ? `did you mean \`${didYouMean(f.name, v.def.fields.map(x => x.name))}\`?` : undefined); if (!this.matchPat(f.pat, v.f[f.name], env, mut)) return false; }
        return true;
      }
      case 'POr': return p.alts.some(a => this.matchPat(a, v, env, mut));
      case 'PAt': if (!this.matchPat(p.pat, v, env, mut)) return false; env.def(p.name, v, mut); return true;
    }
    throw this.err('bad pattern');
  }

  // ---- names / calls
  unknown(name, n, env) {
    const near = didYouMean(name, env.names());
    const rust = { Vec: 'use a list: [1, 2, 3]', String: 'strings are just `str` — write "text"', i32: 'ONYX has one number type', usize: 'ONYX has one number type' }[name];
    return this.err(`I don't know what \`${name}\` is`, n, near ? `did you mean \`${near}\`?` : rust || `declare it first, for example: let ${name} = ...`);
  }
  callValue(f, args, named, n) {
    if (f instanceof Fn) return this.callFn(f, args, named, n);
    if (typeof f === 'function') return f(...args);
    if (f instanceof VariantCtor) { if (args.length !== f.arity) throw this.err(`\`${f.name}\` holds ${f.arity} value(s) but you gave ${args.length}`, n); return new Variant(f.def, f.name, args); }
    if (f instanceof StructDef) return this.construct(f, args, named, n);
    throw this.err(`can't call a ${this.typeOf(f)} like a function`, n);
  }
  sig(f) { return `${f.name}(${f.params.map(p => p.name + (p.ty ? ': ' + p.ty.name : '') + (p.def ? ' = …' : '')).join(', ')})`; }
  callFn(f, args, named, n) {
    this.tick(); if (++this.depth > 1800) { this.depth = 0; throw new OnyxError('recursion went too deep (stack overflow)', this.line, 0, 'make sure your recursive function has a base case that stops'); }
    const env = new Env(f.env), ps = f.params;
    (this.cs || (this.cs = [])).push({ name: f.name || 'closure', line: n && n.line || this.line });
    const tr = this.trace; let rec = null; if (tr && tr.length < 500) { rec = { name: f.name || 'closure', depth: this.depth, line: n && n.line || this.line, args: args.map(a => { try { return this.show(a, false).slice(0, 40); } catch (e) { return '?'; } }), ret: undefined, err: null }; tr.push(rec); }
    try {
      if (args.length > ps.length) throw this.err(`${f.name} takes ${ps.length} argument(s) but you gave ${args.length}`, n, `its signature is ${this.sig(f)}`);
      if (named) for (const k in named) if (!ps.some(p => p.name === k)) throw this.err(`${f.name} has no parameter called \`${k}\``, n, didYouMean(k, ps.map(p => p.name)) ? `did you mean \`${didYouMean(k, ps.map(p => p.name))}\`?` : `its signature is ${this.sig(f)}`);
      for (let k = 0; k < ps.length; k++) {
        const p = ps[k]; let v;
        if (k < args.length) v = args[k]; else if (named && Object.prototype.hasOwnProperty.call(named, p.name)) v = named[p.name]; else if (p.def) v = this.eval(p.def, env);
        else throw this.err(`missing argument \`${p.name}\` when calling ${f.name}`, n, `its signature is ${this.sig(f)}`);
        if (p.ty) this.checkType(v, p.ty, `argument \`${p.name}\` of ${f.name}`, n);
        env.def(p.name, v, true);
      }
      if (f.requires) for (const r of f.requires) if (this.eval(r.e, env) !== true) throw new OnyxError(`contract broken: ${f.name} requires that its input is valid`, r.line, 0, 'the caller broke the `requires` rule on this line');
      let r;
      try { r = f.body.k === 'Block' ? this.evalBlockIn(f.body, env) : this.eval(f.body, env); } catch (e) { if (e instanceof RetSig) r = e.v; else throw e; }
      if (f.ret) this.checkType(r, f.ret, `the result of ${f.name}`, n);
      if (f.ensures && f.ensures.length) { env.def('result', r, false); for (const c of f.ensures) if (this.eval(c.e, env) !== true) throw new OnyxError(`contract broken: ${f.name} did not keep its promise`, c.line, 0, 'the function body violates the `ensures` rule on this line'); }
      if (rec) { try { rec.ret = this.show(r, false).slice(0, 60); } catch (e) { } }
      return r;
    } catch (e) { if (rec && !(e instanceof RetSig)) rec.err = e.message; if (e instanceof OnyxError && !e.frames) e.frames = this.cs.map(x => ({ name: x.name, line: x.line })); throw e; } finally { this.depth--; this.cs.pop(); }
  }
  construct(def, args, named, n) {
    const f = Object.create(null); const fs = def.fields;
    if (args.length > fs.length) throw this.err(`${def.name} has ${fs.length} field(s) but you gave ${args.length}`, n);
    fs.forEach((fd, i) => {
      let v; if (i < args.length) v = args[i]; else if (named && fd.name in named) v = named[fd.name]; else if (fd.def) v = this.eval(fd.def, def.env); else throw this.err(`missing field \`${fd.name}\` when creating ${def.name}`, n);
      if (fd.ty) this.checkType(v, fd.ty, `field \`${fd.name}\` of ${def.name}`, n); f[fd.name] = v;
    });
    if (named) for (const k in named) if (!fs.some(x => x.name === k)) throw this.err(`${def.name} has no field \`${k}\``, n, didYouMean(k, fs.map(x => x.name)) ? `did you mean \`${didYouMean(k, fs.map(x => x.name))}\`?` : undefined);
    return new Struct(def, f);
  }
  rootId(n) { while (n) { if (n.k === 'Id') return n.name; if (n.k === 'Field' || n.k === 'Index') n = n.o; else return null; } return null; }
  needMut(node, env, what) {
    const r = this.rootId(node); if (!r || r === 'self') return; const c = env.get(r);
    if (c && !c.mut) throw this.err(`can't ${what} because \`${r}\` is not mutable`, node, `declare it with: var ${r} = ...`);
  }
  evalArgs(n, env) {
    const args = n.args.map(a => this.eval(a, env)); let named = null;
    if (n.named && n.named.length) { named = Object.create(null); for (const x of n.named) named[x.name] = this.eval(x.e, env); }
    return [args, named];
  }
  callMethod(recv, name, args, named, n, env, soft) {
    let def = recv instanceof Struct || recv instanceof Variant ? recv.def : null;
    if (def) {
      const m = def.methods.get(name); if (m) return this.callFn(m, [recv, ...args], named, n);
      if (recv instanceof Struct && recv.f[name] !== undefined && (recv.f[name] instanceof Fn || typeof recv.f[name] === 'function')) return this.callValue(recv.f[name], args, named, n);
    }
    if (recv instanceof Namespace) { const m = recv.members[name]; if (m === undefined) { if (soft) return NF; throw this.err(`\`${recv.name}\` has no member called \`${name}\``, n, didYouMean(name, Object.keys(recv.members)) ? `did you mean \`${didYouMean(name, Object.keys(recv.members))}\`?` : undefined); } return this.callValue(m, args, named, n); }
    if (recv instanceof StructDef || recv instanceof EnumDef) { const m = recv.methods.get(name); if (m) return this.callFn(m, args, named, n); }
    const tk = this.tkey(recv);
    const ex = this.ext[tk] && this.ext[tk].get(name); if (ex) return this.callFn(ex, [recv, ...args], named, n);
    const tbl = this.BM[tk]; if (tbl && tbl[name]) {
      if (n && n.o && ((tk === 'list' && MUT_LIST.has(name)) || (tk === 'map' && MUT_MAP.has(name)))) this.needMut(n.o, env, `${name} on this ${tk}`);
      return tbl[name](recv, ...args);
    }
    if (recv instanceof Range && this.BM.list[name]) return this.BM.list[name](this.toList(recv, n), ...args);
    if (this.BM.any[name]) return this.BM.any[name](recv, ...args);
    if (env) { const g = env.get(name); if (g && (g.v instanceof Fn || typeof g.v === 'function')) return this.callValue(g.v, [recv, ...args], named, n); }
    if (soft) return NF;
    const all = [...Object.keys(this.BM[tk] || {}), ...Object.keys(this.BM.any), ...(def ? [...def.methods.keys()] : [])];
    const near = didYouMean(name, all);
    throw this.err(`${this.typeOf(recv)} has no method called \`${name}\``, n, near ? `did you mean \`${near}\`?` : undefined);
  }
  evalPath(n, env) {
    const [a, b] = n.parts; const c = env.get(a); if (!c) throw this.unknown(a, n, env); let v = c.v;
    for (let i = 1; i < n.parts.length; i++) {
      const nm = n.parts[i];
      if (v instanceof StructDef || v instanceof EnumDef) {
        const m = v.methods.get(nm); if (m) { v = m; continue; }
        if (v instanceof EnumDef && v.variants.has(nm)) { const ar = v.variants.get(nm); v = ar === 0 ? (v === OptionDef ? NONE : new Variant(v, nm, [])) : new VariantCtor(v, nm, ar); continue; }
        throw this.err(`\`${v.name}\` has no variant or function \`${nm}\``, n, didYouMean(nm, [...(v.variants ? v.variants.keys() : []), ...v.methods.keys()]) ? `did you mean \`${didYouMean(nm, [...(v.variants ? v.variants.keys() : []), ...v.methods.keys()])}\`?` : undefined);
      }
      if (v instanceof Namespace) { if (!(nm in v.members)) throw this.err(`\`${v.name}\` has no member \`${nm}\``, n); v = v.members[nm]; continue; }
      throw this.err(`can't use \`::\` on ${this.typeOf(v)}`, n);
    }
    return v;
  }
  binop(op, l, r, n) {
    switch (op) {
      case '+':
        if (typeof l === 'number' && typeof r === 'number') return l + r; if (typeof l === 'string') return l + this.show(r, true);
        if (Array.isArray(l) && Array.isArray(r)) return l.concat(r);
        throw this.err(`can't add ${this.typeOf(l)} and ${this.typeOf(r)}`, n, 'to build text, use interpolation: "{a}{b}"'); break;
      case '-': case '/': case '%': case '**':
        if (typeof l !== 'number' || typeof r !== 'number') throw this.err(`\`${op}\` needs two numbers, but got ${this.typeOf(l)} and ${this.typeOf(r)}`, n);
        if (op === '-') return l - r; if (op === '**') return Math.pow(l, r);
        if (r === 0) throw this.err('division by zero', n, 'check the divisor before dividing'); return op === '/' ? l / r : ((l % r) + r) % r;
      case '*':
        if (typeof l === 'number' && typeof r === 'number') return l * r; if (typeof l === 'string' && typeof r === 'number') return l.repeat(Math.max(0, r));
        if (Array.isArray(l) && typeof r === 'number') { let o = []; for (let i = 0; i < r; i++) o = o.concat(l); return o; }
        throw this.err(`can't multiply ${this.typeOf(l)} by ${this.typeOf(r)}`, n);
      case '==': return this.eq(l, r); case '!=': return !this.eq(l, r);
      case '<': return this.cmp(l, r, n) < 0; case '>': return this.cmp(l, r, n) > 0; case '<=': return this.cmp(l, r, n) <= 0; case '>=': return this.cmp(l, r, n) >= 0;
      case 'in':
        if (Array.isArray(r)) return r.some(x => this.eq(x, l)); if (typeof r === 'string') return r.includes(l); if (r instanceof Map) return r.has(l);
        if (r instanceof Range) return typeof l === 'number' && (r.lo === null || l >= r.lo) && (r.hi === null || (r.incl ? l <= r.hi : l < r.hi));
        throw this.err(`can't check \`in\` on a ${this.typeOf(r)}`, n);
    }
    throw this.err(`unknown operator ${op}`, n);
  }
  index(o, i, n) {
    if (Array.isArray(o) || typeof o === 'string') {
      const len = o.length;
      if (i instanceof Range) { let lo = i.lo === null ? 0 : i.lo, hi = i.hi === null ? len : (i.incl ? i.hi + 1 : i.hi); if (lo < 0) lo += len; if (hi < 0) hi += len; lo = Math.max(0, Math.min(len, lo)); hi = Math.max(lo, Math.min(len, hi)); return o.slice(lo, hi); }
      if (typeof i !== 'number' || !Number.isInteger(i)) throw this.err(`list positions must be whole numbers, got ${this.show(i, false)}`, n);
      const k = i < 0 ? i + len : i; if (k < 0 || k >= len) throw this.err(`position ${i} is outside this ${typeof o === 'string' ? 'string' : 'list'} (length ${len})`, n, len ? `valid positions are 0 to ${len - 1}, or -1 for the last` : 'it is empty'); return typeof o === 'string' ? Array.from(o)[k] : o[k];
    }
    if (o instanceof Map) { if (!o.has(i)) throw this.err(`the map has no key ${this.show(i, false)}`, n, `use .get(key) to get an Option, or .get_or(key, default)`); return o.get(i); }
    if (o instanceof Tuple) return o.a[i];
    throw this.err(`can't use [ ] on a ${this.typeOf(o)}`, n);
  }
  key(v, n) { if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v; throw this.err(`map keys must be strings, numbers or true/false, got ${this.typeOf(v)}`, n); }

  eval(n, env) {
    switch (n.k) {
      case 'Num': case 'Lit': return n.v;
      case 'Str': return this.evalStr(n, env, null);
      case 'Id': { const c = env.get(n.name); if (!c) throw this.unknown(n.name, n, env); if (c.v instanceof Ambiguous) throw this.err(`\`${n.name}\` exists in several enums (${c.v.names.join(', ')})`, n, `write ${c.v.names[0]}::${n.name}`); return c.v; }
      case 'Path': return this.evalPath(n, env);
      case 'List': return n.items.map(x => this.eval(x, env));
      case 'Map': { const m = new Map(); for (const e of n.entries) m.set(this.key(this.eval(e.key, env), n), this.eval(e.v, env)); return m; }
      case 'Tuple': return new Tuple(n.items.map(x => this.eval(x, env)));
      case 'Range': { const lo = n.lo ? this.eval(n.lo, env) : null, hi = n.hi ? this.eval(n.hi, env) : null; return new Range(lo, hi, n.incl); }
      case 'Comp': { const out = []; const go = (ci, e) => { if (ci === n.clauses.length) { out.push(this.eval(n.body, e)); return; } const c = n.clauses[ci]; for (const x of this.toList(this.eval(c.iter, e), n)) { this.tick(); const e2 = new Env(e); if (!this.matchPat(c.pat, x, e2)) continue; if (c.cond && !this.cond(this.eval(c.cond, e2), 'a comprehension `if`', n)) continue; go(ci + 1, e2); } }; go(0, env); return out; }
      case 'Lambda': return new Fn('<closure>', n.params, n.body, env, null, null, null);
      case 'Block': return this.evalBlockIn(n, new Env(env));
      case 'Nop': return undefined;
      case 'Defer': env.defers.push(n.e); return undefined;
      case 'Let': {
        const v = this.eval(n.init, env);
        if (n.ty) this.checkType(v, n.ty, 'this value', n);
        if (n.pat.k === 'PBind') { env.def(n.pat.name, v, n.mut); return undefined; }
        if (!this.matchPat(n.pat, v, env, n.mut)) throw this.err(`this value doesn't fit the pattern on the left: ${this.show(v, false)}`, n); return undefined;
      }
      case 'Assign': return this.assign(n, env);
      case 'Bin': {
        const op = n.op;
        if (op === '&&') { if (!this.cond(this.eval(n.l, env), '`and`', n)) return false; return this.cond(this.eval(n.r, env), '`and`', n); }
        if (op === '||') { if (this.cond(this.eval(n.l, env), '`or`', n)) return true; return this.cond(this.eval(n.r, env), '`or`', n); }
        if (op === '??') { const l = this.eval(n.l, env); if (l instanceof Variant && l.def === OptionDef) return l.name === 'Some' ? l.vals[0] : this.eval(n.r, env); if (l instanceof Variant && l.def === ResultDef) return l.name === 'Ok' ? l.vals[0] : this.eval(n.r, env); return l === undefined ? this.eval(n.r, env) : l; }
        if (op === '|>') return this.pipe(n, env);
        this.line = n.line; return this.binop(op, this.eval(n.l, env), this.eval(n.r, env), n);
      }
      case 'Neg': { const v = this.eval(n.e, env); if (typeof v !== 'number') throw this.err(`can't negate a ${this.typeOf(v)}`, n); return -v; }
      case 'Not': return !this.cond(this.eval(n.e, env), '`not`', n);
      case 'Cast': return this.cast(this.eval(n.e, env), n);
      case 'IsPat': { const v = this.eval(n.e, env); if (n.pat.k === 'PName' && v instanceof Variant && v.def.variants.has(n.pat.path[n.pat.path.length - 1])) return v.name === n.pat.path[n.pat.path.length - 1]; return this.matchPat(n.pat, v, new Env(env)); }
      case 'Try': {
        const v = this.eval(n.e, env);
        if (v instanceof Variant && v.def === OptionDef) { if (v.name === 'Some') return v.vals[0]; throw new RetSig(v); }
        if (v instanceof Variant && v.def === ResultDef) { if (v.name === 'Ok') return v.vals[0]; throw new RetSig(v); }
        throw this.err(`\`?\` only works on Option or Result values, but got ${this.typeOf(v)}`, n);
      }
      case 'If': {
        const c = n.cond;
        if (c.k === 'LetCond') { const e2 = new Env(env); if (this.matchPat(c.pat, this.eval(c.val, env), e2)) return this.evalBlockIn(n.then, e2); }
        else if (this.cond(this.eval(c, env), '`if`', n)) return this.evalBlockIn(n.then, new Env(env));
        if (n.els) return n.els.k === 'If' ? this.eval(n.els, env) : this.evalBlockIn(n.els, new Env(env));
        return undefined;
      }
      case 'While': {
        for (;;) {
          this.tick(); const e2 = new Env(env);
          if (n.cond.k === 'LetCond') { if (!this.matchPat(n.cond.pat, this.eval(n.cond.val, env), e2)) break; } else if (!this.cond(this.eval(n.cond, env), '`while`', n)) break;
          try { this.evalBlockIn(n.body, e2); } catch (e) { if (e instanceof BreakSig) break; if (e instanceof ContSig) continue; throw e; }
        }
        return undefined;
      }
      case 'Loop': for (;;) { this.tick(); try { this.evalBlockIn(n.body, new Env(env)); } catch (e) { if (e instanceof BreakSig) return e.v; if (e instanceof ContSig) continue; throw e; } }
      case 'For': {
        const it = this.eval(n.iter, env); this.line = n.line;
        const body = x => { const e2 = new Env(env); if (n.pat.k === 'PBind') e2.def(n.pat.name, x, true); else if (!this.matchPat(n.pat, x, e2)) throw this.err('the loop variable pattern doesn\'t fit this item', n); try { this.evalBlockIn(n.body, e2); } catch (e) { if (e instanceof BreakSig) return 1; if (e instanceof ContSig) return 0; throw e; } return 0; };
        if (it instanceof Range && it.lo !== null) { const hi = it.hi === null ? Infinity : it.incl ? it.hi : it.hi - 1; for (let i = it.lo; i <= hi; i++) { this.tick(); if (body(i)) break; } }
        else for (const x of this.toList(it, n).slice()) { this.tick(); if (body(x)) break; }
        return undefined;
      }
      case 'Match': {
        const v = this.eval(n.subject, env);
        for (const arm of n.arms) {
          const e2 = new Env(env); if (!this.matchPat(arm.pat, v, e2)) continue;
          if (arm.guard && !this.cond(this.eval(arm.guard, e2), 'a match guard', n)) continue;
          return arm.body.k === 'Block' ? this.evalBlockIn(arm.body, e2) : this.eval(arm.body, e2);
        }
        let hint; if (v instanceof Variant) { const cov = new Set(); for (const a of n.arms) { const p = a.pat; if (!a.guard && (p.k === 'PCtor' || p.k === 'PName')) cov.add(p.path[p.path.length - 1]); } const miss = [...v.def.variants.keys()].filter(x => !cov.has(x)); if (miss.length) hint = `add an arm for ${miss.join(', ')} or a catch-all \`_ => ...\``; }
        throw this.err(`no match arm fits the value ${this.show(v, false)}`, n, hint || 'add a catch-all arm: `_ => ...`');
      }
      case 'Return': throw new RetSig(n.e ? this.eval(n.e, env) : undefined);
      case 'Break': throw new BreakSig(n.e ? this.eval(n.e, env) : undefined);
      case 'Continue': throw new ContSig();
      case 'Call': {
        this.line = n.line; const fn = n.f; let args, named = null;
        const fi = fn.k === 'Id' ? FMT_IDX.get(fn.name) : undefined;
        if (fi !== undefined && n.args[fi] && n.args[fi].k === 'Str' && n.args[fi].parts.some(p => p.pos)) {
          args = n.args.slice(0, fi).map(a => this.eval(a, env)); const pos = n.args.slice(fi + 1).map(a => this.eval(a, env)); args.push(this.evalStr(n.args[fi], env, pos));
        } else [args, named] = this.evalArgs(n, env);
        if (fn.k === 'Id') {
          const c = env.get(fn.name);
          if (!c) { if (args.length) { const r = this.callMethod(args[0], fn.name, args.slice(1), named, n, env, true); if (r !== NF) return r; } throw this.unknown(fn.name, fn, env); }
          if (c.v instanceof Ambiguous) throw this.err(`\`${fn.name}\` exists in several enums`, n, `write ${c.v.names[0]}::${fn.name}`);
          return this.callValue(c.v, args, named, n);
        }
        return this.callValue(this.eval(fn, env), args, named, n);
      }
      case 'MCall': { const recv = this.eval(n.o, env); const [args, named] = this.evalArgs(n, env); this.line = n.line; return this.callMethod(recv, n.name, args, named, n, env); }
      case 'Field': {
        const o = this.eval(n.o, env); this.line = n.line;
        if (o instanceof Struct) { const v = o.f[n.name]; if (v !== undefined || n.name in o.f) return v; const m = o.def.methods.get(n.name); if (m) return (...a) => this.callFn(m, [o, ...a], null, n); throw this.err(`${o.def.name} has no field \`${n.name}\``, n, didYouMean(n.name, o.def.fields.map(f => f.name)) ? `did you mean \`${didYouMean(n.name, o.def.fields.map(f => f.name))}\`?` : `its fields are: ${o.def.fields.map(f => f.name).join(', ')}`); }
        if (o instanceof Tuple) { const i = +n.name; if (!(i >= 0 && i < o.a.length)) throw this.err(`this tuple has ${o.a.length} item(s)`, n); return o.a[i]; }
        if (o instanceof Namespace) { if (!(n.name in o.members)) throw this.err(`\`${o.name}\` has no member \`${n.name}\``, n, didYouMean(n.name, Object.keys(o.members)) ? `did you mean \`${didYouMean(n.name, Object.keys(o.members))}\`?` : undefined); return o.members[n.name]; }
        if (o instanceof Map && o.has(n.name)) return o.get(n.name);
        if (o instanceof StructDef || o instanceof EnumDef) { const m = o.methods.get(n.name); if (m) return m; }
        const r = this.callMethod(o, n.name, [], null, n, env, true); if (r !== NF) return r;
        throw this.err(`${this.typeOf(o)} has no field \`${n.name}\``, n);
      }
      case 'Index': { this.line = n.line; return this.index(this.eval(n.o, env), this.eval(n.i, env), n); }
      case 'StructLit': return this.structLit(n, env);
      case 'LetCond': throw this.err('`let` conditions only work directly inside `if` and `while`', n);
    }
    throw this.err(`internal: unknown node ${n.k}`, n);
  }
  structLit(n, env) {
    const def = this.eval(n.path, env); if (!(def instanceof StructDef)) throw this.err(`\`${n.path.name || n.path.parts.join('::')}\` is not a struct`, n);
    const base = n.base ? this.eval(n.base, env) : null; const f = Object.create(null); const given = new Map(n.fields.map(x => [x.name, x]));
    for (const g of given.keys()) if (!def.fields.some(x => x.name === g)) throw this.err(`${def.name} has no field \`${g}\``, n, didYouMean(g, def.fields.map(x => x.name)) ? `did you mean \`${didYouMean(g, def.fields.map(x => x.name))}\`?` : `its fields are: ${def.fields.map(x => x.name).join(', ')}`);
    for (const fd of def.fields) {
      let v; if (given.has(fd.name)) v = this.eval(given.get(fd.name).value, env); else if (base instanceof Struct && base.def === def) v = base.f[fd.name]; else if (fd.def) v = this.eval(fd.def, def.env); else throw this.err(`missing field \`${fd.name}\` when creating ${def.name}`, n, `add ${fd.name}: ... or give it a default in the struct`);
      if (fd.ty) this.checkType(v, fd.ty, `field \`${fd.name}\` of ${def.name}`, n); f[fd.name] = v;
    }
    return new Struct(def, f);
  }
  pipe(n, env) {
    const lv = this.eval(n.l, env), r = n.r; this.line = n.line;
    if (r.k === 'Call') {
      const [a, named] = this.evalArgs(r, env), args = [lv, ...a];
      if (r.f.k === 'Id' && !env.get(r.f.name)) return this.callMethod(lv, r.f.name, a, named, r, env);
      return this.callValue(this.eval(r.f, env), args, named, r);
    }
    if (r.k === 'Id' && !env.get(r.name)) return this.callMethod(lv, r.name, [], null, r, env);
    return this.callValue(this.eval(r, env), [lv], null, r);
  }
  cast(v, n) {
    const t = tyKey(n.ty.name);
    if (t === 'int') { if (typeof v === 'string') { const x = Number(v); if (Number.isNaN(x)) throw this.err(`can't turn ${JSON.stringify(v)} into a number`, n); return Math.trunc(x); } if (typeof v === 'boolean') return v ? 1 : 0; return Math.trunc(v); }
    if (t === 'float' || t === 'num') { if (typeof v === 'string') { const x = Number(v); if (Number.isNaN(x)) throw this.err(`can't turn ${JSON.stringify(v)} into a number`, n); return x; } return typeof v === 'boolean' ? (v ? 1 : 0) : v; }
    if (t === 'str') return this.show(v, true);
    if (t === 'bool') { if (typeof v === 'string') { const w = v.trim().toLowerCase(); if (['true', 'yes', 'y', 'on', '1'].includes(w)) return true; if (['false', 'no', 'n', 'off', '0', ''].includes(w)) return false; throw this.err(`can't turn ${JSON.stringify(v)} into true/false`, n, 'use "true", "false", "yes" or "no"'); } return !!v; }
    if (t === 'list') return this.toList(v, n).slice();
    if (t === 'chars') return Array.from(this.show(v, true)); if (t === 'words') return this.show(v, true).split(/\s+/).filter(Boolean);
    if (t === 'hex') return Math.trunc(v).toString(16); if (t === 'bin' || t === 'binary') return Math.trunc(v).toString(2); if (t === 'octal') return Math.trunc(v).toString(8);
    if (t === 'roman') return this.BM.num.to_roman(v); if (t === 'json') return this.global.get('json').v.members.encode(v);
    if (t === 'map') { if (v instanceof Map) return v; if (Array.isArray(v)) return this.BM.list.to_map(v); }
    throw this.err(`can't convert to ${n.ty.name}`, n, 'you can use: int, float, str, bool, list');
  }
  assign(n, env) {
    const t = n.target; this.line = n.line; let val = this.eval(n.value, env);
    if (n.op !== '=') val = this.binop(n.op[0], this.eval(t, env), val, n);
    if (t.k === 'Id') {
      const c = env.get(t.name); if (!c) throw this.unknown(t.name, t, env);
      if (!c.mut) throw this.err(`can't change \`${t.name}\` because it is not mutable`, n, `declare it with: var ${t.name} = ...`);
      c.v = val; return undefined;
    }
    if (t.k === 'Field') {
      const o = this.eval(t.o, env); this.needMut(t.o, env, `change \`${t.name}\``);
      if (o instanceof Struct) { if (!(t.name in o.f)) throw this.err(`${o.def.name} has no field \`${t.name}\``, n, didYouMean(t.name, o.def.fields.map(f => f.name)) ? `did you mean \`${didYouMean(t.name, o.def.fields.map(f => f.name))}\`?` : undefined); const fd = o.def.fields.find(f => f.name === t.name); if (fd.ty) this.checkType(val, fd.ty, `field \`${t.name}\``, n); o.f[t.name] = val; return undefined; }
      if (o instanceof Map) { o.set(t.name, val); return undefined; }
      throw this.err(`can't set a field on a ${this.typeOf(o)}`, n);
    }
    const o = this.eval(t.o, env), i = this.eval(t.i, env); this.needMut(t.o, env, 'change an item');
    if (Array.isArray(o)) { if (typeof i !== 'number') throw this.err('list positions must be numbers', n); const k = i < 0 ? i + o.length : i; if (k < 0 || k >= o.length) throw this.err(`position ${i} is outside this list (length ${o.length})`, n, 'use .push(x) to add to the end'); o[k] = val; return undefined; }
    if (o instanceof Map) { o.set(this.key(i, n), val); return undefined; }
    throw this.err(`can't assign into a ${this.typeOf(o)}`, n);
  }
  // PRNG
  rand() { let t = (this.rngState += 0x6D2B79F5) >>> 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
}

// ───────────────────────── builtins ─────────────────────────
function installBuiltins(I) {
  const G = (n, v) => I.global.def(n, v, false);
  const call = (f, ...a) => I.callValue(f, a, null, null);
  const bool = (v, w) => I.cond(v, w || 'this function', null);
  const need = (v, t, what) => { if (typeof v !== t) throw I.err(`${what} needs a ${t === 'number' ? 'number' : t}, but got ${I.show(v, false)} (${I.typeOf(v)})`); return v; };
  const panicErr = (m, h) => new OnyxError(m, I.line, 0, h);
  G('Option', OptionDef); G('Result', ResultDef);
  G('None', NONE); G('Some', new VariantCtor(OptionDef, 'Some', 1)); G('Ok', new VariantCtor(ResultDef, 'Ok', 1)); G('Err', new VariantCtor(ResultDef, 'Err', 1));
  I.bare.set('Some', 'Option'); I.bare.set('None', 'Option'); I.bare.set('Ok', 'Result'); I.bare.set('Err', 'Result');
  const out = s => I.out(s);
  const joinShow = a => a.map(x => I.show(x, true)).join(' ');
  G('print', (...a) => { out(joinShow(a) + '\n'); }); G('println', (...a) => { out(joinShow(a) + '\n'); }); G('write', (...a) => { out(joinShow(a)); });
  G('format', (...a) => joinShow(a)); G('pretty', v => I.pretty(v));
  G('panic', (...a) => { throw panicErr(a.length ? joinShow(a) : 'panic'); });
  G('todo', () => { throw panicErr('not done yet (todo)'); }); G('unreachable', () => { throw panicErr('this should never happen'); });
  G('assert', (c, ...m) => { if (c !== true) throw panicErr('assertion failed' + (m.length ? ': ' + joinShow(m) : ''), 'the condition was false'); });
  G('assert_eq', (a, b, ...m) => { if (!I.eq(a, b)) throw panicErr(`assertion failed: left ${I.show(a, false)} != right ${I.show(b, false)}` + (m.length ? ' — ' + joinShow(m) : '')); });
  G('assert_ne', (a, b) => { if (I.eq(a, b)) throw panicErr(`assertion failed: both sides are ${I.show(a, false)}`); });
  G('dbg', (...a) => { out('[dbg] ' + a.map(x => I.show(x, false)).join(', ') + '\n'); return a[0]; });
  G('type_of', v => I.typeOf(v)); G('clone', v => I.clone(v)); G('list', (...a) => a.length === 1 && !Array.isArray(a[0]) && a[0] !== undefined ? I.toList(a[0]).slice() : a.length === 1 ? a[0].slice() : a);
  G('len', v => typeof v === 'string' ? Array.from(v).length : Array.isArray(v) ? v.length : v instanceof Map ? v.size : v instanceof Range ? I.toList(v).length : v instanceof Tuple ? v.a.length : (() => { throw I.err(`len() doesn't work on ${I.typeOf(v)}`); })());
  G('str', (...a) => joinShow(a));
  G('int', v => { if (typeof v === 'string') { const x = Number(v.trim()); if (Number.isNaN(x) || v.trim() === '') throw I.err(`can't turn ${JSON.stringify(v)} into a number`, null, 'use "…".to_int() to get a Result you can handle'); return Math.trunc(x); } return Math.trunc(need(v, 'number', 'int()')); });
  G('float', v => { if (typeof v === 'string') { const x = Number(v.trim()); if (Number.isNaN(x) || v.trim() === '') throw I.err(`can't turn ${JSON.stringify(v)} into a number`); return x; } return need(v, 'number', 'float()'); });
  G('bool', v => !!v);
  G('range', (a, b, s) => { const o = []; let lo = 0, hi = a, st = s || 1; if (b !== undefined) { lo = a; hi = b; } if (st === 0) throw I.err('range step can\'t be 0'); if (Math.abs(hi - lo) / Math.abs(st) > 1e7) throw I.err('range is too big'); if (st > 0) for (let i = lo; i < hi; i += st) o.push(i); else for (let i = lo; i > hi; i += st) o.push(i); return o; });
  const mm = (f, name) => (...a) => { const l = a.length === 1 && Array.isArray(a[0]) ? a[0] : a; if (!l.length) throw I.err(`${name}() of nothing`); return l.reduce((x, y) => f(I.cmp(x, y)) ? x : y); };
  G('min', mm(c => c <= 0, 'min')); G('max', mm(c => c >= 0, 'max'));
  G('zip', (a, b) => a.slice(0, Math.min(a.length, b.length)).map((x, i) => new Tuple([x, b[i]]))); G('enumerate', l => I.toList(l).map((x, i) => new Tuple([i, x])));
  G('chr', n => String.fromCodePoint(n)); G('ord', s => s.codePointAt(0));
  G('some', v => Some(v));
  G('fill', (text, vars) => { let t = I.show(text, true); if (vars instanceof Map) for (const [k, v] of vars) t = t.split('{{' + k + '}}').join(I.show(v, true)); return t; });
  G('emit', (name, content) => { I.files.push({ name: String(name), content: typeof content === 'string' ? content : I.show(content, true) }); });
  G('animate', f => { I.anim = f; }); G('exit', () => { throw new RetSig(undefined); });
  G('sleep', () => undefined);

  // conversions
  const UNITS = { length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254 }, mass: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, oz: 0.028349523125, t: 1000 }, time: { s: 1, ms: 0.001, min: 60, h: 3600, hr: 3600, day: 86400, week: 604800 }, data: { b: 1, kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 }, volume: { l: 1, ml: 0.001, gal: 3.785411784, cup: 0.2365882365, floz: 0.0295735295625 }, speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, kn: 0.514444 } };
  const convert = (v, a, b) => {
    need(v, 'number', 'convert()'); a = String(a).toLowerCase(); b = String(b).toLowerCase();
    const T = { c: x => x, f: x => (x - 32) * 5 / 9, k: x => x - 273.15 }, F = { c: x => x, f: x => x * 9 / 5 + 32, k: x => x + 273.15 };
    if (T[a] && T[b]) return F[b](T[a](v));
    for (const cat in UNITS) { const u = UNITS[cat]; if (a in u && b in u) return v * u[a] / u[b]; }
    const all = [...Object.values(UNITS).flatMap(Object.keys), 'c', 'f', 'k'];
    throw I.err(`I can't convert from "${a}" to "${b}"`, null, didYouMean(a in all ? b : a, all) ? `did you mean "${didYouMean(all.includes(a) ? b : a, all)}"? Units I know: ${all.join(', ')}` : `units I know: ${all.join(', ')}`);
  };
  const toInt = v => { if (typeof v === 'string') { const x = Number(v.trim()); if (Number.isNaN(x) || v.trim() === '') throw I.err(`can't turn ${JSON.stringify(v)} into a number`, null, 'use "…".to_int() to get a Result you can handle'); return Math.trunc(x); } if (typeof v === 'boolean') return v ? 1 : 0; return Math.trunc(need(v, 'number', 'to_int()')); };
  G('convert', convert); G('to_int', toInt); G('to_float', v => typeof v === 'string' ? (Number.isNaN(Number(v)) || v.trim() === '' ? (() => { throw I.err(`can't turn ${JSON.stringify(v)} into a number`); })() : Number(v)) : typeof v === 'boolean' ? +v : need(v, 'number', 'to_float()'));
  G('to_str', v => I.show(v, true)); G('to_bool', v => I.cast(v, { ty: { name: 'bool' } })); G('to_list', v => I.toList(v).slice()); G('say', (...a) => { out(joinShow(a) + '\n'); });
  const ROM = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  const toRoman = n => { n = Math.trunc(n); if (n < 1 || n > 3999) throw I.err('roman numerals work for 1 to 3999'); let s = ''; for (const [v, r] of ROM) while (n >= v) { s += r; n -= v; } return s; };

  // numbers
  const N = {
    convert, to_hex: x => Math.trunc(x).toString(16), to_bin: x => Math.trunc(x).toString(2), to_octal: x => Math.trunc(x).toString(8), to_roman: toRoman, to_bool: x => x !== 0, to_list: x => [x],
    to_base: (x, b) => Math.trunc(x).toString(b), percent: (x, p) => x * p / 100, to_percent: (x, d = 0) => (x * 100).toFixed(d) + '%', to_money: (x, sym = '$') => (x < 0 ? '-' : '') + sym + Math.abs(x).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','), to_ordinal: x => { const n = Math.trunc(x), s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }, commas: x => I.fmtSpec(x, ','),
    abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, trunc: Math.trunc, sqrt: Math.sqrt, cbrt: Math.cbrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, exp: Math.exp, ln: Math.log, log2: Math.log2, log10: Math.log10,
    atan2: Math.atan2, pow: Math.pow, hypot: Math.hypot, sign: Math.sign, fract: x => x - Math.floor(x),
    min: (a, b) => Math.min(a, b), max: (a, b) => Math.max(a, b), clamp: (x, a, b) => Math.min(b, Math.max(a, x)), lerp: (a, b, t) => a + (b - a) * t,
    is_even: x => x % 2 === 0, is_odd: x => Math.abs(x % 2) === 1, is_int: x => Number.isInteger(x), is_nan: x => Number.isNaN(x),
    to_str: x => fmtNum(x), to_int: x => Math.trunc(x), to_float: x => x, round_to: (x, n) => { const k = Math.pow(10, n); return Math.round(x * k) / k; },
    div: (a, b) => { if (b === 0) throw I.err('division by zero'); return Math.floor(a / b); }, rem: (a, b) => a % b, radians: x => x * Math.PI / 180, degrees: x => x * 180 / Math.PI,
    times: (n, f) => { for (let i = 0; i < n; i++) call(f, i); }, between: (x, a, b) => x >= a && x <= b, fmt: (x, spec) => I.fmtSpec(x, spec), log: (x, b) => b === undefined ? Math.log(x) : Math.log(x) / Math.log(b),
    digits: x => String(Math.abs(Math.trunc(x))).split('').map(Number), factorial: n => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; }, gcd: (a, b) => { while (b) [a, b] = [b, a % b]; return Math.abs(a); },
    is_prime: n => { if (n < 2 || !Number.isInteger(n)) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; },
  };
  for (const k of ['abs', 'floor', 'ceil', 'round', 'sqrt', 'sin', 'cos', 'tan', 'exp', 'clamp', 'lerp', 'hypot', 'sign', 'atan2', 'pow', 'ln', 'factorial', 'gcd', 'is_prime']) G(k, N[k]);

  // strings
  const S = {
    len: s => Array.from(s).length, length: s => Array.from(s).length, size: s => Array.from(s).length, is_empty: s => s.length === 0, upper: s => s.toUpperCase(), lower: s => s.toLowerCase(), trim: s => s.trim(), trim_start: s => s.trimStart(), trim_end: s => s.trimEnd(),
    split: (s, sep) => sep === undefined ? s.split(/\s+/).filter(Boolean) : s.split(sep), lines: s => s.split(/\r?\n/), chars: s => Array.from(s), words: s => s.split(/\s+/).filter(Boolean),
    contains: (s, x) => s.includes(x), starts_with: (s, x) => s.startsWith(x), ends_with: (s, x) => s.endsWith(x), replace: (s, a, b) => s.split(a).join(b), repeat: (s, n) => s.repeat(n),
    reverse: s => Array.from(s).reverse().join(''), find: (s, x) => { const i = s.indexOf(x); return i < 0 ? NONE : Some(i); }, index_of: (s, x) => s.indexOf(x),
    slice: (s, a, b) => Array.from(s).slice(a, b).join(''), pad_left: (s, n, c = ' ') => s.padStart(n, c), pad_right: (s, n, c = ' ') => s.padEnd(n, c),
    center: (s, n, c = ' ') => { const t = Math.max(0, n - s.length), l = Math.floor(t / 2); return c.repeat(l) + s + c.repeat(t - l); },
    capitalize: s => s.charAt(0).toUpperCase() + s.slice(1), title: s => s.replace(/\b\w/g, c => c.toUpperCase()),
    to_int: s => { const x = Number(s.trim()); return s.trim() === '' || !Number.isInteger(x) ? Err(`"${s}" is not a whole number`) : Ok(x); }, to_float: s => { const x = Number(s.trim()); return s.trim() === '' || Number.isNaN(x) ? Err(`"${s}" is not a number`) : Ok(x); },
    from_hex: s => { const x = parseInt(s.replace(/^0x/i, ''), 16); return Number.isNaN(x) ? Err(`"${s}" is not hex`) : Ok(x); }, from_bin: s => { const x = parseInt(s.replace(/^0b/i, ''), 2); return Number.isNaN(x) || !/^[01]+$/.test(s.replace(/^0b/i, '')) ? Err(`"${s}" is not binary`) : Ok(x); }, from_json: s => I.global.get('json').v.members.decode(s), to_bool: s => I.cast(s, { ty: { name: 'bool' } }), to_list: s => Array.from(s), to_snake: s => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[\s-]+/g, '_').toLowerCase(), to_camel: s => s.toLowerCase().replace(/[_\s-]+(.)/g, (_, c) => c.toUpperCase()), to_kebab: s => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase(), to_title: s => s.replace(/\b\w/g, c => c.toUpperCase()),
    to_str: s => s, count: (s, x) => s.split(x).length - 1, is_numeric: s => s !== '' && /^\d+$/.test(s), is_alpha: s => s !== '' && /^\p{L}+$/u.test(s),
    strip_prefix: (s, p) => s.startsWith(p) ? Some(s.slice(p.length)) : NONE, strip_suffix: (s, p) => s.endsWith(p) ? Some(s.slice(0, s.length - p.length)) : NONE,
    split_once: (s, x) => { const i = s.indexOf(x); return i < 0 ? NONE : Some(new Tuple([s.slice(0, i), s.slice(i + x.length)])); }, fmt: (s, spec) => I.fmtSpec(s, spec), is_empty_or_blank: s => s.trim() === '', bytes: s => Array.from(new TextEncoder().encode(s)),
  };
  // lists
  const sortKey = (a, f) => a.map(x => [call(f, x), x]).sort((p, q) => I.cmp(p[0], q[0])).map(p => p[1]);
  const Lm = {
    len: a => a.length, length: a => a.length, size: a => a.length, count_all: a => a.length, is_empty: a => a.length === 0, add: (a, ...x) => { a.push(...x); }, push: (a, ...x) => { a.push(...x); }, pop: a => a.length ? Some(a.pop()) : NONE, insert: (a, i, x) => { a.splice(i, 0, x); }, remove: (a, i) => { if (i < 0 || i >= a.length) throw I.err(`position ${i} is outside this list (length ${a.length})`); return a.splice(i, 1)[0]; },
    clear: a => { a.length = 0; }, extend: (a, b) => { a.push(...b); }, append: (a, b) => { a.push(...b); }, swap: (a, i, j) => { [a[i], a[j]] = [a[j], a[i]]; }, truncate: (a, n) => { a.length = Math.min(a.length, n); }, fill: (a, v) => { a.fill(v); },
    retain: (a, f) => { const k = a.filter(x => bool(call(f, x), 'retain')); a.length = 0; a.push(...k); }, dedup: a => { const k = []; for (const x of a) if (!k.some(y => I.eq(x, y))) k.push(x); a.length = 0; a.push(...k); },
    first: a => a.length ? Some(a[0]) : NONE, last: a => a.length ? Some(a[a.length - 1]) : NONE, get: (a, i) => { const k = i < 0 ? i + a.length : i; return k >= 0 && k < a.length ? Some(a[k]) : NONE; },
    map: (a, f) => a.map(x => call(f, x)), filter: (a, f) => a.filter(x => bool(call(f, x), 'filter')), each: (a, f) => { a.forEach(x => call(f, x)); }, for_each: (a, f) => { a.forEach(x => call(f, x)); },
    reduce: (a, init, f) => { let acc = init; for (const x of a) acc = call(f, acc, x); return acc; }, fold: (a, init, f) => { let acc = init; for (const x of a) acc = call(f, acc, x); return acc; },
    sum: a => a.reduce((x, y) => x + need(y, 'number', 'sum()'), 0), product: a => a.reduce((x, y) => x * y, 1), mean: a => { if (!a.length) throw I.err('mean() of an empty list'); return a.reduce((x, y) => x + y, 0) / a.length; },
    min: a => { if (!a.length) throw I.err('min() of an empty list'); return a.reduce((x, y) => I.cmp(x, y) <= 0 ? x : y); }, max: a => { if (!a.length) throw I.err('max() of an empty list'); return a.reduce((x, y) => I.cmp(x, y) >= 0 ? x : y); },
    min_by: (a, f) => sortKey(a, f)[0], max_by: (a, f) => sortKey(a, f).pop(), sum_by: (a, f) => a.reduce((x, y) => x + call(f, y), 0),
    sort: a => { a.sort((x, y) => I.cmp(x, y)); }, sort_by: (a, f) => { const s = sortKey(a, f); a.length = 0; a.push(...s); }, sorted: a => a.slice().sort((x, y) => I.cmp(x, y)), sorted_by: (a, f) => sortKey(a, f),
    reverse: a => { a.reverse(); }, reversed: a => a.slice().reverse(), contains: (a, x) => a.some(y => I.eq(x, y)), index_of: (a, x) => { const i = a.findIndex(y => I.eq(x, y)); return i < 0 ? NONE : Some(i); },
    join: (a, sep = '') => a.map(x => I.show(x, true)).join(sep), any: (a, f) => a.some(x => bool(call(f, x))), all: (a, f) => a.every(x => bool(call(f, x))), find: (a, f) => { for (const x of a) if (bool(call(f, x))) return Some(x); return NONE; },
    count: (a, f) => f === undefined ? a.length : a.filter(x => bool(call(f, x))).length, flat_map: (a, f) => a.flatMap(x => call(f, x)), flatten: a => a.flat(), zip: (a, b) => a.slice(0, Math.min(a.length, b.length)).map((x, i) => new Tuple([x, b[i]])),
    enumerate: a => a.map((x, i) => new Tuple([i, x])), take: (a, n) => a.slice(0, n), skip: (a, n) => a.slice(n), take_while: (a, f) => { const o = []; for (const x of a) { if (!bool(call(f, x))) break; o.push(x); } return o; }, drop_while: (a, f) => { let i = 0; while (i < a.length && bool(call(f, a[i]))) i++; return a.slice(i); },
    chunks: (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }, windows: (a, n) => { const o = []; for (let i = 0; i + n <= a.length; i++) o.push(a.slice(i, i + n)); return o; },
    unique: a => { const k = []; for (const x of a) if (!k.some(y => I.eq(x, y))) k.push(x); return k; }, concat: (a, b) => a.concat(b), slice: (a, i, j) => a.slice(i, j), partition: (a, f) => { const t = [], u = []; for (const x of a) (bool(call(f, x)) ? t : u).push(x); return new Tuple([t, u]); },
    group_by: (a, f) => { const m = new Map(); for (const x of a) { const k = I.key(call(f, x)); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; }, rotate: (a, n) => { const k = ((n % a.length) + a.length) % a.length; const r = a.slice(k).concat(a.slice(0, k)); a.length = 0; a.push(...r); },
    to_list: a => a, step_by: (a, n) => a.filter((_, i) => i % n === 0), shuffle: a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(I.rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; },
    to_str: a => I.show(a, true), to_map: a => new Map(a.map(t => [I.key(t.a[0]), t.a[1]])), cycle: (a, n) => { let o = []; for (let i = 0; i < n; i++) o = o.concat(a); return o; }, last_n: (a, n) => a.slice(-n),
  };
  const M = {
    len: m => m.size, length: m => m.size, size: m => m.size, is_empty: m => m.size === 0, get: (m, k) => m.has(k) ? Some(m.get(k)) : NONE, get_or: (m, k, d) => m.has(k) ? m.get(k) : d, has: (m, k) => m.has(k), contains_key: (m, k) => m.has(k),
    insert: (m, k, v) => { m.set(I.key(k), v); }, set: (m, k, v) => { m.set(I.key(k), v); }, remove: (m, k) => { if (!m.has(k)) return NONE; const v = m.get(k); m.delete(k); return Some(v); }, clear: m => { m.clear(); }, extend: (m, o) => { for (const [k, v] of o) m.set(k, v); },
    keys: m => [...m.keys()], values: m => [...m.values()], entries: m => [...m].map(([k, v]) => new Tuple([k, v])), items: m => [...m].map(([k, v]) => new Tuple([k, v])), to_list: m => [...m].map(([k, v]) => new Tuple([k, v])),
    each: (m, f) => { for (const [k, v] of [...m]) call(f, k, v); }, map_values: (m, f) => new Map([...m].map(([k, v]) => [k, call(f, v)])), filter: (m, f) => new Map([...m].filter(([k, v]) => bool(call(f, k, v)))), merge: (m, o) => new Map([...m, ...o]),
    update: (m, k, d, f) => { m.set(k, call(f, m.has(k) ? m.get(k) : d)); }, to_str: m => I.show(m, true),
  };
  const Opt = {
    is_some: o => o.name === 'Some', is_none: o => o.name === 'None',
    unwrap: o => { if (o.name === 'None') throw panicErr('called unwrap() on None', 'use `?? default`, `.unwrap_or(x)` or a `match`'); return o.vals[0]; },
    expect: (o, m) => { if (o.name === 'None') throw panicErr(String(m)); return o.vals[0]; }, unwrap_or: (o, d) => o.name === 'Some' ? o.vals[0] : d, unwrap_or_else: (o, f) => o.name === 'Some' ? o.vals[0] : call(f),
    map: (o, f) => o.name === 'Some' ? Some(call(f, o.vals[0])) : o, and_then: (o, f) => o.name === 'Some' ? call(f, o.vals[0]) : o, or: (o, d) => o.name === 'Some' ? o : d, or_else: (o, f) => o.name === 'Some' ? o : call(f),
    ok_or: (o, e) => o.name === 'Some' ? Ok(o.vals[0]) : Err(e), filter: (o, f) => o.name === 'Some' && bool(call(f, o.vals[0])) ? o : NONE, if_some: (o, f) => { if (o.name === 'Some') call(f, o.vals[0]); },
    to_list: o => o.name === 'Some' ? [o.vals[0]] : [],
  };
  const Res = {
    is_ok: r => r.name === 'Ok', is_err: r => r.name === 'Err',
    unwrap: r => { if (r.name === 'Err') throw panicErr('called unwrap() on an Err: ' + I.show(r.vals[0], false), 'handle the error with a `match` or `?`'); return r.vals[0]; },
    expect: (r, m) => { if (r.name === 'Err') throw panicErr(`${m}: ${I.show(r.vals[0], true)}`); return r.vals[0]; }, unwrap_or: (r, d) => r.name === 'Ok' ? r.vals[0] : d, unwrap_or_else: (r, f) => r.name === 'Ok' ? r.vals[0] : call(f, r.vals[0]),
    map: (r, f) => r.name === 'Ok' ? Ok(call(f, r.vals[0])) : r, map_err: (r, f) => r.name === 'Err' ? Err(call(f, r.vals[0])) : r, and_then: (r, f) => r.name === 'Ok' ? call(f, r.vals[0]) : r, or_else: (r, f) => r.name === 'Err' ? call(f, r.vals[0]) : r,
    ok: r => r.name === 'Ok' ? Some(r.vals[0]) : NONE, err: r => r.name === 'Err' ? Some(r.vals[0]) : NONE,
  };
  const R = { len: r => I.toList(r).length, contains: (r, x) => I.binop('in', x, r), step_by: (r, n) => I.toList(r).filter((_, i) => i % n === 0), rev: r => I.toList(r).slice().reverse(), to_list: r => I.toList(r) };
  const T = { len: t => t.a.length, to_list: t => t.a.slice() };
  const BOOLM = { to_str: b => String(b), then: (b, f) => b ? Some(call(f)) : NONE };
  const ANY = {
    to_str: v => I.show(v, true), to_json: (v, p) => I.global.get('json').v.members.encode(v, p), clone: v => I.clone(v), type_of: v => I.typeOf(v), pretty: v => I.pretty(v), debug: v => I.show(v, false), fmt: (v, s) => I.fmtSpec(v, s),
    tap: (v, f) => { call(f, v); return v; }, then_do: (v, f) => call(f, v), is_some: v => v !== undefined,
  };
  I.BM = { num: N, str: S, list: Lm, map: M, Option: Opt, Result: Res, range: R, tuple: T, bool: BOOLM, any: ANY };
  // list methods on strings? keep separate. Range gets list methods via fallback.

  // modules
  const ns = (name, members) => G(name, new Namespace(name, members));
  // ═══ FEATURE PACK (v2.1) — 100 additions ═══
  const W = (s) => Array.from(String(s).replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean));
  const nms = (a, w) => a.map(x => need(x, 'number', w));
  const srt = a => nms(a, 'sorting').slice().sort((x, y) => x - y);
  const hex2 = h => { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const toHex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const b64 = { enc: s => typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'), dec: s => typeof atob === 'function' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8') };
  const lev = (a, b) => { const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
  const combos = (a, k) => k === 0 ? [[]] : a.length < k ? [] : [...combos(a.slice(1), k - 1).map(c => [a[0], ...c]), ...combos(a.slice(1), k)];
  const perms = a => a.length <= 1 ? [a.slice()] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
  const freq = a => { const m = new Map(); for (const x of a) { const k = I.key(x); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const SPARK = '▁▂▃▄▅▆▇█';
  Object.assign(S, {
    // strings (24)
    snake_case: s => W(s).map(w => w.toLowerCase()).join('_'), kebab_case: s => W(s).map(w => w.toLowerCase()).join('-'),
    camel_case: s => W(s).map((w, i) => i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()).join(''), pascal_case: s => W(s).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(''),
    slugify: s => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
    truncate: (s, n, tail = '…') => Array.from(s).length <= n ? s : Array.from(s).slice(0, Math.max(0, n - Array.from(tail).length)).join('') + tail,
    wrap_text: (s, w = 60) => { const out = []; let line = ''; for (const word of s.split(/\s+/).filter(Boolean)) { if (line && (line + ' ' + word).length > w) { out.push(line); line = word; } else line = line ? line + ' ' + word : word; } if (line) out.push(line); return out.join('\n'); },
    is_palindrome: s => { const t = s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return t === Array.from(t).reverse().join(''); },
    is_upper: s => s !== '' && s === s.toUpperCase() && s !== s.toLowerCase(), is_lower: s => s !== '' && s === s.toLowerCase() && s !== s.toUpperCase(),
    swapcase: s => Array.from(s).map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join(''), remove_vowels: s => s.replace(/[aeiou]/gi, ''),
    word_count: s => s.split(/\s+/).filter(Boolean).length, levenshtein: (a, b) => lev(a, b), similarity: (a, b) => { const m = Math.max(a.length, b.length); return m ? 1 - lev(a, b) / m : 1; },
    indent: (s, n = 2) => s.split('\n').map(l => l ? ' '.repeat(n) + l : l).join('\n'),
    dedent: s => { const ls = s.split('\n'), m = Math.min(...ls.filter(l => l.trim()).map(l => l.match(/^ */)[0].length)); return isFinite(m) ? ls.map(l => l.slice(m)).join('\n') : s; },
    between: (s, a, b) => { const i = s.indexOf(a); if (i < 0) return NONE; const j = s.indexOf(b, i + a.length); return j < 0 ? NONE : Some(s.slice(i + a.length, j)); },
    reverse_words: s => s.split(/\s+/).reverse().join(' '), acronym: s => s.split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join(''), rot13: s => s.replace(/[a-z]/gi, c => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26)),
    to_base64: s => b64.enc(s), from_base64: s => { try { return Ok(b64.dec(s)); } catch (e) { return Err('not valid base64'); } }, squeeze: s => s.replace(/\s+/g, ' ').trim(),
    mask: (s, keep = 4, c = '*') => { const a = Array.from(s); return c.repeat(Math.max(0, a.length - keep)) + a.slice(-keep).join(''); },
    is_email: s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s), is_url: s => /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s),
    hash: s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0'); },
    char_codes: s => Array.from(s).map(c => c.codePointAt(0)), url_encode: s => encodeURIComponent(s), url_decode: s => { try { return decodeURIComponent(s); } catch (e) { return s; } },
    escape_html: s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), initials: s => s.split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join('.') + (s.trim() ? '.' : ''),
  });
  Object.assign(Lm, {
    // lists (26)
    median: a => { const s = srt(a), n = s.length; if (!n) throw I.err('median() of an empty list'); return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; },
    mode: a => { const f = freq(a); let best = NONE, c = 0; for (const [k, v] of f) if (v > c) { c = v; best = Some(k); } return best; },
    variance: a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length; }, stdev: a => Math.sqrt(Lm.variance(a)),
    spread: a => { const s = srt(a); return s.length ? s[s.length - 1] - s[0] : 0; }, percentile: (a, p) => { const s = srt(a), i = (s.length - 1) * p / 100, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); },
    partition: (a, f) => { const y = [], n = []; for (const x of a) (bool(call(f, x), 'partition') ? y : n).push(x); return new Tuple([y, n]); }, rotate: (a, n) => { if (!a.length) return []; const k = ((n % a.length) + a.length) % a.length; return a.slice(k).concat(a.slice(0, k)); },
    interleave: (a, b) => { const o = []; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (i < a.length) o.push(a[i]); if (i < b.length) o.push(b[i]); } return o; }, pairs: a => a.slice(1).map((x, i) => new Tuple([a[i], x])),
    combinations: (a, k) => combos(a, k), permutations: a => perms(a), cartesian: (a, b) => a.flatMap(x => b.map(y => new Tuple([x, y]))),
    transpose: a => a.length ? a[0].map((_, j) => a.map(r => r[j])) : [], sample: a => a.length ? Some(a[Math.floor(Math.random() * a.length)]) : NONE,
    running: (a, init, f) => { const o = []; let acc = init; for (const x of a) { acc = call(f, acc, x); o.push(acc); } return o; }, cumsum: a => { let s = 0; return a.map(x => s += x); }, diffs: a => a.slice(1).map((x, i) => x - a[i]),
    normalize: a => { const lo = Math.min(...a), hi = Math.max(...a); return a.map(x => hi === lo ? 0 : (x - lo) / (hi - lo)); }, frequencies: a => freq(a), find_all: (a, f) => a.map((x, i) => bool(call(f, x)) ? i : -1).filter(i => i >= 0),
    nth: (a, i) => { const k = i < 0 ? i + a.length : i; return k >= 0 && k < a.length ? Some(a[k]) : NONE; }, split_at: (a, i) => new Tuple([a.slice(0, i), a.slice(i)]), drop_last: (a, n = 1) => a.slice(0, Math.max(0, a.length - n)),
    argmax: a => a.length ? a.indexOf(Math.max(...a)) : -1, argmin: a => a.length ? a.indexOf(Math.min(...a)) : -1, flatten_deep: a => a.flat(Infinity), is_sorted: a => a.every((x, i) => !i || I.cmp(a[i - 1], x) <= 0),
    intersect: (a, b) => a.filter(x => b.some(y => I.eq(x, y))), union: (a, b) => Lm.unique(a.concat(b)), difference: (a, b) => a.filter(x => !b.some(y => I.eq(x, y))),
    binary_search: (a, x) => { let lo = 0, hi = a.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1, c = I.cmp(a[m], x); if (!c) return Some(m); c < 0 ? lo = m + 1 : hi = m - 1; } return NONE; },
    sparkline: a => { const lo = Math.min(...a), hi = Math.max(...a); return a.map(x => SPARK[hi === lo ? 3 : Math.round((x - lo) / (hi - lo) * 7)]).join(''); },
    histogram: (a, bins = 5) => { const lo = Math.min(...a), hi = Math.max(...a), w = (hi - lo) / bins || 1, o = Array(bins).fill(0); for (const x of a) o[Math.min(bins - 1, Math.floor((x - lo) / w))]++; return o; },
    moving_avg: (a, n) => a.map((_, i) => i + 1 < n ? NaN : a.slice(i + 1 - n, i + 1).reduce((x, y) => x + y, 0) / n).filter(x => !Number.isNaN(x)),
  });
  Object.assign(M, {
    // maps (7)
    invert: m => new Map([...m].map(([k, v]) => [I.key(v), k])), pick: (m, ks) => new Map([...m].filter(([k]) => ks.includes(k))), omit: (m, ks) => new Map([...m].filter(([k]) => !ks.includes(k))),
    count_where: (m, f) => [...m].filter(([k, v]) => bool(call(f, k, v))).length, max_key: m => { let b = NONE, bv = -Infinity; for (const [k, v] of m) if (v > bv) { bv = v; b = Some(k); } return b; },
    sorted_keys: m => [...m.keys()].sort((a, b) => I.cmp(a, b)), top: (m, n) => [...m].sort((a, b) => I.cmp(b[1], a[1])).slice(0, n).map(([k, v]) => new Tuple([k, v])),
  });
  const fibm = n => { let a = 0, b = 1; for (let i = 0; i < n; i++) [a, b] = [b, a + b]; return a; };
  Object.assign(N, {
    // numbers (16)
    lcm: (a, b) => a && b ? Math.abs(a * b) / N.gcd(a, b) : 0, fib: fibm, is_square: n => n >= 0 && Number.isInteger(Math.sqrt(n)), smoothstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); },
    sigmoid: x => 1 / (1 + Math.exp(-x)), sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, digit_sum: n => String(Math.abs(Math.trunc(n))).split('').reduce((x, y) => x + +y, 0),
    divisors: n => { const o = []; for (let i = 1; i <= n; i++) if (n % i === 0) o.push(i); return o; }, prime_factors: n => { const o = []; for (let p = 2; p * p <= n; p++) while (n % p === 0) { o.push(p); n /= p; } if (n > 1) o.push(n); return o; },
    binomial: (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); }, modulo: (a, b) => ((a % b) + b) % b, collatz: n => { let s = 0; while (n > 1 && s < 1e6) { n = n % 2 ? 3 * n + 1 : n / 2; s++; } return s; },
    is_perfect: n => n > 1 && N.divisors(n).slice(0, -1).reduce((x, y) => x + y, 0) === n, clamp01: x => Math.min(1, Math.max(0, x)), to_words: n => { const o = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], t = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']; const f = n => n < 20 ? o[n] : n < 100 ? t[Math.floor(n / 10)] + (n % 10 ? '-' + o[n % 10] : '') : n < 1000 ? o[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + f(n % 100) : '') : n < 1e6 ? f(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + f(n % 1000) : '') : String(n); n = Math.trunc(n); return n < 0 ? 'minus ' + f(-n) : f(n); },
  });
  for (const k of ['lcm', 'fib', 'is_square', 'smoothstep', 'sigmoid', 'sinh', 'cosh', 'tanh', 'digit_sum', 'divisors', 'prime_factors', 'binomial', 'modulo', 'collatz', 'is_perfect', 'clamp01', 'to_words']) G(k, N[k]);
  // higher-order helpers (7)
  G('compose', (...fs) => (x) => fs.reduceRight((v, f) => call(f, v), x));
  G('pipe', (x, ...fs) => fs.reduce((v, f) => call(f, v), x));
  G('memoize', f => { const c = new Map(); return (...a) => { const k = JSON.stringify(a.map(x => I.show(x, true))); if (!c.has(k)) c.set(k, call(f, ...a)); return c.get(k); }; });
  G('bench', (f, n = 1) => { const t = performance.now(); for (let i = 0; i < n; i++) call(f); return (performance.now() - t) / n; });
  G('once', f => { let d = false, v; return (...a) => { if (!d) { d = true; v = call(f, ...a); } return v; }; });
  G('tap', (x, f) => { call(f, x); return x; });
  G('repeat', (n, f) => { const o = []; for (let i = 0; i < n; i++) o.push(call(f, i)); return o; });
  // namespaces
  const pd2 = n => String(n).padStart(2, '0'), DAYS2 = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONS2 = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  ns('date', { // 9
    today: () => { const d = new Date(); return `${d.getFullYear()}-${pd2(d.getMonth() + 1)}-${pd2(d.getDate())}`; }, parse: s => { const t = Date.parse(s); return Number.isNaN(t) ? Err(`"${s}" is not a date`) : Ok(t / 1000); },
    format: (ts, p = 'YYYY-MM-DD HH:mm') => { const d = new Date(ts * 1000); return p.replace(/YYYY|MMMM|MM|DD|dddd|HH|mm|ss/g, m => ({ YYYY: d.getFullYear(), MMMM: MONS2[d.getMonth()], MM: pd2(d.getMonth() + 1), DD: pd2(d.getDate()), dddd: DAYS2[d.getDay()], HH: pd2(d.getHours()), mm: pd2(d.getMinutes()), ss: pd2(d.getSeconds()) }[m])); },
    add_days: (ts, n) => ts + n * 86400, diff_days: (a, b) => Math.round((b - a) / 86400), weekday: ts => DAYS2[new Date(ts * 1000).getDay()], is_leap: y => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0), days_in_month: (y, m) => new Date(y, m, 0).getDate(), month_name: m => MONS2[(m - 1 + 12) % 12],
  });
  ns('colors', { // 9
    mix: (a, b, t = 0.5) => { const x = hex2(a), y = hex2(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); }, lighten: (c, t = 0.2) => toHex(hex2(c).map(v => v + (255 - v) * t)), darken: (c, t = 0.2) => toHex(hex2(c).map(v => v * (1 - t))),
    invert: c => toHex(hex2(c).map(v => 255 - v)), contrast: c => { const [r, g, b] = hex2(c); return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#000000' : '#ffffff'; }, to_rgb: c => hex2(c), from_rgb: (r, g, b) => toHex([r, g, b]),
    palette: (n, s = 70, l = 60) => Array.from({ length: n }, (_, i) => `hsl(${Math.round(i * 360 / n)},${s}%,${l}%)`), random: () => toHex([0, 0, 0].map(() => Math.random() * 256)), gradient: (a, b, n) => Array.from({ length: n }, (_, i) => toHex(hex2(a).map((v, k) => v + (hex2(b)[k] - v) * (n < 2 ? 0 : i / (n - 1))))),
  });
  const V = (a, b, f) => new Tuple([f(a.a[0], b.a[0]), f(a.a[1], b.a[1])]), vv = v => v instanceof Tuple ? v : new Tuple(v);
  ns('vec', { // 10
    add: (a, b) => V(vv(a), vv(b), (x, y) => x + y), sub: (a, b) => V(vv(a), vv(b), (x, y) => x - y), scale: (a, k) => new Tuple(vv(a).a.map(x => x * k)), dot: (a, b) => vv(a).a[0] * vv(b).a[0] + vv(a).a[1] * vv(b).a[1], len: a => Math.hypot(...vv(a).a),
    norm: a => { const l = Math.hypot(...vv(a).a) || 1; return new Tuple(vv(a).a.map(x => x / l)); }, dist: (a, b) => Math.hypot(vv(a).a[0] - vv(b).a[0], vv(a).a[1] - vv(b).a[1]), angle: a => Math.atan2(vv(a).a[1], vv(a).a[0]),
    rotate: (a, r) => new Tuple([vv(a).a[0] * Math.cos(r) - vv(a).a[1] * Math.sin(r), vv(a).a[0] * Math.sin(r) + vv(a).a[1] * Math.cos(r)]), lerp: (a, b, t) => V(vv(a), vv(b), (x, y) => x + (y - x) * t),
  });
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  ns('rng', { // 8
    int: (a, b) => a + Math.floor(Math.random() * (b - a + 1)), float: (a = 0, b = 1) => a + Math.random() * (b - a), chance: p => Math.random() < p, normal: (m = 0, s = 1) => m + gauss() * s,
    pick: a => a.length ? a[Math.floor(Math.random() * a.length)] : (() => { throw I.err('rng.pick() of an empty list'); })(), dice: (n, sides = 6) => { let t = 0; for (let i = 0; i < n; i++) t += 1 + Math.floor(Math.random() * sides); return t; },
    weighted: (items, w) => { let r = Math.random() * w.reduce((x, y) => x + y, 0); for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items[items.length - 1]; }, uuid: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }),
  });
  ns('bits', { band: (a, b) => a & b, bor: (a, b) => a | b, xor: (a, b) => a ^ b, bxor: (a, b) => a ^ b, bnot: a => ~a, shl: (a, n) => a << n, shr: (a, n) => a >> n, popcount: a => { let c = 0; a = a >>> 0; while (a) { c += a & 1; a >>>= 1; } return c; }, test: (a, i) => ((a >> i) & 1) === 1, set: (a, i) => a | (1 << i), clear: (a, i) => a & ~(1 << i) }); // 10
  // pretty text output (6)
  const rowsOf = rows => rows.map(r => (r instanceof Tuple ? r.a : Array.isArray(r) ? r : [r]).map(c => I.show(c, true)));
  G('table', (rows, head) => { const R = rowsOf(rows); if (head) R.unshift(rowsOf([head])[0]); const w = R[0] ? R[0].map((_, j) => Math.max(...R.map(r => Array.from(r[j] || '').length))) : [], line = (l, m, r) => l + w.map(x => '─'.repeat(x + 2)).join(m) + r; const row = r => '│' + w.map((x, j) => ' ' + (r[j] || '').padEnd(x) + ' ').join('│') + '│'; const out = [line('┌', '┬', '┐'), row(R[0] || [])]; if (head) out.push(line('├', '┼', '┤')); R.slice(1).forEach(r => out.push(row(r))); out.push(line('└', '┴', '┘')); return out.join('\n'); });
  G('bar', (v, max = 1, w = 20) => { const f = Math.max(0, Math.min(w, Math.round(v / max * w))); return '█'.repeat(f) + '░'.repeat(w - f); });
  G('banner', t => { const s = I.show(t, true), l = '═'.repeat(Array.from(s).length + 2); return `╔${l}╗\n║ ${s} ║\n╚${l}╝`; });
  G('chart', (data, w = 30) => { const e = data instanceof Map ? [...data] : data.map(t => t instanceof Tuple ? t.a : t), mx = Math.max(...e.map(x => x[1])), kw = Math.max(...e.map(x => String(x[0]).length)); return e.map(([k, v]) => String(k).padEnd(kw) + ' │' + '█'.repeat(Math.round(v / (mx || 1) * w)) + ' ' + fmtNum(v)).join('\n'); });
  G('progress', (v, max = 100, w = 20) => '[' + '#'.repeat(Math.round(Math.min(1, v / max) * w)).padEnd(w, '.') + '] ' + Math.round(v / max * 100) + '%');
  G('box', t => { const ls = I.show(t, true).split('\n'), w = Math.max(...ls.map(l => Array.from(l).length)); return ['┌' + '─'.repeat(w + 2) + '┐', ...ls.map(l => '│ ' + l.padEnd(w) + ' │'), '└' + '─'.repeat(w + 2) + '┘'].join('\n'); });
  {
  // ═══ INVENTIONS PACK (v3.0) — language-level building blocks ═══
  const NS = (name, m) => new Namespace(name, Object.assign({ to_str: () => `<${name}>` }, m));
  const J = (v) => I.show(v, true), tup = (...a) => new Tuple(a), L = (m) => m instanceof Map ? [...m] : m;
  // reactive values
  G('signal', v => { const subs = []; const s = NS('signal', { get: () => v, peek: () => v, set: x => { if (!I.eq(v, x)) { v = x; subs.slice().forEach(f => call(f, v)); } return v; }, update: f => s.members.set(call(f, v)), on: f => { subs.push(f); return NONE; }, to_str: () => `signal(${J(v)})` }); s.members.set = s.members.set; return s; });
  G('computed', f => NS('computed', { get: () => call(f), to_str: () => 'computed(' + J(call(f)) + ')' }));
  G('undoable', v => { let past = [], fut = []; return NS('undoable', { get: () => v, set: x => { past.push(v); fut = []; v = x; return v; }, undo: () => { if (past.length) { fut.push(v); v = past.pop(); } return v; }, redo: () => { if (fut.length) { past.push(v); v = fut.pop(); } return v; }, can_undo: () => past.length > 0, can_redo: () => fut.length > 0, history: () => past.concat([v]) }); });
  G('lazy', f => { let done = false, val; return NS('lazy', { force: () => { if (!done) { val = call(f); done = true; } return val; }, is_forced: () => done }); });
  // lazy streams
  const stream = gen => NS('stream', { take: n => { const o = []; const it = gen(); for (let i = 0; i < n; i++) { const r = it.next(); if (r.done) break; o.push(r.value); } return o; }, map: f => stream(function* () { for (const x of gen()) yield call(f, x); }), filter: f => stream(function* () { for (const x of gen()) if (bool(call(f, x))) yield x; }), take_while: f => { const o = []; for (const x of gen()) { if (!bool(call(f, x))) break; o.push(x); } return o; }, first: f => { for (const x of gen()) if (f === undefined || bool(call(f, x))) return Some(x); return NONE; }, skip: n => stream(function* () { let i = 0; for (const x of gen()) if (i++ >= n) yield x; }) });
  G('iterate', (x, f) => stream(function* () { let v = x; while (true) { yield v; v = call(f, v); } }));
  G('naturals', (from = 0) => stream(function* () { let i = from; while (true) yield i++; }));
  G('cycle_of', a => stream(function* () { let i = 0; while (a.length) yield a[i++ % a.length]; }));
  // exact numbers
  const gcdb = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
  const ratio = (n, d) => { n = BigInt(n); d = BigInt(d); if (d === 0n) throw I.err('ratio with zero denominator'); if (d < 0n) { n = -n; d = -d; } const g = gcdb(n, d) || 1n; n /= g; d /= g; const r = NS('ratio', { n: Number(n), d: Number(d), add: o => ratio(n * BigInt(o.members.d) + BigInt(o.members.n) * d, d * BigInt(o.members.d)), sub: o => ratio(n * BigInt(o.members.d) - BigInt(o.members.n) * d, d * BigInt(o.members.d)), mul: o => ratio(n * BigInt(o.members.n), d * BigInt(o.members.d)), div: o => ratio(n * BigInt(o.members.d), d * BigInt(o.members.n)), to_float: () => Number(n) / Number(d), to_str: () => d === 1n ? String(n) : `${n}/${d}`, cmp: o => Number(n * BigInt(o.members.d) - BigInt(o.members.n) * d) }); return r; };
  G('ratio', (n, d = 1) => ratio(Math.trunc(n), Math.trunc(d)));
  const bigw = b => NS('big', { add: o => bigw(b + B(o)), sub: o => bigw(b - B(o)), mul: o => bigw(b * B(o)), div: o => { if (B(o) === 0n) throw I.err('division by zero'); return bigw(b / B(o)); }, mod: o => bigw(b % B(o)), pow: n => bigw(b ** BigInt(n)), cmp: o => b < B(o) ? -1 : b > B(o) ? 1 : 0, to_str: () => b.toString(), digits: () => b.toString().length, to_float: () => Number(b), is_even: () => b % 2n === 0n }), B = o => typeof o === 'object' && o.members ? BigInt(o.members.to_str()) : BigInt(o);
  G('big', x => { try { return bigw(BigInt(typeof x === 'number' ? Math.trunc(x) : String(x))); } catch (e) { throw I.err(`big() needs a whole number, got ${J(x)}`); } });
  G('big_factorial', n => { let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; return bigw(r); });
  ns('dec', { add: (a, b) => decOp(a, b, (x, y) => x + y), sub: (a, b) => decOp(a, b, (x, y) => x - y), mul: (a, b) => { const [x, sx] = dparse(a), [y, sy] = dparse(b); return dfmt(x * y, sx + sy); }, div: (a, b, p = 10) => { const [x, sx] = dparse(a), [y, sy] = dparse(b); if (y === 0n) throw I.err('division by zero'); const sc = BigInt(p) + BigInt(sy) - BigInt(sx) + BigInt(sx); return dfmt((x * 10n ** BigInt(p + sy)) / y, p + sx); }, round: (a, p = 2) => { const [x, sx] = dparse(a); if (sx <= p) return dfmt(x, sx); const k = 10n ** BigInt(sx - p), h = k / 2n; return dfmt(((x < 0n ? x - h : x + h) / k), p); } });
  function dparse(s) { s = String(s).trim(); const m = /^(-?)(\d*)\.?(\d*)$/.exec(s); if (!m || s === '' || s === '-' || s === '.') throw I.err(`"${s}" is not a decimal number`); return [BigInt(m[1] + (m[2] || '0') + m[3]), m[3].length]; }
  function dfmt(x, sc) { const neg = x < 0n; let t = (neg ? -x : x).toString().padStart(sc + 1, '0'); const s = sc ? t.slice(0, -sc) + '.' + t.slice(-sc) : t; return (neg ? '-' : '') + s; }
  function decOp(a, b, f) { const [x, sx] = dparse(a), [y, sy] = dparse(b), s = Math.max(sx, sy); return dfmt(f(x * 10n ** BigInt(s - sx), y * 10n ** BigInt(s - sy)), s); }
  // units
  const UN = { length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, ft: 0.3048, in: 0.0254, yd: 0.9144 }, mass: { g: 1, kg: 1000, mg: 0.001, lb: 453.59237, oz: 28.349523 }, time: { s: 1, ms: 0.001, min: 60, h: 3600, day: 86400, week: 604800 }, data: { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776 }, volume: { l: 1, ml: 0.001, gal: 3.785411784, cup: 0.2365882365 } };
  const kindOf = u => Object.keys(UN).find(k => u in UN[k]) || (['C', 'F', 'K'].includes(u) ? 'temp' : null);
  const conv = (v, a, b) => { const ka = kindOf(a), kb = kindOf(b); if (!ka) throw I.err(`unknown unit \`${a}\``, undefined, 'try m, km, kg, lb, s, h, GB, l, C, F…'); if (ka !== kb) throw I.err(`can't convert ${a} (${ka}) to ${b} (${kb || 'unknown'})`); if (ka === 'temp') { const c = a === 'C' ? v : a === 'F' ? (v - 32) * 5 / 9 : v - 273.15; return b === 'C' ? c : b === 'F' ? c * 9 / 5 + 32 : c + 273.15; } return v * UN[ka][a] / UN[ka][b]; };
  const unitw = (v, u) => NS('unit', { v, u, to: b => unitw(conv(v, u, b), b), add: o => unitw(v + conv(o.members.v, o.members.u, u), u), sub: o => unitw(v - conv(o.members.v, o.members.u, u), u), mul: k => unitw(v * k, u), to_str: () => fmtNum(Math.round(v * 1e6) / 1e6) + ' ' + u });
  G('unit', (v, u) => { if (!kindOf(u)) throw I.err(`unknown unit \`${u}\``, undefined, 'try m, km, kg, lb, s, h, GB, l, C, F…'); return unitw(v, u); });
  // matrices
  const mm = (a, b) => a.map(r => b[0].map((_, j) => r.reduce((s, x, k) => s + x * b[k][j], 0)));
  const det = m => m.length === 1 ? m[0][0] : m.length === 2 ? m[0][0] * m[1][1] - m[0][1] * m[1][0] : m[0].reduce((s, x, j) => s + (j % 2 ? -1 : 1) * x * det(m.slice(1).map(r => r.filter((_, k) => k !== j))), 0);
  ns('matrix', { identity: n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j))), mul: (a, b) => { if (a[0].length !== b.length) throw I.err(`can't multiply a ${a.length}x${a[0].length} matrix by a ${b.length}x${b[0].length} one`); return mm(a, b); }, transpose: a => a[0].map((_, j) => a.map(r => r[j])), det, add: (a, b) => a.map((r, i) => r.map((x, j) => x + b[i][j])), scale: (a, k) => a.map(r => r.map(x => x * k)), inverse: a => { const n = a.length, m = a.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]); for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; if (Math.abs(m[p][i]) < 1e-12) throw I.err('this matrix has no inverse (its determinant is 0)'); [m[i], m[p]] = [m[p], m[i]]; const d = m[i][i]; m[i] = m[i].map(x => x / d); for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i]; m[r] = m[r].map((x, c) => x - f * m[i][c]); } } return m.map(r => r.slice(n).map(x => Math.round(x * 1e10) / 1e10)); }, show: a => a.map(r => r.map(x => String(fmtNum(x)).padStart(6)).join(' ')).join('\n') });
  // graphs
  const nb = (g, k) => { const v = g instanceof Map ? g.get(k) : undefined; return v === undefined ? [] : v instanceof Map ? [...v.keys()] : v; };
  ns('graph', { bfs: (g, s) => { const seen = [s], q = [s]; while (q.length) { const x = q.shift(); for (const y of nb(g, x)) if (!seen.includes(y)) { seen.push(y); q.push(y); } } return seen; }, dfs: (g, s) => { const seen = []; const go = x => { if (seen.includes(x)) return; seen.push(x); nb(g, x).forEach(go); }; go(s); return seen; },
    shortest: (g, a, b) => { const dist = new Map([[a, 0]]), prev = new Map(), todo = [a]; while (todo.length) { todo.sort((x, y) => dist.get(x) - dist.get(y)); const x = todo.shift(); if (x === b) break; const nbrs = g.get(x); const ent = nbrs instanceof Map ? [...nbrs] : (nbrs || []).map(y => [y, 1]); for (const [y, w] of ent) { const d = dist.get(x) + w; if (!dist.has(y) || d < dist.get(y)) { dist.set(y, d); prev.set(y, x); if (!todo.includes(y)) todo.push(y); } } } if (!dist.has(b)) return NONE; const path = [b]; while (path[0] !== a) path.unshift(prev.get(path[0])); return Some(tup(path, dist.get(b))); },
    topo: g => { const out = [], seen = new Set(), tmp = new Set(); const go = x => { if (tmp.has(x)) throw I.err(`the graph has a cycle at \`${x}\``); if (seen.has(x)) return; tmp.add(x); nb(g, x).forEach(go); tmp.delete(x); seen.add(x); out.unshift(x); }; for (const k of g.keys()) go(k); return out; }, has_path: (g, a, b) => graphBfs(g, a).includes(b), nodes: g => [...g.keys()] });
  const graphBfs = (g, s) => { const seen = [s], q = [s]; while (q.length) { const x = q.shift(); for (const y of nb(g, x)) if (!seen.includes(y)) { seen.push(y); q.push(y); } } return seen; };
  // grids
  ns('grid', { make: (w, h, v = 0) => Array.from({ length: h }, () => Array(w).fill(v)), neighbors: (g, x, y, diag = false) => { const o = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; if (!diag && dx && dy) continue; const nx = x + dx, ny = y + dy; if (ny >= 0 && ny < g.length && nx >= 0 && nx < g[0].length) o.push(tup(nx, ny)); } return o; }, flood: (g, x, y, v) => { const t = g[y][x]; if (t === v) return g; const st = [[x, y]]; while (st.length) { const [cx, cy] = st.pop(); if (cy < 0 || cy >= g.length || cx < 0 || cx >= g[0].length || g[cy][cx] !== t) continue; g[cy][cx] = v; st.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]); } return g; }, count: (g, v) => g.flat().filter(x => I.eq(x, v)).length, show: (g, map) => g.map(r => r.map(c => map instanceof Map && map.has(c) ? map.get(c) : String(c)).join('')).join('\n'), rotate: g => g[0].map((_, j) => g.map(r => r[j]).reverse()) });
  // state machine
  G('fsm', (start, table) => { let s = start; const hist = [start]; return NS('fsm', { state: () => s, can: ev => table.has(s) && table.get(s).has(ev), send: ev => { if (!(table.has(s) && table.get(s).has(ev))) throw I.err(`state \`${s}\` has no transition for \`${ev}\``, undefined, 'allowed: ' + (table.has(s) ? [...table.get(s).keys()].join(', ') : 'none')); s = table.get(s).get(ev); hist.push(s); return s; }, history: () => hist.slice(), is_final: () => !table.has(s) || table.get(s).size === 0, to_str: () => 'fsm(' + s + ')' }); });
  // query pipeline
  const qy = a => NS('query', { where: f => qy(a.filter(x => bool(call(f, x)))), select: f => qy(a.map(x => call(f, x))), order_by: f => qy(sortKey(a, f)), order_desc: f => qy(sortKey(a, f).reverse()), limit: n => qy(a.slice(0, n)), skip: n => qy(a.slice(n)), distinct: () => qy(Lm.unique(a)), group_by: f => qy([...Lm.group_by(a, f)].map(([k, v]) => tup(k, v))), count: () => a.length, sum: f => a.reduce((s, x) => s + (f === undefined ? x : call(f, x)), 0), avg: f => a.length ? a.reduce((s, x) => s + (f === undefined ? x : call(f, x)), 0) / a.length : 0, first: () => a.length ? Some(a[0]) : NONE, any: f => a.some(x => bool(call(f, x))), to_list: () => a, to_str: () => 'query(' + a.length + ' rows)' });
  G('query', a => qy(a.slice()));
  // validation + contracts
  const chk = (v, sh, path) => { const bad = m => [path + ': ' + m]; if (typeof sh === 'string') { const opt = sh.endsWith('?'), t = sh.replace('?', ''); if (v === undefined || (v && v.tag === 'None')) return opt ? [] : bad('is missing'); const ty = I.typeOf(v); const ok = t === 'any' || ty === t || (t === 'int' && Number.isInteger(v)) || (t === 'num' && typeof v === 'number') || (t === 'email' && typeof v === 'string' && /^[^\s@]+@[^\s@]+\.\w{2,}$/.test(v)) || (t === 'url' && typeof v === 'string' && /^https?:\/\//.test(v)) || (t === 'str' && typeof v === 'string') || (t === 'list' && Array.isArray(v)) || (t === 'bool' && typeof v === 'boolean'); return ok ? [] : bad(`expected ${t}, got ${ty}`); } if (sh instanceof Map) { if (!(v instanceof Map)) return bad('expected a map'); return [...sh].flatMap(([k, s]) => chk(v.get(k), s, path ? path + '.' + k : k)); } if (Array.isArray(sh) && sh.length === 1) return Array.isArray(v) ? v.flatMap((x, i) => chk(x, sh[0], path + '[' + i + ']')) : bad('expected a list'); return []; };
  G('check', (v, shape) => { const e = chk(v, shape, ''); return e.length ? Err(e.map(s => s.replace(/^: /, '')).join('; ')) : Ok(v); });
  G('require', (c, msg = 'requirement failed') => { if (!bool(c, 'require')) throw I.err('require: ' + msg); return NONE; });
  G('ensure', (c, msg = 'guarantee broken') => { if (!bool(c, 'ensure')) throw I.err('ensure: ' + msg); return NONE; });
  // diff + calc + regex
  G('diff', (a, b) => { const x = a.split('\n'), y = b.split('\n'), n = x.length, m = y.length, t = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]); const o = []; let i = 0, j = 0; while (i < n && j < m) { if (x[i] === y[j]) { o.push('  ' + x[i]); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) o.push('- ' + x[i++]); else o.push('+ ' + y[j++]); } while (i < n) o.push('- ' + x[i++]); while (j < m) o.push('+ ' + y[j++]); return o.join('\n'); });
  G('calc', (s, vars) => { const env = vars instanceof Map ? vars : new Map(); let p = 0; s = String(s); const ws = () => { while (s[p] === ' ') p++; }; const num = () => { ws(); const m = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(p)); if (m) { p += m[0].length; return parseFloat(m[0]); } const id = /^[a-z_]\w*/i.exec(s.slice(p)); if (id) { p += id[0].length; ws(); if (s[p] === '(') { p++; const a = ex(); ws(); p++; const f = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, abs: Math.abs, ln: Math.log, floor: Math.floor, ceil: Math.ceil, round: Math.round }[id[0]]; if (!f) throw I.err(`calc: unknown function ${id[0]}`); return f(a); } if (id[0] === 'pi') return Math.PI; if (env.has(id[0])) return env.get(id[0]); throw I.err(`calc: unknown name \`${id[0]}\``); } if (s[p] === '(') { p++; const v = ex(); ws(); if (s[p] !== ')') throw I.err('calc: missing )'); p++; return v; } if (s[p] === '-') { p++; return -pw(); } throw I.err(`calc: unexpected \`${s[p] || 'end'}\` in "${s}"`); }; const pw = () => { let b = num(); ws(); if (s[p] === '^') { p++; return Math.pow(b, pw()); } return b; }; const tm = () => { let v = pw(); for (; ;) { ws(); if (s[p] === '*') { p++; v *= pw(); } else if (s[p] === '/') { p++; const d = pw(); if (d === 0) throw I.err('division by zero'); v /= d; } else if (s[p] === '%') { p++; v %= pw(); } else return v; } }; const ex = () => { let v = tm(); for (; ;) { ws(); if (s[p] === '+') { p++; v += tm(); } else if (s[p] === '-') { p++; v -= tm(); } else return v; } }; const r = ex(); ws(); if (p < s.length) throw I.err(`calc: unexpected \`${s[p]}\``); return r; });
  const RX = (p, f) => { try { return new RegExp(p, f); } catch (e) { throw I.err('bad pattern: ' + e.message); } };
  ns('regex', { test: (s, p) => RX(p).test(s), find: (s, p) => { const m = RX(p).exec(s); return m ? Some(m[0]) : NONE; }, find_all: (s, p) => [...s.matchAll(RX(p, 'g'))].map(m => m[0]), replace: (s, p, r) => s.replace(RX(p, 'g'), r), split: (s, p) => s.split(RX(p)), groups: (s, p) => { const m = RX(p).exec(s); return m ? Some(m.slice(1)) : NONE; }, escape: s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') });
  // ids, seeds, probability
  G('nanoid', (n = 12) => { const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'; let o = ''; for (let i = 0; i < n; i++) o += c[Math.floor(Math.random() * 64)]; return o; });
  G('seeded', seed => { let a = (seed | 0) || 1; const nx = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; return NS('seeded', { next: nx, int: (lo, hi) => lo + Math.floor(nx() * (hi - lo + 1)), pick: l => l[Math.floor(nx() * l.length)], shuffle: l => { const r = l.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(nx() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }, chance: p => nx() < p }); });
  ns('prob', { bernoulli: p => Math.random() < p, monte_carlo: (f, n = 1000) => { let t = 0; for (let i = 0; i < n; i++) t += bool(call(f, i)) ? 1 : 0; return t / n; }, binomial_pmf: (n, k, p) => N.binomial(n, k) * p ** k * (1 - p) ** (n - k), expected: (vals, probs) => vals.reduce((s, v, i) => s + v * probs[i], 0), birthday: n => { let q = 1; for (let i = 0; i < n; i++) q *= (365 - i) / 365; return 1 - q; } });
  // tiny machine learning
  ns('ml', { correlation: (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n; let sxy = 0, sx = 0, sy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; } return sxy / Math.sqrt(sx * sy); },
    linreg: (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n; let sxy = 0, sx = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) ** 2; } const m = sxy / sx, c = my - m * mx; return tup(m, c); },
    predict: (model, x) => model.a[0] * x + model.a[1],
    knn: (train, labels, q, k = 3) => { const d = train.map((p, i) => [Math.hypot(...p.map((v, j) => v - q[j])), labels[i]]).sort((a, b) => a[0] - b[0]).slice(0, k), c = new Map(); for (const [, l] of d) c.set(l, (c.get(l) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0][0]; },
    kmeans: (pts, k, it = 20) => { let cs = pts.slice(0, k).map(p => p.slice()), asg = []; for (let t = 0; t < it; t++) { asg = pts.map(p => { let b = 0, bd = Infinity; cs.forEach((c, i) => { const d = Math.hypot(...p.map((v, j) => v - c[j])); if (d < bd) { bd = d; b = i; } }); return b; }); cs = cs.map((c, i) => { const m = pts.filter((_, j) => asg[j] === i); return m.length ? c.map((_, d) => m.reduce((s, p) => s + p[d], 0) / m.length) : c; }); } return tup(asg, cs); } });
  // text intelligence
  const STOP = new Set('a an the and or but if of to in on at for with is are was were be been it its this that these those as by from not no so do does did have has had i you he she we they them his her our your my me will would can could should may might than then there here what which who whom how when where why all any each some such into over under about up down out off again very just also more most other own same too'.split(' '));
  const toks = s => s.toLowerCase().match(/[a-z']+/g) || [];
  const syl = w => { w = w.toLowerCase().replace(/[^a-z]/g, ''); if (w.length <= 3) return 1; w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, ''); const m = w.match(/[aeiouy]{1,2}/g); return m ? m.length : 1; };
  const POS = new Set('good great love loved lovely happy best amazing awesome excellent wonderful fantastic nice beautiful perfect fun enjoy enjoyed brilliant superb cool win easy fast clean smooth'.split(' ')), NEG = new Set('bad worst hate hated awful terrible sad horrible poor ugly boring slow broken fail failed failure hard dirty annoying useless angry wrong buggy crash'.split(' '));
  ns('text', { words: s => toks(s), ngrams: (s, n = 2) => { const w = toks(s); return w.slice(0, Math.max(0, w.length - n + 1)).map((_, i) => w.slice(i, i + n).join(' ')); }, keywords: (s, n = 5) => { const f = new Map(); for (const w of toks(s)) if (!STOP.has(w) && w.length > 2) f.set(w, (f.get(w) || 0) + 1); return [...f].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); },
    summarize: (s, n = 2) => { const ss = s.match(/[^.!?]+[.!?]*/g) || [s], f = new Map(); for (const w of toks(s)) if (!STOP.has(w)) f.set(w, (f.get(w) || 0) + 1); const sc = ss.map((x, i) => [toks(x).reduce((a, w) => a + (f.get(w) || 0), 0) / Math.sqrt(toks(x).length || 1), i]); return sc.sort((a, b) => b[0] - a[0]).slice(0, n).sort((a, b) => a[1] - b[1]).map(x => ss[x[1]].trim()).join(' '); },
    sentiment: s => { let sc = 0; for (const w of toks(s)) sc += POS.has(w) ? 1 : NEG.has(w) ? -1 : 0; const n = toks(s).length || 1; return Math.round(sc / Math.sqrt(n) * 100) / 100; }, syllables: w => syl(w), readability: s => { const w = toks(s), ss = (s.match(/[.!?]+/g) || [1]).length; return Math.round((206.835 - 1.015 * (w.length / ss) - 84.6 * (w.reduce((a, x) => a + syl(x), 0) / (w.length || 1))) * 10) / 10; },
    is_anagram: (a, b) => [...a.toLowerCase().replace(/\W/g, '')].sort().join('') === [...b.toLowerCase().replace(/\W/g, '')].sort().join(''), soundex: s => { const m = { b: 1, f: 1, p: 1, v: 1, c: 2, g: 2, j: 2, k: 2, q: 2, s: 2, x: 2, z: 2, d: 3, t: 3, l: 4, m: 5, n: 5, r: 6 }, w = s.toLowerCase().replace(/[^a-z]/g, ''); if (!w) return ''; let o = w[0].toUpperCase(), last = m[w[0]]; for (const c of w.slice(1)) { const d = m[c]; if (d && d !== last) o += d; if (c !== 'h' && c !== 'w') last = d; } return (o + '000').slice(0, 4); },
    markov: (s, order = 1) => { const w = s.split(/\s+/).filter(Boolean), t = new Map(); for (let i = 0; i + order < w.length; i++) { const k = w.slice(i, i + order).join(' '); if (!t.has(k)) t.set(k, []); t.get(k).push(w[i + order]); } return NS('markov', { generate: (n = 20, seed) => { const r = seed === undefined ? Math.random : (() => { let a = seed | 0 || 1; return () => { a = Math.imul(a ^ a >>> 15, 2246822507) + 1 | 0; return ((a ^ a >>> 13) >>> 0) / 4294967296; }; })(); const keys = [...t.keys()]; if (!keys.length) return ''; let k = keys[Math.floor(r() * keys.length)], out = k.split(' '); while (out.length < n) { const nx = t.get(k); if (!nx) k = keys[Math.floor(r() * keys.length)]; else { const x = nx[Math.floor(r() * nx.length)]; out.push(x); k = out.slice(-order).join(' '); } } return out.join(' '); }, size: () => t.size }); } });
  ns('cipher', { caesar: (s, k) => s.replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + ((k % 26) + 26)) % 26 + b); }), atbash: s => s.replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(b + 25 - (c.charCodeAt(0) - b)); }), vigenere: (s, key, dec = false) => { let i = 0; const k = key.toLowerCase().replace(/[^a-z]/g, ''); if (!k) throw I.err('vigenere needs a key of letters'); return s.replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97, sh = k.charCodeAt(i++ % k.length) - 97; return String.fromCharCode((c.charCodeAt(0) - b + (dec ? 26 - sh : sh)) % 26 + b); }); }, xor_hex: (s, key) => Array.from(s).map((c, i) => (c.charCodeAt(0) ^ key.charCodeAt(i % key.length)).toString(16).padStart(2, '0')).join(''), morse: s => { const M = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' }; return s.toLowerCase().split('').map(c => c === ' ' ? '/' : M[c] || '').filter(Boolean).join(' '); } });
  ns('crypto', { sha256: s => { const K = []; for (let i = 2, n = 0; n < 64; i++) { let p = true; for (let j = 2; j * j <= i; j++) if (i % j === 0) { p = false; break; } if (p) { K[n++] = (Math.cbrt(i) % 1) * 4294967296 | 0; } } let H = [2, 3, 5, 7, 11, 13, 17, 19].map(x => (Math.sqrt(x) % 1) * 4294967296 | 0); const b = Array.from(new TextEncoder().encode(s)), l = b.length * 8; b.push(0x80); while (b.length % 64 !== 56) b.push(0); for (let i = 7; i >= 0; i--) b.push(i > 3 ? 0 : (l >>> (i * 8)) & 255); const rr = (x, n) => x >>> n | x << 32 - n; for (let o = 0; o < b.length; o += 64) { const w = []; for (let i = 0; i < 16; i++) w[i] = b[o + i * 4] << 24 | b[o + i * 4 + 1] << 16 | b[o + i * 4 + 2] << 8 | b[o + i * 4 + 3]; for (let i = 16; i < 64; i++) { const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ w[i - 15] >>> 3, s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ w[i - 2] >>> 10; w[i] = w[i - 16] + s0 + w[i - 7] + s1 | 0; } let [a, bb, c, d, e, f, g, h] = H; for (let i = 0; i < 64; i++) { const t1 = h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + (a & bb ^ a & c ^ bb & c) | 0; h = g; g = f; f = e; e = d + t1 | 0; d = c; c = bb; bb = a; a = t1 + t2 | 0; } H = H.map((x, i) => x + [a, bb, c, d, e, f, g, h][i] | 0); } return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join(''); } });
  // motion + ranges
  G('tween', (a, b, secs = 1, ease = 'linear') => NS('tween', { at: t => { const u = Math.min(1, Math.max(0, t / secs)); return a + (b - a) * u; }, done: t => t >= secs }));
  ns('physics', { spring: (x, v, target, k = 120, d = 14, dt = 1 / 60) => { const a = -k * (x - target) - d * v; v += a * dt; x += v * dt; return tup(x, v); }, gravity: (y, v, g = 9.81, dt = 1 / 60) => { v += g * dt; return tup(y + v * dt, v); }, projectile: (v0, angle, g = 9.81) => { const r = angle * Math.PI / 180; return tup(v0 * v0 * Math.sin(2 * r) / g, (v0 * Math.sin(r)) ** 2 / (2 * g), 2 * v0 * Math.sin(r) / g); }, kinetic: (m, v) => 0.5 * m * v * v });
  G('interval', (a, b) => NS('interval', { lo: a, hi: b, contains: x => x >= a && x <= b, overlaps: o => a <= o.members.hi && o.members.lo <= b, len: () => b - a, clamp: x => Math.min(b, Math.max(a, x)), map_to: (x, c, d) => c + (x - a) / (b - a) * (d - c), to_str: () => `[${fmtNum(a)}, ${fmtNum(b)}]` }));
  // versions, durations, human text
  ns('semver', { parse: s => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(s); return m ? Ok(tup(+m[1], +m[2], +m[3])) : Err(`"${s}" is not a version like 1.2.3`); }, compare: (a, b) => { const p = s => (/^v?(\d+)\.(\d+)\.(\d+)/.exec(s) || [0, 0, 0, 0]).slice(1).map(Number); const x = p(a), y = p(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; }, bump: (s, part = 'patch') => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(s); if (!m) throw I.err(`"${s}" is not a version`); let [a, b, c] = m.slice(1).map(Number); if (part === 'major') { a++; b = c = 0; } else if (part === 'minor') { b++; c = 0; } else c++; return `${a}.${b}.${c}`; } });
  ns('duration', { parse: s => { let t = 0, ok = false; for (const m of String(s).matchAll(/(\d+(?:\.\d+)?)\s*(w|d|h|m|s|ms)/g)) { ok = true; t += +m[1] * { w: 604800, d: 86400, h: 3600, m: 60, s: 1, ms: 0.001 }[m[2]]; } return ok ? Ok(t) : Err(`"${s}" is not a duration like 1h30m`); }, format: t => { t = Math.round(t); if (t < 60) return t + 's'; const o = []; for (const [n, u] of [[86400, 'd'], [3600, 'h'], [60, 'm'], [1, 's']]) if (t >= n) { o.push(Math.floor(t / n) + u); t %= n; } return o.join(' '); } });
  ns('humanize', { bytes: n => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(1) : String(n)) + ' ' + u[i]; }, ago: s => { s = Math.round(s); return s < 5 ? 'just now' : s < 60 ? s + ' seconds ago' : s < 3600 ? Math.round(s / 60) + ' minutes ago' : s < 86400 ? Math.round(s / 3600) + ' hours ago' : Math.round(s / 86400) + ' days ago'; }, list: a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1], plural: (n, w) => n + ' ' + (n === 1 ? w : /(s|x|z|ch|sh)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's'), number: n => { const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n); } });
  // data structures
  G('trie', (words = []) => { const root = {}; const add = w => { let n = root; for (const c of w) n = n[c] = n[c] || {}; n.$ = 1; }, find = p => { let n = root; for (const c of p) { n = n[c]; if (!n) return null; } return n; }, all = (n, p, o) => { if (n.$) o.push(p); for (const c of Object.keys(n)) if (c !== '$') all(n[c], p + c, o); return o; }; words.forEach(add); let size = words.length; return NS('trie', { add: w => { add(w); size++; return NONE; }, has: w => { const n = find(w); return !!(n && n.$); }, with_prefix: (p, lim = 20) => { const n = find(p); return n ? all(n, p, []).slice(0, lim) : []; }, size: () => size }); });
  G('pq', () => { const h = []; return NS('pq', { push: (x, p = 0) => { h.push([p, x]); h.sort((a, b) => a[0] - b[0]); return NONE; }, pop: () => h.length ? Some(h.shift()[1]) : NONE, peek: () => h.length ? Some(h[0][1]) : NONE, len: () => h.length, is_empty: () => h.length === 0 }); });
  G('stack', () => { const a = []; return NS('stack', { push: x => { a.push(x); return NONE; }, pop: () => a.length ? Some(a.pop()) : NONE, peek: () => a.length ? Some(a[a.length - 1]) : NONE, len: () => a.length, is_empty: () => !a.length }); });
  G('queue', () => { const a = []; return NS('queue', { push: x => { a.push(x); return NONE; }, pop: () => a.length ? Some(a.shift()) : NONE, peek: () => a.length ? Some(a[0]) : NONE, len: () => a.length, is_empty: () => !a.length }); });
  G('lru', cap => { const m = new Map(); return NS('lru', { get: k => { if (!m.has(k)) return NONE; const v = m.get(k); m.delete(k); m.set(k, v); return Some(v); }, set: (k, v) => { m.delete(k); m.set(k, v); if (m.size > cap) m.delete(m.keys().next().value); return NONE; }, has: k => m.has(k), len: () => m.size, keys: () => [...m.keys()] }); });
  G('counter', (items = []) => { const m = new Map(); for (const x of items) m.set(I.key(x), (m.get(I.key(x)) || 0) + 1); return NS('counter', { add: x => { m.set(I.key(x), (m.get(I.key(x)) || 0) + 1); return NONE; }, get: x => m.get(x) || 0, most_common: (n = 3) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => tup(k, v)), total: () => [...m.values()].reduce((a, b) => a + b, 0), to_map: () => new Map(m) }); });
  }
  // ═══ GUI KIT (v4.0) — declarative views that compile to a reactive web app ═══
  {
    const GJS = String.raw`
var S=new Proxy(window.__init||{},{set:function(t,k,v){t[k]=v;sync();return true}});
function ev(x,L){try{return Function('S','L','with(S){with(L||{}){return ('+x+')}}')(S,L)}catch(e){return ''}}
function run(a,L){a.split(';').forEach(function(p){p=p.trim();if(!p)return;var i=p.indexOf(':'),k=p.slice(0,i),r=p.slice(i+1);
 if(k=='inc')S[r]=(+S[r]||0)+1;else if(k=='dec')S[r]=(+S[r]||0)-1;else if(k=='toggle')S[r]=!S[r];
 else if(k=='set'){var j=r.indexOf('=');S[r.slice(0,j)]=ev(r.slice(j+1),L)}
 else if(k=='push'){var j=r.indexOf('=');var a2=(S[r.slice(0,j)]||[]).slice();a2.push(ev(r.slice(j+1),L));S[r.slice(0,j)]=a2}
 else if(k=='pop'){S[r]=(S[r]||[]).slice(0,-1)}
 else if(k=='remove'){var j=r.indexOf('@');var a2=(S[r.slice(0,j)]||[]).slice();a2.splice(ev(r.slice(j+1),L),1);S[r.slice(0,j)]=a2}
 else if(k=='tab'){var j=r.indexOf('=');S[r.slice(0,j)]=r.slice(j+1)}
 else if(k=='js'){ev(r,L)} else if(k=='nav'){S._page=r}})}
function spark(vals,kind,col){vals=(vals||[]).map(Number);if(!vals.length)return'';var W=300,H=110,mx=Math.max.apply(0,vals.concat([1])),mn=Math.min.apply(0,vals.concat([0])),r=(mx-mn)||1,n=vals.length;
 var X=function(i){return n>1?i*(W-20)/(n-1)+10:W/2},Y=function(v){return H-12-(v-mn)/r*(H-24)};var s='<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" style="width:100%;height:100%"><defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+col+'" stop-opacity=".5"/><stop offset="1" stop-color="'+col+'" stop-opacity="0"/></linearGradient></defs>';
 if(kind=='bar'){var bw=(W-20)/n*.7;vals.forEach(function(v,i){var h=Math.max(2,(v-mn)/r*(H-24));s+='<rect x="'+(X(i)-bw/2)+'" y="'+(H-12-h)+'" width="'+bw+'" height="'+h+'" rx="4" fill="'+col+'" opacity=".9"><animate attributeName="height" from="0" to="'+h+'" dur=".5s" fill="freeze"/></rect>'})}
 else{var p=vals.map(function(v,i){return(i?'L':'M')+X(i)+' '+Y(v)}).join(' ');if(kind=='area')s+='<path d="'+p+' L'+X(n-1)+' '+(H-12)+' L'+X(0)+' '+(H-12)+'Z" fill="url(#gg)"/>';s+='<path d="'+p+'" fill="none" stroke="'+col+'" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';}
 return s+'</svg>'}
function paint(root,L){root.querySelectorAll('[data-b]').forEach(function(e){if(e.closest('[data-each]')&&!L&&!e.__L)return;var v=ev(e.dataset.b,L||e.__L);v=(v===undefined||v===null)?'':v;if(e.textContent!==String(v))e.textContent=v});
 root.querySelectorAll('[data-show]').forEach(function(e){if(e.closest('[data-each]')&&!L&&!e.__L)return;e.style.display=ev(e.dataset.show,L||e.__L)?'':'none'});
 root.querySelectorAll('[data-hide]').forEach(function(e){e.style.display=ev(e.dataset.hide,L||e.__L)?'none':''});
 root.querySelectorAll('[data-w]').forEach(function(e){var p=e.dataset.w.split('|');var v=+ev(p[0],L||e.__L)||0,m=+ev(p[1],L||e.__L)||100;e.style.width=Math.max(0,Math.min(100,v/m*100))+'%'});
 root.querySelectorAll('[data-chart]').forEach(function(e){if(e.closest('[data-each]')&&!L&&!e.__L)return;var h=spark(ev(e.dataset.chart,L||e.__L),e.dataset.kind,e.dataset.col);if(e.__h!==h){e.__h=h;e.innerHTML=h}});
 root.querySelectorAll('[data-in]').forEach(function(e){if(document.activeElement===e)return;var v=S[e.dataset.in];if(e.type=='checkbox')e.checked=!!v;else if(e.value!==String(v==null?'':v))e.value=v==null?'':v});
 root.querySelectorAll('[data-seg]').forEach(function(e){var k=e.parentNode.dataset.seg;e.classList.toggle('on',S[k]==e.dataset.seg)})}
function each(){document.querySelectorAll('[data-each]').forEach(function(c){var items=ev(c.dataset.each)||[],t=c.__t||(c.__t=c.innerHTML),key=JSON.stringify(items);if(c.__k===key)return;c.__k=key;c.innerHTML='';items=Array.isArray(items)?items:[];items.forEach(function(item,i){var d=document.createElement('div');d.className='row-in';d.innerHTML=t;c.appendChild(d);var L={item:item,i:i};d.querySelectorAll('*').forEach(function(x){x.__L=L});paint(d,L)});if(!items.length&&c.dataset.empty){c.innerHTML='<div class="empty">'+c.dataset.empty+'</div>'}})}
function sync(){each();paint(document.body);document.body.classList.toggle('dark',!!S.dark)}
document.addEventListener('click',function(e){var a=e.target.closest('[data-a]');if(a){run(a.dataset.a,a.__L);return}var s=e.target.closest('[data-seg]');if(s){S[s.parentNode.dataset.seg]=s.dataset.seg}});
document.addEventListener('input',function(e){var k=e.target.dataset&&e.target.dataset.in;if(k){S[k]=e.target.type=='checkbox'?e.target.checked:(e.target.type=='range'||e.target.dataset.num?+e.target.value:e.target.value)}});
document.addEventListener('keydown',function(e){if(e.key=='Enter'&&e.target.dataset&&e.target.dataset.enter){run(e.target.dataset.enter)}});
document.addEventListener('mousemove',function(e){var c=e.target.closest&&e.target.closest('.tilt');if(c){var r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;c.style.transform='perspective(700px) rotateY('+x*10+'deg) rotateX('+-y*10+'deg) scale(1.02)'}});
document.addEventListener('mouseout',function(e){var c=e.target.closest&&e.target.closest('.tilt');if(c)c.style.transform=''});
sync();setInterval(function(){if(window.__tick)window.__tick()},1000);`;
    const GCSS = String.raw`
:root{--r:18px;--bg:#0b0d14;--bg2:#12162a;--fg:#eef1ff;--dim:#8b93b5;--acc:#7c9cff;--acc2:#c48bff;--card:rgba(255,255,255,.06);--line:rgba(255,255,255,.12);--ok:#5be3a2;--bad:#ff6b8a}
.t-aurora{--bg:#071018;--bg2:#10213a;--acc:#5be3c8;--acc2:#7c9cff}.t-sunset{--bg:#1a0d17;--bg2:#3a1630;--acc:#ff9a6b;--acc2:#ff5fa2}.t-neon{--bg:#06060c;--bg2:#120a2a;--acc:#00f0ff;--acc2:#ff2bd6}.t-paper{--bg:#f4f1ea;--bg2:#e9e4d8;--fg:#1c1b19;--dim:#6d675c;--acc:#c2410c;--acc2:#b45309;--card:rgba(255,255,255,.7);--line:rgba(0,0,0,.1)}.t-ocean{--bg:#04121c;--bg2:#06324a;--acc:#38bdf8;--acc2:#818cf8}
*{box-sizing:border-box;margin:0}html,body{min-height:100%}body{font:15px/1.45 ui-sans-serif,system-ui,-apple-system,"SF Pro Display","Segoe UI",sans-serif;color:var(--fg);background:radial-gradient(1200px 700px at 12% -10%,color-mix(in srgb,var(--acc) 22%,transparent),transparent 60%),radial-gradient(900px 600px at 95% 0,color-mix(in srgb,var(--acc2) 20%,transparent),transparent 60%),linear-gradient(160deg,var(--bg),var(--bg2));background-attachment:fixed;padding:28px;-webkit-font-smoothing:antialiased}
.v{display:flex;flex-direction:column;gap:12px;min-width:0}.h{display:flex;flex-direction:row;gap:12px;align-items:center;min-width:0}.z{display:grid}.z>*{grid-area:1/1}.g{display:grid;gap:12px}.sp{flex:1}
.txt{overflow-wrap:anywhere}.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:18px;backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);box-shadow:0 10px 40px rgba(0,0,0,.25)}
.btn{appearance:none;border:0;cursor:pointer;font:600 14px inherit;color:#fff;background:linear-gradient(135deg,var(--acc),var(--acc2));padding:10px 18px;border-radius:999px;box-shadow:0 6px 22px color-mix(in srgb,var(--acc) 40%,transparent);transition:transform .18s cubic-bezier(.3,1.6,.5,1),filter .2s,box-shadow .2s}.btn:hover{transform:translateY(-2px) scale(1.03);filter:brightness(1.08)}.btn:active{transform:scale(.96)}.btn.ghost{background:var(--card);color:var(--fg);border:1px solid var(--line);box-shadow:none}.btn.danger{background:linear-gradient(135deg,#ff6b8a,#ff9a6b)}
input[type=text],input[type=number],select{width:100%;background:var(--card);border:1px solid var(--line);color:var(--fg);border-radius:12px;padding:10px 14px;font:inherit;outline:none;transition:border-color .2s,box-shadow .2s}input[type=text]:focus{border-color:var(--acc);box-shadow:0 0 0 4px color-mix(in srgb,var(--acc) 22%,transparent)}
.lbl{font-size:12px;color:var(--dim);letter-spacing:.04em;text-transform:uppercase;margin-bottom:6px}input[type=range]{width:100%;accent-color:var(--acc)}
.sw{position:relative;width:46px;height:28px;flex:none}.sw input{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer;z-index:1}.sw i{position:absolute;inset:0;background:var(--line);border-radius:99px;transition:.25s}.sw i:after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:.3s cubic-bezier(.3,1.6,.5,1);box-shadow:0 2px 6px rgba(0,0,0,.3)}.sw input:checked+i{background:linear-gradient(135deg,var(--acc),var(--acc2))}.sw input:checked+i:after{transform:translateX(18px)}
.seg{display:inline-flex;background:var(--card);border:1px solid var(--line);border-radius:99px;padding:3px;gap:2px}.seg b{padding:6px 14px;border-radius:99px;cursor:pointer;font-weight:600;font-size:13px;color:var(--dim);transition:.2s}.seg b.on{background:linear-gradient(135deg,var(--acc),var(--acc2));color:#fff}
.bar{height:10px;background:var(--line);border-radius:99px;overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--acc),var(--acc2));border-radius:99px;transition:width .5s cubic-bezier(.2,.8,.2,1)}
.badge{display:inline-block;padding:2px 10px;border-radius:99px;background:color-mix(in srgb,var(--acc) 22%,transparent);color:var(--acc);font-size:12px;font-weight:700}.chart{height:110px}.div{height:1px;background:var(--line)}.empty{color:var(--dim);padding:10px;text-align:center}
.av{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-weight:700;color:#fff;background:linear-gradient(135deg,var(--acc),var(--acc2));flex:none}.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin-bottom:8px}.tabs b{padding:8px 16px;cursor:pointer;color:var(--dim);border-bottom:2px solid transparent;font-weight:600;transition:.2s}.tabs b.on{color:var(--fg);border-color:var(--acc)}
.fade{animation:fade .6s both}.slide{animation:slide .6s cubic-bezier(.2,.8,.2,1) both}.pop{animation:pop .5s cubic-bezier(.3,1.6,.5,1) both}.float{animation:float 4s ease-in-out infinite}.pulse{animation:pulse 2s ease-in-out infinite}.spin{animation:spin 6s linear infinite}.row-in{animation:slide .4s both}
@keyframes fade{from{opacity:0}}@keyframes slide{from{opacity:0;transform:translateY(16px)}}@keyframes pop{from{opacity:0;transform:scale(.8)}}@keyframes float{50%{transform:translateY(-10px)}}@keyframes pulse{50%{transform:scale(1.05);opacity:.85}}@keyframes spin{to{transform:rotate(360deg)}}
.lift{transition:transform .25s,box-shadow .25s}.lift:hover{transform:translateY(-4px);box-shadow:0 18px 50px rgba(0,0,0,.35)}.glow:hover{box-shadow:0 0 0 1px var(--acc),0 0 40px color-mix(in srgb,var(--acc) 45%,transparent)}.tilt{transition:transform .15s}.tap{cursor:pointer}
.gtext{background:linear-gradient(135deg,var(--acc),var(--acc2));-webkit-background-clip:text;background-clip:text;color:transparent}`;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const mk = (t, o = {}) => ({ t, st: {}, cl: [], at: {}, k: [], ...o });
    const asNode = v => typeof v === 'string' ? mk('text', { tx: v }) : v && v.members && v.members._n ? v.members._n : (() => { throw I.err(`a view list can only hold views (Text, Button, VStack…), got ${I.show(v, false)}`, undefined, 'wrap plain text in Text("…")'); })();
    const px = v => typeof v === 'number' ? v + 'px' : String(v);
    const bindText = s => { s = String(s); let o = '', last = 0; const re = /\[\[(.+?)\]\](?!\])|\$([A-Za-z_][\w.]*)/g; let m; while ((m = re.exec(s))) { o += esc(s.slice(last, m.index)) + '<span data-b="' + esc(m[1] || m[2]) + '"></span>'; last = m.index + m[0].length; } return o + esc(s.slice(last)); };
    const attrs = n => { let a = ''; const st = Object.entries(n.st).map(([k, v]) => k + ':' + v).join(';'); if (st) a += ' style="' + esc(st) + '"'; if (n.cl.length) a += ' class="' + n.cl.join(' ') + '"'; for (const [k, v] of Object.entries(n.at)) a += ' ' + k + '="' + esc(v) + '"'; return a; };
    const rn = n => { const kids = n.k.map(rn).join(''); switch (n.t) {
      case 'v': case 'h': case 'z': case 'g': return `<div${attrs(mk(n.t, { ...n, cl: [n.t, ...n.cl] }))}>${kids}</div>`;
      case 'spacer': return `<div class="sp"${attrs({ ...n, cl: [] }).replace(/^/, '')}></div>`;
      case 'text': return `<${n.tag || 'span'}${attrs({ ...n, cl: ['txt', ...n.cl] })}>${bindText(n.tx)}</${n.tag || 'span'}>`;
      case 'button': return `<button${attrs({ ...n, cl: ['btn', ...n.cl] })}>${bindText(n.tx)}</button>`;
      case 'div': return `<div class="div"></div>`; case 'badge': return `<span${attrs({ ...n, cl: ['badge', ...n.cl] })}>${bindText(n.tx)}</span>`;
      case 'avatar': return `<div${attrs({ ...n, cl: ['av', ...n.cl] })}>${bindText(n.tx)}</div>`;
      case 'progress': return `<div class="bar"${attrs({ ...n, cl: [] })}><i data-w="${esc(n.expr)}|${esc(n.max)}"></i></div>`;
      case 'chart': return `<div class="chart"${attrs({ ...n, at: { ...n.at, 'data-chart': n.expr, 'data-kind': n.kind, 'data-col': n.col }, cl: [] })}></div>`;
      case 'toggle': return `<label class="h"${attrs({ ...n, cl: [] })}><span class="sp">${bindText(n.tx)}</span><span class="sw"><input type="checkbox" data-in="${esc(n.key)}"><i></i></span></label>`;
      case 'slider': return `<div${attrs({ ...n, cl: [] })}><div class="lbl h"><span class="sp">${bindText(n.tx)}</span><b data-b="${esc(n.key)}"></b></div><input type="range" data-in="${esc(n.key)}" min="${n.min}" max="${n.max}" step="${n.step}"></div>`;
      case 'field': return `<div${attrs({ ...n, cl: [] })}>${n.tx ? `<div class="lbl">${esc(n.tx)}</div>` : ''}<input type="text" data-in="${esc(n.key)}" placeholder="${esc(n.ph || '')}"${n.enter ? ` data-enter="${esc(n.enter)}"` : ''}></div>`;
      case 'picker': return `<div${attrs({ ...n, cl: [] })}>${n.tx ? `<div class="lbl">${esc(n.tx)}</div>` : ''}<div class="seg" data-seg="${esc(n.key)}">${n.opts.map(o => `<b data-seg="${esc(o)}">${esc(o)}</b>`).join('')}</div></div>`;
      case 'tabs': return `<div${attrs({ ...n, cl: [] })}><div class="tabs">${n.names.map(x => `<b data-a="tab:${esc(n.key)}=${esc(x)}" data-show-class="" onclick="" data-tab="${esc(x)}">${esc(x)}</b>`).join('')}</div>${n.k.map((c, i) => rn({ ...c, at: { ...c.at, 'data-show': `S.${n.key}==='${n.names[i]}'` } })).join('')}</div>`;
      case 'each': return `<div${attrs({ ...n, cl: ['v', ...n.cl] })} data-each="${esc(n.expr)}"${n.empty ? ` data-empty="${esc(n.empty)}"` : ''}>${kids}</div>`;
      case 'image': return n.url.startsWith('http') ? `<img${attrs(n)} src="${esc(n.url)}">` : `<div${attrs({ ...n, cl: n.cl })}>${esc(n.url)}</div>`;
      default: return `<div${attrs(n)}>${kids}</div>`; } };
    const mods = (n, self) => { const S = (k, v) => { n.st[k] = v; return self.r; }, set = f => (...a) => { f(...a); return self.r; }; return {
      padding: set((a, b) => { n.st.padding = b === undefined ? px(a) : px(a) + ' ' + px(b); }), margin: set(a => { n.st.margin = px(a); }), bg: set(c => { n.st.background = c; }), gradient: set((a, b, deg = 135) => { n.st.background = `linear-gradient(${deg}deg,${a},${b})`; }),
      fg: set(c => { n.st.color = c; }), font: set((s, w) => { n.st['font-size'] = px(s); if (w) n.st['font-weight'] = w; }), bold: set(() => { n.st['font-weight'] = 700; }), italic: set(() => { n.st['font-style'] = 'italic'; }), mono: set(() => { n.st['font-family'] = 'ui-monospace,Menlo,monospace'; }), dim: set(() => { n.st.color = 'var(--dim)'; }), gradient_text: set(() => n.cl.push('gtext')), center_text: set(() => { n.st['text-align'] = 'center'; }),
      rounded: set(r => { n.st['border-radius'] = px(r === undefined ? 14 : r); }), shadow: set((l = 2) => { n.st['box-shadow'] = `0 ${4 * l}px ${14 * l}px rgba(0,0,0,${0.12 + 0.06 * l})`; }), frame: set((w, h) => { if (w !== undefined) n.st.width = px(w); if (h !== undefined) n.st.height = px(h); }), width: set(w => { n.st.width = px(w); }), height: set(h => { n.st.height = px(h); }), max_width: set(w => { n.st['max-width'] = px(w); n.st.margin = n.st.margin || '0 auto'; width: 0; }),
      opacity: set(o => { n.st.opacity = o; }), border: set((c = 'var(--line)', w = 1) => { n.st.border = `${w}px solid ${c}`; }), glass: set(() => n.cl.push('card')), card: set(() => n.cl.push('card')), blur: set(b => { n.st.filter = `blur(${b}px)`; }), gap: set(g => { n.st.gap = px(g); }),
      align: set(a => { const m = { start: 'flex-start', end: 'flex-end', center: 'center', stretch: 'stretch' }; n.st['align-items'] = m[a] || a; if (n.t === 'v') n.st['align-items'] = m[a] || a; }), justify: set(a => { n.st['justify-content'] = { start: 'flex-start', end: 'flex-end', center: 'center', between: 'space-between', around: 'space-around' }[a] || a; }), grow: set((g = 1) => { n.st.flex = g; }), center: set(() => { n.st['align-items'] = 'center'; n.st['justify-content'] = 'center'; n.st['text-align'] = 'center'; }), wrap: set(() => { n.st['flex-wrap'] = 'wrap'; }), scroll: set(() => { n.st.overflow = 'auto'; }), clip: set(() => { n.st.overflow = 'hidden'; }),
      rotate: set(d => { n.st.transform = `rotate(${d}deg)`; }), scale: set(s => { n.st.transform = `scale(${s})`; }), hover: set(k => n.cl.push({ lift: 'lift', glow: 'glow', tilt: 'tilt', scale: 'lift' }[k] || 'lift')), animate: set((k = 'fade', delay = 0) => { n.cl.push(k); if (delay) n.st['animation-delay'] = delay + 's'; }),
      on_tap: set(a => { n.at['data-a'] = a; n.cl.push('tap'); }), show_if: set(e => { n.at['data-show'] = e; }), hide_if: set(e => { n.at['data-hide'] = e; }), tooltip: set(t => { n.at.title = t; }), id: set(x => { n.at.id = x; }), css: set((k, v) => { n.st[k] = v; }), pos: set((x, y) => { n.st.position = 'absolute'; n.st.left = px(x); n.st.top = px(y); }), z: set(z => { n.st['z-index'] = z; }), ghost: set(() => n.cl.push('ghost')), danger: set(() => n.cl.push('danger')), to_str: () => `<${n.t} view>` }; };
    const V = n => { const self = {}; const m = mods(n, self); m._n = n; const r = new Namespace('view', m); self.r = r; return r; };
    const kids = (list, w) => { if (!Array.isArray(list)) throw I.err(`${w} needs a list of views, like ${w}([Text("hi"), Button("go", "inc:n")])`); return list.map(asNode); };
    const stack = (t, extra) => (list = [], gap) => { const n = mk(t, { k: kids(list, { v: 'VStack', h: 'HStack', z: 'ZStack', g: 'Grid' }[t]) }); if (gap !== undefined) n.st.gap = px(gap); Object.assign(n, extra && extra()); return V(n); };
    const defs = {
      VStack: stack('v'), HStack: stack('h'), ZStack: stack('z'), Grid: (cols, list = [], gap) => { const n = mk('g', { k: kids(list, 'Grid') }); n.st['grid-template-columns'] = typeof cols === 'number' ? `repeat(${cols},minmax(0,1fr))` : cols; if (gap !== undefined) n.st.gap = px(gap); return V(n); },
      Card: (list = []) => { const n = mk('v', { k: kids(list, 'Card') }); n.cl.push('card'); return V(n); }, Spacer: () => V(mk('spacer')), Divider: () => V(mk('div')),
      Text: s => V(mk('text', { tx: I.show(s, true) })), Title: s => V(mk('text', { tx: I.show(s, true), tag: 'h1', st: { 'font-size': '34px', 'font-weight': 800, 'letter-spacing': '-.02em' } })), Heading: s => V(mk('text', { tx: I.show(s, true), tag: 'h2', st: { 'font-size': '22px', 'font-weight': 700 } })), Caption: s => V(mk('text', { tx: I.show(s, true), st: { 'font-size': '12px', color: 'var(--dim)' } })),
      Button: (s, action = '') => { const n = mk('button', { tx: s }); if (action) n.at['data-a'] = action; return V(n); }, Badge: s => V(mk('badge', { tx: I.show(s, true) })), Avatar: s => V(mk('avatar', { tx: I.show(s, true) })), Image: u => V(mk('image', { url: String(u) })),
      Progress: (expr, max = 100) => V(mk('progress', { expr: String(expr), max: String(max) })), Chart: (kind, expr, color = 'var(--acc)') => V(mk('chart', { kind, expr: String(expr), col: color })),
      Toggle: (label, key) => V(mk('toggle', { tx: label, key })), Slider: (label, key, lo = 0, hi = 100, step = 1) => V(mk('slider', { tx: label, key, min: lo, max: hi, step })), TextField: (ph, key, enter) => V(mk('field', { ph, key, enter, tx: '' })), Picker: (label, key, opts) => V(mk('picker', { tx: label, key, opts })),
      Tabs: (key, pairs) => V(mk('tabs', { key, names: pairs.map(p => p.a[0]), k: pairs.map(p => asNode(p.a[1])) })), ForEach: (expr, view, empty) => V(mk('each', { expr: String(expr), k: [asNode(view)], empty })),
    };
    for (const [k, f] of Object.entries(defs)) G(k, f);
    const PWAJS = String.raw`(function(){try{var T=__T__,c=document.createElement('canvas');c.width=c.height=180;var x=c.getContext('2d'),g=x.createLinearGradient(0,0,180,180);g.addColorStop(0,'#7c5cff');g.addColorStop(1,'#19d3c5');x.fillStyle=g;x.fillRect(0,0,180,180);x.fillStyle='#fff';x.font='bold 96px -apple-system,Helvetica,Arial';x.textAlign='center';x.textBaseline='middle';x.fillText((T.trim()[0]||'O').toUpperCase(),90,98);var u=c.toDataURL('image/png'),l=document.createElement('link');l.rel='apple-touch-icon';l.href=u;document.head.appendChild(l);var m=document.createElement('link');m.rel='manifest';m.href=URL.createObjectURL(new Blob([JSON.stringify({name:T,short_name:T,display:'standalone',start_url:'.',background_color:'#0b1020',theme_color:'#0b1020',icons:[{src:u,sizes:'180x180',type:'image/png'}]})],{type:'application/manifest+json'}));document.head.appendChild(m);var st=document.createElement('style');st.textContent='body{padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}input,textarea,select{font-size:16px}';document.head.appendChild(st)}catch(e){}})();`;
    const build = (title, view, opts) => { const o = opts instanceof Map ? opts : new Map(), theme = o.get('theme') || 'aurora', init = o.get('state') instanceof Map ? Object.fromEntries([...o.get('state')].map(([k, v]) => [k, toJs(v)])) : {}; const n = asNode(view); n.st['max-width'] = n.st['max-width'] || String(o.get('width') || 760) + 'px'; n.st.margin = n.st.margin || '0 auto'; const tabs = (function f(x) { return x.t === 'tabs' ? [x] : x.k.flatMap(f); })(n); for (const t of tabs) if (!(t.key in init)) init[t.key] = t.names[0]; const body = rn(n); return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="' + esc(title) + '"><meta name="theme-color" content="#0b1020"><title>' + esc(title) + '</title><style>' + GCSS + '</style></head><body class="t-' + esc(theme) + '">' + body + '<scr' + 'ipt>window.__init=' + JSON.stringify(init).replace(/</g, '\\u003c') + ';' + GJS + ';' + PWAJS.replace('__T__', JSON.stringify(title).replace(/</g, '\\u003c')) + '</scr' + 'ipt></body></html>'; };
    ns('gui', { app: (title, view, opts) => { const html = build(title, view, opts); I.files.push({ name: 'index.html', content: html }); return html.length; }, html: (title, view, opts) => build(title, view, opts), themes: () => ['aurora', 'sunset', 'neon', 'paper', 'ocean'] });
  }
  const num = (v, w) => { if (typeof v !== 'number') throw I.err(`${w} needs numbers, got ${I.show(v, false)} (${I.typeOf(v)})`); return v; };
  ns('math', { pi: Math.PI, tau: Math.PI * 2, e: Math.E, inf: Infinity, sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, atan: Math.atan, atan2: Math.atan2, asin: Math.asin, acos: Math.acos, exp: Math.exp, ln: Math.log, log: N.log, log2: Math.log2, log10: Math.log10, floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, pow: Math.pow, hypot: Math.hypot, sign: Math.sign, min: N.min, max: N.max, clamp: N.clamp, lerp: N.lerp, radians: N.radians, degrees: N.degrees, gcd: N.gcd, factorial: N.factorial, is_prime: N.is_prime,
    fract: x => x - Math.floor(x), wrap: (x, a, b) => a + ((x - a) % (b - a) + (b - a)) % (b - a), angle: (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1), map_range: (x, a, b, c, d) => c + (x - a) * (d - c) / (b - a), dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1), smoothstep: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); } });
  const hash = (x, y, z) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647) + I.noiseSeed) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  I.noiseSeed = 1337;
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  ns('random', {
    seed: n => { I.rngState = (Math.floor(num(n, 'random.seed')) >>> 0) || 1; I.noiseSeed = I.rngState; }, float: (a, b) => a === undefined ? I.rand() : b === undefined ? I.rand() * a : a + I.rand() * (b - a),
    int: (a, b) => { if (b === undefined) { b = a; a = 0; } return a + Math.floor(I.rand() * (b - a + 1)); }, pick: l => { if (!l.length) throw I.err('random.pick() of an empty list'); return l[Math.floor(I.rand() * l.length)]; }, shuffle: l => Lm.shuffle(l),
    chance: p => I.rand() < p, gauss: (mu = 0, sd = 1) => { const u = 1 - I.rand(), v = I.rand(); return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); },
    noise: (x, y = 0, z = 0) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi, u = fade(xf), v = fade(yf), w = fade(zf); const L = (a, b, t) => a + (b - a) * t; return L(L(L(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), L(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v), L(L(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), L(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w); },
  });
  const p2 = n => String(n).padStart(2, '0'), DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  ns('time', { now: () => Date.now() / 1000, ms: () => Date.now(), year: () => new Date().getFullYear(), iso: () => new Date().toISOString(), month: () => new Date().getMonth() + 1, day: () => new Date().getDate(), hour: () => new Date().getHours(), minute: () => new Date().getMinutes(), second: () => new Date().getSeconds(), weekday: () => DAYS[new Date().getDay()], month_name: () => MONTHS[new Date().getMonth()], clock: () => { const d = new Date(); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; }, date: () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; } });
  const toJs = v => { if (v instanceof Variant) return v.def === OptionDef ? (v.name === 'Some' ? toJs(v.vals[0]) : null) : v.vals.length ? { [v.name]: v.vals.length === 1 ? toJs(v.vals[0]) : v.vals.map(toJs) } : v.name; if (v instanceof Struct) { const o = {}; for (const k in v.f) o[k] = toJs(v.f[k]); return o; } if (Array.isArray(v)) return v.map(toJs); if (v instanceof Tuple) return v.a.map(toJs); if (v instanceof Map) { const o = {}; for (const [k, x] of v) o[k] = toJs(x); return o; } return v === undefined ? null : v; };
  const fromJs = j => j === null ? undefined : Array.isArray(j) ? j.map(fromJs) : typeof j === 'object' ? new Map(Object.entries(j).map(([k, v]) => [k, fromJs(v)])) : j;
  ns('json', { encode: (v, pretty) => JSON.stringify(toJs(v), null, pretty ? 2 : 0), decode: s => { try { return Ok(fromJs(JSON.parse(s))); } catch (e) { return Err('bad JSON: ' + e.message); } } });
  ns('Vec', { new: () => [], from: l => I.toList(l).slice(), with_capacity: () => [] }); ns('String', { new: () => '', from: s => I.show(s, true) }); ns('HashMap', { new: () => new Map() }); ns('Box', { new: v => v }); ns('Rc', { new: v => v });
  // input: mouse, keyboard
  ns('mouse', { x: () => I.mouse.x, y: () => I.mouse.y, down: () => I.mouse.down, clicked: () => I.mouse.hit });
  const KEYALIAS = { left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', space: ' ', spacebar: ' ', esc: 'escape', return: 'enter' };
  const nk = k => { k = String(k).toLowerCase(); return KEYALIAS[k] || k; };
  ns('key', { down: k => I.keys.has(nk(k)), pressed: k => I.keyHit.has(nk(k)), any: () => I.keys.size > 0 });
  // ── xrpl.* and net.*: node operators' tools (fees, reserves, configs, JSON-RPC). Pure helpers work everywhere; net needs a host that allows the network (the command line does).
  {
    const B58 = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';
    const sha = bytes => { const K = [], H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]; for (let i = 2, n = 0; n < 64; i++) { let q = true; for (let j = 2; j * j <= i; j++) if (i % j === 0) { q = false; break; } if (q) K[n++] = (Math.cbrt(i) % 1 * 4294967296) | 0; }
      const l = bytes.length, w = []; const m = bytes.slice(); m.push(0x80); while (m.length % 64 !== 56) m.push(0); const bl = l * 8; for (let i = 7; i >= 0; i--) m.push(i > 3 ? 0 : (bl >>> (i * 8)) & 255);
      const r = (x, n) => (x >>> n) | (x << (32 - n));
      for (let o = 0; o < m.length; o += 64) { for (let i = 0; i < 16; i++) w[i] = (m[o + i * 4] << 24) | (m[o + i * 4 + 1] << 16) | (m[o + i * 4 + 2] << 8) | m[o + i * 4 + 3]; for (let i = 16; i < 64; i++) { const a = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), b = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + a + w[i - 7] + b) | 0; }
        let [a, b, c, d, e, f, g, h] = H; for (let i = 0; i < 64; i++) { const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0; }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0; }
      const out = []; for (const x of H) out.push((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); return out; };
    const m2o = v => { const o = {}; if (v instanceof Map) for (const [k, x] of v) o[k] = toJs(x); return o; };
    const sec = (title, lines) => lines.length ? '[' + title + ']\n' + lines.join('\n') + '\n\n' : '';
    const list = v => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]).map(x => String(x));
    const hostHttp = (method, url, body, headers) => { if (!I.host.http) throw I.err('net needs a host that allows network access. The ONYX command line does (node bin/onyx.js run file.onyx). The browser sandbox does not.'); return I.host.http(method, String(url), body === undefined ? '' : String(body), headers instanceof Map ? m2o(headers) : {}); };
    const rpc = (url, method, params) => { const body = JSON.stringify({ method: String(method), params: [params instanceof Map ? m2o(params) : {}] }); const t = hostHttp('POST', url, body, new Map([['Content-Type', 'application/json']])); let j; try { j = JSON.parse(t); } catch (e) { throw I.err('The node did not answer with JSON: ' + String(t).slice(0, 120)); } return fromJs(j.result || j); };
    const feeDrops = (count, o) => { const target = o.target || 256, mult = o.multiplier || 500, base = o.base_fee || 10, n = count + 1; const level = n <= target ? 256 : Math.max(256, Math.floor(mult * n * n / (target * target))); return Math.max(base, Math.ceil(level * base / 256)); };
    ns('xrpl', {
      drops: x => Math.round(num(x, 'xrpl.drops') * 1e6), xrp: d => num(d, 'xrpl.xrp') / 1e6,
      fmt: d => { const x = num(d, 'xrpl.fmt') / 1e6; return x.toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' XRP'; },
      reserve: (base, inc, owners = 0) => num(base, 'xrpl.reserve') + num(inc, 'xrpl.reserve') * num(owners, 'xrpl.reserve'),
      quorum: n => Math.ceil(0.8 * num(n, 'xrpl.quorum')),
      fault_tolerance: n => { n = num(n, 'xrpl.fault_tolerance'); const q = Math.ceil(0.8 * n); return new Map([['validators', n], ['quorum', q], ['can_be_offline', n - q], ['note', 'approximate: 80% agreement is needed to validate; safety also depends on how much your validators trust the same list']]); },
      open_ledger_fee: (count, o) => feeDrops(num(count, 'xrpl.open_ledger_fee'), o instanceof Map ? m2o(o) : {}),
      fee_curve: (upto, o) => { const oo = o instanceof Map ? m2o(o) : {}; const r = []; const step = Math.max(1, Math.round(num(upto, 'xrpl.fee_curve') / 40)); for (let c = 0; c <= upto; c += step) r.push(new Tuple([c, feeDrops(c, oo)])); return r; },
      valid_address: a => { a = String(a); if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(a)) return false; let n = 0n; for (const ch of a) { const i = B58.indexOf(ch); if (i < 0) return false; n = n * 58n + BigInt(i); } const bytes = []; while (n > 0n) { bytes.unshift(Number(n & 255n)); n >>= 8n; } for (const ch of a) { if (ch === 'r') bytes.unshift(0); else break; } if (bytes.length !== 25) return false; const h = sha(sha(bytes.slice(0, 21))); return bytes.slice(21).every((x, i) => x === h[i]); },
      rpc_body: (method, params) => JSON.stringify({ method: String(method), params: [params instanceof Map ? m2o(params) : {}] }),
      parse: t => { try { return fromJs(JSON.parse(String(t))); } catch (e) { throw I.err('xrpl.parse: that is not JSON'); } },
      rpc,
      validators_txt: (keys, o) => { const oo = o instanceof Map ? m2o(o) : {}; return sec('validators', list(keys)) + sec('validator_list_sites', list(oo.sites)) + sec('validator_list_keys', list(oo.list_keys)) + sec('validator_list_threshold', oo.threshold === undefined ? [] : [String(oo.threshold)]); },
      cfg: o => { const c = o instanceof Map ? m2o(o) : {}; const v = c.voting || {}; const port = (name, ip, p, proto, admin) => '[' + name + ']\nport = ' + p + '\nip = ' + ip + '\nprotocol = ' + proto + '\n' + (admin ? 'admin = ' + admin + '\n' : '') + '\n';
        let t = '# generated by ONYX (xrpl.cfg): review every line before running a node\n\n';
        t += '[server]\nport_rpc_admin_local\nport_peer\nport_ws_admin_local\n\n';
        t += port('port_rpc_admin_local', c.rpc_ip || '127.0.0.1', c.rpc_port || 5005, 'http', c.admin || '127.0.0.1');
        t += port('port_ws_admin_local', c.rpc_ip || '127.0.0.1', c.ws_port || 6006, 'ws', c.admin || '127.0.0.1');
        t += port('port_peer', '0.0.0.0', c.peer_port || 51235, 'peer');
        if (c.network_id !== undefined) t += '[network_id]\n' + c.network_id + '\n\n';
        t += '[node_size]\n' + (c.node_size || 'medium') + '\n\n';
        t += '[node_db]\ntype=NuDB\npath=' + (c.node_db_path || '/var/lib/rippled/db/nudb') + '\nonline_delete=' + (c.online_delete || 512) + '\nadvisory_delete=0\n\n';
        t += '[database_path]\n' + (c.database_path || '/var/lib/rippled/db') + '\n\n';
        t += '[debug_logfile]\n' + (c.debug_logfile || '/var/log/rippled/debug.log') + '\n\n';
        t += '[ledger_history]\n' + (c.ledger_history === undefined ? 256 : c.ledger_history) + '\n\n';
        t += '[fetch_depth]\n' + (c.fetch_depth || 'full') + '\n\n';
        t += '[sntp_servers]\ntime.windows.com\ntime.apple.com\ntime.nist.gov\npool.ntp.org\n\n';
        t += '[validators_file]\n' + (c.validators_file || 'validators.txt') + '\n\n';
        t += sec('ips', list(c.ips)) + sec('ips_fixed', list(c.ips_fixed));
        const vl = []; if (v.reference_fee !== undefined) vl.push('reference_fee = ' + Math.round(v.reference_fee)); if (v.account_reserve !== undefined) vl.push('account_reserve = ' + Math.round(v.account_reserve)); if (v.owner_reserve !== undefined) vl.push('owner_reserve = ' + Math.round(v.owner_reserve));
        t += sec('voting', vl);
        if (c.validator_token) t += '[validator_token]\n' + c.validator_token + '\n\n';
        t += sec('amendments', list(c.amendments)) + sec('veto_amendments', list(c.veto_amendments));
        t += '[ssl_verify]\n' + (c.ssl_verify === false ? 0 : 1) + '\n';
        return t; },
    });
    // node.*: run and watch a rippled process. Needs a host that allows running programs (CLI with --allow-exec).
    const needExec = () => { if (!I.host.exec) throw I.err('node needs permission to run programs. Start the command line with --allow-exec: node bin/onyx.js run file.onyx --allow-exec. The browser sandbox cannot.'); };
    const nodeStatus = url => { let r; try { r = rpc(url, 'server_info', new Map()); } catch (e) { return fromJs({ state: 'down', up: false }); }
      const info = r instanceof Map ? r.get('info') : null; if (!(info instanceof Map)) return fromJs({ state: 'down', up: false });
      const g = (m, k) => (m instanceof Map ? m.get(k) : undefined); const vl = g(info, 'validated_ledger');
      return fromJs({ up: true, state: g(info, 'server_state'), ledger: g(vl, 'seq'), peers: g(info, 'peers'), uptime: g(info, 'uptime'), load: g(info, 'load_factor'), build: g(info, 'build_version'), base_fee: g(vl, 'base_fee_xrp'), reserve_base: g(vl, 'reserve_base_xrp'), reserve_inc: g(vl, 'reserve_inc_xrp') }); };
    ns('node', {
      start: (cfg, o) => { needExec(); const c = o instanceof Map ? m2o(o) : {}; const args = ['--conf', String(cfg)]; if (c.standalone) args.unshift('-a', '--start'); const pid = I.host.exec(String(c.bin || 'rippled'), args, { log: String(c.log || 'onyx-out/rippled.log') }); return pid; },
      status: url => nodeStatus(String(url)),
      wait_ready: (url, secs) => { const end = Date.now() + 1000 * (secs === undefined ? 30 : num(secs, 'node.wait_ready')); while (Date.now() < end) { const s = nodeStatus(String(url)); if (s instanceof Map && s.get('up') === true) return true; if (I.host.sleep) I.host.sleep(1000); else break; } return false; },
      accept: url => rpc(String(url), 'ledger_accept', new Map()),
      stop: url => rpc(String(url), 'stop', new Map()),
    });
    ns('net', { get: (url, headers) => hostHttp('GET', url, '', headers), post: (url, body, headers) => hostHttp('POST', url, body, headers), json: (url) => { try { return fromJs(JSON.parse(hostHttp('GET', url, '', undefined))); } catch (e) { if (e instanceof OnyxError) throw e; throw I.err('net.json: the answer was not JSON'); } } });
  }
  ns('sound', { beep: (f = 440, d = 0.15, v = 0.2) => { if (I.host.beep) I.host.beep(num(f, 'sound.beep'), num(d, 'sound.beep'), num(v, 'sound.beep')); } });
  /* ---- network + XRPL node access (sync; host.http may override) ---- */
  const httpSync = (method, url, body, headers) => {
    if (I.host.http) return I.host.http(method, url, body, headers);
    if (typeof XMLHttpRequest !== 'undefined') { const x = new XMLHttpRequest(); x.open(method, url, false); for (const k in (headers || {})) x.setRequestHeader(k, headers[k]); x.send(body === undefined ? null : body); return { status: x.status, text: x.responseText }; }
    if (typeof require === 'function') { const cp = require('child_process'); const a = ['-sS', '-m', '20', '-X', method, '-w', '\n%{http_code}']; for (const k in (headers || {})) a.push('-H', k + ': ' + headers[k]); if (body !== undefined) a.push('--data-binary', body); a.push(url); const out = cp.execFileSync('curl', a, { encoding: 'utf8' }); const i = out.lastIndexOf('\n'); return { status: +out.slice(i + 1), text: out.slice(0, i) }; }
    throw new Error('no network available in this host');
  };
  const netRaw = (method, url, body, headers) => { try { const r = httpSync(method, String(url), body, headers); return r.status >= 200 && r.status < 300 ? { ok: true, text: r.text } : { ok: false, err: `HTTP ${r.status}: ${String(r.text).slice(0, 200)}` }; } catch (e) { return { ok: false, err: 'network error: ' + (e.message || e) }; } };
  const netCall = (m, u, b, h) => { const r = netRaw(m, u, b, h); return r.ok ? Ok(r.text) : Err(r.err); };
  ns('net', {
    get: url => netCall('GET', url), post: (url, body) => netCall('POST', url, typeof body === 'string' ? body : JSON.stringify(toJs(body)), { 'content-type': 'application/json' }),
    get_json: url => { const r = netRaw('GET', url); return r.ok ? I.global.get('json').v.members.decode(r.text) : Err(r.err); },
  });
  let XNODE = 'https://xrplcluster.com';
  const xrpRaw = (method, params) => {
    const r = netRaw('POST', XNODE, JSON.stringify({ method, params: [params || {}] }), { 'content-type': 'application/json' }); if (!r.ok) return r;
    try { const j = JSON.parse(r.text).result || {}; return j.status === 'error' ? { ok: false, err: `XRPL ${j.error}: ${j.error_message || j.error_exception || ''}` } : { ok: true, j }; } catch (e) { return { ok: false, err: 'bad XRPL reply: ' + e.message }; }
  };
  const xrpcall = (m, p) => { const r = xrpRaw(m, p); return r.ok ? Ok(fromJs(r.j)) : Err(r.err); };
  ns('xrpl', {
    node: url => { if (url !== undefined) XNODE = String(url).replace(/^wss?:\/\//, 'https://').replace(/:5006\d*$/, ''); return XNODE; },
    rpc: (method, params) => xrpcall(String(method), params === undefined ? {} : toJs(params)),
    server_info: () => xrpcall('server_info', {}), ledger: () => xrpcall('ledger', { ledger_index: 'validated' }),
    account_info: a => xrpcall('account_info', { account: String(a), ledger_index: 'validated' }),
    balance: a => { const r = xrpRaw('account_info', { account: String(a), ledger_index: 'validated' }); return r.ok ? Ok(Number(r.j.account_data.Balance) / 1e6) : Err(r.err); },
    lines: a => xrpcall('account_lines', { account: String(a), ledger_index: 'validated' }),
    tx: h => xrpcall('tx', { transaction: String(h) }), book: (gets, pays, limit) => xrpcall('book_offers', { taker_gets: toJs(gets), taker_pays: toJs(pays), limit: limit || 10 }),
  });
  ns('store', {
    get: k => { const m = I.host.store ? I.host.store.get(String(k)) : I.store.get(String(k)); if (m === null || m === undefined) return NONE; try { return Some(fromJs(JSON.parse(m))); } catch (e) { return NONE; } },
    set: (k, v) => { const j = JSON.stringify(toJs(v)); if (I.host.store) I.host.store.set(String(k), j); else I.store.set(String(k), j); }, remove: k => { if (I.host.store) I.host.store.remove(String(k)); else I.store.delete(String(k)); },
  });

  // easing: every function takes t from 0 to 1 and returns 0 to 1 (out_back / out_elastic may overshoot a little)
  const cl01 = t => Math.max(0, Math.min(1, t)), EZ = f => t => f(cl01(num(t, 'ease')));
  const bounce = t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; };
  ns('ease', {
    linear: EZ(t => t), in_quad: EZ(t => t * t), out_quad: EZ(t => 1 - (1 - t) * (1 - t)), in_out_quad: EZ(t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    in_cubic: EZ(t => t * t * t), out_cubic: EZ(t => 1 - Math.pow(1 - t, 3)), in_out_cubic: EZ(t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    in_out_sine: EZ(t => -(Math.cos(Math.PI * t) - 1) / 2), out_back: EZ(t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }),
    out_elastic: EZ(t => t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1), out_bounce: EZ(bounce),
  });
  // colors
  const NAMED = { white: '#ffffff', black: '#000000', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', cyan: '#00ffff', magenta: '#ff00ff', gray: '#808080', grey: '#808080', pink: '#ffc0cb', teal: '#008080', gold: '#ffd700', lime: '#00ff00', navy: '#000080' };
  const parseColor = s => {
    s = String(s).trim().toLowerCase(); if (NAMED[s]) s = NAMED[s]; let m;
    if ((m = /^#([0-9a-f]{3,8})$/.exec(s))) { let h = m[1]; if (h.length <= 4) h = [...h].map(c => c + c).join(''); const n = parseInt(h.slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1]; }
    if ((m = /^rgba?\(([^)]*)\)$/.exec(s))) { const p = m[1].split(',').map(parseFloat); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; }
    if ((m = /^hsla?\(([^)]*)\)$/.exec(s))) { const p = m[1].split(',').map(parseFloat), h = ((p[0] % 360) + 360) % 360, sa = p[1] / 100, l = p[2] / 100, f = n => { const k = (n + h / 30) % 12; return (l - sa * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; }; return [f(0), f(8), f(4), p[3] === undefined ? 1 : p[3]]; }
    return null;
  };
  const cssOf = c => { const r = Math.round(Math.max(0, Math.min(255, c[0]))), g = Math.round(Math.max(0, Math.min(255, c[1]))), b = Math.round(Math.max(0, Math.min(255, c[2]))), a = Math.max(0, Math.min(1, c[3])); return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`; };
  const pc = (c, f) => { const p = parseColor(c); if (!p) throw I.err(`${f} can't read the color ${I.show(c, false)}; use "#rrggbb", "red", canvas.rgb(..) or canvas.hsl(..)`); return p; };
  const fadeTo = (c, a) => { const p = pc(c, 'ui'); return cssOf([p[0], p[1], p[2], a]); };
  const mix = (a, b, t) => { const x = pc(a, 'color.mix'), y = pc(b, 'color.mix'); t = cl01(t); return cssOf(x.map((v, i) => v + (y[i] - v) * t)); };
  ns('color', { mix, alpha: (c, a) => { const p = pc(c, 'color.alpha'); return cssOf([p[0], p[1], p[2], cl01(a)]); }, lighten: (c, t) => mix(c, '#ffffff', t), darken: (c, t) => mix(c, '#000000', t), luminance: c => { const p = pc(c, 'color.luminance'); return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255; } });
  // canvas
  const C = I.canvas, cn = (v, f) => { if (typeof v !== 'number' || Number.isNaN(v)) throw I.err(`canvas.${f} needs numbers, but got ${I.show(v, false)} (${I.typeOf(v)})`); return v; };
  const col = c => { if (c === undefined || (c instanceof Variant && c.name === 'None')) return null; if (typeof c !== 'string') throw I.err(`a color must be text like "red", "#ff8800", canvas.hsl(200, 80, 50) or a gradient, got ${I.typeOf(c)}`); return c; };
  const pts = (l, f) => { if (!Array.isArray(l)) throw I.err(`canvas.${f} needs a list of points like [(0,0), (10,5)]`); return l.map(p => { const a = p instanceof Tuple ? p.a : p; if (!Array.isArray(a) || a.length < 2) throw I.err(`canvas.${f}: each point must be (x, y)`); return [cn(a[0], f), cn(a[1], f)]; }); };
  const stopsOf = (l, f) => {
    if (!Array.isArray(l) || !l.length) throw I.err(`canvas.${f} needs a list of colors like ["#fff", "#000"] or stops like [(0, "#fff"), (1, "#000")]`);
    return l.map((x, i) => { if (x instanceof Tuple) return '~' + cn(x.a[0], f) + '=' + col(x.a[1]); return '~' + (l.length === 1 ? 0 : +(i / (l.length - 1)).toFixed(4)) + '=' + col(x); }).join('');
  };
  const NN = (...a) => a.map(v => cn(v, 'shape'));
  const sh = (c, b, x, y) => { C.st.sh = { c: col(c) || 'black', b: Math.max(0, cn(b, 'shadow')), x: cn(x, 'shadow'), y: cn(y, 'shadow') }; };
  ns('canvas', {
    size: (w, h) => { C.w = cn(w, 'size'); C.h = cn(h === undefined ? w : h, 'size'); }, width: () => C.w, height: () => C.h, background: c => { C.bg = col(c) || '#000'; }, clear: () => { C.cmds.length = 0; },
    fill: c => { C.st.fill = col(c); }, no_fill: () => { C.st.fill = null; }, stroke: c => { C.st.stroke = col(c); }, no_stroke: () => { C.st.stroke = null; }, line_width: w => { C.st.lw = cn(w, 'line_width'); }, alpha: a => { C.st.a = Math.max(0, Math.min(1, cn(a, 'alpha'))); },
    font: f => { C.st.font = String(f); }, align: (a, v) => { a = String(a); C.st.align = a === 'centre' ? 'center' : a; if (v !== undefined) { v = String(v); C.st.base = v === 'center' || v === 'centre' ? 'middle' : v; } }, baseline: b => { C.st.base = String(b); },
    line_cap: c => { C.st.cap = String(c); }, line_join: j => { C.st.join = String(j); }, line_dash: l => { C.st.dash = Array.isArray(l) && l.length ? l.map(x => cn(x, 'line_dash')) : null; },
    shadow: (c, b = 12, x = 0, y = 4) => sh(c, b, x, y), glow: (c, b = 18) => sh(c, b, 0, 0), no_shadow: () => { C.st.sh = null; },
    blend: m => { m = String(m); C.st.blend = m === 'add' ? 'lighter' : m === 'normal' ? 'source-over' : m; },
    hsl: (h, s, l, a) => { h = ((cn(h, 'hsl') % 360) + 360) % 360; return a === undefined ? `hsl(${+h.toFixed(2)}, ${s}%, ${l}%)` : `hsla(${+h.toFixed(2)}, ${s}%, ${l}%, ${a})`; }, rgb: (r, g, b, a) => a === undefined ? `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})` : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a})`,
    linear_gradient: (x0, y0, x1, y1, stops) => `@lin(${cn(x0, 'linear_gradient')},${cn(y0, 'linear_gradient')},${cn(x1, 'linear_gradient')},${cn(y1, 'linear_gradient')})` + stopsOf(stops, 'linear_gradient'),
    radial_gradient: (x, y, r, stops, inner = 0) => `@rad(${cn(x, 'radial_gradient')},${cn(y, 'radial_gradient')},${cn(inner, 'radial_gradient')},${cn(r, 'radial_gradient')})` + stopsOf(stops, 'radial_gradient'),
    push: () => C.save(), pop: () => C.restore(), translate: (x, y) => C.mul([1, 0, 0, 1, cn(x, 'translate'), cn(y, 'translate')]), rotate: a => { a = cn(a, 'rotate'); C.mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }, scale: (x, y) => C.mul([cn(x, 'scale'), 0, 0, cn(y === undefined ? x : y, 'scale'), 0, 0]),
    clip_rect: (x, y, w, h) => C.push({ t: 'clip', shape: 'rect', x: cn(x, 'clip_rect'), y: cn(y, 'clip_rect'), w: cn(w, 'clip_rect'), h: cn(h, 'clip_rect') }), clip_circle: (x, y, r) => C.push({ t: 'clip', shape: 'circle', x: cn(x, 'clip_circle'), y: cn(y, 'clip_circle'), r: cn(r, 'clip_circle') }),
    clip_round: (x, y, w, h, r = 8) => C.push({ t: 'clip', shape: 'round', x: cn(x, 'clip_round'), y: cn(y, 'clip_round'), w: cn(w, 'clip_round'), h: cn(h, 'clip_round'), r: cn(r, 'clip_round') }),
    rect: (x, y, w, h) => C.push({ t: 'rect', x: cn(x, 'rect'), y: cn(y, 'rect'), w: cn(w, 'rect'), h: cn(h === undefined ? w : h, 'rect') }), round_rect: (x, y, w, h, r = 8) => C.push({ t: 'rrect', x: cn(x, 'round_rect'), y: cn(y, 'round_rect'), w: cn(w, 'round_rect'), h: cn(h, 'round_rect'), r: cn(r, 'round_rect') }),
    circle: (x, y, r) => C.push({ t: 'circle', x: cn(x, 'circle'), y: cn(y, 'circle'), r: cn(r, 'circle') }),
    ellipse: (x, y, rx, ry) => C.push({ t: 'ellipse', x: cn(x, 'ellipse'), y: cn(y, 'ellipse'), rx: cn(rx, 'ellipse'), ry: cn(ry, 'ellipse') }), line: (x1, y1, x2, y2) => C.push({ t: 'line', x1: cn(x1, 'line'), y1: cn(y1, 'line'), x2: cn(x2, 'line'), y2: cn(y2, 'line') }),
    polygon: l => C.push({ t: 'poly', pts: pts(l, 'polygon') }), polyline: l => C.push({ t: 'polyline', pts: pts(l, 'polyline') }),
    text: (s, x, y, size) => C.push({ t: 'text', str: I.show(s, true), x: cn(x, 'text'), y: cn(y, 'text'), size: size === undefined ? undefined : cn(size, 'text') }),
    outline_text: (s, x, y, size) => C.push({ t: 'text', mode: 'outline', str: I.show(s, true), x: cn(x, 'outline_text'), y: cn(y, 'outline_text'), size: size === undefined ? undefined : cn(size, 'outline_text') }),
    text_width: (s, size) => C.measure(I.show(s, true), C.st.font, size === undefined ? undefined : cn(size, 'text_width')),
    star: (x, y, r1, r2, n = 5) => { const p = []; for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r2 : r1, a = Math.PI * i / n - Math.PI / 2; p.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } C.push({ t: 'poly', pts: p }); },
    arc: (x, y, r, a0, a1) => C.push({ t: 'arc', x: cn(x, 'arc'), y: cn(y, 'arc'), r: cn(r, 'arc'), a0: cn(a0, 'arc'), a1: cn(a1, 'arc') }),
    pie: (x, y, r, a0, a1) => C.push({ t: 'pie', x: cn(x, 'pie'), y: cn(y, 'pie'), r: cn(r, 'pie'), a0: cn(a0, 'pie'), a1: cn(a1, 'pie') }),
    ring: (x, y, r0, r1, a0 = 0, a1 = Math.PI * 2) => C.push({ t: 'ring', x: cn(x, 'ring'), y: cn(y, 'ring'), r0: cn(r0, 'ring'), r1: cn(r1, 'ring'), a0: cn(a0, 'ring'), a1: cn(a1, 'ring') }),
    begin_path: () => { C.path = []; }, move_to: (x, y) => { C.path.push(['M', ...NN(x, y)]); }, line_to: (x, y) => { C.path.push(['L', ...NN(x, y)]); },
    curve_to: (x1, y1, x2, y2, x, y) => { C.path.push(['C', ...NN(x1, y1, x2, y2, x, y)]); }, quad_to: (cx, cy, x, y) => { C.path.push(['Q', ...NN(cx, cy, x, y)]); }, path_arc: (x, y, r, a0, a1) => { C.path.push(['A', ...NN(x, y, r, a0, a1)]); }, close_path: () => { C.path.push(['Z']); },
    fill_path: () => C.push({ t: 'path', ops: C.path.slice(), mode: 'fill' }), stroke_path: () => C.push({ t: 'path', ops: C.path.slice(), mode: 'stroke' }), draw_path: () => C.push({ t: 'path', ops: C.path.slice(), mode: 'both' }),
  });

  // ui: immediate-mode widgets. Call them every frame inside animate(); they draw AND react to the mouse.
  const nums = (l, f) => { if (!Array.isArray(l) || l.some(v => typeof v !== 'number' || !Number.isFinite(v))) throw I.err(`ui.${f} needs a list of numbers like [3, 5, 2]; got ${I.show(l, false)}`, undefined, 'build lists with [expr for i in 0..n]'); return l; };
  const UI = { accent: '#34d399', text: '#e6edf3', muted: '#8b949e', line: 'rgba(255,255,255,0.08)' };
  const UIF = s => `600 ${s}px -apple-system, "SF Pro Display", "Segoe UI", system-ui, sans-serif`;
  const withSt = fn => { const keep = C.st; C.st = { ...keep }; try { return fn(); } finally { C.st = keep; } };
  const inside = (x, y, w, h) => I.mouse.x >= x && I.mouse.x <= x + w && I.mouse.y >= y && I.mouse.y <= y + h;
  const lg = (x0, y0, x1, y1, a, b) => `@lin(${x0},${y0},${x1},${y1})~0=${a}~1=${b}`;
  const onAccent = c => { const p = parseColor(c); return p && (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255 > 0.58 ? '#08130d' : '#ffffff'; };
  const uiText = (s, x, y, size = 16, color, align = 'left') => withSt(() => { C.st.fill = color || UI.text; C.st.stroke = null; C.st.font = UIF(size); C.st.align = align; C.st.base = 'middle'; C.push({ t: 'text', str: I.show(s, true), x: num(x, 'ui.text'), y: num(y, 'ui.text') }); });
  const btn = (label, x, y, w, h, color, ghost) => {
    const hov = inside(x, y, w, h), dn = hov && I.mouse.down, click = hov && I.mouse.hit, ac = color || UI.accent, oy = dn ? 1 : 0, r = Math.min(14, h / 2);
    withSt(() => {
      C.st.stroke = null;
      if (ghost) { C.st.fill = hov ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.05)'; C.push({ t: 'rrect', x, y: y + oy, w, h, r }); C.st.fill = null; C.st.stroke = hov ? mix(ac, '#ffffff', 0.1) : UI.line; C.st.lw = 1; C.push({ t: 'rrect', x: x + .5, y: y + oy + .5, w: w - 1, h: h - 1, r }); }
      else { C.st.sh = { c: hov ? fadeTo(ac, 0.55) : 'rgba(0,0,0,0.35)', b: hov ? 26 : 16, x: 0, y: dn ? 2 : 6 }; C.st.fill = lg(x, y, x, y + h, mix(ac, '#ffffff', hov ? 0.28 : 0.16), ac); C.push({ t: 'rrect', x, y: y + oy, w, h, r }); }
    });
    uiText(label, x + w / 2, y + h / 2 + oy, Math.max(12, Math.min(20, h * 0.4)), ghost ? UI.text : onAccent(ac), 'center'); return click;
  };
  const prog = (x, y, w, h, f, color) => withSt(() => { f = cl01(f); const ac = color || UI.accent; C.st.stroke = null; C.st.fill = 'rgba(255,255,255,0.08)'; C.push({ t: 'rrect', x, y, w, h, r: h / 2 }); if (f > 0) { C.st.sh = { c: fadeTo(ac, 0.55), b: h * 1.6, x: 0, y: 0 }; C.st.fill = lg(x, y, x + w, y, ac, mix(ac, '#ffffff', 0.35)); C.push({ t: 'rrect', x, y, w: Math.max(h, w * f), h, r: h / 2 }); } });
  ns('ui', {
    accent: c => { UI.accent = col(c) || UI.accent; }, text: uiText, hover: (x, y, w, h) => inside(num(x, 'ui.hover'), num(y, 'ui.hover'), num(w, 'ui.hover'), num(h, 'ui.hover')), clicked: (x, y, w, h) => inside(x, y, w, h) && I.mouse.hit,
    backdrop: (c) => { const ac = col(c) || UI.accent; C.bg = lg(0, 0, 0, C.h, '#0f141b', '#06080c'); withSt(() => { C.st.stroke = null; C.st.a = 0.16; C.st.fill = `@rad(${C.w / 2},${-C.h * 0.1},0,${Math.max(C.w, C.h) * 0.9})~0=${ac}~1=rgba(0,0,0,0)`; C.push({ t: 'rect', x: 0, y: 0, w: C.w, h: C.h }); }); },
    card: (x, y, w, h, r = 18) => withSt(() => { C.st.stroke = null; C.st.sh = { c: 'rgba(0,0,0,0.5)', b: 32, x: 0, y: 12 }; C.st.fill = lg(x, y, x, y + h, '#1b222c', '#131820'); C.push({ t: 'rrect', x, y, w, h, r }); C.st.sh = null; C.st.fill = null; C.st.stroke = UI.line; C.st.lw = 1; C.push({ t: 'rrect', x: x + .5, y: y + .5, w: w - 1, h: h - 1, r }); }),
    button: (label, x, y, w, h, color) => btn(I.show(label, true), num(x, 'ui.button'), num(y, 'ui.button'), num(w, 'ui.button'), num(h, 'ui.button'), col(color), false),
    ghost_button: (label, x, y, w, h, color) => btn(I.show(label, true), num(x, 'ui.ghost_button'), num(y, 'ui.ghost_button'), num(w, 'ui.ghost_button'), num(h, 'ui.ghost_button'), col(color), true),
    progress: (x, y, w, h, f, color) => prog(num(x, 'ui.progress'), num(y, 'ui.progress'), num(w, 'ui.progress'), num(h, 'ui.progress'), num(f, 'ui.progress'), col(color)),
    ring: (x, y, r, thick, f, color) => withSt(() => { f = cl01(num(f, 'ui.ring')); const ac = col(color) || UI.accent, a0 = -Math.PI / 2; C.st.fill = null; C.st.lw = thick; C.st.cap = 'round'; C.st.stroke = 'rgba(255,255,255,0.07)'; C.push({ t: 'arc', x, y, r, a0: 0, a1: Math.PI * 2 }); if (f > 0.001) { C.st.sh = { c: fadeTo(ac, 0.6), b: thick * 1.8, x: 0, y: 0 }; C.st.stroke = lg(x - r, y - r, x + r, y + r, mix(ac, '#ffffff', 0.3), ac); C.push({ t: 'arc', x, y, r, a0, a1: a0 + Math.PI * 2 * f }); } }),
    toggle: (on, x, y, color) => { const w = 48, h = 28, click = inside(x, y, w, h) && I.mouse.hit, v = click ? !on : on, ac = col(color) || UI.accent; withSt(() => { C.st.stroke = null; C.st.fill = v ? ac : 'rgba(255,255,255,0.14)'; C.push({ t: 'rrect', x, y, w, h, r: h / 2 }); C.st.sh = { c: 'rgba(0,0,0,0.4)', b: 6, x: 0, y: 2 }; C.st.fill = '#ffffff'; C.push({ t: 'circle', x: v ? x + w - h / 2 : x + h / 2, y: y + h / 2, r: h / 2 - 3 }); }); return v; },
    slider: (v, x, y, w, lo = 0, hi = 1, color) => { v = num(v, 'ui.slider'); const ac = col(color) || UI.accent; if (I.mouse.down && inside(x - 12, y - 18, w + 24, 36)) v = lo + cl01((I.mouse.x - x) / w) * (hi - lo); const f = cl01((v - lo) / ((hi - lo) || 1)); prog(x, y - 3, w, 6, f, ac); withSt(() => { C.st.stroke = null; C.st.sh = { c: 'rgba(0,0,0,0.5)', b: 8, x: 0, y: 2 }; C.st.fill = '#ffffff'; C.push({ t: 'circle', x: x + w * f, y, r: 10 }); }); return v; },
    badge: (label, x, y, color) => { const s = I.show(label, true), ac = col(color) || UI.accent, w = C.measure(s, UIF(13), 13) + 22; withSt(() => { C.st.stroke = null; C.st.fill = fadeTo(ac, 0.16); C.push({ t: 'rrect', x, y, w, h: 24, r: 12 }); }); uiText(s, x + w / 2, y + 12, 13, ac, 'center'); return w; },
    bars: (x, y, w, h, vals, color) => withSt(() => { nums(vals, 'bars'); if (!vals.length) return; const ac = col(color) || UI.accent, mx = Math.max(...vals, 1e-9), n = vals.length, gap = Math.min(10, w / n * 0.25), bw = (w - gap * (n - 1)) / n; C.st.stroke = null; vals.forEach((v, i) => { const bh = Math.max(3, h * Math.max(0, v) / mx); C.st.fill = lg(0, y + h - bh, 0, y + h, mix(ac, '#ffffff', 0.25), ac); C.push({ t: 'rrect', x: x + i * (bw + gap), y: y + h - bh, w: bw, h: bh, r: Math.min(6, bw / 2) }); }); }),
    line_chart: (x, y, w, h, vals, color) => withSt(() => { nums(vals, 'line_chart'); if (vals.length < 2) return; const ac = col(color) || UI.accent, lo = Math.min(...vals), hi = Math.max(...vals), sp = (hi - lo) || 1, P = vals.map((v, i) => [x + w * i / (vals.length - 1), y + h - h * (v - lo) / sp]); C.st.stroke = null; C.st.fill = `@lin(0,${y},0,${y + h})~0=${fadeTo(ac, 0.35)}~1=rgba(0,0,0,0)`; C.push({ t: 'poly', pts: [...P, [x + w, y + h], [x, y + h]] }); C.st.fill = null; C.st.stroke = ac; C.st.lw = 3; C.st.join = 'round'; C.st.cap = 'round'; C.st.sh = { c: fadeTo(ac, 0.6), b: 12, x: 0, y: 0 }; C.push({ t: 'polyline', pts: P }); }),
  });
}

// ───────────────────────── public API ─────────────────────────
const Onyx = {
  version: '1.0.0', lex, parse, Interp, OnyxError, formatError, Canvas, fmtNum,
  run(src, host) { const I = new Interp(host); const value = I.run(src); return { interp: I, value }; },
};
if (typeof module !== 'undefined' && module.exports) module.exports = Onyx;
root.Onyx = Onyx;
})(typeof self !== 'undefined' ? self : globalThis);
