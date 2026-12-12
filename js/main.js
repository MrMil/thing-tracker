// Start-up: open storage, wire the screens to their addresses, draw.

import { h } from './dom.js';
import { icon } from './icons.js';
import { onInstallChange } from './install.js';
import { current, navigate, route, start } from './router.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { toastError } from './ui/feedback.js';
import { entryView } from './views/entry.js';
import { homeView } from './views/home.js';
import { moreView } from './views/more.js';
import { newThingView } from './views/new-thing.js';
import { patternsView } from './views/patterns.js';
import { thingView } from './views/thing.js';

const app = document.getElementById('app');

// `form: true` screens hold half-typed input, so they are not redrawn when data
// changes underneath them (another tab saving, for instance).
route('', homeView, { tab: 'home' });
route('new', newThingView, { form: true });
route('thing/:id/:tab?', thingView);
route('log/:thingId', entryView, { form: true });
route('entry/:entryId', entryView, { form: true });
route('patterns', patternsView, { tab: 'patterns' });
route('more', moreView, { tab: 'more' });

const TABS = [
  { key: 'home', path: '', label: 'Things', icon: 'house' },
  { key: 'patterns', path: 'patterns', label: 'Patterns', icon: 'chart-scatter' },
  { key: 'more', path: 'more', label: 'More', icon: 'ellipsis' },
];

function tabBar(active) {
  return h(
    'nav.tab-bar',
    { 'aria-label': 'Main' },
    TABS.map((tab) => h('a.tab-link', { href: `#/${tab.path}`, 'aria-current': tab.key === active ? 'page' : null }, icon(tab.icon, 22), h('span', tab.label))),
  );
}

let shownPath = null;

function render() {
  const match = current();
  if (!match) {
    navigate('', { replace: true });
    return;
  }
  const samePage = match.path === shownPath;
  const scroll = window.scrollY;
  const view = match.view(match.params, render);
  // The three main screens carry the tab bar; deeper screens have a Back arrow instead.
  app.replaceChildren(view, match.options.tab ? tabBar(match.options.tab) : '');
  app.classList.toggle('with-tabs', Boolean(match.options.tab));
  shownPath = match.path;
  window.scrollTo(0, samePage ? scroll : 0);
}

function refreshFromData() {
  const match = current();
  if (match && !match.options.form) render();
}

// In-app links go through navigate() so goBack() knows there is a screen to go back to.
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
  const link = event.target.closest?.('a[href^="#/"]');
  if (!link) return;
  event.preventDefault();
  navigate(link.getAttribute('href').slice(2));
});

window.addEventListener('unhandledrejection', (event) => toastError(event.reason));
// A mistake inside a button's own code would otherwise look like a button that does nothing.
// Only real errors: browsers also send this event for harmless notices that carry no error.
window.addEventListener('error', (event) => {
  if (event.error instanceof Error) toastError(event.error);
});

async function boot() {
  try {
    await store.init();
  } catch (error) {
    console.error(error);
    // Storage that gives no answer at all is a different trouble from storage that says no:
    // something else is holding it, and closing that something is what helps.
    if (error?.silent) {
      app.replaceChildren(
        h(
          'div.page',
          h(
            'div.empty',
            h('h2', 'Thing Tracker’s storage is not answering'),
            h('p', 'Nothing has been deleted. This usually means another Thing Tracker tab or window on this device is in the middle of something. Close every Thing Tracker tab and window, then open it again.'),
            h('p', 'If that does not help, close the browser completely and open it again.'),
            h('button.btn.primary', { type: 'button', onclick: () => location.reload() }, 'Try again'),
            h('p.muted.small', String(error.message)),
          ),
        ),
      );
      return;
    }
    app.replaceChildren(
      h(
        'div.page',
        h(
          'div.empty',
          h('h2', 'Thing Tracker cannot store data here'),
          h('p', 'This browser is not letting the app save anything, which can happen in private browsing or when storage is switched off. Nothing you enter would be kept, so the app has stopped rather than pretend.'),
          h('p.muted.small', String(error?.message ?? error)),
        ),
      ),
    );
    return;
  }
  store.subscribe(refreshFromData);
  // Browsers say yes to protection only once the site has been used or installed,
  // so ask again on every start and whenever the install state changes.
  store.protectQuietly();
  onInstallChange(() => {
    refreshFromData();
    store.protectQuietly();
  });
  start(render);
  // Does nothing, and loads nothing, unless this device was signed in to sync.
  sync.subscribe(refreshFromData);
  sync.boot();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('Offline support is unavailable:', error));
}

boot();
