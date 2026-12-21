const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const htmlPath = process.argv[2] || path.join(__dirname, '..', 'www', 'index.html');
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

vm.runInContext(code, ctx, { filename: 'www/index.html' });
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

test('STORAGE_KEY is alden_mvp_v15', () => {
  assert.strictEqual(run('STORAGE_KEY'), 'alden_mvp_v15');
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
  assert.ok(html.includes('onclick="closeOverlay()" class="tap-feel h-8 inline-flex items-center px-3'), 'overlay Cancel button missing');
  assert.ok(html.includes('onclick="closeInlineComposer()" class="tap-feel h-8 inline-flex items-center px-3'), 'inline Cancel button missing');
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

test('v13.1: settings morning time picker anchors to 9am, drags to scroll, auto-closes on release', () => {
  assert.ok(html.includes('id="settings-time-drum-pop"'), 'missing settings time drum popover');
  assert.ok(html.includes('onpointerdown="onSettingsMorningTimeDown(event)"'), 'button should use onpointerdown');
  assert.ok(!html.includes('onclick="closeSettingsTimeDrum()"'), 'Done button should be removed from settings drum');
  const listeners = {};
  const origAdd = mockWindow.addEventListener;
  const origRem = mockWindow.removeEventListener;
  const origTO = ctx.setTimeout;
  mockWindow.addEventListener = (ev, fn) => { listeners[ev] = fn; };
  mockWindow.removeEventListener = (ev) => { delete listeners[ev]; };
  ctx.setTimeout = (fn) => { fn(); return 0; };
  try {
    run('db = defaultData(); db.settings.morningTodoTime = "07:00";');
    run('onSettingsMorningTimeDown({ preventDefault(){}, stopPropagation(){}, clientY: 100 });');
    assert.ok(getEl('settings-time-drum-pop').classList.contains('is-open'), 'drum should open on press');
    assert.strictEqual(run('db.settings.morningTodoTime'), '09:00', 'should anchor to 9:00 AM');
    assert.strictEqual(getEl('setting-morning-time-label').textContent, '9:00 AM');
    // Drag down 36px (+2 steps = +60 min => 10:00 AM)
    assert.ok(listeners.pointermove, 'pointermove listener missing');
    listeners.pointermove({ clientY: 136 });
    assert.strictEqual(run('db.settings.morningTodoTime'), '10:00', 'drag down should advance to 10:00 AM');
    assert.strictEqual(getEl('setting-morning-time-label').textContent, '10:00 AM');
    // Drag up 54px from start (-3 steps = -90 min => 7:30 AM)
    listeners.pointermove({ clientY: 46 });
    assert.strictEqual(run('db.settings.morningTodoTime'), '07:30', 'drag up should move to 7:30 AM');
    // Release closes automatically
    listeners.pointerup();
    assert.ok(!getEl('settings-time-drum-pop').classList.contains('is-open'), 'drum should auto-close on release');
  } finally {
    mockWindow.addEventListener = origAdd;
    mockWindow.removeEventListener = origRem;
    ctx.setTimeout = origTO;
  }
});

test('v13.1: gesturesEnabled toggle, settings instructions, and footer hint removed', () => {
  const d = run('defaultData()');
  assert.strictEqual(d.settings.gesturesEnabled, true);
  assert.ok(html.includes('id="setting-gestures-enabled"'), 'missing gestures checkbox');
  assert.ok(html.includes('Swipe → right on a to-do to complete'), 'gesture instructions should be in Settings');
  assert.ok(!html.includes('id="app-footer-hint"'), 'footer swipe hint should be removed');
  let added = 0;
  const fakeEl = { addEventListener: () => { added++; }, classList: { add(){}, remove(){} }, style: {} };
  run('db = defaultData(); db.settings.gesturesEnabled = true;');
  ctx.__fakeEl = fakeEl;
  run('attachSwipe(__fakeEl, "x", true);');
  assert.ok(added > 0, 'attachSwipe should attach listeners when enabled');
  added = 0;
  run('db.settings.gesturesEnabled = false;');
  run('attachSwipe(__fakeEl, "x", true);');
  assert.strictEqual(added, 0, 'attachSwipe must skip listeners when gestures disabled');
  run('renderTodos();');
  assert.ok(!html.includes('id="todo-swipe-hint"'), 'todo-swipe-hint sub-bar should be removed in unified To-Do layout');
});

test('v13.1: restore backup UI, markdown round-trip, and JSON restore', () => {
  assert.ok(html.includes('Restore backup'), 'missing Restore backup button');
  assert.ok(html.includes('id="restore-backup-input"'), 'missing restore file input');
  assert.strictEqual(run('typeof restoreFromBackup'), 'function');
  assert.strictEqual(run('typeof handleRestoreBackupFiles'), 'function');
  assert.strictEqual(run('typeof parseMarkdownBackup'), 'function');
  assert.strictEqual(run('typeof applyRestoredBackupData'), 'function');

  // Markdown round-trip
  run('db = defaultData();');
  const origCount = run('db.entries.length');
  const files = run('groupEntriesByDayMarkdown()');
  const combined = Object.values(files).join('\n---\n\n');
  const parsedMd = run('parseMarkdownBackup(' + JSON.stringify(combined) + ')');
  assert.strictEqual(parsedMd.length, origCount, 'expected ' + origCount + ' parsed md entries, got ' + parsedMd.length);

  // JSON full backup restore (settings + entries)
  const payload = {
    version: 13,
    settings: { timelineUndatedCount: 5, gesturesEnabled: false, morningTodoTime: '07:30' },
    entries: [
      { id: 'r1', type: 'log', text: 'Restored log #test', timestamp: new Date().toISOString(), hasTime: true },
      { id: 'r2', type: 'todo', text: 'Restored task', timestamp: new Date(Date.now() + 86400000).toISOString(), hasTime: false, isFuture: true },
      { id: 'r3', type: 'notes', text: 'Line 1\nLine 2', timestamp: new Date().toISOString(), hasTime: true }
    ]
  };
  ctx.__restorePayload = payload;
  const ok = run('applyRestoredBackupData(__restorePayload)');
  assert.strictEqual(ok, true);
  assert.strictEqual(run('db.entries.length'), 3);
  assert.strictEqual(run('db.settings.timelineUndatedCount'), 5);
  assert.strictEqual(run('db.settings.gesturesEnabled'), false);
  assert.strictEqual(run('db.settings.morningTodoTime'), '07:30');
  assert.strictEqual(run('applyRestoredBackupData({ entries: [] })'), false, 'empty backup should return false');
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


test('v13.2: widget open-app icon button sits to the left of Auto pill', () => {
  const openIdx = html.indexOf('id="widget-open-app-btn"');
  const pillIdx = html.indexOf('id="widget-mode-pill"');
  assert.ok(openIdx > 0 && pillIdx > openIdx, 'open-app button must appear before #widget-mode-pill');
  assert.ok(html.slice(openIdx - 40, openIdx + 120).includes("setMobilePane('app')"), 'open-app button must open the app');
});

test('v13.2: compact widget undated To-Dos omit To-Do stamp text', () => {
  run('db = defaultData();');
  const u = run("db.entries.find(e => e.type === 'todo' && e.isDated === false)");
  const rowHtml = run('renderRailRow(' + JSON.stringify(u) + ', 0, 1, { compact: true, isFuture: false })');
  assert.ok(!rowHtml.includes('>To-Do<'), 'compact undated todo must not display To-Do stamp');
});

test('v13.2: widget renders thin divider between pinned To-Dos & log, scrollable Today + Yesterday', () => {
  assert.ok(html.includes('overflow-y: auto;'), '#widget-list-viewport should scroll vertically');
  run("db = defaultData(); db.settings.widgetRows = 2; db.settings.widgetUndatedCount = 2; state.activeWidgetTab = 'auto'; renderWidgetTimeline();");
  const wHtml = getEl('widget-timeline-list').innerHTML;
  assert.ok(wHtml.includes('data-widget-pinned-divider="1"'), 'missing thin divider between pinned To-Dos and dated entries');
  assert.ok(wHtml.includes('Yesterday'), 'widget should include Yesterday section header');
  // Verify widgetRows=2 does NOT truncate today+yesterday entries to just 2 items
  const rowCount = (wHtml.match(/openOverlayForEdit\(/g) || []).length;
  assert.ok(rowCount > 2, 'widget should render all pinned + today + yesterday rows for scrolling, got ' + rowCount);
  // Ensure entries from 5 days ago are NOT included
  const oldEntry = run("db.entries.find(e => e.id === 'd6a')");
  if (oldEntry) assert.ok(!wHtml.includes(oldEntry.text.slice(0, 15)), 'older entries (>yesterday) must not appear in widget');
});

test('v13.2: overlay sheet is top-anchored above keyboard & ensureEditBoxVisible exists', () => {
  const ovIdx = html.indexOf('id="capture-overlay"');
  const ovBlock = html.slice(ovIdx, ovIdx + 500);
  assert.ok(ovBlock.includes('justify-start'), '#capture-overlay should anchor sheet toward top above keyboard');
  assert.ok(ovBlock.indexOf('id="overlay-sheet"') !== -1, '#overlay-sheet should come first inside #capture-overlay');
  assert.strictEqual(run('typeof ensureEditBoxVisible'), 'function');
  assert.ok(html.includes('#todo-scroll-container.is-editing-pad'), 'missing keyboard-safe padding for To-Do inline editing');
});


test('v14: autoRollMissedTodos setting defaults ON, CSS tokens & checkbox exist', () => {
  const d = run('defaultData()');
  assert.strictEqual(d.settings.autoRollMissedTodos, true);
  assert.ok(html.includes('--ql-overdue:'), 'missing --ql-overdue token');
  assert.ok(html.includes('.overdue-row'), 'missing .overdue-row style');
  assert.ok(html.includes('id="setting-autoroll-missed"'), 'missing #setting-autoroll-missed checkbox');
  const overdueTodos = d.entries.filter(e => e.id === 'm1' || e.id === 'm2');
  assert.strictEqual(overdueTodos.length, 2, 'demo should include 2 missed past to-dos');
});

test('v14: isOverdueTodo distinguishes missed dated todos vs undated, archived, future, logs', () => {
  run('db = defaultData();');
  assert.strictEqual(run("isOverdueTodo(db.entries.find(e => e.id === 'm1'))"), true);
  assert.strictEqual(run("isOverdueTodo(db.entries.find(e => e.id === 'm2'))"), true);
  assert.strictEqual(run("isOverdueTodo(db.entries.find(e => e.id === 'u1'))"), false, 'undated todo not overdue');
  assert.strictEqual(run("isOverdueTodo(db.entries.find(e => e.id === 'y4'))"), false, 'archived todo not overdue');
  assert.strictEqual(run("isOverdueTodo(db.entries.find(e => e.id === 'f1'))"), false, 'future todo not overdue');
  assert.strictEqual(run("isOverdueTodo(db.entries.find(e => e.id === 'y3'))"), false, 'past log not overdue');
});

test('v14: auto-roll ON vs OFF in timeline, widget, and To-Do tab (no duplicates)', () => {
  run("db = defaultData(); db.settings.autoRollMissedTodos = true; state.appTab = 'timeline'; renderRailFeed();");
  const railOn = getEl('timeline-list').innerHTML;
  assert.ok(railOn.includes('data-overdue-rolled="1"'), 'overdue rolled block should render under TODAY when ON');
  assert.ok(railOn.includes('overdue-row'), 'overdue rows should have soft highlight');
  assert.strictEqual((railOn.match(/Return library books/g) || []).length, 1, 'm1 must not duplicate');
  assert.strictEqual((railOn.match(/Send reimbursement receipt/g) || []).length, 1, 'm2 must not duplicate');

  // Toggle OFF => no rolled block under TODAY, stays highlighted in past history
  run("db.settings.autoRollMissedTodos = false; renderRailFeed();");
  const railOff = getEl('timeline-list').innerHTML;
  assert.ok(!railOff.includes('data-overdue-rolled="1"'), 'rolled block must hide when auto-roll is OFF');
  assert.ok(railOff.includes('overdue-row'), 'soft overdue highlight should remain in past history');
  assert.strictEqual((railOff.match(/Return library books/g) || []).length, 1, 'm1 must appear once under its original date');

  // Widget ON vs OFF
  run("db.settings.autoRollMissedTodos = true; state.activeWidgetTab = 'auto'; renderWidgetTimeline();");
  const wOn = getEl('widget-timeline-list').innerHTML;
  assert.ok(wOn.includes('data-widget-overdue-group="1"'), 'widget should show overdue group when ON');
  assert.strictEqual((wOn.match(/Send reimbursement receipt/g) || []).length, 1, 'm2 rolled into widget once');

  run("db.settings.autoRollMissedTodos = false; renderWidgetTimeline();");
  const wOff = getEl('widget-timeline-list').innerHTML;
  assert.ok(!wOff.includes('data-widget-overdue-group="1"'), 'widget overdue group should hide when OFF');
  assert.ok(!wOff.includes('Send reimbursement receipt'), '2-day-old overdue todo should not roll into widget when OFF');

  // To-Do tab floats overdue to top when ON
  run("db.settings.autoRollMissedTodos = true; renderTodos();");
  const tHtml = getEl('app-todo-active').innerHTML;
  assert.ok(tHtml.includes('overdue-row'), 'active todo tab should highlight overdue items');
  assert.ok(tHtml.indexOf('Return library books') < tHtml.indexOf('Reply to Maya'), 'overdue todo should sort above undated todos when ON');
});


test('v15: Alden branding applied across title, header, dock, GCal, exports', () => {
  assert.ok(html.includes('<title>Alden — Minimal Personal Organizer</title>'));
  assert.ok(html.includes('>Alden<'));
  assert.ok(html.includes('title="Open Alden"'));
  const url = run("buildGoogleCalendarURL({ type: 'todo', text: 'Gym', timestamp: new Date(Date.now()+86400000).toISOString(), hasTime: true, reminderTimes: ['07:00'], repeat: 'none', durationMinutes: 60, tags: [] })");
  assert.ok(decodeURIComponent(url).includes('Alden'));
  const mdFiles = run('groupEntriesByDayMarkdown()');
  const firstMd = Object.values(mdFiles)[0];
  assert.ok(firstMd.startsWith('# Alden · '));
  // Backward-compatible restore of legacy QuickLog header
  const legacyParsed = run("parseMarkdownBackup(" + JSON.stringify("# QuickLog · 2026-12-19\n- [ ] [TODO · All day] Old task") + ")");
  assert.strictEqual(legacyParsed.length, 1);
  assert.strictEqual(legacyParsed[0].text, 'Old task');
});

test('v15: overdue todos have NO stamp text in widget, show short date (never Yesterday/year) & NO redundant text in app', () => {
  run('db = defaultData();');
  const m1 = run("db.entries.find(e => e.id === 'm1')"); // yesterday overdue
  const wRow = run('renderRailRow(' + JSON.stringify(m1) + ', 0, 1, { compact: true, isFuture: false })');
  const stampMatch = wRow.match(/<span[^>]*leading-5 whitespace-nowrap[^>]*>([^<]*)<\/span>/);
  assert.ok(stampMatch && stampMatch[1] === '', 'widget overdue row must have empty stamp, got ' + (stampMatch && stampMatch[1]));

  const aRow = run('renderRailRow(' + JSON.stringify(m1) + ', 0, 1, { compact: false, isFuture: false })');
  assert.ok(!aRow.includes('Yesterday'), 'app overdue row must show date, not Yesterday');
  assert.ok(!aRow.includes('Overdue ·'), 'app overdue row must not show redundant Overdue text under entry');

  // Future-year date formatting has no year overlap
  const nextYear = { ...m1, id: 'fy1', isFuture: true, hasTime: true, timestamp: '2027-01-01T09:00:00.000Z' };
  const fyShort = run('formatShortMonthDay(' + JSON.stringify(nextYear.timestamp) + ')');
  assert.ok(!/2027|'27|\b27\b/.test(fyShort), 'future-year short date must omit year, got ' + fyShort);

  // Also check To-Do tab active overdue row
  run('db.settings.autoRollMissedTodos = true; renderTodos();');
  const tHtml = getEl('app-todo-active').innerHTML;
  const m1Idx = tHtml.indexOf('Return library books');
  const m1Block = tHtml.slice(m1Idx, m1Idx + 240);
  assert.ok(!m1Block.includes('Yesterday'), 'To-Do overdue row must not say Yesterday');
  assert.ok(!m1Block.includes('Overdue ·'), 'To-Do overdue row must not have redundant Overdue text');
});

test('v15: To-Do tab has Search bar, Today pill, #todo-today-anchor, and scrollable container', () => {
  assert.ok(html.includes('id="todo-search"'), 'missing #todo-search input');
  assert.ok(html.includes('id="todo-scroll-today-pill"'), 'missing #todo-scroll-today-pill');
  assert.ok(html.includes('id="todo-scroll-container"'), 'missing #todo-scroll-container');
  assert.ok(html.includes('id="todo-today-anchor"'), 'missing #todo-today-anchor');
  assert.strictEqual(run('typeof scrollTodoToToday'), 'function');
  assert.strictEqual(run('typeof onTodoScroll'), 'function');
  // Search filters To-Dos
  run('db = defaultData();');
  getEl('todo-search').value = 'prescription';
  run('renderTodos();');
  assert.ok(getEl('app-todo-active').innerHTML.includes('prescription'));
  assert.ok(!getEl('app-todo-active').innerHTML.includes('Reply to Maya'));
  getEl('todo-search').value = '';
  run('renderTodos();');
});

test('v15: clearArchivedTodos only hides visually from To-Do archive (never deletes entries or logs)', () => {
  run('db = defaultData();');
  const totalBefore = run('db.entries.length');
  const logsBefore = run("db.entries.filter(e => e.type === 'log').length");
  const archTodosBefore = run("db.entries.filter(e => e.type === 'todo' && e.archived).length");
  assert.ok(archTodosBefore > 0, 'need archived todos in demo');

  run('clearArchivedTodos();');
  assert.strictEqual(run('db.entries.length'), totalBefore, 'clearArchivedTodos must NOT delete entries from db.entries');
  assert.strictEqual(run("db.entries.filter(e => e.type === 'log').length"), logsBefore, 'clearArchivedTodos must NOT touch log entries');
  assert.strictEqual(String(getEl('archive-count').textContent), '0', 'visible archive count must be 0 after clearing');
  assert.ok(getEl('app-todo-archived').innerHTML.includes('No archived to-dos yet.'), 'visible archive list should show empty state');
  // Restoring clears hiddenFromTodoArchive flag too
  const oneArch = run("db.entries.find(e => e.type === 'todo' && e.archived)");
  run('restoreTodo(' + JSON.stringify(oneArch.id) + ')');
  assert.strictEqual(run('db.entries.find(e => e.id === ' + JSON.stringify(oneArch.id) + ').hiddenFromTodoArchive'), false);
});


test('v15.1: parseEntry returns matchedRanges for parsed date/time/duration/repeat tokens', () => {
  const r1 = p('meet with john tomorrow from 2pm until 330');
  assert.ok(Array.isArray(r1.matchedRanges) && r1.matchedRanges.length >= 1, 'expected matchedRanges for range input');
  const txt1 = 'meet with john tomorrow from 2pm until 330';
  const joined1 = r1.matchedRanges.map(r => txt1.slice(r.start, r.end)).join(' | ');
  assert.ok(/tomorrow/i.test(joined1) && /2pm/i.test(joined1), 'expected tomorrow and 2pm in matchedRanges, got: ' + joined1);

  const r2 = p('pay bills on the 10th and 19th of every month');
  assert.ok(Array.isArray(r2.matchedRanges) && r2.matchedRanges.length >= 1, 'expected matchedRanges for repeat input');
  const txt2 = 'pay bills on the 10th and 19th of every month';
  const joined2 = r2.matchedRanges.map(r => txt2.slice(r.start, r.end)).join(' | ');
  assert.ok(/10th/i.test(joined2) && /month/i.test(joined2), 'expected monthly phrase in matchedRanges, got: ' + joined2);

  // Ranges must be sorted and non-overlapping
  for (let i = 1; i < r1.matchedRanges.length; i++) {
    assert.ok(r1.matchedRanges[i].start >= r1.matchedRanges[i - 1].end, 'matchedRanges must not overlap');
  }
});

test('v15.1: renderComposerHighlights underlines parsed tokens and adds strikethrough when Title Stripping is ON', () => {
  assert.ok(html.includes('id="overlay-hl-backdrop"'), 'missing overlay highlight backdrop');
  assert.ok(html.includes('id="inline-hl-backdrop"'), 'missing inline highlight backdrop');
  assert.ok(html.includes('.ql-parsed-tok.is-stripped'), 'missing strikethrough CSS class');

  const sample = 'Call dentist tomorrow at 3pm for 30 minutes';
  run('db = defaultData(); db.settings.stripTitle = true;');
  const parsedOn = p(sample);
  ctx.__pOn = parsedOn;
  run('renderComposerHighlights("overlay", ' + JSON.stringify(sample) + ', __pOn)');
  const bdOn = getEl('overlay-hl-backdrop').innerHTML;
  assert.ok(bdOn.includes('class="ql-parsed-tok is-stripped"'), 'should render underline + strikethrough when stripTitle ON: ' + bdOn);

  run('db.settings.stripTitle = false;');
  run('renderComposerHighlights("overlay", ' + JSON.stringify(sample) + ', __pOn)');
  const bdOff = getEl('overlay-hl-backdrop').innerHTML;
  assert.ok(bdOff.includes('class="ql-parsed-tok"'), 'should render underline when stripTitle OFF: ' + bdOff);
  assert.ok(!bdOff.includes('is-stripped'), 'should NOT include is-stripped when stripTitle OFF');
});

test('v15.1: dedicated Title Stripping section, scroll fade masks, and drum taper CSS', () => {
  const tsIdx = html.indexOf('>Title Stripping<');
  const lsIdx = html.indexOf('>Local-Only Storage<');
  assert.ok(tsIdx > 0 && lsIdx > tsIdx, 'Title Stripping should be its own section before Local-Only Storage');
  const lsBlock = html.slice(lsIdx, lsIdx + 600);
  assert.ok(!lsBlock.includes('id="setting-strip-title"'), 'setting-strip-title should no longer live inside Local-Only Storage');
  assert.ok(html.includes('mask-image: linear-gradient(to bottom, transparent 0%, #000 18px'), '.feed-scroll missing top/bottom fade mask');
  assert.ok(html.includes('transform: scale(0.82);'), '.drum-item missing stronger scale taper');
});

test('v15.1: Text Size setting with live preview updates root font size', () => {
  assert.ok(html.includes('id="font-scale-controls"'), 'missing font scale controls');
  assert.ok(html.includes('id="font-size-preview"'), 'missing live font size preview');
  const d = run('defaultData()');
  assert.strictEqual(d.settings.fontScale, 'md');
  run("db = defaultData(); setFontScale('lg');");
  assert.strictEqual(run('db.settings.fontScale'), 'lg');
  assert.strictEqual(document.documentElement.style.fontSize, '19px');
  run("setFontScale('xl');");
  assert.strictEqual(document.documentElement.style.fontSize, '21px');
  run("setFontScale('sm');");
  assert.strictEqual(document.documentElement.style.fontSize, '16px');
  run("setFontScale('md');");
  assert.strictEqual(document.documentElement.style.fontSize, '17.5px');
});

test('v15.1: renderInlineEditComposer keeps bottom action buttons on 1 row (flex-nowrap)', () => {
  run('db = defaultData();');
  const out = run('renderInlineEditComposer(db.entries[0])');
  assert.ok(out.includes('id="rowedit-hl-backdrop"'), 'rowedit should include highlight backdrop');
  assert.ok(out.includes('flex-nowrap'), 'inline edit bottom bar must use flex-nowrap');
  assert.ok(!out.includes('flex flex-wrap items-center justify-between gap-1.5'), 'inline edit bottom bar must not wrap to 2 rows');
});


test('v15.2: APK workflow is manual-only (workflow_dispatch) & Snap buttons removed', () => {
  const wfPath = require('path').join(__dirname, '..', '.github', 'workflows', 'build-apk.yml');
  if (fs.existsSync(wfPath)) {
    const wf = fs.readFileSync(wfPath, 'utf8');
    assert.ok(wf.includes('workflow_dispatch:'), 'missing workflow_dispatch');
    assert.ok(!/^\s*push:/m.test(wf), 'APK workflow must not trigger on push');
    assert.ok(!/^\s*pull_request:/m.test(wf), 'APK workflow must not trigger on pull_request');
  }
  assert.ok(!html.includes('>Snap<'), 'Snap button should be removed from all composers');
});

test('v15.2: past-tense weekday "had dinner on friday" resolves to LAST friday', () => {
  const r = p('had dinner on friday');
  assert.strictEqual(r.type, 'log');
  assert.strictEqual(r.isFuture, false);
  const d = new Date(r.timestamp);
  assert.strictEqual(d.getDay(), 5, 'expected Friday (5), got ' + d.getDay());
  assert.ok(d.getTime() < Date.now(), 'must be in the past');
});

test('v15.2: past-tense with leading subject "I went to the gym Tuesday at 6pm"', () => {
  const r = p('I went to the gym Tuesday at 6pm');
  assert.strictEqual(r.type, 'log');
  assert.strictEqual(r.isFuture, false);
  const d = new Date(r.timestamp);
  assert.strictEqual(d.getDay(), 2, 'expected Tuesday (2), got ' + d.getDay());
  assert.strictEqual(d.getHours(), 18);
  assert.ok(d.getTime() < Date.now(), 'must be in the past');
});

test('v15.2: past-tense with subject "We met Sarah on Monday"', () => {
  const r = p('We met Sarah on Monday');
  assert.strictEqual(r.type, 'log');
  assert.strictEqual(r.isFuture, false);
  const d = new Date(r.timestamp);
  assert.strictEqual(d.getDay(), 1, 'expected Monday (1), got ' + d.getDay());
  assert.ok(d.getTime() < Date.now(), 'must be in the past');
});

test('v15.2: past-tense onTheNth "just finished taxes on the 15th"', () => {
  const r = p('just finished taxes on the 15th');
  assert.strictEqual(r.type, 'log');
  assert.strictEqual(r.isFuture, false);
  assert.ok(new Date(r.timestamp).getTime() < Date.now(), 'must be in the past');
  assert.strictEqual(new Date(r.timestamp).getDate(), 15);
});

test('v15.2: STT spaced meridiem "call dentist tomorrow at 2:30 p.m."', () => {
  const r = p('call dentist tomorrow at 2:30 p.m.');
  assert.strictEqual(r.type, 'todo');
  assert.strictEqual(r.reminderTimes[0], '14:30');
});

test('v15.2: STT till + spaced pm "meet with john from 2 p.m. till 330"', () => {
  const r = p('meet with john from 2 p.m. till 330');
  assert.strictEqual(r.reminderTimes[0], '14:00');
  assert.strictEqual(r.durationMinutes, 90);
});

test('v15.2: STT spoken numbers "had coffee a couple hours ago" & "bought groceries three days ago"', () => {
  const r1 = p('had coffee a couple hours ago');
  assert.strictEqual(r1.type, 'log');
  assert.strictEqual(r1.isFuture, false);
  assert.ok(r1.dateDetected);

  const r2 = p('bought groceries three days ago');
  assert.strictEqual(r2.type, 'log');
  assert.strictEqual(r2.isFuture, false);
  assert.ok(r2.dateDetected);
});

test('v15.2: STT durations "for half an hour" & "for an hour"', () => {
  assert.strictEqual(p('deep work tomorrow at 9am for half an hour').durationMinutes, 30);
  assert.strictEqual(p('focus session tomorrow at 10am for an hour').durationMinutes, 60);
});

test('v15.2: STT opener "hey alden, remember to buy milk tomorrow morning"', () => {
  const r = p('hey alden, remember to buy milk tomorrow morning');
  assert.strictEqual(r.type, 'todo');
  assert.strictEqual(r.reminderTimes[0], '09:00');
  assert.ok(!/hey alden/i.test(r.cleanText) && !/remember to/i.test(r.cleanText), 'cleanText got: ' + r.cleanText);
});

test('v15.2: relative day + time-of-day combos', () => {
  const y = p('had lunch yesterday afternoon');
  assert.strictEqual(y.type, 'log');
  assert.strictEqual(y.isFuture, false);
  assert.strictEqual(y.reminderTimes[0], '15:00');

  const od = p('saw an old friend the other day');
  assert.strictEqual(od.type, 'log');
  assert.strictEqual(od.isFuture, false);
  assert.ok(od.dateDetected);

  assert.strictEqual(p('call mom around 4pm tomorrow').reminderTimes[0], '16:00');
  assert.strictEqual(p('lunch tomorrow at noon').reminderTimes[0], '12:00');
});

test('v15.2: spoken ordinals "flight on May fifth" & "pay rent on the first of every month"', () => {
  const f = p('flight on May fifth');
  assert.strictEqual(new Date(f.timestamp).getMonth(), 4);
  assert.strictEqual(new Date(f.timestamp).getDate(), 5);

  const pr = p('pay rent on the first of every month');
  assert.strictEqual(pr.repeat, 'monthly');
  assert.ok(pr.repeatMonthDays.includes(1));
});

// ---------- E. v16 Feature & Contract Tests ----------
test('v16: undo toast displays Undo button and restores deleted entry', () => {
  run('db = defaultData();');
  const firstId = run('db.entries[0].id');
  const origLen = run('db.entries.length');
  run('deleteEntry(' + JSON.stringify(firstId) + ')');
  assert.strictEqual(run('db.entries.length'), origLen - 1);
  assert.ok(getEl('toast').classList.contains('is-shown'), 'toast should be visible');
  assert.ok(!getEl('toast-undo-btn').classList.contains('hidden'), 'Undo button should be visible');
  run('triggerToastUndo()');
  assert.strictEqual(run('db.entries.length'), origLen, 'deleted entry should be restored');
  assert.ok(run('db.entries.some(e => e.id === ' + JSON.stringify(firstId) + ')'), 'restored entry id should match');
});

test('v16: biometric unlock toggle and lock screen open/unlock flow', () => {
  const d = run('defaultData()');
  assert.strictEqual(d.settings.biometricLock, false);
  assert.ok(html.includes('id="alden-lock-screen"'), 'missing lock screen overlay');
  assert.ok(html.includes('id="setting-biometric-lock"'), 'missing biometric toggle in settings');
  run('db = defaultData(); db.settings.biometricLock = true; lockApp();');
  assert.ok(getEl('alden-lock-screen').classList.contains('is-open'), 'lock screen should open');
  run('unlockWithBiometrics();');
  assert.ok(!getEl('alden-lock-screen').classList.contains('is-open'), 'lock screen should close after unlock');
});

test('v16: 4 curated themes with distinct icon hues and colorMode Auto/Light/Dark', () => {
  assert.strictEqual(run('THEMES.length'), 4, 'expected 4 curated themes');
  const palettes = run('THEMES.map(t => t.palette)');
  for (const pal of palettes) {
    const vals = new Set([pal.log, pal.notes, pal.todo, pal.done]);
    assert.strictEqual(vals.size, 4, 'all 4 semantic icon colors must be distinct: ' + JSON.stringify(pal));
  }
  const derived = run("derivePaletteFromHex('#4d7c6f')");
  assert.strictEqual(new Set([derived.log, derived.notes, derived.todo, derived.done]).size, 4);
  assert.ok(html.includes(':root[data-color-mode="dark"]'), 'missing dark mode CSS tokens');
  assert.ok(html.includes(':root[data-color-mode="light"]'), 'missing light mode CSS tokens');
  run("db = defaultData(); setColorMode('dark');");
  assert.strictEqual(document.documentElement.getAttribute('data-color-mode'), 'dark');
  run("setColorMode('light');");
  assert.strictEqual(document.documentElement.getAttribute('data-color-mode'), 'light');
  run("setColorMode('system');");
  assert.strictEqual(run('db.settings.colorMode'), 'system');
  assert.ok(['light', 'dark'].includes(document.documentElement.getAttribute('data-color-mode')));
});

test('v16: haptic feedback toggle respects navigator.vibrate', () => {
  assert.ok(html.includes('id="setting-haptics-enabled"'), 'missing haptics toggle');
  let vibrated = 0;
  mockWindow.navigator.vibrate = () => { vibrated++; return true; };
  run("db = defaultData(); db.settings.hapticsEnabled = true; triggerHaptic('light');");
  assert.strictEqual(vibrated, 1, 'should vibrate when hapticsEnabled is true');
  run("db.settings.hapticsEnabled = false; triggerHaptic('light');");
  assert.strictEqual(vibrated, 1, 'should NOT vibrate when hapticsEnabled is false');
  delete mockWindow.navigator.vibrate;
});

test('v16: 12h/24h time format and Sun/Mon week start', () => {
  run("db = defaultData(); setTimeFormat('24h');");
  assert.strictEqual(run("formatHHMM('14:30')"), '14:30');
  const t24 = run("formatTime('2026-12-20T14:05:00')");
  assert.ok(t24.includes('14:05'), 'expected 24h time, got ' + t24);
  run("setTimeFormat('12h');");
  const t12 = run("formatHHMM('14:30')");
  assert.ok(/2:30/i.test(t12) && /p/i.test(t12), 'expected 12h time, got ' + t12);

  run("setWeekStart(1);");
  assert.strictEqual(run('db.settings.weekStart'), 1);
  assert.ok(getEl('cal-2d-weekdays').innerHTML.indexOf('M') < getEl('cal-2d-weekdays').innerHTML.indexOf('Su') || getEl('cal-2d-weekdays').innerHTML.startsWith('<span>Mo') || getEl('cal-2d-weekdays').innerHTML.includes('>M<'), 'cal-2d weekdays should start on Monday: ' + getEl('cal-2d-weekdays').innerHTML);
  assert.ok(getEl('goto-cal-weekdays').innerHTML.includes('Mon') || getEl('goto-cal-weekdays').innerHTML.includes('Mo') || getEl('goto-cal-weekdays').innerHTML.startsWith('<div') || getEl('goto-cal-weekdays').innerHTML.length > 0);
  const monFirstIdx = getEl('goto-cal-weekdays').innerHTML.search(/>Mo/i);
  const sunIdx = getEl('goto-cal-weekdays').innerHTML.search(/>Su/i);
  assert.ok(monFirstIdx !== -1 && sunIdx !== -1 && monFirstIdx < sunIdx, 'goto weekdays should start with Mon: ' + getEl('goto-cal-weekdays').innerHTML);
  run("setWeekStart(0);");
  const sunFirstIdx = getEl('goto-cal-weekdays').innerHTML.search(/>Su/i);
  const monAfterIdx = getEl('goto-cal-weekdays').innerHTML.search(/>Mo/i);
  assert.ok(sunFirstIdx !== -1 && monAfterIdx !== -1 && sunFirstIdx < monAfterIdx, 'goto weekdays should start with Sun: ' + getEl('goto-cal-weekdays').innerHTML);
});

test('v16: custom morning/afternoon/evening hours drive NL parsing and 3 time picker anchors', () => {
  run("db = defaultData(); db.settings.dayHours = { morning: '07:30', afternoon: '14:15', evening: '19:45' };");
  assert.strictEqual(p('call tomorrow morning').reminderTimes[0], '07:30');
  assert.strictEqual(p('had lunch yesterday afternoon').reminderTimes[0], '14:15');
  assert.strictEqual(p('walk dog tomorrow evening').reminderTimes[0], '19:45');
  run("setTimeFormat('24h'); renderTimeQuickJumps();");
  const jumps = getEl('time-quick-jumps').innerHTML;
  assert.ok(jumps.includes('07:30') && jumps.includes('14:15') && jumps.includes('19:45'), 'expected 3 custom anchors in time-quick-jumps: ' + jumps);
  assert.strictEqual((jumps.match(/<button/g) || []).length, 3, 'expected exactly 3 anchor buttons');
  run("setTimeFormat('12h');");
});

test('v16: lightweight photo markup modal wired to all composers and lightbox', () => {
  assert.ok(html.includes('id="photo-markup-modal"'), 'missing #photo-markup-modal');
  assert.ok(html.includes('#c94a4a'), 'missing refined red markup color');
  assert.ok(html.includes('#3b6fb6'), 'missing refined blue markup color');
  assert.ok(html.includes('highlighter') || html.includes('244,208,63') || html.includes('244, 208, 63'), 'missing yellow highlighter');
  assert.ok(html.includes('applyMarkupCrop'), 'missing crop action');
  assert.ok(html.includes("openPhotoMarkup('scope', 'overlay')"), 'overlay missing Markup button');
  assert.ok(html.includes("openPhotoMarkup('scope', 'inline')"), 'inline missing Markup button');
  assert.ok(html.includes("openPhotoMarkup('scope', 'notesfs')"), 'notesfs missing Markup button');
  assert.ok(html.includes("openPhotoMarkup('scope', 'rowedit')"), 'rowedit missing Markup button');
  assert.ok(html.includes("openPhotoMarkup('entry', state.lightboxEntryId)"), 'lightbox missing Markup button');
  const fns = ['setMarkupTool', 'openPhotoMarkup', 'closePhotoMarkup', 'undoMarkupStroke', 'resetMarkup', 'applyMarkupCrop', 'savePhotoMarkup'];
  for (const fn of fns) {
    assert.strictEqual(run(`typeof ${fn}`), 'function', `missing function ${fn}`);
  }
});

// ---------- F. v16.1 Refinement Tests ----------
test('v16.1: parseHHMMToMinutes parses 9am/3pm/6pm accurately and dayHours defaults match', () => {
  assert.strictEqual(run("parseHHMMToMinutes('09:00')"), 540);
  assert.strictEqual(run("parseHHMMToMinutes('15:00')"), 900);
  assert.strictEqual(run("parseHHMMToMinutes('18:00')"), 1080);
  const d = run('defaultData()');
  assert.deepStrictEqual({ ...d.settings.dayHours }, { morning: '09:00', afternoon: '15:00', evening: '18:00' });
  assert.ok(html.includes('id="setting-hour-afternoon-label" class="font-mono text-xs font-semibold" style="color: var(--ql-accent);">3:00 PM<'), 'afternoon label should default to 3:00 PM');

  run("db = defaultData(); state.settingsDrumSlot = 'afternoon'; selectSettingsDrumMin(960);");
  assert.strictEqual(run('db.settings.dayHours.afternoon'), '16:00');
  assert.strictEqual(run('db.settings.morningTodoTime'), '08:00', 'morningTodoTime should remain unchanged when editing afternoon anchor');
});

test('v16.1: disabling biometric lock requires biometric verification and supports cancel', () => {
  run("db = defaultData(); db.settings.biometricLock = true;");
  getEl('setting-biometric-lock').checked = true;
  const fakeToggle = { checked: false };
  run(`onBiometricToggleChange(${JSON.stringify(fakeToggle)})`);
  assert.strictEqual(run('db.settings.biometricLock'), true, 'biometricLock must stay true until verified');
  assert.strictEqual(run('state.lockScreenPurpose'), 'disable-biometric');
  assert.ok(getEl('alden-lock-screen').classList.contains('is-open'), 'lock screen should open for disable verification');
  assert.ok(!getEl('lock-screen-cancel-btn').classList.contains('hidden'), 'Cancel button should be visible for disable flow');

  run('cancelBiometricPrompt();');
  assert.strictEqual(run('db.settings.biometricLock'), true, 'cancel should keep biometricLock enabled');
  assert.ok(!getEl('alden-lock-screen').classList.contains('is-open'), 'cancel should close lock screen');

  run('onBiometricToggleChange({ checked: false });');
  assert.strictEqual(run('state.lockScreenPurpose'), 'disable-biometric');
  run('unlockWithBiometrics();');
  assert.strictEqual(run('db.settings.biometricLock'), false, 'biometricLock should turn off after verification');
  assert.strictEqual(run('state.lockScreenPurpose'), 'unlock');
  assert.ok(!getEl('alden-lock-screen').classList.contains('is-open'));
  assert.strictEqual(getEl('setting-biometric-lock').checked, false);
  assert.ok(getEl('lock-now-btn').classList.contains('hidden'));
});

test('v16.1: photo markup modal uses compact icon-only controls with no text labels for colors/tools', () => {
  const start = html.indexOf('id="photo-markup-modal"');
  const end = html.indexOf('id="toast"', start);
  const modalHtml = html.slice(start, end);
  assert.ok(modalHtml.length > 0, 'could not slice #photo-markup-modal HTML');
  for (const label of ['>Red<', '>Blue<', '>Highlight<', '>Erase<', '>Undo<', '>Reset<']) {
    assert.ok(!modalHtml.includes(label), `markup modal should not contain visible text label ${label}`);
  }
  assert.ok(modalHtml.includes('aria-label="Undo"'), 'missing Undo aria-label');
  assert.ok(modalHtml.includes('aria-label="Reset"'), 'missing Reset aria-label');
  assert.ok(modalHtml.includes('aria-label="Yellow highlighter"'), 'missing highlighter aria-label');
  assert.ok(modalHtml.includes('aria-label="Eraser"'), 'missing eraser aria-label');
  assert.ok(modalHtml.includes('aria-label="Crop"'), 'missing crop aria-label');
  assert.ok(!modalHtml.includes('overflow-x-auto'), 'markup modal should not need horizontal scroll');
});

// ---------- G. v17 Feature Tests (Unified Pills, 4-Group Settings, Auto-Tag Rules, Go-to-Date Jump) ----------
test('v17: Today, + New, and Go to date share .ql-action-pill sizing class', () => {
  for (const id of ['app-new-btn', 'scroll-today-pill', 'todo-scroll-today-pill', 'app-goto-date-btn']) {
    const tagMatch = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`));
    assert.ok(tagMatch, `missing button #${id}`);
    assert.ok(tagMatch[0].includes('ql-action-pill'), `#${id} missing ql-action-pill class: ${tagMatch[0]}`);
  }
});

test('v17: Settings organized into 4 collapsible accordion groups with Auto-Tag entry points', () => {
  const start = html.indexOf('id="app-view-export"');
  const end = html.indexOf('id="app-settings-cog-btn"', start);
  const sHtml = html.slice(start, end);
  const groups = [...sHtml.matchAll(/<details class="settings-acc ql-card-radius"/g)];
  assert.strictEqual(groups.length, 4, `expected 4 collapsible Settings groups, got ${groups.length}`);
  for (const title of ['>Appearance<', '>Behavior &amp; Parsing<', '>Reminders &amp; Sync<', '>Privacy &amp; Data<']) {
    assert.ok(sHtml.includes(title), `missing Settings group ${title}`);
  }
  assert.ok(sHtml.includes('id="open-autotag-rules-btn"'), 'missing Auto-Tag Rules drill-down row in Settings');
  assert.ok(sHtml.includes('Auto-tag rules ›'), 'missing Auto-tag rules shortcut in GCal section');
  assert.ok(html.includes('id="autotag-rules-modal"'), 'missing #autotag-rules-modal');
});

test('v17: Auto-Tag Rules CRUD, word-boundary + scope matching, dismiss, and GCal sync integration', () => {
  run('db = defaultData(); db.settings.gcal.connected = true; db.settings.gcal.hashtagFilter = "#bills";');
  assert.strictEqual(run('db.settings.autoTagRules.length'), 2);

  // Word-boundary match
  const m1 = run("matchAutoTagRules('Pay visa bill tomorrow', 'todo')");
  assert.ok(m1.includes('#bills'), 'expected #bills match for visa, got ' + m1);
  // Should not match partial word ("revision" must not match "visa")
  const m2 = run("matchAutoTagRules('Work on thesis revision', 'todo')");
  assert.ok(!m2.includes('#bills'), 'partial word must not match: ' + m2);
  // Skip if tag already present
  const m3 = run("matchAutoTagRules('Pay visa #bills', 'todo')");
  assert.ok(!m3.includes('#bills'), 'should not duplicate existing #bills tag');

  // Add scoped To-Do-only rule
  getEl('autotag-kw-input').value = 'plumber, furnace';
  getEl('autotag-tag-input').value = 'maintenance';
  getEl('autotag-scope-select').value = 'todo';
  run('addAutoTagRule();');
  assert.strictEqual(run('db.settings.autoTagRules.length'), 3);
  const addedId = run('db.settings.autoTagRules[0].id');
  assert.strictEqual(run('db.settings.autoTagRules[0].tag'), '#maintenance');
  assert.ok(run("matchAutoTagRules('Call plumber tomorrow', 'todo')").includes('#maintenance'));
  assert.ok(!run("matchAutoTagRules('Called plumber yesterday', 'log')").includes('#maintenance'), 'todo-scoped rule must not match log');

  // Toggle off & back on
  run(`toggleAutoTagRule(${JSON.stringify(addedId)});`);
  assert.ok(!run("matchAutoTagRules('Call plumber tomorrow', 'todo')").includes('#maintenance'));
  run(`toggleAutoTagRule(${JSON.stringify(addedId)});`);
  assert.ok(run("matchAutoTagRules('Call plumber tomorrow', 'todo')").includes('#maintenance'));

  // Live preview pills + dismiss
  run("state.composers.inline = makeComposerState('auto');");
  getEl('inline-input').value = 'Pay visa tomorrow at 10am';
  run("updateComposerLive('inline');");
  assert.ok(!getEl('inline-autotag-bar').classList.contains('hidden'), 'auto-tag bar should show');
  assert.ok(getEl('inline-autotag-bar').innerHTML.includes('#bills · Cal'), 'should show #bills · Cal badge');

  // Save merges #bills automatically and triggers GCal sync!
  run("saveComposerEntry('inline');");
  const saved = run('db.entries[0]');
  assert.ok(saved.text.includes('#bills'), 'saved entry should include auto-tagged #bills: ' + saved.text);
  assert.strictEqual(run('isGCalSynced(db.entries[0])'), true, 'auto-tagged future todo should sync to GCal');

  // Dismiss prevents auto-tagging on save
  run("state.composers.inline = makeComposerState('auto');");
  getEl('inline-input').value = 'Pay visa tomorrow at 11am';
  run("dismissComposerAutoTag('inline', '#bills');");
  assert.ok(getEl('inline-autotag-bar').classList.contains('hidden'), 'dismissed tag should hide bar');
  run("saveComposerEntry('inline');");
  assert.ok(!run('db.entries[0].text').includes('#bills'), 'dismissed tag must not be appended');

  // Delete rule
  run(`deleteAutoTagRule(${JSON.stringify(addedId)});`);
  assert.strictEqual(run('db.settings.autoTagRules.length'), 2);
});

test('v17: Go-to-Date jumps on continuous timeline with quiet + icons and no "+ Add entry for" block', () => {
  run("db = defaultData(); state.appTab = 'timeline'; state.activeDateFilter = null;");
  const blankPast = '2025-05-10';
  run(`pickGotoDate(${JSON.stringify(blankPast)});`);
  assert.strictEqual(run('state.activeDateFilter'), null, 'Go-to-Date must NOT set activeDateFilter');
  assert.strictEqual(run('state.jumpedDateKey'), blankPast);
  const railHtml = getEl('timeline-list').innerHTML;
  assert.ok(railHtml.includes(`id="day-anchor-${blankPast}"`), 'missing jumped past date divider anchor');
  assert.ok(railHtml.includes(`openInlineForDate('${blankPast}')`), 'missing quiet + button for jumped date');
  assert.ok(railHtml.includes('id="today-anchor"'), 'neighboring TODAY anchor must remain rendered');
  assert.ok(railHtml.includes('Morning coffee'), 'neighboring entries must remain rendered (infinitely scrollable)');
  assert.ok(!railHtml.includes('+ Add entry for'), 'should not render "+ Add entry for" block on blank date');

  // Also test blank future date jump
  const blankFuture = '2028-02-14';
  run(`pickGotoDate(${JSON.stringify(blankFuture)});`);
  const railFut = getEl('timeline-list').innerHTML;
  assert.ok(railFut.includes(`id="day-anchor-${blankFuture}"`), 'missing jumped future date divider anchor');
  assert.ok(railFut.includes(`openInlineForDate('${blankFuture}')`), 'missing quiet + button for jumped future date');
  assert.ok(!railFut.includes('+ Add entry for'), 'should not render "+ Add entry for" block on blank future date');
  assert.ok(railFut.indexOf(`day-anchor-${blankFuture}`) < railFut.indexOf('id="today-anchor"'), 'future date divider should sit above TODAY');

  // scrollToToday clears jumpedDateKey
  run('scrollToToday();');
  assert.strictEqual(run('state.jumpedDateKey'), null);
});

// ---------- H. v17.1 Production Cleanup & Native Android Mode Tests ----------
test('v17.1: leftover testing/demo UI strings removed from production HTML', () => {
  assert.ok(!html.includes('Test Alert'), 'Test Alert button should be removed');
  assert.ok(!html.includes('Reset Demo'), 'Reset Demo button should be removed');
  assert.ok(!html.includes('Reset sandbox to sample entries'), 'sandbox reset wording should be removed');
  assert.ok(!html.includes('System keyboard area'), 'simulated keyboard label should be removed');
  assert.ok(!html.includes('triggerMorningTodoReminder()"'), 'reminder Preview button should be removed');
  assert.ok(html.includes('id="playground-controls"'), 'playground controls wrapper ID missing');
  assert.ok(html.includes('Clear Data'), 'Clear Data button missing');
});

test('v17.1: clearAllLocalData empties entries and supports Undo toast restore', () => {
  run('db = defaultData();');
  const origLen = run('db.entries.length');
  assert.ok(origLen > 0);
  run('clearAllLocalData();');
  assert.strictEqual(run('db.entries.length'), 0, 'entries should be cleared');
  assert.ok(getEl('toast').classList.contains('is-shown'), 'Undo toast should appear');
  run('triggerToastUndo();');
  assert.strictEqual(run('db.entries.length'), origLen, 'Undo should restore all cleared entries');
});

test('v17.1: native Capacitor Android CSS and isNativeApp() helper exist', () => {
  assert.strictEqual(run('typeof isNativeApp'), 'function');
  assert.strictEqual(run('isNativeApp()'), false, 'mock browser environment should return false');
  assert.ok(html.includes('body.is-native-app'), 'missing body.is-native-app CSS');
  assert.ok(html.includes('body.is-native-app #playground-controls'), 'native mode should hide playground controls');
  assert.ok(html.includes('body.is-native-app #pane-home'), 'native mode should hide simulated home screen');
});

// ---------- I. v17.2 Native Android Home Screen Widget & Font Scale Tests ----------
test('v17.2: native Android widget manifest, XML resources, and Java classes exist', () => {
  const root = path.join(__dirname, '..');
  const mustExist = [
    'android/app/src/main/res/xml/alden_widget_info.xml',
    'android/app/src/main/res/layout/alden_widget.xml',
    'android/app/src/main/res/layout/alden_widget_item.xml',
    'android/app/src/main/java/com/alden/app/AldenWidgetProvider.java',
    'android/app/src/main/java/com/alden/app/AldenWidgetService.java',
    'android/app/src/main/java/com/alden/app/AldenWidgetPlugin.java',
    'android/app/src/main/java/com/alden/app/MainActivity.java',
  ];
  for (const rel of mustExist) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing widget file: ${rel}`);
  }
  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('android:name=".AldenWidgetProvider"'), 'manifest missing AldenWidgetProvider receiver');
  assert.ok(manifest.includes('android.appwidget.action.APPWIDGET_UPDATE'), 'manifest missing APPWIDGET_UPDATE action');
  assert.ok(manifest.includes('android:name=".AldenWidgetService"'), 'manifest missing AldenWidgetService service');
  const mainAct = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/MainActivity.java'), 'utf8');
  assert.ok(mainAct.includes('registerPlugin(AldenWidgetPlugin.class)'), 'MainActivity missing AldenWidgetPlugin registration');
});

test('v17.2: syncNativeWidget and handleWidgetLaunchAction wire capture mode cleanly', () => {
  assert.strictEqual(run('typeof syncNativeWidget'), 'function');
  assert.strictEqual(run('typeof handleWidgetLaunchAction'), 'function');
  run("db = defaultData(); handleWidgetLaunchAction({ action: 'capture', mode: 'todo' });");
  assert.ok(getEl('app-inline-composer').classList.contains('is-open'), 'inline composer should open on capture launch');
  assert.strictEqual(run('state.composers.inline.mode'), 'todo', 'inline composer mode should match widget mode');
});

// ---------- J. v17.3 Transparent QuickCaptureActivity, Native Camera & Speech Tests ----------
test('v17.3: QuickCaptureActivity, transparent theme, queries, and ACTION_NOOP registered', () => {
  const root = path.join(__dirname, '..');
  const qca = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/QuickCaptureActivity.java'), 'utf8');
  assert.ok(qca.includes('registerPlugin(AldenWidgetPlugin.class)'), 'QuickCaptureActivity must register AldenWidgetPlugin');
  assert.ok(qca.includes('Color.TRANSPARENT'), 'QuickCaptureActivity WebView must be transparent');
  assert.ok(qca.includes('setPendingLaunch(action, mode, entryId, transcript, true)'), 'QuickCaptureActivity must pass overlayOnly=true');

  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('android:name=".QuickCaptureActivity"'), 'manifest missing QuickCaptureActivity');
  assert.ok(manifest.includes('@style/AppTheme.TransparentOverlay'), 'missing TransparentOverlay theme');
  assert.ok(manifest.includes('android:excludeFromRecents="true"'), 'QuickCaptureActivity should be excluded from recents');
  assert.ok(manifest.includes('android.media.action.IMAGE_CAPTURE'), 'manifest missing IMAGE_CAPTURE query');
  assert.ok(manifest.includes('android.speech.action.RECOGNIZE_SPEECH'), 'manifest missing RECOGNIZE_SPEECH query');
  assert.ok(manifest.includes('com.alden.app.ACTION_NOOP'), 'manifest missing ACTION_NOOP');
  assert.ok(!manifest.includes('android.permission.CAMERA'), 'should delegate camera intent without requesting CAMERA permission');

  const provider = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetProvider.java'), 'utf8');
  assert.ok(provider.includes('R.id.widget_open_app,\n                makeActivityPendingIntent(context, MainActivity.class'), 'Open App should launch MainActivity');
  assert.ok(provider.includes('R.id.widget_input_trigger,\n                makeActivityPendingIntent(context, QuickCaptureActivity.class'), 'Input trigger should launch QuickCaptureActivity');
  assert.ok(provider.includes('R.id.widget_cam_btn,\n                makeActivityPendingIntent(context, QuickCaptureActivity.class'), 'Camera button should launch QuickCaptureActivity');
  assert.ok(provider.includes('R.id.widget_mic_btn,\n                makeActivityPendingIntent(context, QuickCaptureActivity.class'), 'Mic button should launch QuickCaptureActivity');
  assert.ok(provider.includes('ACTION_NOOP') && provider.includes('R.id.widget_empty'), 'widget_empty must bind to ACTION_NOOP');

  const plugin = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetPlugin.java'), 'utf8');
  for (const m of ['syncWidgetData', 'consumePendingLaunch', 'finishOverlay', 'startNativeDictation', 'capturePhoto']) {
    assert.ok(plugin.includes(`public void ${m}(`), `AldenWidgetPlugin missing method ${m}`);
  }
  const styles = fs.readFileSync(path.join(root, 'android/app/src/main/res/values/styles.xml'), 'utf8');
  assert.ok(styles.includes('AppTheme.TransparentOverlay') && styles.includes('windowIsTranslucent'), 'styles.xml missing translucent overlay theme');
});

test('v17.3: overlayOnly launch opens #capture-overlay and closeOverlay finishes native overlay', () => {
  let finished = 0;
  let camCalls = 0;
  let micCalls = 0;
  mockWindow.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      AldenWidget: {
        syncWidgetData: () => {},
        finishOverlay: () => { finished++; },
        capturePhoto: () => { camCalls++; return Promise.resolve({ dataUrl: 'data:image/jpeg;base64,AAA' }); },
        startNativeDictation: () => { micCalls++; return Promise.resolve({ text: 'Walk dog tomorrow at 6pm' }); },
      }
    }
  };
  try {
    run("db = defaultData(); state._lastLaunchSig = null; handleWidgetLaunchAction({ action: 'capture', mode: 'todo', overlayOnly: true });");
    assert.strictEqual(run('state.isOverlayOnly'), true);
    assert.ok(document.body.classList.contains('is-overlay-only'), 'body should have is-overlay-only class');
    assert.ok(getEl('capture-overlay').classList.contains('is-open'), '#capture-overlay should open');
    assert.strictEqual(run('state.composers.overlay.mode'), 'todo');

    run("openPhotoPicker('overlay');");
    assert.strictEqual(camCalls, 1, 'openPhotoPicker should invoke native capturePhoto()');

    run("startVoiceCapture('overlay');");
    assert.strictEqual(micCalls, 1, 'startVoiceCapture should invoke native startNativeDictation()');

    run('closeOverlay();');
    assert.strictEqual(finished, 1, 'closeOverlay should call finishOverlay() in overlay-only mode');
    assert.ok(!getEl('capture-overlay').classList.contains('is-open'));

    run("state.isOverlayOnly = false; document.body.classList.remove('is-overlay-only');");
  } finally {
    delete mockWindow.Capacitor;
  }
});

// ---------- K. v17.4 Timestamp Truncation Fix & Widget Future To-Dos Tests ----------
test('v17.4: compact and full renderRailRow use auto-scaling timestamp columns with whitespace-nowrap', () => {
  assert.ok(!html.includes('grid-cols-[36px_16px_1fr]'), 'fixed 36px compact column should be replaced');
  assert.ok(!html.includes('grid-cols-[54px_16px_1fr]'), 'fixed 54px timeline column should be replaced');
  assert.ok(html.includes('grid-cols-[minmax(3.8rem,auto)_16px_1fr]'), 'compact row should use minmax(3.8rem,auto)');
  assert.ok(html.includes('grid-cols-[minmax(3.1rem,auto)_16px_1fr]'), 'timeline row should use minmax(3.1rem,auto)');
  run('db = defaultData();');
  const log = run("db.entries.find(e => e.type === 'log')");
  const compactHtml = run('renderRailRow(' + JSON.stringify(log) + ', 0, 1, { compact: true })');
  assert.ok(compactHtml.includes('whitespace-nowrap'), 'compact stamp should use whitespace-nowrap');
  assert.ok(!compactHtml.match(/font-mono[^>]*truncate/), 'compact stamp must not truncate');
});

test('v17.4: widgetFutureCount setting and scroll-up future to-dos in renderWidgetTimeline()', () => {
  const d = run('defaultData()');
  assert.strictEqual(d.settings.widgetFutureCount, 3);
  assert.ok(html.includes('id="setting-widget-future-val"'), 'missing widget upcoming stepper UI');

  run("db = defaultData(); stepPinnedTodos('widgetFuture', 1);");
  assert.strictEqual(run('db.settings.widgetFutureCount'), 4);
  run("stepPinnedTodos('widgetFuture', 20);");
  assert.strictEqual(run('db.settings.widgetFutureCount'), 10, 'should clamp max at 10');
  run("stepPinnedTodos('widgetFuture', -20);");
  assert.strictEqual(run('db.settings.widgetFutureCount'), 0, 'should clamp min at 0');

  // With widgetFutureCount = 0, future group hidden
  run("db.settings.widgetRows = 3; state.activeWidgetTab = 'auto'; renderWidgetTimeline();");
  assert.ok(!getEl('widget-timeline-list').innerHTML.includes('data-widget-future-group="1"'), 'future group should hide when count=0');

  // With widgetFutureCount = 3 on auto tab, future group + TODAY anchor render above today items
  run("db.settings.widgetFutureCount = 3; renderWidgetTimeline();");
  const wHtml = getEl('widget-timeline-list').innerHTML;
  assert.ok(wHtml.includes('data-widget-future-group="1"'), 'missing future group in widget');
  assert.ok(wHtml.includes('id="widget-today-anchor"'), 'missing TODAY anchor in widget');
  assert.ok(wHtml.indexOf('data-widget-future-group="1"') < wHtml.indexOf('id="widget-today-anchor"'), 'future group should sit above TODAY anchor');

  // Log tab hides future group
  run("state.activeWidgetTab = 'log'; renderWidgetTimeline();");
  assert.ok(!getEl('widget-timeline-list').innerHTML.includes('data-widget-future-group="1"'), 'future group should not show on log tab');
});

test('v17.4: syncNativeWidget sends futureCount and Android widget scrolls past future items', () => {
  let payload = null;
  mockWindow.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      AldenWidget: {
        syncWidgetData: (p) => { payload = p; },
      }
    }
  };
  try {
    run('db = defaultData(); db.settings.widgetFutureCount = 2; syncNativeWidget();');
    assert.ok(payload, 'syncWidgetData should be called');
    assert.strictEqual(payload.futureCount, 2, 'expected futureCount=2, got ' + payload.futureCount);
    const items = JSON.parse(payload.entries);
    assert.strictEqual(items.filter(x => x.isFuture).length, 2, 'expected 2 future items in payload');
    assert.ok(items[0].isFuture && items[1].isFuture, 'future items should be prepended first for scroll-up');
  } finally {
    delete mockWindow.Capacitor;
  }
  const root = path.join(__dirname, '..');
  const plugin = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetPlugin.java'), 'utf8');
  assert.ok(plugin.includes('KEY_FUTURE_COUNT'), 'AldenWidgetPlugin should persist KEY_FUTURE_COUNT');
  const provider = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetProvider.java'), 'utf8');
  assert.ok(provider.includes('setScrollPosition(R.id.widget_list, futureCount + 1)'), 'AldenWidgetProvider should scroll past future items and divider');
  const svc = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetService.java'), 'utf8');
  assert.ok(svc.includes('isFuture'), 'AldenWidgetService should style future items');
});

// ---------- I. v17.5 Screenshot Bug Fixes & Native Widget Parity Tests ----------
test('v17.5: Logs and photos without explicit date always keep isDated:true, hasTime:true, and widget timestamps', () => {
  run("db = defaultData(); db.entries = []; state.composers.overlay = makeComposerState('auto');");
  getEl('overlay-input').value = 'hello testing testing';
  run("saveComposerEntry('overlay');");
  const logEntry = run('db.entries[0]');
  assert.strictEqual(logEntry.type, 'log');
  assert.strictEqual(logEntry.isDated, true, 'Log without explicit date must be isDated:true');
  assert.strictEqual(logEntry.hasTime, true, 'Log without explicit date must be hasTime:true');

  run("state.composers.overlay = makeComposerState('log'); state.composers.overlay.photo = 'data:image/jpeg;base64,AAA';");
  getEl('overlay-input').value = '';
  run("saveComposerEntry('overlay');");
  const photoEntry = run('db.entries[0]');
  assert.strictEqual(photoEntry.text, 'Captured photo');
  assert.strictEqual(photoEntry.isDated, true, 'Photo log must be isDated:true');
  assert.strictEqual(photoEntry.hasTime, true, 'Photo log must be hasTime:true');

  // Undated To-Do MUST remain isDated:false
  run("state.composers.overlay = makeComposerState('todo');");
  getEl('overlay-input').value = 'buy milk';
  run("saveComposerEntry('overlay');");
  const todoEntry = run('db.entries[0]');
  assert.strictEqual(todoEntry.type, 'todo');
  assert.strictEqual(todoEntry.isDated, false, 'Undated To-Do must stay isDated:false');

  // Inline edit keeps Log timestamp intact
  run(`state.editingEntryId = ${JSON.stringify(logEntry.id)}; state.composers.rowedit = makeComposerState('log');`);
  getEl('rowedit-input').value = 'hello edited';
  run(`saveInlineEdit(${JSON.stringify(logEntry.id)});`);
  const edited = run(`db.entries.find(e => e.id === ${JSON.stringify(logEntry.id)})`);
  assert.strictEqual(edited.isDated, true);
  assert.strictEqual(edited.hasTime, true);

  // Voice capture from widget keeps Log timestamp intact
  run("state.activeWidgetTab = 'log'; finishVoiceCapture('widget', 'drank water');");
  const voiceLog = run('db.entries[0]');
  assert.strictEqual(voiceLog.isDated, true);
  assert.strictEqual(voiceLog.hasTime, true);

  // Verify syncNativeWidget includes non-empty time, hasPhoto, dividers, and accent
  let payload = null;
  mockWindow.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { AldenWidget: { syncWidgetData: p => { payload = p; } } }
  };
  try {
    run("db.entries.push({ id:'fut1', type:'todo', text:'Future task', timestamp: new Date(Date.now()+86400000*2).toISOString(), hasTime:false, isFuture:true, isDated:true, archived:false }); syncNativeWidget();");
    assert.ok(payload, 'syncWidgetData should be called');
    assert.ok(payload.accent && payload.accent.startsWith('#'), 'expected hex accent in payload: ' + payload.accent);
    const items = JSON.parse(payload.entries);
    const editedW = items.find(x => x.id === logEntry.id);
    const photoW = items.find(x => x.id === photoEntry.id);
    const todoW = items.find(x => x.id === todoEntry.id);
    assert.ok(editedW && editedW.time && editedW.time.length > 0, 'Log must have non-empty timestamp in widget');
    assert.ok(photoW && photoW.time && photoW.time.length > 0, 'Photo log must have non-empty timestamp in widget');
    assert.strictEqual(photoW.hasPhoto, true, 'Photo log must flag hasPhoto:true');
    assert.strictEqual(todoW.time, '', 'Undated To-Do should have empty timestamp');
    assert.ok(items.some(x => x.isDivider === true && x.type === 'divider'), 'Expected section divider items');
  } finally {
    delete mockWindow.Capacitor;
  }
});

test('v17.5: loadDB() auto-repairs legacy Logs/Notes with isDated:false', () => {
  const prev = mockWindow.localStorage.getItem('alden_mvp_v15');
  try {
    const legacy = {
      settings: run('defaultData().settings'),
      entries: [
        { id: 'leg1', type: 'log', text: 'old log', timestamp: new Date().toISOString(), isDated: false, hasTime: false, isFuture: false },
        { id: 'leg2', type: 'notes', text: 'old note', timestamp: new Date().toISOString(), isDated: false, hasTime: false, isFuture: false },
        { id: 'leg3', type: 'todo', text: 'undated todo', timestamp: new Date().toISOString(), isDated: false, hasTime: false, isFuture: false }
      ]
    };
    mockWindow.localStorage.setItem('alden_mvp_v15', JSON.stringify(legacy));
    const loaded = run('loadDB()');
    assert.strictEqual(loaded.entries[0].isDated, true);
    assert.strictEqual(loaded.entries[0].hasTime, true);
    assert.strictEqual(loaded.entries[1].isDated, true);
    assert.strictEqual(loaded.entries[1].hasTime, true);
    assert.strictEqual(loaded.entries[2].isDated, false, 'Undated todo must remain undated');
  } finally {
    if (prev === null || prev === undefined) mockWindow.localStorage.removeItem('alden_mvp_v15');
    else mockWindow.localStorage.setItem('alden_mvp_v15', prev);
  }
});

test('v17.5: Android widget item puts timestamp LEFT of dot icon and supports dividers & photo icon', () => {
  const root = path.join(__dirname, '..');
  const itemXml = fs.readFileSync(path.join(root, 'android/app/src/main/res/layout/alden_widget_item.xml'), 'utf8');
  const timeIdx = itemXml.indexOf('widget_item_time');
  const glyphIdx = itemXml.indexOf('widget_item_glyph');
  const textIdx = itemXml.indexOf('widget_item_text');
  const photoIdx = itemXml.indexOf('widget_item_photo');
  assert.ok(timeIdx !== -1 && glyphIdx !== -1 && textIdx !== -1, 'missing required widget item view IDs');
  assert.ok(timeIdx < glyphIdx && glyphIdx < textIdx, 'timestamp MUST be to the LEFT of dot icon and text');
  assert.ok(photoIdx > textIdx, 'widget_item_photo should appear after text');

  const divXml = fs.readFileSync(path.join(root, 'android/app/src/main/res/layout/alden_widget_divider.xml'), 'utf8');
  assert.ok(divXml.includes('widget_divider'), 'divider layout should use @color/widget_divider');

  const widgetXml = fs.readFileSync(path.join(root, 'android/app/src/main/res/layout/alden_widget.xml'), 'utf8');
  assert.ok(widgetXml.includes('android:id="@+id/widget_root"'), 'widget root ID required for ACTION_NOOP');

  const svc = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetService.java'), 'utf8');
  assert.ok(svc.includes('return 2;'), 'AldenWidgetService getViewTypeCount must return 2');
  assert.ok(svc.includes('isDivider') && svc.includes('alden_widget_divider'), 'AldenWidgetService must render dividers');
  assert.ok(svc.includes('hasPhoto') && svc.includes('widget_item_photo'), 'AldenWidgetService must toggle photo icon');

  const provider = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetProvider.java'), 'utf8');
  assert.ok(provider.includes('KEY_ACCENT'), 'AldenWidgetProvider must read KEY_ACCENT');
  assert.ok(provider.includes('R.id.widget_root, noopPi') && provider.includes('R.id.widget_list_container, noopPi'), 'blank areas must attach ACTION_NOOP');
});

test('v17.5: QuickCaptureActivity keeps transparent blur theme, handles Back button, and plugin exposes showKeyboard', () => {
  const root = path.join(__dirname, '..');
  const qc = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/QuickCaptureActivity.java'), 'utf8');
  assert.ok(qc.includes('public void setTheme(int resid)'), 'must override setTheme to prevent BridgeActivity clobbering transparency');
  assert.ok(qc.includes('FLAG_BLUR_BEHIND') && qc.includes('setBackgroundBlurRadius'), 'must configure Android 12+ blur-behind');
  assert.ok(qc.includes('alden-overlay-back'), 'must dispatch hardware Back button to WebView');

  const plugin = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetPlugin.java'), 'utf8');
  assert.ok(plugin.includes('public void showKeyboard(PluginCall call)'), 'plugin must expose showKeyboard');
  assert.ok(plugin.includes('KEY_ACCENT'), 'plugin must persist KEY_ACCENT');
});

test('v17.5: offline Tailwind bundled for Android and prototype overlay hints removed', () => {
  const root = path.join(__dirname, '..');
  assert.ok(fs.existsSync(path.join(root, 'www/tailwindcss.min.js')), 'www/tailwindcss.min.js must exist');
  const wwwHtml = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
  assert.ok(wwwHtml.includes('./tailwindcss.min.js'), 'www/index.html must reference local ./tailwindcss.min.js');
  assert.ok(!wwwHtml.includes('https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js'), 'www/index.html must not depend on remote Tailwind CDN');
  assert.ok(!html.includes("Try 'Pay bills"), 'prototype placeholder must be removed');
  assert.ok(!html.includes('Hold <strong>Now</strong>: 2D Cal'), 'prototype overlay hint row must be removed');
});

// ---------- J. v17.6 Pixel 8 & Small-Phone Widget + App Polish Tests ----------
test('v17.6: syncNativeWidget includes overdue to-dos with short date and fontScale', () => {
  let payload = null;
  mockWindow.Capacitor = {
    isNativePlatform: () => true,
    Plugins: { AldenWidget: { syncWidgetData: p => { payload = p; } } }
  };
  try {
    run("db = defaultData(); db.settings.fontScale = 'lg'; db.settings.autoRollMissedTodos = true; db.entries.push({ id:'ov_test', type:'todo', text:'Claim blue Cross', timestamp: new Date(Date.now() - 86400000*5).toISOString(), hasTime:false, isFuture:false, isDated:true, archived:false }); syncNativeWidget();");
    assert.ok(payload, 'syncWidgetData should be called');
    assert.strictEqual(payload.fontScale, 'lg', 'fontScale must sync to native widget');
    const items = JSON.parse(payload.entries);
    const ov = items.find(x => x.id === 'ov_test');
    assert.ok(ov, 'overdue to-do must appear in native widget payload');
    assert.strictEqual(ov.isOverdue, true, 'overdue flag must be set');
    assert.ok(ov.time && ov.time.length > 0, 'overdue to-do must include short date timestamp');
  } finally {
    delete mockWindow.Capacitor;
  }
});

test('v17.6: renderRailRow suppresses duplicate main HH:MM subtitle while keeping repeat and extra reminder times', () => {
  run("db = defaultData(); db.settings.timeFormat = '24h';");
  const d = new Date(Date.now() + 86400000 * 3);
  d.setHours(15, 30, 0, 0);
  const dupEntry = { id: 'f_dup', type: 'todo', text: 'Mla09 exam', timestamp: d.toISOString(), hasTime: true, isFuture: true, isDated: true, repeat: 'none', reminderTimes: ['15:30'], archived: false };
  const rowDup = run('renderRailRow(' + JSON.stringify(dupEntry) + ', 0, 1, { isFuture: true })');
  const matches = rowDup.match(/15:30/g) || [];
  assert.strictEqual(matches.length, 1, 'duplicate 15:30 subtitle should be suppressed, got: ' + matches.length);

  const extraEntry = { ...dupEntry, id: 'f_extra', repeat: 'daily', reminderTimes: ['15:30', '09:00'] };
  const rowExtra = run('renderRailRow(' + JSON.stringify(extraEntry) + ', 0, 1, { isFuture: true })');
  assert.ok(rowExtra.includes('↻') && rowExtra.includes('09:00'), 'repeat summary and extra reminder time must remain');
  assert.strictEqual((rowExtra.match(/15:30/g) || []).length, 1, 'main 15:30 should still appear only once');
});

test('v17.6: archiveTodoAnimated passes undoFn on all completion branches and toast clears bottom bar', () => {
  const fnStart = html.indexOf('function archiveTodoAnimated(');
  const fnEnd = html.indexOf('const completeEntryAnimated', fnStart);
  const fnBody = html.slice(fnStart, fnEnd);
  const calls = [...fnBody.matchAll(/showToast\([^;]+;/g)].map(m => m[0]);
  assert.strictEqual(calls.length, 5, 'expected 5 showToast calls in archiveTodoAnimated');
  calls.forEach(c => assert.ok(c.includes('undoFn'), `missing undoFn in: ${c}`));
  assert.ok(html.includes('bottom: max(72px, calc(env(safe-area-inset-bottom) + 64px))'), '#toast must clear pinned bottom bar');
});

test('v17.6: icon-only dictate buttons, enlarged pinned bottom bar, and unified renderTodos rail layout', () => {
  for (const id of ['overlay-mic-btn', 'inline-mic-btn', 'rowedit-mic-btn']) {
    const m = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>[\\s\\S]*?<\\/button>`));
    assert.ok(m, `missing #${id}`);
    assert.ok(m[0].includes('w-8 h-8'), `#${id} should be w-8 h-8 to match neighbouring buttons`);
    assert.ok(!m[0].includes('Dictate<'), `#${id} should be icon-only with no visible Dictate text`);
  }
  assert.ok(html.includes('id="app-bottom-bar"'), 'missing #app-bottom-bar');
  const cog = html.match(/<button[^>]*id="app-settings-cog-btn"[^>]*>/);
  const goBtn = html.match(/<button[^>]*id="app-goto-date-btn"[^>]*>/);
  assert.ok(cog && cog[0].includes('w-11 h-11'), 'settings cog should be enlarged to w-11 h-11');
  assert.ok(goBtn && goBtn[0].includes('h-11'), 'Go to date button should be enlarged to h-11');
  assert.ok(html.includes('id="setting-autolog-todo"') && html.indexOf('id="setting-autolog-todo"') > html.indexOf('data-settings-group="behavior"'), 'Auto-log completed should live in Settings > Behavior');
  run("db = defaultData(); state.editingEntryId = null; renderTodos();");
  const activeHtml = getEl('app-todo-active').innerHTML;
  assert.ok(activeHtml.includes('grid-cols-[minmax(3.1rem,auto)_16px_1fr]'), 'renderTodos must use unified renderRailRow grid');
  assert.ok(activeHtml.includes('id="todo-today-anchor"'), 'renderTodos must keep #todo-today-anchor');
});

test('v17.6: native WidgetActionActivity, AldenCalendarPlugin, round glyphs, font scaling, and direct speech launcher', () => {
  const root = path.join(__dirname, '..');
  const wa = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/WidgetActionActivity.java'), 'utf8');
  assert.ok(wa.includes('toggle_todo') && wa.includes('KEY_PENDING_TOGGLES'), 'WidgetActionActivity must handle toggle_todo');
  assert.ok(wa.includes('DOUBLE_TAP_WINDOW_MS') && wa.includes('KEY_LAST_TAP_ID'), 'WidgetActionActivity must gate edit on double-tap');

  const cal = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenCalendarPlugin.java'), 'utf8');
  assert.ok(cal.includes('CalendarContract.Events') && cal.includes('upsertEvent') && cal.includes('deleteEvent') && cal.includes('openEvent'), 'AldenCalendarPlugin must implement CalendarContract sync');

  const svc = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetService.java'), 'utf8');
  assert.ok(svc.includes('"◌"') && svc.includes('"○"') && svc.includes('"●"') && svc.includes('"✓"'), 'AldenWidgetService must use round app-matching glyphs');
  assert.ok(svc.includes('setTextViewTextSize'), 'AldenWidgetService must scale text from KEY_FONT_SCALE');
  assert.ok(svc.includes('toggle_todo') && svc.includes('R.id.widget_item_glyph'), 'todo checkbox glyph must bind toggle_todo fill-in intent');

  const qc = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/QuickCaptureActivity.java'), 'utf8');
  assert.ok(qc.includes('speechLauncher') && qc.includes('voice_result') && qc.includes('AldenCalendarPlugin'), 'QuickCaptureActivity must launch speech directly and register AldenCalendarPlugin');
  assert.ok(qc.indexOf('super.onCreate(savedInstanceState);') < qc.indexOf('speechLauncher = registerForActivityResult('), 'speechLauncher must register after super.onCreate');

  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('WidgetActionActivity'), 'manifest must register WidgetActionActivity');
  assert.ok(manifest.includes('READ_CALENDAR') && manifest.includes('WRITE_CALENDAR'), 'manifest must declare calendar permissions');

  const itemXml = fs.readFileSync(path.join(root, 'android/app/src/main/res/layout/alden_widget_item.xml'), 'utf8');
  assert.ok(itemXml.includes('android:paddingStart="0dp"'), 'widget item should tighten left padding');
  assert.ok(itemXml.includes('android:layout_width="26dp"'), 'todo checkbox glyph should have wide tap target');
});

// ---------- K. v17.7 Native SAF Storage, Calendar Pull & Android Preview Parity Tests ----------
test('v17.7: AldenStoragePlugin and AldenCalendarPlugin native methods and registration', () => {
  const root = path.join(__dirname, '..');
  const st = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenStoragePlugin.java'), 'utf8');
  for (const sym of ['getBackupFolder', 'pickBackupFolder', 'writeBackupFiles', 'readBackupFolder', 'saveFileAs', 'ACTION_OPEN_DOCUMENT_TREE', 'ACTION_CREATE_DOCUMENT', 'takePersistableUriPermission']) {
    assert.ok(st.includes(sym), `AldenStoragePlugin missing ${sym}`);
  }
  const main = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/MainActivity.java'), 'utf8');
  assert.ok(main.includes('registerPlugin(AldenStoragePlugin.class)'), 'MainActivity must register AldenStoragePlugin');
  const qc = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/QuickCaptureActivity.java'), 'utf8');
  assert.ok(qc.includes('registerPlugin(AldenStoragePlugin.class)'), 'QuickCaptureActivity must register AldenStoragePlugin');

  const cal = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenCalendarPlugin.java'), 'utf8');
  for (const sym of ['listCalendars', 'pullFutureEvents', 'CalendarContract.Instances', 'ATTENDEE_STATUS_DECLINED', 'preferredIdStr']) {
    assert.ok(cal.includes(sym), `AldenCalendarPlugin missing ${sym}`);
  }
});

test('v17.7: Android preview mode toggle and mobile layout parity CSS exist', () => {
  assert.ok(html.includes('id="preview-android-btn"'), 'missing #preview-android-btn');
  assert.ok(html.includes('id="exit-android-preview-btn"'), 'missing #exit-android-preview-btn');
  assert.ok(html.includes('@media (max-width: 767px)'), 'missing mobile layout parity @media rule');
  assert.ok(html.includes('id="backup-change-folder-btn"'), 'missing #backup-change-folder-btn');
  assert.ok(html.includes('id="setting-gcal-pull"') && html.includes('id="gcal-calendar-list"') && html.includes('id="gcal-sync-now-btn"'), 'missing calendar pull/picker UI');
  assert.strictEqual(run('typeof backupToLocalMarkdownFolder'), 'function');
  assert.strictEqual(run('typeof restoreFromBackup'), 'function');
  assert.strictEqual(run('typeof exportData'), 'function');
  assert.strictEqual(run('typeof pullNativeCalendarEvents'), 'function');
  run('toggleAndroidPreviewMode();');
  assert.strictEqual(run("document.body.classList.contains('is-native-app') && document.body.classList.contains('is-android-preview')"), true, 'toggleAndroidPreviewMode should activate native preview classes');
  run('toggleAndroidPreviewMode();');
  assert.strictEqual(run("!document.body.classList.contains('is-native-app') && !document.body.classList.contains('is-android-preview')"), true, 'second toggle should exit native preview mode');
});

// ---------- L. v17.8 Minimal 1-Line Future & Recurring Row Tests ----------
test('v17.8: future rows show time only (no duplicate date) and recurring rows use minimal ↻ peek button', () => {
  run("db = defaultData(); db.settings.timeFormat = '24h';");
  const d = new Date(Date.now() + 86400000 * 5);
  d.setHours(15, 30, 0, 0);
  const shortDate = run('formatShortMonthDay(' + JSON.stringify(d.toISOString()) + ')');
  const rec = {
    id: 'rec_min_1', type: 'todo', text: 'MLA09 class',
    timestamp: d.toISOString(), hasTime: true, isFuture: true, isDated: true,
    repeat: 'weekly', repeatDays: [1, 2], repeatCount: 13,
    reminderTimes: ['15:30'], archived: false
  };
  run('db.entries.push(' + JSON.stringify(rec) + ');');
  const rowHtml = run('renderRailRow(' + JSON.stringify(rec) + ', 0, 1, { isFuture: true })');
  assert.ok(rowHtml.includes('15:30'), 'future row should show time in left column');
  assert.ok(!rowHtml.includes(shortDate), `future row must NOT duplicate date (${shortDate}) from divider`);
  assert.ok(rowHtml.includes('data-repeat-peek="rec_min_1"'), 'recurring row should render minimal ↻ peek button');
  assert.ok(!rowHtml.includes('mt-0.5 text-xs text-[var(--muted-foreground)]'), 'recurring row must stay strictly 1 line with no second-line subtitle');

  // All-day future entry should show quiet dash rather than duplicating date
  const allDay = { ...rec, id: 'rec_allday', hasTime: false, repeat: 'none', repeatDays: [], repeatCount: null, reminderTimes: [] };
  const allDayHtml = run('renderRailRow(' + JSON.stringify(allDay) + ', 0, 1, { isFuture: true })');
  assert.ok(!allDayHtml.includes(shortDate), 'all-day future row must not duplicate date');
  assert.ok(allDayHtml.includes('—'), 'all-day future row should show subtle dash');

  // peekRepeatSchedule shows full schedule in toast
  run("peekRepeatSchedule('rec_min_1');");
  const toastText = getEl('toast-msg').textContent;
  assert.ok(toastText.startsWith('↻') && toastText.includes('Mon, Tue') && toastText.includes('13 left'), 'unexpected repeat peek toast: ' + toastText);
});

// ---------- M. v17.9 Full Audit Fixes & UX Polish Tests ----------
test('v17.9: native Android audit fixes (RRULE DURATION, SAF restore write flag, futureCount decrement, overdue bg, Back, BiometricPrompt, notifications)', () => {
  const root = path.join(__dirname, '..');
  const cal = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenCalendarPlugin.java'), 'utf8');
  assert.ok(cal.includes('CalendarContract.Events.DURATION') && cal.includes('values.putNull(CalendarContract.Events.DTEND)'), 'RRULE must use DURATION instead of DTEND');

  const st = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenStoragePlugin.java'), 'utf8');
  assert.ok(st.includes('buildFolderPickerIntent(true), "handleReadBackupFolderResult"'), 'Restore picker must request write flag');
  assert.ok(st.includes('FLAG_GRANT_WRITE_URI_PERMISSION) != 0'), 'Restore must only persist URI when write permission granted');
  assert.ok(st.includes('alden-export'), 'Restore must also match exported JSON backups');
  assert.ok(st.includes('written <= 0'), 'Backup must reject when 0 files were written');

  const wa = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/WidgetActionActivity.java'), 'utf8');
  assert.ok(wa.includes('removedFuture') && wa.includes('KEY_FUTURE_COUNT'), 'WidgetActionActivity must decrement futureCount when toggling a future todo');

  const itemXml = fs.readFileSync(path.join(root, 'android/app/src/main/res/layout/alden_widget_item.xml'), 'utf8');
  assert.ok(itemXml.includes('android:layout_width="wrap_content"') && itemXml.includes('android:minWidth="46dp"'), 'widget_item_time must auto-grow for 12h lg/xl text');

  assert.ok(fs.existsSync(path.join(root, 'android/app/src/main/res/drawable/alden_widget_overdue_bg.xml')), 'missing overdue widget row drawable');
  const svc = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetService.java'), 'utf8');
  assert.ok(svc.includes('alden_widget_overdue_bg'), 'AldenWidgetService must tint overdue rows');

  const main = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/MainActivity.java'), 'utf8');
  assert.ok(main.includes('OnBackPressedCallback') && main.includes('alden-app-back'), 'MainActivity must dispatch hardware Back button to WebView');

  const plugin = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetPlugin.java'), 'utf8');
  assert.ok(plugin.includes('public void minimizeApp('), 'missing minimizeApp');
  assert.ok(plugin.includes('public void authenticateBiometric(') && plugin.includes('BiometricPrompt'), 'missing native BiometricPrompt');
  assert.ok(plugin.includes('public void scheduleNotifications(') && plugin.includes('AlarmManager'), 'missing AlarmManager scheduling');

  assert.ok(fs.existsSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenNotificationReceiver.java')), 'missing AldenNotificationReceiver');
  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('AldenNotificationReceiver') && manifest.includes('POST_NOTIFICATIONS') && manifest.includes('USE_BIOMETRIC'), 'manifest missing notification/biometric entries');
});

test('v17.9: JS fixes (IndexedDB photo helpers, Back unwind, larger check circles, tap-to-expand, warmer empty states, brand bar hidden, tight search bar)', () => {
  // Brand bar hidden in native app / Android preview; Today/Search bar visible with zero phantom top margin
  assert.ok(html.includes('body.is-native-app #ql-top-bar,'), 'Alden brand bar must be hidden on Android');
  assert.ok(html.includes('body.is-native-app #ql-root > .grid {\n      margin-top: 0 !important;'), 'native root grid must clear space-y-3 top margin');
  assert.ok(html.includes('id="rail-toolbar" class="flex flex-wrap'), '#rail-toolbar should be visible');
  assert.ok(html.includes('id="todo-toolbar" class="flex flex-wrap'), '#todo-toolbar should be visible');
  assert.ok(html.includes('id="timeline-search"') && html.includes('id="todo-search"'), 'search inputs must be present');
  assert.ok(html.includes('margin-top: 0 !important;\n      margin-bottom: 0 !important;'), 'closed #app-inline-composer must zero out space-y margins');

  // IndexedDB helpers + quota protection + notification scheduling
  for (const fn of ['openPhotoIDB', 'idbPutPhoto', 'idbHydratePhotos', 'getEntryPhotoSrc', 'syncNativeNotifications', 'handleNativeAppBack', 'toggleRowExpand']) {
    assert.strictEqual(run(`typeof ${fn}`), 'function', `missing function ${fn}`);
  }
  assert.ok(html.includes('Storage almost full'), 'saveDB must warn on localStorage quota error');

  // Larger invisible touch target around check circle
  run('db = defaultData();');
  const todo = run("db.entries.find(e => e.type === 'todo')");
  const iconHtml = run('renderNodeIcon(' + JSON.stringify(todo) + ', false)');
  assert.ok(iconHtml.includes('w-7 h-7') && iconHtml.includes('check-box'), 'todo circle should have larger invisible touch target');

  // Single-tap expand for non-note rows
  const log = run("db.entries.find(e => e.type === 'log')");
  const collapsed = run('renderRailRow(' + JSON.stringify(log) + ', 0, 1, { isFuture: false })');
  assert.ok(collapsed.includes(`toggleRowExpand('${log.id}')`) && collapsed.includes('truncate'), 'collapsed log row should support tap-to-expand');
  run(`state.expandedRows = {}; toggleRowExpand(${JSON.stringify(log.id)});`);
  const expanded = run('renderRailRow(' + JSON.stringify(log) + ', 0, 1, { isFuture: false })');
  assert.ok(expanded.includes('whitespace-pre-wrap break-words'), 'expanded log row should wrap full text');

  // Cold-start launch deduplication
  run("state._lastLaunchSig = null; handleWidgetLaunchAction({ action: 'capture', mode: 'log', overlayOnly: true });");
  assert.ok(getEl('capture-overlay').classList.contains('is-open'));
  run("document.getElementById('capture-overlay').classList.remove('is-open'); handleWidgetLaunchAction({ action: 'capture', mode: 'log', overlayOnly: true });");
  assert.ok(!getEl('capture-overlay').classList.contains('is-open'), 'duplicate launch within 1200ms should be ignored');
  run("state.isOverlayOnly = false; document.body.classList.remove('is-overlay-only'); state._lastLaunchSig = null;");

  // Warmer empty states
  assert.ok(html.includes('Your timeline is clear — tap + New to capture.'));
  assert.ok(html.includes('No active to-dos — tap + New to add one.'));
  assert.ok(html.includes('No archived to-dos yet.'));
});

test('v17.10: Empty date rows hidden (past & future), timelineFutureCount setting, top-aligned Go-to-Date, todo-day-anchor prefix', () => {
  run(`
    db = defaultData();
    state.appTab = 'timeline';
    state.activeDateFilter = null;
    state.hashtagFilter = null;
    state.jumpedDateKey = null;
    document.getElementById('timeline-search').value = '';
    renderRailFeed();
  `);
  const todayKey = run('toLocalDateKey(new Date())');
  const emptyFutKey = run(`addDaysToDateKey(${JSON.stringify(todayKey)}, 19)`);
  const emptyPastKey = run(`addDaysToDateKey(${JSON.stringify(todayKey)}, -28)`);
  const railHtml = getEl('timeline-list').innerHTML;
  assert.ok(!railHtml.includes(`id="day-anchor-${emptyFutKey}"`), 'empty future date must be hidden');
  assert.ok(!railHtml.includes(`id="day-anchor-${emptyPastKey}"`), 'empty past date must be hidden');
  assert.ok(railHtml.includes('h-[90vh]'), 'missing bottom spacer so lower days can scroll to top');

  // timelineFutureCount setting (0..20) caps visible future events & hides future zone at 0
  assert.ok(html.includes('id="setting-timeline-future-dec"') && html.includes('id="setting-timeline-future-val"') && html.includes('id="setting-timeline-future-inc"'), 'missing timeline future count stepper');
  run("db.settings.timelineFutureCount = 2; renderExportStats(); renderRailFeed();");
  assert.strictEqual(getEl('setting-timeline-future-val').textContent, '2');
  const limitedHtml = getEl('timeline-list').innerHTML;
  assert.ok(limitedHtml.includes('Exercise &amp; stretch'), 'soonest future event should be visible');
  assert.ok(!limitedHtml.includes('Weekend cabin trip prep'), 'farther future event beyond cap should be hidden');
  run("stepPinnedTodos('timelineFuture', -10);");
  assert.strictEqual(run('db.settings.timelineFutureCount'), 0, 'timelineFutureCount must clamp at 0');
  assert.ok(!getEl('timeline-list').innerHTML.includes('class="future-zone'), 'future zone should hide when timelineFutureCount is 0');
  run("stepPinnedTodos('timelineFuture', 99);");
  assert.strictEqual(run('db.settings.timelineFutureCount'), 20, 'timelineFutureCount must clamp at 20');
  run("db.settings.timelineFutureCount = 10;");

  // pickGotoDate renders ONLY the picked empty date divider (no empty neighbors) and sets initialScrollDone = true
  run("state.initialScrollDone = false; pickGotoDate('2025-05-10');");
  assert.strictEqual(run('state.initialScrollDone'), true, 'pickGotoDate must prevent initial auto-scroll override');
  const jHtml = getEl('timeline-list').innerHTML;
  assert.ok(jHtml.includes('id="day-anchor-2025-05-10"'), 'jumped date divider must render');
  assert.ok(!jHtml.includes('id="day-anchor-2025-05-11"'), 'empty neighboring date 2025-05-11 must stay hidden');
  assert.ok(!jHtml.includes('id="day-anchor-2025-05-09"'), 'empty neighboring date 2025-05-09 must stay hidden');

  // renderTodos uses todo-day-anchor- prefix (no duplicate day-anchor- IDs)
  run("renderTodos();");
  const futTodoHtml = getEl('app-todo-future').innerHTML;
  const actTodoHtml = getEl('app-todo-active').innerHTML;
  assert.ok(!futTodoHtml.includes('id="day-anchor-') && !actTodoHtml.includes('id="day-anchor-'), 'renderTodos must not emit duplicate day-anchor- IDs');
  assert.ok(actTodoHtml.includes('id="todo-day-anchor-2025-05-10"'), 'renderTodos must render jumped todo-day-anchor-');
  assert.ok(actTodoHtml.includes('id="todo-today-anchor"'), 'renderTodos must keep #todo-today-anchor');

  // scrollAnchorToTop snaps mock scroller directly to target offsetTop
  const scrolledTop = run(`
    const sc = document.getElementById('rail-scroll-container');
    const a = { offsetTop: 642 };
    sc.scrollTop = 0;
    scrollAnchorToTop(sc, a, false);
    sc.scrollTop;
  `);
  assert.strictEqual(scrolledTop, 642, 'scrollAnchorToTop must align anchor to top');
});

test('v17.11: Full-width layout, search clear X, safe-area Notes bar, bigger headings/buttons, overlay mode fix, gallery chooser, widget rails & PendingIntents', () => {
  // Layout width fix (Notes skewed left & Search shrinking left)
  assert.ok(html.includes('align-items: stretch !important;'), 'native root grid must stretch full width');
  assert.ok(html.includes('width: 100% !important;'), 'native #pane-app must fill 100% width');

  // Search clear X buttons toggle with input text
  assert.ok(html.includes('id="timeline-search-clear"') && html.includes('id="todo-search-clear"'), 'missing search clear buttons');
  run("document.getElementById('timeline-search').value = 'coffee'; renderRailFeed();");
  assert.ok(!getEl('timeline-search-clear').classList.contains('hidden'), 'timeline clear X should show when text entered');
  run("clearSearchInput('timeline');");
  assert.strictEqual(getEl('timeline-search').value, '', 'clearSearchInput should empty input');
  assert.ok(getEl('timeline-search-clear').classList.contains('hidden'), 'timeline clear X should hide when empty');
  run("document.getElementById('todo-search').value = 'rent'; renderTodos();");
  assert.ok(!getEl('todo-search-clear').classList.contains('hidden'), 'todo clear X should show when text entered');
  run("clearSearchInput('todo');");
  assert.strictEqual(getEl('todo-search').value, '', 'clearSearchInput(todo) should empty input');

  // Section headings larger than entry text + Notes safe area + bigger format buttons
  assert.ok(html.includes('id="app-tab-track"') && html.includes('text-base font-semibold'), 'tab headings should use text-base font-semibold');
  assert.ok(html.includes('font-size: 0.95rem;'), 'action pills should be larger than entry text');
  assert.ok(html.includes('id="notes-fs-topbar"') && html.includes('--alden-safe-top'), 'notes modal top bar must respect safe-area inset');
  assert.ok(html.includes('id="notes-fs-formatbar"') && html.includes('min-w-[38px] h-10'), 'notes formatting buttons must be larger');
  assert.ok(html.includes('id="exit-android-preview-btn"') && html.includes('bottom-[18px] left-[72px]'), 'exit preview button must sit in bottom bar clear of header & Go to date');

  // Overlay mode switch to Notes must NOT call closeOverlay() (which kills QuickCaptureActivity)
  const setModeSrc = html.slice(html.indexOf('function setComposerMode('), html.indexOf('function syncComposerScroll('));
  assert.ok(!setModeSrc.includes("if (scope === 'overlay') closeOverlay();"), 'overlay->notes switch must not call closeOverlay()');
  assert.ok(html.includes('closeOverlayFromBackdrop()'), 'overlay backdrop should guard against mode pill pointerup');

  // Photo picker allows recent photos/screenshots (no capture="environment" lock)
  assert.ok(!html.includes('capture="environment"'), 'camera-file-input must allow choosing recent photos & screenshots');

  // Native widget PendingIntents, direct mic/photo launcher, chooser, and rail connectors
  const root = path.resolve(__dirname, '..');
  const providerJava = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetProvider.java'), 'utf8');
  assert.ok(providerJava.includes('intent.setAction("com.alden.app.WIDGET_"') && providerJava.includes('alden://widget/'), 'widget PendingIntents must have unique action & data URI');
  const actionJava = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/WidgetActionActivity.java'), 'utf8');
  assert.ok(actionJava.includes('DOUBLE_TAP_WINDOW_MS = 750L') && actionJava.includes('com.alden.app.WIDGET_EDIT'), 'WidgetActionActivity should use 750ms window & unique edit action');
  const qcJava = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/QuickCaptureActivity.java'), 'utf8');
  assert.ok(qcJava.includes('voice_wait') && qcJava.includes('photo_wait') && qcJava.includes('photoLauncher') && qcJava.includes('photo_result'), 'QuickCaptureActivity must handle wait states & direct photo chooser');
  const pluginJava = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/AldenWidgetPlugin.java'), 'utf8');
  assert.ok(pluginJava.includes('Intent.createChooser') && pluginJava.includes('EXTRA_INITIAL_INTENTS'), 'AldenWidgetPlugin must offer gallery + camera chooser');
  const itemXml = fs.readFileSync(path.join(root, 'android/app/src/main/res/layout/alden_widget_item.xml'), 'utf8');
  assert.ok(itemXml.includes('widget_rail_top') && itemXml.includes('widget_rail_bottom'), 'alden_widget_item.xml must include rail connectors');
  assert.ok(fs.existsSync(path.join(root, 'android/app/src/main/res/drawable/alden_widget_rail_line.xml')), 'missing alden_widget_rail_line.xml');

  // Keyboard / IME inset protection + Text size XL overflow fix
  const manifestXml = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifestXml.includes('android:windowSoftInputMode="adjustResize"'), 'MainActivity must declare adjustResize');
  const mainJava = fs.readFileSync(path.join(root, 'android/app/src/main/java/com/alden/app/MainActivity.java'), 'utf8');
  assert.ok(mainJava.includes('WindowInsetsCompat.Type.ime()') && mainJava.includes('--alden-kb-bottom'), 'MainActivity must inject IME inset');
  assert.ok(qcJava.includes('WindowInsetsCompat.Type.ime()') && qcJava.includes('--alden-kb-bottom'), 'QuickCaptureActivity must inject IME inset');
  assert.ok(html.includes('--alden-kb-bottom') && html.includes('id="font-scale-controls" class="grid grid-cols-4'), 'missing --alden-kb-bottom or grid-cols-4 font-scale-controls');
});

async function runAsyncV177Tests() {
  let asyncPassed = 0;
  let asyncFailed = 0;
  const check = async (name, fn) => {
    try { await fn(); asyncPassed++; }
    catch (err) { asyncFailed++; failures.push(`${name}: ${err.message}`); }
  };

  await check('v17.7 async: JS backup, restore, and Save As export invoke AldenStoragePlugin', async () => {
    let writeArgs = null, readArgs = null, saveArgs = null;
    mockWindow.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        AldenStorage: {
          writeBackupFiles: async (args) => { writeArgs = args; return { written: 3, folderName: 'AldenBackup' }; },
          readBackupFolder: async (args) => { readArgs = args; return { jsonText: JSON.stringify({ entries: [{ id: 'rst1', type: 'log', text: 'Restored ok', timestamp: new Date().toISOString(), hasTime: true, isDated: true }] }), mdFilesJson: '{}', folderName: 'AldenBackup' }; },
          saveFileAs: async (args) => { saveArgs = args; return { saved: true, filename: args.filename }; }
        }
      }
    };
    try {
      run('db = defaultData();');
      await run('backupToLocalMarkdownFolder(true)');
      assert.ok(writeArgs && writeArgs.forcePick === true, 'backupToLocalMarkdownFolder(true) must pass forcePick:true');
      const filesObj = JSON.parse(writeArgs.filesJson);
      assert.ok(filesObj['_alden_backup.json'], 'backup payload must include _alden_backup.json');
      assert.strictEqual(run('db.settings.backupFolderName'), 'AldenBackup');

      await run('restoreFromBackup()');
      assert.ok(readArgs && readArgs.forcePick === true, 'restoreFromBackup must call readBackupFolder');
      assert.ok(run("db.entries.some(e => e.id === 'rst1')"), 'restored entry should appear in db.entries');

      await run("exportData('md')");
      assert.ok(saveArgs && saveArgs.filename === 'alden-export.md' && saveArgs.mimeType === 'text/markdown', 'exportData must call saveFileAs');
    } finally {
      delete mockWindow.Capacitor;
    }
  });

  await check('v17.7 async: pullNativeCalendarEvents inserts future/shared events and deduplicates', async () => {
    const futMs = Date.now() + 86400000 * 3;
    mockWindow.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        AldenCalendar: {
          checkCalendarPermission: async () => ({ granted: true }),
          listCalendars: async () => ({ calendars: [{ id: 'cal_1', name: 'Personal', color: '#4d7c6f', isPrimary: true, canWrite: true }, { id: 'cal_2', name: 'Shared Family', color: '#3b6fb6', isPrimary: false, canWrite: true }] }),
          pullFutureEvents: async () => ({
            events: [
              { eventId: 'ev101', calendarId: 'cal_2', title: 'Soccer practice', startMs: futMs, endMs: futMs + 3600000, allDay: false, hasAlarm: true },
              { eventId: 'ev102', calendarId: 'cal_1', title: 'Mom birthday', startMs: futMs + 86400000, endMs: futMs + 172800000, allDay: true, hasAlarm: false }
            ]
          })
        }
      }
    };
    try {
      run("db = defaultData(); db.entries = []; db.settings.gcal = { connected: true, syncFutureTodos: true, pullFutureEvents: true, selectedCalendarIds: ['cal_1','cal_2'], writeCalendarId: '', hashtagFilter: '' };");
      const added = await run('pullNativeCalendarEvents()');
      assert.strictEqual(added, 2, 'should pull 2 future calendar events');
      assert.strictEqual(run('db.entries.length'), 2);
      assert.ok(run("db.entries.some(e => e.text === 'Soccer practice' && e.fromCalendar === true && e.durationMinutes === 60)"));
      assert.ok(run("db.entries.some(e => e.text === 'Mom birthday' && e.hasTime === false)"));

      const addedAgain = await run('pullNativeCalendarEvents()');
      assert.strictEqual(addedAgain, 0, 'duplicate pull should not insert duplicate entries');
      assert.strictEqual(run('db.entries.length'), 2);
    } finally {
      delete mockWindow.Capacitor;
    }
  });

  const totP = passed + asyncPassed;
  const totF = failed + asyncFailed;
  console.log(`TOTAL: ${totP + totF} | PASSED: ${totP} | FAILED: ${totF}`);
  if (failures.length) {
    console.log('\nFAILURES:');
    failures.forEach(f => console.log('  - ' + f));
    process.exit(1);
  }
}
runAsyncV177Tests();
