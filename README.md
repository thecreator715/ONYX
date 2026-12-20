# ONYX — the AIX programming language

Rust-shaped, human-simple. Write like plain English; go as deep as you like.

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

## What's in the box

| Path | What it is |
|---|---|
| `src/onyx.js` | The whole language: lexer, parser, interpreter, standard library, canvas. Runs in Node and browsers. |
| `bin/onyx.js` | Command line: `run`, `test`, `check`, `ast`, `svg`, `repl` |
| `sandbox/index.html` | The sandbox: editor, live canvas art, animation, generated files, inspectors. Open it in any browser. |
| `sandbox/template.html` + `build.js` | Source of the sandbox; `npm run build:sandbox` rebuilds `index.html` |
| `examples/*.onyx` | 19 runnable examples (basics → generative art → advanced) |
| `tests/run.js` | 191 automated tests: `npm test` |
| `LLM.md` | **ONYX for language models**: dense spec + hard rules so an LLM writes correct ONYX first try |
| `LANGUAGE.md` | The language guide |
| `IMPROVEMENTS.md` | The 100+ improvements, each marked built ✅ or roadmap 🧭 |
| `editor/vscode/` | Syntax highlighting for VS Code (copy the folder into `~/.vscode/extensions/`) |

## Quick start

```sh
node bin/onyx.js run examples/01_hello.onyx
node bin/onyx.js test examples/06_tests.onyx
node bin/onyx.js svg examples/07_art_spiral.onyx art.svg
node bin/onyx.js repl
```
No dependencies. Needs Node 16+ (tested on Node 22).

## Compared with Rattle

[Rattle](https://github.com/anthropics/rattle) is a research-preview, dependently-typed, Rust-like language aimed at formally verified systems software. ONYX has a different goal: be the easiest language to read and write, while still having structs, enums, traits, pattern matching, closures, `Option`/`Result`, tests and Rattle-style `requires`/`ensures` contracts. ONYX contracts are checked at run time; they are not proofs. ONYX 1.0 is an interpreter, so it does not compile to native code.

MIT licensed.


## XRPL and node tools (v5)

ONYX can plan, configure and drive XRP Ledger style networks.

- `xrpl.*`: drops and XRP conversion, reserves, validator quorum and fault tolerance, the open-ledger fee escalation model, address checks, `rippled.cfg` and `validators.txt` generation, and read-only shortcuts to a public or your own node (`xrpl.rpc`, `xrpl.balance`, `xrpl.account_info`, ...; `xrpl.call(url, ...)` for one specific node).
- `net.*`: `get`, `post` and `get_json` over HTTP, returning `Ok`/`Err`.
- `node.*`: start, watch, close ledgers on and stop a `rippled` process (command line with `--allow-exec` only).

See `examples/19_xrpl_node.onyx` and the "Node operator tools" and "Running a node" sections of `LANGUAGE.md`.

### Ledger Control (`apps/ledger-control`)

A control panel built with ONYX: live node overview, fee and reserve voting editor with a fee-escalation chart, amendments, validators and quorum, a full `rippled.cfg` builder, a JSON-RPC console and an ONYX script runner. It includes a simulated demo node. It never signs transactions and never asks for validator tokens. Build it with `node apps/ledger-control/build.js`; it is also available as an artifact that installs as a Mac app.
