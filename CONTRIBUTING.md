# Contributing

Contributions are welcome — especially new practice tasks, command simulators, danger guardrail rules, and Fish shell dialect notes.

## Development Setup

No `npm install` is required (zero dependencies). Just ensure Node.js `>= 18` is installed:

```bash
npm start   # Start local server at http://127.0.0.1:4173
npm test    # Run the node:test suite
```

## Guidelines

1. **Zero Host Execution** — Never invoke `child_process`, `eval`, or host `fs` APIs inside `src/engine/` or `public/`. All command simulation must operate purely against `VirtualFS`.
2. **Keep It Dependency-Free** — Prefer standard Web/Node ES module APIs so the app remains instant to run and test.
3. **Add Tests** —
   - New tasks in `src/data/tasks.js` are automatically verified against their `solution` in `tests/grader.test.js`. Also test accepted equivalent variants and common partial/wrong answers.
   - New danger patterns belong in `tests/danger.test.js` (along with safe lookalike cases to prevent false positives).
   - New parser or VFS behavior should include focused tests in `tests/parser.test.js` or `tests/vfs.test.js`.
4. **Formatting** — Follow `.editorconfig` (2-space indentation, UTF-8, LF line endings, trailing newline).

## Pull Request Checklist

- [ ] `npm test` passes locally with zero failures
- [ ] New commands include entries in `COMMAND_DOCS` / `FLAG_DOCS` (`src/engine/breakdown.js`)
- [ ] Documentation updated in `README.md` if behavior or setup changed
