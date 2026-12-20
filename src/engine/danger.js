/**
 * Danger Guardrail: intercepts destructive or high-risk command patterns
 * before simulation runs, returning severity, risk reason, and safer alternatives.
 */

import { getFlagSet } from './parser.js';

const CRITICAL_PATHS = new Set([
  '/',
  '/*',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/home',
  '/lib',
  '/lib64',
  '/proc',
  '/root',
  '/sbin',
  '/sys',
  '/usr',
  '/var',
  '~',
  '$HOME',
]);

function normalizePathArg(p) {
  if (!p) return '';
  const cleaned = p.replace(/\/+$/, '') || '/';
  return cleaned;
}

export function detectDanger(ast) {
  const raw = (ast?.raw || '').trim();
  const findings = [];

  // 1. Fork bomb detection
  if (/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/.test(raw) || /\b(\w+)\s*\(\s*\)\s*\{\s*\1\s*\|\s*\1\s*&/.test(raw)) {
    findings.push({
      id: 'fork-bomb',
      severity: 'critical',
      title: 'Fork bomb detected',
      reason: 'Recursively spawns background copies of itself until process table (PIDs) and memory are exhausted, freezing the machine.',
      saferAlternative: 'Never run self-spawning shell functions. Use `ulimit -u` to inspect or cap per-user process counts.',
    });
  }

  // 2. Remote script piped directly into a shell interpreter
  const seqs = ast?.sequences || [];
  for (const seq of seqs) {
    const pipe = seq.pipeline || [];
    for (let i = 0; i < pipe.length - 1; i++) {
      const producer = pipe[i].name;
      const consumer = pipe[i + 1].name;
      if ((producer === 'curl' || producer === 'wget' || producer === 'fetch') && /^(sh|bash|zsh|dash|ksh|fish|python|python3|perl|ruby)$/.test(consumer)) {
        findings.push({
          id: 'remote-pipe-shell',
          severity: 'critical',
          title: 'Piping remote content directly to an interpreter',
          reason: `Executing output from \`${producer}\` directly in \`${consumer}\` runs unreviewed remote code with your user (or sudo) privileges and breaks halfway on network errors.`,
          saferAlternative: `Download first, inspect, and verify checksums: \`${producer} -fsSL <url> -o install.sh && less install.sh && bash install.sh\`.`,
        });
      }
    }
  }

  // Raw fallback for curl/wget piped to shell inside $(...) or backticks
  if (/(curl|wget)\b[^|;]*\|\s*(sudo\s+)?(ba|z|da|k)?sh\b/.test(raw) && !findings.some((f) => f.id === 'remote-pipe-shell')) {
    findings.push({
      id: 'remote-pipe-shell',
      severity: 'critical',
      title: 'Piping remote content directly to a shell',
      reason: 'Runs unverified remote code immediately without inspection or checksum validation.',
      saferAlternative: 'Download to a file first, inspect it, verify its signature/checksum, then run it.',
    });
  }

  // 3. Per-command structural checks
  for (const cmd of ast?.commands || []) {
    const name = cmd.name;
    const flags = getFlagSet(cmd);

    // rm -rf / or critical system dirs
    if (name === 'rm') {
      const isRecursive = flags.has('r') || flags.has('R') || flags.has('recursive');
      const isForce = flags.has('f') || flags.has('force');
      const targets = cmd.positional.map(normalizePathArg);
      const hitsCritical = targets.some((t) => CRITICAL_PATHS.has(t) || t === '.*' || t === '..' || t === '/*');
      const hasNoPreserve = flags.has('no-preserve-root');
      if (hasNoPreserve || (isRecursive && hitsCritical)) {
        findings.push({
          id: 'rm-critical',
          severity: 'critical',
          title: 'Destructive recursive deletion on critical path',
          reason: 'Deleting root or core system/home directories recursively wipes the OS or user data irrecoverably.',
          saferAlternative: 'Double-check the path with `ls -la <target>` first, use `rm -i` for interactive confirmation, or narrow the target to a specific subdirectory.',
        });
      } else if (isRecursive && isForce && targets.some((t) => t === '*' || t === '.')) {
        findings.push({
          id: 'rm-rf-wildcard',
          severity: 'high',
          title: 'Recursive forced deletion of wildcard or current directory',
          reason: 'Combining `-rf` with `*` or `.` skips confirmation and can wipe far more files than intended if your cwd is wrong.',
          saferAlternative: 'Inspect `pwd` and `ls` first, or use `rm -ri` / `find <dir> -maxdepth 1 -name "*.tmp" -print` before deleting.',
        });
      }
    }

    // dd writing to block device or with dangerous of=
    if (name === 'dd') {
      const ofArg = cmd.args.find((a) => a.startsWith('of='));
      const ofTarget = ofArg ? ofArg.slice(3) : '';
      if (/^\/dev\/(sd|vd|hd|nvme|mmcblk|disk|xvd|loop)/.test(ofTarget) || cmd.args.length === 0 || ofTarget === '/dev/zero') {
        findings.push({
          id: 'dd-device',
          severity: 'critical',
          title: 'Raw block-device write via dd',
          reason: '`dd` bypasses the filesystem and overwrites raw sectors immediately with zero confirmation—one typo destroys partitions or the boot disk.',
          saferAlternative: 'Verify target devices with `lsblk` first, and prefer testing against regular image files in a scratch directory.',
        });
      }
    }

    // mkfs / fdisk / parted / shred / wipefs
    if (/^(mkfs(\.\w+)?|fdisk|parted|wipefs|shred|sfdisk|gdisk)$/.test(name)) {
      findings.push({
        id: 'disk-format',
        severity: 'critical',
        title: `Disk/filesystem destructive command: \`${name}\``,
        reason: `\`${name}\` formats, repartitions, or permanently overwrites storage devices, causing irreversible data loss.`,
        saferAlternative: 'Use read-only inspection commands like `lsblk`, `df -h`, or `findmnt` when exploring disks.',
      });
    }

    // chmod -R 777 or chmod 777 /
    if (name === 'chmod') {
      const isRecursive = flags.has('R') || flags.has('recursive');
      const modeArg = cmd.positional[0] || '';
      const targetArgs = cmd.positional.slice(1).map(normalizePathArg);
      const isWorldWritableAll = /^(0?777|a\+rwx|ugo\+rwx)$/.test(modeArg);
      if (isWorldWritableAll && (isRecursive || targetArgs.some((t) => CRITICAL_PATHS.has(t)))) {
        findings.push({
          id: 'chmod-777-recursive',
          severity: 'critical',
          title: 'Overly permissive recursive `chmod 777`',
          reason: 'Granting read/write/execute to everyone (`777`) recursively exposes secrets, allows tampering, sets executable bits on non-scripts, and breaks SSH/sudo security checks.',
          saferAlternative: 'Apply least-privilege permissions separately: `find <dir> -type d -exec chmod 755 {} +` and `find <dir> -type f -exec chmod 644 {} +` (or `600` for private keys/secrets).',
        });
      } else if (isWorldWritableAll) {
        findings.push({
          id: 'chmod-777',
          severity: 'high',
          title: 'World-writable & executable permissions (`777`)',
          reason: 'Mode `777` allows every local user to modify and execute the target, which is rarely what you want.',
          saferAlternative: 'Use least-privilege modes such as `755` for public scripts/directories, `644` for readable config files, or `600` for secrets.',
        });
      }
    }

    // chown -R on / or critical system directories
    if (name === 'chown') {
      const isRecursive = flags.has('R') || flags.has('recursive');
      const targetArgs = cmd.positional.slice(1).map(normalizePathArg);
      if (isRecursive && targetArgs.some((t) => CRITICAL_PATHS.has(t))) {
        findings.push({
          id: 'chown-recursive-root',
          severity: 'critical',
          title: 'Recursive ownership change on critical system path',
          reason: 'Changing ownership recursively on `/` or `/etc`/`/usr` breaks setuid binaries, system daemons, and SSH authentication.',
          saferAlternative: 'Restrict `chown -R` to a specific application or project directory (e.g., `/srv/app` or `~/project`).',
        });
      }
    }

    // Writing directly to raw block devices via redirection
    for (const r of cmd.redirects || []) {
      if ((r.op === '>' || r.op === '>>' || r.op === '&>') && r.target && /^\/dev\/(sd|vd|hd|nvme|mmcblk|disk)/.test(r.target)) {
        findings.push({
          id: 'redirect-block-device',
          severity: 'critical',
          title: 'Redirecting output directly to a raw block device',
          reason: `Redirecting into \`${r.target}\` overwrites raw disk sectors and destroys the filesystem.`,
          saferAlternative: 'Redirect only to regular files inside your project directory.',
        });
      }
    }

    // mv /* /dev/null
    if (name === 'mv' && cmd.positional.some((p) => p === '/dev/null')) {
      findings.push({
        id: 'mv-dev-null',
        severity: 'critical',
        title: 'Moving files into `/dev/null`',
        reason: 'Moving files to `/dev/null` either destroys data or breaks the special null device node itself.',
        saferAlternative: 'Redirect unwanted output with `>/dev/null`, or delete specific files safely with `rm`.',
      });
    }

    // System power / shutdown commands
    if (/^(shutdown|reboot|poweroff|halt|init)$/.test(name)) {
      findings.push({
        id: 'system-power',
        severity: 'high',
        title: `System power-state command: \`${name}\``,
        reason: `Running \`${name}\` halts or reboots the host, terminating all active services and sessions.`,
        saferAlternative: 'In a practice environment, inspect uptime/state with `systemctl status` or `ps aux` instead.',
      });
    }

    // Overly broad kill -9 -1
    if (name === 'kill' && cmd.positional.includes('-1')) {
      findings.push({
        id: 'kill-all',
        severity: 'critical',
        title: 'Sending signal to all user processes (`kill -1`)',
        reason: 'Targeting PID `-1` signals every process you have permission to signal, abruptly killing desktop sessions or services.',
        saferAlternative: 'Locate the specific PID with `ps aux` or `pgrep -a <name>` and send `SIGTERM` (`kill <pid>`) first.',
      });
    }
  }

  // Raw check for > /dev/sdX even if standalone
  if (/>\s*\/dev\/(sd|vd|hd|nvme|mmcblk|disk)/.test(raw) && !findings.some((f) => f.id === 'redirect-block-device')) {
    findings.push({
      id: 'redirect-block-device',
      severity: 'critical',
      title: 'Redirecting output directly to a raw block device',
      reason: 'Writing directly to a block device overwrites raw disk sectors and destroys data.',
      saferAlternative: 'Only redirect output to regular files in a safe workspace directory.',
    });
  }

  if (findings.length === 0) {
    return { blocked: false, severity: 'none', findings: [] };
  }

  const hasCritical = findings.some((f) => f.severity === 'critical');
  return {
    blocked: true,
    severity: hasCritical ? 'critical' : 'high',
    findings,
  };
}
