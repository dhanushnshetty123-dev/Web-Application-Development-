/**
 * Process, service, disk, memory, and environment command simulators.
 */

import { parseArgsWithValues } from '../parser.js';

export const systemCommands = {
  ps(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const bsdChars = new Set(positionals.filter((p) => /^[auxefA]+$/.test(p)).join('').split(''));
    const all = boolFlags.has('e') || boolFlags.has('A') || boolFlags.has('a') || boolFlags.has('x') || bsdChars.has('a') || bsdChars.has('x') || bsdChars.has('e') || bsdChars.has('A');
    const full = boolFlags.has('f') || boolFlags.has('u') || bsdChars.has('u') || bsdChars.has('f');
    const procs = vfs.processes.filter((p) => all || p.user === vfs.user);
    if (full) {
      const header = 'USER       PID  %CPU %MEM STAT COMMAND';
      const rows = procs.map((p) =>
        `${p.user.padEnd(10)} ${String(p.pid).padStart(4)}  ${p.cpu.toFixed(1).padStart(4)} ${p.mem.toFixed(1).padStart(4)} ${p.stat.padEnd(4)} ${p.cmd}`
      );
      return { stdout: [header, ...rows].join('\n') + '\n', stderr: '', exitCode: 0 };
    }
    const header = '  PID TTY          TIME CMD';
    const rows = procs.map((p) => `${String(p.pid).padStart(5)} ?        00:00:01 ${p.cmd.split(' ')[0]}`);
    return { stdout: [header, ...rows].join('\n') + '\n', stderr: '', exitCode: 0 };
  },

  pgrep(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const showCmd = boolFlags.has('a') || boolFlags.has('list-full');
    const matchFull = boolFlags.has('f') || boolFlags.has('full');
    const ignoreCase = boolFlags.has('i');
    const pat = positionals[0];
    if (!pat) return { stdout: '', stderr: 'pgrep: no pattern given\n', exitCode: 2 };
    const rx = new RegExp(pat, ignoreCase ? 'i' : '');
    const hits = vfs.processes.filter((p) => rx.test(matchFull ? p.cmd : p.cmd.split(' ')[0].split('/').pop()));
    if (!hits.length) return { stdout: '', stderr: '', exitCode: 1 };
    const lines = hits.map((p) => (showCmd ? `${p.pid} ${p.cmd}` : String(p.pid)));
    return { stdout: lines.join('\n') + '\n', stderr: '', exitCode: 0 };
  },

  kill(cmd, vfs) {
    const args = cmd.args || [];
    let signal = 'SIGTERM';
    const pids = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-s' && i + 1 < args.length) signal = args[++i].toUpperCase();
      else if (/^-[A-Za-z0-9]+$/.test(a)) signal = a.slice(1).toUpperCase();
      else pids.push(parseInt(a, 10));
    }
    if (!pids.length) return { stdout: '', stderr: 'kill: usage: kill [-s sigspec | -signum] pid ...\n', exitCode: 2 };
    const errs = [];
    for (const pid of pids) {
      const idx = vfs.processes.findIndex((p) => p.pid === pid);
      if (idx === -1) {
        errs.push(`kill: (${pid}) - No such process`);
      } else {
        vfs.processes.splice(idx, 1);
      }
    }
    return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  systemctl(cmd, vfs) {
    const { positionals } = parseArgsWithValues(cmd);
    const action = positionals[0];
    const svcName = positionals[1]?.replace(/\.service$/, '');

    if (!action) return { stdout: '', stderr: 'systemctl: missing command\n', exitCode: 1 };

    if (action === 'list-units' || action === 'list-unit-files') {
      const header = 'UNIT                     LOAD   ACTIVE SUB     DESCRIPTION';
      const rows = Object.entries(vfs.services).map(([k, s]) =>
        `${(k + '.service').padEnd(24)} loaded ${s.active.padEnd(6)} ${s.sub.padEnd(7)} ${s.description}`
      );
      return { stdout: [header, ...rows].join('\n') + '\n', stderr: '', exitCode: 0 };
    }

    if (!svcName) return { stdout: '', stderr: `systemctl: Too few arguments for '${action}'\n`, exitCode: 1 };
    const svc = vfs.services[svcName];
    if (!svc) return { stdout: '', stderr: `Unit ${svcName}.service could not be found.\n`, exitCode: 4 };

    if (action === 'status') {
      const stdout = [
        `● ${svcName}.service - ${svc.description}`,
        `     Loaded: loaded (/lib/systemd/system/${svcName}.service; ${svc.enabled ? 'enabled' : 'disabled'})`,
        `     Active: ${svc.active} (${svc.sub})`,
        `   Main PID: ${svc.pid ?? 'none'}`,
        svc.log ? `        Log: ${svc.log}` : '',
      ].filter(Boolean).join('\n') + '\n';
      return { stdout, stderr: '', exitCode: svc.active === 'active' ? 0 : 3 };
    }
    if (action === 'is-active') {
      return { stdout: svc.active + '\n', stderr: '', exitCode: svc.active === 'active' ? 0 : 3 };
    }
    if (action === 'is-enabled') {
      return { stdout: (svc.enabled ? 'enabled' : 'disabled') + '\n', stderr: '', exitCode: svc.enabled ? 0 : 1 };
    }
    if (action === 'start' || action === 'restart' || action === 'reload') {
      svc.active = 'active';
      svc.sub = 'running';
      return { stdout: '', stderr: '', exitCode: 0 };
    }
    if (action === 'stop') {
      svc.active = 'inactive';
      svc.sub = 'dead';
      return { stdout: '', stderr: '', exitCode: 0 };
    }
    if (action === 'enable') {
      svc.enabled = true;
      return { stdout: `Created symlink /etc/systemd/system/multi-user.target.wants/${svcName}.service.\n`, stderr: '', exitCode: 0 };
    }
    if (action === 'disable') {
      svc.enabled = false;
      return { stdout: `Removed /etc/systemd/system/multi-user.target.wants/${svcName}.service.\n`, stderr: '', exitCode: 0 };
    }
    return { stdout: '', stderr: `systemctl: unknown operation '${action}'\n`, exitCode: 1 };
  },

  journalctl(cmd, vfs) {
    const { flags, boolFlags } = parseArgsWithValues(cmd, new Set(['u', 'n', 'p']), new Set(['unit', 'lines', 'priority']));
    const unit = flags.get('u') ?? flags.get('unit');
    const lines = parseInt(flags.get('n') ?? flags.get('lines') ?? '20', 10);
    const prio = flags.get('p') ?? flags.get('priority');
    let entries = [...vfs.journal];
    if (unit) {
      const clean = unit.replace(/\.service$/, '');
      entries = entries.filter((e) => e.unit === clean);
    }
    if (prio === 'err' || prio === '3') {
      entries = entries.filter((e) => e.level === 'err' || e.level === 'crit');
    }
    if (boolFlags.has('r')) entries.reverse();
    entries = entries.slice(-lines);
    const stdout = entries.map((e) => `${e.ts} ${vfs.hostname} ${e.unit}[${e.pid}]: ${e.msg}`).join('\n') + (entries.length ? '\n' : '');
    return { stdout, stderr: '', exitCode: 0 };
  },

  df(cmd, vfs) {
    const { boolFlags } = parseArgsWithValues(cmd);
    const human = boolFlags.has('h') || boolFlags.has('human-readable');
    const header = human ? 'Filesystem      Size  Used Avail Use% Mounted on' : 'Filesystem     1K-blocks    Used Available Use% Mounted on';
    const rows = vfs.disk.map((d) =>
      `${d.fs.padEnd(15)} ${(human ? d.sizeH : d.sizeK).padStart(5)} ${(human ? d.usedH : d.usedK).padStart(5)} ${(human ? d.availH : d.availK).padStart(5)} ${d.usePct.padStart(4)} ${d.mount}`
    );
    return { stdout: [header, ...rows].join('\n') + '\n', stderr: '', exitCode: 0 };
  },

  du(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const human = boolFlags.has('h');
    const summary = boolFlags.has('s');
    const targets = positionals.length ? positionals : ['.'];
    const out = [];
    for (const t of targets) {
      const entries = vfs.walk(t);
      if (!entries) {
        return { stdout: '', stderr: `du: cannot access '${t}': No such file or directory\n`, exitCode: 1 };
      }
      const totalBytes = entries.reduce((acc, e) => acc + (e.size ?? 0), 0);
      if (summary) {
        const val = human ? (totalBytes >= 1024 ? `${(totalBytes / 1024).toFixed(1)}K` : `${totalBytes}B`) : Math.ceil(totalBytes / 1024);
        out.push(`${val}\t${t}`);
      } else {
        for (const e of entries) {
          const val = human ? `${e.size ?? 0}B` : Math.ceil((e.size ?? 0) / 1024);
          out.push(`${val}\t${e.path}`);
        }
      }
    }
    return { stdout: out.join('\n') + '\n', stderr: '', exitCode: 0 };
  },

  free(_cmd, vfs) {
    const m = vfs.memory;
    const stdout = [
      '               total        used        free      shared  buff/cache   available',
      `Mem:           ${m.total ?? '16Gi'}       ${m.used ?? '6.2Gi'}       ${m.free ?? '4.1Gi'}       ${m.shared ?? '312Mi'}       ${m.cache ?? '5.7Gi'}       ${m.available ?? '9.4Gi'}`,
      `Swap:          ${m.swapTotal ?? '2.0Gi'}       ${m.swapUsed ?? '128Mi'}       ${m.swapFree ?? '1.9Gi'}`,
    ].join('\n') + '\n';
    return { stdout, stderr: '', exitCode: 0 };
  },

  uname(cmd, vfs) {
    const { boolFlags } = parseArgsWithValues(cmd);
    if (boolFlags.has('a')) return { stdout: `Linux ${vfs.hostname} 6.12.4-lab #1 SMP x86_64 GNU/Linux\n`, stderr: '', exitCode: 0 };
    if (boolFlags.has('r')) return { stdout: '6.12.4-lab\n', stderr: '', exitCode: 0 };
    return { stdout: 'Linux\n', stderr: '', exitCode: 0 };
  },

  env(_cmd, vfs) {
    const stdout = Object.entries(vfs.env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
    return { stdout, stderr: '', exitCode: 0 };
  },

  export(cmd, vfs) {
    for (const a of cmd.positional) {
      const eq = a.indexOf('=');
      if (eq !== -1) vfs.env[a.slice(0, eq)] = a.slice(eq + 1);
    }
    return { stdout: '', stderr: '', exitCode: 0 };
  },

  which(cmd) {
    const name = cmd.positional[0];
    if (!name) return { stdout: '', stderr: '', exitCode: 1 };
    return { stdout: `/usr/bin/${name}\n`, stderr: '', exitCode: 0 };
  },

  history(_cmd, vfs) {
    const stdout = vfs.history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join('\n') + (vfs.history.length ? '\n' : '');
    return { stdout, stderr: '', exitCode: 0 };
  },
};
