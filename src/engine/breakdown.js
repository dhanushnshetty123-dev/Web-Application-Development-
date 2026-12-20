/**
 * Token & flag explainer + Bash/POSIX vs Fish shell dialect difference detector.
 */

const COMMAND_DOCS = {
  pwd: 'Prints the current working directory path.',
  cd: 'Changes the shell working directory.',
  ls: 'Lists directory contents.',
  mkdir: 'Creates directories.',
  touch: 'Creates an empty file or updates its timestamp.',
  rm: 'Removes files or directories.',
  cp: 'Copies files and directories.',
  mv: 'Moves or renames files and directories.',
  ln: 'Creates hard or symbolic links.',
  readlink: 'Prints the target or canonical path of a symlink.',
  stat: 'Displays detailed metadata (size, mode, UID/GID, timestamps).',
  tree: 'Displays a nested directory tree.',
  basename: 'Strips directory prefix (and optional suffix) from a path.',
  chmod: 'Changes file permission bits (octal or symbolic).',
  chown: 'Changes file owner and/or group.',
  id: 'Displays user UID, primary GID, and group memberships.',
  whoami: 'Prints the effective username.',
  groups: 'Lists groups the user belongs to.',
  umask: 'Views or sets the default permission mask for new files.',
  cat: 'Concatenates and prints file contents to stdout.',
  head: 'Prints the first lines of a file or stream.',
  tail: 'Prints the last lines of a file or stream.',
  wc: 'Counts lines, words, and bytes.',
  echo: 'Writes text arguments to stdout.',
  sort: 'Sorts lines of text.',
  uniq: 'Filters or counts adjacent identical lines (usually paired with `sort`).',
  cut: 'Extracts columns/fields by delimiter or byte/char range.',
  tr: 'Translates, squeezes, or deletes characters from stdin.',
  grep: 'Searches text lines matching a pattern or regex.',
  find: 'Walks a directory hierarchy matching predicates and optional actions.',
  sed: 'Stream editor for line filtering and substitutions.',
  awk: 'Pattern-scanning and field-oriented text processing language.',
  xargs: 'Builds and executes commands from stdin items.',
  tee: 'Reads stdin and writes simultaneously to stdout and file(s).',
  diff: 'Compares two files line by line.',
  ps: 'Reports a snapshot of running processes.',
  pgrep: 'Searches running processes and prints matching PIDs.',
  kill: 'Sends a signal (default SIGTERM) to process ID(s).',
  systemctl: 'Controls and inspects systemd units and services.',
  journalctl: 'Queries systemd journal logs.',
  df: 'Reports filesystem disk space usage.',
  du: 'Estimates file/directory disk usage.',
  free: 'Displays memory and swap usage.',
  uname: 'Prints kernel and system information.',
  env: 'Displays environment variables.',
  export: 'Marks a shell variable for export to child processes.',
  which: 'Shows the path of an executable found in $PATH.',
  history: 'Shows previously executed commands in this session.',
  hostname: 'Prints the system hostname.',
  ip: 'Inspects/configures network interfaces, addresses, and routes.',
  ss: 'Inspects active/listening network sockets (modern replacement for netstat).',
  netstat: 'Legacy socket inspector (prefer `ss`).',
  ping: 'Sends ICMP echo requests to verify reachability.',
  curl: 'Transfers data over HTTP(S) and other URL protocols.',
  dig: 'Queries DNS records.',
  nslookup: 'Queries DNS records (simpler legacy output).',
};

const FLAG_DOCS = {
  ls: {
    l: 'Long listing format (mode, owner, group, size, mtime, name).',
    a: 'Include hidden entries starting with `.` (plus `.` and `..`).',
    A: 'Include hidden entries except `.` and `..`.',
    h: 'Human-readable sizes (K, M, G).',
    r: 'Reverse sort order.',
    t: 'Sort by modification time, newest first.',
    S: 'Sort by file size, largest first.',
    R: 'List subdirectories recursively.',
    d: 'Show directory entry itself instead of its contents.',
    '1': 'Print one entry per line.',
  },
  mkdir: { p: 'Create missing parent directories and succeed if already present.' },
  rm: {
    r: 'Remove directories and their contents recursively.',
    R: 'Remove directories recursively (alias of `-r`).',
    f: 'Ignore nonexistent files and skip confirmation prompts.',
    i: 'Prompt before every removal.',
    v: 'Explain what is being removed.',
  },
  cp: {
    r: 'Copy directories recursively.',
    R: 'Copy directories recursively.',
    a: 'Archive mode (recursive + preserve attributes).',
    p: 'Preserve mode, ownership, and timestamps.',
  },
  ln: { s: 'Create a symbolic (soft) link instead of a hard link.' },
  readlink: { f: 'Canonicalize by following every symlink recursively.' },
  chmod: { R: 'Apply permission changes recursively.', v: 'Report every file processed.' },
  chown: { R: 'Change ownership recursively.', v: 'Report every file processed.' },
  grep: {
    i: 'Case-insensitive match.',
    v: 'Invert match (select non-matching lines).',
    n: 'Prefix each matching line with its 1-based line number.',
    c: 'Print only the count of matching lines.',
    l: 'Print only filenames containing matches.',
    r: 'Search directories recursively.',
    R: 'Recursive search following symlinks.',
    E: 'Use Extended Regular Expressions (ERE: `+`, `?`, `|`, `()`).',
    F: 'Interpret pattern as literal fixed string.',
    w: 'Match whole words only.',
    o: 'Print only the matched substring(s).',
    e: 'Specify pattern explicitly (safe for patterns starting with `-`).',
  },
  find: {
    name: 'Match filename against a shell glob (case-sensitive).',
    iname: 'Case-insensitive filename glob match.',
    type: 'Filter by entry type: `f` (file), `d` (dir), `l` (symlink).',
    size: 'Filter by file size (`+10M`, `-1k`, etc.).',
    perm: 'Filter by permission bits (`0644`, `-4000`, `/u+s`).',
    user: 'Filter by file owner.',
    empty: 'Match empty files or directories.',
    maxdepth: 'Limit directory recursion depth.',
    mindepth: 'Skip entries shallower than depth.',
    exec: 'Run a command per match (`\\;`) or batched (`+`).',
    print0: 'Separate results with NUL (`\\0`) so spaces/newlines stay intact.',
    not: 'Negate the following predicate.',
    delete: 'Delete matched entries (use `-print` first to preview!).',
  },
  sort: {
    r: 'Sort in descending (reverse) order.',
    n: 'Numeric sort instead of lexicographic.',
    u: 'Deduplicate identical sorted lines.',
    k: 'Sort by specific field/column (1-based).',
    t: 'Specify field delimiter.',
    f: 'Fold case (case-insensitive).',
  },
  uniq: {
    c: 'Prefix each line with its consecutive occurrence count.',
    d: 'Show only duplicated lines.',
    u: 'Show only non-duplicated lines.',
    i: 'Case-insensitive comparison.',
  },
  cut: { d: 'Field delimiter (default tab).', f: 'Select fields (1-based, e.g. `1,3`).', c: 'Select character positions.' },
  tr: { d: 'Delete characters in SET1.', s: 'Squeeze repeated characters into one.' },
  head: { n: 'Number of leading lines to print.' },
  tail: { n: 'Number of trailing lines to print.', f: 'Follow appended data live.' },
  wc: { l: 'Count newlines/lines.', w: 'Count words.', c: 'Count bytes.' },
  sed: { i: 'Edit file in place.', n: 'Suppress automatic printing (pair with `p`).', E: 'Extended regex syntax.' },
  awk: { F: 'Set input field separator (`FS`).' },
  xargs: { '0': 'Read NUL-delimited input (pair with `find -print0`).', I: 'Replace token (e.g. `{}`) with each input item.', r: 'Skip execution if stdin is empty.' },
  tee: { a: 'Append to file(s) instead of overwriting.' },
  ps: { e: 'Select all processes.', A: 'Select all processes.', a: 'Include processes from all users with a TTY.', u: 'User-oriented format with %CPU/%MEM.', x: 'Include processes without a controlling terminal.', f: 'Full-format listing.' },
  pgrep: { a: 'Print full command line alongside PID.', f: 'Match against full command line.', i: 'Case-insensitive match.' },
  journalctl: { u: 'Filter by systemd unit.', n: 'Limit to last N lines.', p: 'Filter by priority (e.g. `err`).', r: 'Newest entries first.' },
  df: { h: 'Human-readable sizes.' },
  du: { h: 'Human-readable sizes.', s: 'Summarize total per argument.' },
  uname: { a: 'Print all system information.', r: 'Print kernel release.' },
  ip: {},
  ss: { t: 'TCP sockets.', u: 'UDP sockets.', l: 'Listening sockets only.', n: 'Numeric ports/addresses (skip DNS).', p: 'Show owning process.' },
  netstat: { t: 'TCP sockets.', u: 'UDP sockets.', l: 'Listening sockets only.', n: 'Numeric output.', p: 'Show process PID/name.' },
  ping: { c: 'Stop after sending N echo packets.' },
  curl: { I: 'Fetch HTTP headers only (HEAD request).', i: 'Include response headers in output.', L: 'Follow HTTP redirects.', s: 'Silent mode (hide progress meter).', S: 'Show error even when `-s` is set.', f: 'Fail with non-zero exit on HTTP 4xx/5xx.' },
  cat: { n: 'Number all output lines.' },
};

const OP_DOCS = {
  '|': 'Pipe: connects stdout of the left command to stdin of the right command.',
  '|&': 'Pipe both stdout and stderr to the next command (Bash shorthand for `2>&1 |`).',
  '&&': 'AND list: runs the next command only if the previous exited with status 0.',
  '||': 'OR list: runs the next command only if the previous exited non-zero.',
  ';': 'Sequential separator: runs the next command regardless of exit status.',
  '>': 'Redirects stdout to a file (truncating/overwriting it).',
  '>>': 'Redirects stdout to a file (appending).',
  '<': 'Redirects stdin from a file.',
  '<<<': 'Here-string: passes a literal string as stdin.',
  '2>': 'Redirects stderr (file descriptor 2) to a file.',
  '2>>': 'Appends stderr to a file.',
  '2>&1': 'Redirects stderr (fd 2) into wherever stdout (fd 1) currently points.',
  '&>': 'Redirects both stdout and stderr to a file (Bash shorthand).',
};

export function explainBreakdown(ast) {
  const items = [];
  for (const seq of ast.sequences || []) {
    if (seq.operator) {
      items.push({ token: seq.operator, role: 'operator', explanation: OP_DOCS[seq.operator] || 'Control operator.' });
    }
    seq.pipeline.forEach((cmd, pipeIdx) => {
      if (pipeIdx > 0) {
        const op = seq.pipeline[pipeIdx - 1].pipeStderr ? '|&' : '|';
        items.push({ token: op, role: 'operator', explanation: OP_DOCS[op] });
      }
      if (cmd.sudo) {
        items.push({
          token: 'sudo',
          role: 'wrapper',
          explanation: 'Executes the command with elevated privileges (typically root) if permitted by sudoers.',
        });
      }
      for (const [k, v] of Object.entries(cmd.env || {})) {
        items.push({ token: `${k}=${v}`, role: 'env', explanation: `Sets temporary environment variable \`${k}\` to \`${v}\` for this command.` });
      }
      if (cmd.name) {
        items.push({
          token: cmd.name,
          role: 'command',
          explanation: COMMAND_DOCS[cmd.name] || `Command \`${cmd.name}\` (not yet in the simulated registry).`,
        });
      }
      const flagMap = FLAG_DOCS[cmd.name] || {};
      const seenCombined = new Set();
      for (const f of cmd.flags || []) {
        if (f.type === 'short') {
          const desc = flagMap[f.name] || `Short flag \`-${f.name}\`.`;
          const note = f.combinedFrom && f.combinedFrom.length > 2 && !seenCombined.has(f.combinedFrom)
            ? ` (bundled inside \`${f.combinedFrom}\`)`
            : '';
          if (f.combinedFrom) seenCombined.add(f.combinedFrom);
          items.push({ token: f.raw, role: 'flag', explanation: desc + note });
        } else if (f.type === 'pred') {
          items.push({ token: f.raw, role: 'flag', explanation: flagMap[f.name] || `Predicate \`${f.raw}\`.` });
        } else {
          items.push({
            token: f.raw,
            role: 'flag',
            explanation: flagMap[f.name] || `Long option \`--${f.name}\`${f.value !== null ? ` = ${f.value}` : ''}.`,
          });
        }
      }
      for (const arg of cmd.positional || []) {
        let note = 'Positional argument.';
        if (arg.startsWith('/')) note = 'Absolute path argument.';
        else if (arg.startsWith('~/') || arg === '~') note = 'Home-relative path (`~` expands to `$HOME`).';
        else if (arg === '-' && cmd.name === 'cd') note = 'Previous working directory (`$OLDPWD`).';
        else if (arg === '{}') note = 'Placeholder substituted with each matched item.';
        else if (arg.includes('*') || arg.includes('?')) note = 'Glob pattern (quote it for `find -name` so the shell does not expand it early).';
        else if (cmd.name === 'grep' && arg === cmd.positional[0]) note = 'Search pattern / regular expression.';
        else if (cmd.name === 'awk' && arg.startsWith('{')) note = 'AWK program block.';
        else if (cmd.name === 'sed' && arg.startsWith('s')) note = 'sed substitution expression (`s/pattern/replacement/flags`).';
        else if (cmd.name === 'chmod' && arg === cmd.positional[0]) note = 'Permission mode (octal or symbolic `u/g/o/a +|-|= r/w/x`).';
        items.push({ token: arg, role: 'arg', explanation: note });
      }
      for (const r of cmd.redirects || []) {
        items.push({
          token: r.target ? `${r.op} ${r.target}` : r.op,
          role: 'redirect',
          explanation: OP_DOCS[r.op] || 'Stream redirection.',
        });
      }
    });
  }
  return items;
}

/**
 * Detects syntax in a command (or task context) that behaves differently in Fish shell.
 */
export function detectFishDifferences(rawCommand, extraNotes = []) {
  const raw = rawCommand || '';
  const notes = [...extraNotes];

  if (/\$\([^)]*\)/.test(raw)) {
    notes.push({
      topic: 'Command substitution: `$(...)` vs `(...)`',
      bash: 'Uses `$(cmd)` (POSIX/Bash standard).',
      fish: 'Traditionally uses `(cmd)` without `$` (modern Fish 3.4+ also accepts `$(cmd)`). Note Fish only splits on newlines, not spaces!',
    });
  }
  if (/`[^`]+`/.test(raw)) {
    notes.push({
      topic: 'Backtick substitution',
      bash: 'Backticks `` `cmd` `` work in Bash/POSIX but are discouraged (hard to nest).',
      fish: 'Fish does NOT support backticks; use `(cmd)` or `$(cmd)` instead.',
    });
  }
  if (/\bexport\s+\w+=/.test(raw) || /^\s*[A-Za-z_]\w*=/.test(raw)) {
    notes.push({
      topic: 'Variable assignment & scopes',
      bash: 'Uses `VAR=val` (local/shell) and `export VAR=val` (inherited by child processes).',
      fish: 'Uses `set VAR val` (global), `set -l VAR val` (local), `set -x VAR val` (exported), and `set -U VAR val` (universal across sessions).',
    });
  }
  if (/\$[A-Za-z_]\w*/.test(raw) && !/\$\(/.test(raw)) {
    notes.push({
      topic: 'Variable expansion & word splitting',
      bash: 'Unquoted `$var` splits on `$IFS` (whitespace) and globs — always quote `"$var"`.',
      fish: 'Fish variables are **lists** and never undergo arbitrary word splitting. Double quotes join list items with spaces.',
    });
  }
  if (raw.includes('&&') || raw.includes('||')) {
    notes.push({
      topic: 'Boolean chaining',
      bash: 'Uses `&&` and `||` (POSIX standard).',
      fish: 'Fish 3.0+ supports `&&`/`||`, though idiomatic Fish uses `; and` / `; or` (and `$status` instead of `$?`).',
    });
  }
  if (raw.includes('$?')) {
    notes.push({
      topic: 'Exit status variable',
      bash: 'Last command exit code is `$?`.',
      fish: 'Last command exit code is `$status` (and pipeline statuses are in `$pipestatus`).',
    });
  }
  if (raw.includes('2>&1') || raw.includes('&>') || raw.includes('|&')) {
    notes.push({
      topic: 'Redirecting stderr + stdout',
      bash: 'Use `cmd >file 2>&1` (POSIX), `&>file` (Bash), or `|&` (Bash pipe both streams).',
      fish: 'Fish uses `cmd &>file` (or `cmd &| other` to pipe stdout+stderr). Redirection order rules differ from POSIX.',
    });
  }
  if (raw.includes('!')) {
    notes.push({
      topic: 'Negation & history expansion',
      bash: 'Interactive Bash treats `!` inside double quotes as history expansion (`!!`, `!$`), which often surprises users.',
      fish: 'Fish has no `!` history expansion, so `"hello!"` is completely safe and `not cmd` negates exit codes.',
    });
  }

  // Deduplicate by topic
  const seen = new Set();
  return notes.filter((n) => {
    if (seen.has(n.topic)) return false;
    seen.add(n.topic);
    return true;
  });
}
