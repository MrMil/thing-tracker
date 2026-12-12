// "Install as an app". Browsers differ: Chrome, Edge and Android hand the page an
// event it can use to show the real install prompt from its own button; Safari
// has no such thing, so there the button explains the two taps it takes.

let promptEvent = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

window.addEventListener('beforeinstallprompt', (event) => {
  // Hold the prompt for our own button instead of the browser's default banner.
  event.preventDefault();
  promptEvent = event;
  notify();
});

window.addEventListener('appinstalled', () => {
  promptEvent = null;
  notify();
});

export function onInstallChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isInstalled() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

/** 'ios' | 'android' | 'mac-safari' | 'firefox' | 'other' */
export function platform() {
  const ua = navigator.userAgent;
  const iPadAsMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/Android/.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/.test(ua) || iPadAsMac) return 'ios';
  const safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);
  if (/Macintosh/.test(ua) && safari) return 'mac-safari';
  if (/Firefox\//.test(ua)) return 'firefox';
  return 'other';
}

/** 'installed' | 'ready' (one tap installs) | 'steps' (the person has to do it; see installSteps) */
export function installState() {
  if (isInstalled()) return 'installed';
  return promptEvent ? 'ready' : 'steps';
}

/** Shows the browser's install prompt. Resolves true when the person accepted. */
export async function promptInstall() {
  if (!promptEvent) return false;
  const event = promptEvent;
  promptEvent = null;
  event.prompt();
  const choice = await event.userChoice;
  notify();
  return choice?.outcome === 'accepted';
}

/** Plain-words steps for browsers that cannot be prompted. */
export function installSteps() {
  switch (platform()) {
    case 'ios':
      return {
        intro: 'On iPhone and iPad, installing takes two taps in Safari:',
        steps: ['Tap the Share button (the square with an arrow pointing up).', 'Scroll down and tap “Add to Home Screen”.', 'Tap “Add”.'],
        note: 'If you opened this page in another browser and do not see that option, open it in Safari first.',
      };
    case 'mac-safari':
      return {
        intro: 'In Safari on a Mac:',
        steps: ['Open the File menu at the top of the screen.', 'Choose “Add to Dock…”.', 'Click “Add”.'],
      };
    case 'android':
      return {
        intro: 'On Android:',
        steps: ['Open the browser menu (the three dots).', 'Tap “Add to Home screen” or “Install app”.', 'Tap “Install”.'],
      };
    case 'firefox':
      return {
        intro: 'Firefox on a computer cannot install websites as apps.',
        steps: ['Open this page in Chrome, Edge or Safari.', 'Come back to this button there.'],
        note: 'Your data stays in the browser you recorded it in, so make a backup here first and restore it there.',
      };
    default:
      return {
        intro: 'In Chrome or Edge:',
        steps: ['Look for the install icon at the right end of the address bar.', 'Or open the browser menu and choose “Install Thing Tracker” (it may be under “Save and share” or “Apps”).'],
      };
  }
}
