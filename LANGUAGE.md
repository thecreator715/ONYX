# ONYX language guide

ONYX is the AIX programming language. It keeps Rust's best ideas (structs, enums, `match`, traits, `Option`/`Result`, `?`) and removes the hard parts (types you must write, lifetimes, borrowing, semicolons, `mut` everywhere).

Run a file: `node bin/onyx.js run examples/01_hello.onyx` · Try it in the browser: open `sandbox/index.html`.

## 1. The basics

```onyx
let name = "AIX"          // fixed
var score = 10            // can change
score += 5
say "Hello {name}, score {score}"      // say = print
say "{score * 2}"                      // any expression works inside { }
```

* Comments: `// line` and `/* block */`
* A new line ends a statement. `;` is optional.
* Text: `"with {interpolation}"`, `'no {interpolation}'`, `r"raw"`. Text can span lines.
* Numbers: `42`, `3.14`, `1_000_000`, `0xff`, `0b1010`. Only one number type.
* `true` `false`, `and` `or` `not` (or `&&` `||` `!`)
* `()` is "nothing".

## 2. Conversions

```onyx
"42" to int          // 42       (error if it isn't a number)
7 to str             // "7"
3.9 to int           // 3
"yes" to bool        // true
255 to hex           // "ff"
10 to bin            // "1010"
14 to roman          // "XIV"
[1, 2] to json       // "[1,2]"
"a b c" to words     // ["a", "b", "c"]
```
Safe versions that never crash return a `Result`:
```onyx
"12".to_int()                 // Ok(12)
"abc".to_int() ?? 0           // 0
"ff".from_hex()               // Ok(255)
```
Units: `100.convert("cm", "in")`, `convert(100, "c", "f")`. Known: length (m km cm mm mi yd ft in), mass (kg g mg lb oz t), time (s ms min h day week), data (b kb mb gb tb), volume (l ml gal cup floz), speed (m/s km/h mph kn), temperature (c f k).
Number helpers: `.to_money()` `.to_ordinal()` `.to_percent()` `.commas()` `.to_base(2)` `.round_to(2)`.
Text helpers: `.to_snake()` `.to_camel()` `.to_kebab()` `.to_title()`.

Format specs inside text: `{x:.2}` decimals, `{x:>8}` right-align, `{x:<8}` left, `{x:^8}` center, `{x:03}` zero-pad, `{x:,}` thousands, `{x:.1%}` percent, `{x:x}` hex, `{x:b}` binary, `{x:?}` debug, `{x:#?}` pretty.

## 3. Functions

```onyx
fn double(n) = n * 2                       // one-liner
fn greet(name = "friend", loud = false) {  // defaults
  let t = "Hello, {name}"
  if loud { t.upper() } else { t }         // last expression is the result
}
greet("Ada", loud: true)                   // named argument
fn add(a: int, b: int) -> int = a + b      // optional types, checked at run time
let inc = |x| x + 1                        // closure
```
`xs.sum()` and `sum(xs)` are the same. `x |> f |> g` means `g(f(x))`.

## 4. Lists, maps, tuples, ranges

```onyx
let xs = [3, 1, 4]
xs[0]  xs[-1]  xs[1..3]
var ys = xs.sorted()              // `var` lets you push/pop/sort in place
ys.push(9)
[n * n for n in xs if n > 1]
let m = {name: "Ada", age: 36}    // keys: text, numbers, true/false
m["name"]    m.get("zip") ?? "none"
let t = (1, "two");  t.0
for i in 0..5 { }  for i in 1..=5 { }  for (i, x) in xs.enumerate() { }
```

## 5. Decisions

```onyx
if x > 5 { "big" } else if x > 2 { "mid" } else { "small" }    // an expression
match shape {
  Circle(r) => 3.14 * r * r,
  Rect(w, h) if w == h => w * w,
  Rect(w, h) => w * h,
  _ => 0,
}
if let Some(v) = xs.first() { say v }
while let Some(top) = stack.pop() { say top }
```
Patterns: `0`, `"a"`, `1 | 2`, `3..=9`, `n @ 1..=9`, `(a, b)`, `[first, ..rest]`, `P { x, y: 0 }`, `Some(x)`, `_`.

## 6. Your own types

```onyx
struct User { name, age = 18 }          // defaults
enum Light { Red, Yellow, Green }
enum Expr { Num(n), Add(a, b) }

impl User {
  fn new(name) = Self(name: name)       // User::new("Ada")
  fn birthday(self) { self.age += 1 }
  fn to_str(self) = "{self.name} ({self.age})"   // how it prints
}
trait Speak { fn name(self)  fn hello(self) = "I am {self.name()}" }
impl Speak for User { fn name(self) = self.name }
impl num { fn double(self) = self * 2 }          // extend built-in types
```
Make values: `User("Ada")`, `User(name: "Ada", age: 5)`, `User { name: "Ada" }`, `User { age: 9, ..old }`.

## 7. Errors without exceptions

```onyx
fn parse_age(text) {
  let n = text.to_int()?                // `?` returns early if it failed
  if n < 0 { return Err("negative") }
  Ok(n)
}
match parse_age("30") { Ok(n) => say n, Err(e) => say "bad: {e}" }
parse_age("x") ?? 0                     // default on failure
```

## 8. Contracts and tests (the "advanced" safety net)

```onyx
fn safe_div(a, b)
  requires b != 0
  ensures result * b == a
{ a / b }

test "division works" { assert_eq(safe_div(10, 2), 5) }
```
`requires` is checked when the function is called, `ensures` after it returns (use `result`). Contracts are runtime checks, not mathematical proofs. Run tests: `node bin/onyx.js test file.onyx`.

## 9. Changing things

`let` values can't be reassigned, and a `let` list/map/struct can't be changed in place. Use `var` when something changes. Values are shared, not copied; use `.clone()` for a real copy. `defer expr` runs when the surrounding block ends.

## 10. Generate things: canvas, apps and games

```onyx
canvas.size(600, 600)                    // set once at the top
animate(|t| { ... })                     // called ~60 times a second, t = seconds. EVERYTHING is redrawn each frame
emit("index.html", html_text)            // creates a file
```
**Every frame starts blank with default styles**, so inside `animate` draw the whole picture each time. Keep things that change over time in `var` variables declared OUTSIDE `animate`.

**All drawing calls live on `canvas`**: write `canvas.rect(...)`, `canvas.fill("#fff")`, `canvas.push()`, `canvas.begin_path()` (a bare `rect(...)` or `circle(...)` is an error, and a bare `fill(text, {..})` is the page-template function, not a color). Below, calls are listed without the prefix to save space.

**Shapes** (use absolute coordinates, y grows downward): `rect(x,y,w,h)  round_rect(x,y,w,h,r)  circle(x,y,r)  ellipse(x,y,rx,ry)  line(x1,y1,x2,y2)  polygon([(x,y),..])  polyline([(x,y),..])  star(x,y,r1,r2,points)  arc(x,y,r,a0,a1)  pie(x,y,r,a0,a1)  ring(x,y,r_inner,r_outer,a0,a1)`
Angles are radians (`math.tau` = full circle, 0 = right, `-math.pi/2` = top). `arc` is a real curved line (uses the stroke color, or the fill color if there is no stroke); `pie` and `ring` are filled.
**Paths**: `begin_path()  move_to(x,y)  line_to(x,y)  curve_to(x1,y1,x2,y2,x,y)  quad_to(cx,cy,x,y)  path_arc(x,y,r,a0,a1)  close_path()` then `fill_path()`, `stroke_path()` or `draw_path()`.
**Text**: `canvas.font("bold 48px monospace")` (full CSS font) or `canvas.font("serif")` plus a size in `canvas.text("hi", x, y, 24)`. `align("left"|"center"|"right")`, `baseline("middle"|"top"|"alphabetic")`, `align("center", "center")` does both. `text_width("hi", 24)` measures. Text is FILLED with the fill color; the stroke never touches it (use `outline_text` for outlines).
**Style** (stays until changed, resets every frame): `fill(c) no_fill() stroke(c) no_stroke() line_width(w) alpha(0..1) line_cap("round") line_join("round") line_dash([6,4])`.
**Colors**: CSS text `"#ff8800"`, `"red"`, `"rgba(255,255,255,0.1)"`, `canvas.hsl(h,s,l)`, `canvas.rgb(r,g,b)`, or gradients:
`canvas.linear_gradient(x0,y0,x1,y1,["#38bdf8","#a78bfa"])` and `canvas.radial_gradient(x,y,r,[(0,"white"),(1,"rgba(255,255,255,0)")])`. A gradient is used like a color: `canvas.fill(g)`. Gradient coordinates are in the same space as the shape.
`color.mix(a,b,t)  color.alpha(c,a)  color.lighten(c,t)  color.darken(c,t)  color.luminance(c)`.
**Depth**: `canvas.shadow("rgba(0,0,0,0.5)", blur, dx, dy)`, `canvas.glow("#34d399", 18)`, `canvas.no_shadow()`, `canvas.blend("add")` (glowing overlap) or `"multiply"`, `"screen"`.
**Transform + clip**: `push() pop() translate(x,y) rotate(a) scale(s)`; `clip_rect(x,y,w,h)  clip_circle(x,y,r)  clip_round(x,y,w,h,r)` (put them between push/pop).
**Easing**: `ease.out_cubic(t)` (t is 0..1): `linear in_quad out_quad in_out_quad in_cubic out_cubic in_out_cubic in_out_sine out_back out_elastic out_bounce`.
**Input**: `mouse.x() mouse.y() mouse.down() mouse.clicked()` (clicked is true for one frame); `key.down("left")` while held, `key.pressed("space")` for one frame. Names: letters, digits, `left right up down space enter escape`.
**Other**: `sound.beep(freq, seconds, volume)`, `store.set("k", value)` / `store.get("k") ?? default` (kept between runs), `time.ms()` (real clock, use it for timers), `time.clock()` `"14:05:09"`, `time.hour()/minute()/second()/day()/month()/weekday()`, `random.seed(n) random.int(a,b) random.float(a,b) random.pick(xs) random.noise(x,y)`, `math.lerp math.clamp math.map_range math.fract math.wrap math.angle math.dist math.smoothstep`.

### Ready-made interface kit: `ui.*` (use it, it looks professional)
Call these every frame inside `animate`; buttons and sliders draw AND react to the mouse.
```onyx
ui.accent("#34d399")                         // main color for widgets
ui.backdrop(color)                           // dark gradient background with a soft glow (call first)
ui.card(x, y, w, h)                          // rounded panel with shadow
ui.text("Hello", x, y, 18, "#e6edf3", "left")   // text centered vertically on y: (str, x, y, size, color, align)
if ui.button("Start", x, y, w, h) { ... }    // true on the frame it is clicked
if ui.ghost_button("Reset", x, y, w, h) { ... }  // quiet outline button
ui.ring(cx, cy, r, thickness, frac, color)   // glowing progress ring, frac 0..1
ui.progress(x, y, w, h, frac, color)         // progress bar
on = ui.toggle(on, x, y)                     // switch, returns the new value
v = ui.slider(v, x, y, width, min, max)      // returns the new value
ui.badge("LIVE", x, y, color)                // small pill
ui.bars(x, y, w, h, [3, 5, 2], color)        // bar chart from a list of numbers
ui.line_chart(x, y, w, h, [3, 5, 2, 6], color)   // smooth area line chart
ui.hover(x,y,w,h)   ui.clicked(x,y,w,h)      // hit tests for your own shapes
```

### Pattern for a real app (copy this shape)
```onyx
canvas.size(520, 660)
var running = false                          // 1. state lives outside animate
var left = 300.0
var last = time.ms()
fn mmss(s) = "{math.ceil(s).to_int().div(60):02}:{math.ceil(s).to_int() % 60:02}"   // 2. small helper functions
animate(|t| {
  let now = time.ms()                        // 3. advance state from the real clock
  let dt = (now - last) / 1000.0
  last = now
  if running { left = math.max(0.0, left - dt) }
  ui.backdrop("#34d399")                     // 4. draw everything, every frame
  ui.card(30, 30, 460, 600)
  ui.ring(260, 270, 140, 18, left / 300.0, "#34d399")
  ui.text(mmss(left), 260, 262, 76, "#e6edf3", "center")
  if ui.button(if running { "Pause" } else { "Start" }, 60, 470, 190, 58) { running = not running }   // 5. react to clicks
})
```
Design rules for anything visual: dark gradient background, rounded cards, ONE accent color, glow only on the important thing, big readable type with a clear size hierarchy (title 14-16 muted, main value 48-80), generous spacing (24+ px), and smooth motion with `ease.*` or `math.lerp`. Buttons must be at least 44 px tall. Never leave a stroke or shadow on by accident; style resets each frame.

### Websites and pages (`emit` + text blocks)
```onyx
let page = """
<!doctype html><html><head><link rel="stylesheet" href="style.css"></head>
<body><h1 class="big">Hello {{name}}</h1><a href="about.html">About</a></body></html>
"""
emit("index.html", fill(page, {name: "Ada"}))     // {{name}} is replaced
emit("style.css", """.big { font-size: 48px; color: #b45309 }""")
```
* `"""..."""` is a **text block**: raw text over many lines, quotes and `{ }` are fine, no interpolation. Use it for all HTML, CSS and JavaScript.
* NEVER put HTML in a normal `"..."` string: the first `"` inside (like `class="x"`) ends the string and the program breaks.
* `fill(text, {key: value})` replaces every `{{key}}` in the text. To build repeated pieces (cards, rows) make a `var html = ""` and `html += "<li>{item}</li>"` in a loop (normal strings interpolate `{x}`; use single quotes `'<a href="x">{y}</a>'`-style or `\"` when you need quotes inside).
* Link pages with plain relative links (`href="menu.html"`); the sandbox Preview tab inlines emitted `.css` and `.js` files and follows links between pages. Preview also has Desktop / Tablet / Phone widths.

### Debugging in the sandbox
* **Problems** (Debug tab): your error plus warnings for common mistakes; click one to jump to the line. **Fix with XQ** sends the error and your code to AIX XQ.
* **Time travel**: tick *Record every statement* (or press *Run with time travel*), run, then use the slider or Back/Next/Play to walk through the program. Each step shows the line that just ran and every variable, with the changed ones highlighted. In the AIX XQ box, type `step` to do this in one go.
* **Call trace**: records every function call with arguments and result. Type `trace on`.

## 10b. Pitfalls (read before writing code)

* `/` is EXACT division: `300 / 60` is 5 but `299 / 60` is 4.98. For whole-number division use `a.div(b)` (`299.div(60)` is 4) and `a % b` for the remainder. Minutes and seconds: `"{s.div(60):02}:{s % 60:02}"`.
* A statement needs its own line, or a `;` between statements on one line: `{ qx = 1; qy = 0 }`.
* List comprehension is `[expr for x in xs]`, never `[for x in xs { .. }]`.
* `let` cannot change; use `var` for anything that changes (also lists you push to).
* Inside `animate` use `var`s declared above it; do not re-create game state every frame.
* Use `time.ms()` for timers, not `t`, so pausing works. `t` is only for decoration (pulsing, waves).
* HTML goes in `"""` text blocks, never in a normal `"..."` string (see Websites).
* Draw order is paint order: background first, then cards, then text on top.

## 11. Rust compatibility

These Rust spellings are accepted: `let mut`, `;`, `&x`/`&mut x`, `pub`, `#[derive(..)]`, `use ...`, `println!`/`format!`/`vec!`/`assert_eq!`, `Vec::new()`, `String::from()`, `HashMap::new()`, `Box::new()`, `x as i32`, `fn f<T>(x: T)`, `impl Trait for Type`, `Enum::Variant`.

## 12. Limits of this release (honest list)

ONYX 1.0 is an interpreter. Types are checked as the program runs, not before. There is no compile-to-native step, no `async`, no macros, and maps only take text/number/bool keys. See IMPROVEMENTS.md (🧭 items) for the roadmap.

## Standard library additions (v2.1)

**Text** — `snake_case camel_case kebab_case pascal_case slugify truncate(n) wrap_text(w) is_palindrome is_upper is_lower swapcase remove_vowels word_count levenshtein(b) similarity(b) indent(n) dedent between(a,b) reverse_words acronym initials rot13 to_base64 from_base64 squeeze mask(keep) is_email is_url hash char_codes url_encode url_decode escape_html`

**Lists** — `median mode variance stdev spread percentile(p) partition(f) rotate(n) interleave(b) pairs combinations(k) permutations cartesian(b) transpose sample running(init,f) cumsum diffs normalize frequencies find_all(f) nth(i) split_at(i) drop_last(n) argmax argmin flatten_deep is_sorted intersect(b) union(b) difference(b) binary_search(x) sparkline histogram(bins) moving_avg(n)`

**Maps** — `invert pick(keys) omit(keys) count_where(f) max_key sorted_keys top(n)`

**Numbers** — `lcm fib is_square smoothstep sigmoid sinh cosh tanh digit_sum divisors prime_factors binomial modulo collatz is_perfect clamp01 to_words`

**Functions** — `compose pipe memoize bench(f, n) once tap repeat(n, f)`

**Pretty output** — `table(rows, header) bar(v, max, width) banner(text) chart(map) progress(v, max) box(text)`

**Modules** — `date` (today parse format add_days diff_days weekday is_leap days_in_month month_name), `colors` (mix lighten darken invert contrast to_rgb from_rgb palette random gradient), `vec` (add sub scale dot len norm dist angle rotate lerp), `rng` (int float chance normal pick dice weighted uuid), `bits` (band bor xor bxor bnot shl shr popcount test set clear).

## Sandbox tools (v2.1)

Command palette (Ctrl/Cmd+K), find and replace (Ctrl+F / Ctrl+H), go to line, snippets, snapshots with restore, format document, auto-close brackets, duplicate/move/delete line, toggle comment, status bar, word wrap, focus mode, live run, share links, copy as Markdown, accent colors, fonts, confetti when a fix works, shortcut sheet (F1).

## REPL and autocomplete (v2.2)
The REPL tab keeps one interpreter alive: define a name on one line, use it on the next. `:load` runs the editor program inside it, `:reset` starts fresh, `:clear` empties the log, and the up and down arrows recall earlier lines. While typing in the editor, a strip under the code suggests builtins, your own functions and variables, and (after a dot) common methods; Tab accepts the first.

## Inventions (v3.0): building blocks that other beginner languages make you import

Reactive and time: `signal(v)` (get set update on), `computed(f)`, `undoable(v)` (get set undo redo history), `lazy(f)`, lazy streams (`iterate naturals cycle_of`, then `.map .filter .take .take_while .skip .first`).
Exact numbers: `ratio(n, d)` (add sub mul div to_str), `big(x)` and `big_factorial(n)` (arbitrary size), `dec.*` (decimal strings, so 0.1 + 0.2 is 0.3), `unit(5, "km").to("mi")` with length, mass, time, data, volume and temperature.
Data tools: `query(list)` (where select order_by group_by avg …), `check(value, shape)` (validation with readable errors), `require` and `ensure` (contracts), `diff(a, b)`, `calc("2 + 3 * x", {x: 1})` (safe expression evaluator), `regex.*`, `counter`, `trie`, `pq`, `stack`, `queue`, `lru`.
Models of things: `fsm(start, table)` (state machine that refuses illegal moves), `graph.*` (bfs dfs shortest topo has_path), `grid.*`, `matrix.*` (mul det inverse transpose), `interval`, `tween`, `physics.*`.
Intelligence: `ml.*` (linreg correlation knn kmeans), `text.*` (keywords summarize sentiment readability soundex markov ngrams), `prob.*`, `seeded(n)` (repeatable random), `cipher.*`, `crypto.sha256`, `semver.*`, `duration.*`, `humanize.*`, `nanoid`.

## GUI kit (v4.0): SwiftUI-style views that compile to a reactive web app
```
gui.app("Counter", VStack([
  Title("Count: $n").gradient_text(),
  HStack([Button("−", "dec:n").ghost(), Button("+", "inc:n")]),
  Slider("Step", "step", 1, 10),
], 16), {"theme": "neon", "state": {"n": 0, "step": 1}})
```
Views: `VStack HStack ZStack Grid Card Spacer Divider Text Title Heading Caption Button Badge Avatar Image Progress Chart Toggle Slider TextField Picker Tabs ForEach`.
Modifiers chain on any view: `padding bg gradient fg font bold italic mono dim gradient_text rounded shadow frame width height max_width opacity border glass card blur gap align justify grow center wrap scroll clip rotate scale hover(lift|glow|tilt) animate(fade|slide|pop|float|pulse|spin) on_tap show_if hide_if tooltip id css pos z ghost danger`.
Live text: `$name` or `[[expression]]` inside any text. Actions (semicolon separated): `inc:k dec:k toggle:k set:k=expr push:list=expr pop:list remove:list@i tab:k=Name js:code`. Themes: aurora, sunset, neon, paper, ocean. `gui.app` writes index.html (see Preview); `gui.html` returns the page as text.

## Remembering your place (v4.0)
The sandbox reopens on the tab, right-frame tab, caret position, scroll position and focus mode you left it in.

## iPhone / home-screen apps
Every `gui.app(...)` page is now an installable web app: full-screen standalone mode, an auto-generated icon (first letter of the title on a gradient), safe-area padding for the notch, and 16px inputs so iOS doesn't zoom. Host `index.html` anywhere over https, open it in Safari on the iPhone, tap Share, then Add to Home Screen.

## Node operator tools (v5.0): `xrpl.*` and `net.*`
For people who run or design XRP Ledger style networks. Pure helpers work everywhere (sandbox, CLI, Mac app); the network calls (`net.*`, `xrpl.rpc`, `xrpl.call`) need a host that allows the network: the command line (uses `curl`) or a page that may call out. They return `Ok`/`Err`, except `xrpl.call`, which stops with an error. `xrpl.rpc(method, params)` and the shortcuts `xrpl.balance`, `xrpl.account_info` and friends talk to a public node by default; `xrpl.node(url)` points them at your own. `xrpl.call(url, method, params)` calls one specific node and returns a map.

```onyx
xrpl.drops(1.5)                      // 1500000        xrpl.xrp(2500000) // 2.5       xrpl.fmt(12345678) // "12.345678 XRP"
xrpl.reserve(10, 2, 5)               // base + owner reserve * owned objects
xrpl.quorum(7)                       // 6 (80% agreement)       xrpl.fault_tolerance(10) // map: quorum, can_be_offline, note
xrpl.open_ledger_fee(600, {target: 256, multiplier: 500, base_fee: 10})   // fee in drops when 600 txs are already in the open ledger
xrpl.fee_curve(1000)                 // [(count, drops), ...] for charts
xrpl.valid_address("rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh")     // true (checks the base58 checksum)
xrpl.rpc_body("fee", {})             // '{"method":"fee","params":[{}]}'
xrpl.parse(json_text)                // JSON text to maps and lists
let cfg = xrpl.cfg({peer_port: 51235, rpc_port: 5005, ws_port: 6006, node_size: "medium", network_id: 1234,
                    voting: {reference_fee: 10, account_reserve: 1000000, owner_reserve: 200000},
                    ips_fixed: ["10.0.0.2 51235"], amendments: [], veto_amendments: []})   // full rippled.cfg as text
let vl = xrpl.validators_txt(["nHU…", "nHB…"])                // validators.txt as text
emit("rippled.cfg", cfg)
// needs network (CLI):
let fee = xrpl.call("http://127.0.0.1:5005", "fee", {})        // calls a node's JSON-RPC, answer is a map
net.get(url)   net.post(url, body)   net.get_json(url)    // Ok(text) or Err(message)
```
`xrpl.open_ledger_fee` models rippled's transaction queue escalation (fee level grows with the square of the ledger size once it passes the target); it is a model for planning, not a guarantee. Fee and reserve settings in `[voting]` are your node's vote, in drops: the network adopts values that enough validators vote for, on the next flag ledger.

### Running a node: `node.*` (v5.1)
Start, watch and stop a `rippled` process from a script. Command line only, and only when you pass `--allow-exec` (or set `ONYX_ALLOW_EXEC=1`), because it runs a program on your machine.
```onyx
let url = "http://127.0.0.1:5005"
emit("rippled.cfg", xrpl.cfg({network_id: 1234, voting: {reference_fee: 10, account_reserve: 1000000, owner_reserve: 200000}}))
let pid = node.start("onyx-out/rippled.cfg", {standalone: true, bin: "rippled", log: "onyx-out/rippled.log"})   // pid of the detached process
if node.wait_ready(url, 30) {            // polls server_info once a second
  let s = node.status(url)               // map: up, state, ledger, peers, uptime, load, build, base_fee, reserve_base, reserve_inc
  say s.state, s.ledger
  node.accept(url)                       // close a ledger (standalone nodes)
}
node.stop(url)                           // admin RPC "stop"
```
`node.status` returns `{up: false, state: "down"}` when nothing answers. Run it as `node bin/onyx.js run file.onyx --allow-exec`. The Ledger Control app (`apps/ledger-control`) is the graphical side of the same tools.
