/**
 * Custom cursor (Q543, Q545) of `/` and the learner area: a dot, and a ring
 * that trails it, stretches with speed and takes the shape of what it points
 * at. It runs only for a real mouse without forced colours; its callers
 * (`LandingShell`, `LearnerFrame`) do not start it when motion is reduced or
 * paused. Wherever it is off, the system cursor is back.
 */

const ALLOWED = '(hover: hover) and (pointer: fine) and (forced-colors: none)';
/**
 * Q543: only these give the system cursor back, running text does not. A modal
 * dialog covers this cursor, and an embedded page keeps the mouse events.
 */
const FIELDS =
  'input, textarea, select, [contenteditable="true"], dialog, iframe';
const CONTROLS = 'a, button:not(:disabled), summary';

const DOT_LERP = 0.6;
const RING_LERP = 0.18;
const STICK_LERP = 0.24;
const STICK_PULL = 0.08;
const STICK_PAD = 6;
const MIN_RING_RADIUS = 12;
const RING_PX: Partial<Record<Mode, number>> = { hover: 60, merge: 8 };
const FRAME_MS = 1000 / 60;

type Mode = 'base' | 'hover' | 'stick' | 'merge' | 'text';

/**
 * Corner of the ring around a stuck control: the control's own corner pushed out
 * by the padding, never square, so a link with no radius (the brand) is wrapped
 * like the other header items.
 */
export function ringRadius(borderRadius: string) {
  const first = borderRadius.trim().split(/\s+/u)[0] ?? '';
  if (first.endsWith('%')) return first;
  const px = Number.parseFloat(first);
  return `${Math.max(MIN_RING_RADIUS, (Number.isFinite(px) ? px : 0) + STICK_PAD)}px`;
}

/** `speed` in px per 60Hz frame. */
export function stretch(speed: number) {
  // PO 19/12: stronger than the template (/140, 0.3) so the drag reads clearly.
  const s = Math.min(speed / 80, 0.5);
  return { along: 1 + s, across: 1 - 0.6 * s };
}

/** `merge`: the calls to action the ring gives way to. */
export function cursorMode(
  target: Element,
  merge: string,
): { mode: Mode; control: Element | null } {
  const control = target.closest(CONTROLS);
  if (target.closest(FIELDS)) return { mode: 'text', control: null };
  if (!control) return { mode: 'base', control };
  if (control.matches(merge)) return { mode: 'merge', control };
  const { width, height } = control.getBoundingClientRect();
  const small = control.matches('button') && width < 360 && height < 120;
  return {
    mode: small || control.closest('header, [data-stick]') ? 'stick' : 'hover',
    control,
  };
}

export function startCursor(root: HTMLElement, merge: string): () => void {
  const cursor = document.createElement('div');
  cursor.className = 'lp2-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.innerHTML = '<i class="lp2-ring"><i></i></i><i class="lp2-dot"></i>';
  root.append(cursor);

  const stop = new AbortController();
  const { signal } = stop;
  const allowed = window.matchMedia(ALLOWED);
  const mouse = { x: 0, y: 0 };
  const dot = { x: 0, y: 0 };
  const ring = { x: 0, y: 0 };
  let mode: Mode = 'base';
  let control: Element | null = null;
  let shown = false;
  let frame = 0;
  let last = 0;

  const set = (values: Record<string, string>) => {
    for (const [name, value] of Object.entries(values)) {
      cursor.style.setProperty(name, value);
    }
  };
  const show = (on: boolean) => {
    shown = on;
    const custom = on && mode !== 'text';
    cursor.classList.toggle('is-on', custom);
    root.toggleAttribute('data-cursor', custom);
  };

  const pointAt = (target: Element | null) => {
    ({ mode, control } = cursorMode(target ?? root, merge));
    cursor.dataset.mode = mode;
    // Jade does not show on a filled call to action or on the navy footer.
    const primary =
      mode === 'merge' &&
      control?.matches('.btn--primary, .w-btn--primary, .lesson-cta');
    const onFill = primary ? 'primary' : '';
    cursor.dataset.on = target?.closest('footer') ? 'footer' : onFill;
    const side = `${RING_PX[mode] ?? 38}px`;
    // A frame around a control is measured in `follow`, not reset here.
    if (mode !== 'stick') set({ '--w': side, '--h': side, '--r': '50%' });
    show(true);
    frame ||= requestAnimationFrame(follow);
  };

  function follow(now: number) {
    const frames = last ? Math.min(now - last, 100) / FRAME_MS : 1;
    last = now;
    const goal = { ...mouse };
    if (mode === 'stick' && control) {
      // Measured every frame: the control may still be moving itself.
      const { left, top, width, height } = control.getBoundingClientRect();
      const [x, y] = [left + width / 2, top + height / 2];
      goal.x = x + (mouse.x - x) * STICK_PULL;
      goal.y = y + (mouse.y - y) * STICK_PULL;
      set({
        '--w': `${width + STICK_PAD * 2}px`,
        '--h': `${height + STICK_PAD * 2}px`,
        '--r': ringRadius(getComputedStyle(control).borderRadius),
      });
    }
    const ease = (lerp: number) => 1 - (1 - lerp) ** frames;
    const pull = ease(mode === 'stick' ? STICK_LERP : RING_LERP);
    const dx = (goal.x - ring.x) * pull;
    const dy = (goal.y - ring.y) * pull;
    ring.x += dx;
    ring.y += dy;
    dot.x += (mouse.x - dot.x) * ease(DOT_LERP);
    dot.y += (mouse.y - dot.y) * ease(DOT_LERP);
    const speed = mode === 'stick' ? 0 : Math.hypot(dx, dy) / frames;
    const { along, across } = stretch(speed);
    set({
      '--x': `${ring.x.toFixed(2)}px`,
      '--y': `${ring.y.toFixed(2)}px`,
      '--dx': `${dot.x.toFixed(2)}px`,
      '--dy': `${dot.y.toFixed(2)}px`,
      // Turned there and back, so the light on the rim does not jump.
      '--turn': `${Math.atan2(dy, dx).toFixed(3)}rad`,
      '--along': along.toFixed(3),
      '--across': across.toFixed(3),
    });
    const rest = Math.hypot(goal.x - ring.x, goal.y - ring.y);
    const dotRest = Math.hypot(mouse.x - dot.x, mouse.y - dot.y);
    const still = Math.max(rest, dotRest) < 0.05;
    frame = still ? 0 : requestAnimationFrame(follow);
    if (still) last = 0;
  }

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || !allowed.matches) return show(false);
    Object.assign(mouse, { x: event.clientX, y: event.clientY });
    if (!shown) {
      Object.assign(dot, mouse);
      Object.assign(ring, mouse);
    }
    pointAt(event.target instanceof Element ? event.target : null);
  };
  const onDown = (event: PointerEvent) => {
    if (!cursor.classList.contains('is-on')) return;
    const ripple = document.createElement('i');
    ripple.className = 'lp2-ripple';
    ripple.style.left = `${event.clientX}px`;
    ripple.style.top = `${event.clientY}px`;
    ripple.addEventListener('animationend', () => ripple.remove());
    cursor.append(ripple);
  };
  const refresh = () => {
    // The page, or the header changing width, moves under a still mouse.
    if (shown) pointAt(document.elementFromPoint(mouse.x, mouse.y));
  };

  // React may remove the control, or move it, under a still mouse.
  const changes = new MutationObserver(() => {
    const under = document.elementFromPoint(mouse.x, mouse.y);
    if (control && !control.contains(under)) refresh();
  });

  const passive = { passive: true, signal };
  root.addEventListener('pointermove', onMove, passive);
  root.addEventListener('pointerdown', onDown, passive);
  window.addEventListener('scroll', refresh, passive);
  root.addEventListener('transitionend', refresh, passive);
  root.addEventListener('pointerleave', () => show(false), { signal });
  allowed.addEventListener('change', () => show(false), { signal });
  changes.observe(root, { childList: true, subtree: true });
  return () => {
    stop.abort();
    changes.disconnect();
    cancelAnimationFrame(frame);
    cursor.remove();
    root.removeAttribute('data-cursor');
  };
}
