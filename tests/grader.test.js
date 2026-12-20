import test from 'node:test';
import assert from 'node:assert/strict';
import { VirtualFS } from '../src/engine/vfs.js';
import { gradeAttempt } from '../src/engine/grader.js';
import { CoachSession } from '../src/engine/engine.js';
import { DEFAULT_FIXTURE } from '../src/data/fixtures.js';
import { TASKS } from '../src/data/tasks.js';

const getTask = (id) => TASKS.find((t) => t.id === id);

test('semantic grader accepts equivalent flag orders and quotes', () => {
  const t = getTask('nav-01');
  for (const variant of ['ls -la', 'ls -al', 'ls -l -a', 'ls -lhA']) {
    const res = gradeAttempt(variant, t, new VirtualFS(DEFAULT_FIXTURE));
    assert.equal(res.verdict, 'Correct', `Expected "${variant}" to be Correct`);
  }
});

test('semantic grader returns Partially Correct for incomplete answers', () => {
  const t = getTask('pipe-01');
  const missingI = gradeAttempt('grep -n error logs/app.log', t, new VirtualFS(DEFAULT_FIXTURE));
  assert.equal(missingI.verdict, 'Partially Correct');
  const missingN = gradeAttempt('grep -i error logs/app.log', t, new VirtualFS(DEFAULT_FIXTURE));
  assert.equal(missingN.verdict, 'Partially Correct');
  const full = gradeAttempt('grep -ni "error" logs/app.log', t, new VirtualFS(DEFAULT_FIXTURE));
  assert.equal(full.verdict, 'Correct');
});

test('semantic grader accepts equivalent pipelines for log analysis', () => {
  const t = getTask('pipe-03');
  const a = gradeAttempt("awk '{print $1}' logs/access.log | sort | uniq -c | sort -rn", t, new VirtualFS(DEFAULT_FIXTURE));
  const b = gradeAttempt("cut -d' ' -f1 logs/access.log | sort | uniq -c | sort -nr", t, new VirtualFS(DEFAULT_FIXTURE));
  assert.equal(a.verdict, 'Correct');
  assert.equal(b.verdict, 'Correct');

  const noSort = gradeAttempt("awk '{print $1}' logs/access.log | uniq -c", t, new VirtualFS(DEFAULT_FIXTURE));
  assert.equal(noSort.verdict, 'Partially Correct');
});

test('semantic grader blocks dangerous commands and includes safer alternatives', () => {
  const t = getTask('perm-05');
  const res = gradeAttempt('chmod -R 777 .', t, new VirtualFS(DEFAULT_FIXTURE));
  assert.equal(res.verdict, 'Blocked');
  assert.ok(res.saferAlternatives.length > 0);
  // Ensure VFS was NOT modified
  assert.equal(res.vfs.stat('/home/dev/project/.env').mode & 0o777, 0o640);
});

test('semantic grader detects Fish shell dialect differences', () => {
  const res = gradeAttempt('export APP_ENV=$(hostname) && echo $APP_ENV 2>&1', null, new VirtualFS(DEFAULT_FIXTURE));
  const topics = res.fishNotes.map((n) => n.topic);
  assert.ok(topics.some((t) => t.includes('$(...)')));
  assert.ok(topics.some((t) => t.includes('Variable assignment')));
  assert.ok(topics.some((t) => t.includes('Boolean chaining')));
});

test('all 24 starter tasks pass with their reference solutions', () => {
  assert.ok(TASKS.length >= 20, `Expected >= 20 tasks, got ${TASKS.length}`);
  for (const task of TASKS) {
    const vfs = new VirtualFS(DEFAULT_FIXTURE);
    const res = gradeAttempt(task.solution, task, vfs);
    assert.equal(
      res.verdict,
      'Correct',
      `Reference solution failed for ${task.id} ("${task.solution}"): ${res.verdict} - ${res.summary}`
    );
  }
});

test('CoachSession supports hints, solution reveal, adaptive difficulty, and reset', () => {
  const session = new CoachSession(TASKS, DEFAULT_FIXTURE, { initialTaskId: 'nav-01' });
  const h1 = session.getHint();
  assert.equal(h1.index, 1);
  assert.ok(session.revealSolution().solution);

  const r1 = session.submit('ls -la');
  assert.equal(r1.verdict, 'Correct');
  assert.equal(session.completed.has('nav-01'), true);

  session.selectTask('nav-02');
  session.submit('mkdir -p build/linux/arm64');
  assert.equal(session.getStats().difficulty, 'intermediate');

  session.retryTask();
  assert.equal(session.vfs.isDir('/home/dev/project/build/linux/arm64'), false);
});
