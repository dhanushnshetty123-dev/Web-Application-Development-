/**
 * Adaptive Task Practice Engine.
 * Tracks mastery across difficulty levels, hints, skips, retries,
 * streaks, and targeted remediation drills.
 */

import { VirtualFS } from './vfs.js';
import { gradeAttempt } from './grader.js';

const DIFF_ORDER = ['beginner', 'intermediate', 'edge-case'];

export class CoachSession {
  constructor(tasks, baseFixture, options = {}) {
    this.allTasks = tasks;
    this.baseFixture = baseFixture;
    this.track = options.track || 'all';
    this.difficulty = options.difficulty || 'beginner';
    this.fishMode = Boolean(options.fishMode);

    this.completed = new Set();
    this.skipped = new Set();
    this.attemptsByTask = new Map();
    this.hintsUsedByTask = new Map();
    this.streak = 0;
    this.remediationQueue = [];
    this.currentTask = null;
    this.vfs = null;

    this.selectTask(options.initialTaskId || this._pickNextTaskId());
  }

  getFilteredTasks() {
    return this.allTasks.filter((t) => this.track === 'all' || t.track === this.track);
  }

  selectTask(taskId) {
    const task = this.allTasks.find((t) => t.id === taskId) || this.getFilteredTasks()[0] || this.allTasks[0];
    this.currentTask = task;
    this.resetTaskEnv();
    return task;
  }

  resetTaskEnv() {
    const mergedFixture = this.currentTask?.fixtureOverride
      ? {
          ...this.baseFixture,
          ...this.currentTask.fixtureOverride,
          tree: { ...this.baseFixture.tree, ...(this.currentTask.fixtureOverride.tree || {}) },
          env: { ...this.baseFixture.env, ...(this.currentTask.fixtureOverride.env || {}) },
        }
      : this.baseFixture;
    this.vfs = new VirtualFS(mergedFixture);
    if (this.currentTask?.startCwd) {
      this.vfs.cwd = this.currentTask.startCwd;
      this.vfs.env.PWD = this.currentTask.startCwd;
    }
    return this.vfs;
  }

  setTrack(track) {
    this.track = track;
    return this.nextTask();
  }

  setFishMode(enabled) {
    this.fishMode = Boolean(enabled);
  }

  getHint() {
    if (!this.currentTask) return null;
    const hints = this.currentTask.hints || [];
    const used = this.hintsUsedByTask.get(this.currentTask.id) || 0;
    if (used >= hints.length) {
      return { hint: hints[hints.length - 1] || 'No more hints available.', index: hints.length, total: hints.length, exhausted: true };
    }
    this.hintsUsedByTask.set(this.currentTask.id, used + 1);
    return { hint: hints[used], index: used + 1, total: hints.length, exhausted: used + 1 >= hints.length };
  }

  revealSolution() {
    if (!this.currentTask) return null;
    return {
      solution: this.currentTask.solution,
      alternatives: this.currentTask.acceptedAlternatives || [],
      explanation: this.currentTask.explanation || '',
    };
  }

  submit(rawCommand) {
    if (!this.currentTask) return null;
    const taskId = this.currentTask.id;
    const attempts = (this.attemptsByTask.get(taskId) || 0) + 1;
    this.attemptsByTask.set(taskId, attempts);

    const result = gradeAttempt(rawCommand, this.currentTask, this.vfs, { mutate: true });
    this.vfs = result.vfs;

    if (result.verdict === 'Correct') {
      this.completed.add(taskId);
      this.skipped.delete(taskId);
      this.streak++;
      // Adaptive bump up after 2 consecutive correct answers
      if (this.streak >= 2) {
        const idx = DIFF_ORDER.indexOf(this.difficulty);
        if (idx < DIFF_ORDER.length - 1) this.difficulty = DIFF_ORDER[idx + 1];
      }
      result.nextTaskId = this._pickNextTaskId(taskId);
    } else if (result.verdict === 'Blocked') {
      // Don't penalize streak harshly, just queue a refresher if appropriate
      result.nextTaskId = null;
    } else {
      this.streak = 0;
      if (attempts >= 2) {
        const idx = DIFF_ORDER.indexOf(this.difficulty);
        if (idx > 0) this.difficulty = DIFF_ORDER[idx - 1];
        if (this.currentTask.remediationTaskId && !this.completed.has(this.currentTask.remediationTaskId)) {
          if (!this.remediationQueue.includes(this.currentTask.remediationTaskId)) {
            this.remediationQueue.push(this.currentTask.remediationTaskId);
          }
          result.remediationTaskId = this.currentTask.remediationTaskId;
        }
      }
    }

    return result;
  }

  skipTask() {
    if (!this.currentTask) return null;
    this.skipped.add(this.currentTask.id);
    this.streak = 0;
    return this.nextTask();
  }

  retryTask() {
    return this.resetTaskEnv();
  }

  nextTask() {
    const nextId = this._pickNextTaskId(this.currentTask?.id);
    return this.selectTask(nextId);
  }

  _pickNextTaskId(excludeId = null) {
    // 1. Prioritize remediation drill if queued
    while (this.remediationQueue.length > 0) {
      const remId = this.remediationQueue.shift();
      const t = this.allTasks.find((x) => x.id === remId);
      if (t && !this.completed.has(remId) && (this.track === 'all' || t.track === this.track)) {
        return remId;
      }
    }

    const pool = this.getFilteredTasks().filter((t) => t.id !== excludeId);
    const remaining = pool.filter((t) => !this.completed.has(t.id));
    if (remaining.length === 0) return pool[0]?.id || this.allTasks[0].id;

    // Prefer target adaptive difficulty, then closest difficulty
    const targetIdx = DIFF_ORDER.indexOf(this.difficulty);
    remaining.sort((a, b) => {
      const da = Math.abs(DIFF_ORDER.indexOf(a.difficulty) - targetIdx);
      const db = Math.abs(DIFF_ORDER.indexOf(b.difficulty) - targetIdx);
      if (da !== db) return da - db;
      const sa = this.skipped.has(a.id) ? 1 : 0;
      const sb = this.skipped.has(b.id) ? 1 : 0;
      return sa - sb;
    });
    return remaining[0].id;
  }

  getStats() {
    const total = this.allTasks.length;
    const done = this.completed.size;
    return {
      total,
      completed: done,
      skipped: this.skipped.size,
      streak: this.streak,
      difficulty: this.difficulty,
      track: this.track,
      fishMode: this.fishMode,
    };
  }
}
