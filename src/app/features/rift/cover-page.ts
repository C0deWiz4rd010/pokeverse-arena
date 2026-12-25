/** The parts of the page that a full-screen layer hides. The command palette and dialogs stay. */
const COVERED = '.skip-link, .topbar, .footer, .to-top, pv-bottom-nav, pv-install-prompt';

/**
 * While the game fills the screen, nothing behind it can be focused or scrolled. Not an overlay of
 * `OverlayService`, because an open overlay takes the keys and the gamepad away from the game.
 * Returns the undo.
 */
export function coverPage(): () => void {
  const covered = [...document.querySelectorAll(COVERED)].filter((el) => !el.hasAttribute('inert'));
  for (const el of covered) el.setAttribute('inert', '');
  const { style } = document.documentElement;
  const { overflow, scrollbarGutter } = style;
  style.overflow = 'hidden';
  // Otherwise the page keeps an empty strip where the scrollbar was.
  style.scrollbarGutter = 'auto';
  return () => {
    for (const el of covered) el.removeAttribute('inert');
    Object.assign(style, { overflow, scrollbarGutter });
  };
}
