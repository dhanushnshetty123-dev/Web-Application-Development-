/**
 * POSIX / Bash-subset tokenizer and AST parser.
 * Pure JS, zero host execution. Produces structured tokens, pipelines,
 * command sequences (&&, ||, ;), redirections, env assignments, and flags.
 */

export function tokenize(input) {
  const tokens = [];
  let i = 0;
  const len = input.length;

  const isSpace = (ch) => ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
  const isOpStart = (ch) => ch === '|' || ch === '&' || ch === ';' || ch === '>' || ch === '<' || ch === '(' || ch === ')';

  while (i < len) {
    // Skip whitespace
    while (i < len && isSpace(input[i])) i++;
    if (i >= len) break;

    // Comment
    if (input[i] === '#') {
      const start = i;
      while (i < len && input[i] !== '\n') i++;
      tokens.push({ type: 'comment', value: input.slice(start, i), raw: input.slice(start, i), start, end: i });
      continue;
    }

    // Operators (check 2-char and 3-char first)
    const two = input.slice(i, i + 2);
    const three = input.slice(i, i + 3);
    if (three === '<<<') {
      tokens.push({ type: 'op', value: '<<<', raw: '<<<', start: i, end: i + 3 });
      i += 3;
      continue;
    }
    if (two === '&&' || two === '||' || two === '>>' || two === '<<' || two === '2>' || two === '&>' || two === '|&') {
      if (input.slice(i, i + 4) === '2>&1') {
        tokens.push({ type: 'op', value: '2>&1', raw: '2>&1', start: i, end: i + 4 });
        i += 4;
        continue;
      }
      if (three === '2>>') {
        tokens.push({ type: 'op', value: '2>>', raw: '2>>', start: i, end: i + 3 });
        i += 3;
        continue;
      }
      tokens.push({ type: 'op', value: two, raw: two, start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if (input.slice(i, i + 4) === '1>&2') {
      tokens.push({ type: 'op', value: '1>&2', raw: '1>&2', start: i, end: i + 4 });
      i += 4;
      continue;
    }
    if (isOpStart(input[i])) {
      tokens.push({ type: 'op', value: input[i], raw: input[i], start: i, end: i + 1 });
      i++;
      continue;
    }

    // Word (may combine unquoted, single-quoted, double-quoted, escapes, $(...), backticks)
    const start = i;
    let value = '';
    let quoted = null; // null | 'single' | 'double' | 'mixed'
    let hasSingle = false;
    let hasDouble = false;
    let hasExpansion = false;
    let hasBacktick = false;
    let hasCmdSub = false;
    let unterminated = false;

    while (i < len && !isSpace(input[i]) && !isOpStart(input[i])) {
      // Handle leading fd like 2> or 2>> or 2>&1 attached to no space
      if (input.slice(i, i + 4) === '2>&1' && value === '') {
        break;
      }
      const ch = input[i];
      if (ch === '\\' && i + 1 < len) {
        value += input[i + 1];
        i += 2;
        continue;
      }
      if (ch === "'") {
        hasSingle = true;
        i++;
        let closed = false;
        while (i < len) {
          if (input[i] === "'") {
            closed = true;
            i++;
            break;
          }
          value += input[i++];
        }
        if (!closed) unterminated = true;
        continue;
      }
      if (ch === '"') {
        hasDouble = true;
        i++;
        let closed = false;
        while (i < len) {
          if (input[i] === '\\' && i + 1 < len && (input[i + 1] === '"' || input[i + 1] === '\\' || input[i + 1] === '$' || input[i + 1] === '`')) {
            value += input[i + 1];
            i += 2;
            continue;
          }
          if (input[i] === '"') {
            closed = true;
            i++;
            break;
          }
          if (input[i] === '$' && input[i + 1] === '(') {
            hasExpansion = true;
            hasCmdSub = true;
            const sub = readBalancedParen(input, i + 1);
            value += '$' + sub.text;
            i = sub.end;
            continue;
          }
          if (input[i] === '$') {
            hasExpansion = true;
          }
          if (input[i] === '`') {
            hasBacktick = true;
            hasExpansion = true;
            const bt = readBacktick(input, i);
            value += bt.text;
            i = bt.end;
            continue;
          }
          value += input[i++];
        }
        if (!closed) unterminated = true;
        continue;
      }
      if (ch === '$' && input[i + 1] === '(') {
        hasExpansion = true;
        hasCmdSub = true;
        const sub = readBalancedParen(input, i + 1);
        value += '$' + sub.text;
        i = sub.end;
        continue;
      }
      if (ch === '`') {
        hasBacktick = true;
        hasExpansion = true;
        const bt = readBacktick(input, i);
        value += bt.text;
        i = bt.end;
        continue;
      }
      if (ch === '$') {
        hasExpansion = true;
      }
      value += ch;
      i++;
    }

    if (hasSingle && hasDouble) quoted = 'mixed';
    else if (hasSingle) quoted = 'single';
    else if (hasDouble) quoted = 'double';

    tokens.push({
      type: 'word',
      value,
      raw: input.slice(start, i),
      quoted,
      hasExpansion,
      hasCmdSub,
      hasBacktick,
      unterminated,
      start,
      end: i,
    });
  }

  return tokens;
}

function readBalancedParen(input, startIdx) {
  let depth = 0;
  let i = startIdx;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '\\' && i + 1 < input.length) {
      i += 2;
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < input.length && input[i] !== "'") i++;
      i++;
      continue;
    }
    if (ch === '"') {
      i++;
      while (i < input.length) {
        if (input[i] === '\\') { i += 2; continue; }
        if (input[i] === '"') { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) {
        return { text: input.slice(startIdx, i + 1), end: i + 1 };
      }
    }
    i++;
  }
  return { text: input.slice(startIdx), end: input.length };
}

function readBacktick(input, startIdx) {
  let i = startIdx + 1;
  while (i < input.length) {
    if (input[i] === '\\' && i + 1 < input.length) {
      i += 2;
      continue;
    }
    if (input[i] === '`') {
      return { text: input.slice(startIdx, i + 1), end: i + 1 };
    }
    i++;
  }
  return { text: input.slice(startIdx), end: input.length };
}

const REDIR_OPS = new Set(['>', '>>', '<', '2>', '2>>', '&>', '<<<', '<<', '2>&1', '1>&2']);

export function parseCommand(input) {
  const trimmed = (input ?? '').trim();
  const tokens = tokenize(trimmed);
  const errors = [];

  for (const t of tokens) {
    if (t.unterminated) {
      errors.push(`Unterminated quote near "${t.raw}"`);
    }
  }

  // Strip comments
  const activeTokens = tokens.filter((t) => t.type !== 'comment');

  // Split into sequences connected by &&, ||, ;
  const sequences = [];
  let curSeq = { operator: null, pipeline: [] };
  let curPipeTokens = [];

  const flushPipeline = () => {
    if (curPipeTokens.length > 0) {
      curSeq.pipeline.push(parseSimpleCommand(curPipeTokens));
      curPipeTokens = [];
    }
  };

  for (let idx = 0; idx < activeTokens.length; idx++) {
    const tok = activeTokens[idx];
    if (tok.type === 'op' && (tok.value === '&&' || tok.value === '||' || tok.value === ';')) {
      flushPipeline();
      if (curSeq.pipeline.length > 0) {
        sequences.push(curSeq);
      }
      curSeq = { operator: tok.value, pipeline: [] };
      continue;
    }
    if (tok.type === 'op' && (tok.value === '|' || tok.value === '|&')) {
      flushPipeline();
      if (curSeq.pipeline.length === 0) {
        errors.push('Syntax error near unexpected token `|`');
      } else {
        curSeq.pipeline[curSeq.pipeline.length - 1].pipeStderr = tok.value === '|&';
      }
      continue;
    }
    curPipeTokens.push(tok);
  }
  flushPipeline();
  if (curSeq.pipeline.length > 0) {
    sequences.push(curSeq);
  }

  // Detect leading `sudo` wrapper
  const flatCommands = sequences.flatMap((s) => s.pipeline);

  return {
    raw: trimmed,
    tokens,
    sequences,
    commands: flatCommands,
    errors,
    hasPipe: flatCommands.length > 1 || sequences.some((s) => s.pipeline.length > 1),
  };
}

export function parseSimpleCommand(tokens) {
  const env = {};
  const redirects = [];
  const rawArgs = [];
  let name = null;
  let sudo = false;
  let sudoFlags = [];
  let afterDoubleDash = false;
  const flags = [];
  const positional = [];

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];

    // Redirections
    if (tok.type === 'op' && REDIR_OPS.has(tok.value)) {
      if (tok.value === '2>&1' || tok.value === '1>&2') {
        redirects.push({ op: tok.value, target: null, token: tok });
        i++;
        continue;
      }
      const next = tokens[i + 1];
      redirects.push({ op: tok.value, target: next ? next.value : null, token: tok, targetToken: next || null });
      i += next ? 2 : 1;
      continue;
    }

    // Handle leading env assignments: FOO=bar cmd ...
    if (name === null && tok.type === 'word' && !tok.quoted && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tok.value)) {
      const eq = tok.value.indexOf('=');
      env[tok.value.slice(0, eq)] = tok.value.slice(eq + 1);
      i++;
      continue;
    }

    if (name === null && tok.type === 'word') {
      if (tok.value === 'sudo' && !sudo) {
        sudo = true;
        i++;
        // Collect sudo flags like -u user, -E, -n
        while (i < tokens.length && tokens[i].type === 'word' && tokens[i].value.startsWith('-') && tokens[i].value !== '--') {
          sudoFlags.push(tokens[i].value);
          if (tokens[i].value === '-u' && i + 1 < tokens.length) {
            sudoFlags.push(tokens[i + 1].value);
            i += 2;
          } else {
            i++;
          }
        }
        continue;
      }
      name = tok.value;
      i++;
      continue;
    }

    if (tok.type === 'word') {
      rawArgs.push(tok);
      if (!afterDoubleDash && tok.value === '--') {
        afterDoubleDash = true;
        i++;
        continue;
      }
      if (!afterDoubleDash && tok.value.startsWith('--') && tok.value.length > 2) {
        const eq = tok.value.indexOf('=');
        if (eq !== -1) {
          flags.push({ type: 'long', raw: tok.value, name: tok.value.slice(2, eq), value: tok.value.slice(eq + 1) });
        } else {
          flags.push({ type: 'long', raw: tok.value, name: tok.value.slice(2), value: null });
        }
      } else if (!afterDoubleDash && tok.value.startsWith('-') && tok.value.length > 1 && !/^-\d+$/.test(tok.value)) {
        // Check find-style single-dash long flags (-name, -type, -size, -mtime, -maxdepth, -exec, -perm, -iname, -user)
        if (/^-(name|iname|type|size|mtime|atime|ctime|maxdepth|mindepth|exec|execdir|perm|user|group|empty|not|and|or|delete|print0|path|regex)$/.test(tok.value)) {
          flags.push({ type: 'pred', raw: tok.value, name: tok.value.slice(1), value: null });
        } else {
          const chars = tok.value.slice(1);
          for (let c = 0; c < chars.length; c++) {
            flags.push({ type: 'short', raw: `-${chars[c]}`, name: chars[c], value: null, combinedFrom: tok.value });
          }
        }
      } else {
        positional.push(tok.value);
      }
    }
    i++;
  }

  return {
    name: name || (sudo ? 'sudo' : ''),
    sudo,
    sudoFlags,
    env,
    tokens,
    rawArgs,
    args: rawArgs.map((t) => t.value),
    flags,
    positional,
    redirects,
    pipeStderr: false,
  };
}

/**
 * Helper to expand flags into canonical short-flag set, preserving order-insensitive checks.
 */
export function getFlagSet(cmd) {
  const set = new Set();
  for (const f of cmd.flags) {
    set.add(f.name);
  }
  return set;
}

/**
 * Extract arguments while consuming value-taking flags properly for a given spec.
 * Example: parseArgsWithValues(cmd, new Set(['d', 'f', 'n', 'maxdepth']))
 */
export function parseArgsWithValues(cmd, valueFlags = new Set(), longValueFlags = new Set()) {
  const flags = new Map();
  const boolFlags = new Set();
  const positionals = [];
  let afterDoubleDash = false;

  const args = cmd.args || [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!afterDoubleDash && arg === '--') {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && arg.startsWith('--') && arg.length > 2) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags.set(arg.slice(2, eq), arg.slice(eq + 1));
      } else {
        const key = arg.slice(2);
        if (longValueFlags.has(key) && i + 1 < args.length) {
          flags.set(key, args[++i]);
        } else {
          boolFlags.add(key);
        }
      }
      continue;
    }
    if (!afterDoubleDash && arg.startsWith('-') && arg.length > 1) {
      const body = arg.slice(1);
      // Support compact value like -n20 or -d: or -d','
      if (valueFlags.has(body[0])) {
        if (body.length > 1) {
          flags.set(body[0], body.slice(1));
        } else if (i + 1 < args.length) {
          flags.set(body[0], args[++i]);
        } else {
          boolFlags.add(body[0]);
        }
        continue;
      }
      if (/^\d+$/.test(body)) {
        // e.g. head -5
        flags.set('_numeric', body);
        continue;
      }
      for (let j = 0; j < body.length; j++) {
        const ch = body[j];
        if (valueFlags.has(ch)) {
          if (j + 1 < body.length) {
            flags.set(ch, body.slice(j + 1));
          } else if (i + 1 < args.length) {
            flags.set(ch, args[++i]);
          } else {
            boolFlags.add(ch);
          }
          break;
        }
        boolFlags.add(ch);
      }
      continue;
    }
    positionals.push(arg);
  }

  return { flags, boolFlags, positionals };
}
