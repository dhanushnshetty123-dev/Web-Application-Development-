import test from 'node:test';
import assert from 'node:assert/strict';
import { VirtualFS, formatMode, parseSymbolicMode } from '../src/engine/vfs.js';
import { DEFAULT_FIXTURE } from '../src/data/fixtures.js';

test('VirtualFS creates nested dirs with -p and tracks writes without mutating clone', () => {
  const vfs = new VirtualFS(DEFAULT_FIXTURE);
  const snapshot = vfs.clone();

  assert.ok(vfs.mkdir('a/b/c', false).error);
  assert.ok(vfs.mkdir('a/b/c', true).ok);
  assert.equal(vfs.isDir('/home/dev/project/a/b/c'), true);
  assert.equal(snapshot.isDir('/home/dev/project/a/b/c'), false);
});

test('VirtualFS handles cp, mv, touch, and rm cleanly', () => {
  const vfs = new VirtualFS(DEFAULT_FIXTURE);
  assert.ok(vfs.touch('temp.txt').ok);
  assert.ok(vfs.copy('temp.txt', 'temp2.txt').ok);
  assert.equal(vfs.exists('temp2.txt'), true);
  assert.ok(vfs.move('temp2.txt', 'renamed.txt').ok);
  assert.equal(vfs.exists('temp2.txt'), false);
  assert.equal(vfs.exists('renamed.txt'), true);
  assert.ok(vfs.remove('temp.txt').ok);
  assert.equal(vfs.exists('temp.txt'), false);
});

test('VirtualFS resolves symlinks and relative navigation', () => {
  const vfs = new VirtualFS(DEFAULT_FIXTURE);
  assert.equal(vfs.resolveFollow('current'), '/home/dev/project/releases/v2.4.1');
  assert.equal(vfs.resolve('../.bashrc'), '/home/dev/.bashrc');
});

test('VirtualFS supports symbolic and octal chmod and chown', () => {
  const vfs = new VirtualFS(DEFAULT_FIXTURE);
  assert.ok(vfs.chmod('deploy.sh', 'u+x').ok);
  assert.equal(vfs.stat('deploy.sh').mode & 0o777, 0o744);
  assert.ok(vfs.chmod('~/.ssh/id_ed25519', '600').ok);
  assert.equal(formatMode(vfs.stat('~/.ssh/id_ed25519').mode, 'file'), '-rw-------');
  assert.equal(parseSymbolicMode('go-rwx', 0o644), 0o600);

  assert.ok(vfs.chown('/srv/www/index.html', 'www-data:www-data').ok);
  const st = vfs.stat('/srv/www/index.html');
  assert.equal(st.owner, 'www-data');
  assert.equal(st.group, 'www-data');
});

test('VirtualFS expandGlob matches filenames safely', () => {
  const vfs = new VirtualFS(DEFAULT_FIXTURE);
  const matches = vfs.expandGlob('logs/*.log');
  assert.deepEqual(matches.sort(), ['logs/access.log', 'logs/app.log', 'logs/empty.log', 'logs/old.log']);
});
