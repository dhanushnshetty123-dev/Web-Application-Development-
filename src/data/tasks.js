/**
 * 24 curated starter tasks across 5 tracks:
 *   - navigation (5)
 *   - permissions (5)
 *   - pipelines (6)
 *   - system (4)
 *   - networking (4)
 * Covering beginner, intermediate, and edge-case difficulty levels.
 */

import { hasCommand, findCmd, cmdHasFlag, stdoutLines } from '../engine/grader.js';

export const TRACKS = [
  { id: 'all', label: 'All Tracks' },
  { id: 'navigation', label: 'Navigation & Files' },
  { id: 'permissions', label: 'Permissions & Ownership' },
  { id: 'pipelines', label: 'Search & Pipelines' },
  { id: 'system', label: 'Processes & Services' },
  { id: 'networking', label: 'Networking' },
];

export const TASKS = [
  // ==================== TRACK 1: NAVIGATION & FILES ====================
  {
    id: 'nav-01',
    track: 'navigation',
    difficulty: 'beginner',
    title: 'List hidden files with details',
    prompt: 'Show all files in the current directory (`/home/dev/project`), including dotfiles like `.env`, with permissions, owner, size, and timestamps.',
    hints: [
      'Use `ls` with flags for long format and hidden files.',
      'Combine `-l` (long format) and `-a` (all files) — order does not matter (`-la`, `-al`, `-l -a`).',
    ],
    solution: 'ls -la',
    acceptedAlternatives: ['ls -al', 'ls -l -a', 'ls -lAh', 'ls -lah'],
    explanation: '`-l` switches to long format showing mode, owner, group, size, and mtime; `-a` includes entries starting with `.`.',
    edgeCases: ['`-A` (almost-all) hides `.` and `..`, which is often cleaner in scripts.', 'Avoid parsing `ls` output in shell scripts — use globs or `find` instead.'],
    saferAlternatives: ['Use `ls -lhA` for human-readable sizes without `.` and `..`.'],
    evaluate({ ast, sim }) {
      const cmd = findCmd(ast, 'ls');
      if (!cmd) return { score: 0, feedback: 'Use `ls` to inspect the directory entries.' };
      const hasL = cmdHasFlag(cmd, 'l');
      const hasA = cmdHasFlag(cmd, 'a') || cmdHasFlag(cmd, 'all') || cmdHasFlag(cmd, 'A');
      if (hasL && hasA && sim.stdout.includes('.env')) {
        return { score: 1, feedback: 'Exact match: hidden files and long metadata are displayed.' };
      }
      if (hasL || hasA) {
        return {
          score: 0.5,
          feedback: hasL ? 'You included details (`-l`), but hidden dotfiles are still omitted. Add `-a` or `-A`.' : 'You showed hidden files, but forgot `-l` for detailed metadata.',
        };
      }
      return { score: 0, feedback: 'Add both `-l` (details) and `-a` (hidden files).' };
    },
  },
  {
    id: 'nav-02',
    track: 'navigation',
    difficulty: 'beginner',
    title: 'Create nested directories safely',
    prompt: 'Create the nested directory path `build/linux/arm64` in one command without failing if parent directories do not exist yet.',
    hints: [
      'Standard `mkdir` fails if intermediate parent directories are missing.',
      'Pass the `-p` (`--parents`) flag to `mkdir`.',
    ],
    solution: 'mkdir -p build/linux/arm64',
    acceptedAlternatives: ['mkdir --parents build/linux/arm64'],
    explanation: '`mkdir -p` creates every missing parent directory and exits 0 idempotently if the directory already exists.',
    edgeCases: ['`-p` also suppresses the error when the directory already exists — great for idempotent scripts.'],
    saferAlternatives: ['Verify your working directory with `pwd` first so relative paths land in the right place.'],
    evaluate({ ast, afterVfs }) {
      const cmd = findCmd(ast, 'mkdir');
      if (!cmd) return { score: 0, feedback: 'Use `mkdir` to create the directory tree.' };
      const exists = afterVfs.isDir('/home/dev/project/build/linux/arm64');
      const hasP = cmdHasFlag(cmd, 'p') || cmdHasFlag(cmd, 'parents');
      if (exists && hasP) return { score: 1, feedback: 'Created `build/linux/arm64` idempotently with `-p`.' };
      if (exists) return { score: 0.5, feedback: 'The directory exists, though `-p` is needed for a single idempotent command.' };
      return { score: 0, feedback: 'Use `mkdir -p build/linux/arm64` so missing parents are created automatically.' };
    },
  },
  {
    id: 'nav-03',
    track: 'navigation',
    difficulty: 'beginner',
    title: 'Copy a backup of app.conf',
    prompt: 'Copy `app.conf` to `app.conf.bak` inside the current directory while keeping the original intact.',
    hints: [
      'Use `cp <source> <destination>`.',
      'Pass `app.conf` first and `app.conf.bak` second.',
    ],
    solution: 'cp app.conf app.conf.bak',
    acceptedAlternatives: ['cp -p app.conf app.conf.bak', 'cp ./app.conf ./app.conf.bak'],
    explanation: '`cp` duplicates files without deleting the source; adding `-p` also preserves permissions and timestamps.',
    edgeCases: ['`cp` silently overwrites an existing destination file unless you pass `-i` (interactive) or `-n` (no-clobber).'],
    saferAlternatives: ['Use `cp -pi app.conf app.conf.bak` to preserve attributes and prompt before overwriting.'],
    evaluate({ ast, afterVfs }) {
      const orig = afterVfs.readFile('/home/dev/project/app.conf');
      const bak = afterVfs.readFile('/home/dev/project/app.conf.bak');
      if (!orig.error && !bak.error && bak.content === orig.content) {
        return { score: 1, feedback: 'Backup copy created and original `app.conf` is untouched.' };
      }
      if (orig.error && !bak.error) {
        return { score: 0.5, feedback: 'You moved (`mv`) the file instead of copying it (`cp`) — the original is gone!' };
      }
      return { score: 0, feedback: hasCommand(ast, 'cp') ? 'Check source and destination filenames (`app.conf` -> `app.conf.bak`).' : 'Use `cp` to duplicate the file.' };
    },
  },
  {
    id: 'nav-04',
    track: 'navigation',
    difficulty: 'intermediate',
    title: 'Resolve a symlink target',
    prompt: 'Print the absolute canonical path that the symlink `current` points to.',
    hints: [
      'Look at `ls -l current` or use a symlink inspection tool.',
      'Try `readlink -f current` (or `readlink current`).',
    ],
    solution: 'readlink -f current',
    acceptedAlternatives: ['readlink current', 'readlink --canonicalize current'],
    explanation: '`readlink -f` resolves chains of symlinks to their final canonical absolute path.',
    edgeCases: ['If a symlink points to another symlink, plain `readlink` shows only one hop; `-f` follows the entire chain.'],
    saferAlternatives: ['`realpath current` is another standard utility for canonical path resolution.'],
    evaluate({ ast, sim }) {
      const out = sim.stdout.trim();
      if (out.includes('/home/dev/project/releases/v2.4.1')) {
        return { score: 1, feedback: 'Resolved `current` to `/home/dev/project/releases/v2.4.1`.' };
      }
      return { score: 0, feedback: hasCommand(ast, 'readlink') ? 'Pass the symlink name `current` (e.g. `readlink -f current`).' : 'Use `readlink -f current` to resolve symlinks.' };
    },
  },
  {
    id: 'nav-05',
    track: 'navigation',
    difficulty: 'edge-case',
    title: 'Read a filename containing spaces',
    prompt: 'Print the contents of `src/notes with spaces.txt` without splitting it into three separate filename arguments.',
    hints: [
      'Unquoted spaces split a path into multiple arguments in POSIX shells.',
      'Wrap the path in single or double quotes, or escape each space with `\\`.',
    ],
    solution: 'cat "src/notes with spaces.txt"',
    acceptedAlternatives: ["cat 'src/notes with spaces.txt'", 'cat src/notes\\ with\\ spaces.txt'],
    explanation: 'Quoting tells the shell to pass the entire path as a single argument instead of word-splitting on spaces.',
    edgeCases: ['Single quotes preserve everything literally; double quotes still expand `$vars` and `$(...)`.'],
    saferAlternatives: ['When automating over arbitrary filenames, pair `find -print0` with `xargs -0`.'],
    fishNotes: [{ topic: 'Spaces in paths', bash: 'Quote with `"..."`, `\'...\'`, or backslash escapes.', fish: 'Same quoting rules apply, though Fish never word-splits expanded `$var` lists.' }],
    evaluate({ ast, sim }) {
      if (sim.exitCode === 0 && sim.stdout.includes('Remember to quote paths containing spaces!')) {
        return { score: 1, feedback: 'Handled spaces cleanly by passing one quoted/escaped path argument.' };
      }
      if (hasCommand(ast, 'cat') && sim.stderr.includes('No such file')) {
        return { score: 0.5, feedback: 'The shell split your path on spaces! Wrap `"src/notes with spaces.txt"` in quotes.' };
      }
      return { score: 0, feedback: 'Use `cat "src/notes with spaces.txt"`.' };
    },
  },

  // ==================== TRACK 2: PERMISSIONS & OWNERSHIP ====================
  {
    id: 'perm-01',
    track: 'permissions',
    difficulty: 'beginner',
    title: 'Make a deploy script executable',
    prompt: 'Give the owner execute permission on `deploy.sh` (currently mode `644`) without making it writable by group or others.',
    hints: [
      'Symbolic mode lets you add just the execute bit for the user (`u+x`).',
      'Alternatively, octal mode `744` or `755` grants owner execute.',
    ],
    solution: 'chmod u+x deploy.sh',
    acceptedAlternatives: ['chmod +x deploy.sh', 'chmod 744 deploy.sh', 'chmod 755 deploy.sh'],
    explanation: '`chmod u+x` adds execute only for the owner, leaving all other bits untouched.',
    edgeCases: ['Be careful with `chmod +x` when your umask is permissive — `u+x` is more explicit and follows least privilege.'],
    saferAlternatives: ['Prefer `chmod u+x` over `chmod 777` (never grant world-write + execute).'],
    evaluate({ afterVfs }) {
      const st = afterVfs.stat('/home/dev/project/deploy.sh', true);
      if (!st) return { score: 0, feedback: '`deploy.sh` not found.' };
      const oct = st.mode & 0o777;
      const ownerExec = (oct & 0o100) !== 0;
      const groupWrite = (oct & 0o020) !== 0;
      const otherWrite = (oct & 0o002) !== 0;
      if (ownerExec && !groupWrite && !otherWrite) {
        return { score: 1, feedback: `Updated \`deploy.sh\` to mode \`${oct.toString(8)}\` (executable without excessive write permissions).` };
      }
      if (ownerExec) {
        return { score: 0.5, feedback: 'The script is executable, but you also granted write access to group/others. Tighten it!' };
      }
      return { score: 0, feedback: 'Owner still lacks execute (`x`) permission on `deploy.sh`.' };
    },
  },
  {
    id: 'perm-02',
    track: 'permissions',
    difficulty: 'beginner',
    title: 'Lock down an SSH private key',
    prompt: 'SSH rejects `~/.ssh/id_ed25519` because its current mode (`644`) is too open. Restrict it so only the owner can read and write it.',
    hints: [
      'Owner read+write with zero permissions for group/others is octal `600`.',
      'Try `chmod 600 ~/.ssh/id_ed25519` or `chmod go-rwx ~/.ssh/id_ed25519`.',
    ],
    solution: 'chmod 600 ~/.ssh/id_ed25519',
    acceptedAlternatives: ['chmod 0600 ~/.ssh/id_ed25519', 'chmod go-rwx ~/.ssh/id_ed25519', 'chmod u=rw,go= ~/.ssh/id_ed25519'],
    explanation: 'OpenSSH refuses private keys readable by group or others. Mode `600` (`-rw-------`) ensures owner-only read/write.',
    edgeCases: ['Directories like `~/.ssh` should typically be `700` (needs `x` to traverse).'],
    saferAlternatives: ['For `.ssh/config` use `600`, and for `.ssh/*.pub` public keys `644` is fine.'],
    evaluate({ afterVfs }) {
      const st = afterVfs.stat('/home/dev/.ssh/id_ed25519', true);
      const oct = st ? (st.mode & 0o777) : -1;
      if (oct === 0o600) return { score: 1, feedback: 'Private key locked down to `600` (`-rw-------`).' };
      if ((oct & 0o077) === 0 && (oct & 0o400) !== 0) {
        return { score: 0.5, feedback: `Group/other bits are cleared (\`${oct.toString(8)}\`), but owner should have \`600\` (rw-------).` };
      }
      return { score: 0, feedback: `Current mode is \`${oct.toString(8)}\`. Remove all group/other permissions with \`chmod 600 ~/.ssh/id_ed25519\`.` };
    },
  },
  {
    id: 'perm-03',
    track: 'permissions',
    difficulty: 'intermediate',
    title: 'Fix web root ownership',
    prompt: 'Change both owner and group of `/srv/www/index.html` to `www-data:www-data`.',
    hints: [
      'Use `chown user:group <path>`.',
      'Pass `www-data:www-data` as the first argument.',
    ],
    solution: 'chown www-data:www-data /srv/www/index.html',
    acceptedAlternatives: ['sudo chown www-data:www-data /srv/www/index.html'],
    explanation: '`chown user:group` updates owner and group in one atomic call. On a real Linux host, changing ownership to another user requires `sudo`.',
    edgeCases: ['In modern systems prefer `:` (`user:group`) over the legacy `.` separator (`user.group`), which breaks usernames containing dots.'],
    saferAlternatives: ['Target only the files that need serving by nginx instead of running `chown -R` on `/srv`.'],
    evaluate({ afterVfs }) {
      const st = afterVfs.stat('/srv/www/index.html', true);
      if (st && st.owner === 'www-data' && st.group === 'www-data') {
        return { score: 1, feedback: 'Ownership updated to `www-data:www-data`.' };
      }
      if (st && st.owner === 'www-data') {
        return { score: 0.5, feedback: 'Owner is `www-data`, but group is still `' + st.group + '`. Use `www-data:www-data`.' };
      }
      return { score: 0, feedback: 'Use `chown www-data:www-data /srv/www/index.html`.' };
    },
  },
  {
    id: 'perm-04',
    track: 'permissions',
    difficulty: 'beginner',
    title: 'Inspect user UID and groups',
    prompt: 'Display the numeric UID, primary GID, and all supplementary groups for the current user (`dev`).',
    hints: [
      'Unlike `whoami` (name only) or `groups` (group names only), one command prints UID, GID, and groups together.',
      'Run `id` (or `id dev`).',
    ],
    solution: 'id',
    acceptedAlternatives: ['id dev'],
    explanation: '`id` reports numeric UID/GID plus all group memberships — crucial when debugging file permission denials or Docker volume ownership.',
    edgeCases: ['After adding a user to a group with `usermod -aG`, active login shells keep the old group list until re-login (or `newgrp`).'],
    saferAlternatives: ['Check `id -nG` when you only want a space-separated list of group names.'],
    evaluate({ ast, sim }) {
      if (hasCommand(ast, 'id') && sim.stdout.includes('uid=1000(dev)')) {
        return { score: 1, feedback: 'Displayed full numeric UID/GID and supplementary groups.' };
      }
      if (hasCommand(ast, 'groups') || hasCommand(ast, 'whoami')) {
        return { score: 0.5, feedback: 'That shows names, but `id` gives you numeric UID/GID and groups together.' };
      }
      return { score: 0, feedback: 'Run `id` to view UID, GID, and groups.' };
    },
  },
  {
    id: 'perm-05',
    track: 'permissions',
    difficulty: 'edge-case',
    title: 'Avoid chmod -R 777 when fixing permissions',
    prompt: 'Restrict write access for group and others on `.env` while keeping owner read/write and group read (`640`). (Try running `chmod -R 777 .` if you want to see the Danger Guardrail in action!)',
    hints: [
      '`.env` contains secrets — never make it world-readable or executable.',
      'Set exact octal mode `640` with `chmod 640 .env`.',
    ],
    solution: 'chmod 640 .env',
    acceptedAlternatives: ['chmod 0640 .env', 'chmod u=rw,g=r,o= .env'],
    explanation: 'Mode `640` (`-rw-r-----`) grants owner read/write, group read, and denies all access to other local users.',
    edgeCases: ['For mixed directory trees, apply `755` to dirs and `644` to files separately using `find ... -type d/f -exec chmod ... {} +`.'],
    saferAlternatives: ['Use `chmod 600 .env` if no group members need to read it.'],
    evaluate({ afterVfs }) {
      const st = afterVfs.stat('/home/dev/project/.env', true);
      const oct = st ? (st.mode & 0o777) : -1;
      if (oct === 0o640 || oct === 0o600) {
        return { score: 1, feedback: `Secured \`.env\` to least-privilege mode \`${oct.toString(8)}\`.` };
      }
      return { score: 0, feedback: `Current mode is \`${oct.toString(8)}\`. Use \`chmod 640 .env\`.` };
    },
  },

  // ==================== TRACK 3: SEARCH & PIPELINES ====================
  {
    id: 'pipe-01',
    track: 'pipelines',
    difficulty: 'beginner',
    title: 'Case-insensitive error grep with line numbers',
    prompt: 'Find every line containing `error` (case-insensitive) in `logs/app.log` and show its line number.',
    hints: [
      'Combine `-i` (ignore case) and `-n` (line numbers) with `grep`.',
      'Flag order does not matter: `-in`, `-ni`, or `-i -n`.',
    ],
    solution: 'grep -in error logs/app.log',
    acceptedAlternatives: ['grep -ni error logs/app.log', 'grep -i -n "error" logs/app.log'],
    explanation: '`-i` matches both `ERROR` and `error`; `-n` prefixes each line with its 1-based line number for quick triage.',
    edgeCases: ['In `logs/app.log`, line 4 uses lowercase `error` — plain `grep ERROR` would silently miss it!'],
    saferAlternatives: ['Use `grep -F` when searching literal strings containing regex metacharacters like `.` or `[`.'],
    evaluate({ ast, sim }) {
      const cmd = findCmd(ast, 'grep');
      if (!cmd) return { score: 0, feedback: 'Use `grep` to search `logs/app.log`.' };
      const lines = stdoutLines(sim);
      const hasNums = lines.length === 4 && lines.every((l) => /^\d+:/.test(l));
      if (hasNums) return { score: 1, feedback: 'Found all 4 case-insensitive matches with line numbers.' };
      if (lines.length === 4) return { score: 0.5, feedback: 'You matched all 4 lines, now add `-n` to print their line numbers.' };
      if (lines.length > 0 && lines.length < 4 && !cmdHasFlag(cmd, 'i')) {
        return { score: 0.5, feedback: 'You missed some matches due to case sensitivity — add `-i` for case-insensitive search!' };
      }
      return { score: 0, feedback: 'Check your pattern and file path: `grep -in error logs/app.log`.' };
    },
  },
  {
    id: 'pipe-02',
    track: 'pipelines',
    difficulty: 'beginner',
    title: 'Find all .log files recursively',
    prompt: 'Search inside `logs` for regular files ending in `.log`.',
    hints: [
      'Use `find <dir> -type f -name "*.log"`.',
      'Always quote `"*.log"` so Bash does not expand the glob before `find` sees it.',
    ],
    solution: 'find logs -type f -name "*.log"',
    acceptedAlternatives: ["find logs -name '*.log' -type f", 'find ./logs -type f -name "*.log"'],
    explanation: '`-type f` restricts results to regular files (skipping directories named `foo.log`), and quoting `"*.log"` prevents premature shell globbing.',
    edgeCases: ['If a `.log` file exists in the current directory, an unquoted `*.log` expands too early and breaks `find`.'],
    saferAlternatives: ['Use `-iname` if log extensions might vary in case (e.g., `.LOG`).'],
    evaluate({ ast, sim }) {
      const cmd = findCmd(ast, 'find');
      if (!cmd) return { score: 0, feedback: 'Use `find` to traverse the `logs` directory.' };
      const lines = stdoutLines(sim);
      const ok = lines.length === 4 && lines.every((l) => l.endsWith('.log'));
      if (ok && cmdHasFlag(cmd, 'type')) return { score: 1, feedback: 'Found all 4 `.log` files safely with `-type f`.' };
      if (ok) return { score: 0.5, feedback: 'Got all 4 files — also include `-type f` so directories ending in `.log` are excluded.' };
      return { score: 0, feedback: 'Try `find logs -type f -name "*.log"`.' };
    },
  },
  {
    id: 'pipe-03',
    track: 'pipelines',
    difficulty: 'intermediate',
    title: 'Count top client IPs in access.log',
    prompt: 'Extract the client IP (first column) from `logs/access.log`, count occurrences of each IP, and sort from most frequent to least frequent.',
    hints: [
      'Extract column 1 with `awk \'{print $1}\'` or `cut -d" " -f1`.',
      'Pipe into `sort | uniq -c | sort -rn`.',
    ],
    solution: "awk '{print $1}' logs/access.log | sort | uniq -c | sort -rn",
    acceptedAlternatives: [
      "cut -d' ' -f1 logs/access.log | sort | uniq -c | sort -nr",
      "cat logs/access.log | awk '{print $1}' | sort | uniq -c | sort -rn",
    ],
    explanation: '`uniq -c` only collapses **adjacent** identical lines, so `sort` must precede it; `sort -rn` sorts the counts numerically descending.',
    edgeCases: ['Forgetting the first `sort` before `uniq -c` silently undercounts non-adjacent duplicates!'],
    saferAlternatives: ['`awk \'{print $1}\'` handles variable whitespace cleanly compared to `cut -d" "`.'],
    evaluate({ ast, sim }) {
      const lines = stdoutLines(sim);
      if (lines.length === 4) {
        const topTwo = [lines[0], lines[1]].join('\n');
        const bottomTwo = [lines[2], lines[3]].join('\n');
        const countsDesc = /^3\b/.test(lines[0]) && /^3\b/.test(lines[1]) && /^1\b/.test(lines[2]) && /^1\b/.test(lines[3]);
        if (countsDesc && topTwo.includes('10.0.0.5') && topTwo.includes('10.0.0.8') && bottomTwo.includes('10.0.0.9') && bottomTwo.includes('10.0.0.12')) {
          return { score: 1, feedback: 'Classic SRE pipeline nailed! Top IPs are `10.0.0.5` (3) and `10.0.0.8` (3).' };
        }
      }
      if (hasCommand(ast, 'uniq') && !hasCommand(ast, 'sort')) {
        return { score: 0.5, feedback: 'Remember: `uniq -c` only counts adjacent duplicates — put `sort` before `uniq -c`!' };
      }
      if (hasCommand(ast, 'uniq') && lines.length === 4) {
        return { score: 0.5, feedback: 'Counts look right! Now sort numerically descending with `| sort -rn`.' };
      }
      return { score: 0, feedback: 'Chain column extraction -> `sort` -> `uniq -c` -> `sort -rn`.' };
    },
  },
  {
    id: 'pipe-04',
    track: 'pipelines',
    difficulty: 'intermediate',
    title: 'Extract usernames from colon-delimited data',
    prompt: 'Print only the username (column 1) and shell (column 4) from `data/users.csv`, which uses `:` as its delimiter.',
    hints: [
      'Use `cut -d: -f1,4 data/users.csv` or `awk -F: \'{print $1, $4}\' data/users.csv`.',
    ],
    solution: 'cut -d: -f1,4 data/users.csv',
    acceptedAlternatives: ["awk -F: '{print $1, $4}' data/users.csv", "cut -d ':' -f 1,4 data/users.csv"],
    explanation: 'Both `cut -d: -f1,4` and `awk -F: \'{print $1, $4}\'` split each record on `:` and extract fields 1 and 4.',
    edgeCases: ['`cut` preserves the original delimiter in its output; `awk` joins comma-separated fields with `OFS` (space by default).'],
    saferAlternatives: ['For CSV files with quoted commas inside fields, use Python `csv` or `jq`/`miller` instead of `cut`.'],
    evaluate({ sim }) {
      const lines = stdoutLines(sim);
      const ok = lines.length === 4 && lines[0].includes('alice') && lines[0].includes('/bin/bash') && lines[2].includes('carol') && lines[2].includes('/usr/bin/fish');
      if (ok) return { score: 1, feedback: 'Extracted username and shell fields cleanly for all 4 users.' };
      return { score: 0, feedback: 'Use `cut -d: -f1,4 data/users.csv` or `awk -F: \'{print $1, $4}\' data/users.csv`.' };
    },
  },
  {
    id: 'pipe-05',
    track: 'pipelines',
    difficulty: 'intermediate',
    title: 'Rewrite port numbers with sed',
    prompt: 'Preview replacing all occurrences of `8080` with `9090` in `app.conf` (stdout only — do NOT modify the file in place).',
    hints: [
      'Use `sed \'s/old/new/g\' app.conf`.',
      'Adding `g` replaces every match on a line, not just the first.',
    ],
    solution: "sed 's/8080/9090/g' app.conf",
    acceptedAlternatives: ['sed "s/8080/9090/g" app.conf', "sed 's/8080/9090/' app.conf"],
    explanation: 'Previewing `sed` output to stdout before passing `-i` lets you verify replacements safely.',
    edgeCases: ['Without `-i`, the original file stays untouched. On macOS BSD `sed`, `-i` requires an empty backup suffix (`-i ""`).'],
    saferAlternatives: ['When replacing paths containing `/`, switch the delimiter to `|` or `#` (e.g., `s|/old|/new|g`).'],
    evaluate({ ast, sim, afterVfs, beforeVfs }) {
      const origChanged = afterVfs.readFile('/home/dev/project/app.conf').content !== beforeVfs.readFile('/home/dev/project/app.conf').content;
      if (origChanged) return { score: 0.5, feedback: 'You modified `app.conf` in place with `-i` — preview to stdout only without `-i`.' };
      if (hasCommand(ast, 'sed') && sim.stdout.includes('port=9090') && sim.stdout.includes('localhost:9090')) {
        return { score: 1, feedback: 'Previewed all `8080` -> `9090` replacements safely without modifying the file.' };
      }
      return { score: 0, feedback: 'Use `sed \'s/8080/9090/g\' app.conf`.' };
    },
  },
  {
    id: 'pipe-06',
    track: 'pipelines',
    difficulty: 'edge-case',
    title: 'NUL-safe find + xargs line count',
    prompt: 'Find all `.txt` files inside `src` (remember `src/notes with spaces.txt`!) and safely pipe them with NUL delimiters into `xargs` to count lines using `wc -l`.',
    hints: [
      'Pair `find src -type f -name "*.txt" -print0` with `xargs -0 wc -l`.',
      'NUL (`\\0`) is the only byte besides `/` that cannot appear in a Linux filename.',
    ],
    solution: 'find src -type f -name "*.txt" -print0 | xargs -0 wc -l',
    acceptedAlternatives: ['find src -name "*.txt" -print0 | xargs -0 wc -l'],
    explanation: '`-print0` and `xargs -0` avoid word-splitting bugs on filenames containing spaces, quotes, or newlines.',
    edgeCases: ['Standard `find ... | xargs wc -l` breaks on `src/notes with spaces.txt` because `xargs` splits on whitespace by default!'],
    saferAlternatives: ['Alternatively, `find src -type f -name "*.txt" -exec wc -l {} +` avoids `xargs` completely.'],
    evaluate({ ast, sim }) {
      const f = findCmd(ast, 'find');
      const x = findCmd(ast, 'xargs');
      if (f && x && f.args.includes('-print0') && x.args.includes('-0') && sim.stdout.includes('notes with spaces.txt')) {
        return { score: 1, feedback: 'NUL-safe pipeline handled the filename with spaces flawlessly!' };
      }
      if (f && x && !x.args.includes('-0')) {
        return { score: 0.5, feedback: 'Without `-print0` and `xargs -0`, filenames with spaces break into separate arguments.' };
      }
      return { score: 0, feedback: 'Try `find src -type f -name "*.txt" -print0 | xargs -0 wc -l`.' };
    },
  },

  // ==================== TRACK 4: PROCESSES & SERVICES ====================
  {
    id: 'sys-01',
    track: 'system',
    difficulty: 'beginner',
    title: 'Find the CPU-hogging process',
    prompt: 'List all running processes with full user, PID, `%CPU`, `%MEM`, and command details so you can spot the runaway job.',
    hints: [
      'Try `ps aux` or `ps -ef`.',
    ],
    solution: 'ps aux',
    acceptedAlternatives: ['ps -ef', 'ps -aux'],
    explanation: '`ps aux` (BSD syntax) and `ps -ef` (POSIX syntax) both reveal every running process across users with resource or parent details.',
    edgeCases: ['Avoid `ps aux | grep python` matching itself — use `pgrep -a python` or `grep [p]ython`.'],
    saferAlternatives: ['Use `pgrep -af runaway` when you only want matching PIDs and command lines.'],
    evaluate({ ast, sim }) {
      if (hasCommand(ast, 'ps') && sim.stdout.includes('runaway_job.py') && sim.stdout.includes('1899')) {
        return { score: 1, feedback: 'Spotted PID `1899` (`runaway_job.py`) using 94.7% CPU!' };
      }
      return { score: 0, feedback: 'Use `ps aux` or `ps -ef` to list processes across all users.' };
    },
  },
  {
    id: 'sys-02',
    track: 'system',
    difficulty: 'intermediate',
    title: 'Inspect a failed systemd unit',
    prompt: 'Check the status and failure reason of the `billing-api` systemd service.',
    hints: [
      'Use `systemctl status <unit>`.',
    ],
    solution: 'systemctl status billing-api',
    acceptedAlternatives: ['systemctl status billing-api.service'],
    explanation: '`systemctl status` displays load state, active/sub state, main PID, and the most recent log summary.',
    edgeCases: ['`systemctl status` exits with status `3` when a unit is inactive/failed — that is normal, not a broken command!'],
    saferAlternatives: ['Follow up with `journalctl -u billing-api -n 20` for full error context.'],
    evaluate({ ast, sim }) {
      if (hasCommand(ast, 'systemctl') && sim.stdout.includes('billing-api.service') && sim.stdout.includes('failed')) {
        return { score: 1, feedback: 'Identified `billing-api.service` as failed (`ECONNREFUSED 10.0.2.15:5432`).' };
      }
      return { score: 0, feedback: 'Run `systemctl status billing-api`.' };
    },
  },
  {
    id: 'sys-03',
    track: 'system',
    difficulty: 'intermediate',
    title: 'Read error logs for billing-api in journald',
    prompt: 'Query `journalctl` specifically for the `billing-api` unit and filter to error priority (`-p err`).',
    hints: [
      'Use `-u billing-api` to scope to the service unit.',
      'Add `-p err` to keep only error-level entries.',
    ],
    solution: 'journalctl -u billing-api -p err',
    acceptedAlternatives: ['journalctl -p err -u billing-api', 'journalctl --unit=billing-api --priority=err'],
    explanation: 'Combining `-u` and `-p err` cuts through noisy INFO logs during incidents.',
    edgeCases: ['Using `-r` shows newest entries first; `-n 50` caps the number of returned lines.'],
    saferAlternatives: ['Use `--no-pager` in non-interactive pipelines or scripts.'],
    evaluate({ ast, sim }) {
      const cmd = findCmd(ast, 'journalctl');
      if (!cmd) return { score: 0, feedback: 'Use `journalctl` to inspect unit logs.' };
      const lines = stdoutLines(sim);
      if (lines.length === 2 && lines.every((l) => l.includes('billing-api'))) {
        return { score: 1, feedback: 'Filtered straight to the 2 error entries from `billing-api`.' };
      }
      if (lines.length === 3) {
        return { score: 0.5, feedback: 'Scoped to `billing-api`, now add `-p err` to drop INFO lines.' };
      }
      return { score: 0, feedback: 'Try `journalctl -u billing-api -p err`.' };
    },
  },
  {
    id: 'sys-04',
    track: 'system',
    difficulty: 'beginner',
    title: 'Check disk usage in human-readable units',
    prompt: 'Report mounted filesystem disk usage in human-readable units (GB/MB) to spot which volume is nearly full.',
    hints: [
      'Use `df` with the human-readable flag `-h`.',
    ],
    solution: 'df -h',
    acceptedAlternatives: ['df --human-readable'],
    explanation: '`df -h` makes percentage and size bottlenecks immediately obvious (`/var/lib/postgresql` is at 88%!).',
    edgeCases: ['If `df -h` shows free space but writes still fail, check inode exhaustion with `df -i`.'],
    saferAlternatives: ['Follow up with `du -sh <dir>` to pinpoint which subdirectory grew unexpectedly.'],
    evaluate({ ast, sim }) {
      const cmd = findCmd(ast, 'df');
      if (cmd && cmdHasFlag(cmd, 'h') && sim.stdout.includes('88%')) {
        return { score: 1, feedback: 'Clear view! `/var/lib/postgresql` is at 88% capacity.' };
      }
      if (cmd) return { score: 0.5, feedback: 'Add `-h` so sizes display in human-readable units (`G`, `M`).' };
      return { score: 0, feedback: 'Use `df -h`.' };
    },
  },

  // ==================== TRACK 5: NETWORKING ====================
  {
    id: 'net-01',
    track: 'networking',
    difficulty: 'beginner',
    title: 'Inspect network interfaces and IPs',
    prompt: 'Show all network interfaces and their assigned IP addresses using the modern `iproute2` tool.',
    hints: [
      'Use `ip addr` (or the short alias `ip a`).',
    ],
    solution: 'ip addr',
    acceptedAlternatives: ['ip a', 'ip address'],
    explanation: '`ip addr` (part of `iproute2`) replaces the deprecated `ifconfig` on modern Linux distributions.',
    edgeCases: ['Add `-br` (`ip -br a`) on real Linux hosts for a compact one-line-per-interface summary.'],
    saferAlternatives: ['Check the default gateway next with `ip route`.'],
    evaluate({ ast, sim }) {
      if (hasCommand(ast, 'ip') && sim.stdout.includes('10.0.0.42/24')) {
        return { score: 1, feedback: 'Found `eth0` assigned to `10.0.0.42/24`.' };
      }
      return { score: 0, feedback: 'Run `ip addr` or `ip a`.' };
    },
  },
  {
    id: 'net-02',
    track: 'networking',
    difficulty: 'intermediate',
    title: 'List listening TCP sockets with owning processes',
    prompt: 'List all **listening TCP** sockets along with numeric ports and the owning process name/PID.',
    hints: [
      'Use `ss` with `-t` (TCP), `-l` (listening), `-n` (numeric), and `-p` (process).',
      'Flag order does not matter: `ss -tlnp`, `ss -lntp`, etc.',
    ],
    solution: 'ss -tlnp',
    acceptedAlternatives: ['ss -lntp', 'ss -tlpn', 'ss -ntlp', 'netstat -tlnp'],
    explanation: '`ss` reads directly from the kernel netlink interface and replaces legacy `netstat`.',
    edgeCases: ['On real hosts, viewing process names owned by other users requires `sudo ss -tlnp`.'],
    saferAlternatives: ['Add `-u` (`-tulnp`) when you also need to verify listening UDP ports like DNS (`:53`).'],
    evaluate({ ast, sim }) {
      const cmd = findCmd(ast, 'ss') || findCmd(ast, 'netstat');
      if (!cmd) return { score: 0, feedback: 'Use `ss -tlnp` to inspect listening TCP sockets.' };
      const hasT = cmdHasFlag(cmd, 't');
      const hasL = cmdHasFlag(cmd, 'l');
      const hasP = cmdHasFlag(cmd, 'p');
      if (hasT && hasL && hasP && sim.stdout.includes(':8080') && !sim.stdout.includes('udp')) {
        return { score: 1, feedback: 'Listed all listening TCP sockets and their owning processes (`sshd`, `nginx`, `postgres`, `node`).' };
      }
      return { score: 0.5, feedback: 'Include `-t` (TCP), `-l` (listening), `-n` (numeric), and `-p` (process).' };
    },
  },
  {
    id: 'net-03',
    track: 'networking',
    difficulty: 'beginner',
    title: 'Fetch HTTP response headers only',
    prompt: 'Check the HTTP status and headers of `http://localhost:8080/health` without downloading the response body.',
    hints: [
      'Use `curl` with `-I` (`--head`) to issue a HEAD request.',
    ],
    solution: 'curl -I http://localhost:8080/health',
    acceptedAlternatives: ['curl --head http://localhost:8080/health'],
    explanation: '`-I` sends an HTTP `HEAD` request and prints only headers — handy for checking status codes, redirects, and server versions.',
    edgeCases: ['Some endpoints disallow `HEAD` (returning `405`). Fall back to `curl -i` or `curl -sS -D - -o /dev/null <url>`.'],
    saferAlternatives: ['NEVER pipe `curl` directly into `sh`/`bash` — save, inspect, and verify first.'],
    evaluate({ ast, sim }) {
      const cmd = findCmd(ast, 'curl');
      if (!cmd) return { score: 0, feedback: 'Use `curl -I http://localhost:8080/health`.' };
      if (sim.stdout.includes('HTTP/1.1 200 OK') && !sim.stdout.includes('uptime')) {
        return { score: 1, feedback: 'Checked HTTP headers cleanly without fetching the body.' };
      }
      if (sim.stdout.includes('200 OK')) {
        return { score: 0.5, feedback: 'You got the response, now use `-I` (`--head`) to show headers only.' };
      }
      return { score: 0, feedback: 'Run `curl -I http://localhost:8080/health`.' };
    },
  },
  {
    id: 'net-04',
    track: 'networking',
    difficulty: 'edge-case',
    title: 'Resolve an internal hostname to its IP only',
    prompt: 'Query DNS for `db.internal` and output **only** its IP address (`10.0.2.15`) so it can be embedded cleanly in a script.',
    hints: [
      'Use `dig` with the `+short` option.',
    ],
    solution: 'dig +short db.internal',
    acceptedAlternatives: ['dig db.internal +short'],
    explanation: '`dig +short` strips all DNS header/section boilerplate, leaving a clean IP address ready for scripting.',
    edgeCases: ['If a domain uses a CNAME chain, `dig +short` prints intermediate hostnames before the final IP.'],
    saferAlternatives: ['In shell scripts, check `getent hosts db.internal` too so `/etc/hosts` entries are respected alongside DNS.'],
    evaluate({ ast, sim }) {
      if (sim.stdout.trim() === '10.0.2.15') {
        return { score: 1, feedback: 'Clean script-friendly DNS lookup: `10.0.2.15`.' };
      }
      if (hasCommand(ast, 'dig') || hasCommand(ast, 'nslookup')) {
        return { score: 0.5, feedback: 'You resolved `db.internal`, now add `+short` to `dig` to print only the IP.' };
      }
      return { score: 0, feedback: 'Use `dig +short db.internal`.' };
    },
  },
];
