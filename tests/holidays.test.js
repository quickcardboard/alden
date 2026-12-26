// Holidays and other all-day events in Vancouver, where midnight UTC is the
// afternoon before. The clock is stopped at Friday 25 December 2026, 11:30 there.
process.env.TZ = 'America/Vancouver';
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

let now = Date.UTC(2026, 11, 25, 19, 30);
const BOXING = Date.UTC(2026, 11, 26), DAY = 86400e3;
class FixedDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(now); }
  static now() { return now; }
}
const KEY = loadApp().run('STORAGE_KEY');
const old = (more = {}) => ({
  id: `gcal_9_${BOXING}`, type: 'todo', text: 'Boxing Day', timestamp: new Date(BOXING).toISOString(), hasTime: false, isDated: true,
  isFuture: true, archived: false, repeat: 'none', fromCalendar: true, gcalEventId: '9', gcalCalendarId: '1', gcalInstanceKey: `9_${BOXING}`, ...more,
});
function open(entries, plugins = {}, settings = {}) {
  const app = loadApp({ storage: { [KEY]: JSON.stringify({ entries, settings }) }, globals: { Date: FixedDate }, capacitor: nativeCapacitor(plugins) });
  app.days = () => JSON.parse(app.run("JSON.stringify(db.entries.map(e => [e.text, formatDateKeyLabel(toLocalDateKey(e.timestamp)), e.isFuture]))"));
  return app;
}

test('a holiday saved by an old version moves to its own day, without a sync', () => {
  assert.deepStrictEqual(open([old()]).days(), [['Boxing Day', 'Tomorrow', true]]);
  assert.deepStrictEqual(open([old({ isFuture: false })]).days(), [['Boxing Day', 'Tomorrow', true]], 'also one already taken for past');
  assert.strictEqual(open([old({ archived: true, isFuture: false })]).days()[0][2], false, 'a finished one stays finished');
});

test('the widget says Tomorrow, not Later today', () => {
  let sent = null;
  const app = open([old()], { AldenWidget: { syncWidgetData: async d => { sent = d; } } });
  app.run('syncNativeWidget()');
  assert.deepStrictEqual(JSON.parse(sent.entries).filter(r => r.isDivider).map(r => r.label), ['Tomorrow', 'Today']);
});

test('a restored backup is put right too', () => {
  const app = open([]);
  app.ctx.__raw = old();
  assert.strictEqual(app.run('formatDateKeyLabel(toLocalDateKey(normalizeRestoredEntry(__raw, 0, Date.now()).timestamp))'), 'Tomorrow');
});

test('a sync afterwards neither moves it nor adds a second one', async () => {
  const app = open([old()], { AldenCalendar: {
    checkCalendarPermission: async () => ({ granted: true }), requestSync: async () => {}, listCalendars: async () => ({ calendars: [] }),
    pullFutureEvents: async () => ({ complete: true, calendars: ['1'], own: [], events: [{ eventId: '9', calendarId: '1', title: 'Boxing Day', startMs: BOXING, endMs: BOXING + DAY, allDay: true }] }),
  } }, { gcal: { connected: true, pullFutureEvents: true, selectedCalendarIds: [] } });
  await app.run('refreshCalendar()');
  assert.deepStrictEqual(app.days(), [['Boxing Day', 'Tomorrow', true]]);
});

test('everything else keeps its time', () => {
  const four = new Date(BOXING).toISOString(); // 4 pm on the 25th
  const app = open([old({ hasTime: true, text: 'timed' }), old({ fromCalendar: false, text: 'own' }), old({ timestamp: '2026-12-26T17:00:00.000Z', text: 'new' })]);
  assert.deepStrictEqual(JSON.parse(app.run('JSON.stringify(db.entries.map(e => e.timestamp))')), [four, four, '2026-12-26T17:00:00.000Z']);
});

test('on the day itself it is under Today, all day long, also when it only arrives then', async t => {
  t.after(() => { now = Date.UTC(2026, 11, 25, 19, 30); });
  for (const hour of [0.5, 10, 23]) {
    now = new Date(2026, 11, 26, 0, hour * 60).getTime();
    for (const entries of [[old()], []]) {
      let sent = null;
      const app = open(entries, { AldenWidget: { syncWidgetData: async d => { sent = d; } }, AldenCalendar: {
        checkCalendarPermission: async () => ({ granted: true }), requestSync: async () => {}, listCalendars: async () => ({ calendars: [] }),
        pullFutureEvents: async () => ({ complete: true, calendars: ['1'], own: [], events: [{ eventId: '9', calendarId: '1', title: 'Boxing Day', startMs: BOXING, endMs: BOXING + DAY, allDay: true }] }),
      } }, { gcal: { connected: true, pullFutureEvents: true, selectedCalendarIds: [] } });
      await app.run('refreshCalendar()');
      app.run('syncNativeWidget()');
      assert.deepStrictEqual(JSON.parse(sent.entries).map(r => r.label || [r.text, r.time, r.isOverdue]), ['Today', ['Boxing Day', 'All day', false]], `${hour}:00`);
    }
  }
});
