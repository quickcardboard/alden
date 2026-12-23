// The phone's calendar: Alden's own events, and the ones that come from it.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const HOUR = 3600e3, DAY = 86400e3;
const at = ms => new Date(Math.ceil(Date.now() / 60e3) * 60e3 + ms);

// A calendar in memory. events: { id: {title, startMs, endMs, allDay, repeats, invited} }
function phone(entries = [], events = {}) {
  const cal = { events, next: 100, writes: [], deletes: [], syncs: 0, granted: true, fail: false };
  const plugin = {
    checkCalendarPermission: async () => ({ granted: cal.granted }),
    listCalendars: async () => ({ calendars: [] }),
    requestSync: async () => { cal.syncs++; },
    deleteEvent: async ({ eventId }) => { cal.deletes.push(eventId); delete cal.events[eventId]; },
    upsertEvent: async (e) => {
      if (cal.fail) throw new Error('no calendar');
      cal.writes.push(e);
      const old = cal.events[e.eventId];
      if (e.eventId && !old) return { gone: true };
      if (e.fromCalendar && (old.repeats || old.invited)) return { refused: true };
      const id = e.eventId || String(cal.next++);
      cal.events[id] = { ...old, title: e.title, description: e.description, startMs: e.startMs, endMs: e.endMs, allDay: e.allDay, repeats: !!e.rrule };
      return { eventId: id };
    },
    pullFutureEvents: async ({ check }) => ({
      complete: true, calendars: ['1'],
      events: Object.entries(cal.events).map(([eventId, e]) => ({ eventId, calendarId: '1', ...e })),
      own: JSON.parse(check || '[]').map(eventId => cal.events[eventId] ? { eventId, ...cal.events[eventId] } : { eventId, gone: true }),
    }),
  };
  const app = loadApp({ capacitor: nativeCapacitor({ AldenCalendar: plugin }) });
  app.ctx.__seed = JSON.parse(JSON.stringify(entries));
  app.run("db.entries = __seed.map(e => makeDemoEntry({ type: 'todo', isFuture: true, isDated: true, ...e })); db.settings.gcal = { connected: true, syncFutureTodos: true, pullFutureEvents: true, selectedCalendarIds: [], hashtagFilter: '' };");
  const all = () => JSON.parse(app.run('JSON.stringify(db.entries)'));
  return { app, cal, all, get: t => all().find(e => e.text === t), refresh: () => app.run('refreshCalendar()') };
}
const ev = (title, ms, more = {}) => ({ title, startMs: +at(ms), endMs: +at(ms) + HOUR, allDay: false, ...more });

test('a to-do that never reached the calendar is sent on the next opening, once', async () => {
  const p = phone([{ id: 'a', text: 'dentist', timestamp: at(DAY).toISOString() }]);
  p.cal.fail = true;
  await p.refresh();
  assert.match(p.app.run('state.calendarStatus.error || ""') + p.app.getEl('gcal-status-line').textContent, /Last checked|no calendar/);
  p.cal.fail = false;
  await Promise.all([p.refresh(), p.refresh(), p.app.run('syncEntryToNativeCalendar(db.entries[0])')]);
  assert.strictEqual(Object.keys(p.cal.events).length, 1);
  assert.strictEqual(p.all().length, 1, 'and it does not come back as a second to-do');
  assert.ok(p.cal.syncs >= 1, 'Google is asked to sync');
});

test("Alden's own event moved or renamed in the calendar: the to-do follows, no copy", async () => {
  const p = phone([{ id: 'a', text: 'dentist', timestamp: at(DAY).toISOString() }]);
  await p.refresh();
  Object.assign(p.cal.events['100'], ev('dentist, new place', 2 * DAY));
  await p.refresh();
  assert.strictEqual(p.all().length, 1);
  assert.strictEqual(p.get('dentist, new place').timestamp, at(2 * DAY).toISOString());
});

test('a link that points at a stranger (backup from another phone) is dropped, not followed', async () => {
  const p = phone([{ id: 'a', text: 'dentist', timestamp: at(DAY).toISOString() }]);
  await p.refresh();
  p.cal.events['100'] = { ...ev('board meeting', 2 * DAY), description: 'agenda' };
  await p.refresh(); await p.refresh();
  assert.strictEqual(p.get('dentist').timestamp, at(DAY).toISOString());
  assert.ok(p.get('board meeting'));
  assert.strictEqual(p.cal.events['100'].title, 'board meeting');
});

test('changed in Alden: Alden wins, and the event is updated', async () => {
  const p = phone([{ id: 'a', text: 'dentist', timestamp: at(DAY).toISOString() }]);
  await p.refresh();
  p.app.run(`db.entries[0].timestamp = '${at(3 * DAY).toISOString()}'`); // the write was lost
  await p.refresh();
  assert.strictEqual(p.cal.events['100'].startMs, +at(3 * DAY));
  assert.strictEqual(p.get('dentist').timestamp, at(3 * DAY).toISOString());
});

test('deleted in the calendar: the to-do stays and is not sent again', async () => {
  const p = phone([{ id: 'a', text: 'dentist', timestamp: at(DAY).toISOString() }]);
  await p.refresh();
  delete p.cal.events['100'];
  await p.refresh(); await p.refresh();
  assert.strictEqual(p.all().length, 1);
  assert.deepStrictEqual(Object.keys(p.cal.events), []);
});

test("a repeating to-do's own days are not pulled back as new to-dos", async () => {
  const p = phone([{ id: 'a', text: 'gym', timestamp: at(DAY).toISOString(), repeat: 'weekdays' }]);
  await p.refresh(); await p.refresh();
  assert.strictEqual(p.all().length, 1);
  assert.match(p.cal.writes[0].rrule, /BYDAY=MO,TU,WE,TH,FR/);
});

test('calendar events: moved ones move, deleted ones go, finished ones stay finished', async () => {
  const p = phone([], { 1: ev('lunch', DAY), 2: ev('movie', DAY), 3: ev('call', DAY) });
  await p.refresh();
  assert.strictEqual(p.all().length, 3);
  p.app.run("{ const e = db.entries.find(e => e.text === 'call'); e.archived = true; e.isFuture = false; e.timestamp = new Date().toISOString(); syncEntryToNativeCalendar(e); }");
  Object.assign(p.cal.events['1'], ev('lunch', 2 * DAY));
  delete p.cal.events['2'];
  await p.refresh();
  assert.deepStrictEqual(p.all().map(e => e.text).sort(), ['call', 'lunch']);
  assert.strictEqual(p.get('lunch').timestamp, at(2 * DAY).toISOString());
  assert.strictEqual(p.get('call').archived, true);
  assert.strictEqual(p.cal.writes.length, 0, 'completing never changes the calendar');
});

test('removing a calendar event here leaves it in the calendar and it stays away; Undo brings it back', async () => {
  const p = phone([], { 1: ev('meeting', DAY, { repeats: true, invited: true }) });
  await p.refresh();
  p.app.run('deleteEntry(db.entries[0].id)');
  await p.refresh();
  assert.strictEqual(p.all().length, 0);
  assert.deepStrictEqual(p.cal.deletes, []);
  p.app.run('triggerToastUndo()');
  await p.refresh();
  assert.strictEqual(p.all().length, 1);
});

test("editing one day of someone's series stays in Alden and is not overwritten", async () => {
  const p = phone([], { 1: ev('meeting', DAY, { repeats: true }) });
  await p.refresh();
  p.app.run("db.entries[0].text = 'meeting (bring slides)'; syncEntryToNativeCalendar(db.entries[0])");
  await p.refresh();
  assert.strictEqual(p.cal.events['1'].title, 'meeting');
  assert.ok(p.get('meeting (bring slides)'));
});

test('an all-day event is on its own day, west of Greenwich too', async () => {
  const d = at(3 * DAY), utc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const p = phone([], { 1: { title: 'holiday', startMs: utc, endMs: utc + DAY, allDay: true } });
  await p.refresh();
  assert.strictEqual(new Date(p.get('holiday').timestamp).toDateString(), d.toDateString());
  assert.strictEqual(p.get('holiday').hasTime, false);
});

test('without permission the reason is shown', async () => {
  const p = phone([]);
  p.cal.granted = false;
  await p.refresh();
  assert.match(p.app.getEl('gcal-status-line').textContent, /not allowed/);
});
