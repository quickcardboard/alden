// Everyday phrases the parser must read the way a person means them.
// Add a case here for every parser bug that gets fixed.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const { run } = loadApp();
const parse = (text, mode = 'auto') => run(`parseEntry(${JSON.stringify(text)}, makeComposerState(${JSON.stringify(mode)}))`);
const clock = r => { const d = new Date(r.timestamp); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

const cases = [
  // [input, expected HH:MM or null, expected title]
  ['pick up kids at 3:30 today', '15:30', 'Pick up kids'],
  ['call at 4:15', '16:15', 'Call'],
  ['standup at 08:45', '08:45', 'Standup'],
  ['gym at 7:30', '07:30', 'Gym'],
  ['train at 14:30', '14:30', 'Train'],
  ['dinner at 7:30 tonight', '19:30', 'Dinner'],
  ['buy milk today', null, 'Buy milk'],
];

for (const [input, time, title] of cases) {
  test(`"${input}"`, () => {
    const r = parse(input);
    if (time) assert.strictEqual(clock(r), time, 'time');
    assert.strictEqual(r.cleanText, title, 'title');
  });
}

// Gaps found by probing everyday phrases (December 2026).
const local = r => new Date(r.timestamp);
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const json = v => JSON.parse(JSON.stringify(v));
const lastWeekdayOf = (y, m, wd) => { const d = new Date(y, m + 1, 0); while (d.getDay() !== wd) d.setDate(d.getDate() - 1); return d; };

test('"gym mon wed fri 7am" repeats weekly on those days', () => {
  const r = parse('gym mon wed fri 7am');
  assert.strictEqual(r.cleanText, 'Gym');
  assert.strictEqual(clock(r), '07:00');
  assert.strictEqual(r.repeat, 'weekly');
  assert.deepStrictEqual(json(r.repeatDays), [1, 3, 5]);
});

test('"gym mon, wed and fri" repeats weekly too', () => {
  const r = parse('gym mon, wed and fri');
  assert.strictEqual(r.repeat, 'weekly');
  assert.deepStrictEqual(json(r.repeatDays), [1, 3, 5]);
  assert.strictEqual(r.cleanText, 'Gym');
});

test('a single bare weekday stays a one-off', () => {
  const r = parse('dentist friday');
  assert.strictEqual(r.repeat, 'none');
});

test('"every other tuesday at 4" repeats every 2 weeks', () => {
  const r = parse('every other tuesday at 4 piano lesson');
  assert.strictEqual(r.repeat, 'weekly');
  assert.strictEqual(r.repeatInterval, 2);
  assert.deepStrictEqual(json(r.repeatDays), [2]);
  assert.strictEqual(clock(r), '16:00');
  assert.strictEqual(r.cleanText, 'Piano lesson');
});

for (const [input, time, title] of [
  ['yoga at half past six', '18:30', 'Yoga'],
  ['dinner at quarter to seven', '18:45', 'Dinner'],
  ['run at quarter past seven am', '07:15', 'Run'],
]) {
  test(`spoken hour words: "${input}"`, () => {
    const r = parse(input);
    assert.strictEqual(clock(r), time);
    assert.strictEqual(r.cleanText, title);
  });
}

test('"first thing tomorrow" is tomorrow morning', () => {
  const r = parse('call bank first thing tomorrow');
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  assert.strictEqual(dayStart(local(r)), dayStart(tomorrow));
  assert.strictEqual(clock(r), '09:00');
  assert.strictEqual(r.cleanText, 'Call bank');
});

test('"by end of march" is the last day of March', () => {
  const r = parse('renew passport by end of march');
  const d = local(r);
  assert.strictEqual(d.getMonth(), 2);
  assert.strictEqual(d.getDate(), 31);
  assert.ok(dayStart(d) >= dayStart(new Date()), 'not in the past');
  assert.strictEqual(r.cleanText, 'Renew passport');
});

test('"end of the month" is the last day of this month', () => {
  const r = parse('pay bills end of the month');
  const now = new Date();
  assert.strictEqual(dayStart(local(r)), dayStart(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  assert.strictEqual(r.cleanText, 'Pay bills');
});

test('"last friday of the month" is a one-off on the coming last Friday', () => {
  const r = parse('budget review last friday of the month');
  const now = new Date();
  let want = lastWeekdayOf(now.getFullYear(), now.getMonth(), 5);
  if (dayStart(want) < dayStart(now)) want = lastWeekdayOf(now.getFullYear(), now.getMonth() + 1, 5);
  assert.strictEqual(dayStart(local(r)), dayStart(want));
  assert.strictEqual(r.repeat, 'none');
  assert.strictEqual(r.cleanText, 'Budget review');
});

test('"first monday of next month" is a one-off next month', () => {
  const r = parse('planning first monday of next month');
  const now = new Date();
  const d = local(r);
  assert.strictEqual(d.getMonth(), (now.getMonth() + 1) % 12);
  assert.strictEqual(d.getDay(), 1);
  assert.ok(d.getDate() <= 7);
  assert.strictEqual(r.repeat, 'none');
  assert.strictEqual(r.cleanText, 'Planning');
});

test('"last friday of every month" still repeats monthly', () => {
  const r = parse('budget review last friday of every month');
  assert.strictEqual(r.repeat, 'monthly');
  assert.strictEqual(r.repeatByDay, '-1FR');
});

test('"every mon wed 6pm swim" keeps "every" out of the title', () => {
  const r = parse('every mon wed 6pm swim');
  assert.strictEqual(r.cleanText, 'Swim');
  assert.deepStrictEqual(json(r.repeatDays), [1, 3]);
  assert.strictEqual(clock(r), '18:00');
});

test('"first thing" mid-sentence is left alone', () => {
  assert.strictEqual(parse('the first thing to do is laundry').cleanText, 'The first thing to do is laundry');
  assert.strictEqual(clock(parse('call bank first thing')), '09:00');
});
