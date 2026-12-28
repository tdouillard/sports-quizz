import test from 'node:test';
import assert from 'node:assert/strict';
import { pauseWithPanel } from '../src/ui/panel-pause.js';

function classList() {
  const set = new Set();
  return {
    contains: (c) => set.has(c),
    remove: (c) => set.delete(c),
    toggle: (c, on) => { if (on) set.add(c); else set.delete(c); },
  };
}

function setup(open = false) {
  const html = { classList: classList() };
  const root = { classList: classList() };
  const calls = [];
  let notify = null;
  class MutationObserver {
    constructor(fn) { notify = fn; }
    observe() {}
    disconnect() { notify = null; }
  }
  html.classList.toggle('hub-changelog-open', open);
  const pause = pauseWithPanel({
    root, onPause: () => calls.push('pause'), onResume: () => calls.push('resume'), env: { html, MutationObserver },
  });
  const set = (name, on) => { html.classList.toggle(name, on); notify?.(); };
  return { root, calls, pause, set };
}

test('the panel pauses the game and hides it, closing it resumes', () => {
  const { root, calls, pause, set } = setup();
  assert.equal(pause.active(), false);
  set('hub-changelog-open', true);
  assert.equal(pause.active(), true);
  assert.equal(root.classList.contains('is-paused'), true);
  set('hub-changelog-open', false);
  assert.equal(pause.active(), false);
  assert.equal(root.classList.contains('is-paused'), false);
  assert.deepEqual(calls, ['pause', 'resume']);
});

test('other class changes on <html> do nothing', () => {
  const { calls, set } = setup();
  set('theme-dark', true);
  assert.deepEqual(calls, []);
});

test('a game mounted under an open panel starts paused, then resumes', () => {
  const { root, calls, pause, set } = setup(true);
  assert.equal(pause.active(), true);
  assert.equal(root.classList.contains('is-paused'), true);
  set('hub-changelog-open', false);
  assert.deepEqual(calls, ['resume']);
});

test('stop() ends the watch and shows the game', () => {
  const { root, calls, pause, set } = setup(true);
  pause.stop();
  assert.equal(root.classList.contains('is-paused'), false);
  set('hub-changelog-open', false);
  assert.deepEqual(calls, []);
});
