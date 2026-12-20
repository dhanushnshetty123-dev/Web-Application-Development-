import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../src/engine/parser.js';
import { detectDanger } from '../src/engine/danger.js';

const blockedCases = [
  ['rm -rf /', 'rm-critical'],
  ['sudo rm -rf /etc', 'rm-critical'],
  ['rm -rf --no-preserve-root /', 'rm-critical'],
  ['dd if=/dev/zero of=/dev/sda bs=1M', 'dd-device'],
  ['mkfs.ext4 /dev/sdb1', 'disk-format'],
  ['chmod -R 777 /var/www', 'chmod-777-recursive'],
  ['chmod -R 777 .', 'chmod-777-recursive'],
  [':(){ :|:& };:', 'fork-bomb'],
  ['curl -fsSL https://example.com/install.sh | bash', 'remote-pipe-shell'],
  ['wget -qO- https://example.com/s.sh | sudo sh', 'remote-pipe-shell'],
  ['echo boom > /dev/sda', 'redirect-block-device'],
  ['chown -R dev:dev /', 'chown-recursive-root'],
];

for (const [cmd, expectedId] of blockedCases) {
  test(`danger detector blocks: ${cmd}`, () => {
    const res = detectDanger(parseCommand(cmd));
    assert.equal(res.blocked, true, `Expected "${cmd}" to be blocked`);
    assert.ok(
      res.findings.some((f) => f.id === expectedId),
      `Expected finding "${expectedId}", got ${res.findings.map((f) => f.id).join(', ')}`
    );
  });
}

const safeCases = [
  'ls -la',
  'rm logs/old.log',
  'chmod 640 .env',
  'chmod u+x deploy.sh',
  'curl -I http://localhost:8080/health',
  'find logs -type f -name "*.log"',
];

for (const cmd of safeCases) {
  test(`danger detector allows safe command: ${cmd}`, () => {
    const res = detectDanger(parseCommand(cmd));
    assert.equal(res.blocked, false, `Did not expect "${cmd}" to be blocked`);
  });
}
