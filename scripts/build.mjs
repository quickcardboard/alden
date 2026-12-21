#!/usr/bin/env node
// Builds the single-file web app in www/ from the sources in src/.
//
//   src/index.html        page skeleton with three kinds of directives:
//     <!-- @styles -->            every src/styles/*.css, in file-name order
//     <!-- @scripts -->           every src/js/*.js, in file-name order
//     <!-- @include <path> -->    one file under src/ (used for markup/*.html)
//   src/assets/*          copied to www/ unchanged
//
// The output is ONE inline <style> and ONE inline <script>, exactly like the
// original hand-written index.html, so every function stays global and the
// inline onclick="..." handlers keep working. File order in src/js matters:
// later files may call functions from earlier ones at load time.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const out = join(root, 'www');

const listDir = dir => readdirSync(join(src, dir)).filter(f => !f.startsWith('.')).sort();
const read = rel => readFileSync(join(src, rel), 'utf8');

const usedMarkup = new Set();
let html = read('index.html').replace(/^<!-- @include (\S+) -->\n/gm, (_, rel) => {
  if (!existsSync(join(src, rel))) throw new Error(`@include: missing src/${rel}`);
  usedMarkup.add(rel);
  return read(rel);
});
html = html.replace(/^<!-- @styles -->\n/m, () => listDir('styles').filter(f => f.endsWith('.css')).map(f => read(`styles/${f}`)).join(''));
html = html.replace(/^<!-- @scripts -->\n/m, () => listDir('js').filter(f => f.endsWith('.js')).map(f => read(`js/${f}`)).join(''));

const unused = listDir('markup').map(f => `markup/${f}`).filter(f => !usedMarkup.has(f));
if (unused.length) throw new Error(`Markup files not included anywhere in src/index.html: ${unused.join(', ')}`);
if (/<!-- @(styles|scripts|include)/.test(html)) throw new Error('Unresolved build directive left in output');

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
for (const f of listDir('assets')) copyFileSync(join(src, 'assets', f), join(out, f));
console.log(`built www/index.html (${html.split('\n').length} lines)`);
