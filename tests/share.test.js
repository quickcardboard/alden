// "Save to Alden" from another app's Share menu (openShared in 04-native-bridge.js).
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const note = shared => { const a = loadApp(); a.ctx.__s = shared; return a.run('sharedNoteText(__s)'); };

test('a page: title, link without tracking, #saved', () => {
  assert.strictEqual(note({ title: 'Best ramen in Vancouver', text: 'https://www.example.com/ramen?id=7&utm_source=ig&fbclid=abc#menu' }),
    'Best ramen in Vancouver\nhttps://www.example.com/ramen?id=7#menu\n#saved');
});
test('a bare link gets a readable first line', () => {
  assert.strictEqual(note({ text: 'https://www.instagram.com/p/AbC/?igsh=xyz==' }), 'Saved from instagram.com\nhttps://www.instagram.com/p/AbC/\n#saved');
});
test('a quote keeps its words, and nothing is said twice', () => {
  assert.strictEqual(note({ title: 'A story', text: '"Slow is smooth"\n https://example.com/a#:~:text=Slow%20is' }), 'A story\n"Slow is smooth"\nhttps://example.com/a\n#saved');
  assert.strictEqual(note({ title: 'Look at this', text: 'Look at this https://example.com/x?t=30 https://example.com/x?t=30' }), 'Look at this\nhttps://example.com/x?t=30\n#saved');
  assert.strictEqual(note({ title: '', text: '  ' }), '');
});

function overlay() {
  const a = loadApp({ capacitor: nativeCapacitor({ AldenWidget: { syncWidgetData: async () => {}, finishOverlay: async () => {} } }) });
  a.share = s => { a.ctx.__d = { action: 'share', mode: 'notes', overlayOnly: true, transcript: JSON.stringify(s) }; a.run('handleWidgetLaunchAction(__d)'); };
  a.saved = () => JSON.parse(a.run('JSON.stringify(db.entries)'));
  return a;
}

test('it opens as a note, reads no dates or tasks out of it, and leaving saves', () => {
  const a = overlay();
  a.share({ title: 'Call your senator by Friday at 5pm, every week', text: 'https://example.com/a' });
  assert.strictEqual(a.saved().length, 0, 'nothing saved until the pop-up is left');
  a.run("leaveEditor('overlay')");
  const [e, ...more] = a.saved();
  assert.strictEqual(more.length, 0);
  assert.deepStrictEqual([e.type, e.isFuture, e.repeat, e.text], ['notes', false, 'none', 'Call your senator by Friday at 5pm, every week\nhttps://example.com/a\n#saved']);
});

test('a picture alone is a log with that picture', () => {
  const a = overlay();
  a.share({ title: '', text: '', image: 'data:image/jpeg;base64,AAA' });
  a.run("leaveEditor('overlay')");
  const [e] = a.saved();
  assert.deepStrictEqual([e.type, !!e.photo, /#saved/.test(e.text)], ['log', true, false]);
});

test('text still being written in the pop-up is added to, not replaced', () => {
  const a = overlay();
  a.run("handleWidgetLaunchAction({ action: 'capture', mode: 'auto', overlayOnly: true })");
  a.getEl('overlay-input').value = 'half a thought';
  a.share({ text: 'https://example.com/a' });
  assert.match(a.getEl('overlay-input').value, /^half a thought\nSaved from example\.com\n/);
});

test("Alden's cards leave other people's words alone", () => {
  const a = overlay();
  a.ctx.__e = [1, 2, 3, 4, 5].map(i => ({ id: 's' + i, type: 'notes', text: `News about Donald ${i}\n#saved`, timestamp: new Date(Date.now() - i * 1000).toISOString() }));
  a.run('db.entries = __e');
  assert.strictEqual(a.run('storyMoments(new Date()).length'), 0);
});
