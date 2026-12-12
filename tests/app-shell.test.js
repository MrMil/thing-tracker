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

test('the page forbids talking to any site but itself and the Google addresses sync needs', () => {
  const csp = /Content-Security-Policy"\s+content="([^"]+)"/.exec(read('index.html'))[1];
  assert.match(csp, /default-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|http:|data:[^;]*script|\*(?!\.firebaseapp\.com)/);
  const outside = [...csp.matchAll(/https:\/\/[^\s;]+/g)].map((m) => m[0]).sort();
  // Adding to this list is a decision about where people's data may go. See docs/data/sync.md.
  assert.deepEqual(outside, ['https://*.firebaseapp.com', 'https://apis.google.com', 'https://firestore.googleapis.com', 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com']);
});

test('no script reaches for the network or for raw HTML, and only one file may load Firebase', () => {
  for (const path of walk('js')) {
    const source = read(path);
    assert.doesNotMatch(source, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/, `${path} talks to the network`);
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, `${path} writes raw HTML`);
    // Everything sent anywhere goes through this one file, so there is one place to read to know what leaves the device.
    if (path !== 'js/sync-firebase.js') assert.doesNotMatch(source, /vendor\/|from\s+['"]https?:|import\(\s*['"]https?:/, `${path} loads outside code`);
  }
  assert.doesNotMatch(read('js/store.js'), /^import[^;]*sync/m, 'storage must not depend on sync: the app works without it');
});

test('the Firebase library is a local copy that loads nothing from another site', () => {
  for (const path of walk('vendor/firebase').filter((p) => p.endsWith('.js'))) {
    assert.doesNotMatch(read(path), /from\s*["']https?:/, `${path} imports from another site`);
  }
  assert.doesNotMatch(read('sw.js'), /vendor\//, 'not stored for offline use up front: most people never turn sync on');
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

test('light or dark is decided by the start-up script, so the choice on the More screen always wins', () => {
  const css = read('css/app.css');
  assert.match(css, /:root\[data-theme='dark'\]/);
  assert.doesNotMatch(css, /prefers-color-scheme/, 'a media query here would override a person who chose Light on a dark device');
  const html = read('index.html');
  const sheet = html.indexOf('href="css/app.css"');
  const boot = html.indexOf('<script src="js/theme-boot.js"></script>');
  assert.ok(boot > sheet && sheet > 0, 'after the stylesheet, because it reads the page colour from it');
  assert.ok(boot < html.indexOf('<body'), 'in the head and not a module, so it runs before anything is drawn');
});
