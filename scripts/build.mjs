#!/usr/bin/env node
// Builds the single-file web app in www/ from the sources in src/.
//
//   src/index.html        page skeleton with three kinds of directives:
//     <!-- @styles -->            every src/styles/*.css, in file-name order
//     <!-- @scripts -->           every src/js/*.js, in file-name order
//     <!-- @include <path> -->    one file under src/ (used for markup/*.html)
//   src/assets/*          copied to www/ unchanged
//   src/tailwind.css      compiled with Tailwind (classes found in src/**) and
//                         inlined as a second <style> right after the first,
//                         the same place the old in-browser Tailwind put it.
//
// The output is ONE inline <style> and ONE inline <script>, exactly like the
// original hand-written index.html, so every function stays global and the
// inline onclick="..." handlers keep working. File order in src/js matters:
// later files may call functions from earlier ones at load time.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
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

const tailwindBin = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tailwindcss.cmd' : 'tailwindcss');
if (!existsSync(tailwindBin)) throw new Error('Tailwind is not installed: run `npm ci` first.');
const tailwindCss = execFileSync(tailwindBin, ['-c', join(root, 'tailwind.config.js'), '-i', join(src, 'tailwind.css'), '--minify'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
if (!/^\s*<\/style>\n/m.test(html)) throw new Error('Could not find the closing </style> of the main style block');
html = html.replace(/^(\s*)<\/style>\n/m, (m, indent) => `${m}${indent}<style id="tailwind">${tailwindCss.trim()}</style>\n`);

const unused = listDir('markup').map(f => `markup/${f}`).filter(f => !usedMarkup.has(f));
if (unused.length) throw new Error(`Markup files not included anywhere in src/index.html: ${unused.join(', ')}`);
if (/<!-- @(styles|scripts|include)/.test(html)) throw new Error('Unresolved build directive left in output');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
for (const f of listDir('assets')) copyFileSync(join(src, 'assets', f), join(out, f));
console.log(`built www/index.html (${html.split('\n').length} lines)`);
