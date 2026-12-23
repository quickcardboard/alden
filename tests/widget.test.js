// Widget check-offs are queued natively and applied by consumeNativeWidgetToggles().
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

function appWithQueue(entries) {
  let queue = '[]';
  const app = loadApp({
    capacitor: nativeCapacitor({
      AldenWidget: {
        consumePendingToggles: async () => { const ids = queue; queue = '[]'; return { ids }; },
        syncWidgetData() {}, scheduleNotifications() {},
      },
    }),
  });
  app.ctx.__seed = entries;
  app.run('db.entries = __seed.map(e => makeDemoEntry(e)); db.settings.autoLogTodo = false;');
  app.setQueue = q => { queue = JSON.stringify(q); };
  return app;
}
const soon = new Date(Date.now() - 3600e3).toISOString();

test('the same check-off applied twice stays checked', async () => {
  const app = appWithQueue([{ id: 't', type: 'todo', text: 'x', timestamp: soon }]);
  const tap = { id: 't', done: true, ts: soon };
  app.setQueue([tap]); await app.run('consumeNativeWidgetToggles()');
  app.setQueue([tap]); await app.run('consumeNativeWidgetToggles()');
  assert.strictEqual(app.run("db.entries.find(e => e.id === 't').archived"), true);
});

test('a repeated tap on a recurring to-do completes only that occurrence', async () => {
  const app = appWithQueue([{ id: 'r', type: 'todo', text: 'daily', timestamp: soon, repeat: 'daily' }]);
  const tap = { id: 'r', done: true, ts: soon };
  app.setQueue([tap]); await app.run('consumeNativeWidgetToggles()');
  const after1 = app.run("db.entries.find(e => e.id === 'r').timestamp");
  assert.notStrictEqual(after1, soon, 'advanced to the next occurrence');
  app.setQueue([tap]); await app.run('consumeNativeWidgetToggles()');
  assert.strictEqual(app.run("db.entries.find(e => e.id === 'r').timestamp"), after1, 'not advanced twice');
});

test('legacy string ids still toggle', async () => {
  const app = appWithQueue([{ id: 't', type: 'todo', text: 'x', timestamp: soon }]);
  app.setQueue(['t']); await app.run('consumeNativeWidgetToggles()');
  assert.strictEqual(app.run("db.entries[0].archived"), true);
});

test('widget items carry the timestamp they show', () => {
  let sent = null;
  const app = loadApp({ capacitor: nativeCapacitor({ AldenWidget: { syncWidgetData: a => { sent = a; }, scheduleNotifications() {} } }) });
  app.ctx.__seed = [{ id: 'a', type: 'todo', text: 'x', timestamp: new Date().toISOString() }];
  app.run('db.entries = __seed.map(e => makeDemoEntry(e)); syncNativeWidget();');
  const item = JSON.parse(sent.entries).find(e => e.id === 'a');
  assert.strictEqual(item.ts, app.run('db.entries[0].timestamp'));
});

test('the add-widget screen shows the widget itself, not just the app icon', () => {
  const fs = require('node:fs'), path = require('node:path');
  const res = path.join(__dirname, '..', 'android/app/src/main/res');
  const read = f => fs.readFileSync(path.join(res, f), 'utf8');
  const info = read('xml/alden_widget_info.xml');
  assert.match(info, /previewLayout="@layout\/alden_widget_preview"/);
  assert.match(info, /previewImage="@drawable\/alden_widget_preview"/);
  assert.ok(fs.existsSync(path.join(res, 'drawable-nodpi/alden_widget_preview.png')));
  const preview = read('layout/alden_widget_preview.xml');
  assert.match(preview, /Ramen with Maya/);
  // Launchers draw it as RemoteViews: other view types make the preview fail.
  const tags = new Set([...preview.matchAll(/<([A-Z]\w+)/g)].map(m => m[1]));
  for (const t of tags) assert.ok(['LinearLayout', 'FrameLayout', 'TextView', 'ImageView', 'ImageButton'].includes(t), t);
});

test('a "Completed" row the widget made opens the log the app wrote for it', async () => {
  const app = appWithQueue([{ id: 't', type: 'todo', text: 'x', timestamp: soon }]);
  app.run('db.settings.autoLogTodo = true; saveDB();');
  app.setQueue([{ id: 't', done: true, ts: soon }]); await app.run('consumeNativeWidgetToggles()');
  app.run("globalThis.__opened = null; openOverlayForEdit = id => { __opened = id; }; handleWidgetLaunchAction({ action: 'edit', entryId: 'completed:t', overlayOnly: true });");
  assert.strictEqual(app.run('__opened'), app.run("db.entries.find(e => e.id === 't').completedLogId"));
});
