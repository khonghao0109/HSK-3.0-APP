const REDUCED = '(prefers-reduced-motion: reduce)';
/** Exit is `--dialog-exit` (150ms) in learner-motion.css; 50ms of slack. */
const FALLBACK_MS = 200;

/**
 * Q423: close a `.mo-dialog` after its exit animation. Under reduced motion
 * (or with no exit animation) there is no `animationend`, so close at once;
 * otherwise a timer makes sure the dialog still closes if the event is lost.
 */
export function closeDialog(dialog: HTMLDialogElement): void {
  const done = () => {
    dialog.classList.remove('is-closing');
    if (dialog.open) dialog.close();
  };
  if (window.matchMedia?.(REDUCED).matches) return done();
  dialog.classList.add('is-closing');
  if ((dialog.getAnimations?.() ?? []).length === 0) return done();

  let finished = false;
  const finish = (event?: Event) => {
    if (finished || (event && event.target !== dialog)) return;
    finished = true;
    clearTimeout(timer);
    dialog.removeEventListener('animationend', finish);
    done();
  };
  const timer = setTimeout(finish, FALLBACK_MS);
  dialog.addEventListener('animationend', finish);
}
