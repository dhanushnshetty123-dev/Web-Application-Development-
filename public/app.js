import { CoachSession } from '/src/engine/engine.js';
import { DEFAULT_FIXTURE } from '/src/data/fixtures.js';
import { TASKS, TRACKS } from '/src/data/tasks.js';

const session = new CoachSession(TASKS, DEFAULT_FIXTURE, {
  track: 'all',
  difficulty: 'beginner',
  fishMode: false,
});

const cmdHistory = [];
let historyCursor = -1;

// DOM refs
const $ = (id) => document.getElementById(id);
const trackListEl = $('track-list');
const taskListEl = $('task-list');
const queueCountEl = $('queue-count');
const vfsTreeEl = $('vfs-tree');
const vfsCwdEl = $('vfs-cwd');
const statProgressEl = $('stat-progress');
const statDiffEl = $('stat-difficulty');
const statStreakEl = $('stat-streak');
const fishToggleBtn = $('fish-toggle');
const dialectLabelEl = $('dialect-label');
const fishStateBadgeEl = $('fish-state-badge');
const fishPanelEl = $('fish-panel');

const taskTrackEl = $('task-track');
const taskDiffEl = $('task-diff');
const taskStatusEl = $('task-status');
const taskIdEl = $('task-id');
const taskTitleEl = $('task-title');
const taskPromptEl = $('task-prompt');

const terminalOutEl = $('terminal-output');
const cmdFormEl = $('cmd-form');
const cmdInputEl = $('cmd-input');
const ps1El = $('ps1');

const verdictBodyEl = $('verdict-body');
const breakdownBodyEl = $('breakdown-body');
const edgeBodyEl = $('edge-body');
const fishBodyEl = $('fish-body');

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderInlineCode(str) {
  return escapeHtml(str).replace(/`([^`]+)`/g, '<code>$1</code>');
}

function formatPs1() {
  const cwd = session.vfs.cwd;
  const home = session.vfs.home;
  const shortCwd = cwd === home ? '~' : cwd.startsWith(home + '/') ? '~' + cwd.slice(home.length) : cwd;
  return `${session.vfs.user}@${session.vfs.hostname}:${shortCwd}$`;
}

function renderTracks() {
  trackListEl.innerHTML = '';
  for (const tr of TRACKS) {
    const count = TASKS.filter((t) => tr.id === 'all' || t.track === tr.id).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'track-btn' + (session.track === tr.id ? ' active' : '');
    btn.innerHTML = `<span>${escapeHtml(tr.label)}</span><span class="muted">${count}</span>`;
    btn.addEventListener('click', () => {
      session.setTrack(tr.id);
      appendSystem(`Switched to track: ${tr.label}`);
      renderAll();
      cmdInputEl.focus();
    });
    trackListEl.appendChild(btn);
  }
}

function renderTaskQueue() {
  const list = session.getFilteredTasks();
  queueCountEl.textContent = `${list.length}`;
  taskListEl.innerHTML = '';
  for (const t of list) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    const isDone = session.completed.has(t.id);
    const isSkipped = session.skipped.has(t.id);
    const isActive = session.currentTask?.id === t.id;
    btn.type = 'button';
    btn.className = `task-item${isActive ? ' active' : ''}${isDone ? ' done' : ''}${isSkipped ? ' skipped' : ''}`;
    const dot = isDone ? '✓' : isSkipped ? '↷' : '·';
    btn.innerHTML = `<span class="task-dot">${dot}</span><span class="task-item-title">${escapeHtml(t.title)}</span>`;
    btn.title = `${t.title} (${t.difficulty})`;
    btn.addEventListener('click', () => {
      session.selectTask(t.id);
      appendSystem(`Loaded [${t.id}] ${t.title}`);
      renderAll();
      cmdInputEl.focus();
    });
    li.appendChild(btn);
    taskListEl.appendChild(li);
  }
}

function renderActiveTask() {
  const t = session.currentTask;
  if (!t) return;
  const trackMeta = TRACKS.find((x) => x.id === t.track);
  taskTrackEl.textContent = trackMeta ? trackMeta.label : t.track;
  taskDiffEl.textContent = t.difficulty;
  taskIdEl.textContent = t.id;
  taskTitleEl.textContent = t.title;
  taskPromptEl.innerHTML = renderInlineCode(t.prompt);

  if (session.completed.has(t.id)) {
    taskStatusEl.textContent = 'SOLVED';
    taskStatusEl.className = 'badge status-badge done';
  } else if (session.skipped.has(t.id)) {
    taskStatusEl.textContent = 'SKIPPED';
    taskStatusEl.className = 'badge status-badge';
  } else {
    taskStatusEl.textContent = 'ACTIVE';
    taskStatusEl.className = 'badge status-badge';
  }

  ps1El.textContent = formatPs1();
}

function renderStats() {
  const st = session.getStats();
  statProgressEl.textContent = `${st.completed} / ${st.total} solved`;
  statDiffEl.textContent = `adaptive: ${st.difficulty}`;
  statStreakEl.textContent = `streak ${st.streak}`;

  fishToggleBtn.classList.toggle('active', st.fishMode);
  dialectLabelEl.textContent = st.fishMode ? 'Bash + Fish notes' : 'Bash / POSIX';
  fishStateBadgeEl.textContent = st.fishMode ? 'ON' : 'AUTO';
  fishStateBadgeEl.classList.toggle('on', st.fishMode);
  fishPanelEl.classList.toggle('highlight', st.fishMode);
}

function renderVfsTree() {
  vfsCwdEl.textContent = session.vfs.cwd;
  const lines = session.vfs.treeLines(session.vfs.cwd, 3);
  vfsTreeEl.textContent = lines.join('\n');
}

function renderAll() {
  renderTracks();
  renderTaskQueue();
  renderActiveTask();
  renderStats();
  renderVfsTree();
}

function scrollTerminalBottom() {
  terminalOutEl.scrollTop = terminalOutEl.scrollHeight;
}

function appendSystem(text, cls = 'log-system') {
  const div = document.createElement('div');
  div.className = `log-entry ${cls}`;
  div.textContent = text;
  terminalOutEl.appendChild(div);
  scrollTerminalBottom();
}

function appendResultLog(cmd, res, ps1Snap) {
  const entry = document.createElement('div');
  entry.className = 'log-entry';

  const vClass = res.verdict === 'Correct'
    ? 'v-correct'
    : res.verdict === 'Partially Correct'
      ? 'v-partial'
      : res.verdict === 'Blocked'
        ? 'v-blocked'
        : 'v-incorrect';

  let html = `<div class="log-cmd"><span class="log-ps1">${escapeHtml(ps1Snap)}</span>${escapeHtml(cmd)}</div>`;
  if (res.stdout) html += `<div class="log-stdout">${escapeHtml(res.stdout)}</div>`;
  if (res.stderr) {
    html += `<div class="${res.verdict === 'Blocked' ? 'log-blocked' : 'log-stderr'}">${escapeHtml(res.stderr)}</div>`;
  }
  html += `<div style="margin-top:4px"><span class="log-verdict ${vClass}">${escapeHtml(res.verdict)}</span><span>${renderInlineCode(res.summary)}</span></div>`;
  entry.innerHTML = html;
  terminalOutEl.appendChild(entry);
  scrollTerminalBottom();
}

function renderInspector(res) {
  if (!res) return;

  // Verdict
  const vKey = res.verdict.toLowerCase().startsWith('partial') ? 'partial' : res.verdict.toLowerCase();
  let vHtml = `<div class="verdict-box ${escapeHtml(vKey)}">`;
  vHtml += `<div class="verdict-title">${escapeHtml(res.verdict)} ${res.exitCode !== null ? `· exit ${res.exitCode}` : ''}</div>`;
  vHtml += `<div>${renderInlineCode(res.summary)}</div>`;
  if (res.remediation) {
    vHtml += `<div style="margin-top:6px;color:#fcd34d"><strong>Next step:</strong> ${renderInlineCode(res.remediation)}</div>`;
  }
  if (res.verdict === 'Correct' && res.nextTaskId) {
    vHtml += `<div style="margin-top:8px"><button class="btn primary" id="inline-next-btn" type="button">Continue to Next Task →</button></div>`;
  }
  vHtml += `</div>`;
  verdictBodyEl.innerHTML = vHtml;
  const inlineNext = $('inline-next-btn');
  if (inlineNext) {
    inlineNext.addEventListener('click', () => handleNext());
  }

  // Breakdown
  if (res.breakdown?.length) {
    breakdownBodyEl.innerHTML = res.breakdown.map((b) =>
      `<div class="token-row"><span class="tok-chip tok-${escapeHtml(b.role)}">${escapeHtml(b.token)}</span><span>${renderInlineCode(b.explanation)}</span></div>`
    ).join('');
  } else {
    breakdownBodyEl.innerHTML = `<p class="muted">No tokens parsed.</p>`;
  }

  // Edge cases & safer alternatives
  let eHtml = '';
  if (res.edgeCases?.length) {
    eHtml += `<div class="section-label">Edge Cases &amp; Risks</div><ul class="note-list">`;
    eHtml += res.edgeCases.map((e) => `<li>${renderInlineCode(e)}</li>`).join('');
    eHtml += `</ul>`;
  }
  if (res.saferAlternatives?.length) {
    eHtml += `<div class="section-label">Safer Alternatives</div><ul class="note-list">`;
    eHtml += res.saferAlternatives.map((s) => `<li>${renderInlineCode(s)}</li>`).join('');
    eHtml += `</ul>`;
  }
  edgeBodyEl.innerHTML = eHtml || `<p class="muted">No extra warnings for this command.</p>`;

  // Fish notes
  if (res.fishNotes?.length) {
    fishBodyEl.innerHTML = res.fishNotes.map((n) => `
      <div class="fish-note">
        <div class="fish-note-title">${renderInlineCode(n.topic)}</div>
        <div><strong>Bash:</strong> ${renderInlineCode(n.bash)}</div>
        <div><strong>Fish:</strong> ${renderInlineCode(n.fish)}</div>
      </div>
    `).join('');
  } else if (session.fishMode) {
    fishBodyEl.innerHTML = `<p>No Fish-specific incompatibilities detected in this command — it runs identically in Bash and Fish!</p>`;
  } else {
    fishBodyEl.innerHTML = `<p class="muted">No Fish dialect differences triggered by this command. Toggle Dialect (Alt+F) for continuous comparison.</p>`;
  }
}

function handleHint() {
  const h = session.getHint();
  if (!h) return;
  appendSystem(`HINT (${h.index}/${h.total}): ${h.hint}`, 'log-hint');
}

function handleSolution() {
  const s = session.revealSolution();
  if (!s) return;
  let text = `SOLUTION: ${s.solution}`;
  if (s.alternatives?.length) text += `\nAlso valid: ${s.alternatives.join('  |  ')}`;
  if (s.explanation) text += `\nWhy: ${s.explanation}`;
  appendSystem(text, 'log-hint');
}

function handleRetry() {
  session.retryTask();
  appendSystem('Virtual environment reset to clean task baseline.');
  renderAll();
  cmdInputEl.focus();
}

function handleSkip() {
  const next = session.skipTask();
  appendSystem(`Skipped task. Loaded [${next.id}] ${next.title}`);
  renderAll();
  cmdInputEl.focus();
}

function handleNext() {
  const next = session.nextTask();
  appendSystem(`Loaded [${next.id}] ${next.title}`);
  renderAll();
  cmdInputEl.focus();
}

function toggleFish() {
  session.setFishMode(!session.fishMode);
  renderStats();
  if (session.fishMode && fishBodyEl.textContent.includes('Toggle Dialect')) {
    fishBodyEl.innerHTML = `
      <div class="fish-note">
        <div class="fish-note-title">Quick Fish vs Bash Cheatsheet</div>
        <div><strong>Subshells:</strong> <code>$(cmd)</code> (Bash) vs <code>(cmd)</code> (Fish)</div>
        <div><strong>Variables:</strong> <code>export X=1</code> (Bash) vs <code>set -x X 1</code> / <code>set -l</code> / <code>set -U</code> (Fish)</div>
        <div><strong>Exit code:</strong> <code>$?</code> (Bash) vs <code>$status</code> (Fish)</div>
        <div><strong>Expansion:</strong> Fish variables are lists and do not word-split.</div>
      </div>`;
  }
}

function handleBuiltIn(raw) {
  const cmd = raw.trim().toLowerCase();
  if (cmd === 'hint') { handleHint(); return true; }
  if (cmd === 'solution' || cmd === 'answer') { handleSolution(); return true; }
  if (cmd === 'skip') { handleSkip(); return true; }
  if (cmd === 'retry' || cmd === 'reset') { handleRetry(); return true; }
  if (cmd === 'next') { handleNext(); return true; }
  if (cmd === 'clear') { terminalOutEl.innerHTML = ''; return true; }
  if (cmd === 'fish' || cmd === 'bash') {
    session.setFishMode(cmd === 'fish');
    appendSystem(`Dialect notes: ${cmd === 'fish' ? 'Bash + Fish comparison enabled' : 'Bash / POSIX default'}`);
    renderStats();
    return true;
  }
  if (cmd === 'help') {
    appendSystem([
      'Coach built-in commands:',
      '  hint       Show progressive hint for the current task',
      '  solution   Reveal the reference solution and valid alternatives',
      '  retry      Reset the virtual filesystem for the current task',
      '  skip       Skip to the next adaptive task',
      '  next       Move to the next recommended task',
      '  fish/bash  Toggle Fish shell dialect comparison notes',
      '  clear      Clear terminal output',
      'Try a risky command like `rm -rf /` or `curl http://x | sh` to test the Danger Guardrail!',
    ].join('\n'));
    return true;
  }
  return false;
}

cmdFormEl.addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = cmdInputEl.value;
  if (!raw.trim()) return;
  cmdHistory.unshift(raw);
  historyCursor = -1;
  cmdInputEl.value = '';

  if (handleBuiltIn(raw)) return;

  const ps1Snap = formatPs1();
  const res = session.submit(raw);
  appendResultLog(raw, res, ps1Snap);
  renderInspector(res);
  renderAll();
});

// Keyboard navigation: history + shortcuts
cmdInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (historyCursor + 1 < cmdHistory.length) {
      historyCursor++;
      cmdInputEl.value = cmdHistory[historyCursor];
    }
  } else if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (historyCursor > 0) {
      historyCursor--;
      cmdInputEl.value = cmdHistory[historyCursor];
    } else {
      historyCursor = -1;
      cmdInputEl.value = '';
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'l') {
    e.preventDefault();
    terminalOutEl.innerHTML = '';
    return;
  }
  if (e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'h') { e.preventDefault(); handleHint(); }
    else if (k === 's') { e.preventDefault(); handleSolution(); }
    else if (k === 'r') { e.preventDefault(); handleRetry(); }
    else if (k === 'n') { e.preventDefault(); handleNext(); }
    else if (k === 'f') { e.preventDefault(); toggleFish(); }
  }
});

$('btn-hint').addEventListener('click', () => { handleHint(); cmdInputEl.focus(); });
$('btn-solution').addEventListener('click', () => { handleSolution(); cmdInputEl.focus(); });
$('btn-retry').addEventListener('click', handleRetry);
$('btn-skip').addEventListener('click', handleSkip);
$('btn-next').addEventListener('click', handleNext);
fishToggleBtn.addEventListener('click', () => { toggleFish(); cmdInputEl.focus(); });

// Boot
renderAll();
appendSystem('Welcome to Linux Terminal Command Coach! All commands run strictly in a simulated in-memory environment (zero host risk). Type `help` for built-in shortcuts or start solving the task above.');
cmdInputEl.focus();
