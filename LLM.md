# ONYX for language models

You are reading the machine-oriented description of **ONYX**, the AIX programming language. Load this file (or paste it) before asking a model to write ONYX. It is deliberately dense: everything a model needs to produce correct programs on the first try, with the failure modes called out. The long human guide is `LANGUAGE.md`; when the two disagree, this file's "Hard rules" win.

Repo: https://github.com/thecreator715/ONYX · Interpreter: `src/onyx.js` (single file, no dependencies, Node and browser) · CLI: `bin/onyx.js` · Sandbox: `sandbox/index.html`.

---

## 1. What ONYX is, in one paragraph

ONYX is a dynamically typed, expression-oriented language with Rust's best ideas and none of its ceremony: `struct`, `enum`, `trait`, `impl`, `match`, `Option`/`Result`, `?`, closures and pipes, but no lifetimes, no borrowing, no mandatory types, no semicolons. It ships batteries for generating things: a 2D canvas engine, an immediate-mode UI kit (`ui.*`), a SwiftUI-style declarative GUI kit (`gui.*`) that compiles to a reactive web app, and `emit(name, text)` for writing arbitrary files (websites, JSON, CSV, SVG). Programs run in a sandboxed interpreter; there is no network, no filesystem and no `async`.

Mental model: **ONYX = Rust's syntax and semantics, Python's friendliness, immediate-mode drawing built in.** If you would write it in Rust but drop every type, lifetime and `;`, you are usually right. If a Rust feature involves memory (`&`, `mut`, `Box`, `unsafe`, `<T>`), it does not exist here.

---

## 2. Output contract (when you are the code generator)

1. Reply with **one complete program** in a single fenced block tagged `onyx`. No fragments, no "rest unchanged".
2. After the block, at most three short sentences: what it does, how to use it.
3. Use only functions that exist (sections 5-9). If unsure a function exists, build it from primitives or from the standard library you do know. Never invent canvas options or module names.
4. If given an error message, return the **whole corrected program**, keeping everything that already worked.
5. If given the current code, modify it in place; do not restart from scratch.
6. Real beats toy: a timer has start, pause, reset and presets; a game has score, game over and restart; a dashboard has several live cards. Think about what a person would click, press or see.

---

## 3. Hard rules (the mistakes models actually make)

| Do not | Do instead |
|---|---|
| `let x = 0; x += 1` | `let` is immutable. Use `var` for anything that changes, including lists you `push` to. |
| `300 / 60` expecting a whole number | `/` is **exact** division (`299 / 60` is 4.98). Use `a.div(b)` for integer division and `a % b` for the remainder. |
| Two statements on one line | A newline ends a statement. Use `;` to put several on one line: `{ qx = 1; qy = 0 }`. |
| `[for x in xs { .. }]` | Comprehension: `[expr for x in xs if cond]`. |
| `"...{name: "x"}..."` or any literal `{` / `}` in a normal string | **`{expr}` always interpolates and there is no escape.** Put JSON, CSS, JS and HTML in a `"""` text block (raw, no interpolation), or build it by joining strings. |
| HTML inside `"..."` | The first inner `"` ends the string. Use `"""` blocks, then `fill(text, {key: value})` to replace `{{key}}`. |
| Re-creating game state inside `animate` | State is `var` declared **above** `animate`. The body redraws everything, every frame, from blank defaults. |
| `t` for timers | `t` (seconds) is for decoration. Timers use `time.ms()` so pausing works. |
| Using `and`, `or`, `not` as function or module names | They are keywords. Bitwise helpers are `bits.band`, `bits.bor`, `bits.bxor`, `bits.bnot`. |
| Rust, JS or Python syntax (`fn f<T>()`, `&x`, `def`, `=>` in lambdas, `import`) | ONYX syntax only. Lambdas are `|x| x + 1`. No imports: every module is global. |
| `//` inside a text block expecting a comment | Inside `"""` it is literal text. |
| Calling UI functions outside `animate` | `ui.*` widgets draw and react **each frame**; call them inside `animate`. |
| Wide statements with trailing `?` guessing types | Safe conversions return a `Result`: `"12".to_int()` → `Ok(12)`; add `?? 0` for a default. |

---

## 4. Syntax cheat sheet

> Compact reference: a few lines list several alternatives side by side for brevity (for example the number literals, or `for` forms). In real code each statement goes on its own line.

```onyx
// comments: line and /* block */
let name = "AIX"                       // immutable
var score = 10                         // mutable
score += 5
say "Hello {name}, score {score * 2}"  // say = print; {any expression}; formats: {x:.2} {x:>8} {x:^8} {x:03} {x:,} {x:.1%} {x:x} {x:b} {x:?}
let s1 = 'single quotes: no {interpolation}'
let s2 = r"raw text"
let s3 = """text block: raw, multi-line, any quotes or { }"""
42  3.14  1_000_000  0xff  0b1010        // one number type
true false ()                           // () is "nothing"
and or not  &&  ||  !                   // both forms

fn double(n) = n * 2                    // one-liner
fn greet(name = "friend", loud = false) {   // defaults; named args: greet("Ada", loud: true)
  let t = "Hello, {name}"
  if loud { t.upper() } else { t }      // last expression is the value; if/match are expressions
}
fn add(a: int, b: int) -> int = a + b   // optional types, checked at run time
let inc = |x| x + 1                     // closure
x |> f |> g                             // pipe: g(f(x));  xs.sum() == sum(xs)

let xs = [3, 1, 4]       xs[0]  xs[-1]  xs[1..3]
let m  = {name: "Ada", age: 36}   m["name"]   m.get("zip") ?? "none"
let t  = (1, "two")      t.0
for i in 0..5 { }  for i in 1..=5 { }  for (i, x) in xs.enumerate() { }  while cond { }  loop { break }
[n * n for n in xs if n > 1]

match shape {
  Circle(r) => 3.14 * r * r,
  Rect(w, h) if w == h => w * w,
  Rect(w, h) => w * h,
  _ => 0,
}
// patterns: 0  "a"  1 | 2  3..=9  n @ 1..=9  (a, b)  [first, ..rest]  P { x, y: 0 }  Some(x)  _
if let Some(v) = xs.first() { say v }
while let Some(top) = stack.pop() { say top }

struct User { name, age = 18 }          // defaults allowed
enum Shape { Circle(r), Rect(w, h) }
impl User {
  fn new(name) = Self(name: name)       // User::new("Ada")
  fn birthday(self) { self.age += 1 }
  fn to_str(self) = "{self.name} ({self.age})"   // controls printing
}
trait Speak { fn name(self)  fn hello(self) = "I am {self.name()}" }
impl Speak for User { fn name(self) = self.name }
impl num { fn double(self) = self * 2 } // extend built-in types: num, str, list, map
User("Ada")   User(name: "Ada", age: 5)   User { name: "Ada" }   User { age: 9, ..old }

fn parse_age(text) {
  let n = text.to_int()?                // ? returns early on Err / None
  if n < 0 { return Err("negative") }
  Ok(n)
}
match parse_age("30") { Ok(n) => say n, Err(e) => say "bad: {e}" }
parse_age("x") ?? 0                     // default on failure

fn safe_div(a, b) requires b != 0 ensures result * b == a { a / b }   // runtime contracts
test "division works" { assert_eq(safe_div(10, 2), 5) }               // `onyx test file.onyx`
```

Conversions: `"42" to int`, `7 to str`, `255 to hex`, `10 to bin`, `14 to roman`, `[1,2] to json`, `"a b" to words`. Units: `100.convert("cm", "in")`.

---

## 5. Standard library map (names only; all are global and chainable as methods)

- **Text**: `upper lower trim split join replace contains starts_with ends_with len chars lines words reverse repeat pad_left pad_right to_snake to_camel to_kebab to_title snake_case camel_case kebab_case pascal_case slugify truncate wrap_text is_palindrome swapcase levenshtein similarity indent dedent between acronym rot13 to_base64 from_base64 mask hash url_encode url_decode escape_html initials is_email is_url`
- **List**: `map filter reduce fold sum product min max sorted sort_by reverse first last take skip zip enumerate flatten unique chunks windows push pop insert remove contains index_of any all count group_by median mode variance stdev percentile partition rotate interleave pairs combinations permutations cartesian transpose sample running cumsum diffs normalize frequencies nth split_at is_sorted intersect union difference binary_search sparkline histogram moving_avg`
- **Map**: `keys values items get set has remove merge invert pick omit count_where max_key sorted_keys top`
- **Number**: `abs floor ceil round sqrt pow div clamp min max gcd lcm fib is_prime prime_factors divisors binomial digit_sum to_words commas to_money to_ordinal to_percent round_to`
- **math**: `pi tau e sin cos tan atan2 sqrt pow log exp lerp clamp map_range fract wrap angle dist smoothstep min max floor ceil`
- **Option/Result**: `Some None Ok Err`, with `?`, `??`, `.unwrap_or`, `.map`, `.is_some`, `.is_ok`
- **Functions**: `compose pipe memoize bench once tap repeat`
- **Output**: `say table(rows, header) bar chart progress banner box`
- **Modules**: `date`, `colors`, `vec`, `rng`, `bits`, `random`, `time`, `store` (persistent key/value), `sound`, `ease`, `color`
- **Inventions** (no imports needed): `signal computed undoable lazy iterate naturals cycle_of` · `ratio big big_factorial dec.* unit(5,"km").to("mi")` · `query(list)` (where, select, order_by, group_by) · `check(value, shape)` · `require ensure diff calc` · `regex.*` · `counter trie pq stack queue lru` · `fsm(start, table)` · `graph.*` (bfs dfs shortest topo has_path) · `grid.*` · `matrix.*` · `interval tween physics.*` · `ml.*` (linreg correlation knn kmeans) · `text.*` (keywords summarize sentiment readability markov ngrams) · `prob.*` · `seeded(n)` · `cipher.*` · `crypto.sha256` · `semver.*` · `duration.*` · `humanize.*` · `nanoid`

---

## 5b. Network + XRPL node access

Synchronous, always returns `Ok`/`Err`; handle it with `match` or `?`. Works in the browser runner and in Node.

- `net.get(url)` -> `Ok(text)`; `net.get_json(url)` -> `Ok(value)`; `net.post(url, body)` (map/list is sent as JSON).
- `xrpl.node(url?)` reads or sets the XRPL JSON-RPC node (default `https://xrplcluster.com`; a `wss://` address is mapped to https).
- `xrpl.rpc(method, params_map)` calls any rippled method. Shortcuts: `xrpl.server_info()`, `xrpl.ledger()`, `xrpl.account_info(addr)`, `xrpl.balance(addr)` (XRP as a number), `xrpl.lines(addr)`, `xrpl.tx(hash)`, `xrpl.book(gets, pays, limit)`.
- Read-only: never ask for or embed secrets or seeds; signing and submitting are out of scope.

```onyx
match xrpl.balance("rPEPPER7kfTD9w2To4CQk6UCfuHM9c6GDY") {
  Ok(x) => print("balance: {x} XRP"),
  Err(e) => print("failed: {e}")
}
```

## 6. Canvas and animation

```onyx
canvas.size(600, 600)                    // once, at the top
animate(|t| { /* redraw EVERYTHING; t = seconds */ })
```
- **Every frame starts blank with default styles.** Keep changing state in `var`s declared outside `animate`.
- **Shapes** (absolute coordinates, y grows downward): `rect round_rect circle ellipse line polygon polyline star arc pie ring`. Angles are radians (`math.tau`, 0 = right, `-math.pi/2` = top).
- **Paths**: `begin_path move_to line_to curve_to quad_to path_arc close_path fill_path stroke_path draw_path`.
- **Text**: `canvas.font("bold 48px monospace")`, `canvas.text("hi", x, y, size)`, `align("center","center")`, `text_width`. Text is filled with the fill color.
- **Style**: `fill no_fill stroke no_stroke line_width alpha line_cap line_join line_dash`. Colors: CSS strings, `canvas.hsl`, `canvas.rgb`, `canvas.linear_gradient(x0,y0,x1,y1,[c1,c2])`, `canvas.radial_gradient(x,y,r,[(0,c),(1,c)])`, `color.mix/lighten/darken/alpha`.
- **Depth**: `canvas.shadow(color, blur, dx, dy)`, `canvas.glow(color, r)`, `canvas.no_shadow()`, `canvas.blend("add"|"multiply"|"screen")`.
- **Transform/clip**: `push pop translate rotate scale clip_rect clip_circle clip_round`.
- **Input**: `mouse.x() mouse.y() mouse.down() mouse.clicked()`, `key.down("left")`, `key.pressed("space")`.
- **Easing**: `ease.out_cubic(t)` and 10 more (`linear in_quad out_quad in_out_quad in_cubic in_out_cubic in_out_sine out_back out_elastic out_bounce`).

### The `ui.*` kit (immediate mode; call inside `animate`)
`ui.backdrop(accent)` (call first) · `ui.card(x,y,w,h)` · `ui.text(str,x,y,size,color,align)` · `if ui.button("Go",x,y,w,h) { }` · `ui.ghost_button` · `ui.ring(cx,cy,r,thick,frac,color)` · `ui.progress(x,y,w,h,frac,color)` · `on = ui.toggle(on,x,y)` · `v = ui.slider(v,x,y,w,min,max)` · `ui.badge` · `ui.bars(x,y,w,h,list,color)` · `ui.line_chart(...)` · `ui.accent(color)` · `ui.hover/ui.clicked(x,y,w,h)`.

### The app skeleton (copy this shape)
```onyx
canvas.size(520, 660)
var running = false                      // 1. state outside animate
var left = 300.0
var last = time.ms()
fn mmss(s) = "{math.ceil(s).to_int().div(60):02}:{math.ceil(s).to_int() % 60:02}"
animate(|t| {
  let now = time.ms()                    // 2. advance from the real clock
  let dt = (now - last) / 1000.0
  last = now
  if running { left = math.max(0.0, left - dt) }
  ui.backdrop("#34d399")                 // 3. draw everything, background first
  ui.card(30, 30, 460, 600)
  ui.ring(260, 270, 140, 18, left / 300.0, "#34d399")
  ui.text(mmss(left), 260, 262, 76, "#e6edf3", "center")
  if ui.button(if running { "Pause" } else { "Start" }, 60, 470, 190, 58) { running = not running }   // 4. react
})
```
Design defaults: dark gradient background, rounded cards, **one** accent color, glow only on the focus element, clear type hierarchy (muted 14-16 labels, 48-80 hero values), 24+ px spacing, buttons ≥ 44 px, motion via `ease.*` or `math.lerp`. Draw order is paint order.

---

## 7. Declarative apps: the `gui.*` kit

Prefer this for forms, dashboards, settings screens, tools: anything that is "views and state" rather than "pixels".

```onyx
gui.app("Counter", VStack([
  Title("Count: $n").gradient_text(),
  HStack([Button("−", "dec:n").ghost(), Button("+", "inc:n")]),
  Slider("Step", "step", 1, 10),
], 16), {"theme": "neon", "state": {"n": 0, "step": 1}})
```
- **Views**: `VStack HStack ZStack Grid Card Spacer Divider Text Title Heading Caption Button Badge Avatar Image Progress Chart Toggle Slider TextField Picker Tabs ForEach`.
- **Modifiers** (chain on any view): `padding bg gradient fg font bold italic mono dim gradient_text rounded shadow frame width height max_width opacity border glass card blur gap align justify grow center wrap scroll clip rotate scale hover("lift"|"glow"|"tilt") animate("fade"|"slide"|"pop"|"float"|"pulse"|"spin") on_tap show_if hide_if tooltip id css pos z ghost danger`.
- **Live text** uses `$name` or `[[expression]]` (**not** `{}`, which is ONYX interpolation). **Actions** are strings, `;`-separated: `inc:k dec:k toggle:k set:k=expr push:list=expr pop:list remove:list@i tab:k=Name js:code`.
- **Themes**: aurora, sunset, neon, paper, ocean.
- `gui.app(...)` writes `index.html`; `gui.html(...)` returns the page as text. The output is a self-contained, installable web app (standalone mode, generated icon, safe-area padding): host it over https, then iPhone Safari → Share → Add to Home Screen.

---

## 7b. Node operator tools: `xrpl.*` and `net.*`

Pure helpers (work everywhere): `xrpl.drops(xrp)` `xrpl.xrp(drops)` `xrpl.fmt(drops)` `xrpl.reserve(base, inc, owners)` `xrpl.quorum(n)` `xrpl.fault_tolerance(n)` `xrpl.open_ledger_fee(count, {target, multiplier, base_fee})` `xrpl.fee_curve(upto)` `xrpl.valid_address(addr)` `xrpl.rpc_body(method, params)` `xrpl.parse(json)` `xrpl.cfg({...})` (full rippled.cfg text: `peer_port rpc_port ws_port rpc_ip admin node_size network_id ledger_history fetch_depth database_path node_db_path validators_file ips ips_fixed voting{reference_fee account_reserve owner_reserve} amendments veto_amendments validator_token`) `xrpl.validators_txt(keys, {sites, list_keys, threshold})`.
Network (command line only, otherwise a clear error): `xrpl.call(url, method, params)` → map, `net.get(url)` `net.post(url, body)` `net.get_json(url)`.
Units are **drops** (1 XRP = 1,000,000 drops). `[voting]` values are drops. Never put validator tokens or secrets in generated output you are asked to share.

---

### 7c. Running a node (`node.*`, CLI with `--allow-exec` only)
`node.start(cfg_path, {standalone, bin, log})` returns a pid. `node.status(url)` returns a map (`up`, `state`, `ledger`, `peers`, `uptime`, `load`, `build`, `base_fee`, `reserve_base`, `reserve_inc`), or `{up: false}`. `node.wait_ready(url, secs)` is a bool. `node.accept(url)` closes a ledger, `node.stop(url)` stops the node. In the browser sandbox these raise a clear error; do not use them there.

## 8. Websites and files

```onyx
let page = """
<!doctype html><html><head><link rel="stylesheet" href="style.css"></head>
<body><h1 class="big">Hello {{name}}</h1><a href="about.html">About</a></body></html>
"""
emit("index.html", fill(page, {name: "Ada"}))      // {{key}} replaced by fill
emit("style.css", """.big { font-size: 48px; color: #b45309 }""")
```
- HTML, CSS, JS always live in `"""` blocks. Repeated fragments: `var html = ""` then `html += "<li>{item}</li>"` in a loop, using single quotes or `\"` for inner quotes.
- Link pages with relative hrefs; the sandbox Preview inlines emitted `.css`/`.js` and follows links.
- `emit` is the only way to produce files. There is no file read and no network.

---

## 9. Tooling you can rely on

```sh
node bin/onyx.js run file.onyx        # run
node bin/onyx.js test file.onyx       # run test blocks
node bin/onyx.js check file.onyx      # syntax check, readable errors
node bin/onyx.js ast file.onyx        # syntax tree
node bin/onyx.js svg file.onyx out.svg  # render a canvas program to SVG
node bin/onyx.js repl
node tests/run.js                     # full test suite (191 tests)
node sandbox/build.js                 # rebuild sandbox/index.html (single self-contained file)
```
Errors are plain English with line, column, a hint and a call stack (`OnyxError.frames`). When fixing an error, read the line number and the hint first: they are usually exact. `I.run(src)` keeps globals between calls (this is how the REPL works).

---

## 10. Prompting recipe (for people using an LLM with ONYX)

Give the model this file plus `LANGUAGE.md` as the system prompt, then ask in plain words. The most reliable requests state: the **thing** ("a focus timer"), the **must-haves** ("presets, a progress ring, sound at zero"), and the **vibe** ("dark, one green accent"). If the first program errors, paste the error back verbatim and ask for the whole corrected program; ONYX's messages are written to be fed back to a model.

Quick self-check before you answer (for the model): every `{` in a normal string is intentional interpolation · no `let` that changes · no `/` where a whole number is needed · all state declared above `animate` · every widget called inside `animate` · HTML only in `"""` blocks · only functions listed above · one complete program in one `onyx` block.
