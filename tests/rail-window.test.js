// The timeline draws recent days only and adds older ones while scrolling.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

// One entry every day for `days` days back, 3 per day.
function appWithHistory(days) {
  const app = loadApp();
  app.ctx.__days = days;
  app.run(`(() => {
    const list = [];
    for (let d = 1; d <= __days; d++) for (let h = 0; h < 3; h++) {
      const t = new Date(); t.setDate(t.getDate() - d); t.setHours(9 + h * 3, 0, 0, 0);
      list.push(makeDemoEntry({ id: 'h' + d + '_' + h, type: 'log', text: 'Day ' + d + ' note ' + h, timestamp: t.toISOString() }));
    }
    db.entries = list; db.settings.autoRollMissedTodos = false; state.railShownDays = 0;
    setAppTab('timeline'); renderRailFeed();
  })()`);
  return app;
}
const dayKeyBack = (app, d) => app.run(`(() => { const t = new Date(); t.setDate(t.getDate() - ${d}); return toLocalDateKey(t); })()`);
const feed = app => app.getEl('timeline-list').innerHTML;

test('a long history renders only the recent days, with a load-more marker', () => {
  const app = appWithHistory(600);
  const html = feed(app);
  assert.ok(html.includes(`day-anchor-${dayKeyBack(app, 1)}`), 'yesterday drawn');
  assert.ok(html.includes(`day-anchor-${dayKeyBack(app, 21)}`), 'three weeks back drawn');
  assert.ok(!html.includes(`day-anchor-${dayKeyBack(app, 60)}`), 'two months back not drawn yet');
  assert.ok(html.includes('id="rail-load-more"'));
  assert.ok(app.run('state.railMore.keys.length') > 500);
});

test('a short history renders completely, without a marker', () => {
  const app = appWithHistory(10);
  assert.ok(feed(app).includes(`day-anchor-${dayKeyBack(app, 10)}`));
  assert.ok(!feed(app).includes('rail-load-more'));
  assert.strictEqual(app.run('state.railMore'), null);
});

test('Go to date far back draws that day', () => {
  const app = appWithHistory(600);
  const key = dayKeyBack(app, 400);
  app.run(`state.jumpedDateKey = '${key}'; renderRailFeed();`);
  assert.ok(feed(app).includes(`day-anchor-${key}`));
});

test('days already loaded stay loaded when the feed redraws', () => {
  const app = appWithHistory(600);
  app.run('state.railShownDays = 90; renderRailFeed();');
  assert.ok(feed(app).includes(`day-anchor-${dayKeyBack(app, 85)}`));
});

test('the To-Do count on the tab stays right while another tab is open', () => {
  const app = loadApp();
  app.run("setAppTab('timeline'); db.entries.push(makeDemoEntry({ id: 'cnt', type: 'todo', text: 'count me', timestamp: new Date().toISOString(), isDated: false })); renderAll();");
  const viaRenderAll = app.getEl('tab-todo-count').textContent;
  app.run("renderTodos();");
  assert.strictEqual(viaRenderAll, app.getEl('tab-todo-count').textContent);
  assert.ok(Number(viaRenderAll) > 0);
});
