/**
 * Deterministic in-memory Virtual Filesystem & system state (users, groups,
 * processes, services, network interfaces/sockets, DNS records).
 * Strictly isolated from the host OS.
 */

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function normalizePosixPath(path, cwd = '/', home = '/home/dev') {
  if (!path || path === '') return cwd;
  let expanded = path;
  if (expanded === '~') expanded = home;
  else if (expanded.startsWith('~/')) expanded = home + expanded.slice(1);
  else if (expanded === '$HOME') expanded = home;
  else if (expanded.startsWith('$HOME/')) expanded = home + expanded.slice(5);

  const isAbs = expanded.startsWith('/');
  const combined = isAbs ? expanded : `${cwd}/${expanded}`;
  const parts = combined.split('/');
  const resolved = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (resolved.length > 0) resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return '/' + resolved.join('/');
}

export function dirname(p) {
  if (p === '/') return '/';
  const idx = p.lastIndexOf('/');
  return idx <= 0 ? '/' : p.slice(0, idx);
}

export function basename(p) {
  if (p === '/') return '/';
  const idx = p.lastIndexOf('/');
  return p.slice(idx + 1);
}

export function formatMode(mode, type = 'file') {
  const prefix = type === 'dir' ? 'd' : type === 'symlink' ? 'l' : '-';
  const octal = mode & 0o777;
  const bits = [
    (octal & 0o400) ? 'r' : '-',
    (octal & 0o200) ? 'w' : '-',
    (mode & 0o4000) ? ((octal & 0o100) ? 's' : 'S') : ((octal & 0o100) ? 'x' : '-'),
    (octal & 0o040) ? 'r' : '-',
    (octal & 0o020) ? 'w' : '-',
    (mode & 0o2000) ? ((octal & 0o010) ? 's' : 'S') : ((octal & 0o010) ? 'x' : '-'),
    (octal & 0o004) ? 'r' : '-',
    (octal & 0o002) ? 'w' : '-',
    (mode & 0o1000) ? ((octal & 0o001) ? 't' : 'T') : ((octal & 0o001) ? 'x' : '-'),
  ];
  return prefix + bits.join('');
}

export function parseSymbolicMode(expr, currentMode) {
  // Supports octal (e.g. 755, 0644, 4755) and symbolic (e.g. u+x, go-w, a=r, +x, u+rwX,g-w)
  const trimmed = String(expr).trim();
  if (/^[0-7]{3,4}$/.test(trimmed)) {
    return parseInt(trimmed, 8);
  }
  let mode = currentMode & 0o7777;
  const clauses = trimmed.split(',');
  for (const clause of clauses) {
    const match = clause.match(/^([ugoa]*)([+\-=])([rwxXst]*)$/);
    if (!match) return null;
    let [, who, op, perms] = match;
    if (!who) who = 'a';
    let mask = 0;
    const hasExec = (mode & 0o111) !== 0;
    const buildBits = (shift) => {
      let b = 0;
      if (perms.includes('r')) b |= 0o4 << shift;
      if (perms.includes('w')) b |= 0o2 << shift;
      if (perms.includes('x') || (perms.includes('X') && hasExec)) b |= 0o1 << shift;
      return b;
    };
    const clearBits = () => {
      let b = 0;
      if (who.includes('u') || who.includes('a')) b |= 0o700;
      if (who.includes('g') || who.includes('a')) b |= 0o070;
      if (who.includes('o') || who.includes('a')) b |= 0o007;
      return b;
    };
    if (who.includes('u') || who.includes('a')) mask |= buildBits(6);
    if (who.includes('g') || who.includes('a')) mask |= buildBits(3);
    if (who.includes('o') || who.includes('a')) mask |= buildBits(0);
    if (perms.includes('s')) {
      if (who.includes('u') || who.includes('a')) mask |= 0o4000;
      if (who.includes('g') || who.includes('a')) mask |= 0o2000;
    }
    if (perms.includes('t')) {
      mask |= 0o1000;
    }
    if (op === '+') mode |= mask;
    else if (op === '-') mode &= ~mask;
    else if (op === '=') {
      mode = (mode & ~clearBits()) | mask;
    }
  }
  return mode;
}

export function globToRegExp(pattern) {
  let rx = '^';
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === '*') rx += '.*';
    else if (ch === '?') rx += '.';
    else if (ch === '[') {
      const close = pattern.indexOf(']', i + 1);
      if (close !== -1) {
        let cls = pattern.slice(i + 1, close);
        if (cls.startsWith('!')) cls = '^' + cls.slice(1);
        rx += `[${cls}]`;
        i = close;
      } else {
        rx += '\\[';
      }
    } else if ('.+^${}()|[]\\'.includes(ch)) {
      rx += '\\' + ch;
    } else {
      rx += ch;
    }
  }
  rx += '$';
  return new RegExp(rx);
}

export class VirtualFS {
  constructor(fixture) {
    this.user = fixture.user || 'dev';
    this.group = fixture.group || 'dev';
    this.home = fixture.home || '/home/dev';
    this.cwd = fixture.cwd || this.home;
    this.oldCwd = this.cwd;
    this.hostname = fixture.hostname || 'lab-web-01';
    this.env = deepClone(fixture.env || {
      HOME: this.home,
      USER: this.user,
      SHELL: '/bin/bash',
      PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
      LANG: 'en_US.UTF-8',
      PWD: this.cwd,
    });
    this.users = deepClone(fixture.users || {});
    this.groups = deepClone(fixture.groups || {});
    this.processes = deepClone(fixture.processes || []);
    this.services = deepClone(fixture.services || {});
    this.journal = deepClone(fixture.journal || []);
    this.network = deepClone(fixture.network || {});
    this.disk = deepClone(fixture.disk || []);
    this.memory = deepClone(fixture.memory || {});
    this.history = [];
    this.umask = fixture.umask ?? 0o022;
    this.nodes = {};
    this._loadTree(fixture.tree || {});
  }

  _loadTree(tree) {
    // Ensure root exists
    this.nodes['/'] = {
      type: 'dir',
      mode: 0o755,
      owner: 'root',
      group: 'root',
      mtime: '2026-12-01 09:00',
    };
    const entries = Object.entries(tree).sort(([a], [b]) => a.length - b.length);
    for (const [rawPath, spec] of entries) {
      const path = normalizePosixPath(rawPath, '/', this.home);
      if (path === '/') {
        this.nodes['/'] = { ...this.nodes['/'], ...spec, type: 'dir' };
        continue;
      }
      this._ensureParents(dirname(path));
      if (spec.type === 'dir') {
        this.nodes[path] = {
          type: 'dir',
          mode: spec.mode ?? 0o755,
          owner: spec.owner ?? this.user,
          group: spec.group ?? this.group,
          mtime: spec.mtime ?? '2026-12-10 14:20',
        };
      } else if (spec.type === 'symlink') {
        this.nodes[path] = {
          type: 'symlink',
          mode: spec.mode ?? 0o777,
          owner: spec.owner ?? this.user,
          group: spec.group ?? this.group,
          target: spec.target,
          mtime: spec.mtime ?? '2026-12-10 14:20',
        };
      } else {
        const content = spec.content ?? '';
        this.nodes[path] = {
          type: 'file',
          mode: spec.mode ?? 0o644,
          owner: spec.owner ?? this.user,
          group: spec.group ?? this.group,
          content,
          size: spec.size ?? content.length,
          mtime: spec.mtime ?? '2026-12-15 11:30',
        };
      }
    }
  }

  _ensureParents(dirPath) {
    if (this.nodes[dirPath]) return;
    const parts = dirPath.split('/').filter(Boolean);
    let cur = '';
    for (const part of parts) {
      cur += '/' + part;
      if (!this.nodes[cur]) {
        this.nodes[cur] = {
          type: 'dir',
          mode: 0o755,
          owner: 'root',
          group: 'root',
          mtime: '2026-12-01 09:00',
        };
      }
    }
  }

  clone() {
    const copy = Object.create(VirtualFS.prototype);
    copy.user = this.user;
    copy.group = this.group;
    copy.home = this.home;
    copy.cwd = this.cwd;
    copy.oldCwd = this.oldCwd;
    copy.hostname = this.hostname;
    copy.env = deepClone(this.env);
    copy.users = deepClone(this.users);
    copy.groups = deepClone(this.groups);
    copy.processes = deepClone(this.processes);
    copy.services = deepClone(this.services);
    copy.journal = deepClone(this.journal);
    copy.network = deepClone(this.network);
    copy.disk = deepClone(this.disk);
    copy.memory = deepClone(this.memory);
    copy.history = [...this.history];
    copy.umask = this.umask;
    copy.nodes = deepClone(this.nodes);
    return copy;
  }

  resolve(path) {
    if (path === '-') return this.oldCwd;
    // Substitute simple env vars like $HOME, $USER, $PWD
    const substituted = String(path).replace(/\$([A-Za-z_][A-Za-z0-9_]*)|\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, a, b) => {
      const key = a || b;
      return this.env[key] ?? '';
    });
    return normalizePosixPath(substituted, this.cwd, this.home);
  }

  resolveFollow(path, maxDepth = 8) {
    let cur = this.resolve(path);
    for (let i = 0; i < maxDepth; i++) {
      const node = this.nodes[cur];
      if (!node || node.type !== 'symlink') return cur;
      const target = node.target.startsWith('/') ? node.target : `${dirname(cur)}/${node.target}`;
      cur = normalizePosixPath(target, '/', this.home);
    }
    return cur;
  }

  exists(path) {
    return Boolean(this.nodes[this.resolve(path)]);
  }

  stat(path, follow = true) {
    const abs = follow ? this.resolveFollow(path) : this.resolve(path);
    const node = this.nodes[abs];
    if (!node) return null;
    return { path: abs, name: basename(abs), ...node };
  }

  isDir(path) {
    const st = this.stat(path, true);
    return Boolean(st && st.type === 'dir');
  }

  isFile(path) {
    const st = this.stat(path, true);
    return Boolean(st && st.type === 'file');
  }

  listDir(path, includeHidden = false) {
    const abs = this.resolveFollow(path);
    const node = this.nodes[abs];
    if (!node || node.type !== 'dir') return null;
    const prefix = abs === '/' ? '/' : abs + '/';
    const children = [];
    for (const [k, v] of Object.entries(this.nodes)) {
      if (k === abs) continue;
      if (!k.startsWith(prefix)) continue;
      const rest = k.slice(prefix.length);
      if (rest.includes('/')) continue;
      if (!includeHidden && rest.startsWith('.')) continue;
      children.push({ path: k, name: rest, ...v });
    }
    children.sort((a, b) => a.name.localeCompare(b.name));
    return children;
  }

  walk(rootPath = '.') {
    const abs = this.resolveFollow(rootPath);
    const rootNode = this.nodes[abs];
    if (!rootNode) return null;
    const results = [{ path: abs, name: basename(abs), ...rootNode }];
    if (rootNode.type !== 'dir') return results;
    const prefix = abs === '/' ? '/' : abs + '/';
    const paths = Object.keys(this.nodes)
      .filter((k) => k.startsWith(prefix))
      .sort((a, b) => a.localeCompare(b));
    for (const p of paths) {
      results.push({ path: p, name: basename(p), ...this.nodes[p] });
    }
    return results;
  }

  readFile(path) {
    const abs = this.resolveFollow(path);
    const node = this.nodes[abs];
    if (!node) return { error: `${path}: No such file or directory` };
    if (node.type === 'dir') return { error: `${path}: Is a directory` };
    return { content: node.content ?? '', path: abs };
  }

  writeFile(path, content, append = false, opts = {}) {
    const abs = this.resolveFollow(path);
    const parent = dirname(abs);
    if (!this.nodes[parent] || this.nodes[parent].type !== 'dir') {
      return { error: `${path}: No such file or directory` };
    }
    const existing = this.nodes[abs];
    if (existing && existing.type === 'dir') {
      return { error: `${path}: Is a directory` };
    }
    if (existing) {
      const nextContent = append ? (existing.content ?? '') + content : content;
      existing.content = nextContent;
      existing.size = nextContent.length;
      existing.mtime = '2026-12-19 20:00';
    } else {
      this.nodes[abs] = {
        type: 'file',
        mode: opts.mode ?? (0o666 & ~this.umask),
        owner: opts.owner ?? this.user,
        group: opts.group ?? this.group,
        content,
        size: content.length,
        mtime: '2026-12-19 20:00',
      };
    }
    return { ok: true, path: abs };
  }

  mkdir(path, parents = false) {
    const abs = this.resolve(path);
    if (this.nodes[abs]) {
      return parents ? { ok: true, path: abs } : { error: `mkdir: cannot create directory '${path}': File exists` };
    }
    const parent = dirname(abs);
    if (!this.nodes[parent]) {
      if (!parents) {
        return { error: `mkdir: cannot create directory '${path}': No such file or directory` };
      }
      this._ensureParents(abs);
      this.nodes[abs].owner = this.user;
      this.nodes[abs].group = this.group;
      this.nodes[abs].mode = 0o777 & ~this.umask;
      return { ok: true, path: abs };
    }
    this.nodes[abs] = {
      type: 'dir',
      mode: 0o777 & ~this.umask,
      owner: this.user,
      group: this.group,
      mtime: '2026-12-19 20:00',
    };
    return { ok: true, path: abs };
  }

  touch(path) {
    const abs = this.resolve(path);
    if (this.nodes[abs]) {
      this.nodes[abs].mtime = '2026-12-19 20:00';
      return { ok: true, path: abs };
    }
    return this.writeFile(abs, '');
  }

  remove(path, recursive = false, force = false) {
    const abs = this.resolve(path);
    const node = this.nodes[abs];
    if (!node) {
      if (force) return { ok: true };
      return { error: `rm: cannot remove '${path}': No such file or directory` };
    }
    if (node.type === 'dir') {
      const children = this.listDir(abs, true) || [];
      if (!recursive) {
        return { error: `rm: cannot remove '${path}': Is a directory` };
      }
      const prefix = abs === '/' ? '/' : abs + '/';
      for (const k of Object.keys(this.nodes)) {
        if (k === abs || k.startsWith(prefix)) {
          delete this.nodes[k];
        }
      }
      if (children.length >= 0) return { ok: true };
    }
    delete this.nodes[abs];
    return { ok: true };
  }

  copy(src, dst, recursive = false) {
    const srcAbs = this.resolve(src);
    const srcNode = this.nodes[srcAbs];
    if (!srcNode) return { error: `cp: cannot stat '${src}': No such file or directory` };
    let dstAbs = this.resolve(dst);
    const dstNode = this.nodes[dstAbs];
    if (dstNode && dstNode.type === 'dir') {
      dstAbs = normalizePosixPath(`${dstAbs}/${basename(srcAbs)}`, '/', this.home);
    }
    if (!this.nodes[dirname(dstAbs)]) {
      return { error: `cp: cannot create '${dst}': No such file or directory` };
    }
    if (srcNode.type === 'dir') {
      if (!recursive) return { error: `cp: -r not specified; omitting directory '${src}'` };
      this.nodes[dstAbs] = deepClone(srcNode);
      const prefix = srcAbs === '/' ? '/' : srcAbs + '/';
      for (const [k, v] of Object.entries(this.nodes)) {
        if (k.startsWith(prefix)) {
          const rel = k.slice(prefix.length);
          this.nodes[`${dstAbs}/${rel}`] = deepClone(v);
        }
      }
      return { ok: true };
    }
    this.nodes[dstAbs] = deepClone(srcNode);
    return { ok: true };
  }

  move(src, dst) {
    const srcAbs = this.resolve(src);
    const srcNode = this.nodes[srcAbs];
    if (!srcNode) return { error: `mv: cannot stat '${src}': No such file or directory` };
    let dstAbs = this.resolve(dst);
    if (this.nodes[dstAbs] && this.nodes[dstAbs].type === 'dir') {
      dstAbs = normalizePosixPath(`${dstAbs}/${basename(srcAbs)}`, '/', this.home);
    }
    if (!this.nodes[dirname(dstAbs)]) {
      return { error: `mv: cannot move '${src}' to '${dst}': No such file or directory` };
    }
    this.nodes[dstAbs] = deepClone(srcNode);
    if (srcNode.type === 'dir') {
      const prefix = srcAbs === '/' ? '/' : srcAbs + '/';
      for (const [k, v] of Object.entries(this.nodes)) {
        if (k.startsWith(prefix)) {
          const rel = k.slice(prefix.length);
          this.nodes[`${dstAbs}/${rel}`] = deepClone(v);
          delete this.nodes[k];
        }
      }
    }
    delete this.nodes[srcAbs];
    return { ok: true };
  }

  chmod(path, modeExpr, recursive = false) {
    const abs = this.resolve(path);
    const node = this.nodes[abs];
    if (!node) return { error: `chmod: cannot access '${path}': No such file or directory` };
    const targets = recursive && node.type === 'dir' ? this.walk(abs) : [{ path: abs, ...node }];
    for (const t of targets) {
      const targetNode = this.nodes[t.path];
      if (!targetNode || targetNode.type === 'symlink') continue;
      const next = parseSymbolicMode(modeExpr, targetNode.mode);
      if (next === null) return { error: `chmod: invalid mode: '${modeExpr}'` };
      targetNode.mode = next;
    }
    return { ok: true };
  }

  chown(path, ownerSpec, recursive = false) {
    const abs = this.resolve(path);
    const node = this.nodes[abs];
    if (!node) return { error: `chown: cannot access '${path}': No such file or directory` };
    const parts = ownerSpec.split(':');
    const newOwner = parts[0] || null;
    const newGroup = parts.length > 1 ? (parts[1] || newOwner) : null;
    if (newOwner && !this.users[newOwner]) {
      return { error: `chown: invalid user: '${ownerSpec}'` };
    }
    if (newGroup && !this.groups[newGroup] && !this.users[newGroup]) {
      return { error: `chown: invalid group: '${ownerSpec}'` };
    }
    const targets = recursive && node.type === 'dir' ? this.walk(abs) : [{ path: abs, ...node }];
    for (const t of targets) {
      const targetNode = this.nodes[t.path];
      if (!targetNode) continue;
      if (newOwner) targetNode.owner = newOwner;
      if (newGroup) targetNode.group = newGroup;
    }
    return { ok: true };
  }

  expandGlob(arg) {
    if (!/[*?]/.test(arg)) return [arg];
    const hasSlash = arg.includes('/');
    const dirPart = hasSlash ? arg.slice(0, arg.lastIndexOf('/')) || '/' : '.';
    const patPart = hasSlash ? arg.slice(arg.lastIndexOf('/') + 1) : arg;
    const dirAbs = this.resolve(dirPart);
    const includeHidden = patPart.startsWith('.');
    const children = this.listDir(dirAbs, includeHidden);
    if (!children) return [arg];
    const rx = globToRegExp(patPart);
    const matches = children
      .filter((c) => rx.test(c.name))
      .map((c) => (hasSlash ? (dirPart === '/' ? `/${c.name}` : `${dirPart}/${c.name}`) : c.name));
    return matches.length > 0 ? matches : [arg];
  }

  treeLines(rootPath = '.', maxDepth = 3) {
    const abs = this.resolveFollow(rootPath);
    if (!this.nodes[abs]) return [`${rootPath} [error opening dir]`];
    const lines = [abs === this.home ? '~' : abs];
    const walkRec = (dir, prefix, depth) => {
      if (depth >= maxDepth) return;
      const children = this.listDir(dir, false) || [];
      children.forEach((child, idx) => {
        const last = idx === children.length - 1;
        const connector = last ? '└── ' : '├── ';
        const suffix = child.type === 'dir' ? '/' : child.type === 'symlink' ? ` -> ${child.target}` : '';
        lines.push(`${prefix}${connector}${child.name}${suffix}`);
        if (child.type === 'dir') {
          walkRec(child.path, prefix + (last ? '    ' : '│   '), depth + 1);
        }
      });
    };
    walkRec(abs, '', 0);
    return lines;
  }

  exportTreeSnapshot() {
    return Object.entries(this.nodes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, n]) => ({
        path,
        type: n.type,
        mode: formatMode(n.mode, n.type),
        octal: (n.mode & 0o7777).toString(8).padStart(3, '0'),
        owner: n.owner,
        group: n.group,
        size: n.size ?? 0,
        target: n.target,
      }));
  }
}
