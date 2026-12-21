// Restoring a backup merges into current data, keeps every field, and can be undone.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

function appWith(entries) {
  const app = loadApp({ capacitor: nativeCapacitor() });
  app.ctx.__seed = entries;
  app.run('db.entries = __seed.map(e => makeDemoEntry(e)); saveDB();');
  return app;
}
const iso = (h) => new Date(Date.UTC(2026, 11, 1, h)).toISOString();

test('entries created after the backup survive a restore', () => {
  const { run, ctx } = appWith([{ id: 'old', type: 'log', text: 'old', timestamp: iso(8) }, { id: 'newer', type: 'log', text: 'written after backup', timestamp: iso(9) }]);
  ctx.__backup = { entries: [{ id: 'old', type: 'log', text: 'old (backup)', timestamp: iso(8) }] };
  assert.strictEqual(run('applyRestoredBackupData(__backup)'), true);
  assert.deepStrictEqual(run('db.entries.map(e => e.id).sort()'), ['newer', 'old']);
  assert.strictEqual(run("db.entries.find(e => e.id === 'old').text"), 'old (backup)', 'backup version wins');
});

test('calendar link fields and unknown fields are preserved', () => {
  const { run, ctx } = appWith([]);
  ctx.__backup = { entries: [{ id: 'gcal_5_1', type: 'todo', text: 'Soccer', timestamp: iso(10), fromCalendar: true, gcalEventId: '5', gcalCalendarId: '2', gcalInstanceKey: '5_1', someFutureField: 'kept' }] };
  run('applyRestoredBackupData(__backup)');
  const e = run("db.entries[0]");
  assert.strictEqual(e.gcalEventId, '5');
  assert.strictEqual(e.gcalInstanceKey, '5_1');
  assert.strictEqual(e.fromCalendar, true);
  assert.strictEqual(e.someFutureField, 'kept');
});

test('restoring a Markdown backup twice does not duplicate entries', () => {
  const { run } = appWith([{ id: 'a', type: 'log', text: 'Walked the dog', timestamp: iso(8) }, { id: 'b', type: 'todo', text: 'Buy milk', timestamp: iso(9), archived: true }]);
  run('__md = Object.values(groupEntriesByDayMarkdown()).join("\\n")');
  run('applyRestoredBackupData(parseMarkdownBackup(__md))');
  run('applyRestoredBackupData(parseMarkdownBackup(__md))');
  assert.strictEqual(run('db.entries.length'), 2);
  assert.deepStrictEqual(run('db.entries.map(e => e.id).sort()'), ['a', 'b'], 'original ids kept');
});

test('Undo puts everything back exactly as before the restore', () => {
  const { run, ctx, store } = appWith([{ id: 'x', type: 'log', text: 'mine', timestamp: iso(8) }]);
  const savedBefore = store.alden_mvp_v15;
  ctx.__backup = { settings: { themeId: 'plum' }, entries: [{ id: 'x', type: 'log', text: 'from backup', timestamp: iso(8) }, { id: 'y', type: 'log', text: 'extra', timestamp: iso(9) }] };
  run('applyRestoredBackupData(__backup)');
  assert.strictEqual(run('db.entries.length'), 2);
  assert.strictEqual(run('typeof state.lastUndoFn'), 'function', 'restore offers Undo');
  run('triggerToastUndo()');
  assert.strictEqual(run('db.entries.length'), 1);
  assert.strictEqual(run("db.entries[0].text"), 'mine');
  assert.strictEqual(run('db.settings.themeId'), 'sage');
  assert.strictEqual(store.alden_mvp_v15, savedBefore);
});
