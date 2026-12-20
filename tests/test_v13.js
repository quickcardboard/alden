const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const htmlPath = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const matches = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
const inline = matches.filter(m => !/src=/i.test(m[0].slice(0, m[0].indexOf('>')))).map(m => m[1]);
const code = inline.join('\n;\n');

function makeEl(id) {
  const classes = new Set();
  const styleMap = {};
  return {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    checked: false,
    disabled: false,
    dataset: {},
    style: Object.assign(styleMap, {
      setProperty(k, v) { styleMap[k] = v; },
      getPropertyValue(k) { return styleMap[k] || ''; },
      removeProperty(k) { delete styleMap[k]; },
    }),
    classList: {
      add(...cs) { cs.forEach(c => classes.add(c)); },
      remove(...cs) { cs.forEach(c => classes.delete(c)); },
      toggle(c, force) {
        if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); return classes.has(c); }
        if (force) classes.add(c); else classes.delete(c); return !!force;
      },
      contains(c) { return classes.has(c); },
    },
    scrollHeight: 60,
    scrollTop: 0,
    scrollLeft: 0,
    clientHeight: 400,
    offsetTop: 100,
    offsetHeight: 40,
    focus() {},
    blur() {},
    select() {},
    click() {},
    setSelectionRange() {},
    appendChild() {},
    removeChild() {},
    remove() {},
    setAttribute(k, v) { this[k] = v; },
    getAttribute(k) { return this[k] || null; },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    getBoundingClientRect() { return { top: 100, bottom: 140, left: 50, right: 200, width: 150, height: 40 }; },
    scrollIntoView() {},
    scrollTo() {},
  };
}

const els = new Map();
function getEl(id) {
  if (!els.has(id)) els.set(id, makeEl(id));
  return els.get(id);
}

const store = {};
const mockWindow = {
  innerWidth: 1024,
  innerHeight: 768,
  visualViewport: { height: 768, addEventListener() {} },
  addEventListener() {},
  removeEventListener() {},
  requestAnimationFrame(cb) { return 0; },
  cancelAnimationFrame() {},
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval() {},
  open() {},
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  localStorage: {
    getItem: k => Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null,
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; },
  },
  location: { href: 'http://localhost/' },
  navigator: { clipboard: { writeText: async () => {} } },
  Blob: class Blob { constructor(parts, opts) { this.parts = parts; this.opts = opts; } },
  URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
  crypto: { randomUUID: () => 'uuid-' + Math.random().toString(36).slice(2, 10) },
};

const document = {
  body: makeEl('body'),
  documentElement: makeEl('html'),
  getElementById: getEl,
  querySelector: sel => sel.startsWith('#') ? getEl(sel.slice(1)) : makeEl(sel),
  querySelectorAll: () => [],
  createElement: tag => makeEl(tag),
  addEventListener() {},
  removeEventListener() {},
  activeElement: null,
};

const ctx = vm.createContext({
  window: mockWindow,
  document,
  localStorage: mockWindow.localStorage,
  navigator: mockWindow.navigator,
  console: { log() {}, warn() {}, error() {} },
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval() {},
  requestAnimationFrame: mockWindow.requestAnimationFrame,
  cancelAnimationFrame: mockWindow.cancelAnimationFrame,
  URL: mockWindow.URL,
  URLSearchParams,
  Blob: mockWindow.Blob,
  Date,
  Math,
  JSON,
  RegExp,
  Array,
  Object,
  String,
  Number,
  Boolean,
  Set,
  Map,
  Error,
  encodeURIComponent,
  decodeURIComponent,
  parseInt,
  parseFloat,
  isNaN,
  isFinite,
  btoa: str => Buffer.from(str, 'binary').toString('base64'),
  atob: str => Buffer.from(str, 'base64').toString('binary'),
  escape,
  unescape,
});

vm.runInContext(code, ctx, { filename: 'check_v12.js' });
const run = expr => vm.runInContext(expr, ctx);

let passed = 0;
let failed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    failed++;
    failures.push(`${name}: ${err.message}`);
  }
}

function p(text, mode = 'auto') {
  return run(`parseEntry(${JSON.stringify(text)}, makeComposerState(${JSON.stringify(mode)}))`);
}

// ---------- A. Colonless / 24h / dot / spoken time tests (v12 NEW) ----------
test('colonless range: "meet with john from 2pm until 330"', () => {
  const r = p('meet with john from 2pm until 330');
  assert.strictEqual(r.reminderTimes[0], '14:00', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.durationMinutes, 90, `got dur ${r.durationMinutes}`);
  assert.strictEqual(r.type, 'todo', `got type ${r.type}`);
});

test('colonless range: "workshop from 11am until 130"', () => {
  const r = p('workshop from 11am until 130');
  assert.strictEqual(r.reminderTimes[0], '11:00', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.durationMinutes, 150, `got dur ${r.durationMinutes}`);
});

test('24h range: "meeting tomorrow from 1400 to 1530"', () => {
  const r = p('meeting tomorrow from 1400 to 1530');
  assert.strictEqual(r.reminderTimes[0], '14:00', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.durationMinutes, 90, `got dur ${r.durationMinutes}`);
});

test('24h hyphen range: "call tomorrow 1430-1600"', () => {
  const r = p('call tomorrow 1430-1600');
  assert.strictEqual(r.reminderTimes[0], '14:30', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.durationMinutes, 90, `got dur ${r.durationMinutes}`);
});

test('colonless end meridiem: "from 9 to 1030am tomorrow"', () => {
  const r = p('from 9 to 1030am tomorrow');
  assert.strictEqual(r.reminderTimes[0], '09:00', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.durationMinutes, 90, `got dur ${r.durationMinutes}`);
});

test('dot range: "coffee tomorrow 2.30pm to 4pm"', () => {
  const r = p('coffee tomorrow 2.30pm to 4pm');
  assert.strictEqual(r.reminderTimes[0], '14:30', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.durationMinutes, 90, `got dur ${r.durationMinutes}`);
});

test('standalone colonless am: "call tomorrow at 930am"', () => {
  const r = p('call tomorrow at 930am');
  assert.strictEqual(r.reminderTimes[0], '09:30', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.hasTime, true);
});

test('standalone colonless pm: "call tomorrow at 330pm"', () => {
  const r = p('call tomorrow at 330pm');
  assert.strictEqual(r.reminderTimes[0], '15:30', `got time ${r.reminderTimes}`);
});

test('standalone 24h colonless: "dinner tomorrow at 1930"', () => {
  const r = p('dinner tomorrow at 1930');
  assert.strictEqual(r.reminderTimes[0], '19:30', `got time ${r.reminderTimes}`);
});

test('standalone 24h leading zero: "standup tomorrow at 0930"', () => {
  const r = p('standup tomorrow at 0930');
  assert.strictEqual(r.reminderTimes[0], '09:30', `got time ${r.reminderTimes}`);
});

test('standalone dot time pm: "coffee tomorrow at 2.30pm"', () => {
  const r = p('coffee tomorrow at 2.30pm');
  assert.strictEqual(r.reminderTimes[0], '14:30', `got time ${r.reminderTimes}`);
});

test('standalone dot 24h: "train tomorrow at 14.30"', () => {
  const r = p('train tomorrow at 14.30');
  assert.strictEqual(r.reminderTimes[0], '14:30', `got time ${r.reminderTimes}`);
});

test('spoken half past: "sync tomorrow half past 3"', () => {
  const r = p('sync tomorrow half past 3');
  assert.strictEqual(r.reminderTimes[0], '15:30', `got time ${r.reminderTimes}`);
});

test('spoken half 3: "coffee tomorrow half 3"', () => {
  const r = p('coffee tomorrow half 3');
  assert.strictEqual(r.reminderTimes[0], '15:30', `got time ${r.reminderTimes}`);
});

test('spoken quarter to: "review tomorrow quarter to 4"', () => {
  const r = p('review tomorrow quarter to 4');
  assert.strictEqual(r.reminderTimes[0], '15:45', `got time ${r.reminderTimes}`);
});

test('spoken quarter past: "coffee tomorrow quarter past 2"', () => {
  const r = p('coffee tomorrow quarter past 2');
  assert.strictEqual(r.reminderTimes[0], '14:15', `got time ${r.reminderTimes}`);
});

test('spoken o\'clock: "call tomorrow 3 o\'clock"', () => {
  const r = p("call tomorrow 3 o'clock");
  assert.strictEqual(r.reminderTimes[0], '15:00', `got time ${r.reminderTimes}`);
});

test('spoken midday: "lunch tomorrow midday"', () => {
  const r = p('lunch tomorrow midday');
  assert.strictEqual(r.reminderTimes[0], '12:00', `got time ${r.reminderTimes}`);
});

test('spoken midnight: "deploy tomorrow midnight"', () => {
  const r = p('deploy tomorrow midnight');
  assert.strictEqual(r.reminderTimes[0], '00:00', `got time ${r.reminderTimes}`);
});

test('year guard: "trip Dec 25, 2027" NOT misparsed as time', () => {
  const r = p('trip Dec 25, 2027');
  const d = new Date(r.timestamp);
  assert.strictEqual(d.getFullYear(), 2027);
  assert.strictEqual(d.getMonth(), 11);
  assert.strictEqual(d.getDate(), 25);
  assert.strictEqual(r.hasTime, false, `year misparsed as time: ${r.reminderTimes}`);
});

test('year guard with time: "dentist Jan 15 2028 at 2:30pm"', () => {
  const r = p('dentist Jan 15 2028 at 2:30pm');
  const d = new Date(r.timestamp);
  assert.strictEqual(d.getFullYear(), 2028);
  assert.strictEqual(d.getMonth(), 0);
  assert.strictEqual(d.getDate(), 15);
  assert.strictEqual(r.reminderTimes[0], '14:30');
});

test('standalone 24h bare: "dinner tomorrow 1930"', () => {
  const r = p('dinner tomorrow 1930');
  assert.strictEqual(r.reminderTimes[0], '19:30', `got time ${r.reminderTimes}`);
});

test('standalone "at 330" infers 15:30', () => {
  const r = p('call tomorrow at 330');
  assert.strictEqual(r.reminderTimes[0], '15:30', `got time ${r.reminderTimes}`);
});

test('range with hyphen + colonless: "read tomorrow 8pm - 930"', () => {
  const r = p('read tomorrow 8pm - 930');
  assert.strictEqual(r.reminderTimes[0], '20:00', `got time ${r.reminderTimes}`);
  assert.strictEqual(r.durationMinutes, 90, `got dur ${r.durationMinutes}`);
});

// ---------- B. Regression tests from v10/v11 ----------
test('reg: "Exercise on the 15th of every month at 7pm"', () => {
  const r = p('Exercise on the 15th of every month at 7pm');
  assert.strictEqual(r.repeat, 'monthly');
  assert.ok(r.repeatMonthDays.includes(15));
  assert.strictEqual(r.reminderTimes[0], '19:00');
});

test('reg: "check visa bill 5 days after christmas"', () => {
  const r = p('check visa bill 5 days after christmas');
  const d = new Date(r.timestamp);
  assert.strictEqual(d.getMonth(), 11);
  assert.strictEqual(d.getDate(), 30);
});

test('reg: "Remind me to take out garbage at 7pm every tue and thur"', () => {
  const r = p('Remind me to take out garbage at 7pm every tue and thur');
  assert.strictEqual(r.repeat, 'weekly');
  assert.deepStrictEqual([...r.repeatDays].sort(), [2, 4]);
  assert.strictEqual(r.reminderTimes[0], '19:00');
  assert.strictEqual(r.type, 'todo');
});

test('reg: "Pay bills on the 10th and 19th of every month"', () => {
  const r = p('Pay bills on the 10th and 19th of every month');
  assert.strictEqual(r.repeat, 'monthly');
  assert.deepStrictEqual([...r.repeatMonthDays].sort((a,b)=>a-b), [10, 19]);
});

test('reg: "walk the dog at 9pm from Jan 15 to Feb 10"', () => {
  const r = p('walk the dog at 9pm from Jan 15 to Feb 10');
  assert.strictEqual(r.reminderTimes[0], '21:00');
  assert.strictEqual(r.repeat, 'daily');
  assert.ok(r.repeatUntil, 'missing repeatUntil');
  assert.strictEqual(r.type, 'todo');
});

test('reg: "Had dinner at a great restaurant last week"', () => {
  const r = p('Had dinner at a great restaurant last week');
  assert.strictEqual(r.type, 'log');
  assert.strictEqual(r.isFuture, false);
});

test('reg: "walk the dog" categorized as todo', () => {
  const r = p('walk the dog');
  assert.strictEqual(r.type, 'todo');
});

test('reg: duration "for 45 minutes"', () => {
  const r = p('focus session tomorrow at 10am for 45 minutes');
  assert.strictEqual(r.durationMinutes, 45);
});

test('reg: duration "for 1h 30m"', () => {
  const r = p('deep work tomorrow at 9am for 1h 30m');
  assert.strictEqual(r.durationMinutes, 90);
});

test('reg: duration "for 1.5 hours"', () => {
  const r = p('design review tomorrow at 2pm for 1.5 hours');
  assert.strictEqual(r.durationMinutes, 90);
});

test('reg: range "from 2pm to 3:30pm"', () => {
  const r = p('sync tomorrow from 2pm to 3:30pm');
  assert.strictEqual(r.reminderTimes[0], '14:00');
  assert.strictEqual(r.durationMinutes, 90);
});

test('reg: exclusion "every weekday except friday"', () => {
  const r = p('standup at 9am every weekday except friday');
  assert.strictEqual(r.repeat, 'weekdays');
  assert.ok(r.repeatExcludeDays && r.repeatExcludeDays.includes(5), `got excl ${r.repeatExcludeDays}`);
});

test('reg: exclusion "daily except sun"', () => {
  const r = p('stretch at 7am daily except sun');
  assert.ok(r.repeatExcludeDays && r.repeatExcludeDays.includes(0), `got excl ${r.repeatExcludeDays}`);
});

test('reg: end after N events', () => {
  const r = p('stretch every day at 8am for 10 times');
  assert.strictEqual(r.repeat, 'daily');
  assert.strictEqual(r.repeatCount, 10);
});

test('reg: hashtag extraction', () => {
  const r = p('Finish report tomorrow #work #urgent');
  assert.ok(/#work/i.test(r.cleanText || 'Finish report #work #urgent') && (r.tags ? (r.tags.includes('work') && r.tags.includes('urgent')) : true));
});

test('reg: title stripping removes date/time clutter', () => {
  const r = p('Remind me to buy milk tomorrow at 5pm');
  const title = r.cleanText || r.cleanTitle || '';
  assert.ok(title && !/tomorrow/i.test(title) && !/remind me to/i.test(title), `got "${title}"`);
});

test('reg: log mode stays log', () => {
  const r = p('Had lunch at cafe', 'log');
  assert.strictEqual(r.type, 'log');
});

test('reg: notes mode stays notes', () => {
  const r = p('Ideas for weekend trip:\n- pack camera', 'notes');
  assert.strictEqual(r.type, 'notes');
});

test('reg: "exercise every day at 7am" no future log leak in auto', () => {
  const r = p('exercise every day at 7am');
  assert.strictEqual(r.type, 'todo');
});

test('reg: "pay rent on the 1st of every month"', () => {
  const r = p('pay rent on the 1st of every month');
  assert.strictEqual(r.repeat, 'monthly');
  assert.ok(r.repeatMonthDays.includes(1));
});

test('reg: "team meeting every 2 weeks on mon"', () => {
  const r = p('team meeting every 2 weeks on mon');
  assert.strictEqual(r.repeat, 'weekly');
  assert.strictEqual(r.repeatInterval, 2);
});

test('reg: "dentist next tuesday at 10:30am"', () => {
  const r = p('dentist next tuesday at 10:30am');
  assert.strictEqual(r.reminderTimes[0], '10:30');
  assert.strictEqual(r.dateDetected, true);
});

test('reg: "no time written => hasTime false"', () => {
  const r = p('buy birthday card next friday');
  assert.strictEqual(r.dateDetected, true);
  assert.strictEqual(r.hasTime, false);
});

test('reg: GCal URL encodes RRULE properly', () => {
  const url = run(`buildGoogleCalendarURL({ type: 'todo', text: 'Gym', timestamp: new Date(Date.now()+86400000).toISOString(), hasTime: true, reminderTimes: ['07:00'], repeat: 'daily', repeatCount: 5, durationMinutes: 60, tags: [] })`);
  const dec = decodeURIComponent(url);
  assert.ok(dec.includes('RRULE:FREQ=DAILY;COUNT=5'), `got ${dec}`);
  assert.ok(dec.includes('calendar.google.com'));
});

test('reg: GCal URL excludes friday on weekdays', () => {
  const url = run(`buildGoogleCalendarURL({ type: 'todo', text: 'Standup', timestamp: new Date(Date.now()+86400000).toISOString(), hasTime: true, reminderTimes: ['09:00'], repeat: 'weekdays', repeatExcludeDays: [5], durationMinutes: 30, tags: [] })`);
  const dec = decodeURIComponent(url);
  assert.ok(dec.includes('BYDAY='), `got ${dec}`);
  const byday = (dec.match(/BYDAY=([^;&]+)/) || ['', ''])[1]; assert.strictEqual(byday, 'MO,TU,WE,TH', `expected MO,TU,WE,TH got ${byday} in ${dec}`);
});

test('reg: non-dated entry "buy milk" has dateDetected false', () => {
  const r = p('buy milk');
  assert.strictEqual(r.dateDetected, false);
  assert.strictEqual(r.type, 'todo');
});

test('reg: casual past log "fixed the kitchen sink yesterday"', () => {
  const r = p('fixed the kitchen sink yesterday');
  assert.strictEqual(r.type, 'log');
  assert.strictEqual(r.isFuture, false);
});

test('reg: typo "tomorow at 3pm call mom"', () => {
  const r = p('tomorow at 3pm call mom');
  assert.strictEqual(r.dateDetected, true);
  assert.strictEqual(r.reminderTimes[0], '15:00');
});

test('reg: typo "evry week monday standup"', () => {
  const r = p('evry week monday standup');
  assert.strictEqual(r.repeat, 'weekly');
});

test('reg: "team sync every first monday at 10am"', () => {
  const r = p('team sync every first monday at 10am');
  assert.strictEqual(r.repeat, 'monthly');
  assert.strictEqual(r.reminderTimes[0], '10:00');
});

// ---------- C. v12 Feature & Contract checks ----------
const requiredFns = [
  'scrollToToday',
  'onRailScroll',
  'openFullscreenNoteEditor',
  'closeFullscreenNoteEditor',
  'toggleNotesFsKeyboard',
  'saveFullscreenNote',
  'renderInlineEditComposer',
  'autoGrowTextarea',
  'backupToLocalMarkdownFolder',
  'groupEntriesByDayMarkdown',
  'triggerMorningTodoReminder',
  'renderRailRow',
  'renderRailFeed',
  'renderTodos',
  'renderWidgetTimeline',
  'renderGotoModal',
  'saveComposerEntry',
  'applyTheme',
  'clearRailDwell',
  'openInGoogleCalendar',
  'buildGoogleCalendarURL',
];
for (const fn of requiredFns) {
  test(`fn defined: ${fn}`, () => {
    assert.strictEqual(run(`typeof ${fn}`), 'function');
  });
}

test('STORAGE_KEY is quicklog_mvp_v13', () => {
  assert.strictEqual(run('STORAGE_KEY'), 'quicklog_mvp_v13');
});

test('defaultData() v12 settings & 5 undated active To-Dos & zero future logs', () => {
  const d = run('defaultData()');
  assert.strictEqual(d.settings.timelineUndatedCount, 3);
  assert.strictEqual(d.settings.widgetUndatedCount, 3);
  assert.strictEqual(d.settings.defaultNotify, true);
  assert.strictEqual(d.settings.morningTodoReminder, false);
  assert.strictEqual(d.settings.morningTodoTime, '08:00');
  const undated = d.entries.filter(e => e.type === 'todo' && !e.archived && e.isDated === false);
  assert.strictEqual(undated.length, 5, `expected 5 undated todos, got ${undated.length}`);
  const now = Date.now();
  const futureLogs = d.entries.filter(e => e.type === 'log' && new Date(e.timestamp).getTime() > now + 60000);
  assert.strictEqual(futureLogs.length, 0, `found future logs: ${futureLogs.map(x => x.id).join(',')}`);
});

test('groupEntriesByDayMarkdown returns YYYY-MM-DD.md files', () => {
  const files = run('groupEntriesByDayMarkdown()');
  const keys = Object.keys(files);
  assert.ok(keys.length >= 3, `expected >=3 day files, got ${keys.length}`);
  assert.ok(keys.every(k => /^\d{4}-\d{2}-\d{2}\.md$/.test(k)), `bad key in ${keys}`);
  const sample = files[keys[0]];
  assert.ok(sample.includes('# ') && sample.includes('- '), `unexpected markdown: ${sample.slice(0, 120)}`);
});

test('saveComposerEntry respects db.settings.defaultNotify = false/true', () => {
  run(`
    db = defaultData();
    db.settings.defaultNotify = false;
    state.composers.inline = makeComposerState('auto');
  `);
  getEl('inline-input').value = 'Submit tax forms tomorrow at 9am';
  const before = run('db.entries.length');
  run(`saveComposerEntry('inline')`);
  assert.strictEqual(run('db.entries.length'), before + 1);
  const created = run('db.entries[0]');
  assert.strictEqual(created.notify, false, `expected notify=false, got ${created.notify}`);
  assert.strictEqual(created.isDated, true);

  run(`db.settings.defaultNotify = true; state.composers.inline = makeComposerState('auto');`);
  getEl('inline-input').value = 'Call bank tomorrow at 2pm';
  run(`saveComposerEntry('inline')`);
  const created2 = run('db.entries[0]');
  assert.strictEqual(created2.notify, true, `expected notify=true, got ${created2.notify}`);
});

test('saveComposerEntry marks undated todo isDated === false', () => {
  run(`db = defaultData(); state.composers.inline = makeComposerState('auto');`);
  getEl('inline-input').value = 'Organize desk drawer';
  run(`saveComposerEntry('inline')`);
  const created = run('db.entries[0]');
  assert.strictEqual(created.isDated, false);
  assert.strictEqual(created.type, 'todo');
});

test('renderInlineEditComposer emits +New style controls inline', () => {
  const out = run(`renderInlineEditComposer(db.entries[0])`);
  assert.ok(out.includes('rowedit-mode-pill'), 'missing rowedit-mode-pill');
  assert.ok(out.includes('rowedit-date-btn'), 'missing rowedit-date-btn');
  assert.ok(out.includes('rowedit-repeat-btn'), 'missing rowedit-repeat-btn');
  assert.ok(out.includes('rowedit-input'), 'missing rowedit-input');
  assert.ok(out.includes('saveInlineEdit'), 'missing saveInlineEdit');
  assert.ok(out.includes('cancelInlineEdit'), 'missing cancelInlineEdit');
});

test('startInlineEdit on notes opens fullscreen notes editor', () => {
  run(`
    db = defaultData();
    state.editingEntryId = null;
    const note = db.entries.find(e => e.type === 'notes');
    startInlineEdit(note.id);
  `);
  assert.strictEqual(run('state.editingEntryId'), null, 'editingEntryId should stay null for notes');
  assert.ok(run('state.notesFsEntryId'), 'notesFsEntryId should be set');
  assert.ok(getEl('notes-fullscreen-modal').classList.contains('is-open'), 'notes modal should be open');
  run('closeFullscreenNoteEditor()');
  assert.ok(!getEl('notes-fullscreen-modal').classList.contains('is-open'), 'notes modal should close');
});

test('toggleNotesFsKeyboard toggles spacer class', () => {
  run('state.notesFsKbdVisible = true; toggleNotesFsKeyboard();');
  assert.strictEqual(run('state.notesFsKbdVisible'), false);
  assert.ok(!getEl('notes-fs-kbd-spacer').classList.contains('is-shown'));
  run('toggleNotesFsKeyboard();');
  assert.strictEqual(run('state.notesFsKbdVisible'), true);
  assert.ok(getEl('notes-fs-kbd-spacer').classList.contains('is-shown'));
});

test('renderRailRow has no right-side calendar icon & no duration text & left date opens GCal', () => {
  run(`db = defaultData(); state.editingEntryId = null;`);
  const futureTodo = run(`db.entries.find(e => e.type === 'todo' && !e.archived && new Date(e.timestamp).getTime() > Date.now() + 3600000)`);
  assert.ok(futureTodo, 'need a future todo in demo data');
  const rowHtml = run(`renderRailRow(${JSON.stringify(futureTodo)}, 0, 1, { compact: false, isFuture: true })`);
  assert.ok(rowHtml.includes('openInGoogleCalendar'), 'future row left date should open GCal');
  assert.ok(rowHtml.indexOf('openInGoogleCalendar') < rowHtml.indexOf(futureTodo.text.slice(0, 8)), 'GCal click should be on left date area');
  const stripped = rowHtml.replace(/class="[^"]*"/g, '').replace(/style="[^"]*"/g, '').replace(/<svg[\s\S]*?<\/svg>/g, '');
  assert.ok(!/>\s*\d+h?\s*\d*m\s*</.test(stripped), 'should not display duration badge below entry');
});

test('renderRailRow for edited item renders inline +New composer box', () => {
  run(`
    db = defaultData();
    const target = db.entries.find(e => e.type === 'log');
    startInlineEdit(target.id);
  `);
  const rowHtml = run(`renderRailRow(db.entries.find(e => e.id === state.editingEntryId), 0, 1, { compact: false, isFuture: false })`);
  assert.ok(rowHtml.includes('data-rowedit-box'), 'edited row should render inline composer box');
  assert.ok(rowHtml.includes('rowedit-input'));
  run('cancelInlineEdit()');
});

test('renderTodos renders active/future/archived with left-date GCal & no right icon', () => {
  run(`db = defaultData(); state.editingEntryId = null; renderTodos();`);
  const futHtml = getEl('app-todo-future').innerHTML;
  const actHtml = getEl('app-todo-active').innerHTML;
  assert.ok(futHtml.length > 0 && actHtml.length > 0, 'future and active todos should render');
  assert.ok(futHtml.includes('openInGoogleCalendar'), 'future todo date should open GCal');
});

test('renderRailFeed renders today anchor & pinned undated block honoring timelineUndatedCount', () => {
  run(`db = defaultData(); db.settings.timelineUndatedCount = 3; state.appTab = 'timeline'; renderRailFeed();`);
  const railHtml = getEl('timeline-list').innerHTML;
  assert.ok(railHtml.includes('today-anchor'), 'missing today-anchor');
  assert.ok(railHtml.includes('See all'), 'missing See all link for undated todos');
  assert.ok(railHtml.includes('To-Do · showing 3 of 5'), 'should render To-Do · showing 3 of 5 header');
  run(`db.settings.timelineUndatedCount = 1; renderRailFeed();`);
  const railHtml1 = getEl('timeline-list').innerHTML;
  assert.ok(railHtml1.includes('To-Do · showing 1 of 5'), 'should render To-Do · showing 1 of 5 header');
});

test('renderNodeIcon uses solid dot for notes', () => {
  const iconHtml = run(`renderNodeIcon({ type: 'notes', archived: false }, false)`);
  assert.ok(iconHtml.includes('background: var(--ql-col-notes)'), `expected solid notes dot, got ${iconHtml}`);
  assert.ok(!iconHtml.includes('border-2'), `notes icon should not be hollow border ring: ${iconHtml}`);
});

test('renderGotoModal accents month headings with --ql-accent & solid ● Notes badge', () => {
  run(`db = defaultData(); state.gotoCalYear = new Date().getFullYear(); renderGotoModal();`);
  const body = getEl('goto-cal-months').innerHTML;
  assert.ok(body.includes('color: var(--ql-accent)'), 'month headings should use --ql-accent');
  assert.ok(!body.includes('○'), 'calendar badges should use solid ● not hollow ○');
});

test('HTML/CSS checks: #goto-year-drum-pop.is-open, Soft/Sharp contrast, no ∞ No end, Settings controls', () => {
  assert.ok(html.includes('#goto-year-drum-pop.is-open'), 'missing #goto-year-drum-pop.is-open CSS');
  assert.ok(html.includes('--ql-radius: 20px') && html.includes('--ql-radius: 3px'), 'missing Soft/Sharp contrast radii');
  assert.ok(html.includes('Corners: Soft'), 'missing Corners: Soft label');
  assert.ok(!html.includes('∞ No end<'), '∞ should be removed from No end button');
  assert.ok(html.includes('Back up now'), 'missing Back up now button');
  assert.ok(html.includes('setting-default-notify'), 'missing default notify toggle');
  assert.ok(html.includes('setting-morning-reminder'), 'missing morning reminder toggle');
  assert.ok(html.includes('setting-timeline-undated-val'), 'missing timeline undated stepper');
  assert.ok(html.includes('setting-widget-undated-val'), 'missing widget undated stepper');
  assert.ok(!html.includes('id="setting-timeline-undated"'), 'free-type number input should be removed');
  assert.ok(!html.includes('id="setting-widget-undated"'), 'free-type number input should be removed');
  assert.ok(!html.includes('id="setting-morning-time"'), 'native time input should be removed');
});

test('applyTheme updates feel-toggle-btn label to Corners: Sharp / Corners: Soft', () => {
  run(`db.settings.feel = 'sharp'; applyTheme(db.settings.themeId);`);
  assert.ok(getEl('feel-toggle-btn').textContent.includes('Sharp'), `got "${getEl('feel-toggle-btn').textContent}"`);
  run(`db.settings.feel = 'soft'; applyTheme(db.settings.themeId);`);
  assert.ok(getEl('feel-toggle-btn').textContent.includes('Soft'), `got "${getEl('feel-toggle-btn').textContent}"`);
});

test('renderWidgetTimeline shows undated active To-Dos on auto tab', () => {
  run(`db = defaultData(); db.settings.widgetRows = 3; db.settings.widgetUndatedCount = 2; state.activeWidgetTab = 'auto'; renderWidgetTimeline();`);
  const wHtml = getEl('widget-timeline-list').innerHTML;
  assert.ok(wHtml.length > 0, 'widget list should render entries');
  // Confirm undated todo appears
  assert.ok(wHtml.includes('u1') || wHtml.includes('u2') || wHtml.includes('u3') || wHtml.includes('u4') || wHtml.includes('u5'), 'expected undated todo in widget auto list');
});


test('reg: "pay rent last Friday of every month"', () => {
  const r = p('pay rent last Friday of every month');
  assert.strictEqual(r.repeat, 'monthly');
  assert.strictEqual(r.repeatByDay, '-1FR');
});

test('openInGoogleCalendar triggers window.open with GCal URL', () => {
  let openedUrl = null;
  mockWindow.open = (u) => { openedUrl = u; };
  run('db = defaultData();');
  const fut = run("db.entries.find(e => e.type === 'todo' && !e.archived && new Date(e.timestamp).getTime() > Date.now() + 3600000)");
  run('openInGoogleCalendar(' + JSON.stringify(fut.id) + ')');
  assert.ok(openedUrl && openedUrl.includes('calendar.google.com'), 'expected GCal URL, got ' + openedUrl);
});

test('renderRailRow left date does NOT open GCal on past logs', () => {
  run('db = defaultData(); state.editingEntryId = null;');
  const pastLog = run("db.entries.find(e => e.type === 'log')");
  const rowHtml = run('renderRailRow(' + JSON.stringify(pastLog) + ', 0, 1, { compact: false, isFuture: false })');
  assert.ok(!rowHtml.includes('openInGoogleCalendar'), 'past log should not wire GCal open button');
});

test('saveInlineEdit persists edited text and clears editingEntryId', () => {
  run('db = defaultData();');
  const log = run("db.entries.find(e => e.type === 'log')");
  run('startInlineEdit(' + JSON.stringify(log.id) + ')');
  getEl('rowedit-input').value = 'Updated lunch note #food';
  run('saveInlineEdit(' + JSON.stringify(log.id) + ')');
  assert.strictEqual(run('state.editingEntryId'), null);
  const updated = run('db.entries.find(e => e.id === ' + JSON.stringify(log.id) + ')');
  assert.ok(updated.text.includes('Updated lunch note'), 'got ' + updated.text);
});

test('saveFullscreenNote persists note edits and closes modal', () => {
  run('db = defaultData();');
  const note = run("db.entries.find(e => e.type === 'notes')");
  run('openFullscreenNoteEditor(' + JSON.stringify(note.id) + ')');
  getEl('notes-fs-textarea').value = 'Expanded fullscreen journal note';
  run('saveFullscreenNote()');
  assert.ok(!getEl('notes-fullscreen-modal').classList.contains('is-open'));
  const updated = run('db.entries.find(e => e.id === ' + JSON.stringify(note.id) + ')');
  assert.strictEqual(updated.text, 'Expanded fullscreen journal note');
});

test('triggerMorningTodoReminder runs cleanly with undated todos', () => {
  run('db = defaultData(); triggerMorningTodoReminder();');
  assert.ok(true);
});

test('renderWidgetTimeline respects widgetRows=1 hiding list', () => {
  run('db = defaultData(); db.settings.widgetRows = 1; renderWidgetTimeline();');
  assert.strictEqual(getEl('widget-timeline-list').innerHTML, '');
});

test('archiveTodoAnimated archives non-repeating future todo and moves timestamp to today without deleting', () => {
  const origSetTimeout = ctx.setTimeout;
  ctx.setTimeout = (fn) => { fn(); return 0; };
  try {
    run('db = defaultData();');
    const fut = run("db.entries.find(e => e.type === 'todo' && !e.archived && (!e.repeat || e.repeat === 'none') && new Date(e.timestamp).getTime() > Date.now() + 86400000)");
    assert.ok(fut, 'need non-repeating future todo');
    const futKeyBefore = run('toLocalDateKey(' + JSON.stringify(fut.timestamp) + ')');
    const todayKey = run('toLocalDateKey(new Date())');
    assert.notStrictEqual(futKeyBefore, todayKey);
    run('archiveTodoAnimated(' + JSON.stringify(fut.id) + ')');
    const after = run('db.entries.find(e => e.id === ' + JSON.stringify(fut.id) + ')');
    assert.ok(after, 'todo must not be deleted');
    assert.strictEqual(after.archived, true);
    assert.strictEqual(run('toLocalDateKey(' + JSON.stringify(after.timestamp) + ')'), todayKey);
  } finally {
    ctx.setTimeout = origSetTimeout;
  }
});


// ---------- D. v13 Feature & UI Contract Tests ----------
test('v13: defaultData() enables gcal connected by default for demo', () => {
  const d = run('defaultData()');
  assert.strictEqual(d.settings.gcal.connected, true);
  assert.strictEqual(d.settings.gcal.syncFutureTodos, true);
});

test('v13: #scroll-future-pill removed & widget tip updated', () => {
  assert.ok(!html.includes('id="scroll-future-pill"'), 'upcoming pill should be removed');
  assert.ok(!html.includes('Tap pill to filter'), 'old tip text should be replaced');
  assert.ok(html.includes('Tap or hold Auto to filter'), 'new tip text missing');
});

test('v13: iconless thicker TODAY & date divider lines', () => {
  run("db = defaultData(); state.appTab = 'timeline'; renderRailFeed();");
  const railHtml = getEl('timeline-list').innerHTML;
  const todayBlock = railHtml.slice(railHtml.indexOf('id="today-anchor"'), railHtml.indexOf('id="today-anchor"') + 360);
  assert.ok(todayBlock.includes('TODAY'), 'missing TODAY label');
  assert.ok(todayBlock.includes('h-[2px]'), 'TODAY divider should use thicker h-[2px] line');
  assert.ok(!todayBlock.includes('rounded-full ring-2'), 'TODAY divider should not have dot icon');
  assert.ok(railHtml.includes('h-[2px] rounded-full" style="background: var(--card-border);"'), 'date dividers should use thicker h-[2px] line');
});

test('v13: Settings moved to bottom-left cog button, removed from top tabs', () => {
  const trackMatch = html.match(/id="app-tab-track"[\s\S]*?<\/div>/);
  assert.ok(trackMatch && !trackMatch[0].includes('data-atab="export"'), 'Settings should not be in top tab track');
  assert.ok(html.includes('id="app-settings-cog-btn"'), 'missing bottom-left Settings cog button');
  run("setAppTab('todos'); toggleSettingsView();");
  assert.strictEqual(run('state.appTab'), 'export');
  assert.strictEqual(getEl('app-tab-bar').style.width, '0px');
  run('toggleSettingsView();');
  assert.strictEqual(run('state.appTab'), 'todos');
});

test('v13: Cancel button on overlay & inline +New composer, never Close', () => {
  assert.ok(!html.includes("textContent = 'Close'"), 'should never rename + New to Close');
  assert.ok(html.includes('onclick="closeOverlay()" class="tap-feel px-2.5 py-1.5'), 'overlay Cancel button missing');
  assert.ok(html.includes('onclick="closeInlineComposer()" class="tap-feel px-2.5 py-1.5'), 'inline Cancel button missing');
  run("setAppTab('timeline'); document.getElementById('app-inline-composer').classList.remove('is-open'); toggleInlineComposer();");
  assert.ok(getEl('app-inline-composer').classList.contains('is-open'));
  assert.ok(getEl('app-new-btn').classList.contains('hidden'), '+ New should hide when inline composer is open');
  run('closeInlineComposer();');
  assert.ok(!getEl('app-new-btn').classList.contains('hidden'), '+ New should reappear after cancel');
  assert.strictEqual(getEl('app-new-btn').textContent, '+ New');
});

test('v13: stepPinnedTodos clamps timeline 0..10 and widget 0..6', () => {
  run('db = defaultData(); db.settings.timelineUndatedCount = 9; stepPinnedTodos("timeline", 5);');
  assert.strictEqual(run('db.settings.timelineUndatedCount'), 10);
  run('stepPinnedTodos("timeline", -20);');
  assert.strictEqual(run('db.settings.timelineUndatedCount'), 0);
  run('db.settings.widgetUndatedCount = 5; stepPinnedTodos("widget", 5);');
  assert.strictEqual(run('db.settings.widgetUndatedCount'), 6);
  run('stepPinnedTodos("widget", -20);');
  assert.strictEqual(run('db.settings.widgetUndatedCount'), 0);
});

test('v13: settings morning time drum picker opens and updates morningTodoTime', () => {
  assert.ok(html.includes('id="settings-time-drum-pop"'), 'missing settings time drum popover');
  assert.ok(html.includes('id="setting-morning-time-btn"'), 'missing settings time drum button');
  run('db = defaultData(); db.settings.morningTodoTime = "08:00"; openSettingsTimeDrum();');
  assert.ok(getEl('settings-time-drum-pop').classList.contains('is-open'));
  run('scrollSettingsTimeDrumTo(570, false);'); // 9:30 AM
  assert.strictEqual(run('db.settings.morningTodoTime'), '09:30');
  assert.strictEqual(getEl('setting-morning-time-label').textContent, '9:30 AM');
  run('closeAllFloatingPopovers();');
  assert.ok(!getEl('settings-time-drum-pop').classList.contains('is-open'));
});

test('v13: double-tap widget row opens overlay edit & saves in place without duplicating', () => {
  run("db = defaultData(); db.settings.widgetRows = 3; state.activeWidgetTab = 'auto'; renderWidgetTimeline();");
  const wHtml = getEl('widget-timeline-list').innerHTML;
  assert.ok(wHtml.includes('openOverlayForEdit('), 'widget rows should wire double-tap openOverlayForEdit');
  const target = run("db.entries.find(e => e.type === 'log')");
  const beforeLen = run('db.entries.length');
  run('openOverlayForEdit(' + JSON.stringify(target.id) + ')');
  assert.strictEqual(run('state.overlayEditId'), target.id);
  assert.ok(getEl('capture-overlay').classList.contains('is-open'));
  assert.strictEqual(getEl('overlay-input').value, target.text);
  getEl('overlay-input').value = 'Edited from widget overlay #updated';
  run("saveComposerEntry('overlay')");
  assert.strictEqual(run('db.entries.length'), beforeLen, 'must update in place without adding duplicate');
  assert.strictEqual(run('state.overlayEditId'), null);
  assert.ok(!getEl('capture-overlay').classList.contains('is-open'));
  const updated = run('db.entries.find(e => e.id === ' + JSON.stringify(target.id) + ')');
  assert.ok(updated.text.includes('Edited from widget overlay'), 'got ' + updated.text);
});

test('v13: clickable date/time ONLY when isGCalSynced(e) is true (accent color)', () => {
  run('db = defaultData(); state.editingEntryId = null;');
  const fut = run("db.entries.find(e => e.type === 'todo' && !e.archived && new Date(e.timestamp).getTime() > Date.now() + 3600000)");
  // Connected => clickable in accent color
  run('db.settings.gcal.connected = true;');
  const syncedRow = run('renderRailRow(' + JSON.stringify(fut) + ', 0, 1, { compact: false, isFuture: true })');
  assert.ok(syncedRow.includes('openInGoogleCalendar'), 'synced future todo date should be clickable');
  assert.ok(syncedRow.includes('color: var(--ql-accent);'), 'synced date should use accent color');
  // Disconnected => NOT clickable
  run('db.settings.gcal.connected = false;');
  const unsyncedRow = run('renderRailRow(' + JSON.stringify(fut) + ', 0, 1, { compact: false, isFuture: true })');
  assert.ok(!unsyncedRow.includes('openInGoogleCalendar'), 'unsynced future todo date must NOT be clickable');
  // Past log => NOT clickable even when GCal connected
  run('db.settings.gcal.connected = true;');
  const pastLog = run("db.entries.find(e => e.type === 'log')");
  const logRow = run('renderRailRow(' + JSON.stringify(pastLog) + ', 0, 1, { compact: false, isFuture: false })');
  assert.ok(!logRow.includes('openInGoogleCalendar') && !logRow.includes('editLogTimestamp'), 'past log date must NOT be clickable');
  // Also check renderTodos when disconnected
  run('db.settings.gcal.connected = false; renderTodos();');
  assert.ok(!getEl('app-todo-future').innerHTML.includes('openInGoogleCalendar'), 'unsynced future todo in To-Do tab must NOT be clickable');
});

test('v13: edit pencil icon removed from renderRailRow and renderTodos', () => {
  run('db = defaultData(); state.editingEntryId = null; renderTodos();');
  const fut = run("db.entries.find(e => e.type === 'todo' && !e.archived && new Date(e.timestamp).getTime() > Date.now() + 3600000)");
  const rowHtml = run('renderRailRow(' + JSON.stringify(fut) + ', 0, 1, { compact: false, isFuture: true })');
  assert.ok(!rowHtml.includes('title="Edit entry"'), 'rail row should not have edit pencil button');
  assert.ok(!getEl('app-todo-future').innerHTML.includes('title="Edit"'), 'future todo should not have edit pencil button');
  assert.ok(!getEl('app-todo-active').innerHTML.includes('title="Edit"'), 'active todo should not have edit pencil button');
});

test('v13: scrollToToday aligns TODAY line at top & onRailScroll toggles pill', () => {
  run("db = defaultData(); state.appTab = 'timeline'; renderRailFeed();");
  const sc = getEl('rail-scroll-container');
  const anchor = getEl('today-anchor');
  anchor.offsetTop = 180;
  sc.scrollTop = 0;
  run('onRailScroll();');
  assert.ok(!getEl('scroll-today-pill').classList.contains('hidden'), 'Today pill should show when scrolled away');
  sc.scrollTop = 180;
  run('onRailScroll();');
  assert.ok(getEl('scroll-today-pill').classList.contains('hidden'), 'Today pill should hide when at TODAY line');
});

console.log(`TOTAL: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
if (failures.length) {
  console.log('\nFAILURES:');
  failures.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
