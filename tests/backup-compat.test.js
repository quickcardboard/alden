// Backups written by the app BEFORE the restructure must restore completely.
// The fixtures were produced by the old app itself (commit d8d598f), so they
// are byte-for-byte what is on people's phones: _alden_backup.json (format 13)
// and the per-day Markdown files.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadApp } = require('./harness');

const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const oldJson = JSON.parse(fixture('backup-v13-old-app.json'));
const oldMd = JSON.parse(fixture('backup-md-old-app.json'));
const toJS = (app, expr) => JSON.parse(app.run(`JSON.stringify(${expr})`));

function emptyApp() {
  const app = loadApp();
  app.run('db.entries = [];');
  return app;
}

test('an old JSON backup restores every entry with every field', () => {
  const app = emptyApp();
  app.ctx.__backup = JSON.stringify(oldJson);
  app.run('applyRestoredBackupData(JSON.parse(__backup))');
  const got = new Map(toJS(app, 'db.entries').map(e => [e.id, e]));
  assert.strictEqual(got.size, oldJson.entries.length, 'entry count');
  for (const want of oldJson.entries) {
    const e = got.get(want.id);
    assert.ok(e, `missing ${want.id}`);
    for (const [k, v] of Object.entries(want)) {
      if (k === 'photo') continue; // checked below: may be held in the photo store
      if (k === 'isFuture') continue; // recomputed from today's date
      assert.deepStrictEqual(e[k], v, `${want.id}.${k}`);
    }
  }
});

test('photos in an old backup come back intact', () => {
  const app = emptyApp();
  app.ctx.__backup = JSON.stringify(oldJson);
  app.run('applyRestoredBackupData(JSON.parse(__backup))');
  const want = oldJson.entries.find(e => e.id === 'fx_photo').photo;
  assert.strictEqual(app.run("getEntryPhotoSrc(db.entries.find(e => e.id === 'fx_photo'))"), want);
});

test('settings from an old backup are kept, including ones this version added since', () => {
  const app = emptyApp();
  app.ctx.__backup = JSON.stringify(oldJson);
  app.run('applyRestoredBackupData(JSON.parse(__backup))');
  const s = toJS(app, 'db.settings');
  for (const [k, v] of Object.entries(oldJson.settings)) assert.deepStrictEqual(s[k], v, `settings.${k}`);
});

test('an old Markdown-only backup restores every entry', () => {
  const app = emptyApp();
  app.ctx.__md = JSON.stringify(oldMd);
  app.run(`(() => { const m = JSON.parse(__md); const all = [];
    Object.keys(m).forEach(n => all.push(...parseMarkdownBackup(m[n], (n.match(/^(\\d{4}-\\d{2}-\\d{2})\\.md$/) || [])[1] || null)));
    applyRestoredBackupData(all); })()`);
  const got = toJS(app, "db.entries.map(e => e.type + '|' + e.text)").sort();
  const want = oldJson.entries.map(e => e.type + '|' + e.text).sort();
  assert.deepStrictEqual(got, want);
});

test('restoring the same old backup twice does not duplicate anything', () => {
  const app = emptyApp();
  app.ctx.__backup = JSON.stringify(oldJson);
  app.run('applyRestoredBackupData(JSON.parse(__backup)); applyRestoredBackupData(JSON.parse(__backup));');
  assert.strictEqual(app.run('db.entries.length'), oldJson.entries.length);
});
