const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('the build number stays above 17.16.0, the last one before 1.0.0', () => {
  const [a, b, c] = JSON.parse(read('package.json')).version.split('.').map(Number);
  const rule = read('android/app/build.gradle').match(/versionCode (\d+) \+ v\[0\] \* 10000 \+ v\[1\] \* 100 \+ v\[2\]/);
  assert.ok(rule, 'versionCode rule not found');
  assert.ok(Number(rule[1]) + a * 10000 + b * 100 + c > 171600);
  assert.ok(b < 100 && c < 100, 'minor and patch must stay below 100');
});

test('the lowest Android version is one Play automatic protection takes', () => {
  assert.ok(Number(read('android/variables.gradle').match(/minSdkVersion = (\d+)/)[1]) >= 24);
});
