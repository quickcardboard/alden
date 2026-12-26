const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const open = writeEmail => loadApp({ capacitor: nativeCapacitor({ AldenWidget: { phoneStatus: async () => ({ version: '1.2.3', phone: 'Acme One, Android 15' }), writeEmail } }) });

test('Send feedback drafts an email with the version and phone, and none of the entries', async () => {
  let mail = null;
  const a = open(async d => { mail = d; });
  a.run("db = defaultData(); db.entries = [{ id: 'x', type: 'log', text: 'very private', timestamp: new Date().toISOString() }]");
  await a.run('sendFeedback()');
  assert.strictEqual(mail.to, 'tlioudevelop@gmail.com');
  assert.match(mail.body, /Alden 1\.2\.3, Acme One, Android 15$/);
  assert.doesNotMatch(JSON.stringify(mail), /private/);
});

test('without an email app the address is shown, to copy', async () => {
  const a = open(async () => { throw new Error('No email app'); });
  a.run('globalThis.said = []; showToast = (m, fn, o) => said.push([m, !!fn, o && o.action])');
  await a.run('sendFeedback()');
  assert.strictEqual(a.run('JSON.stringify(said)'), JSON.stringify([['No email app here. Write to tlioudevelop@gmail.com', true, 'Copy']]));
});
