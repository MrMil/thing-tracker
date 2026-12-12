import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { niceScale } from '../js/charts.js';

const root = join(import.meta.dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(join(root, path)).isDirectory() ? walk(path) : [path];
  });
}

test('the offline file list names every file the app is made of', () => {
  const listed = [...read('sw.js').matchAll(/^\s+'\.\/([^']*)',$/gm)].map((m) => m[1]).filter(Boolean).sort();
  const onDisk = ['index.html', 'manifest.webmanifest', 'favicon.ico', ...walk('js'), ...walk('css'), ...walk('assets')].sort();
  assert.deepEqual(listed, onDisk);
  assert.match(read('sw.js'), /^\s+'\.\/',$/m, 'the start page itself is listed');
});

test('everything the page and the manifest point at exists', () => {
  const html = read('index.html');
  for (const [, path] of html.matchAll(/(?:href|src)="([^"#:]+)"/g)) assert.ok(existsSync(join(root, path)), `index.html points at missing ${path}`);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  for (const icon of manifest.icons) assert.ok(existsSync(join(root, icon.src)), `manifest points at missing ${icon.src}`);
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  assert.equal(manifest.start_url, './', 'relative, because the site lives in a sub-folder on GitHub Pages');
});

test('the page forbids talking to any other site', () => {
  const csp = /Content-Security-Policy"\s+content="([^"]+)"/.exec(read('index.html'))[1];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|https?:/);
});

test('no script reaches for the network or for raw HTML', () => {
  for (const path of walk('js')) {
    const source = read(path);
    assert.doesNotMatch(source, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/, `${path} talks to the network`);
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, `${path} writes raw HTML`);
  }
});

test('chart axes have round ticks and never a "-0"', () => {
  assert.deepEqual(niceScale(1, 10, { fixed: true, target: 5, integers: true }).ticks, [2, 4, 6, 8, 10]);
  const counts = niceScale(0, 2, { zero: true, integers: true });
  assert.deepEqual(counts.ticks, [0, 1, 2]);
  assert.ok(counts.ticks.every((t) => !Object.is(t, -0)));
  const flat = niceScale(5, 5);
  assert.ok(flat.hi > flat.lo);
  assert.deepEqual(niceScale(390, 520, { candidates: [1, 5, 10, 15, 30, 60, 120] }).ticks, [360, 420, 480, 540]);
});
