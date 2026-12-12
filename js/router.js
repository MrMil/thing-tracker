// Which screen is showing. Addresses live after the # so GitHub Pages, which only
// serves real files, never sees them and every address survives a reload.

const routes = [];
let onChange = () => {};

/** pattern like 'thing/:id/:tab?' */
export function route(pattern, view, options = {}) {
  const names = [];
  const source = pattern
    .split('/')
    .map((part) => {
      if (!part.startsWith(':')) return part;
      const optional = part.endsWith('?');
      names.push(part.slice(1, optional ? -1 : undefined));
      return optional ? '(?:/([^/]+))?' : '/([^/]+)';
    })
    .map((part, i) => (i === 0 || part.startsWith('/') || part.startsWith('(?:') ? part : `/${part}`))
    .join('');
  routes.push({ regex: new RegExp(`^${source}$`), names, view, options });
}

export function current() {
  const path = decodeURI(location.hash.replace(/^#\/?/, '')).replace(/\/$/, '');
  for (const r of routes) {
    const match = r.regex.exec(path);
    if (!match) continue;
    const params = {};
    r.names.forEach((name, i) => (params[name] = match[i + 1]));
    return { view: r.view, params, options: r.options, path };
  }
  return null;
}

// Each screen opened from inside the app is stamped with how deep it is, in the
// browser's own history entry. That number survives reloads and the Back button,
// so goBack() always knows whether "back" would stay inside the app.
const depth = () => history.state?.depth ?? 0;

export function navigate(path, { replace = false } = {}) {
  const hash = `#/${path}`;
  if (replace) history.replaceState({ depth: depth() }, '', hash);
  else if (location.hash !== hash) history.pushState({ depth: depth() + 1 }, '', hash);
  onChange();
}

/** Goes to the previous screen, or to `fallback` when the app was opened directly on this one. */
export function goBack(fallback = '') {
  if (depth() > 0) history.back();
  else navigate(fallback, { replace: true });
}

export function start(listener) {
  onChange = listener;
  // Fires for Back, Forward and a hand-edited address; navigate() calls the listener itself.
  window.addEventListener('hashchange', listener);
  listener();
}
