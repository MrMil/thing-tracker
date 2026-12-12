// "More": keeping the data safe (backup, Google Drive, restore, safety copies),
// sync between devices, installing the app, erasing everything, and the small print.

import { BackupError } from '../backup-format.js';
import { DRIVE_BACKUPS_URL, canShareBackups, pickFile, readBackupFile, restoreByAdding, restoreByReplacing, saveBackupFile, sendBackupToDrive } from '../backup.js';
import { formatAgo, formatDate, formatDayTime } from '../dates.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { installState, installSteps, platform, promptInstall } from '../install.js';
import { pref, setPref } from '../prefs.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import { chooseDialog, confirmDialog, infoDialog, modal, toast, toastError } from '../ui/feedback.js';
import { plural } from '../ui/parts.js';

const row = (iconName, title, text, action) => h('div.action-row', h('span.action-icon', icon(iconName, 22)), h('div.action-text', h('strong', title), text ? h('p.muted.small', text) : null), action);

async function driveBackup(rerender) {
  try {
    const result = await sendBackupToDrive();
    if (result.outcome === 'shared') {
      toast('Backup handed over. If you picked Drive, it is saved there.');
    } else if (result.outcome === 'downloaded') {
      await infoDialog({
        title: 'One more step',
        message: [
          `The backup was saved to this computer as ${result.name}, and Google Drive opened in a new tab.`,
          'Drag that file from your Downloads folder into the Drive tab (or use New → File upload there).',
          'If no Drive tab opened, your browser blocked it: open drive.google.com yourself.',
        ],
      });
    }
    rerender();
  } catch (error) {
    toastError(error);
  }
}

async function restore(rerender) {
  const file = await pickFile();
  if (file) await restoreFile(file, rerender);
}

// The app never signs in to Google, so it cannot open someone's Drive itself.
// What it can do depends on the device: a phone's own file picker lists Drive as
// a place to pick from; on a computer the file has to be downloaded from Drive first.
function driveRestoreGuide() {
  const name = 'Its name starts with “thing-tracker-backup”.';
  switch (platform()) {
    case 'android':
      return {
        intro: 'Your phone’s file picker can open Google Drive:',
        steps: ['Tap “Choose the backup” below.', 'In the picker, open the menu at the top left and tap Drive.', `Tap the backup. ${name}`],
        choose: 'Choose the backup',
      };
    case 'ios':
      return {
        intro: 'The Files picker on your iPhone or iPad can open Google Drive:',
        steps: ['Tap “Choose the backup” below.', 'Tap Browse, then Google Drive under Locations.', `Tap the backup. ${name}`],
        note: 'If Google Drive is not listed under Locations, tap the ••• button at the top of Browse, choose Edit, and switch Drive on. This needs the Google Drive app to be installed.',
        choose: 'Choose the backup',
      };
    default:
      return {
        intro: 'On a computer the backup has to come down from Drive first:',
        steps: [
          [
            'Open Google Drive. It opens in a new tab, already searching for your backups.',
            h('div', h('a.btn.small', { href: DRIVE_BACKUPS_URL, target: '_blank', rel: 'noopener' }, icon('cloud-download', 18), 'Open Google Drive')),
          ],
          'Right-click the newest backup there and choose Download.',
          'Come back to this tab and click “Choose the downloaded file”.',
        ],
        note: 'If the Google Drive app is installed on this computer, skip the first two steps and pick the file straight from your Drive folder.',
        choose: 'Choose the downloaded file',
      };
  }
}

async function restoreFromDrive(rerender) {
  const guide = driveRestoreGuide();
  const file = await modal((close) => ({
    title: 'Restore from Google Drive',
    body: [h('p', guide.intro), h('ol.steps', guide.steps.map((step) => h('li', step))), guide.note ? h('p.muted.small', guide.note) : null],
    actions: [
      h('button.btn', { type: 'button', onclick: () => close(null) }, 'Cancel'),
      // Closing the picker without choosing leaves this dialog open, steps still in view.
      h('button.btn.primary', { type: 'button', onclick: () => pickFile().then((picked) => picked && close(picked)) }, guide.choose),
    ],
  }));
  if (file) await restoreFile(file, rerender);
}

async function restoreFile(file, rerender) {
  let backup;
  try {
    backup = await readBackupFile(file);
  } catch (error) {
    if (error instanceof BackupError) await infoDialog({ title: 'That file could not be used', message: error.message });
    else toastError(error);
    return;
  }
  const what = `${plural(backup.things.length, 'thing')} and ${plural(backup.entries.length, 'datapoint')}`;
  const made = backup.exportedAt ? ` made on ${formatDate(backup.exportedAt)}` : '';
  const here = store.things().length || store.allEntries().length;
  let mode = 'replace';
  if (here) {
    mode = await chooseDialog({
      title: 'Restore this backup?',
      message: `This backup${made} holds ${what}. This device currently holds ${plural(store.things().length, 'thing')} and ${plural(store.allEntries().length, 'datapoint')}.`,
      options: [
        { value: 'add', label: 'Add it to what is here', hint: 'Nothing on this device is lost. Anything in both places keeps whichever version was changed most recently.' },
        { value: 'replace', label: 'Replace what is here', hint: 'This device ends up exactly like the backup. What is here now is kept as a safety copy first.', danger: true },
      ],
    });
    if (!mode) return;
  } else {
    const ok = await confirmDialog({ title: 'Restore this backup?', message: `This backup${made} holds ${what}.`, confirm: 'Restore' });
    if (!ok) return;
  }
  try {
    if (mode === 'add') {
      const merged = await restoreByAdding(backup);
      toast(`Added ${plural(merged.addedThings, 'thing')} and ${plural(merged.addedEntries, 'datapoint')}${merged.updatedEntries ? `, updated ${merged.updatedEntries}` : ''}.`);
    } else {
      await restoreByReplacing(backup);
      toast(`Restored ${what}.`);
    }
    if (backup.skipped) toast(`Restored, but ${plural(backup.skipped, 'item')} in the file could not be read and ${backup.skipped === 1 ? 'was' : 'were'} skipped.`, { duration: 9000 });
    rerender();
  } catch (error) {
    toastError(error);
  }
}

async function install(rerender) {
  if (installState() === 'ready') {
    await promptInstall();
    rerender();
    return;
  }
  const guide = installSteps();
  await infoDialog({
    title: 'Install Thing Tracker',
    message: [guide.intro, h('ol.steps', guide.steps.map((step) => h('li', step))), guide.note ? h('p.muted.small', guide.note) : null].filter(Boolean),
    ok: 'Got it',
  });
}

// ---------- sync between devices ----------

let preparing = false;
let prepareFailed = false;

// Google's sign-in window may only open in direct response to a tap, so the
// library has to be loaded before the button is pressed, not after.
function prepareSignIn(rerender) {
  if (sync.prepared() || preparing) return;
  preparing = true;
  sync.prepare().then(
    () => {
      preparing = false;
      prepareFailed = false;
      rerender();
    },
    () => {
      preparing = false;
      if (!prepareFailed) {
        prepareFailed = true;
        rerender();
      }
    },
  );
}

async function signInToSync(rerender) {
  try {
    if (await sync.signIn()) toast('Signed in. Your devices will now stay the same.');
  } catch (error) {
    toastError(error);
  }
  rerender();
}

async function signOutOfSync(rerender) {
  const ok = await confirmDialog({
    title: 'Stop syncing on this device?',
    message: 'Everything stays on this device, and your online copy and other devices are not touched. This device just stops sending and receiving changes.',
    confirm: 'Sign out',
  });
  if (!ok) return;
  try {
    await sync.signOut();
    toast('Signed out. This device no longer syncs.');
  } catch (error) {
    toastError(error);
  }
  rerender();
}

function syncStatusLine(status) {
  const waiting = status.waiting ? plural(status.waiting, 'change') : '';
  switch (status.state) {
    case 'ok':
      return waiting ? `Sending ${waiting}…` : 'Everything is up to date.';
    case 'offline':
      return waiting ? `No connection. ${waiting} will be sent when it is back.` : 'No connection. Syncing picks up when it is back.';
    case 'signed-out':
      return `Google has signed this device out. Sign in again to carry on syncing.${waiting ? ` ${waiting} made here ${status.waiting === 1 ? 'is' : 'are'} waiting to be sent.` : ''}`;
    case 'denied':
      return 'The online copy refused this account, so nothing is syncing. Sign out, then sign in again.';
    case 'error':
      return `Sync hit a problem and will try again by itself. (${status.message})`;
    default:
      return 'Connecting…';
  }
}

function syncCard(rerender) {
  if (!sync.available) return null;
  const status = sync.status();
  if (!status.user) {
    prepareSignIn(rerender);
    const ready = sync.prepared();
    return h(
      'section.card',
      h('h2', 'Sync between devices'),
      h('p.muted', 'Sign in with your Google account to have the same things and datapoints on every device you use. If a device already has data, the two are combined and nothing is lost.'),
      h('p.muted.small', 'With sync on, what you record is also stored online, in this app’s sync storage at Google (Firebase). Other people who use the app cannot reach it; whoever runs this site can. Without sync, nothing leaves this device.'),
      h('button.btn.primary', { type: 'button', disabled: !ready, onclick: () => signInToSync(rerender) }, icon('refresh-cw', 18), ready ? 'Sign in with Google' : prepareFailed ? 'Needs a connection' : 'Getting ready…'),
    );
  }
  const who = status.user.email || status.user.name || 'your Google account';
  const action =
    status.state === 'signed-out'
      ? h('button.btn.small.primary', { type: 'button', onclick: () => signInToSync(rerender) }, 'Sign in')
      : h('button.btn.small', { type: 'button', onclick: () => signOutOfSync(rerender) }, 'Sign out');
  const trouble = status.state === 'signed-out' || status.state === 'denied' || status.state === 'error';
  return h(
    'section.card',
    h('h2', 'Sync between devices'),
    row(trouble ? 'triangle-alert' : 'refresh-cw', `Syncing as ${who}`, syncStatusLine(status), action),
    status.state === 'signed-out' ? h('div', h('button.btn.small', { type: 'button', onclick: () => signOutOfSync(rerender) }, 'Stop syncing instead')) : null,
    status.stuck ? h('p.muted.small', `${plural(status.stuck, 'record')} could not be sent because ${status.stuck === 1 ? 'it is' : 'they are'} too large. ${status.stuck === 1 ? 'It stays' : 'They stay'} on this device.`) : null,
  );
}

// ---------- erasing ----------

async function eraseEverything(rerender) {
  // With sync on there are two different things "everything" can mean, so ask which.
  let everywhere = false;
  if (sync.status().user) {
    const where = await chooseDialog({
      title: 'Erase from where?',
      message: 'This device is syncing, so there is also an online copy, and maybe other devices.',
      options: [
        { value: 'device', label: 'This device only', hint: 'Signs this device out of sync and erases it. Your online copy and your other devices keep everything.' },
        { value: 'everywhere', label: 'Everywhere', hint: 'Erases your online copy too, and each of your other devices the next time it syncs.', danger: true },
      ],
    });
    if (!where) return;
    everywhere = where === 'everywhere';
    if (everywhere && sync.status().state !== 'ok') {
      await infoDialog({ title: 'That needs a connection', message: 'Erasing everywhere has to reach your online copy, and sync is not connected right now. Try again when it is.' });
      return;
    }
  }
  const typed = await modal((close) => {
    const input = h('input.text', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'ERASE', 'aria-label': 'Type ERASE to confirm' });
    const button = h('button.btn.danger', { type: 'button', disabled: true, onclick: () => close(true) }, 'Erase everything');
    input.addEventListener('input', () => (button.disabled = input.value.trim().toUpperCase() !== 'ERASE'));
    return {
      title: 'Erase everything?',
      body: [
        h('p', `This permanently deletes all ${plural(store.things().length, 'thing')}, all ${plural(store.allEntries().length, 'datapoint')} and every safety copy from this device${everywhere ? ', and everything recorded from your online copy and your other devices' : ''}. It cannot be undone.`),
        h('p', 'If there is any chance you will want this data again, save a backup file first.'),
        h('label.form-row', h('span.label', 'Type ERASE to confirm'), input),
      ],
      actions: [h('button.btn', { type: 'button', onclick: () => close(null) }, 'Cancel'), button],
    };
  });
  if (!typed) return;
  try {
    if (everywhere) {
      // Deleting is something other devices have to be told, so it is sent like any other change first.
      await store.replaceAll({ things: [], entries: [] }, 'Before erasing everything everywhere');
      if (!(await sync.flush())) {
        rerender();
        await infoDialog({
          title: 'Not finished yet',
          message: ['Everything was removed here, but the connection dropped before your online copy could be told. That will be sent by itself when the connection is back.', 'Come back to “Erase everything” after that to finish clearing this device.'],
        });
        return;
      }
    }
    if (sync.status().user) await sync.signOut();
    await store.eraseEverything();
    toast(everywhere ? 'Everything was erased, here and online.' : 'Everything was erased from this device.');
    rerender();
  } catch (error) {
    toastError(error);
  }
}

function protectionRow(holder, rerender) {
  store.isProtected().then((state) => {
    const ask = async () => {
      const granted = await store.askForProtection();
      if (granted) toast('Done. The browser will not clear this data on its own.');
      else
        await infoDialog({
          title: 'The browser said not yet',
          message: [
            'Browsers decide this themselves. They usually agree once the app is installed, or after it has been used for a while.',
            'Install the app (below) and this normally turns on by itself. Until then, keep a recent backup.',
          ],
        });
      rerender();
    };
    if (state === true) {
      holder.replaceChildren(row('shield-check', 'Protected on this device', 'The browser has promised not to clear this data to free up space. Only you can delete it.', null));
    } else if (state === false) {
      holder.replaceChildren(
        store.protectionNeedsAnAnswer()
          ? row('triangle-alert', 'Not yet protected', 'A browser may clear a website’s data if the device runs very low on space, or after long disuse. Turn protection on (the browser will ask you to allow it), and keep a backup.', h('button.btn.small.primary', { type: 'button', onclick: ask }, 'Protect'))
          : row('triangle-alert', 'Not yet protected', 'The app asks the browser for protection every time it opens. Browsers usually agree once the app is installed (below) or has been used for a while. Until then a browser may clear a website’s data if the device runs very low on space, so keep a backup.', null),
      );
    } else {
      holder.replaceChildren(row('info', 'Protection unknown', 'This browser does not say whether it may clear website data. Keep a recent backup to be safe.', null));
    }
  });
}

function safetyCopies(holder, rerender) {
  store
    .safetyCopies()
    .then((copies) => {
      if (!copies.length) {
        holder.replaceChildren(h('p.muted.small', 'None yet. One is made automatically right before anything is deleted or replaced.'));
        return;
      }
      holder.replaceChildren(
        h(
          'ul.copy-list',
          copies.map((copy) =>
            h(
              'li.copy-row',
              h('div', h('strong', copy.reason), h('p.muted.small', `${formatDayTime(copy.at)} · ${plural(copy.thingCount, 'thing')}, ${plural(copy.entryCount, 'datapoint')}`)),
              h(
                'button.btn.small',
                {
                  type: 'button',
                  onclick: async () => {
                    const ok = await confirmDialog({
                      title: 'Bring this copy back?',
                      message: [
                        `The app will go back to how it was ${formatDayTime(copy.at)}: ${plural(copy.thingCount, 'thing')} and ${plural(copy.entryCount, 'datapoint')}.`,
                        'What is here now is saved as another safety copy first, so this can be undone too.',
                      ],
                      confirm: 'Bring back',
                    });
                    if (!ok) return;
                    try {
                      await store.restoreSafetyCopy(copy.id);
                      toast('Safety copy brought back.');
                      rerender();
                    } catch (error) {
                      toastError(error);
                    }
                  },
                },
                icon('rotate-ccw', 16),
                'Bring back',
              ),
            ),
          ),
        ),
      );
    })
    .catch(toastError);
}

const THEMES = [
  { key: 'auto', label: 'Same as device' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

function chooseTheme(key, rerender) {
  setPref('theme', key);
  // js/theme-boot.js owns applying it, so the page looks the same now as after a reload.
  window.dispatchEvent(new Event('thing-tracker-theme'));
  rerender();
}

export function moreView(params, rerender) {
  const theme = THEMES.some((t) => t.key === pref('theme')) ? pref('theme') : 'auto';
  const last = store.meta('lastBackupAt');
  const changed = store.meta('changedAt') ?? 0;
  const backupLine = !store.allEntries().length && !store.things().length
    ? 'Nothing to back up yet.'
    : !last
      ? 'No backup has been made yet.'
      : `Last backup ${formatAgo(last)}${changed > last ? '. There are changes since then.' : '. Nothing has changed since.'}`;

  const protection = h('div');
  protectionRow(protection, rerender);
  const copies = h('div');
  safetyCopies(copies, rerender);

  const state = installState();
  const syncing = Boolean(sync.status().user);
  const canShareHint = canShareBackups() ? 'Opens the share menu. Choose Drive there, then Save.' : 'Saves the file and opens Google Drive so you can drop it in.';

  return h(
    'div.page',
    h('header.app-head', h('h1', 'More')),
    h(
      'section.card',
      h('h2', 'Keep your data safe'),
      h(
        'p.muted',
        syncing
          ? 'Everything you record is stored on this device and, because you turned on sync, in your online copy. The app never deletes it unless you ask.'
          : 'Everything you record is stored on this device only. It is never sent anywhere, and the app never deletes it unless you ask.',
      ),
      protection,
      h('p.backup-line', icon('clock', 16), backupLine),
      row('cloud-upload', 'Save a backup to Google Drive', canShareHint, h('button.btn.small.primary', { type: 'button', onclick: () => driveBackup(rerender) }, 'Send')),
      row('download', 'Save a backup file', 'Puts one file with everything in it in this device’s downloads.', h('button.btn.small', { type: 'button', onclick: () => saveBackupFile().then((name) => { toast(`Saved ${name}`); rerender(); }).catch(toastError) }, 'Save')),
      row('cloud-download', 'Restore from Google Drive', 'Bring back a backup you saved to Drive. Shows you where to find it.', h('button.btn.small', { type: 'button', onclick: () => restoreFromDrive(rerender) }, 'Restore')),
      row('upload', 'Restore from a backup file', 'Pick a backup file that is on this device.', h('button.btn.small', { type: 'button', onclick: () => restore(rerender) }, 'Choose')),
    ),
    syncCard(rerender),
    h(
      'section.card',
      h('h2', 'Install as an app'),
      state === 'installed'
        ? row('check', 'Installed', 'You are using the installed app.', null)
        : row('monitor-smartphone', 'Add Thing Tracker to this device', 'It gets its own icon, opens full screen and works without a connection.', h('button.btn.small.primary', { type: 'button', onclick: () => install(rerender) }, state === 'ready' ? 'Install' : 'How to')),
    ),
    h(
      'section.card',
      h('h2', 'Appearance'),
      h(
        'div.segmented',
        { role: 'group', 'aria-label': 'Light or dark' },
        THEMES.map((t) => h('button.seg', { type: 'button', 'aria-pressed': String(t.key === theme), onclick: () => chooseTheme(t.key, rerender) }, t.label)),
      ),
      h('p.muted.small', theme === 'auto' ? 'Light or dark, following this device’s own setting.' : `Always ${theme}, whatever this device is set to.`),
    ),
    h('section.card', h('h2', 'Safety copies'), h('p.muted', 'Before anything is deleted or replaced, the app quietly keeps a copy of everything as it was. The ten most recent are kept.'), copies),
    h(
      'section.card.danger-zone',
      h('h2', 'Erase everything'),
      h('p.muted', 'Deletes every thing, every datapoint and every safety copy from this device.'),
      h('button.btn.danger-quiet', { type: 'button', onclick: () => eraseEverything(rerender) }, icon('trash-2', 18), 'Erase everything…'),
    ),
    h(
      'section.card.about',
      h('h2', 'About'),
      h(
        'p.muted',
        sync.available
          ? 'Thing Tracker is free and has no ads and no tracking. It contacts no other site, unless you sign in to sync: then it talks to Google’s Firebase, and to nothing else.'
          : 'Thing Tracker is free and has no accounts, no ads and no tracking. It makes no network requests except to load itself.',
      ),
      h('p.muted.small', 'Logo and interface icons: ', h('a', { href: 'https://lucide.dev', target: '_blank', rel: 'noopener' }, 'Lucide'), ' (ISC License). ', sync.available ? 'Sync uses the Firebase JavaScript SDK (Apache License 2.0). ' : '', h('a', { href: 'https://github.com/MrMil/thing-tracker', target: '_blank', rel: 'noopener' }, 'Source code'), '.'),
    ),
  );
}
