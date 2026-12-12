// Toasts and dialogs: the two ways the app talks back.

import { h } from '../dom.js';
import { icon } from '../icons.js';

let toastTimer = null;

/** A short message at the bottom of the screen, optionally with one action (usually Undo). One with an action stays longer, so there is time to reach it. */
export function toast(message, { action = null, onAction = null, duration = action ? 9000 : 5000 } = {}) {
  const host = document.getElementById('toasts');
  clearTimeout(toastTimer);
  const el = h(
    'div.toast',
    { role: 'status' },
    h('span', message),
    action
      ? h(
          'button.toast-action',
          {
            type: 'button',
            onclick: () => {
              host.replaceChildren();
              onAction?.();
            },
          },
          action,
        )
      : null,
  );
  host.replaceChildren(el);
  toastTimer = setTimeout(() => {
    if (el.isConnected) el.remove();
  }, duration);
}

export function toastError(error) {
  console.error(error);
  toast(error?.message ? `Something went wrong: ${error.message}` : 'Something went wrong.', { duration: 9000 });
}

/**
 * Opens a modal dialog. `build(close)` returns { title, body, actions }; calling
 * close(value) resolves the returned promise. Escape, the X and a tap outside resolve null.
 */
export function modal(build) {
  return new Promise((resolve) => {
    const dialog = h('dialog.dialog');
    let done = false;
    const close = (value) => {
      if (done) return;
      done = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    const { title, body, actions } = build(close);
    dialog.append(
      h(
        'div.dialog-panel',
        h('div.dialog-head', h('h2', title), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', onclick: () => close(null) }, icon('x'))),
        h('div.dialog-body', body),
        actions ? h('div.dialog-actions', actions) : null,
      ),
    );
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      close(null);
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) close(null);
    });
    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

/** Yes/no question. Resolves true only when the confirm button was pressed. */
export function confirmDialog({ title, message, confirm = 'OK', cancel = 'Cancel', danger = false }) {
  return modal((close) => ({
    title,
    body: [].concat(message).map((line) => (typeof line === 'string' ? h('p', line) : line)),
    actions: [
      h('button.btn', { type: 'button', onclick: () => close(false) }, cancel),
      h(`button.btn.${danger ? 'danger' : 'primary'}`, { type: 'button', onclick: () => close(true) }, confirm),
    ],
  })).then((value) => value === true);
}

/** A message with a single button. */
export function infoDialog({ title, message, ok = 'OK' }) {
  return modal((close) => ({
    title,
    body: [].concat(message).map((line) => (typeof line === 'string' ? h('p', line) : line)),
    actions: [h('button.btn.primary', { type: 'button', onclick: () => close(true) }, ok)],
  }));
}

/** Several ways forward, each explained. Resolves the chosen option's value, or null. */
export function chooseDialog({ title, message, options }) {
  return modal((close) => ({
    title,
    body: [
      ...[].concat(message ?? []).map((line) => (typeof line === 'string' ? h('p', line) : line)),
      h(
        'div.choice-list',
        options.map((option) =>
          h(
            `button.choice-card${option.danger ? '.danger' : ''}`,
            { type: 'button', onclick: () => close(option.value) },
            h('strong', option.label),
            option.hint ? h('span', option.hint) : null,
          ),
        ),
      ),
    ],
    actions: [h('button.btn', { type: 'button', onclick: () => close(null) }, 'Cancel')],
  }));
}
