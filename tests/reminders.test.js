// What the app hands to the phone's reminder list (Reminders.java).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const DAY = 86400e3;
const settle = () => new Promise(r => setImmediate(r));
const inDays = (n, h = 10) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.toISOString(); };
function setup(entries, { permission = 'granted', answer = 'granted', settings = {} } = {}) {
  const calls = { sent: null, asked: 0, opened: 0 };
  let queue = '[]';
  const app = loadApp({ capacitor: nativeCapacitor({ AldenWidget: {
    syncWidgetData() {},
    scheduleNotifications: async a => { calls.sent = { items: JSON.parse(a.items), live: JSON.parse(a.live) }; return { permission }; },
    requestNotificationPermission: async () => { calls.asked++; permission = answer; return { permission }; },
    openNotificationSettings: async () => { calls.opened++; },
    consumePendingToggles: async () => { const ids = queue; queue = '[]'; return { ids }; },
  } }) });
  app.ctx.__e = entries; app.ctx.__s = settings;
  app.run('db.entries = __e.map(e => makeDemoEntry({ type: "todo", isFuture: true, notify: true, ...e })); db.settings.autoLogTodo = false; Object.assign(db.settings, __s);');
  return { ...app, calls, allow: () => { permission = 'granted'; }, queue: q => { queue = JSON.stringify(q); }, items: () => JSON.parse(app.run('JSON.stringify(upcomingReminders())')) };
}

test('a reminder months away is on the list', () => {
  const { items } = setup([{ id: 'far', text: 'Renew passport', timestamp: inDays(200) }]);
  assert.deepStrictEqual(items().map(i => i.id), ['far']);
});

test('a repeating to-do keeps reminding without the app being opened', () => {
  const { items } = setup([{ id: 'v', text: 'Vitamins', timestamp: inDays(-2), repeat: 'daily' }]);
  const list = items();
  assert.strictEqual(list.length, 30);
  assert.ok(list.every(i => i.triggerMs > Date.now()));
  assert.ok(list[1].triggerMs - list[0].triggerMs > 22 * 3600e3);
  assert.strictEqual(new Date(list[0].ts).getTime(), list[0].triggerMs);
});

test('"after 3 times" lists no more than 3', () => {
  const { items } = setup([{ id: 'v', text: 'x', timestamp: inDays(1), repeat: 'daily', repeatCount: 3 }]);
  assert.strictEqual(items().length, 3);
});

test('every time of day gets its own alert, and an early alert comes early', () => {
  const { items } = setup([
    { id: 'pills', text: 'Pills', timestamp: inDays(1, 8), reminderTimes: ['08:00', '20:00'] },
    { id: 'dentist', text: 'Dentist', timestamp: inDays(2, 15), reminderTimes: ['15:00'], remindBefore: 30 },
  ]);
  const list = items();
  assert.deepStrictEqual(list.map(i => i.id), ['pills', 'pills', 'dentist']);
  assert.deepStrictEqual(list.slice(0, 2).map(i => new Date(i.triggerMs).getHours()), [8, 20]);
  assert.strictEqual(new Date(inDays(2, 15)) - list[2].triggerMs, 30 * 60e3);
  assert.match(list[2].title, /^Coming up/);
});

test('muted, finished and undated to-dos are not on the list', () => {
  const { items } = setup([
    { id: 'a', text: 'a', timestamp: inDays(1), notify: false },
    { id: 'b', text: 'b', timestamp: inDays(1), archived: true },
    { id: 'c', text: 'c', timestamp: inDays(-1), isDated: false, isFuture: false },
  ]);
  assert.strictEqual(items().length, 0);
});

test('the morning reminder setting reminds about undated to-dos', () => {
  const undated = { id: 'c', text: 'Fix tap', timestamp: inDays(-1), isDated: false, isFuture: false, notify: false };
  const { items } = setup([undated], { settings: { morningTodoReminder: true, morningTodoTime: '07:30' } });
  const list = items();
  assert.ok(list.length >= 14);
  assert.strictEqual(new Date(list[0].triggerMs).getMinutes(), 30);
  assert.strictEqual(list[0].body, 'Fix tap');
  assert.strictEqual(setup([], { settings: { morningTodoReminder: true } }).items().length, 0, 'nothing to say, no alert');
});

test('asks Android for permission as the app opens, once, with nothing scheduled too', async () => {
  const app = setup([{ id: 'l', type: 'log', isFuture: false, notify: false, text: 'x' }], { permission: 'prompt', answer: 'prompt' });
  await settle(); await settle();
  assert.strictEqual(app.calls.asked, 1);
  app.run('syncNativeNotifications(); syncNativeNotifications();'); await settle();
  assert.strictEqual(app.calls.asked, 1);
});

test("Done on a later day's reminder completes that day, not the missed one; a replay changes nothing", async () => {
  const first = inDays(-2), later = new Date(new Date(first).getTime() + 2 * DAY).toISOString();
  const app = setup([{ id: 'v', text: 'x', timestamp: first, repeat: 'daily' }]);
  const tap = { id: 'v', done: true, ts: later };
  app.queue([tap]); await app.run('consumeNativeWidgetToggles()');
  const next = app.run('db.entries[0].timestamp');
  assert.ok(new Date(next) > new Date(later));
  app.queue([tap]); await app.run('consumeNativeWidgetToggles()');
  assert.strictEqual(app.run('db.entries[0].timestamp'), next);
});

test('the early alert survives editing and a backup', () => {
  const app = setup([]);
  assert.strictEqual(app.run('makeDemoEntry({ remindBefore: 30 }).remindBefore'), 30);
  assert.strictEqual(app.run('Object.assign(makeComposerState("todo"), { manualDateISO: new Date(Date.now() + 864e5).toISOString(), manualHasTime: true, remindBefore: 30 }) && parseEntry("Dentist", Object.assign(makeComposerState("todo"), { manualDateISO: new Date(Date.now() + 864e5).toISOString(), manualHasTime: true, remindBefore: 30 })).remindBefore'), 30);
  assert.deepStrictEqual([30, 60, 1440, 90].map(n => app.run(`formatLead(${n})`)), ['30 minutes', '1 hour', '1 day', '90 minutes']);
});

test('the phone may restart: the manifest lets Alden hear about it and be on time', () => {
  const m = fs.readFileSync(path.join(__dirname, '../android/app/src/main/AndroidManifest.xml'), 'utf8');
  for (const s of ['android.permission.RECEIVE_BOOT_COMPLETED', 'android.intent.action.BOOT_COMPLETED', 'android.intent.action.MY_PACKAGE_REPLACED', 'android.permission.SCHEDULE_EXACT_ALARM']) assert.ok(m.includes(s), s);
  assert.ok(!/uses-permission[^>]*(USE_EXACT_ALARM|maxSdkVersion)/.test(m), 'Google Play keeps USE_EXACT_ALARM for alarm and calendar apps');
});

// Lets the app's own start-up (which also checks) finish, then forgets it checked.
async function started(app) {
  await settle(); await settle();
  app.run('_askedNotifications = false; state.notifPermission = null;');
  app.calls.asked = app.calls.opened = 0;
}
test('notifications blocked: Turn on opens the settings page, and the notice goes once they are on', async () => {
  const app = setup([{ id: 'a', text: 'a', timestamp: inDays(1) }], { permission: 'denied' });
  const shown = id => !app.getEl(id).classList.contains('hidden');
  await started(app);
  app.run('syncNativeNotifications()'); await settle();
  assert.strictEqual(app.calls.asked, 0, 'Android would not ask any more');
  assert.strictEqual(app.getEl('toast-undo-btn').textContent, 'Turn on');
  assert.ok(shown('toast-undo-btn') && shown('setting-notif-off'));
  app.run('triggerToastUndo()'); await settle();
  assert.strictEqual(app.calls.opened, 1);
  assert.notStrictEqual(app.getEl('toast-msg').textContent, 'Undone');
  app.allow(); app.run('syncNativeNotifications()'); await settle();
  assert.ok(!shown('setting-notif-off'));
  app.run('showToast("Deleted", () => {})');
  assert.strictEqual(app.getEl('toast-undo-btn').textContent, 'Undo', 'the next message has its own button back');
});

test("saying no to Android's question offers Turn on", async () => {
  const app = setup([{ id: 'a', text: 'a', timestamp: inDays(1) }], { permission: 'prompt', answer: 'denied' });
  // Already asked as the app starts; checking again must not ask twice.
  await settle(); await settle(); await settle();
  assert.strictEqual(app.calls.asked, 1);
  assert.strictEqual(app.getEl('toast-undo-btn').textContent, 'Turn on');
});

test('a to-do whose time has passed is overdue, not upcoming: while open, and after opening again', () => {
  const past = new Date(Date.now() - 60e3).toISOString();
  const app = setup([{ id: 'a', text: 'a', timestamp: past }, { id: 'b', text: 'b', timestamp: inDays(1) },
    { id: 'c', text: 'c', timestamp: new Date(new Date().setHours(0, 0, 1, 0)).toISOString(), hasTime: false }]);
  app.run('settleDueTodosNow()');
  const get = id => JSON.parse(app.run(`JSON.stringify((e => [e.isFuture, isOverdueTodo(e)])(db.entries.find(e => e.id === '${id}')))`));
  assert.deepStrictEqual(get('a'), [false, true]);
  assert.deepStrictEqual(get('b'), [true, false]);
  assert.deepStrictEqual(get('c'), [true, false], 'an all-day one has until midnight');
  app.run("db.entries.find(e => e.id === 'a').isFuture = true; saveDB(); db = loadDB();");
  assert.deepStrictEqual(get('a'), [false, true]);
});

test('a to-do minutes away is upcoming, with its reminder on', () => {
  const app = setup([]);
  const r = JSON.parse(app.run('JSON.stringify(parseEntry("call Sam in 2 minutes", makeComposerState("auto")))'));
  assert.deepStrictEqual([r.type, r.isFuture], ['todo', true]);
  app.ctx.__at = new Date(Math.ceil(Date.now() / 60e3) * 60e3 + 60e3).toISOString();
  assert.strictEqual(app.run('parseEntry("call Sam", Object.assign(makeComposerState("todo"), { manualDateISO: __at, manualHasTime: true })).isFuture'), true, 'picked by hand');
});

test('the phone check says what is in the way', () => {
  const app = setup([]);
  const lines = s => JSON.parse(app.run(`JSON.stringify(phoneCheckLines(${JSON.stringify({ version: '1', notifications: 'granted', exact: true, waiting: 0, speechService: true, microphone: true, ...s })}))`));
  assert.ok(lines({}).every(l => l.ok));
  const bad = lines({ notifications: 'denied', batteryRestricted: true, speechNote: 'why' }).filter(l => !l.ok).map(l => l.text).join('|');
  assert.match(bad, /Notifications are off.*Restricted.*why/);
});
