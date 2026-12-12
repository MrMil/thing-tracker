// "More": keeping the data safe (backup, Google Drive, restore, safety copies),
// installing the app, erasing everything, and the small print.

import { BackupError } from '../backup-format.js';
import { canShareBackups, pickFile, readBackupFile, restoreByAdding, restoreByReplacing, saveBackupFile, sendBackupToDrive } from '../backup.js';
import { formatAgo, formatDate, formatDayTime } from '../dates.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { installState, installSteps, promptInstall } from '../install.js';
import { pref, setPref } from '../prefs.js';
import * as store from '../store.js';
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
  if (!file) return;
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

async function eraseEverything(rerender) {
  const typed = await modal((close) => {
    const input = h('input.text', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'ERASE', 'aria-label': 'Type ERASE to confirm' });
    const button = h('button.btn.danger', { type: 'button', disabled: true, onclick: () => close(true) }, 'Erase everything');
    input.addEventListener('input', () => (button.disabled = input.value.trim().toUpperCase() !== 'ERASE'));
    return {
      title: 'Erase everything?',
      body: [
        h('p', `This permanently deletes all ${plural(store.things().length, 'thing')}, all ${plural(store.allEntries().length, 'datapoint')} and every safety copy from this device. It cannot be undone.`),
        h('p', 'If there is any chance you will want this data again, save a backup file first.'),
        h('label.form-row', h('span.label', 'Type ERASE to confirm'), input),
      ],
      actions: [h('button.btn', { type: 'button', onclick: () => close(null) }, 'Cancel'), button],
    };
  });
  if (!typed) return;
  try {
    await store.eraseEverything();
    toast('Everything was erased.');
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
  const canShareHint = canShareBackups() ? 'Opens the share menu. Choose Drive there, then Save.' : 'Saves the file and opens Google Drive so you can drop it in.';

  return h(
    'div.page',
    h('header.app-head', h('h1', 'More')),
    h(
      'section.card',
      h('h2', 'Keep your data safe'),
      h('p.muted', 'Everything you record is stored on this device only. It is never sent anywhere, and the app never deletes it unless you ask.'),
      protection,
      h('p.backup-line', icon('clock', 16), backupLine),
      row('cloud-upload', 'Save a backup to Google Drive', canShareHint, h('button.btn.small.primary', { type: 'button', onclick: () => driveBackup(rerender) }, 'Send')),
      row('download', 'Save a backup file', 'Puts one file with everything in it in this device’s downloads.', h('button.btn.small', { type: 'button', onclick: () => saveBackupFile().then((name) => { toast(`Saved ${name}`); rerender(); }).catch(toastError) }, 'Save')),
      row('upload', 'Restore from a backup file', 'Pick a backup from this device or from Google Drive.', h('button.btn.small', { type: 'button', onclick: () => restore(rerender) }, 'Choose')),
    ),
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
      h('p.muted', 'Thing Tracker is free and has no accounts, no ads and no tracking. It makes no network requests except to load itself.'),
      h('p.muted.small', 'Logo and interface icons: ', h('a', { href: 'https://lucide.dev', target: '_blank', rel: 'noopener' }, 'Lucide'), ' (ISC License). ', h('a', { href: 'https://github.com/MrMil/thing-tracker', target: '_blank', rel: 'noopener' }, 'Source code'), '.'),
    ),
  );
}
