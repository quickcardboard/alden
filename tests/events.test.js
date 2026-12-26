const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const json = (run, code) => JSON.parse(run(`JSON.stringify(${code})`));
const read = (run, text, mode = 'auto') => json(run, `(p => [p.type, p.isFuture])(parseEntry(${JSON.stringify(text)}, makeComposerState('${mode}')))`);

test('an event is a log to come; something to do about it is a to-do', () => {
  const { run } = loadApp();
  const events = ['Dentist Tuesday 2pm', 'Hockey game with Sam Friday', "Maya's birthday party Saturday 7pm", 'Flight to Toronto Jan 5 at 8am', 'Team meeting Monday', 'Biscuit vet appointment Monday', 'Dinner Friday at 7 with Maya'];
  const tasks = ['Call the dentist Tuesday', 'Book dentist Tuesday', 'Prepare for interview Monday', 'Interview prep Monday', 'Pay for dinner Friday', 'Make dinner Friday', 'Buy wedding gift Friday', 'Wedding gift Friday', 'Party supplies Friday', 'Birthday cake Friday', 'Train the dog Friday', 'Plumber Monday 3pm', 'Rent Jan 1', 'Dentist every Monday'];
  assert.deepStrictEqual(events.filter(t => read(run, t).join() !== 'log,true'), []);
  assert.deepStrictEqual(tasks.filter(t => read(run, t).join() !== 'todo,true'), []);
  assert.deepStrictEqual(read(run, 'Dentist Tuesday', 'todo'), ['todo', true], 'To-Do picked by hand');
  assert.deepStrictEqual(read(run, 'Pay rent Friday', 'log'), ['log', true], 'Log picked by hand');
});

test('when its time passes an event is an ordinary log, never overdue', () => {
  const { run } = loadApp();
  run("db = defaultData(); db.entries = [makeDemoEntry({ id: 'e', type: 'log', text: 'Dentist', isFuture: true, timestamp: new Date(Date.now() - 6e4).toISOString() })]; settleDueTodos(db.entries)");
  assert.deepStrictEqual(json(run, '[db.entries[0].isFuture, isOverdueTodo(db.entries[0])]'), [false, false]);
});

const HOLIDAY = "{ id: 'h', type: 'todo', text: 'Boxing <Day>', fromCalendar: true, gcalInstanceKey: '1_1', hasTime: false, isFuture: true, timestamp: new Date(new Date().setHours(9, 0, 0, 0)).toISOString() }";

test('calendar entries from older versions become logs; one made a to-do stays one', () => {
  const { run } = loadApp();
  const type = more => run(`(e => e.type)(eventsToLogs(makeDemoEntry(Object.assign(${HOLIDAY}, ${more}))))`);
  assert.strictEqual(type('{}'), 'log');
  assert.strictEqual(type('{ madeTodo: true }'), 'todo');
  assert.strictEqual(type("{ archived: true }"), 'todo');
  assert.strictEqual(type('{ fromCalendar: false }'), 'todo');
});

test('a backup keeps an event to come', () => {
  const { run } = loadApp();
  assert.deepStrictEqual(json(run, "(e => [e.type, e.isFuture])(normalizeRestoredEntry({ id: 'x', type: 'log', isFuture: true, text: 'Dentist', timestamp: new Date(Date.now() + 9e8).toISOString() }, 0, Date.now()))"), ['log', true]);
});

test('a holiday stands beside the date, escaped, and opens as a row', () => {
  const { run, getEl } = loadApp();
  run(`db = defaultData(); db.settings.timelineFutureCount = 10; db.entries = [eventsToLogs(makeDemoEntry(${HOLIDAY})), makeDemoEntry({ id: 'd', type: 'log', text: 'Dentist', isFuture: true, timestamp: new Date(Date.now() + 9e8).toISOString() })]; state.appTab = 'timeline'; renderRailFeed()`);
  const list = () => getEl('timeline-list').innerHTML;
  assert.match(list(), /TODAY<\/span>\s*<button[^>]*ql-day-events[^>]*>Boxing &lt;Day&gt;</);
  assert.doesNotMatch(list(), /Later today|data-entry-id="h"|id="row-[^"]*h"/);
  assert.match(list(), /ql-dot-ahead/);
  const rows = () => (list().match(/Boxing &lt;Day&gt;/g) || []).length;
  const tucked = rows();
  run('toggleDayEvents(toLocalDateKey(new Date()))');
  assert.ok(rows() > tucked, 'its row is there to change or remove');
});

test('an event goes to the calendar; what is written about it afterwards does not', async () => {
  const sent = [];
  const a = loadApp({ capacitor: nativeCapacitor({ AldenCalendar: { checkCalendarPermission: async () => ({ granted: true }), upsertEvent: async e => { sent.push(e); return { eventId: '7' }; } } }) });
  a.run("db = defaultData(); db.settings.gcal = { ...db.settings.gcal, connected: true, syncFutureTodos: true }; db.entries = [makeDemoEntry({ id: 'e', type: 'log', text: 'Dentist', isFuture: true, timestamp: new Date(Date.now() + 9e8).toISOString() })]");
  await a.run('sendToCalendar("e")');
  assert.strictEqual(sent.length, 1);
  a.run("db.entries[0].isFuture = false; db.entries[0].text = 'Dentist. Two fillings, ouch'");
  await a.run('syncEntryToNativeCalendar(db.entries[0])');
  assert.strictEqual(await a.run('sendUnsent()'), 0);
  assert.strictEqual(sent.length, 1);
});
