/**
 * Permission, ownership & identity command simulators.
 */

import { parseArgsWithValues } from '../parser.js';

export const permsCommands = {
  chmod(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const recursive = boolFlags.has('R') || boolFlags.has('recursive');
    // Note: parser splits -x or -w as flags! Reconstruct from cmd.args properly for modes like -x, -w
    let modeArg = null;
    let targets = [];
    const args = cmd.args || [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-R' || a === '--recursive' || a === '-v' || a === '--verbose') continue;
      if (modeArg === null) {
        modeArg = a;
      } else {
        targets.push(a);
      }
    }
    if (!modeArg || targets.length === 0) {
      return { stdout: '', stderr: `chmod: missing operand${positionals.length ? '' : ''}\n`, exitCode: 1 };
    }
    targets = targets.flatMap((t) => vfs.expandGlob(t));
    const errs = [];
    for (const t of targets) {
      const res = vfs.chmod(t, modeArg, recursive);
      if (res.error) errs.push(res.error);
    }
    return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  chown(cmd, vfs) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const recursive = boolFlags.has('R') || boolFlags.has('recursive');
    if (positionals.length < 2) {
      return { stdout: '', stderr: 'chown: missing operand\n', exitCode: 1 };
    }
    const [ownerSpec, ...rawTargets] = positionals;
    const targets = rawTargets.flatMap((t) => vfs.expandGlob(t));
    const errs = [];
    for (const t of targets) {
      const res = vfs.chown(t, ownerSpec, recursive);
      if (res.error) errs.push(res.error);
    }
    return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  whoami(_cmd, vfs) {
    return { stdout: vfs.user + '\n', stderr: '', exitCode: 0 };
  },

  id(cmd, vfs) {
    const user = cmd.positional[0] || vfs.user;
    const info = vfs.users[user];
    if (!info) return { stdout: '', stderr: `id: '${user}': no such user\n`, exitCode: 1 };
    const grps = (info.groups || [user]).map((g) => `${vfs.groups[g]?.gid ?? 1000}(${g})`).join(',');
    return {
      stdout: `uid=${info.uid}(${user}) gid=${info.gid}(${info.primaryGroup || user}) groups=${grps}\n`,
      stderr: '',
      exitCode: 0,
    };
  },

  groups(cmd, vfs) {
    const user = cmd.positional[0] || vfs.user;
    const info = vfs.users[user];
    if (!info) return { stdout: '', stderr: `groups: '${user}': no such user\n`, exitCode: 1 };
    return { stdout: (info.groups || [user]).join(' ') + '\n', stderr: '', exitCode: 0 };
  },

  umask(cmd, vfs) {
    if (!cmd.positional[0]) {
      return { stdout: vfs.umask.toString(8).padStart(4, '0') + '\n', stderr: '', exitCode: 0 };
    }
    if (/^[0-7]{3,4}$/.test(cmd.positional[0])) {
      vfs.umask = parseInt(cmd.positional[0], 8);
      return { stdout: '', stderr: '', exitCode: 0 };
    }
    return { stdout: '', stderr: `umask: ${cmd.positional[0]}: invalid octal number\n`, exitCode: 1 };
  },
};
