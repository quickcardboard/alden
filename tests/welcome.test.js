// Alden's intro, the tips, and the copy in Google's backup.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const settle = () => new Promise(r => setTimeout(r, 15));
const ENTRY = { id: 'a', type: 'log', text: 'hello', timestamp: '2026-12-01T10:00:00.000Z' };

async function open({ entries = null, settings = {}, copy = '', permission = 'granted', exact = true } = {}) {
  const phone = { copy, writes: [], asked: 0, exactPages: 0, fail: null };
  const app = loadApp({
    storage: entries ? { [KEY]: JSON.stringify({ settings, entries }) } : {},
    capacitor: nativeCapacitor({
      AldenWidget: {
        scheduleNotifications: async () => ({ permission, exact }),
        requestNotificationPermission: async () => { phone.asked++; return { permission }; },
        openExactAlarmSettings: async () => { phone.exactPages++; }, addWidget: async () => ({ asked: false }),
      },
      AldenStorage: {
        readGoogleBackup: async () => ({ supported: true, screenLock: true, json: phone.copy }),
        writeGoogleBackup: async ({ json }) => { if (phone.fail) throw new Error(phone.fail); phone.copy = json; phone.writes.push(JSON.parse(json)); },
      },
    }),
  });
  await settle(); await settle();
  return { ...app, phone, steps: () => app.run('isWelcomeOpen() && welcomeUI.steps[welcomeUI.step]') };
}
const KEY = (() => { const a = loadApp({}); a.run('saveDB()'); return [...Object.keys(a.store)].find(k => { try { return JSON.parse(a.store[k]).entries; } catch (e) { return false; } }); })();

test('a new, empty install gets the intro once; one with entries never', async () => {
  const p = await open();
  assert.strictEqual(p.steps(), 'write');
  p.run('welcomeNext(); welcomeNext(); welcomeNext()');
  assert.strictEqual(p.steps(), 'safe');
  p.run('welcomeBack()');
  assert.strictEqual(p.steps(), 'widget');
  p.run('closeWelcome()');
  assert.strictEqual(p.run('db.settings.welcomeDone'), true);
  assert.strictEqual(p.phone.writes.length, 0, 'nothing goes to Google unless asked');
  const used = await open({ entries: [ENTRY] });
  assert.strictEqual(used.steps(), false);
  assert.strictEqual(used.run('db.settings.welcomeDone'), true);
});

test('the examples are read by the real parser as the intro says', async () => {
  const p = await open();
  const seen = JSON.parse(p.run(`JSON.stringify(WELCOME_TRIES.map(t => { welcomeUI.text = t; welcomeUI.shown = t.length; renderWelcomeTyped(); return document.getElementById('welcome-typed').innerHTML + '|' + document.getElementById('welcome-read').innerHTML; }))`));
  assert.match(seen[0], /Dentist <u>Friday 3pm<\/u>\|<b>To-do<\/b> .*3:00/);
  assert.match(seen[1], /<b>To-do<\/b> No date/);
  assert.match(seen[2], /<b>Log<\/b> Now/);
});

test('no permission question over the intro, nor after it until something is to be reminded of', async () => {
  const p = await open({ permission: 'prompt' });
  p.run('closeWelcome()'); await settle();
  assert.strictEqual(p.phone.asked, 0);
  p.run(`db.entries.push(makeDemoEntry({ id: 'n', type: 'todo', text: 'x', notify: true, isFuture: true, timestamp: new Date(Date.now() + 864e5).toISOString() })); saveDB(); syncNativeNotifications()`);
  await settle();
  assert.strictEqual(p.phone.asked, 1);
});

test('the Google copy: written when on, without photos, emptied when off', async () => {
  const p = await open({ entries: [{ ...ENTRY, photo: 'data:image/jpeg;base64,AAAA' }] });
  assert.strictEqual(p.phone.writes.length, 0);
  await p.run('setGoogleBackup(true)');
  assert.strictEqual(p.phone.writes[0].entries[0].photo, 'file:photos/a.jpg');
  assert.ok(p.run('db.entries[0].photo').startsWith('data:'), 'the photo here is untouched');
  await p.run('runGoogleBackup()');
  assert.strictEqual(p.phone.writes.length, 1, 'nothing changed, nothing written');
  p.phone.fail = 'too big';
  p.run('saveDB()'); await p.run('runGoogleBackup()');
  assert.match(p.getEl('google-backup-words').textContent, /Too many entries/);
  p.phone.fail = null;
  await p.run('runGoogleBackup()');
  assert.strictEqual(p.phone.writes.length, 2, 'a failed copy is tried again');
  await p.run('setGoogleBackup(false)');
  assert.strictEqual(p.phone.copy, '{}');
});

const COPY = JSON.stringify({ version: 14, exportedAt: '2026-12-02T10:00:00.000Z', settings: { aldenCharacter: 'puppy' }, entries: [ENTRY] });

test('installed again: the copy is offered first and can be brought back', async () => {
  const p = await open({ copy: COPY });
  assert.strictEqual(p.steps(), 'copy');
  p.run('welcomeRestore()'); await settle();
  assert.deepStrictEqual([p.run('db.entries[0].text'), p.run('aldenKind()'), p.run('db.settings.googleBackup'), p.steps()], ['hello', 'puppy', true, false]);
});

test('Start fresh keeps the copy, and nothing overwrites it until it is decided about', async () => {
  const p = await open({ copy: COPY });
  p.run('welcomeFresh()');
  assert.strictEqual(p.steps(), 'write');
  p.run(`closeWelcome(); db.entries.push(makeDemoEntry({ id: 'new', type: 'log', text: 'new one', timestamp: new Date().toISOString() })); db.settings.googleBackup = true; saveDB()`);
  await p.run('runGoogleBackup()');
  assert.strictEqual(p.phone.copy, COPY);
  await p.run('restoreGoogleCopy()'); await settle();
  assert.strictEqual(p.run('db.entries.length'), 2);
  assert.strictEqual(p.phone.writes.pop().entries.length, 2);
});

test('tips: one per opening, each once, escaped; late reminders come first and lead to the setting', async () => {
  const future = { id: 't', type: 'todo', text: 'x', notify: true, isFuture: true, timestamp: new Date(Date.now() + 864e5).toISOString() };
  const p = await open({ entries: [ENTRY, future], exact: false });
  p.run('showOpeningTip()');
  assert.strictEqual(p.run('aldenTipShown'), 'exact');
  p.run('runAldenTip()'); await settle();
  assert.strictEqual(p.phone.exactPages, 1);
  p.run('showOpeningTip()');
  assert.strictEqual(p.run('aldenTipShown'), null, 'no second tip now');
  p.run('aldenTipUsed = false; showOpeningTip()');
  assert.strictEqual(p.run('aldenTipShown'), 'speak');
  p.run("aldenTipUsed = false; aldenTip('parsed', '<img src=x>')");
  assert.ok(!p.getEl('alden-tip').innerHTML.includes('<img'));
});

test('no tip while notifications are off: that message matters more', async () => {
  const p = await open({ entries: [ENTRY], permission: 'denied' });
  p.run('showOpeningTip()');
  assert.strictEqual(p.run('aldenTipShown'), null);
});
