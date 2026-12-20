import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, parseCommand, getFlagSet, parseArgsWithValues } from '../src/engine/parser.js';

test('tokenize handles single/double quotes and spaces inside paths', () => {
  const toks = tokenize('cat "src/notes with spaces.txt" \'a|b\'');
  assert.equal(toks.length, 3);
  assert.equal(toks[0].value, 'cat');
  assert.equal(toks[1].value, 'src/notes with spaces.txt');
  assert.equal(toks[1].quoted, 'double');
  assert.equal(toks[2].value, 'a|b');
  assert.equal(toks[2].quoted, 'single');
});

test('tokenize flags unterminated quotes', () => {
  const ast = parseCommand('echo "unclosed string');
  assert.equal(ast.errors.length, 1);
  assert.match(ast.errors[0], /Unterminated quote/i);
});

test('parseCommand splits pipelines and logical operators', () => {
  const ast = parseCommand("awk '{print $1}' access.log | sort | uniq -c | sort -rn && echo done");
  assert.equal(ast.errors.length, 0);
  assert.equal(ast.sequences.length, 2);
  assert.equal(ast.sequences[0].pipeline.length, 4);
  assert.equal(ast.sequences[1].operator, '&&');
  assert.equal(ast.sequences[1].pipeline[0].name, 'echo');
});

test('parseCommand expands combined short flags regardless of order', () => {
  const a = parseCommand('ls -la');
  const b = parseCommand('ls -al');
  assert.deepEqual([...getFlagSet(a.commands[0])].sort(), ['a', 'l']);
  assert.deepEqual([...getFlagSet(b.commands[0])].sort(), ['a', 'l']);
});

test('parseCommand captures redirections and sudo wrapper', () => {
  const ast = parseCommand('sudo grep -in error app.log > out.txt 2>&1');
  const cmd = ast.commands[0];
  assert.equal(cmd.sudo, true);
  assert.equal(cmd.name, 'grep');
  assert.equal(cmd.redirects.length, 2);
  assert.equal(cmd.redirects[0].op, '>');
  assert.equal(cmd.redirects[0].target, 'out.txt');
  assert.equal(cmd.redirects[1].op, '2>&1');
});

test('parseArgsWithValues handles compact and separated value flags', () => {
  const ast = parseCommand('cut -d: -f1,4 data/users.csv');
  const parsed = parseArgsWithValues(ast.commands[0], new Set(['d', 'f']));
  assert.equal(parsed.flags.get('d'), ':');
  assert.equal(parsed.flags.get('f'), '1,4');
  assert.deepEqual(parsed.positionals, ['data/users.csv']);
});
