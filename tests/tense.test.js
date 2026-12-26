// What happened against what is planned: the same dates, told apart by the sentence.
// The clock is stopped at Friday 25 December 2026, 14:00.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const now = new Date(2026, 11, 25, 14).getTime();
class FixedDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(now); }
  static now() { return now; }
}
const app = loadApp({ globals: { Date: FixedDate } });
function read(text) {
  app.ctx.__t = text;
  const r = JSON.parse(app.run("JSON.stringify(parseEntry(__t, makeComposerState('auto')))"));
  const d = new Date(r.timestamp), pad = n => String(n).padStart(2, '0');
  return { ...r, got: `${r.type} ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
}

const HAPPENED = [
  ["On Dec 21, plumber came to fix hot water valve", '2026-12-21'],
  ["Dec 21 plumber came to fix hot water valve", '2026-12-21'],
  ["Plumber came to fix hot water valve on Dec 21", '2026-12-21'],
  ["On 12/21 the plumber fixed the hot water valve", '2026-12-21'],
  ["On December 21st the electrician installed a new outlet", '2026-12-21'],
  ["On Monday plumber came to fix the valve", '2026-12-21'],
  ["Wednesday the kids went to the zoo", '2026-12-23'],
  ["Mom called on Dec 20", '2026-12-20'],
  ["Dec 22: car broke down on the highway", '2026-12-22'],
  ["On Dec 21, I paid the rent", '2026-12-21'],
  ["On Dec 21 Sam and I went to the movies", '2026-12-21'],
  ["On Dec 21 my sister gave me a scarf", '2026-12-21'],
  ["The package arrived on Dec 19", '2026-12-19'],
  ["On Christmas Eve Grandma told us the story", '2026-12-24'],
  ["Dec 18, power was out for 3 hours", '2026-12-18'],
  ["On Dec 21 water heater leaked again", '2026-12-21'],
  ["At 9am plumber came to fix the valve", '2026-12-25'],
  ["Plumber came at 5pm", '2026-12-24'],
  ["On Dec 21, hot water valve got replaced", '2026-12-21'],
  ["On Dec 21 we had to call the plumber", '2026-12-21'],
  ["On Dec 21 plumber said it should be fine now", '2026-12-21'],
  ["On Dec 21, didn't sleep at all", '2026-12-21'],
  ["On Dec 21 it snowed", '2026-12-21'],
  ["Dec 21 hot water valve replacement", '2026-12-21'],
  ["Dec 21 movie night with Sam", '2026-12-21'],
  ["Dec 21 order arrived", '2026-12-21'],
  ["Test went well on Dec 21", '2026-12-21'],
  ["On Dec 21, dog threw up twice", '2026-12-21'],
  ["On Dec 21 dishwasher stopped working", '2026-12-21'],
  ["On the 21st the dishwasher stopped working", '2026-12-21'],
  ["Thursday morning the baby slept through the night", '2026-12-24'],
  ["The gas company checked the furnace on Dec 21", '2026-12-21'],
  ["On Monday I went to the dentist", '2026-12-21'],
  ["On Monday Sam's flight landed late", '2026-12-21'],
  ["Our neighbor moved out on Dec 21", '2026-12-21'],
  ["Landlord raised the rent on Dec 20", '2026-12-20'],
  ["Dec 22 - finished painting the fence", '2026-12-22'],
  ["On Dec 21, HVAC guy replaced the filter, cost $120", '2026-12-21'],
  ["On Dec 21 plumber came to fix hot water valve and said he will be back if it leaks", '2026-12-21'],
  ["On Nov 2 the roof was repaired", '2026-11-02'],
  ["June 15 we moved into the new house", '2026-06-15'],
  ["Last Friday the team celebrated at the pub", '2026-12-18'],
  ["21 Dec plumber came", '2026-12-21'],
  ["on dec 21 plumber came to fix hot water valve", '2026-12-21'],
  ["On Dec 21 trip to the museum was amazing", '2026-12-21'],
  ["Dec 20 dinner with Sam was great", '2026-12-20'],
  ["Dec 21 had dinner with the team", '2026-12-21'],
  ["Plumber visited Dec 21", '2026-12-21'],
  ["This morning the plumber came", '2026-12-25'],
  ["Plumber came yesterday to fix the valve", '2026-12-24'],
  ["On Dec 21 plumber came. He fixed the valve.", '2026-12-21'],
  ["On Dec 21 plumber came. Need to pay him.", '2026-12-21'],
];

const PLANNED = [
  ["Dec 21 Mum's birthday", '2027-12-21'],
  ["Buy gifts by Dec 21", '2027-12-21'],
  ["Renew passport Dec 21", '2027-12-21'],
  ["On Jan 5, plumber is coming to fix the valve", '2027-01-05'],
  ["On Jan 5, plumber comes to fix hot water valve", '2027-01-05'],
  ["Plumber Jan 5", '2027-01-05'],
  ["Jan 5 dentist", '2027-01-05'],
  ["Package delivered by Dec 28", '2026-12-28'],
  ["Meeting scheduled for Dec 28", '2026-12-28'],
  ["Flight booked for Dec 28", '2026-12-28'],
  ["Meeting got moved to Monday", '2026-12-28'],
  ["Get car fixed Monday", '2026-12-28'],
  ["Have the roof repaired on Monday", '2026-12-28'],
  ["Rent paid by Monday", '2026-12-28'],
  ["On Dec 28 return the shirt I bought", '2026-12-28'],
  ["Report needs to be finished Monday", '2026-12-28'],
  ["Slow cooked beef Monday", '2026-12-28'],
  ["Mixed doubles tennis Monday", '2026-12-28'],
  ["Monday dinner with Ted", '2026-12-28'],
  ["Plumber Monday 3pm", '2026-12-28'],
  ["Plumber coming tomorrow", '2026-12-26'],
  ["Pick up framed photo Monday", '2026-12-28'],
  ["Used car inspection Monday", '2026-12-28'],
  ["Advanced yoga class Monday", '2026-12-28'],
  ["Movie night with Fred on Monday", '2026-12-28'],
  ["Red Cross blood drive Monday", '2026-12-28'],
  ["Kids need to be picked up Monday", '2026-12-28'],
  ["Ask Sam if the plumber came Monday", '2026-12-28'],
  ["Mom called. Dentist on Monday", '2026-12-28'],
  ["Plumber came, pay him Monday", '2026-12-28'],
  ["Call Sam about the leaked pipe Monday", '2026-12-28'],
  ["Book flight Monday", '2026-12-28'],
  ["Book club Monday", '2026-12-28'],
  ["Water plants Monday", '2026-12-28'],
  ["Test the repaired heater Monday", '2026-12-28'],
  ["Order fixed blinds Monday", '2026-12-28'],
  ["Lunch with retired colleagues Monday", '2026-12-28'],
  ["Lunch with Ned Monday", '2026-12-28'],
  ["Plumber is supposed to come Monday", '2026-12-28'],
  ["Dentist was moved to Monday", '2026-12-28'],
  ["Dinner reserved for Dec 28", '2026-12-28'],
  ["Assignment due Monday", '2026-12-28'],
  ["Unlimited pizza night Monday", '2026-12-28'],
  ["Guided tour Monday", '2026-12-28'],
  ["Kids advanced swimming Monday", '2026-12-28'],
  ["Monday plumber", '2026-12-28'],
  ["Car needs to be inspected by Jan 15", '2027-01-15'],
  ["Jan 15 tax payment", '2027-01-15'],
  ["Get passport renewed Jan 15", '2027-01-15'],
  ["March 3 concert", '2027-03-03'],
  ["Dec 21 anniversary dinner", '2027-12-21'],
  ["Remind me Dec 21 to call the plumber", '2027-12-21'],
  ["Next Dec 21 plan solstice party", '2027-12-21'],
  ["Drop off borrowed books on Monday", '2026-12-28'],
  ["Sam arrives Monday", '2026-12-28'],
  ["Fix the door that broke Monday", '2026-12-28'],
  ["Movie with Sam on Monday", '2026-12-28'],
];

const wrong = (cases, type) => cases.map(([t, day]) => [t, `${type} ${day}`, read(t).got]).filter(([, want, got]) => want !== got);

test('what happened is a log, on the day it happened', () => assert.deepStrictEqual(wrong(HAPPENED, 'log'), []));
// An event is a log to come (tests/events.test.js); every other plan is a to-do.
const EVENTS = new Set(["Dec 21 Mum's birthday", 'Jan 5 dentist', 'Monday dinner with Ted', 'Advanced yoga class Monday', 'Movie night with Fred on Monday', 'Mom called. Dentist on Monday',
  'Lunch with retired colleagues Monday', 'Lunch with Ned Monday', 'March 3 concert', 'Dec 21 anniversary dinner', 'Movie with Sam on Monday']);
test('plans stay to-dos, on the day to come', () => assert.deepStrictEqual(wrong(PLANNED.filter(([t]) => !EVENTS.has(t)), 'todo'), []));
test('events are logs, on the day to come', () => assert.deepStrictEqual(wrong(PLANNED.filter(([t]) => EVENTS.has(t)), 'log'), []));
test('the title keeps the sentence and loses the date', () => {
  assert.strictEqual(read('On Dec 21, plumber came to fix hot water valve').cleanText, 'Plumber came to fix hot water valve');
  assert.strictEqual(read('Dec 22: car broke down on the highway').cleanText, 'Car broke down on the highway');
});
test('To-Do chosen by hand: a date gone by means next year', () => {
  assert.strictEqual(new Date(JSON.parse(app.run("JSON.stringify(parseEntry('Dec 21 movie', makeComposerState('todo')))")).timestamp).getFullYear(), 2027);
});
