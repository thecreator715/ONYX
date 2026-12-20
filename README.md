# ONYX

**The AIX programming language, and the app you build it in.**

ONYX is a developer language that keeps the best ideas of Rust (structs, enums, `match`, traits, `Option` and `Result`, the `?` operator) and removes the parts that slow people down: you never write types, lifetimes or borrows, there are no semicolons, and one keyword (`var`) is all the mutability you need. It runs everywhere JavaScript runs, ships as a **single file with no dependencies**, and comes with a full creative toolkit built in: a 2D canvas engine, an immediate-mode interface kit, a SwiftUI-style declarative GUI kit that compiles to installable web apps, and one-line file generation for websites and data.

The **ONYX Sandbox** is the app around it: a three-frame IDE with a live canvas, a preview of the apps and sites your code generates, a time-travel debugger, a persistent REPL, a full error log, autocomplete, and a built-in AI pair programmer (AIX ALPHA XQ) that writes, runs and repairs ONYX for you.

```onyx
let name = "AIX"
say "Hello {name}!"
say "42" to int + 8            // 50
say 100.convert("cm", "in")    // 39.37…

struct User { name, age = 18 }
enum Shape { Circle(r), Rect(w, h) }

fn area(s) = match s {
  Circle(r) => math.pi * r ** 2,
  Rect(w, h) => w * h,
}
say [Circle(1), Rect(2, 3)] |> map(area) |> sum()
```

---

## Contents

1. [Why ONYX exists](#why-onyx-exists)
2. [Quick start](#quick-start)
3. [The language at a glance](#the-language-at-a-glance)
4. [What you can build](#what-you-can-build)
5. [The ONYX Sandbox app](#the-onyx-sandbox-app)
6. [AIX ALPHA XQ, the AI pair programmer](#aix-alpha-xq-the-ai-pair-programmer)
7. [ONYX and language models](#onyx-and-language-models)
8. [Command line](#command-line)
9. [Standard library overview](#standard-library-overview)
10. [Architecture and repository layout](#architecture-and-repository-layout)
11. [Testing](#testing)
12. [Honest limits](#honest-limits)
13. [Roadmap](#roadmap)

---

## Why ONYX exists

Rust is a wonderful language to read and a demanding one to write. Python is easy to write and loose where you want rigor. ONYX sits between them on purpose:

| You want | ONYX gives you |
|---|---|
| Rust's expressiveness | `struct`, `enum`, `trait`, `impl`, exhaustive-feeling `match`, patterns with guards, `Option`/`Result`, `?` |
| Python's speed of writing | no mandatory types, no semicolons, comprehensions, pipes, defaults and named arguments |
| Safety nets that beginners can use | contracts (`requires` / `ensures`), built-in `test` blocks, errors as values, plain-English error messages with hints and call stacks |
| Something that makes things | canvas, animation, UI kits, sounds, persistent storage and file generation are part of the language, not libraries to install |
| Portability | one file (`src/onyx.js`), runs in Node and in any browser, no build step, no packages |

The guiding rule: **if it needs a lecture, it does not belong in the first hour of the language.** Advanced features exist, but you meet them when you reach for them.

---

## Quick start

Requirements: Node 18+ (only for the command line; the sandbox needs only a browser).

```sh
git clone https://github.com/thecreator715/ONYX.git
cd ONYX

node bin/onyx.js run examples/01_hello.onyx
node bin/onyx.js test examples/06_tests.onyx
node bin/onyx.js svg examples/07_art_spiral.onyx art.svg
node bin/onyx.js repl
npm test                          # 191 tests
```

Open `sandbox/index.html` in a browser for the full app. To rebuild it after changing the sources: `npm run build:sandbox`.

---

## The language at a glance

### Values, text and output
```onyx
let name = "AIX"                 // fixed
var score = 10                   // can change
score += 5
say "Hello {name}, score {score * 2}"     // {any expression}; formats like {x:.2} {x:>8} {x:03} {x:,} {x:.1%}
'single quotes: no interpolation'
"""text blocks keep quotes and { } as they are, over many lines"""
```
One number type, `true`/`false`, `()` for nothing, and `and`/`or`/`not` (or `&&` `||` `!`).

### Functions, closures, pipes
```onyx
fn double(n) = n * 2
fn greet(name = "friend", loud = false) {
  let t = "Hello, {name}"
  if loud { t.upper() } else { t }       // the last expression is the result
}
greet("Ada", loud: true)
let inc = |x| x + 1
[1, 2, 3] |> map(inc) |> sum()
```

### Collections and comprehensions
```onyx
let xs = [3, 1, 4]
xs[-1]   xs[1..3]   [n * n for n in xs if n > 1]
let m = {name: "Ada", age: 36}
m.get("zip") ?? "none"
for (i, x) in xs.enumerate() { say "{i}: {x}" }
```

### Decisions and patterns
```onyx
match shape {
  Circle(r) => 3.14 * r * r,
  Rect(w, h) if w == h => w * w,
  Rect(w, h) => w * h,
  _ => 0,
}
if let Some(v) = xs.first() { say v }
```
Patterns cover literals, alternatives (`1 | 2`), ranges (`3..=9`), bindings (`n @ 1..=9`), tuples, list heads and tails (`[first, ..rest]`), struct fields, and enum variants.

### Your own types
```onyx
struct User { name, age = 18 }
impl User {
  fn new(name) = Self(name: name)
  fn birthday(self) { self.age += 1 }
  fn to_str(self) = "{self.name} ({self.age})"
}
trait Speak { fn name(self)  fn hello(self) = "I am {self.name()}" }
impl Speak for User { fn name(self) = self.name }
impl num { fn double(self) = self * 2 }       // extend built-in types
```

### Errors without exceptions, contracts and tests
```onyx
fn parse_age(text) {
  let n = text.to_int()?                  // `?` returns early on failure
  if n < 0 { return Err("negative") }
  Ok(n)
}
parse_age("x") ?? 0

fn safe_div(a, b) requires b != 0 ensures result * b == a { a / b }
test "division works" { assert_eq(safe_div(10, 2), 5) }
```

### Things other beginner languages make you import
Reactive values (`signal`, `computed`, `undoable`), lazy streams, exact `ratio` and arbitrary-size `big` numbers, decimal arithmetic where `0.1 + 0.2` is `0.3`, a safe expression evaluator (`calc`), a tiny query engine over lists (`query`), shape validation (`check`), state machines (`fsm`), graphs, matrices, grids, physics and tweening helpers, small machine-learning and text-analysis tools, seeded randomness, hashing and ciphers, semantic versions, durations, and more. See [`LANGUAGE.md`](LANGUAGE.md).

---

## What you can build

### Generative art and animation
A real 2D canvas engine: shapes, paths, curves, gradients, shadows and glow, blend modes, clipping and transforms, text, easing functions, mouse and keyboard input, sound, and a persistent store. Every frame is redrawn from blank defaults, which keeps animation code simple and predictable.

```onyx
canvas.size(600, 600)
animate(|t| {
  canvas.fill("#0b1020"); canvas.rect(0, 0, 600, 600)
  for i in 0..60 {
    let a = i * 0.3 + t
    canvas.fill(canvas.hsl(i * 6, 80, 60))
    canvas.circle(300 + math.cos(a) * i * 4, 300 + math.sin(a) * i * 4, 4)
  }
})
```

### Real interactive apps (immediate mode)
The `ui.*` kit draws and handles buttons, sliders, toggles, cards, rings, progress bars and charts in a few calls per frame. `examples/12_focus_timer.onyx`, `13_dashboard.onyx`, `14_snake.onyx` and `15_sketchpad.onyx` are complete programs built this way.

### Declarative apps (SwiftUI-style)
Describe views, not pixels. The kit compiles to a **self-contained reactive web page**.

```onyx
gui.app("Counter", VStack([
  Title("Count: $n").gradient_text(),
  HStack([Button("−", "dec:n").ghost(), Button("+", "inc:n")]),
  Slider("Step", "step", 1, 10),
], 16), {"theme": "neon", "state": {"n": 0, "step": 1}})
```
- **Views:** stacks, grids, cards, text, titles, buttons, toggles, sliders, text fields, pickers, progress, charts, tabs, lists (`ForEach`), badges, avatars, images.
- **Modifiers:** about 60 (`padding`, `rounded`, `shadow`, `glass`, `gradient_text`, `hover("lift")`, `animate("slide")`, `on_tap`, `show_if`, …).
- **Live text and actions:** `$name` and `[[expression]]` in any text; buttons run actions such as `inc:n`, `toggle:dark`, `push:tasks=draft`, `remove:tasks@i`.
- **Themes:** aurora, sunset, neon, paper, ocean.
- **iPhone ready:** generated pages are installable web apps (standalone mode, generated icon, safe-area padding). Host the file over https and use Share → Add to Home Screen in Safari.

### Websites and files
`emit("name", text)` writes any file; `"""` text blocks hold HTML, CSS and JavaScript; `fill(text, {key: value})` inserts values into `{{key}}` slots. `examples/16_website.onyx` generates a multi-page site with a stylesheet, and the sandbox previews it live at desktop, tablet and phone widths.

### Command-line tools and Mac apps
Programs can be compiled from the sandbox into a standalone command-line tool or a Mac `.app`.

---

## The ONYX Sandbox app

`sandbox/index.html` is a complete development environment in one HTML file. It also installs as a Mac app from the Claude desktop app, which unlocks compiling and local saving.

**Layout.** Three resizable frames: the **editor**, the **AIX ALPHA XQ** chat, and **Canvas | Preview** side by side, with the working tabs in a strip below. The layout, frame sizes, selected tabs, cursor position and scroll position are remembered and restored.

**The tabs**

| Tab | What it does |
|---|---|
| **Output** | Program output, with formatting for tables, charts and banners |
| **Build** | Compile the editor into a Mac app or command-line tool; build history; never overwrites an earlier build (it adds a number) |
| **Debug** | Time-travel debugger: record a run, scrub through every step, inspect variables, watch values |
| **Errors** | Full error log across runs, call stacks, hints, one-click **Fix with XQ**, copy full report |
| **REPL** | A persistent interpreter: define on one line, use on the next, `:load` the editor program into it |
| **Files** | Everything the program `emit`s, with a preview of each file |
| **Tokens / Syntax tree** | See exactly how ONYX reads your code |
| **Rust → ONYX** | Paste Rust, get the ONYX equivalent |

**Editor power tools**
- Command palette (Cmd/Ctrl+K) with dozens of commands, find and replace, go to line, snippets, format document, auto-closing brackets, line duplicate/move/comment shortcuts
- Autocomplete strip for builtins, your own functions and variables, and methods after a dot
- Right-click menu and a selection toolbar with actions for the highlighted code: rename, wrap in function/test/loop, extract function, comment, sort, change case, run selection, or send the selection to XQ with a typed instruction
- Snapshots with restore, live run, focus mode, share links, copy as Markdown, accent colors and fonts

**Never lose work.** Autosave to the browser, 12 rolling backups, and (in the Mac app) a file at `~/.onyx/last.onyx`. An editor that is emptied by anything other than you typing is restored automatically.

---

## AIX ALPHA XQ, the AI pair programmer

The middle frame is a chat with **AIX ALPHA XQ**, a model served from your own AIX node. It is given the complete ONYX guide, so it writes ONYX, not Rust or JavaScript.

1. Ask in plain words ("a focus timer with presets and a progress ring").
2. XQ streams the program into the editor as it writes.
3. The program runs immediately.
4. If it fails, the error goes back to XQ automatically, up to two repair attempts.
5. Chats are saved with history and search; you can reload any code block from any reply.

You can also use it as an assistant for the code you already have: **Explain**, **Fix errors**, **Add tests**, **Improve it**, and **Compile app**. It can also change the sandbox's own look (theme, zoom, grid, backdrop) when asked.

The connection runs through the Mac app because a web page cannot call other servers; sign-in is with your AIX account, credits and API keys come from that account, and passwords are typed by you and never stored.

---

## ONYX and language models

[`LLM.md`](LLM.md) is a dense, machine-oriented specification of ONYX written for language models: an output contract, a table of the mistakes models actually make (and the correct alternative for each), a syntax cheat sheet, a map of the standard library, the canvas / `ui` / `gui` APIs, and a prompting recipe. Use it as a system prompt or attach it to a conversation, and a general-purpose model can write correct ONYX on the first try. ONYX's error messages are written in plain English with line numbers and hints so they can be pasted straight back to a model for a fix.

---

## Command line

```sh
node bin/onyx.js run <file.onyx>        # run a program
node bin/onyx.js test <file.onyx>       # run the test "..." { } blocks
node bin/onyx.js check <file.onyx>      # find syntax errors without running
node bin/onyx.js ast <file.onyx>        # print the syntax tree as JSON
node bin/onyx.js svg <file.onyx> <out>  # save the canvas drawing as SVG (--t secs for an animation frame)
node bin/onyx.js repl                   # interactive prompt
```
Files created with `emit("name", text)` are written to `./onyx-out/`.

---

## Standard library overview

| Area | Highlights |
|---|---|
| **Text** | case conversion, slugify, wrap, truncate, similarity and edit distance, base64, URL and HTML escaping, validation (`is_email`, `is_url`) |
| **Lists** | map / filter / fold, sorting, grouping, chunks and windows, statistics (median, mode, stdev, percentile), combinatorics, set operations, sparkline and histogram |
| **Maps** | merge, pick, omit, invert, top-N, counters |
| **Numbers** | exact integer division, gcd / lcm, primes and divisors, number to words, money and ordinal formatting, unit conversion |
| **Modules** | `math`, `date`, `colors`, `vec`, `rng`, `bits`, `time`, `store`, `sound`, `ease` |
| **Pretty output** | `table`, `bar`, `chart`, `progress`, `banner`, `box` |
| **Inventions** | signals, lazy streams, rationals, big numbers, decimals, query, check, fsm, graph, matrix, grid, physics, ml, text analysis, ciphers, semver, durations |

The full reference is [`LANGUAGE.md`](LANGUAGE.md).

---

## Architecture and repository layout

```
ONYX/
├── src/onyx.js            the whole language: lexer, parser, interpreter, standard library,
│                          canvas engine, ui and gui kits. One file, no dependencies.
├── bin/onyx.js            command-line interface
├── sandbox/
│   ├── template.html      the sandbox page (layout, styles, editor, panels)
│   ├── pack.js            editor power tools, REPL, autocomplete, context menu, autosave
│   ├── studio.js          Build tab and history, Mac app and CLI compiler
│   ├── aix.js             AIX ALPHA XQ chat panel
│   ├── build.js           assembles everything into one self-contained index.html
│   └── index.html         the built sandbox (open this)
├── examples/              19 runnable programs, from hello world to apps and a website
├── tests/run.js           191 automated tests
├── editor/vscode/         VS Code syntax highlighting
├── LANGUAGE.md            the language guide (human)
├── LLM.md                 the language specification for language models
└── package.json
```

**How execution works.** `src/onyx.js` lexes and parses source into a syntax tree and walks it with a tree-walking interpreter that records an optional step trace for the time-travel debugger. Builtins are installed into tables for numbers, text, lists, maps, options and results. Canvas calls record a display list that the page replays each frame, which is also what lets the CLI render any frame to SVG. `gui.app` builds a node tree and serializes it to one HTML page with its own tiny reactive runtime. `emit` collects generated files for the Files and Preview tabs.

**How the sandbox is built.** `sandbox/build.js` injects the interpreter, the scripts, the examples and the language guide into `template.html`, producing a single file that works offline.

---

## Testing

```sh
npm test      # node tests/run.js → 191 passed
```
The suite covers the lexer and parser, every statement and pattern form, error messages (including the exact text and hints), the standard library, contracts and test blocks, the canvas display list, SVG output, the `ui` and `gui` kits, and the examples.

---

## Honest limits

- ONYX is an interpreted, dynamically typed language. It is fast enough for apps, games and generative art, not for number crunching at native speed.
- Type annotations are checked at run time, not compile time. Contracts are runtime checks, not proofs.
- There is no network access, no async, and no filesystem access from inside a program; `emit` is the only way out. (The sandbox app has its own file access for saving and compiling.)
- The Mac `.app` and command-line compilers, the AIX chat, and Mac-side saving need the Mac app; everything else runs in any browser.
- The sandbox's preview of generated pages is verified in desktop Chrome; behaviour inside other hosts may differ.

---

## Roadmap

A package manager and imports for multi-file programs, a language server for editors beyond highlighting, a native compiler backend for the numeric core, shared sandbox projects, and native iOS packaging for `gui.app` output.

---

## License

## XRPL and node tools (v5)

ONYX can plan, configure and drive XRP Ledger style networks.

- `xrpl.*`: drops and XRP conversion, reserves, validator quorum and fault tolerance, the open-ledger fee escalation model, address checks, `rippled.cfg` and `validators.txt` generation, and read-only shortcuts to a public or your own node (`xrpl.rpc`, `xrpl.balance`, `xrpl.account_info`, ...; `xrpl.call(url, ...)` for one specific node).
- `net.*`: `get`, `post` and `get_json` over HTTP, returning `Ok`/`Err`.
- `node.*`: start, watch, close ledgers on and stop a `rippled` process (command line with `--allow-exec` only).

See `examples/19_xrpl_node.onyx` and the "Node operator tools" and "Running a node" sections of `LANGUAGE.md`.

### Ledger Control (`apps/ledger-control`)

A control panel built with ONYX: live node overview, fee and reserve voting editor with a fee-escalation chart, amendments, validators and quorum, a full `rippled.cfg` builder, a JSON-RPC console and an ONYX script runner. It includes a simulated demo node. It never signs transactions and never asks for validator tokens. Build it with `node apps/ledger-control/build.js`; it is also available as an artifact that installs as a Mac app.

MIT, per `package.json`.

*ONYX is part of the AIX family. Language and app by Chri.*
