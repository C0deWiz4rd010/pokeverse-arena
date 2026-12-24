/** Message for the page that opens after the save was replaced: the reload itself says nothing. */
const FLAG = 'pv:save-replaced';

const LAST_GAME = 'Want your last game back? It is under “Save capsules”.';
const MESSAGES = {
  restore: { title: 'Your game is back' },
  import: { title: 'Your save is loaded' },
  'import+copy': { title: 'Your save is loaded', text: LAST_GAME },
  reset: { title: 'All progress is reset' },
  'reset+copy': { title: 'All progress is reset', text: LAST_GAME },
} as const satisfies Record<string, { title: string; text?: string }>;

/** What was done; `+copy`: the game before it is in a safety copy. */
export type Replaced = keyof typeof MESSAGES;

export function sayAfterReload(done: Replaced): void {
  try {
    sessionStorage.setItem(FLAG, done);
  } catch {
    /* only the message after the reload is lost */
  }
}

/** The message, once. */
export function takeReloadMessage(): { readonly title: string; readonly text?: string } | null {
  try {
    const done = sessionStorage.getItem(FLAG);
    if (done === null) return null;
    sessionStorage.removeItem(FLAG);
    return Object.hasOwn(MESSAGES, done) ? MESSAGES[done as Replaced] : null;
  } catch {
    return null;
  }
}
