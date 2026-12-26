// The parser may only act on words that are clearly a schedule. Each rule here is
// tested twice: what it must read, and the look-alikes it must leave alone.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

// The app with its clock stopped: Tuesday 22 December 2026, at the given time.
function appAt(h, m = 0) {
  const now = new Date(2026, 11, 22, h, m).getTime();
  class FixedDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  }
  const app = loadApp({ globals: { Date: FixedDate } });
  return (text, mode = 'auto') => {
    app.ctx.__t = text; app.ctx.__m = mode;
    const r = JSON.parse(app.run('JSON.stringify(parseEntry(__t, makeComposerState(__m)))'));
    const d = new Date(r.timestamp), pad = n => String(n).padStart(2, '0');
    r.when = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}` + (r.hasTime ? ` ${pad(d.getHours())}:${pad(d.getMinutes())}` : '');
    return r;
  };
}
const day = appAt(11), night = appAt(21);

// [text, type, when, title, repeat]
const READ = [
  ['Pick up kids at 5', 'todo', '12-22 17:00', 'Pick up kids'],
  ['call Sam at 9', 'todo', '12-23 09:00', 'Call Sam'],
  ['call Sam at five', 'todo', '12-22 17:00', 'Call Sam'],
  ['at five thirty pm call Jo', 'todo', '12-22 17:30', 'Call Jo'],
  ['take vitamins every morning', 'todo', '12-23 09:00', 'Take vitamins', 'daily'],
  ['every morning take vitamins', 'todo', '12-23 09:00', 'Take vitamins', 'daily'],
  ['every night at 10 read', 'todo', '12-22 22:00', 'Read', 'daily'],
  ['read every night at 10', 'todo', '12-22 22:00', 'Read', 'daily'],
  ['woke up at 6:30', 'log', '12-22 06:30', 'Woke up'],
  ['went to bed at 11', 'log', '12-21 23:00', 'Went to bed'],
  ['water plants every 3 days starting Sunday', 'todo', '12-27', 'Water plants', 'daily'],
  ['weekly review every Friday at 4', 'todo', '12-25 16:00', 'Weekly review', 'weekly'],
  ['Christmas dinner at 6', 'log', '12-25 18:00', 'Christmas dinner'],
  ['three days from now call Jo', 'todo', '12-25', 'Call Jo'],
  ['remind me to check the oven in 3 minutes', 'todo', '12-22 11:03', 'Check the oven'],
  ['dinner tomorrow at 7', 'log', '12-23 19:00', 'Dinner'],
  ['take meds daily', 'todo', '12-23', 'Take meds', 'daily'],
  ['see grandma on Christmas', 'todo', '12-25', 'See grandma'],
];
for (const [text, type, when, title, repeat = 'none'] of READ) {
  test(`reads: ${text}`, () => {
    const r = day(text);
    assert.deepStrictEqual([r.type, r.when, r.cleanText, r.repeat], [type, when, title, repeat]);
    assert.strictEqual(r.isFuture, type === 'todo' || /dinner/i.test(title), 'a dinner is an event: a log to come');
  });
}

const LEAVE_ALONE = `ran 5k in 28 minutes
finished the report in 2 hours
was sick for 3 days
sat with grandma
called Sam 3 times
paid 12.50 for lunch
spent 1300 on rent
ran 5.30 miles
room 1415 was tiny
flight 1530 was delayed
met Sam at the 7 Eleven
meet at 7 Eleven
meet Jo at 5 Main St
looked at 5 apartments
buy eggs at 3 dollars
walk at 3 mph
felt at one with nature
the morning was rough
good night's sleep
night shift was long
morning coffee on the balcony
watched the evening news
tonight was fun
I feel tired every morning
I think about it every day
daily walk felt good
send weekly report to Ann
review monthly budget
buy Christmas presents
Christmas lights are up
happy new year
watched Freaky Friday
listened to Sunday Morning
yesterday's soup was better
finally saw the sun`.split('\n');
for (const text of LEAVE_ALONE) {
  test(`leaves alone: ${text}`, () => {
    for (const r of [day(text), night(text)]) {
      assert.strictEqual(r.dateDetected, false, `read as ${r.when}`);
      assert.strictEqual(r.repeat, 'none');
      assert.strictEqual(r.isFuture, false);
      assert.strictEqual(r.cleanText, text[0].toUpperCase() + text.slice(1), 'every word kept');
      assert.deepStrictEqual(r.matchedRanges, [], 'nothing underlined');
    }
  });
}

test('a plan for a time already gone today means tomorrow; something done stays in the past', () => {
  assert.strictEqual(night('pick up kids at 5').when, '12-23 17:00');
  assert.strictEqual(night('take vitamins every morning').when, '12-23 09:00');
  assert.strictEqual(night('picked up kids at 5').when, '12-22 17:00');
  assert.ok(night('remind me tonight to take out trash').isFuture, 'tonight, said at 9 pm');
});

test('"remind me 30 minutes before" keeps the event time and moves the alert', () => {
  const r = day('remind me 30 minutes before dentist tomorrow at 3pm');
  assert.deepStrictEqual([r.when, r.cleanText, r.remindBefore], ['12-23 15:00', 'Dentist', 30]);
  const alone = day('remind me 30 minutes before');
  assert.strictEqual(alone.remindBefore, null);
  assert.strictEqual(alone.cleanText, 'Remind me 30 minutes before');
});

test('hidden words never leak their placeholder into the title', () => {
  const r = day("buy Christmas presents tomorrow at 5");
  assert.strictEqual(r.cleanText, 'Buy Christmas presents');
  assert.strictEqual(r.when, '12-23 17:00');
});

test('how long something took is still kept as its duration', () => {
  for (const [text, mins] of [['sat with grandma for an hour', 60], ['worked for 2 hours', 120], ['ran for 30 minutes yesterday', 30]]) {
    const r = day(text);
    assert.deepStrictEqual([r.type, r.durationMinutes, r.isFuture], ['log', mins, false], text);
  }
});
