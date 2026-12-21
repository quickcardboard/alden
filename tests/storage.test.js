// Storage safety: Alden must never lose saved data it cannot read, and
// photos must never be referenced before they are actually stored.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor, fakeIndexedDB, tick } = require('./fakes');

const KEY = 'alden_mvp_v15';
const recoveryKeys = store => Object.keys(store).filter(k => k.startsWith('alden_recovery_'));

test('unreadable saved data is kept as a recovery copy, not replaced', () => {
  const corrupt = '{"settings":{},"entries":[{"id":"a","text":"precious"'; // truncated JSON
  const { run, store } = loadApp({ storage: { [KEY]: corrupt }, capacitor: nativeCapacitor() });

  assert.strictEqual(run('db.entries.length'), 0, 'starts empty, not with demo data');
  const keys = recoveryKeys(store);
  assert.strictEqual(keys.length, 1, 'one recovery copy');
  assert.strictEqual(store[keys[0]], corrupt, 'recovery copy is the exact original');
  assert.ok(run('storageProblem'), 'user is told');

  run("db.entries.push(makeDemoEntry({ id: 'new', type: 'log', text: 'x', timestamp: new Date().toISOString() })); saveDB();");
  assert.strictEqual(store[keys[0]], corrupt, 'recovery copy survives later saves');
});

test('saved data without an entries list is treated as unreadable', () => {
  const odd = JSON.stringify({ settings: { themeId: 'plum' }, entries: 'oops' });
  const { store } = loadApp({ storage: { [KEY]: odd }, capacitor: nativeCapacitor() });
  assert.strictEqual(store[recoveryKeys(store)[0]], odd);
});

test('if the recovery copy cannot be written, saving is blocked', () => {
  const corrupt = 'not json at all';
  const { run, store } = loadApp({
    storage: { [KEY]: corrupt },
    capacitor: nativeCapacitor(),
    beforeBoot: ({ mockWindow }) => {
      const real = mockWindow.localStorage.setItem;
      mockWindow.localStorage.setItem = (k, v) => {
        if (k.startsWith('alden_recovery_')) throw new Error('QuotaExceededError');
        return real(k, v);
      };
    },
  });
  assert.strictEqual(run('storageBlocked'), true);
  run("db.entries.push(makeDemoEntry({ id: 'n', type: 'log', text: 'x', timestamp: new Date().toISOString() })); saveDB();");
  assert.strictEqual(store[KEY], corrupt, 'original was not overwritten');
});

test('valid saved data loads and keeps unknown fields', () => {
  const saved = { settings: { themeId: 'plum' }, entries: [{ id: 'e1', type: 'log', text: 'hello', timestamp: '2026-01-01T10:00:00.000Z', futureField: 42 }] };
  const { run, store } = loadApp({ storage: { [KEY]: JSON.stringify(saved) }, capacitor: nativeCapacitor() });
  assert.strictEqual(run('db.entries.length'), 1);
  assert.strictEqual(run('db.entries[0].futureField'), 42);
  assert.strictEqual(run('db.settings.themeId'), 'plum');
  assert.strictEqual(run('storageProblem'), null);
  assert.strictEqual(recoveryKeys(store).length, 0);
});

