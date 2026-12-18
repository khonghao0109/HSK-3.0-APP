/**
 * Effects of `/` (Q540): plain DOM, loaded only when motion is allowed. Every
 * value goes to CSS through a custom property (CSSOM, so the CSP holds), and
 * the returned function puts the page back to its static, fully visible state.
 */

type Box = { left: number; top: number; width: number; height: number };

const TILT_DEG = 4;
const PULL_X = 0.15;
const PULL_Y = 0.2;
const CURSOR_LERP = 0.2;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Offset from the centre of the box, -1…1 on each axis. */
function offset(x: number, y: number, box: Box) {
  return {
    dx: (x - box.left) / (box.width / 2) - 1,
    dy: (y - box.top) / (box.height / 2) - 1,
  };
}

export function tilt(x: number, y: number, box: Box) {
  const { dx, dy } = offset(x, y, box);
  // `0 -` rather than unary minus: no negative zero.
  return { rx: 0 - dy * TILT_DEG, ry: dx * TILT_DEG };
}

export function pull(x: number, y: number, box: Box) {
  const { dx, dy } = offset(x, y, box);
  return {
    tx: ((dx * box.width) / 2) * PULL_X,
    ty: ((dy * box.height) / 2) * PULL_Y,
  };
}

/** 0 when the top of a section reaches 70% of the viewport, 1 at its end. */
export function sectionProgress(top: number, height: number, viewport: number) {
  return clamp((viewport * 0.7 - top) / height);
}

/** Hides what is still below the fold and lets it rise in, once. */
function startReveal(root: HTMLElement) {
  const waiting = [
    ...root.querySelectorAll<HTMLElement>('[data-reveal]'),
  ].filter((item) => item.getBoundingClientRect().top > window.innerHeight);
  // No margin: a focused item at the very edge of the screen must show.
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.classList.remove('is-wait');
      observer.unobserve(target);
    }
  });
  for (const item of waiting) {
    item.classList.add('is-wait');
    observer.observe(item);
  }
  return () => {
    observer.disconnect();
    for (const item of waiting) item.classList.remove('is-wait');
  };
}

/** CSS loops run only while their section is near the viewport. */
function startOffscreenPause(root: HTMLElement) {
  const sections = [...root.querySelectorAll('section')];
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        target.classList.toggle('is-off', !isIntersecting);
      }
    },
    { rootMargin: '160px' },
  );
  for (const section of sections) observer.observe(section);
  return () => {
    observer.disconnect();
    for (const section of sections) section.classList.remove('is-off');
  };
}

/** Page progress bar and the rail of the four steps: one frame per scroll. */
function startScroll(root: HTMLElement) {
  const bar = root.querySelector<HTMLElement>('.lp2-progress');
  const steps = root.querySelector<HTMLElement>('.lp2-steps');
  let frame = 0;
  const paint = () => {
    frame = 0;
    const page = document.documentElement;
    const range = page.scrollHeight - window.innerHeight;
    bar?.style.setProperty('--p', String(clamp(window.scrollY / (range || 1))));
    if (!steps) return;
    const { top, height } = steps.getBoundingClientRect();
    steps.style.setProperty(
      '--p',
      sectionProgress(top, height, window.innerHeight).toFixed(3),
    );
  };
  const request = () => {
    frame ||= requestAnimationFrame(paint);
  };
  request();
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('scroll', request);
    window.removeEventListener('resize', request);
    bar?.style.removeProperty('--p');
    steps?.style.removeProperty('--p');
  };
}

const POINTER_VARS = ['--mx', '--my', '--rx', '--ry', '--tx', '--ty'];

/** Mouse only: card tilt and glow, button pull, and the ring that follows. */
function startPointer(root: HTMLElement) {
  const ring = document.createElement('div');
  ring.className = 'lp2-cursor';
  ring.setAttribute('aria-hidden', 'true');
  root.append(ring);

  const target = { x: 0, y: 0 };
  const at = { x: 0, y: 0 };
  let frame = 0;
  let active: HTMLElement | null = null;

  const release = () => {
    for (const name of POINTER_VARS) active?.style.removeProperty(name);
    active = null;
  };
  const follow = () => {
    at.x += (target.x - at.x) * CURSOR_LERP;
    at.y += (target.y - at.y) * CURSOR_LERP;
    ring.style.setProperty('--x', `${at.x.toFixed(1)}px`);
    ring.style.setProperty('--y', `${at.y.toFixed(1)}px`);
    // Caught up: the loop ends until the mouse moves again.
    const settled = Math.hypot(target.x - at.x, target.y - at.y) < 0.1;
    frame = settled ? 0 : requestAnimationFrame(follow);
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) {
      return;
    }
    const { clientX: x, clientY: y } = event;
    if (!ring.classList.contains('is-on')) Object.assign(at, { x, y });
    Object.assign(target, { x, y });
    ring.classList.add('is-on');
    ring.classList.toggle(
      'is-over',
      event.target.closest('a, button, summary') !== null,
    );
    frame ||= requestAnimationFrame(follow);

    const item = event.target.closest<HTMLElement>(
      '[data-pull], [data-tilt], .lp2-card',
    );
    if (item !== active) release();
    if (!item) return;
    active = item;
    const box = item.getBoundingClientRect();
    item.style.setProperty('--mx', `${x - box.left}px`);
    item.style.setProperty('--my', `${y - box.top}px`);
    if (item.matches('[data-tilt]')) {
      const { rx, ry } = tilt(x, y, box);
      item.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
      item.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    } else if (item.matches('[data-pull]')) {
      const { tx, ty } = pull(x, y, box);
      item.style.setProperty('--tx', `${tx.toFixed(1)}px`);
      item.style.setProperty('--ty', `${ty.toFixed(1)}px`);
    }
  };
  const onLeave = () => {
    ring.classList.remove('is-on');
    release();
  };
  root.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('pointerleave', onLeave);
  return () => {
    cancelAnimationFrame(frame);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    release();
    ring.remove();
  };
}

export function startLandingMotion(root: HTMLElement): () => void {
  const stops = [
    startReveal(root),
    startOffscreenPause(root),
    startScroll(root),
  ];
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    stops.push(startPointer(root));
  }
  return () => stops.forEach((stop) => stop());
}
