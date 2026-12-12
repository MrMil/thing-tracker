// Getting data out of the device and back in: a backup file, the hand-off to
// Google Drive, and restoring. The file format itself is in backup-format.js.

import { BACKUP_NAME_PREFIX, BackupError, backupFileName, buildBackup, mergeData, parseBackup } from './backup-format.js';
import * as store from './store.js';

const DRIVE_URL = 'https://drive.google.com/drive/my-drive';
/** Google Drive, already searching for backups made by this app. */
export const DRIVE_BACKUPS_URL = `https://drive.google.com/drive/search?q=${BACKUP_NAME_PREFIX}`;

function backupText() {
  const { things, entries } = store.snapshot();
  return JSON.stringify(buildBackup(things, entries), null, 2);
}

function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const markBackedUp = () => store.setMeta('lastBackupAt', Date.now());

/** Saves a backup file through the browser's normal download. */
export async function saveBackupFile() {
  const name = backupFileName();
  download(backupText(), name);
  await markBackedUp();
  return name;
}

const shareCandidates = (text) => [
  new File([text], backupFileName(Date.now(), 'json'), { type: 'application/json' }),
  new File([text], backupFileName(Date.now(), 'txt'), { type: 'text/plain' }),
];

function canShareFile(file) {
  try {
    return navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

/** Whether "send to Drive" will open the share menu here (true) or download and open Drive (false). */
export const canShareBackups = () => shareCandidates('{}').some(canShareFile);

/**
 * Hands a backup to Google Drive without any Google sign-in inside this app.
 *
 * On phones the system share sheet opens and the person picks Drive. Chrome only
 * lets web pages share a short list of file kinds and .json is not on it, so the
 * same backup is offered as a .txt file when .json is refused.
 * Where files cannot be shared at all (most desktop browsers) the file is
 * downloaded and Drive is opened in a new tab to drag it into.
 *
 * Returns 'shared' | 'cancelled' | 'downloaded'. Must be called straight from a
 * tap: both sharing and opening a tab are only allowed in direct response to one.
 */
export async function sendBackupToDrive() {
  const text = backupText();
  const candidates = shareCandidates(text);
  const shareable = candidates.find(canShareFile);
  if (shareable) {
    try {
      await navigator.share({ files: [shareable], title: 'Thing Tracker backup' });
    } catch (error) {
      if (error?.name === 'AbortError') return { outcome: 'cancelled' };
      throw error;
    }
    await markBackedUp();
    return { outcome: 'shared', name: shareable.name };
  }
  const name = candidates[0].name;
  window.open(DRIVE_URL, '_blank', 'noopener');
  download(text, name);
  await markBackedUp();
  return { outcome: 'downloaded', name };
}

/** Opens the device's file picker. Resolves the chosen file, or null when it was dismissed. */
export function pickFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    // .txt is accepted because that is what a backup shared from Chrome is called.
    input.accept = '.json,.txt,application/json,text/plain';
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

/** Reads and checks a backup file. Throws BackupError with a message that can be shown as-is. */
export async function readBackupFile(file) {
  if (file.size > 100 * 1024 * 1024) throw new BackupError('That file is too large to be a Thing Tracker backup.');
  return parseBackup(await file.text());
}

/** Adds a backup to what is here; nothing already on the device is lost. */
export async function restoreByAdding(backup) {
  const merged = mergeData(store.snapshot(), backup);
  await store.replaceAll({ things: merged.things, entries: merged.entries }, 'Before adding a backup to what was here');
  return merged;
}

/** Replaces what is here with the backup; what was here goes to a safety copy. */
export async function restoreByReplacing(backup) {
  await store.replaceAll({ things: backup.things, entries: backup.entries }, 'Before replacing everything with a backup');
}

/** Whether to nudge for a backup: there is data that has changed since the last one, and it has been a while. */
export function backupIsDue(now = Date.now()) {
  if (!store.allEntries().length) return false;
  const snoozed = store.meta('backupSnoozeUntil') ?? 0;
  if (now < snoozed) return false;
  const last = store.meta('lastBackupAt') ?? 0;
  const changed = store.meta('changedAt') ?? 0;
  if (changed <= last) return false;
  const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;
  return last ? now - last > TWO_WEEKS : store.allEntries().length >= 10;
}

export const snoozeBackupNudge = (now = Date.now()) => store.setMeta('backupSnoozeUntil', now + 7 * 24 * 60 * 60 * 1000);
