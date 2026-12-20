/**
 * Semantic Command Grader.
 * Evaluates user input using:
 *   1. Danger Guardrail (returns Verdict: Blocked before any simulation)
 *   2. AST / flag / pipeline semantic matching
 *   3. Simulated stdout / stderr / exit-code / VFS-state assertions
 * Returns structured feedback: verdict, score, breakdown, output,
 * edgeCases, saferAlternatives, fishNotes, and remediation hint.
 */

import { parseCommand } from './parser.js';
import { detectDanger } from './danger.js';
import { simulateAST } from './simulator.js';
import { explainBreakdown, detectFishDifferences } from './breakdown.js';

export function gradeAttempt(rawInput, task, vfs, opts = {}) {
  const input = (rawInput ?? '').trim();
  const ast = parseCommand(input);
  const danger = detectDanger(ast);
  const breakdown = explainBreakdown(ast);
  const fishNotes = detectFishDifferences(input, task?.fishNotes || []);

  if (!input) {
    return {
      verdict: 'Incorrect',
      score: 0,
      summary: 'Enter a command to evaluate.',
      stdout: '',
      stderr: '',
      exitCode: null,
      breakdown: [],
      edgeCases: [],
      saferAlternatives: [],
      fishNotes: task?.fishNotes || [],
      danger,
      ast,
      vfs,
    };
  }

  // 1. Danger Guardrail — never simulate destructive commands
  if (danger.blocked) {
    return {
      verdict: 'Blocked',
      score: 0,
      summary: danger.findings.map((f) => f.title).join('; '),
      stdout: '',
      stderr: danger.findings.map((f) => `[BLOCKED:${f.severity.toUpperCase()}] ${f.title}\n  ${f.reason}`).join('\n\n') + '\n',
      exitCode: 126,
      breakdown,
      edgeCases: danger.findings.map((f) => f.reason),
      saferAlternatives: danger.findings.map((f) => f.saferAlternative),
      fishNotes,
      danger,
      ast,
      vfs,
      remediation: 'Review the safer alternative above and try a scoped, non-destructive command.',
    };
  }

  // 2. Parse errors
  if (ast.errors.length > 0) {
    return {
      verdict: 'Incorrect',
      score: 0,
      summary: `Shell syntax error: ${ast.errors[0]}`,
      stdout: '',
      stderr: ast.errors.join('\n') + '\n',
      exitCode: 2,
      breakdown,
      edgeCases: ['Unbalanced quotes or trailing pipe operators cause syntax errors before a command even runs.'],
      saferAlternatives: [],
      fishNotes,
      danger,
      ast,
      vfs,
    };
  }

  // 3. Simulate on a cloned VFS first so we can assert state changes cleanly
  const beforeVfs = vfs.clone();
  const sim = simulateAST(ast, vfs, { mutate: opts.mutate ?? true });

  // Free sandbox mode (no task attached)
  if (!task) {
    return {
      verdict: sim.exitCode === 0 ? 'Simulated' : 'Error',
      score: sim.exitCode === 0 ? 1 : 0,
      summary: sim.exitCode === 0 ? 'Executed safely in virtual environment.' : `Exited with status ${sim.exitCode}.`,
      stdout: sim.stdout,
      stderr: sim.stderr,
      exitCode: sim.exitCode,
      breakdown,
      edgeCases: [],
      saferAlternatives: [],
      fishNotes,
      danger,
      ast,
      vfs: sim.vfs,
    };
  }

  // 4. Semantic check via task evaluator
  const evalResult = task.evaluate({
    raw: input,
    ast,
    sim,
    beforeVfs,
    afterVfs: sim.vfs,
  });

  const verdict = evalResult.verdict || (evalResult.score >= 1 ? 'Correct' : evalResult.score >= 0.5 ? 'Partially Correct' : 'Incorrect');
  const edgeCases = [...(task.edgeCases || []), ...(evalResult.edgeCases || [])];
  const saferAlternatives = [...(task.saferAlternatives || []), ...(evalResult.saferAlternatives || [])];

  return {
    verdict,
    score: evalResult.score ?? (verdict === 'Correct' ? 1 : verdict === 'Partially Correct' ? 0.5 : 0),
    summary: evalResult.feedback,
    stdout: sim.stdout,
    stderr: sim.stderr,
    exitCode: sim.exitCode,
    breakdown,
    edgeCases,
    saferAlternatives,
    fishNotes,
    danger,
    ast,
    vfs: sim.vfs,
    remediation: verdict !== 'Correct' ? (evalResult.remediation || task.remediation || null) : null,
  };
}

/**
 * Convenience helpers for task definitions to perform semantic AST checks.
 */
export function hasCommand(ast, name) {
  return ast.commands.some((c) => c.name === name);
}

export function findCmd(ast, name) {
  return ast.commands.find((c) => c.name === name);
}

export function cmdHasFlag(cmd, flagName) {
  if (!cmd) return false;
  return cmd.flags.some((f) => f.name === flagName);
}

export function normalizeText(str) {
  return (str ?? '').trim().replace(/\s+/g, ' ');
}

export function stdoutLines(sim) {
  return (sim.stdout ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}
