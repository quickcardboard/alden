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

test('the exact-time drum sets 15-minute times', () => {
  fresh('call bank');
  run("openWhenSheet('inline'); toggleWhenDrum()");
  assert.ok(getEl('when-drum-host').innerHTML.includes('data-val="555"'), 'drum has 15-minute steps');
  run("pickDrumValue('when-drum', 555)");
  assert.deepStrictEqual(composer().reminderTimes, ['09:15']);
});

test('Back closes the sheet before leaving the composer', () => {
  fresh('call bank');
  run("document.getElementById('photo-lightbox').classList.add('hidden'); openWhenSheet('inline'); handleNativeAppBack()");
  assert.strictEqual(run('isWhenSheetOpen()'), false);
});
