// ONYX test suite — run with: node tests/run.js
const Onyx = require('../src/onyx.js');
let pass = 0, fail = 0;
function out(src) { let o = ''; const I = new Onyx.Interp({ print: s => o += s }); I.run(src); return o.trimEnd(); }
function te(name, src, sub) { try { out(src); fail++; console.log('FAIL ' + name + ': expected an error'); } catch (e) { if (String(e.message).includes(sub)) pass++; else { fail++; console.log('FAIL ' + name + ': ' + e.message); } } }
function t(name, src, want) { try { const got = out(src); if (got === want) pass++; else { fail++; console.log(`FAIL ${name}\n  want: ${JSON.stringify(want)}\n  got:  ${JSON.stringify(got)}`); } } catch (e) { fail++; console.log(`FAIL ${name}: threw ${e.message}`); } }
function bad(name, src, msgPart, hintPart) { try { out(src); fail++; console.log(`FAIL ${name}: expected an error`); } catch (e) { const ok = e instanceof Onyx.OnyxError && e.message.includes(msgPart) && (!hintPart || (e.hint || '').includes(hintPart)); if (ok) pass++; else { fail++; console.log(`FAIL ${name}: got "${e.message}" / hint "${e.hint}"`); } } }

// syntax & basics
t('say command', 'say "a", 1 + 2', 'a 3');
t('interpolation', 'let x = 5\nsay "x={x} y={x * 2}"', 'x=5 y=10');
t('format specs', 'say "{3.14159:.2}|{5:>4}|{7:03}|{255:x}|{1234567:,}"', '3.14|   5|007|ff|1,234,567');
t('single-quote no interp', "say 'a {b} c'", 'a {b} c');
t('multiline string', 'say "a\nb"', 'a\nb');
t('number literals', 'say 1_000 + 0xff + 0b11', '1258');
t('expr fn', 'fn sq(n) = n * n\nsay sq(7)', '49');
t('implicit return', 'fn f(a) { let b = a + 1\n b * 2 }\nsay f(3)', '8');
t('default + named', 'fn f(a, b = 10, c = 100) = a + b + c\nsay f(1), f(1, c: 5)', '111 16');
t('if expr', 'say if 3 > 2 { "y" } else { "n" }', 'y');
t('else if chain', 'fn f(n) { if n < 0 { "neg" } else if n == 0 { "zero" } else { "pos" } }\nsay f(-1), f(0), f(5)', 'neg zero pos');
t('while/break', 'var i = 0\nwhile true { i += 1\n if i == 5 { break } }\nsay i', '5');
t('loop value', 'var i = 0\nsay loop { i += 3\n if i > 10 { break i } }', '12');
t('for range', 'var s = 0\nfor i in 1..=4 { s += i }\nsay s', '10');
t('continue', 'var s = 0\nfor i in 0..6 { if i % 2 == 0 { continue }\n s += i }\nsay s', '9');
t('comprehension', 'say [x * 2 for x in 1..=4 if x != 2]', '[2, 6, 8]');
t('nested comprehension', 'say [(a, b) for a in 1..=2 for b in 1..=2]', '[(1, 1), (1, 2), (2, 1), (2, 2)]');
t('map literal', 'let m = {a: 1, "b": 2}\nsay m["a"] + m["b"], m.len()', '3 2');
t('tuple index', 'let t = (1, "x")\nsay t.0, t.1', '1 x');
t('negative index', 'say [1,2,3][-1], "hello"[1..3], [1,2,3,4][..2]', '3 el [1, 2]');
t('line continuation', 'let x = 1 +\n 2\nlet y = [1,2,3]\n  .map(|a| a * 2)\n  .sum()\nsay x, y', '3 12');
t('semicolons ok', 'let a = 1; let b = 2; say a + b', '3');
t('comments', '/* block */ say 1 // line', '1');
t('modulo positive', 'say -1 % 5', '4');
t('friendly floats', 'say 0.1 + 0.2', '0.3');
t('and/or/not', 'say true and not false, false or true, 1 < 2 && 2 < 3', 'true true true');
t('rust macros', 'println!("{} + {} = {}", 1, 2, 3)\nlet v = vec![1, 2]\nsay v', '1 + 2 = 3\n[1, 2]');
t('rust compat let mut', 'let mut x = 1\nx += 1\nsay x', '2');
t('rust attrs ignored', '#[derive(Debug)]\nstruct P { x }\nsay P(1)', 'P { x: 1 }');

// conversions
t('to int', 'say "42" to int + 8, 3.99 to int, true to int', '50 3 1');
t('to str', 'say 5 to str + "!", [1, 2] to str', '5! [1, 2]');
t('to bool', 'say "yes" to bool, "no" to bool, 0 to bool', 'true false false');
t('to hex bin roman', 'say 255 to hex, 5 to bin, 1994 to roman', 'ff 101 MCMXCIV');
t('as cast', 'say "7" as int + 1, 2 as str', '8 2');
t('to_int result', 'say "12".to_int(), "x".to_int() ?? 0', 'Ok(12) 0');
t('from hex', 'say "ff".from_hex(), "0b101".from_bin()', 'Ok(255) Ok(5)');
t('units', 'say 1.convert("km", "m"), 100.convert("c", "f"), 1.convert("gb", "mb"), convert(1, "lb", "oz").round_to(2)', '1000 212 1024 16');
t('number nice', 'say 1234.5.to_money(), 21.to_ordinal(), 0.5.to_percent(), 1000000.commas()', '$1,234.50 21st 50% 1,000,000');
t('string case', 'say "HelloWorld".to_snake(), "a_b_c".to_camel(), "Hi There".to_kebab()', 'hello_world aBC hi-there');
t('json roundtrip', 'let j = json.encode({a: [1, 2]})\nsay j, json.decode(j).unwrap()["a"][1]', '{"a":[1,2]} 2');

// data types
t('struct + defaults', 'struct P { x, y = 7 }\nsay P(x: 1), P { x: 2, y: 3 }.y', 'P { x: 1, y: 7 } 3');
t('struct update', 'struct P { x, y }\nlet a = P(1, 2)\nsay P { x: 9, ..a }', 'P { x: 9, y: 2 }');
t('methods + Self', 'struct C { n }\nimpl C { fn new(n) = Self(n)\n fn inc(self) { self.n += 1\n self } }\nsay C::new(1).inc().n', '2');
t('enum + match', 'enum S { A(x), B }\nfn f(s) = match s { A(x) if x > 5 => "big", A(_) => "small", B => "b" }\nsay f(A(9)), f(A(1)), f(B)', 'big small b');
t('enum path', 'enum S { A(x), B }\nsay S::A(1), S::B', 'A(1) B');
t('enum methods', 'enum L { R, G }\nimpl L { fn n(self) = match self { R => G, G => R } }\nsay R.n()', 'G');
t('trait default', 'trait T { fn a(self)\n fn b(self) = "b" + self.a() }\nstruct X {}\nimpl T for X { fn a(self) = "a" }\nsay X {}.b()', 'ba');
t('impl on num', 'impl num { fn dbl(self) = self * 2 }\nsay 4.dbl()', '8');
t('struct equality', 'struct P { x }\nsay P(1) == P(1), P(1) == P(2)', 'true false');
t('custom to_str', 'struct P { x }\nimpl P { fn to_str(self) = "P<{self.x}>" }\nsay P(3), "{P(4)}"', 'P<3> P<4>');
t('list destructure', 'let [a, ..rest] = [1, 2, 3]\nlet (x, y) = (5, 6)\nsay a, rest, x + y', '1 [2, 3] 11');
t('match ranges/or', 'fn f(n) = match n { 0 => "z", 1 | 2 => "s", 3..=9 => "m", _ => "l" }\nsay f(0), f(2), f(5), f(50)', 'z s m l');
t('match list', 'fn f(l) = match l { [] => "e", [x] => "one", [x, ..r] => "many" }\nsay f([]), f([1]), f([1,2])', 'e one many');
t('at binding', 'say match 5 { n @ 1..=9 => n * 2, _ => 0 }', '10');
t('is test', 'enum S { A(x), B }\nsay A(1) is A, B is A, 5 is _', 'true false true');
t('option methods', 'say Some(3).map(|x| x + 1), None.unwrap_or(9), [1,2].first(), [].first()', 'Some(4) 9 Some(1) None');
t('try operator', 'fn f(s) { let n = s.to_int()?\n Ok(n * 2) }\nsay f("4"), f("z").is_err()', 'Ok(8) true');
t('if let / while let', 'var s = [1,2,3]\nvar t = 0\nwhile let Some(x) = s.pop() { t += x }\nif let Some(z) = Some(5) { t += z }\nsay t', '11');

// functional
t('closures', 'fn mk(n) = |x| x + n\nsay mk(5)(10)', '15');
t('pipe', 'say [1,2,3,4] |> filter(|x| x % 2 == 0) |> map(|x| x * 10) |> sum()', '60');
t('pipe fn', 'fn dbl(x) = x * 2\nsay 5 |> dbl |> dbl', '20');
t('UFCS call', 'say sum([1,2,3]), len("héllo"), sorted([3,1,2])', '6 5 [1, 2, 3]');
t('group_by', 'say [1,2,3,4,5].group_by(|x| x % 2)', '{1: [1, 3, 5], 0: [2, 4]}');
t('sort_by', 'say ["bb", "a", "ccc"].sorted_by(|s| -s.len())', '["ccc", "bb", "a"]');
t('defer', 'fn f() { defer say "bye"\n say "hi" }\nf()', 'hi\nbye');
t('recursion', 'fn fact(n) = if n <= 1 { 1 } else { n * fact(n - 1) }\nsay fact(10)', '3628800');
t('range methods', 'say (1..=5).to_list().sum(), (0..10).step_by(3), 3 in 1..5', '15 [0, 3, 6, 9] true');
t('strings', 'say "a,b,c".split(",").len(), "  x ".trim(), "ab".repeat(2), "abc".reverse(), "x".pad_left(3, "-")', '3 x abab cba --x');
t('random seeded', 'random.seed(5)\nlet a = random.int(1, 100)\nrandom.seed(5)\nsay a == random.int(1, 100)', 'true');
t('math ns', 'say math.sqrt(16), math.pi > 3, math.clamp(15, 0, 10), 7.div(2)', '4 true 10 3');

// types & contracts
t('typed ok', 'fn f(a: int, b: str) -> str = b * a\nsay f(2, "x")', 'xx');
t('contract ok', 'fn f(n) requires n > 0 ensures result > n = n + 1\nsay f(1)', '2');
t('tests run', 'test "a" { assert_eq(1, 1) }\ntest "b" { assert_eq(1, 2) }', '');
t('main auto-run', 'fn main() { say "from main" }', 'from main');

// errors & hints
bad('unknown name + suggestion', 'let count = 1\nsay cuont', "I don't know what `cuont` is", 'did you mean `count`');
bad('immutable assign', 'let x = 1\nx = 2', 'not mutable', 'var x');
bad('immutable push', 'let xs = [1]\nxs.push(2)', 'not mutable', 'var xs');
bad('wrong arg count', 'fn f(a) = a\nf(1, 2)', 'takes 1 argument', 'signature');
bad('missing arg', 'fn f(a, b) = a\nf(1)', 'missing argument `b`');
bad('typo method', 'say [1].lenght()', 'no method', 'did you mean');
bad('typo field', 'struct P { name }\nsay P("a").nmae', 'no field', 'name');
bad('unknown named arg', 'fn f(size) = size\nf(sise: 1)', 'no parameter', 'size');
bad('type annotation', 'fn f(a: int) = a\nf("x")', 'should be int');
bad('if needs bool', 'if 1 { }', 'true or false');
bad('index range', 'say [1, 2][5]', 'outside this list', '0 to 1');
bad('missing map key', 'say {a: 1}["b"]', 'no key', 'get');
bad('div zero', 'say 1 / 0', 'division by zero');
bad('match miss', 'enum S { A, B, C }\nfn f(s) = match s { A => 1, B => 2 }\nf(C)', 'no match arm', 'C');
bad('bad variant name', 'enum S { A, B }\nfn f(s) = match s { A => 1, Bee => 2 }\nf(B)', "don't know a variant");
bad('requires broken', 'fn f(n) requires n > 0 = n\nf(0)', 'contract broken');
bad('ensures broken', 'fn f(n) ensures result > 100 = n\nf(1)', 'did not keep its promise');
bad('missing trait method', 'trait T { fn a(self) }\nstruct X {}\nimpl T for X { }', 'missing: a');
bad('infinite loop guard', 'loop { }', 'ran', 'loop');
bad('stack overflow', 'fn f(n) = f(n + 1)\nf(0)', 'too deep');
bad('syntax: unclosed', 'fn f() {\n say 1', 'never closed');
bad('syntax: string', 'say "abc', 'never closed');
bad('bad conversion', 'say "abc" to int', "can't turn");
bad('unknown unit', 'say 1.convert("kmm", "m")', "can't convert");
bad('unwrap None', 'None.unwrap()', 'unwrap() on None');
bad('line numbers', 'say 1\nsay 2\nsay nope', "don't know");

// tests block runner
{ const I = new Onyx.Interp({ print() { } }); I.run('test "a" { assert_eq(1, 1) }\ntest "b" { assert_eq(1, 2) }', { autoMain: false }); const r = I.runTests(); if (r.length === 2 && r[0].ok && !r[1].ok) pass++; else { fail++; console.log('FAIL test runner', JSON.stringify(r)); } }
// canvas + files + svg
{ const I = new Onyx.Interp({ print() { } }); I.run('canvas.size(100, 50)\ncanvas.fill("red")\ncanvas.circle(10, 10, 5)\ncanvas.push()\ncanvas.translate(5,5)\ncanvas.rect(0,0,3,3)\ncanvas.pop()\nemit("a.txt", "hi")'); const svg = I.canvas.toSVG(); if (svg.includes('<circle') && svg.includes('<rect') && I.files.length === 1 && I.canvas.count === 2) pass++; else { fail++; console.log('FAIL canvas', svg); } }
// every example parses
{ const fs = require('fs'); for (const f of fs.readdirSync(__dirname + '/../examples')) { try { Onyx.parse(fs.readFileSync(__dirname + '/../examples/' + f, 'utf8')); pass++; } catch (e) { fail++; console.log('FAIL example', f, e.message); } } }


// text blocks, fill, debug helpers
t('text block keeps quotes and braces', 'let p = """<a href="#">{x}</a>\n<b>"""\nsay p.len(), p.contains(\'{x}\')', '23 true');
t('fill templates', 'say fill("""<h1>{{t}}</h1>""", {t: "Hi"})', '<h1>Hi</h1>');
bad('html in a normal string gets a hint', 'emit("a", "<p class="x">hi <a href="#">y</a></p>")', "understand the character", 'text block');
bad('unclosed text block', 'let a = """oops', 'never closed');
{ const I = new Onyx.Interp({ print() { } }); I.trace = []; I.run('var n = 1\nfn sq(x) = x * x\nsq(sq(3))'); const g = I.userGlobals().map(x => x.name).join(); if (g === 'sq,n' && I.trace.length === 2 && I.trace[1].ret === '81' && I.trace[0].ret === '9') pass++; else { fail++; console.log('FAIL trace/userGlobals', g, JSON.stringify(I.trace)); } }

{ const I = new Onyx.Interp({ print() { } }); I.rec = []; I.run('var t = 0\nfor i in 1..=3 {\n  t += i * 2\n}'); const r = I.rec; if (r.length === 5 && r[3].vars.t === '12' && r[1].vars.i === '1') pass++; else { fail++; console.log('FAIL time-travel recorder', r.length, JSON.stringify(r.map(x => x.vars))); } }
// canvas engine v2
{
  const run = (src, host = {}) => { const I = new Onyx.Interp({ print() { }, ...host }); I.run(src); return I; };
  const chk = (name, ok, info) => { if (ok) pass++; else { fail++; console.log('FAIL ' + name, info || ''); } };
  let I = run('canvas.size(200,100)\ncanvas.fill("#fff")\ncanvas.stroke("red")\ncanvas.line_width(12)\ncanvas.font("bold 64px monospace")\ncanvas.text("05:00", 10, 50)');
  let tx = I.canvas.cmds.find(c => c.t === 'text'); chk('text keeps its own font size', Onyx.Canvas.css(tx.s.font, tx.size) === 'bold 64px monospace', Onyx.Canvas.css(tx.s.font, tx.size));
  chk('text size override', Onyx.Canvas.css('bold 64px monospace', 20) === 'bold 20px monospace');
  chk('plain family + size', Onyx.Canvas.css('serif', 30) === '30px serif');
  // replay with a recording fake ctx: text must be filled and never stroked
  const calls = []; const fake = new Proxy({}, { get: (t, k) => k in t ? t[k] : (...a) => { calls.push(String(k)); return k === 'createLinearGradient' || k === 'createRadialGradient' ? { addColorStop() { } } : undefined; }, set: (t, k, v) => { t[k] = v; return true; } });
  I.canvas.replay(fake, 1); chk('text is fill-only', calls.includes('fillText') && !calls.includes('strokeText'), calls.join());
  I = run('canvas.size(100,100)\nlet g = canvas.linear_gradient(0,0,100,0,["#f00", "#00f"])\ncanvas.fill(g)\ncanvas.rect(0,0,100,100)\nlet r = canvas.radial_gradient(50,50,40,[(0,"white"),(1,"black")])\ncanvas.fill(r)\ncanvas.circle(50,50,40)');
  let svg = I.canvas.toSVG(); chk('gradients in svg', svg.includes('<linearGradient') && svg.includes('<radialGradient') && svg.includes('url(#g0)') && svg.includes('url(#g1)'), svg);
  calls.length = 0; I.canvas.replay(fake, 1); chk('gradients replay', calls.includes('createLinearGradient') && calls.includes('createRadialGradient'));
  I = run('canvas.size(100,100)\ncanvas.push()\ncanvas.clip_circle(50,50,30)\ncanvas.fill("red")\ncanvas.rect(0,0,100,100)\ncanvas.pop()\ncanvas.rect(0,0,5,5)\ncanvas.glow("lime", 20)\ncanvas.circle(10,10,5)');
  svg = I.canvas.toSVG(); chk('clip + glow in svg', svg.includes('<clipPath') && svg.includes('</g>') && svg.includes('feDropShadow'), svg);
  chk('count ignores save/restore/clip', I.canvas.count === 3, I.canvas.count);
  I = run('canvas.size(100,100)\ncanvas.begin_path()\ncanvas.move_to(10,10)\ncanvas.curve_to(20,0,40,0,50,10)\ncanvas.quad_to(60,30,50,50)\ncanvas.path_arc(50,50,10,0,3)\ncanvas.close_path()\ncanvas.fill_path()\ncanvas.stroke_path()\ncanvas.ring(50,50,20,30,0,2)\ncanvas.pie(50,50,20,0,1)\ncanvas.arc(50,50,20,0,4)\ncanvas.round_rect(5,5,40,20,6)');
  svg = I.canvas.toSVG(); chk('paths, ring, pie, arc, round_rect', (svg.match(/<path /g) || []).length === 5 && svg.includes('rx="6"'), svg);
  // input
  I = run('var n = 0\nfn tick() { if key.pressed("left") { n += 1 }\n if key.down("space") { n += 10 }\n if mouse.clicked() { n += 100 } }\ntick()'); I.keyEvent('arrowleft', true); I.keyEvent(' ', true); I.mouse.hit = true;
  const f = I.global.get('tick').v; I.begin(); I.callValue(f, [], null, null); const n = I.global.get('n').v; chk('keys + click', n === 111, n); I.endFrame(); chk('endFrame clears hits', !I.mouse.hit && I.keyHit.size === 0 && I.keys.has('arrowleft'));
  // feature pack v2.1
  t('str case', 'say "Hello World foo".snake_case(), "hello_world".camel_case(), "a b".pascal_case(), "Héllo Wörld!".slugify()', 'hello_world_foo helloWorld AB Hello-World' .replace('AB Hello-World','AB hello-world'));
  t('str misc', 'say "kitten".levenshtein("sitting"), "racecar".is_palindrome(), "abc".rot13(), "ab".to_base64(), "1234567".mask(3), "x y z".word_count()', '3 true nop YWI= ****567 3');
  t('str truncate wrap', 'say "hello world".truncate(8), "aa bb cc dd".wrap_text(5)', 'hello w… aa bb\ncc dd');
  t('list stats', 'say [3,1,2,9].median(), [1,2,3,4].variance(), [1,2,3,4,5].percentile(50), [1,5,2,8].argmax()', '2.5 1.25 3 3');
  t('list combos', 'say [1,2,3].combinations(2).len(), [1,2,3].permutations().len(), [[1,2],[3,4]].transpose(), [1,2,3,4].rotate(1)', '3 6 [[1, 3], [2, 4]] [2, 3, 4, 1]');
  t('list sets', 'say [1,2,3].intersect([2,3,4]), [1,2].union([2,3]), [1,2,3].difference([2]), [1,2,5,9].binary_search(5)', '[2, 3] [1, 2, 3] [1, 3] Some(2)');
  t('list cumsum', 'say [1,2,3].cumsum(), [1,4,9].diffs(), [1,2,3].normalize(), [1,5,2,8].sparkline()', '[1, 3, 6] [3, 5] [0, 0.5, 1] ▁▅▂█');
  t('map extras', 'let m = {"a": 1, "b": 2}\nsay m.invert().len(), m.pick(["a"]), m.omit(["a"]), m.max_key()', '2 {"a": 1} {"b": 2} Some("b")');
  t('num extras', 'say lcm(4, 6), fib(10), is_square(49), digit_sum(123), prime_factors(12), binomial(5, 2), modulo(-1, 5), to_words(42)', '12 55 true 6 [2, 2, 3] 10 4 forty-two');
  t('hof', 'let f = memoize(|n| n * 2)\nsay f(4), f(4), compose(|x| x + 1, |x| x * 2)(5), pipe(3, |x| x + 1, |x| x * 10)', '8 8 11 40');
  t('dates', 'say date.format(86400 * 400, "YYYY"), date.is_leap(2024), date.days_in_month(2024, 2), date.diff_days(0, 172800), date.month_name(3)', '1971 true 29 2 March');
  t('colors ns', 'say colors.mix("#000000", "#ffffff", 0.5), colors.invert("#000000"), colors.contrast("#ffffff"), colors.gradient("#000000", "#ffffff", 3).len()', '#808080 #ffffff #000000 3');
  t('vec ns', 'say vec.add((1, 2), (3, 4)), vec.len((3, 4)), vec.dot((1, 2), (3, 4)), vec.dist((0, 0), (3, 4))', '(4, 6) 5 11 5');
  t('bits ns', 'say bits.band(6, 3), bits.bor(6, 3), bits.xor(6, 3), bits.shl(1, 4), bits.popcount(255), bits.test(5, 2)', '2 7 5 16 8 true');
  t('rng ns', 'say rng.int(3, 3), rng.pick([7]), rng.chance(1), rng.dice(2, 1), rng.uuid().len()', '3 7 true 2 36');
  t('pretty', 'say bar(5, 10, 10), progress(50), box("hi")', '█████░░░░░ [##########..........] 50% ┌────┐\n│ hi │\n└────┘');
  t('table', 'say table([(1, "a")], ("n", "s"))', '┌───┬───┐\n│ n │ s │\n├───┼───┤\n│ 1 │ a │\n└───┴───┘');
  // inventions pack v3.0
  t('signal', 'var log = []\nlet s = signal(1)\ns.on(|v| log.push(v))\ns.set(5)\ns.set(5)\ns.set(7)\nsay log, s.get()', '[5, 7] 7');
  t('undoable', 'let u = undoable(1)\nu.set(2)\nu.set(3)\nsay u.undo(), u.undo(), u.redo(), u.can_redo()', '2 1 2 true');
  t('streams', 'say naturals().map(|x| x * x).filter(|x| x % 2 == 0).take(4), iterate(1, |x| x * 2).take(5), cycle_of([1, 2]).take(3)', '[0, 4, 16, 36] [1, 2, 4, 8, 16] [1, 2, 1]');
  t('ratio + big + dec', 'say ratio(1, 2).add(ratio(1, 3)).to_str(), big(2).pow(100).to_str(), dec.add("0.1", "0.2"), dec.round("2.675", 2)', '5/6 1267650600228229401496703205376 0.3 2.68');
  t('units', 'say unit(5, "km").to("mi").to_str(), unit(100, "C").to("F").to_str(), unit(1, "GB").to("MB").to_str()', '3.106856 mi 212 F 1024 MB');
  te('unit mismatch', 'unit(1, "m").to("kg")', "can't convert");
  t('matrix', 'say matrix.mul([[1, 2], [3, 4]], [[5, 6], [7, 8]]), matrix.det([[1, 2], [3, 4]]), matrix.inverse([[4, 7], [2, 6]])', '[[19, 22], [43, 50]] -2 [[0.6, -0.7], [-0.2, 0.4]]');
  t('graph', 'let g = {"a": ["b", "c"], "b": ["d"], "c": ["d"], "d": []}\nsay graph.bfs(g, "a"), graph.topo(g), graph.has_path(g, "a", "d")', '["a", "b", "c", "d"] ["a", "c", "b", "d"] true');
  t('weighted shortest', 'let g = {"a": {"b": 1, "c": 5}, "b": {"c": 1}, "c": {}}\nsay graph.shortest(g, "a", "c")', 'Some((["a", "b", "c"], 2))');
  t('fsm', 'let m = fsm("idle", {"idle": {"go": "run"}, "run": {"stop": "idle"}})\nsay m.send("go"), m.can("go"), m.history()', 'run false ["idle", "run"]');
  t('query', 'let p = [{"n": "ann", "a": 31}, {"n": "bob", "a": 17}, {"n": "cy", "a": 45}]\nsay query(p).where(|x| x["a"] >= 18).order_desc(|x| x["a"]).select(|x| x["n"]).to_list(), query(p).avg(|x| x["a"])', '["cy", "ann"] 31');
  t('check', 'say check({"name": "ann", "age": "x"}, {"name": "str", "age": "int"}), check({"name": "ann"}, {"name": "str"})', 'Err("age: expected int, got str") Ok({"name": "ann"})');
  te('require', 'require(1 > 2, "math is broken")', 'math is broken');
  t('calc', 'say calc("2 + 3 * (4 - 1)^2 / 3"), calc("sqrt(16) + x", {"x": 1})', '11 5');
  t('regex', 'say regex.find_all("a1b22c333", "\\\\d+"), regex.groups("2026-12-20", "(\\\\d+)-(\\\\d+)-(\\\\d+)"), regex.replace("a b", " ", "_")', '["1", "22", "333"] Some(["2026", "12", "20"]) a_b');
  t('diff', 'say diff("a\\nb\\nc", "a\\nx\\nc")', '  a\n- b\n+ x\n  c');
  t('seeded rng', 'say seeded(7).int(1, 1000) == seeded(7).int(1, 1000), seeded(7).shuffle([1, 2, 3]).len()', 'true 3');
  t('ml', 'say ml.linreg([1, 2, 3, 4], [2, 4, 6, 8]), ml.correlation([1, 2, 3], [2, 4, 6]), ml.knn([[0, 0], [10, 10]], ["a", "b"], [9, 9], 1)', '(2, 0) 1 b');
  t('text intelligence', 'say text.soundex("Robert"), text.is_anagram("listen", "silent"), text.syllables("banana"), text.keywords("cat cat dog", 1)', 'R163 true 3 ["cat"]');
  t('ciphers', 'say cipher.caesar("abc", 3), cipher.vigenere("attackatdawn", "lemon"), cipher.vigenere("lxfopvefrnhr", "lemon", true), cipher.morse("sos")', 'def lxfopvefrnhr attackatdawn ... --- ...');
  t('sha256', 'say crypto.sha256("abc")', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  t('semver duration humanize', 'say semver.bump("1.2.3", "minor"), semver.compare("1.10.0", "1.9.0"), duration.format(5400), humanize.bytes(1536), humanize.plural(2, "city"), humanize.list(["a", "b", "c"])', '1.3.0 1 1h 30m 1.5 KB 2 cities a, b and c');
  t('data structures', 'let tr = trie(["car", "cart", "dog"])\nlet q = pq()\nq.push("low", 5)\nq.push("hi", 1)\nlet c = lru(2)\nc.set("a", 1)\nc.set("b", 2)\nc.get("a")\nc.set("c", 3)\nsay tr.with_prefix("ca"), q.pop(), c.keys(), counter(["a", "b", "a"]).most_common(1)', '["car", "cart"] Some("hi") ["a", "c"] [("a", 2)]');
  t('interval tween physics', 'say interval(0, 10).contains(5), tween(0, 100, 2).at(1), physics.kinetic(2, 3), lazy(|| 42).force()', 'true 50 9 42');
  // gui kit v4.0
  t('gui html', 'let h = gui.html("T", VStack([Text("Hi $n").bold(), Button("Go", "inc:n").ghost()]), {"state": {"n": 1}})\nsay h.contains("data-b=\\"n\\""), h.contains("data-a=\\"inc:n\\""), h.contains("class=\\"btn ghost"), h.contains("font-weight:700"), h.contains("window.__init={\\"n\\":1}")', 'true true true true true');
  t('gui app emits', 'let n = gui.app("A", Title("x"))\nsay n > 1000', 'true');
  te('gui bad child', 'gui.html("T", VStack([5]))', 'view list can only hold views');
  t('gui tabs state', 'say gui.html("T", Tabs("t", [("A", Text("a")), ("B", Text("b"))])).contains("\\"t\\":\\"A\\"")', 'true');
  // helpers
  t('ease', 'say ease.out_quad(0.5), ease.linear(2), ease.in_out_cubic(0)', '0.75 1 0');
  t('color mix', 'say color.mix("#000000", "#ffffff", 0.5), color.alpha("#ff0000", 0.5)', 'rgb(128, 128, 128) rgba(255, 0, 0, 0.5)');
  t('color lighten + luminance', 'say color.lighten("#000000", 1), color.luminance("#ffffff")', 'rgb(255, 255, 255) 1');
  t('math extras', 'say math.fract(2.25), math.wrap(370, 0, 360), math.angle(0, 0, 0, 1) > 1.5', '0.25 10 true');
  t('store', 'store.set("hi", [1, 2, 3])\nsay store.get("hi"), store.get("nope")', 'Some([1, 2, 3]) None');
  t('time helpers', 'say time.clock().len(), time.date().len()', '8 10');
  I = run('canvas.size(400,300)\nui.backdrop()\nui.card(20,20,360,200)\nlet go = ui.button("Start", 40, 40, 120, 44)\nui.ghost_button("Reset", 180, 40, 120, 44)\nui.ring(200,150,50,10,0.6)\nui.progress(40,200,300,10,0.5)\nvar on = ui.toggle(false, 40, 100)\nvar v = ui.slider(0.5, 40, 130, 200)\nui.badge("LIVE", 300, 100)\nui.bars(40,150,100,40,[1,3,2])\nui.line_chart(150,150,100,40,[1,3,2,5])\nui.text("Hi", 10, 10, 14)\nsay go, on, v');
  chk('ui kit draws', I.canvas.count > 20); svg = I.canvas.toSVG(); chk('ui kit exports svg', svg.includes('<svg') && svg.includes('Start'));
  I = run('canvas.size(300,300)\nui.backdrop()\nlet c = ui.button("Go", 10, 10, 100, 40)\nsay c', {}); 
  { const J = new Onyx.Interp({ print: s => { out2 += s; } }); var out2 = ''; J.mouse.x = 20; J.mouse.y = 20; J.mouse.hit = true; J.run('let c = ui.button("Go", 10, 10, 100, 40)\nsay c'); chk('button click', out2.trim() === 'true', out2); }
}

// ── xrpl.* and net.*
t('xrpl drops and xrp', 'say xrpl.drops(1.5), xrpl.xrp(2500000), xrpl.fmt(12345678)', '1500000 2.5 12.345678 XRP');
t('xrpl reserve and quorum', 'say xrpl.reserve(10, 2, 5), xrpl.quorum(7), xrpl.quorum(35)', '20 6 28');
t('xrpl fee escalation', 'say xrpl.open_ledger_fee(100), xrpl.open_ledger_fee(600), xrpl.open_ledger_fee(600, {target: 1000})', '10 108 10');
t('xrpl address check', 'say xrpl.valid_address("rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh"), xrpl.valid_address("rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTX"), xrpl.valid_address("nope")', 'true false false');
t('xrpl rpc body', 'say xrpl.rpc_body("account_info", {account: "rX", ledger_index: "validated"})', '{"method":"account_info","params":[{"account":"rX","ledger_index":"validated"}]}');
t('xrpl cfg voting', 'let c = xrpl.cfg({voting: {reference_fee: 10, account_reserve: 1000000, owner_reserve: 200000}, ips_fixed: ["10.0.0.2 51235"]})\nsay c.contains("[voting]\\nreference_fee = 10\\naccount_reserve = 1000000\\nowner_reserve = 200000"), c.contains("[ips_fixed]\\n10.0.0.2 51235"), c.contains("[port_rpc_admin_local]")', 'true true true');
te('node needs exec permission', 'node.start("x.cfg")', '--allow-exec');
t('node status of a dead node', 'say node.status("http://127.0.0.1:1").up', 'false');
t('xrpl validators file', 'say xrpl.validators_txt(["nHa", "nHb"]).contains("[validators]\\nnHa\\nnHb")', 'true');
t('net get on a dead host is an Err', `match net.get("http://127.0.0.1:1") {
  Ok(x) => say "ok"
  Err(e) => say "err"
}`, 'err');

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
