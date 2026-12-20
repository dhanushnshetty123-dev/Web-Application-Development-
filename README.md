# Linux Terminal Command Coach

![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18.0.0-339933?logo=node.js&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0ea5e9)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

A fast, zero-dependency, **zero-host-risk** interactive Linux CLI practice workspace. Every command you type is parsed and simulated strictly in memory inside the browser against a deterministic virtual Linux environment — **nothing is ever executed against your host OS or real filesystem**.

## Table of Contents

- [Why This Exists](#why-this-exists)
- [Features](#features)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Usage & Shortcuts](#usage--shortcuts)
- [Safety Model & Danger Guardrail](#safety-model--danger-guardrail)
- [Architecture](#architecture)
- [Extending Task Packs](#extending-task-packs)
- [Adding New Command Simulators](#adding-new-command-simulators)
- [Testing & CI](#testing--ci)
- [Contributing](#contributing)
- [License](#license)

## Why This Exists

Learning Linux commands by running them on a real shell carries real risk (`rm -rf`, bad `chmod -R`, unreviewed `curl | sh`), while static flashcards fail to explain *why* flags, quoting, and pipelines behave the way they do. **Linux Terminal Command Coach** pairs realistic SRE/developer scenarios with safe in-memory simulation, semantic grading, and structured explanations.

## Features

- **5 Practice Tracks (24 curated tasks)** across `beginner`, `intermediate`, and `edge-case` levels:
  - **Navigation & Files** — `ls`, `mkdir -p`, `cp`, `readlink`, quoting filenames with spaces
  - **Permissions & Ownership** — symbolic & octal `chmod`, SSH key lockdown (`600`), `chown`, `id`, least-privilege `.env`
  - **Search & Text Pipelines** — `grep`, `find`, `awk`, `cut`, `sort`, `uniq`, `sed`, NUL-safe `find -print0 | xargs -0`
  - **Processes & Services** — `ps`, `systemctl`, `journalctl`, `df`
  - **Networking Basics** — `ip addr`, `ss -tlnp`, `curl -I`, `dig +short`
- **Adaptive Practice Engine** — dynamic difficulty adjustment, streaks, progressive hints (`hint`), answer reveal (`solution`), skip/retry with clean environment resets, and targeted remediation drills.
- **Deterministic Virtual Environment** — in-memory POSIX filesystem (modes, owner/group, symlinks, globs, deep clone/reset) plus mock users/groups, processes, systemd services, journald logs, disk/memory stats, and network/DNS/HTTP fixtures.
- **Danger Guardrail** — intercepts destructive or high-risk patterns before simulation runs and returns a `Blocked` verdict with risk reasoning and safer alternatives.
- **Semantic Command Grading** — accepts semantically equivalent answers (flag orders, quoting styles, equivalent pipelines) and returns for every attempt:
  - **Verdict** (`Correct` / `Partially Correct` / `Incorrect` / `Blocked`)
  - **Token & Flag Breakdown**
  - **Simulated stdout / stderr / exit code**
  - **Edge Cases & Safer Alternatives**
  - **Next Task** (or remediation guidance)
- **Bash / POSIX & Fish Shell Dialect Notes** — defaults to Bash/POSIX with an optional **Fish shell** toggle (`Alt+F` or `fish`/`bash`) and automatic callouts for `$(...)` vs `(...)`, backticks, `export` vs `set -x/-l/-U`, `$var` word-splitting, `&&`/`||`, `$?` vs `$status`, and stderr/stdout redirections.
- **Terminal-First UI** — high-contrast dark monospace 3-pane layout with live Virtual FS tree, keyboard history navigation (`↑`/`↓`), and accessible focus states.

## Requirements

- **Node.js `>= 18.0.0`** (uses built-in `node:http`, `node:fs`, `node:test`, and ES modules)
- A modern web browser (Chrome, Firefox, Safari, Edge)
- **No external runtime or dev dependencies** — no `npm install` required

## Quick Start

```bash
git clone <your-repo-url>
cd linux-terminal-command-coach
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) in your browser.

To run on a custom host or port:

```bash
HOST=127.0.0.1 PORT=8080 npm start
```

To run the unit tests:

```bash
npm test
```

## Usage & Shortcuts

### Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Enter` | Submit command |
| `↑` / `↓` | Browse command history |
| `Alt+H` | Show next progressive hint |
| `Alt+S` | Reveal reference solution & valid alternatives |
| `Alt+R` | Retry task (reset virtual filesystem to baseline) |
| `Alt+N` | Move to the next recommended task |
| `Alt+F` | Toggle Fish shell dialect comparison notes |
| `Ctrl+L` | Clear terminal output |

### Built-in Coach Commands

Type any of these directly in the terminal prompt:

`hint` · `solution` · `retry` · `skip` · `next` · `fish` · `bash` · `clear` · `help`

## Safety Model & Danger Guardrail

- `server.js` is a **read-only static file server** restricted to `public/` and `src/` with path-traversal protection (`403 Forbidden` outside allowed roots) and **zero subprocess/shell execution**.
- Every command runs purely in browser memory (or inside Node unit tests) against a cloned `VirtualFS`.
- Before simulating, `src/engine/danger.js` inspects both raw input and parsed AST nodes to intercept:
  - Recursive forced deletion on critical paths (`rm -rf /`, `/etc`, `/home`, `~`, `--no-preserve-root`, etc.)
  - Raw disk writes (`dd` to `/dev/sd*`/`nvme*`, redirects `> /dev/sd*`)
  - Formatting/wiping utilities (`mkfs*`, `fdisk`, `parted`, `wipefs`, `shred`)
  - Overly permissive `chmod -R 777` and `chown -R` on system roots
  - Fork bombs (`:(){ :|:& };:`)
  - Remote code piped directly to interpreters (`curl ... | sh`, `wget ... | bash`)
  - Moving files into `/dev/null`, power commands (`shutdown`, `reboot`), and `kill -1`

## Architecture

```text
linux-terminal-command-coach/
├── .github/workflows/ci.yml   # GitHub Actions CI running `npm test`
├── server.js                  # Zero-dependency static HTTP server (no subprocesses)
├── public/
│   ├── index.html             # High-contrast, terminal-first 3-pane layout
│   ├── styles.css             # Dark monospace theme with focus states & responsive layout
│   └── app.js                 # UI controller, keyboard nav, inspector rendering
├── src/
│   ├── engine/
│   │   ├── parser.js          # POSIX/Bash lexer, quotes, pipes, redirects, AST & flags
│   │   ├── danger.js          # Danger Guardrail analyzer
│   │   ├── vfs.js             # Deterministic in-memory VirtualFS + system state
│   │   ├── simulator.js       # Pipeline/sequence executor strictly against VirtualFS
│   │   ├── breakdown.js       # Token/flag explainer + Fish dialect detector
│   │   ├── grader.js          # Semantic grader + AST assertion helpers
│   │   ├── engine.js          # Adaptive CoachSession (hints, streaks, remediation)
│   │   ├── index.js           # Unified engine exports
│   │   └── commands/          # Modular simulators (fs, perms, text, system, network)
│   └── data/
│       ├── fixtures.js        # Default mock server/project filesystem & state
│       └── tasks.js           # 24 curated starter tasks across 5 tracks
└── tests/
    ├── parser.test.js         # Lexer, quoting, pipelines, redirects, flag parsing
    ├── vfs.test.js            # VirtualFS CRUD, symlinks, globs, chmod/chown
    ├── danger.test.js         # Blocked dangerous patterns & allowed safe commands
    └── grader.test.js         # Semantic grading, Fish notes, all 24 task solutions
```

## Extending Task Packs

Add a new entry to `TASKS` in `src/data/tasks.js` (or export a separate task pack array and merge it):

```js
{
  id: 'pipe-07',
  track: 'pipelines',            // navigation | permissions | pipelines | system | networking
  difficulty: 'intermediate',    // beginner | intermediate | edge-case
  title: 'Count total lines across source files',
  prompt: 'Count lines in all `.js` files inside `src`.',
  hints: ['Try `wc -l src/*.js`.'],
  solution: 'wc -l src/*.js',
  acceptedAlternatives: ['find src -name "*.js" -print0 | xargs -0 wc -l'],
  explanation: '`wc -l` counts newline characters per file and prints a total.',
  edgeCases: ['Files without a trailing newline may undercount by 1.'],
  saferAlternatives: ['Use `find ... -print0 | xargs -0 wc -l` for nested directories.'],
  // Optional overrides:
  // startCwd: '/home/dev',
  // fixtureOverride: { tree: { '/home/dev/extra.txt': { type: 'file', content: 'hi\n' } } },
  evaluate({ ast, sim, beforeVfs, afterVfs }) {
    if (sim.exitCode === 0 && sim.stdout.includes('total')) {
      return { score: 1, feedback: 'Counted lines across both JS files!' };
    }
    return { score: 0, feedback: 'Use `wc -l src/*.js`.' };
  },
}
```

## Adding New Command Simulators

1. Implement a pure handler `(cmd, vfs, stdin) => ({ stdout, stderr, exitCode })` in the matching module under `src/engine/commands/` (`fs.js`, `perms.js`, `text.js`, `system.js`, or `network.js`), **or** register it via `registerCommand('mycmd', handler)` from `src/engine/commands/index.js`.
2. Add descriptions in `COMMAND_DOCS` and `FLAG_DOCS` inside `src/engine/breakdown.js` so the Token & Flag Breakdown inspector explains it automatically.
3. Add unit tests under `tests/` and verify with `npm test`.

## Testing & CI

- Local test suite (built-in `node:test`):
  ```bash
  npm test
  ```
- Covers the parser, virtual filesystem, danger detector, semantic grader, Fish shell dialect detection, `CoachSession` adaptive logic, and reference solutions for all 24 curated tasks.
- GitHub Actions CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs `npm test` automatically on pushes and pull requests to `main` across Node.js `20` and `22`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines on adding tasks, simulators, and pull requests.

## License

Released under the [MIT License](LICENSE).
