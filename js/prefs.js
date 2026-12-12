// How the screens were last left: the chosen period, which two fields are being
// compared, and light or dark (`theme`, which js/theme-boot.js also reads, directly,
// because it runs before modules do). Kept in localStorage because it is disposable;
// nothing here is data the person recorded (that is store.js).

const KEY = 'thing-tracker.prefs';
let cache = null;

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? '{}') || {};
  } catch {
    cache = {};
  }
  return cache;
}

export function pref(name, fallback) {
  const value = load()[name];
  return value === undefined ? fallback : value;
}

export function setPref(name, value) {
  load()[name] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked: the choice just will not be remembered.
  }
}
