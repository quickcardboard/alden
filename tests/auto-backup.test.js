// Automatic backup to the user's folder: entries as JSON + Markdown, photos as
// image files. Restoring from that folder must give back everything.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor, fakeBackupFolder, tick } = require('./fakes');

const PHOTO = 'data:image/jpeg;base64,' + Buffer.from('fake jpeg bytes '.repeat(400)).toString('base64');

function appWith(folder, { entries = null } = {}) {
  const app = loadApp({
    capacitor: nativeCapacitor({
      AldenStorage: folder.plugin,
      AldenWidget: { syncWidgetData() {}, scheduleNotifications() {}, consumePendingToggles: async () => ({ ids: '[]' }) },
    }),
  });
  app.ctx.__seed = entries;
  app.run(`if (__seed) db.entries = __seed.map(e => makeDemoEntry(e));
           db.settings.backupFolderName = 'AldenBackup'; db.settings.autoBackup = true;`);
  return app;
}
const seed = () => [
  { id: 'p1', type: 'log', text: 'Sketch #ideas', timestamp: '2026-12-18T10:00:00.000Z', photo: PHOTO },
  { id: 't1', type: 'todo', text: 'Water plants', timestamp: '2026-12-23T08:00:00.000Z', isFuture: true, repeat: 'weekly', repeatDays: [1, 4], gcalEventId: 'ev_9' },
];
const backup = async app => { app.run("localStorage.setItem('alden_backup_pending', '1')"); await app.run('runAutoBackup()'); await tick(); };

test('auto backup writes photos as files and the JSON references them', async () => {
  const folder = fakeBackupFolder();
  const app = appWith(folder, { entries: seed() });
  await backup(app);
  assert.deepStrictEqual(Object.keys(folder.photos), ['p1.jpg']);
  assert.strictEqual(folder.photos['p1.jpg'], PHOTO.split(',')[1]);
  const json = JSON.parse(folder.files['_alden_backup.json']);
  assert.strictEqual(json.version, 14);
  assert.strictEqual(json.entries.find(e => e.id === 'p1').photo, 'file:photos/p1.jpg');
  assert.ok(!folder.files['_alden_backup.json'].includes('base64'), 'no photo data inside the JSON');
  assert.ok(Object.keys(folder.files).some(n => n.endsWith('.md')), 'day files written');
});

test('unchanged photos are not written again; a changed one is', async () => {
  const folder = fakeBackupFolder();
  const app = appWith(folder, { entries: seed() });
  await backup(app);
  await backup(app);
  assert.strictEqual(folder.calls.photoWrites, 1);
  app.ctx.__p2 = PHOTO.replace('ZmFrZ', 'Y2hhbm');
  app.run("db.entries.find(e => e.id === 'p1').photo = __p2");
  await backup(app);
  assert.strictEqual(folder.calls.photoWrites, 2);
});

test('auto backup never opens a folder picker', async () => {
  const folder = fakeBackupFolder({ chosen: false });
  const app = appWith(folder, { entries: seed() });
  await backup(app);
  assert.strictEqual(folder.calls.pick, 0);
  assert.strictEqual(Object.keys(folder.files).length, 0);
  assert.strictEqual(app.run('state.backupNeedsFolder'), true, 'settings show that the folder must be picked again');
});

test('the widget overlay leaves backups to the app', async () => {
  const folder = fakeBackupFolder();
  const app = appWith(folder, { entries: seed() });
  app.run('state.isOverlayOnly = true');
  await backup(app);
  assert.strictEqual(Object.keys(folder.files).length, 0);
  assert.strictEqual(app.run("localStorage.getItem('alden_backup_pending')"), '1', 'still pending for the app');
});

test('a change marks the backup pending; a finished backup clears it', async () => {
  const folder = fakeBackupFolder();
  const app = appWith(folder, { entries: seed() });
  app.run("localStorage.removeItem('alden_backup_pending'); db.entries[0].text = 'edited'; saveDB(); clearTimeout(state.autoBackupTimer);");
  assert.strictEqual(app.run("localStorage.getItem('alden_backup_pending')"), '1');
  await app.run('runAutoBackup()'); await tick();
  assert.strictEqual(app.run("localStorage.getItem('alden_backup_pending')"), null);
});

test('reinstall: restoring from the folder brings back entries and photos', async () => {
  const folder = fakeBackupFolder();
  const before = appWith(folder, { entries: seed() });
  await backup(before);
  const fresh = appWith(folder, { entries: [] }); // new install: empty app, same folder
  await fresh.run('restoreFromBackup()'); await tick();
  assert.strictEqual(fresh.run('db.entries.length'), 2);
  assert.strictEqual(fresh.run("getEntryPhotoSrc(db.entries.find(e => e.id === 'p1'))"), PHOTO);
  assert.strictEqual(fresh.run("db.entries.find(e => e.id === 't1').gcalEventId"), 'ev_9');
  assert.strictEqual(fresh.run("db.entries.find(e => e.id === 't1').repeat"), 'weekly');
});

test('a photo missing from the folder does not wipe the photo already on the phone', async () => {
  const folder = fakeBackupFolder();
  const app = appWith(folder, { entries: seed() });
  await backup(app);
  delete folder.photos['p1.jpg'];
  await app.run('restoreFromBackup()'); await tick();
  assert.strictEqual(app.run("getEntryPhotoSrc(db.entries.find(e => e.id === 'p1'))"), PHOTO);
});
