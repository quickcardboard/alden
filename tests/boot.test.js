// The widget overlay must open the composer without rendering the hidden app
// (rendering ~2,000 entries cost ~0.5 s on a throttled phone).
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor, tick } = require('./fakes');

async function boot(launch) {
  const app = loadApp({
    capacitor: nativeCapacitor({ AldenWidget: {
      consumePendingLaunch: async () => launch,
      consumePendingToggles: async () => ({ ids: '[]' }),
      syncWidgetData() {}, scheduleNotifications() {},
    } }),
  });
  for (let i = 0; i < 10; i++) await tick();
  return app;
}

test('widget overlay launch does not render the timeline', async () => {
  const app = await boot({ overlayOnly: true, action: 'new' });
  assert.strictEqual(app.run('state.isOverlayOnly'), true);
  assert.strictEqual(app.getEl('timeline-list').innerHTML || '', '');
});

test('a normal app launch renders the timeline', async () => {
  const app = await boot(null);
  assert.strictEqual(app.run('state.isOverlayOnly'), false);
  assert.ok((app.getEl('timeline-list').innerHTML || '').length > 0);
});
