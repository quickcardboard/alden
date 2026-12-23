// The When sheet: tap the date pill, pick a day and a time below the composer.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const app = loadApp();
const { run, getEl } = app;
const json = v => JSON.parse(JSON.stringify(v));

function fresh(text = '') {
  run(`db = defaultData(); state.composers.inline = makeComposerState('auto'); document.getElementById('inline-input').value = ${JSON.stringify(text)}; closeAllFloatingPopovers();`);
}
const composer = () => json(run('state.composers.inline'));
const sheet = () => getEl('when-sheet').innerHTML;
const local = iso => { const d = new Date(iso); return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]; };

test('tapping the pill opens the sheet without changing the date', () => {
  fresh('dentist friday 3pm');
  run("toggleWhenSheet('inline')");
  assert.strictEqual(run('isWhenSheetOpen()'), true);
  assert.strictEqual(composer().manualDateISO, null, 'opening must not overwrite the parsed date');
  const html = getEl('when-sheet').innerHTML;
  assert.ok(html.includes('ql-when-days'), 'two-week strip shown');
  assert.ok((html.match(/ql-when-day /g) || []).length === 14, '14 days');
  run("toggleWhenSheet('inline')");
  assert.strictEqual(run('isWhenSheetOpen()'), false, 'a second tap closes it (no reset)');
});

test('picking a day keeps a typed time', () => {
  fresh('dentist 3pm');
  run("openWhenSheet('inline'); whenPickDay(2027, 0, 15)");
  const r = json(run("parseEntry(document.getElementById('inline-input').value, state.composers.inline)"));
  assert.deepStrictEqual(local(r.timestamp), [2027, 0, 15, 15, 0]);
  assert.strictEqual(r.cleanText, 'Dentist');
});

test('a time preset sets the time and closes the sheet', () => {
  fresh('call bank');
  run("openWhenSheet('inline'); whenPickDay(2027, 0, 15); whenPickTime(900, true)");
  const c = composer();
  assert.deepStrictEqual(local(c.manualDateISO), [2027, 0, 15, 15, 0]);
  assert.strictEqual(c.manualHasTime, true);
  assert.deepStrictEqual(c.reminderTimes, ['15:00']);
  assert.strictEqual(run('isWhenSheetOpen()'), false);
});

test('a hand-picked time survives changing the day', () => {
  fresh('call bank');
  run("openWhenSheet('inline'); whenPickTime(615); whenPickDay(2027, 1, 2)");
  assert.deepStrictEqual(local(composer().manualDateISO), [2027, 1, 2, 10, 15]);
  assert.strictEqual(run('isWhenSheetOpen()'), true, 'the drum keeps the sheet open');
});

test('No time keeps the day and drops the time', () => {
  fresh('call bank');
  run("openWhenSheet('inline'); whenPickDay(2027, 0, 15); whenPickTime(900); whenPickTime(null, true)");
  const c = composer();
  assert.strictEqual(c.manualHasTime, false);
  assert.deepStrictEqual(c.reminderTimes, []);
  assert.deepStrictEqual(local(c.manualDateISO).slice(0, 3), [2027, 0, 15]);
});

test('Clear goes back to what the text says', () => {
  fresh('call bank tomorrow');
  run("openWhenSheet('inline'); whenPickDay(2027, 0, 15); whenPickTime(900); whenClear()");
  const c = composer();
  assert.strictEqual(c.manualDateISO, null);
  assert.strictEqual(c.manualHasTime, false);
  const r = json(run("parseEntry(document.getElementById('inline-input').value, state.composers.inline)"));
  const t = new Date(); t.setDate(t.getDate() + 1);
  assert.strictEqual(new Date(r.timestamp).toDateString(), t.toDateString());
});

test('the calendar pages any number of months', () => {
  fresh('trip');
  run("openWhenSheet('inline'); toggleWhenCalendar()");
  for (let i = 0; i < 14; i++) run('whenShiftMonth(1)');
  const now = new Date();
  const want = new Date(now.getFullYear(), now.getMonth() + 14, 1);
  assert.strictEqual(run('state.when.calM'), want.getMonth());
  assert.strictEqual(run('state.when.calY'), want.getFullYear());
  assert.ok(getEl('when-sheet').innerHTML.includes('ql-when-cal-grid'));
});

test('the exact-time drum sets 30-minute times and stays open', () => {
  fresh('call bank');
  run("openWhenSheet('inline'); toggleWhenDrum()");
  const html = getEl('when-drum-host').innerHTML;
  assert.ok(html.includes('data-val="570"') && !html.includes('data-val="555"'), 'drum has 30-minute steps');
  run("pickDrumValue('when-drum', 570)");
  assert.deepStrictEqual(composer().reminderTimes, ['09:30']);
  assert.strictEqual(run('isWhenSheetOpen()'), true);
  assert.ok(getEl('when-drum-host').innerHTML.includes('data-val="570"'), 'drum not rebuilt');
});

test('a preset sets the time without closing the sheet', () => {
  fresh('call bank');
  run("openWhenSheet('inline'); whenPresetClick(18 * 60)");
  assert.deepStrictEqual(composer().reminderTimes, ['18:00']);
  assert.strictEqual(run('isWhenSheetOpen()'), true);
});

test('the day strip shows the chosen day and starts on the week-start day', () => {
  fresh('call bank');
  run("db.settings.weekStart = 1; openWhenSheet('inline')");
  const first = () => (sheet().match(/aria-label="(\w+)day/) || [])[1];
  assert.strictEqual(first(), 'Mon', 'strip starts on Monday');
  const far = run("(() => { const d = new Date(); d.setDate(d.getDate() + 40); return [d.getFullYear(), d.getMonth(), d.getDate(), d.toDateString()]; })()");
  run(`whenPickDay(${far[0]}, ${far[1]}, ${far[2]})`);
  assert.ok(sheet().includes('class="ql-when-day  is-selected"') || /is-selected" aria-label/.test(sheet()), 'chosen day visible in the strip');
  run("db.settings.weekStart = 0; renderWhenSheet()");
  assert.strictEqual(first(), 'Sun', 'strip starts on Sunday');
});

test('Back closes the sheet before leaving the composer', () => {
  fresh('call bank');
  run("document.getElementById('photo-lightbox').classList.add('hidden'); openWhenSheet('inline'); handleNativeAppBack()");
  assert.strictEqual(run('isWhenSheetOpen()'), false);
});

const parsedNow = (scope = 'inline') => json(run(`parseEntry(document.getElementById('${scope}-input').value, state.composers.${scope})`));

test('Date only removes a time written in the text, also after another pick; one typed later counts', () => {
  fresh('dentist tomorrow 3pm');
  run("openWhenSheet('inline'); whenPickTime(null)");
  let r = parsedNow();
  assert.deepStrictEqual([r.hasTime, r.reminderTimes, r.dateDetected], [false, [], true]);
  const t = new Date(); t.setDate(t.getDate() + 1);
  assert.strictEqual(new Date(r.timestamp).toDateString(), t.toDateString());
  run("whenPickTime(1080); whenPickTime(null)");
  assert.strictEqual(parsedNow().hasTime, false, 'after a hand-picked time');
  getEl('inline-input').value = 'dentist tomorrow 5pm';
  assert.deepStrictEqual(parsedNow().reminderTimes, ['17:00']);
  getEl('inline-input').value = 'dentist tomorrow 3pm';
  run('whenClear()');
  assert.deepStrictEqual(parsedNow().reminderTimes, ['15:00'], 'Clear: what the text says');
});

function edit(text, more = {}) {
  run(`db = defaultData(); db.settings.stripTitle = false; db.entries = [Object.assign({ id: 'e1', type: 'todo', text: ${JSON.stringify(text)}, timestamp: new Date(2027, 0, 15, 9).toISOString(), hasTime: false, isDated: true, repeat: 'none', reminderTimes: [] }, ${JSON.stringify(more)})]; startInlineEdit('e1');`);
  getEl('rowedit-input').value = text;
}
const off = (w, scope = 'rowedit') => run(`setParsedWord('${scope}', ${JSON.stringify(w)}, false)`);

test('turning off the date word of a saved entry goes back to Now', () => {
  edit('call bank today');
  off('today');
  assert.strictEqual(parsedNow('rowedit').dateDetected, false);
  assert.strictEqual(getEl('rowedit-date-text').textContent, 'Now');
  run("saveInlineEdit('e1')");
  assert.strictEqual(run('db.entries[0].isDated'), false);
});

test('turning off "today" after Date only goes back to Now', () => {
  fresh('call bank today');
  run("openWhenSheet('inline'); whenPickTime(null)");
  off('today', 'inline');
  assert.strictEqual(parsedNow().dateDetected, false);
  fresh('call bank tomorrow 3pm');
  run("openWhenSheet('inline'); whenPickTime(null)");
  off('tomorrow', 'inline');
  assert.strictEqual(parsedNow().dateDetected, false, 'the dropped time does not come back');
});

test('turning off only the time keeps the saved day; the repeat goes with its words', () => {
  edit('call bank tomorrow 3pm', { hasTime: true, reminderTimes: ['15:00'], timestamp: new Date(2027, 0, 15, 15).toISOString() });
  off('3pm');
  let r = parsedNow('rowedit');
  assert.deepStrictEqual([local(r.timestamp).slice(0, 3), r.hasTime], [[2027, 0, 15], false]);
  edit('call bank every friday', { repeat: 'weekly', repeatDays: [5] });
  off('every friday');
  r = parsedNow('rowedit');
  assert.deepStrictEqual([r.repeat, r.dateDetected], ['none', false]);
});

test('a day picked by hand survives turning a word off', () => {
  fresh('buy friday magazine tomorrow');
  run("openWhenSheet('inline'); whenPickDay(2027, 0, 15)");
  off('tomorrow', 'inline');
  assert.deepStrictEqual(local(parsedNow().timestamp).slice(0, 3), [2027, 0, 15]);
});

test('a saved date-only entry with a time in its text stays date only', () => {
  edit('call bank 3pm');
  assert.strictEqual(parsedNow('rowedit').hasTime, false);
});

test('date words stay underlined when the entry holds its date, without leaving the title', () => {
  edit('call bank today');
  run("updateComposerLive('rowedit')");
  assert.match(getEl('rowedit-hl-backdrop').innerHTML, /<mark class="ql-parsed-tok">today<\/mark>/);
  assert.strictEqual(parsedNow('rowedit').cleanText, 'Call bank today');
});

test('"today" in a log is not a date: the log keeps the time it was written', () => {
  for (const t of ['Finally slept a little more today', 'today I went to the gym']) {
    fresh(t);
    const r = parsedNow();
    assert.deepStrictEqual([r.type, r.dateDetected, r.matchedRanges, r.cleanText.length], ['log', false, [], t.length], t);
  }
  fresh('call bank today');
  assert.strictEqual(parsedNow().dateDetected, true, 'a to-do for today is one');
  fresh('woke up today at 7am');
  assert.strictEqual(parsedNow().hasTime, true);
});

test('Clear in a log goes to Now, also for a saved one', () => {
  fresh('Went to the gym yesterday at 3pm');
  run("openWhenSheet('inline'); whenClear()");
  assert.strictEqual(parsedNow().dateDetected, false);
  edit('Went to the gym yesterday at 3pm', { type: 'log', hasTime: true, reminderTimes: ['15:00'] });
  run("openWhenSheet('rowedit'); whenClear()");
  assert.strictEqual(getEl('rowedit-date-text').textContent, 'Now');
  run("saveInlineEdit('e1')");
  assert.strictEqual(run('db.entries[0].hasTime'), true);
  assert.ok(Math.abs(new Date(run('db.entries[0].timestamp')) - Date.now()) < 5000);
});

test('Clear in a to-do: first what was picked by hand, then the date in the text', () => {
  fresh('call bank tomorrow');
  run("openWhenSheet('inline'); whenPickDay(2027, 0, 15); whenClear()");
  assert.strictEqual(parsedNow().dateDetected, true);
  run('whenClear()');
  assert.strictEqual(parsedNow().dateDetected, false);
});
