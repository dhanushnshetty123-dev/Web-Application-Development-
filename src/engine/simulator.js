/**
 * Deterministic AST simulator: executes parsed pipelines and command sequences
 * strictly against an in-memory VirtualFS. NEVER touches the host OS.
 */

import { commandRegistry } from './commands/index.js';

export function simulateAST(ast, vfs, opts = {}) {
  const mutate = opts.mutate ?? true;
  const targetVfs = mutate ? vfs : vfs.clone();

  if (!ast || ast.errors?.length) {
    return {
      stdout: '',
      stderr: (ast?.errors || ['Parse error']).join('\n') + '\n',
      exitCode: 2,
      vfs: targetVfs,
      executed: [],
    };
  }

  if (!ast.sequences || ast.sequences.length === 0) {
    return { stdout: '', stderr: '', exitCode: 0, vfs: targetVfs, executed: [] };
  }

  let totalStdout = '';
  let totalStderr = '';
  let lastExit = 0;
  const executed = [];

  for (const seq of ast.sequences) {
    if (seq.operator === '&&' && lastExit !== 0) continue;
    if (seq.operator === '||' && lastExit === 0) continue;

    let pipeInput = '';
    for (let i = 0; i < seq.pipeline.length; i++) {
      const cmd = seq.pipeline[i];
      const isLastInPipe = i === seq.pipeline.length - 1;

      // Apply input redirection (< or <<<)
      let stdin = pipeInput;
      let stdoutRedirect = null;
      let stderrRedirect = null;
      let mergeStderrToStdout = false;
      let redirError = null;

      for (const r of cmd.redirects || []) {
        if (r.op === '<') {
          if (!r.target) { redirError = 'syntax error near unexpected token `newline`'; break; }
          const rd = targetVfs.readFile(r.target);
          if (rd.error) { redirError = rd.error; break; }
          stdin = rd.content;
        } else if (r.op === '<<<') {
          stdin = (r.target ?? '') + '\n';
        } else if (r.op === '>' || r.op === '>>') {
          stdoutRedirect = { target: r.target, append: r.op === '>>' };
        } else if (r.op === '2>' || r.op === '2>>') {
          stderrRedirect = { target: r.target, append: r.op === '2>>' };
        } else if (r.op === '&>') {
          stdoutRedirect = { target: r.target, append: false };
          mergeStderrToStdout = true;
        } else if (r.op === '2>&1') {
          mergeStderrToStdout = true;
        }
      }

      if (redirError) {
        totalStderr += redirError + '\n';
        lastExit = 1;
        break;
      }

      const handler = commandRegistry[cmd.name];
      if (!handler) {
        totalStderr += `${cmd.name}: command not found (not yet simulated in this lab)\n`;
        lastExit = 127;
        executed.push({ name: cmd.name, exitCode: 127, known: false });
        pipeInput = '';
        continue;
      }

      const expandedCmd = {
        ...cmd,
        positional: cmd.positional.map((p) => expandVar(p, targetVfs, cmd.env)),
        args: cmd.args.map((a) => expandVar(a, targetVfs, cmd.env)),
      };

      const res = handler(expandedCmd, targetVfs, stdin);
      let stdout = res.stdout ?? '';
      let stderr = res.stderr ?? '';
      lastExit = res.exitCode ?? 0;
      executed.push({ name: cmd.name, exitCode: lastExit, known: true });

      if (mergeStderrToStdout) {
        stdout += stderr;
        stderr = '';
      }

      if (stdoutRedirect) {
        if (stdoutRedirect.target === '/dev/null') {
          stdout = '';
        } else {
          const wr = targetVfs.writeFile(stdoutRedirect.target, stdout, stdoutRedirect.append);
          if (wr.error) { stderr += wr.error + '\n'; lastExit = 1; }
          stdout = '';
        }
      }

      if (stderrRedirect) {
        if (stderrRedirect.target === '/dev/null') {
          stderr = '';
        } else {
          const wr = targetVfs.writeFile(stderrRedirect.target, stderr, stderrRedirect.append);
          if (wr.error) { stderr += wr.error + '\n'; lastExit = 1; }
          stderr = '';
        }
      }

      if (cmd.pipeStderr && !isLastInPipe) {
        pipeInput = stdout + stderr;
      } else {
        totalStderr += stderr;
        pipeInput = stdout;
      }

      if (isLastInPipe) {
        totalStdout += pipeInput;
      }
    }
  }

  targetVfs.history.push(ast.raw);
  return {
    stdout: totalStdout,
    stderr: totalStderr,
    exitCode: lastExit,
    vfs: targetVfs,
    executed,
  };
}

function expandVar(text, vfs, localEnv = {}) {
  if (typeof text !== 'string') return text;
  // Don't expand inside awk $1/$2 style fields
  if (/^\$[0-9]+$/.test(text) || /\{.*\$[0-9NF]/.test(text)) return text;
  return text.replace(/\$([A-Za-z_][A-Za-z0-9_]*)|\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (match, a, b) => {
    const key = a || b;
    if (localEnv && Object.prototype.hasOwnProperty.call(localEnv, key)) return localEnv[key];
    if (Object.prototype.hasOwnProperty.call(vfs.env, key)) return vfs.env[key];
    return match;
  });
}
