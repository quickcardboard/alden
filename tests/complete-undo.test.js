const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadApp } = require('./harness');

const seed = (run, todo) => run(`db = defaultData(); db.settings.autoLogTodo = true; db.entries = [Object.assign(makeDemoEntry({ id: 't', type: 'todo', text: 'Buy milk', timestamp: '2026-01-05T09:00:00.000Z' }), ${JSON.stringify(todo || {})})];`);

test('undoing a "Completed:" log puts the to-do back where it was and removes the log', () => {
  const { run } = loadApp();
  seed(run);
  run(`{ const t = db.entries[0]; noteCompletion(t, new Date().toISOString()); t.archived = true; t.timestamp = new Date().toISOString(); }`);
  assert.strictEqual(run(`db.entries.length`), 2);
  assert.strictEqual(run(`completedTodoForLog(db.entries[0].id).id`), 't');
  run(`undoCompletedLog(db.entries[0].id)`);
  assert.strictEqual(run(`db.entries.length`), 1);
  assert.strictEqual(run(`db.entries[0].archived`), false);
  assert.strictEqual(run(`db.entries[0].timestamp`), '2026-01-05T09:00:00.000Z');
});

test('logs from before the link existed are matched by text; ordinary logs are not', () => {
  const { run } = loadApp();
  seed(run, { archived: true, completedAt: '2026-01-06T09:00:00.000Z' });
  run(`db.entries.unshift(makeDemoEntry({ id: 'old', type: 'log', text: 'Completed: Buy milk' }), makeDemoEntry({ id: 'plain', type: 'log', text: 'Buy milk' }))`);
  assert.strictEqual(run(`completedTodoForLog('plain')`), null);
  run(`undoCompletedLog('old')`);
  assert.strictEqual(run(`db.entries.some(e => e.id === 'old')`), false);
  assert.strictEqual(run(`db.entries.find(e => e.id === 't').archived`), false);
});

test('recurring: only the latest completion can be undone, and its count comes back', () => {
  const { run } = loadApp();
  seed(run, { repeat: 'daily', repeatCount: 3 });
  run(`for (const next of ['2026-01-06T09:00:00.000Z', '2026-01-07T09:00:00.000Z']) { const t = db.entries.find(e => e.id === 't'); noteCompletion(t, next); t.repeatCount--; t.timestamp = next; }`);
  assert.strictEqual(run(`completedTodoForLog(db.entries[1].id)`), null);
  run(`undoCompletedLog(db.entries[0].id)`);
  assert.strictEqual(run(`db.entries.find(e => e.id === 't').timestamp`), '2026-01-06T09:00:00.000Z');
  assert.strictEqual(run(`db.entries.find(e => e.id === 't').repeatCount`), 2);
});

test('widget edit: the overlay ignores an intent whose action was already taken', () => {
  const src = fs.readFileSync(path.join(__dirname, '../android/app/src/main/java/com/alden/app/QuickCaptureActivity.java'), 'utf8');
  const body = src.slice(src.indexOf('private void captureOverlayIntent'));
  assert.match(body, /if \(action == null \|\| action\.isEmpty\(\)\) return;/);
});
