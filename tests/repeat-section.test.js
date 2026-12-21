// Repeat, as a section of the When sheet, and how it combines with typed text.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const { run, getEl } = loadApp();
const json = v => JSON.parse(JSON.stringify(v));

function open(text) {
  run(`db = defaultData(); state.composers.inline = makeComposerState('auto'); document.getElementById('inline-input').value = ${JSON.stringify(text)}; closeAllFloatingPopovers(); openWhenSheet('inline', 'repeat');`);
}
const parsed = () => json(run("parseEntry(document.getElementById('inline-input').value, state.composers.inline)"));
const sheet = () => getEl('when-sheet').innerHTML;

test('the sheet shows the repeat typed in the text', () => {
  open('gym every monday 7am');
  assert.match(sheet(), /class="is-active" aria-pressed="true" onclick="whenSetRepeat\('weekly'\)"/);
  assert.ok(sheet().includes('Every week on Mon'), sheet());
});

test('None turns off a typed repeat and keeps the title clean', () => {
  open('gym every monday 7am');
  run("whenSetRepeat('none')");
  const r = parsed();
  assert.strictEqual(r.repeat, 'none');
  assert.strictEqual(r.cleanText, 'Gym');
  assert.strictEqual(new Date(r.timestamp).getDay(), 1, 'still next Monday, once');
});

test('choosing a repeat keeps the typed date and removes it from the title', () => {
  open('anniversary dinner dec 28');
  run("whenSetRepeat('yearly')");
  const r = parsed();
  assert.strictEqual(r.repeat, 'yearly');
  const d = new Date(r.timestamp);
  assert.deepStrictEqual([d.getMonth(), d.getDate()], [11, 28]);
  assert.strictEqual(r.cleanText, 'Anniversary dinner');
  assert.ok(sheet().includes('Every year on Dec 28'));
});

test('weekly uses the weekday of the chosen date, not today', () => {
  open('dentist');
  const day = new Date(); day.setDate(day.getDate() + 3);
  run(`whenPickDay(${day.getFullYear()}, ${day.getMonth()}, ${day.getDate()}); whenSetRepeat('weekly')`);
  assert.deepStrictEqual(parsed().repeatDays, [day.getDay()]);
});

test('"every other tuesday" opens as every 2 weeks on Tue and keeps it', () => {
  open('piano every other tuesday');
  assert.ok(sheet().includes('Every 2 weeks on Tue'), sheet());
  run("whenSetRepeat('weekly')");
  const r = parsed();
  assert.strictEqual(r.repeatInterval, 2);
  assert.deepStrictEqual(r.repeatDays, [2]);
  assert.strictEqual(r.cleanText, 'Piano');
});

test('weekday chips, interval and the summary', () => {
  open('swim');
  run("whenPickDay(2027, 0, 4); whenSetRepeat('weekly'); whenToggleRepeatDay(3); whenSetRepeatInterval(2)");
  const r = parsed();
  assert.deepStrictEqual(r.repeatDays, [1, 3]);
  assert.strictEqual(r.repeatInterval, 2);
  assert.ok(sheet().includes('Every 2 weeks on Mon and Wed'));
  run('whenToggleRepeatDay(1); whenToggleRepeatDay(3)');
  assert.deepStrictEqual(parsed().repeatDays, [3], 'the last day cannot be removed');
});

test('monthly offers the day or the weekday of the chosen date', () => {
  open('book club');
  run("whenPickDay(2027, 0, 29); whenSetRepeat('monthly')"); // Fri Jan 29 2027: 5th Friday, the last one
  assert.deepStrictEqual(parsed().repeatMonthDays, [29]);
  assert.ok(sheet().includes('On the 29th') && sheet().includes('Last Fri'));
  run("whenSetMonthlyMode('last')");
  assert.strictEqual(parsed().repeatByDay, '-1FR');
  assert.ok(sheet().includes('Every month on the last Friday'));
});

test('ends after N times uses a drum', () => {
  open('physio');
  run("whenSetRepeat('daily'); whenSetRepeatEnd('after')");
  assert.strictEqual(parsed().repeatCount, 5);
  assert.ok(getEl('when-count-host').innerHTML.includes('12 times'), 'count drum mounted');
  run("pickDrumValue('when-count-drum', 12)");
  assert.strictEqual(parsed().repeatCount, 12);
  assert.strictEqual(run("describeRepeat(parseEntry(document.getElementById('inline-input').value, state.composers.inline), new Date())"), 'Every day, 12 times');
});

test('ends on a date', () => {
  open('physio');
  run("whenSetRepeat('daily'); whenSetRepeatEnd('until'); whenPickUntil(2027, 2, 15)");
  const r = parsed();
  assert.strictEqual(r.repeatCount, null);
  const u = new Date(r.repeatUntil);
  assert.deepStrictEqual([u.getFullYear(), u.getMonth(), u.getDate()], [2027, 2, 15]);
  assert.ok(sheet().includes('until Mar 15'));
});

test('a repeat with no date starts on its first weekday', () => {
  open('team sync');
  run("whenSetRepeat('weekly'); whenToggleRepeatDay((new Date().getDay() + 2) % 7); whenToggleRepeatDay(new Date().getDay())");
  const want = (new Date().getDay() + 2) % 7;
  assert.strictEqual(new Date(parsed().timestamp).getDay(), want);
});

test('editing a saved repeating entry keeps its repeat', () => {
  run("db = defaultData(); db.entries = [{ id: 'r1', type: 'todo', text: 'Gym', timestamp: new Date(2027, 0, 4, 7).toISOString(), isDated: true, hasTime: true, repeat: 'weekly', repeatDays: [1, 3], repeatInterval: 1, repeatMonthDays: [], reminderTimes: ['07:00'] }];");
  run("openOverlayForEdit('r1')");
  const r = json(run("parseEntry('Gym', state.composers.overlay)"));
  assert.strictEqual(r.repeat, 'weekly');
  assert.deepStrictEqual(r.repeatDays, [1, 3]);
});

test('Repeat starts collapsed when the sheet opens from the date pill', () => {
  run(`db = defaultData(); state.composers.inline = makeComposerState('auto'); document.getElementById('inline-input').value = 'gym every monday 7am'; closeAllFloatingPopovers(); openWhenSheet('inline');`);
  assert.ok(sheet().includes('aria-expanded="false" onclick="toggleWhenRepeat()"'), sheet());
  assert.ok(sheet().includes('Every week on Mon'), 'the collapsed row shows the rule');
  assert.ok(!sheet().includes("whenSetRepeat('weekly')"), 'frequency buttons hidden');
  run('toggleWhenRepeat()');
  assert.ok(sheet().includes("whenSetRepeat('weekly')"));
});
