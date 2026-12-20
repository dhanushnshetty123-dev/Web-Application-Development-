/**
 * Search, text processing, and pipeline command simulators:
 * cat, head, tail, wc, echo, printf, sort, uniq, cut, tr, grep, find, sed, awk, xargs, tee, diff.
 */

import { parseArgsWithValues } from '../parser.js';
import { globToRegExp } from '../vfs.js';

function readInputs(files, stdin, vfs, cmdName) {
  if (files.length === 0) {
    return { chunks: [{ name: null, content: stdin }], errs: [] };
  }
  const chunks = [];
  const errs = [];
  for (const f of files) {
    if (f === '-') {
      chunks.push({ name: null, content: stdin });
      continue;
    }
    const res = vfs.readFile(f);
    if (res.error) errs.push(`${cmdName}: ${res.error}`);
    else chunks.push({ name: f, content: res.content });
  }
  return { chunks, errs };
}

function splitLines(text) {
  if (!text) return [];
  const arr = text.split('\n');
  if (arr[arr.length - 1] === '') arr.pop();
  return arr;
}

export const textCommands = {
  echo(cmd) {
    const args = [...(cmd.args || [])];
    let noNewline = false;
    let interpretEsc = false;
    while (args.length && (args[0] === '-n' || args[0] === '-e' || args[0] === '-ne' || args[0] === '-en')) {
      if (args[0].includes('n')) noNewline = true;
      if (args[0].includes('e')) interpretEsc = true;
      args.shift();
    }
    let text = args.join(' ');
    if (interpretEsc) {
      text = text.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\\\/g, '\\');
    }
    return { stdout: text + (noNewline ? '' : '\n'), stderr: '', exitCode: 0 };
  },

  cat(cmd, vfs, stdin) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const numberLines = boolFlags.has('n') || boolFlags.has('number');
    const files = positionals.flatMap((p) => vfs.expandGlob(p));
    const { chunks, errs } = readInputs(files, stdin, vfs, 'cat');
    let stdout = chunks.map((c) => c.content).join('');
    if (numberLines) {
      const lines = splitLines(stdout);
      stdout = lines.map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n') + (lines.length ? '\n' : '');
    }
    return { stdout, stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  head(cmd, vfs, stdin) {
    const { flags, positionals } = parseArgsWithValues(cmd, new Set(['n']), new Set(['lines']));
    const n = parseInt(flags.get('n') ?? flags.get('lines') ?? flags.get('_numeric') ?? '10', 10);
    const files = positionals.flatMap((p) => vfs.expandGlob(p));
    const { chunks, errs } = readInputs(files, stdin, vfs, 'head');
    const out = [];
    for (const c of chunks) {
      if (chunks.length > 1 && c.name) out.push(`==> ${c.name} <==`);
      out.push(...splitLines(c.content).slice(0, Math.max(0, n)));
    }
    return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  tail(cmd, vfs, stdin) {
    const { flags, positionals } = parseArgsWithValues(cmd, new Set(['n']), new Set(['lines']));
    const n = parseInt(flags.get('n') ?? flags.get('lines') ?? flags.get('_numeric') ?? '10', 10);
    const files = positionals.flatMap((p) => vfs.expandGlob(p));
    const { chunks, errs } = readInputs(files, stdin, vfs, 'tail');
    const out = [];
    for (const c of chunks) {
      if (chunks.length > 1 && c.name) out.push(`==> ${c.name} <==`);
      const lines = splitLines(c.content);
      out.push(...(n <= 0 ? [] : lines.slice(-n)));
    }
    return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  wc(cmd, vfs, stdin) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const showL = boolFlags.has('l') || boolFlags.has('lines');
    const showW = boolFlags.has('w') || boolFlags.has('words');
    const showC = boolFlags.has('c') || boolFlags.has('bytes');
    const all = !showL && !showW && !showC;
    const files = positionals.flatMap((p) => vfs.expandGlob(p));
    const { chunks, errs } = readInputs(files, stdin, vfs, 'wc');
    const out = [];
    let totL = 0, totW = 0, totC = 0;
    for (const c of chunks) {
      const l = (c.content.match(/\n/g) || []).length;
      const w = c.content.trim() ? c.content.trim().split(/\s+/).length : 0;
      const b = c.content.length;
      totL += l; totW += w; totC += b;
      const cols = [];
      if (all || showL) cols.push(String(l));
      if (all || showW) cols.push(String(w));
      if (all || showC) cols.push(String(b));
      if (c.name) cols.push(c.name);
      out.push(cols.join(' '));
    }
    if (chunks.length > 1) {
      const cols = [];
      if (all || showL) cols.push(String(totL));
      if (all || showW) cols.push(String(totW));
      if (all || showC) cols.push(String(totC));
      cols.push('total');
      out.push(cols.join(' '));
    }
    return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  sort(cmd, vfs, stdin) {
    const { flags, boolFlags, positionals } = parseArgsWithValues(cmd, new Set(['k', 't']), new Set(['key', 'field-separator']));
    const reverse = boolFlags.has('r') || boolFlags.has('reverse');
    const numeric = boolFlags.has('n') || boolFlags.has('numeric-sort');
    const unique = boolFlags.has('u') || boolFlags.has('unique');
    const ignoreCase = boolFlags.has('f') || boolFlags.has('ignore-case');
    const sep = flags.get('t') ?? flags.get('field-separator') ?? null;
    const keySpec = flags.get('k') ?? flags.get('key') ?? null;
    const keyIdx = keySpec ? Math.max(0, parseInt(keySpec, 10) - 1) : null;
    const files = positionals.flatMap((p) => vfs.expandGlob(p));
    const { chunks, errs } = readInputs(files, stdin, vfs, 'sort');
    let lines = splitLines(chunks.map((c) => c.content).join(''));

    const extract = (line) => {
      let val = line;
      if (keyIdx !== null) {
        const parts = sep ? line.split(sep) : line.trim().split(/\s+/);
        val = parts[keyIdx] ?? '';
      }
      return ignoreCase ? val.toLowerCase() : val;
    };

    lines.sort((a, b) => {
      const va = extract(a);
      const vb = extract(b);
      if (numeric) return (parseFloat(va) || 0) - (parseFloat(vb) || 0);
      return va.localeCompare(vb);
    });
    if (reverse) lines.reverse();
    if (unique) lines = [...new Set(lines)];
    return { stdout: lines.length ? lines.join('\n') + '\n' : '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  uniq(cmd, vfs, stdin) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const count = boolFlags.has('c') || boolFlags.has('count');
    const dupOnly = boolFlags.has('d') || boolFlags.has('repeated');
    const uniqueOnly = boolFlags.has('u') || boolFlags.has('unique');
    const ignoreCase = boolFlags.has('i') || boolFlags.has('ignore-case');
    const { chunks, errs } = readInputs(positionals, stdin, vfs, 'uniq');
    const lines = splitLines(chunks.map((c) => c.content).join(''));
    const runs = [];
    for (const line of lines) {
      const key = ignoreCase ? line.toLowerCase() : line;
      if (runs.length && runs[runs.length - 1].key === key) {
        runs[runs.length - 1].count++;
      } else {
        runs.push({ key, line, count: 1 });
      }
    }
    const out = runs
      .filter((r) => (dupOnly ? r.count > 1 : uniqueOnly ? r.count === 1 : true))
      .map((r) => (count ? `${String(r.count).padStart(7)} ${r.line}` : r.line));
    return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  cut(cmd, vfs, stdin) {
    const { flags, positionals } = parseArgsWithValues(cmd, new Set(['d', 'f', 'c']), new Set(['delimiter', 'fields']));
    const delim = flags.get('d') ?? flags.get('delimiter') ?? '\t';
    const fieldSpec = flags.get('f') ?? flags.get('fields');
    if (!fieldSpec) return { stdout: '', stderr: 'cut: you must specify a list of bytes, characters, or fields\n', exitCode: 1 };
    const indices = [];
    for (const part of fieldSpec.split(',')) {
      if (part.includes('-')) {
        const [a, b] = part.split('-').map((x) => parseInt(x, 10));
        for (let i = a || 1; i <= (b || a || 1); i++) indices.push(i - 1);
      } else {
        indices.push(parseInt(part, 10) - 1);
      }
    }
    const files = positionals.flatMap((p) => vfs.expandGlob(p));
    const { chunks, errs } = readInputs(files, stdin, vfs, 'cut');
    const out = [];
    for (const line of splitLines(chunks.map((c) => c.content).join(''))) {
      if (!line.includes(delim)) {
        out.push(line);
        continue;
      }
      const cols = line.split(delim);
      out.push(indices.map((i) => cols[i] ?? '').join(delim));
    }
    return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  tr(cmd, _vfs, stdin) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const del = boolFlags.has('d');
    const squeeze = boolFlags.has('s');
    const set1 = positionals[0] ?? '';
    const set2 = positionals[1] ?? '';
    const expandSet = (s) => s.replace(/([a-zA-Z0-9])-([a-zA-Z0-9])/g, (_, a, b) => {
      let res = '';
      for (let c = a.charCodeAt(0); c <= b.charCodeAt(0); c++) res += String.fromCharCode(c);
      return res;
    }).replace(/\\n/g, '\n').replace(/\\t/g, '\t');

    const s1 = expandSet(set1);
    const s2 = expandSet(set2);
    let out = '';
    for (const ch of stdin) {
      const idx = s1.indexOf(ch);
      if (del && idx !== -1) continue;
      if (!del && idx !== -1 && s2) {
        out += s2[Math.min(idx, s2.length - 1)];
      } else {
        out += ch;
      }
    }
    if (squeeze && s1) {
      const targetSet = s2 || s1;
      let squeezed = '';
      for (let i = 0; i < out.length; i++) {
        if (i > 0 && out[i] === out[i - 1] && targetSet.includes(out[i])) continue;
        squeezed += out[i];
      }
      out = squeezed;
    }
    return { stdout: out, stderr: '', exitCode: 0 };
  },

  grep(cmd, vfs, stdin) {
    const { flags, boolFlags, positionals } = parseArgsWithValues(cmd, new Set(['e', 'm', 'A', 'B', 'C']), new Set(['regexp']));
    const ignoreCase = boolFlags.has('i') || boolFlags.has('ignore-case');
    const invert = boolFlags.has('v') || boolFlags.has('invert-match');
    const lineNum = boolFlags.has('n') || boolFlags.has('line-number');
    const countOnly = boolFlags.has('c') || boolFlags.has('count');
    const filesOnly = boolFlags.has('l') || boolFlags.has('files-with-matches');
    const recursive = boolFlags.has('r') || boolFlags.has('R') || boolFlags.has('recursive');
    const extended = boolFlags.has('E') || boolFlags.has('extended-regexp');
    const fixed = boolFlags.has('F') || boolFlags.has('fixed-strings');
    const word = boolFlags.has('w') || boolFlags.has('word-regexp');
    const onlyMatching = boolFlags.has('o') || boolFlags.has('only-matching');

    const pattern = flags.get('e') ?? flags.get('regexp') ?? positionals[0];
    if (pattern === undefined) {
      return { stdout: '', stderr: 'grep: missing pattern\n', exitCode: 2 };
    }
    const rawFiles = flags.has('e') || flags.has('regexp') ? positionals : positionals.slice(1);

    let matcher;
    if (fixed) {
      const p = ignoreCase ? pattern.toLowerCase() : pattern;
      matcher = (line) => (ignoreCase ? line.toLowerCase() : line).includes(p);
    } else {
      let src = pattern;
      if (!extended) {
        // Basic regex compatibility: unescape \| \+ \? \( \)
        src = src.replace(/\\([|+?()])/g, '$1');
      }
      if (word) src = `\\b(?:${src})\\b`;
      try {
        const rx = new RegExp(src, ignoreCase ? 'i' : '');
        matcher = (line) => rx.test(line);
      } catch {
        return { stdout: '', stderr: `grep: Invalid regular expression: ${pattern}\n`, exitCode: 2 };
      }
    }

    const targets = [];
    const errs = [];
    if (rawFiles.length === 0) {
      if (recursive) {
        for (const entry of vfs.walk('.') || []) {
          if (entry.type === 'file') targets.push({ name: entry.path, content: entry.content ?? '' });
        }
      } else {
        targets.push({ name: null, content: stdin });
      }
    } else {
      for (const f of rawFiles.flatMap((p) => vfs.expandGlob(p))) {
        const st = vfs.stat(f, true);
        if (!st) {
          errs.push(`grep: ${f}: No such file or directory`);
          continue;
        }
        if (st.type === 'dir') {
          if (!recursive) {
            errs.push(`grep: ${f}: Is a directory`);
          } else {
            for (const entry of vfs.walk(st.path) || []) {
              if (entry.type === 'file') targets.push({ name: entry.path, content: entry.content ?? '' });
            }
          }
        } else {
          targets.push({ name: f, content: st.content ?? '' });
        }
      }
    }

    const showFilename = targets.length > 1 || recursive;
    const out = [];
    let matchedAny = false;

    for (const t of targets) {
      const lines = splitLines(t.content);
      let count = 0;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const hit = invert ? !matcher(line) : matcher(line);
        if (!hit) continue;
        matchedAny = true;
        count++;
        if (filesOnly) {
          out.push(t.name ?? '(standard input)');
          break;
        }
        if (countOnly) continue;
        let text = line;
        if (onlyMatching && !invert && !fixed) {
          const rx = new RegExp(extended ? pattern : pattern.replace(/\\([|+?()])/g, '$1'), ignoreCase ? 'gi' : 'g');
          const matches = line.match(rx) || [];
          for (const m of matches) {
            const prefix = `${showFilename && t.name ? t.name + ':' : ''}${lineNum ? (i + 1) + ':' : ''}`;
            out.push(prefix + m);
          }
          continue;
        }
        const prefix = `${showFilename && t.name ? t.name + ':' : ''}${lineNum ? (i + 1) + ':' : ''}`;
        out.push(prefix + text);
      }
      if (countOnly && !filesOnly) {
        out.push(`${showFilename && t.name ? t.name + ':' : ''}${count}`);
      }
    }

    return {
      stdout: out.length ? out.join('\n') + '\n' : '',
      stderr: errs.length ? errs.join('\n') + '\n' : '',
      exitCode: errs.length ? 2 : matchedAny ? 0 : 1,
    };
  },

  find(cmd, vfs) {
    const args = cmd.args || [];
    let root = '.';
    let idx = 0;
    if (args.length > 0 && !args[0].startsWith('-') && args[0] !== '!') {
      root = args[0];
      idx = 1;
    }
    const rootAbs = vfs.resolve(root);
    const entries = vfs.walk(rootAbs);
    if (!entries) {
      return { stdout: '', stderr: `find: '${root}': No such file or directory\n`, exitCode: 1 };
    }

    const preds = [];
    let maxDepth = Infinity;
    let minDepth = 0;
    let execCmd = null;
    let execPlus = false;
    let negateNext = false;

    for (let i = idx; i < args.length; i++) {
      const a = args[i];
      if (a === '!' || a === '-not') {
        negateNext = true;
        continue;
      }
      const neg = negateNext;
      negateNext = false;

      if (a === '-maxdepth' && i + 1 < args.length) {
        maxDepth = parseInt(args[++i], 10);
      } else if (a === '-mindepth' && i + 1 < args.length) {
        minDepth = parseInt(args[++i], 10);
      } else if (a === '-type' && i + 1 < args.length) {
        const t = args[++i];
        preds.push((e) => {
          const ok = (t === 'f' && e.type === 'file') || (t === 'd' && e.type === 'dir') || (t === 'l' && e.type === 'symlink');
          return neg ? !ok : ok;
        });
      } else if ((a === '-name' || a === '-iname') && i + 1 < args.length) {
        const pat = args[++i];
        const rx = globToRegExp(a === '-iname' ? pat.toLowerCase() : pat);
        preds.push((e) => {
          const target = a === '-iname' ? e.name.toLowerCase() : e.name;
          return neg ? !rx.test(target) : rx.test(target);
        });
      } else if (a === '-size' && i + 1 < args.length) {
        const spec = args[++i];
        const m = spec.match(/^([+-]?)(\d+)([cwbkMG]?)$/);
        if (m) {
          const mult = { '': 512, c: 1, w: 2, b: 512, k: 1024, M: 1024 * 1024, G: 1024 ** 3 }[m[3]] ?? 1;
          const threshold = parseInt(m[2], 10) * mult;
          const op = m[1];
          preds.push((e) => {
            const sz = e.size ?? 0;
            const ok = op === '+' ? sz > threshold : op === '-' ? sz < threshold : sz === threshold;
            return neg ? !ok : ok;
          });
        }
      } else if (a === '-perm' && i + 1 < args.length) {
        const pSpec = args[++i];
        const isAny = pSpec.startsWith('/');
        const isAll = pSpec.startsWith('-');
        const targetPerm = parseInt(pSpec.replace(/^[-/]/, ''), 8);
        preds.push((e) => {
          const actual = e.mode & 0o7777;
          const ok = isAll ? (actual & targetPerm) === targetPerm : isAny ? (actual & targetPerm) !== 0 : actual === targetPerm;
          return neg ? !ok : ok;
        });
      } else if (a === '-user' && i + 1 < args.length) {
        const u = args[++i];
        preds.push((e) => (neg ? e.owner !== u : e.owner === u));
      } else if (a === '-empty') {
        preds.push((e) => {
          const ok = e.type === 'file' ? (e.size ?? 0) === 0 : (vfs.listDir(e.path, true)?.length ?? 0) === 0;
          return neg ? !ok : ok;
        });
      } else if (a === '-exec' || a === '-execdir') {
        const parts = [];
        i++;
        while (i < args.length && args[i] !== ';' && args[i] !== '+') {
          parts.push(args[i++]);
        }
        execPlus = args[i] === '+';
        execCmd = parts;
      } else if (a === '-print0' || a === '-print') {
        // Supported formatting marker
      }
    }

    const baseDepth = rootAbs === '/' ? 0 : rootAbs.split('/').length - 1;
    const matched = entries.filter((e) => {
      const eDepth = e.path === '/' ? 0 : e.path.split('/').length - 1;
      const relDepth = Math.max(0, eDepth - baseDepth);
      if (relDepth < minDepth || relDepth > maxDepth) return false;
      return preds.every((fn) => fn(e));
    });

    const formatPath = (absPath) => {
      if (root === '.' || root === './') {
        if (absPath === rootAbs) return '.';
        const prefix = rootAbs === '/' ? '/' : rootAbs + '/';
        return './' + absPath.slice(prefix.length);
      }
      return absPath;
    };

    if (execCmd) {
      const out = [];
      if (execPlus) {
        const expanded = execCmd.flatMap((tok) => (tok === '{}' ? matched.map((e) => formatPath(e.path)) : [tok]));
        if (expanded[0] === 'chmod' && expanded.length >= 3) {
          for (const p of expanded.slice(2)) vfs.chmod(p, expanded[1], false);
        }
        out.push(expanded.join(' '));
      } else {
        for (const e of matched) {
          const fp = formatPath(e.path);
          const expanded = execCmd.map((tok) => tok.replaceAll('{}', fp));
          if (expanded[0] === 'chmod' && expanded.length >= 3) {
            vfs.chmod(expanded[2], expanded[1], false);
          } else if (expanded[0] === 'rm' && expanded.length >= 2) {
            vfs.remove(expanded[expanded.length - 1], false, true);
          }
          out.push(expanded.join(' '));
        }
      }
      return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: '', exitCode: 0 };
    }

    const useNull = args.includes('-print0');
    const paths = matched.map((e) => formatPath(e.path));
    return {
      stdout: paths.length ? paths.join(useNull ? '\0' : '\n') + (useNull ? '' : '\n') : '',
      stderr: '',
      exitCode: 0,
    };
  },

  sed(cmd, vfs, stdin) {
    const args = cmd.args || [];
    let inPlace = false;
    let quiet = false;
    let expr = null;
    const files = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-i' || a.startsWith('-i.')) inPlace = true;
      else if (a === '-n') quiet = true;
      else if (a === '-E' || a === '-r') continue;
      else if (a === '-e' && i + 1 < args.length) expr = args[++i];
      else if (expr === null) expr = a;
      else files.push(a);
    }
    if (!expr) return { stdout: '', stderr: 'sed: missing script\n', exitCode: 1 };
    const { chunks, errs } = readInputs(files, stdin, vfs, 'sed');

    // Parse s/pat/repl/flags or /pat/d or N,Mp
    const subMatch = expr.match(/^s(.)(.*?)\1(.*?)\1([gi]*)$/);
    const delMatch = expr.match(/^\/(.+)\/d$/);
    const rangePrintMatch = expr.match(/^(\d+),(\d+)p$/);

    const transform = (content) => {
      const lines = splitLines(content);
      const out = [];
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        if (subMatch) {
          const [, , pat, repl, fl] = subMatch;
          const rx = new RegExp(pat, fl.includes('g') ? (fl.includes('i') ? 'gi' : 'g') : (fl.includes('i') ? 'i' : ''));
          const next = line.replace(rx, repl);
          if (!quiet || next !== line) out.push(next);
        } else if (delMatch) {
          const rx = new RegExp(delMatch[1]);
          if (!rx.test(line)) out.push(line);
        } else if (rangePrintMatch) {
          const lo = parseInt(rangePrintMatch[1], 10);
          const hi = parseInt(rangePrintMatch[2], 10);
          if (idx + 1 >= lo && idx + 1 <= hi) out.push(line);
          else if (!quiet) out.push(line);
        } else {
          out.push(line);
        }
      }
      return out.length ? out.join('\n') + '\n' : '';
    };

    if (inPlace && files.length) {
      for (const f of files) {
        const res = vfs.readFile(f);
        if (!res.error) vfs.writeFile(f, transform(res.content), false);
      }
      return { stdout: '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
    }
    const stdout = chunks.map((c) => transform(c.content)).join('');
    return { stdout, stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  awk(cmd, vfs, stdin) {
    const args = cmd.args || [];
    let delim = null;
    let prog = null;
    const files = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-F' && i + 1 < args.length) delim = args[++i];
      else if (a.startsWith('-F') && a.length > 2) delim = a.slice(2);
      else if (prog === null) prog = a;
      else files.push(a);
    }
    if (!prog) return { stdout: '', stderr: 'awk: missing program\n', exitCode: 1 };
    const { chunks, errs } = readInputs(files, stdin, vfs, 'awk');
    const lines = splitLines(chunks.map((c) => c.content).join(''));
    const out = [];

    // Support common practical patterns:
    // 1. '{print $1}' / '{print $1, $3}' / '{print $NF}'
    // 2. '/regex/ {print $1}'
    // 3. '{sum += $3} END {print sum}'
    // 4. '$3 > 100 {print $1}'
    const sumMatch = prog.match(/\{?\s*(\w+)\s*\+=\s*\$(\d+)\s*\}?\s*END\s*\{\s*print\s+\1\s*\}/);
    const patPrint = prog.match(/^\s*(?:\/([^/]+)\/\s*)?(?:\$(\d+)\s*([><=!]+)\s*["']?([^"'\s}]+)["']?\s*)?\{\s*print\s+([^}]+)\}\s*$/);

    const splitFields = (line) => (delim ? line.split(delim) : line.trim().split(/\s+/));

    if (sumMatch) {
      const fieldIdx = parseInt(sumMatch[2], 10) - 1;
      let sum = 0;
      for (const line of lines) {
        const cols = splitFields(line);
        sum += parseFloat(cols[fieldIdx] ?? '0') || 0;
      }
      return { stdout: `${sum}\n`, stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: 0 };
    }

    if (patPrint) {
      const [, rxStr, cmpIdxStr, cmpOp, cmpVal, printExpr] = patPrint;
      const rx = rxStr ? new RegExp(rxStr) : null;
      const parts = printExpr.split(',').map((s) => s.trim());
      for (const line of lines) {
        if (rx && !rx.test(line)) continue;
        const cols = splitFields(line);
        if (cmpIdxStr) {
          const lhs = cols[parseInt(cmpIdxStr, 10) - 1] ?? '';
          const ln = parseFloat(lhs), rn = parseFloat(cmpVal);
          const ok = cmpOp === '>' ? ln > rn : cmpOp === '>=' ? ln >= rn : cmpOp === '<' ? ln < rn : cmpOp === '<=' ? ln <= rn : cmpOp === '==' ? lhs === cmpVal : cmpOp === '!=' ? lhs !== cmpVal : false;
          if (!ok) continue;
        }
        const rendered = parts.map((p) => {
          if (p === '$0') return line;
          if (p === '$NF') return cols[cols.length - 1] ?? '';
          const m = p.match(/^\$(\d+)$/);
          if (m) return cols[parseInt(m[1], 10) - 1] ?? '';
          if (/^["'].*["']$/.test(p)) return p.slice(1, -1);
          return p;
        }).join(' ');
        out.push(rendered);
      }
    } else {
      out.push(...lines);
    }

    return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  xargs(cmd, vfs, stdin) {
    const args = cmd.args || [];
    let nullDelim = false;
    let replaceToken = null;
    let subArgs = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-0' || a === '--null') nullDelim = true;
      else if (a === '-I' && i + 1 < args.length) replaceToken = args[++i];
      else if (a === '-r' || a === '--no-run-if-empty') continue;
      else subArgs.push(a);
    }
    const items = nullDelim
      ? stdin.split('\0').filter(Boolean)
      : stdin.trim() ? stdin.trim().split(/\s+/) : [];
    if (items.length === 0) return { stdout: '', stderr: '', exitCode: 0 };
    if (subArgs.length === 0) {
      return { stdout: items.join(' ') + '\n', stderr: '', exitCode: 0 };
    }
    const subCmdName = subArgs[0];
    if (replaceToken) {
      const out = [];
      for (const item of items) {
        out.push(subArgs.map((s) => s.replaceAll(replaceToken, item)).join(' '));
      }
      return { stdout: out.join('\n') + '\n', stderr: '', exitCode: 0 };
    }
    // Common real simulations: xargs wc -l, xargs grep ..., xargs rm ...
    if (subCmdName === 'wc' && subArgs.includes('-l')) {
      let total = 0;
      const lines = [];
      for (const item of items) {
        const res = vfs.readFile(item);
        if (!res.error) {
          const n = (res.content.match(/\n/g) || []).length;
          total += n;
          lines.push(`${n} ${item}`);
        }
      }
      if (items.length > 1) lines.push(`${total} total`);
      return { stdout: lines.join('\n') + '\n', stderr: '', exitCode: 0 };
    }
    if (subCmdName === 'grep') {
      const fakeCmd = { name: 'grep', args: [...subArgs.slice(1), ...items], flags: [], positional: [] };
      return textCommands.grep(fakeCmd, vfs, '');
    }
    if (subCmdName === 'rm') {
      for (const item of items) vfs.remove(item, false, true);
      return { stdout: '', stderr: '', exitCode: 0 };
    }
    return { stdout: `${subArgs.join(' ')} ${items.join(' ')}\n`, stderr: '', exitCode: 0 };
  },

  tee(cmd, vfs, stdin) {
    const { boolFlags, positionals } = parseArgsWithValues(cmd);
    const append = boolFlags.has('a') || boolFlags.has('append');
    const errs = [];
    for (const f of positionals) {
      const res = vfs.writeFile(f, stdin, append);
      if (res.error) errs.push(`tee: ${res.error}`);
    }
    return { stdout: stdin, stderr: errs.length ? errs.join('\n') + '\n' : '', exitCode: errs.length ? 1 : 0 };
  },

  diff(cmd, vfs) {
    const { positionals } = parseArgsWithValues(cmd);
    if (positionals.length < 2) return { stdout: '', stderr: 'diff: missing operand\n', exitCode: 2 };
    const a = vfs.readFile(positionals[0]);
    const b = vfs.readFile(positionals[1]);
    if (a.error || b.error) return { stdout: '', stderr: (a.error || b.error) + '\n', exitCode: 2 };
    const la = splitLines(a.content);
    const lb = splitLines(b.content);
    const out = [];
    const max = Math.max(la.length, lb.length);
    for (let i = 0; i < max; i++) {
      if (la[i] !== lb[i]) {
        if (la[i] !== undefined) out.push(`- ${la[i]}`);
        if (lb[i] !== undefined) out.push(`+ ${lb[i]}`);
      }
    }
    return { stdout: out.length ? out.join('\n') + '\n' : '', stderr: '', exitCode: out.length ? 1 : 0 };
  },
};
