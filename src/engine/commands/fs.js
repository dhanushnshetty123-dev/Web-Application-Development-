/**
 * Virtual filesystem & navigation command simulators.
 */

import { basename, formatMode } from '../vfs.js';
import { parseArgsWithValues } from '../parser.js';

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')}K`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')}M`;
}

export const fsCommands = {
  pwd(cmd, vfs) {
    return { stdout: vfs.cwd + '\n', stderr: '', exitCode: 0 };
  },

  cd(cmd, vfs) {
    const target = cmd.positional[0] ?? vfs.home;
    const abs = target === '-' ? vfs.oldCwd : vfs.resolve(target);
    const node = vfs.stat(abs, true);
    if (!node) {
      return { stdout: '', stderr: `cd: ${target}: No such file or directory\n`, exitCode: 1 };
    }
    if (node.type !== 'dir') {
      return { stdout: '', stderr: `cd: ${target}: Not a directory\n`, exitCode: 1 };
    }
    vfs.oldCwd = vfs.cwd;
    vfs.cwd = node.path;
    vfs.env.PWD = node.path;
    return { stdout: target === '-' ? node.path + '\n' : '', stderr: '', exitCode: 0 };
  },

  ls(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const showAll = boolFlags.has('a') || boolFlags.has('all');
    const almostAll = boolFlags.has('A');
    const longFmt = boolFlags.has('l');
    const human = boolFlags.has('h') || boolFlags.has('human-readable');
    const reverse = boolFlags.has('r') || boolFlags.has('reverse');
    const sortSize = boolFlags.has('S');
    const sortTime = boolFlags.has('t');
    const recursive = boolFlags.has('R') || boolFlags.has('recursive');
    const dirOnly = boolFlags.has('d') || boolFlags.has('directory');
    const onePerLine = boolFlags.has('1');

    const targets = positionals.length > 0 ? positionals.flatMap((p) => vfs.expandGlob(p)) : ['.'];
    const out = [];
    const err = [];
    let exitCode = 0;

    const formatEntry = (entry, displayName = entry.name) => {
      if (!longFmt) return displayName;
      const modeStr = formatMode(entry.mode, entry.type);
      const sz = human ? humanSize(entry.size ?? 0).padStart(5) : String(entry.size ?? (entry.type === 'dir' ? 4096 : 0)).padStart(6);
      const linkSuffix = entry.type === 'symlink' ? ` -> ${entry.target}` : '';
      return `${modeStr} 1 ${entry.owner.padEnd(7)} ${entry.group.padEnd(7)} ${sz} ${entry.mtime} ${displayName}${linkSuffix}`;
    };

    const listOneDir = (absPath, label, showHeader) => {
      let entries = vfs.listDir(absPath, showAll || almostAll) || [];
      if (showAll) {
        const self = vfs.stat(absPath, true);
        entries = [
          { ...self, name: '.' },
          { ...vfs.stat(absPath === '/' ? '/' : absPath.slice(0, absPath.lastIndexOf('/')) || '/', true), name: '..' },
          ...entries,
        ];
      }
      if (sortSize) entries.sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
      else if (sortTime) entries.sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)));
      if (reverse) entries.reverse();

      if (showHeader) out.push(`${label}:`);
      if (longFmt) {
        out.push(`total ${Math.max(0, entries.length * 4)}`);
        for (const e of entries) out.push(formatEntry(e));
      } else if (onePerLine) {
        for (const e of entries) out.push(e.name);
      } else if (entries.length > 0) {
        out.push(entries.map((e) => e.name).join('  '));
      }
      if (recursive) {
        for (const e of entries) {
          if (e.type === 'dir' && e.name !== '.' && e.name !== '..') {
            out.push('');
            listOneDir(e.path, `${label === '.' ? '.' : label}/${e.name}`.replace('//', '/'), true);
          }
        }
      }
    };

    for (let idx = 0; idx < targets.length; idx++) {
      const target = targets[idx];
      const st = vfs.stat(target, !dirOnly);
      if (!st) {
        err.push(`ls: cannot access '${target}': No such file or directory`);
        exitCode = 2;
        continue;
      }
      if (dirOnly || st.type !== 'dir') {
        out.push(formatEntry(st, target));
      } else {
        if (idx > 0) out.push('');
        listOneDir(st.path, target, targets.length > 1 || recursive);
      }
    }

    return {
      stdout: out.length ? out.join('\n') + '\n' : '',
      stderr: err.length ? err.join('\n') + '\n' : '',
      exitCode,
    };
  },

  mkdir(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const parents = boolFlags.has('p') || boolFlags.has('parents');
    if (positionals.length === 0) {
      return { stdout: '', stderr: 'mkdir: missing operand\n', exitCode: 1 };
    }
    const errs = [];
    for (const p of positionals) {
      const res = vfs.mkdir(p, parents);
      if (res.error) errs.push(res.error);
    }
    return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  touch(cmd, vfs) {
    const { positionals } = parseArgsWithValues(cmd);
    if (positionals.length === 0) {
      return { stdout: '', stderr: 'touch: missing file operand\n', exitCode: 1 };
    }
    const errs = [];
    for (const p of positionals) {
      const res = vfs.touch(p);
      if (res.error) errs.push(`touch: cannot touch '${p}': ${res.error}`);
    }
    return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  rm(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const recursive = boolFlags.has('r') || boolFlags.has('R') || boolFlags.has('recursive');
    const force = boolFlags.has('f') || boolFlags.has('force');
    const verbose = boolFlags.has('v') || boolFlags.has('verbose');
    const targets = positionals.flatMap((p) => vfs.expandGlob(p));
    if (targets.length === 0) {
      return force ? { stdout: '', stderr: '', exitCode: 0 } : { stdout: '', stderr: 'rm: missing operand\n', exitCode: 1 };
    }
    const out = [];
    const errs = [];
    for (const t of targets) {
      const res = vfs.remove(t, recursive, force);
      if (res.error) errs.push(res.error);
      else if (verbose) out.push(`removed '${t}'`);
    }
    return {
      stdout: out.length ? out.join('\n') + '\n' : '',
      stderr: errs.length ? errs.join('\n') + '\n' : '',
      exitCode: errs.length ? 1 : 0,
    };
  },

  cp(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const recursive = boolFlags.has('r') || boolFlags.has('R') || boolFlags.has('recursive') || boolFlags.has('a');
    if (positionals.length < 2) {
      return { stdout: '', stderr: 'cp: missing destination file operand\n', exitCode: 1 };
    }
    const dst = positionals[positionals.length - 1];
    const srcs = positionals.slice(0, -1).flatMap((p) => vfs.expandGlob(p));
    const errs = [];
    for (const s of srcs) {
      const res = vfs.copy(s, dst, recursive);
      if (res.error) errs.push(res.error);
    }
    return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  mv(cmd, vfs) {
    const { positionals } = parseArgsWithValues(cmd);
    if (positionals.length < 2) {
      return { stdout: '', stderr: 'mv: missing destination file operand\n', exitCode: 1 };
    }
    const dst = positionals[positionals.length - 1];
    const srcs = positionals.slice(0, -1).flatMap((p) => vfs.expandGlob(p));
    const errs = [];
    for (const s of srcs) {
      const res = vfs.move(s, dst);
      if (res.error) errs.push(res.error);
    }
    return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  ln(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const symbolic = boolFlags.has('s') || boolFlags.has('symbolic');
    if (positionals.length < 2) {
      return { stdout: '', stderr: 'ln: missing file operand\n', exitCode: 1 };
    }
    const [target, linkName] = positionals;
    const linkAbs = vfs.resolve(linkName);
    if (symbolic) {
      vfs.nodes[linkAbs] = {
        type: 'symlink',
        mode: 0o777,
        owner: vfs.user,
        group: vfs.group,
        target,
        mtime: '2026-12-19 20:00',
      };
      return { stdout: '', stderr: '', exitCode: 0 };
    }
    const src = vfs.stat(target, true);
    if (!src) return { stdout: '', stderr: `ln: failed to access '${target}': No such file or directory\n`, exitCode: 1 };
    vfs.copy(target, linkName, false);
    return { stdout: '', stderr: '', exitCode: 0 };
  },

  readlink(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const canonical = boolFlags.has('f') || boolFlags.has('canonicalize');
    if (!positionals.length) return { stdout: '', stderr: 'readlink: missing operand\n', exitCode: 1 };
    const p = positionals[0];
    const st = vfs.stat(p, false);
    if (!st) return { stdout: '', stderr: '', exitCode: 1 };
    if (canonical) return { stdout: vfs.resolveFollow(p) + '\n', stderr: '', exitCode: 0 };
    if (st.type === 'symlink') return { stdout: st.target + '\n', stderr: '', exitCode: 0 };
    return { stdout: '', stderr: '', exitCode: 1 };
  },

  stat(cmd, vfs) {
    const { positionals } = parseArgsWithValues(cmd);
    if (!positionals.length) return { stdout: '', stderr: 'stat: missing operand\n', exitCode: 1 };
    const st = vfs.stat(positionals[0], false);
    if (!st) return { stdout: '', stderr: `stat: cannot stat '${positionals[0]}': No such file or directory\n`, exitCode: 1 };
    const octal = (st.mode & 0o7777).toString(8).padStart(4, '0');
    const stdout = [
      `  File: ${positionals[0]}${st.type === 'symlink' ? ` -> ${st.target}` : ''}`,
      `  Size: ${st.size ?? 4096}\tType: ${st.type === 'dir' ? 'directory' : st.type === 'symlink' ? 'symbolic link' : 'regular file'}`,
      `Access: (${octal}/${formatMode(st.mode, st.type)})  Uid: (${vfs.users[st.owner]?.uid ?? 1000}/${st.owner})  Gid: (${vfs.groups[st.group]?.gid ?? 1000}/${st.group})`,
      `Modify: ${st.mtime}`,
    ].join('\n') + '\n';
    return { stdout, stderr: '', exitCode: 0 };
  },

  tree(cmd, vfs) {
    const { flags, positionals } = parseArgsWithValues(cmd, new Set(['L']));
    const depth = parseInt(flags.get('L') ?? '3', 10) || 3;
    const target = positionals[0] ?? '.';
    return { stdout: vfs.treeLines(target, depth).join('\n') + '\n', stderr: '', exitCode: 0 };
  },

  basename(cmd) {
    if (!cmd.positional[0]) return { stdout: '', stderr: 'basename: missing operand\n', exitCode: 1 };
    let b = basename(cmd.positional[0]);
    if (cmd.positional[1] && b.endsWith(cmd.positional[1])) b = b.slice(0, -cmd.positional[1].length);
    return { stdout: b + '\n', stderr: '', exitCode: 0 };
  },
};
