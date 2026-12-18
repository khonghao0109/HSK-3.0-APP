/**
 * Hero of `/` (Q540, phase B): particles that gather into 汉路 and, where the
 * hero is pinned (learner-landing.css), scatter with the scroll and settle as
 * 田字格 bands around the closing line. Canvas 2D. Without a canvas the static
 * characters stay; the loop ends whenever nothing moves.
 */

const COUNT_WIDE = 6000;
const COUNT_NARROW = 2000;
const NARROW = 760;
const MAX_DPR = 1.5;
const GATHER_MS = 1200;
/** Share of a move that the last particle waits before it starts. */
const LAG = 0.33;
const PUSH_RADIUS = 110;
const PUSH_PX = 36;
/** Slower than this on average, the canvas gets smaller, then emptier. */
const SLOW_MS = 22;
const SLOW_FRAMES = 40;

type Random = () => number;

export const phase = (value: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (value - from) / (to - from)));

const smooth = (t: number) => t * t * (3 - 2 * t);

/** How far a particle at `distance` from the pointer moves away from it. */
export const nudge = (distance: number) =>
  distance >= PUSH_RADIUS ? 0 : PUSH_PX * (1 - (distance / PUSH_RADIUS) ** 2);

/** `count` points (x, y pairs) spread evenly over the opaque pixels. */
export function sampleInk(
  data: Uint8ClampedArray,
  width: number,
  count: number,
  random: Random,
) {
  const pixels: number[] = [];
  for (let i = 0; i < data.length / 4; i += 1) {
    if ((data[i * 4 + 3] ?? 0) > 127) pixels.push(i);
  }
  const points = new Float32Array(count * 2);
  for (let i = 0; i < count && pixels.length > 0; i += 1) {
    // One random pixel per equal share: even cover without visible rows.
    const share = ((i + random()) * pixels.length) / count;
    const pixel = pixels[Math.floor(share)] ?? 0;
    points[i * 2] = (pixel % width) + random();
    points[i * 2 + 1] = Math.floor(pixel / width) + random();
  }
  return { points, inked: pixels.length };
}

/** A point on the lines of a row of 田字格 cells, above or below the middle. */
export function gridPoint(
  width: number,
  height: number,
  random: Random,
): [number, number] {
  const cell = height * 0.18;
  const top = random() < 0.5 ? height * 0.15 : height * 0.67;
  const half = cell / 2;
  // Three lines across (frame, middle, frame), or one down at every half cell.
  if (random() < 0.6) {
    return [random() * width, top + Math.floor(random() * 3) * half];
  }
  const lines = Math.floor(width / half);
  const margin = (width - lines * half) / 2;
  return [
    margin + Math.floor(random() * (lines + 1)) * half,
    top + random() * cell,
  ];
}

export function startHero(root: HTMLElement): () => void {
  const hero = root.querySelector<HTMLElement>('.lp2-hero');
  const pin = root.querySelector<HTMLElement>('.lp2-hero__pin');
  const hanzi = root.querySelector<HTMLElement>('.lp2-stage__hanzi');
  const cells = [...root.querySelectorAll('.lp2-stage .lp2-cell')];
  const glyph = cells[0]?.firstElementChild;
  if (!hero || !pin || !hanzi || !glyph) return () => undefined;

  const canvas = document.createElement('canvas');
  canvas.className = 'lp2-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  const stop = new AbortController();
  const { signal } = stop;

  let count = 0;
  let maxCount = Infinity;
  let maxDpr = MAX_DPR;
  let size = 2;
  let colors: string[] = [];
  /** Per particle: x, y in the glyph, scattered, in the 田字格; then its lag. */
  let stops = new Float32Array();

  let goal = 0; // scroll progress of the pinned hero
  let scroll = -1; // the same, eased
  let clock = 0; // ms since the gathering began
  let visible = true;
  let frame = 0;
  let last = 0;
  const speed = { sum: 0, frames: 0 };
  const mouse = { x: 0, y: 0, toX: 0, toY: 0, force: 0, on: 0 };

  const request = () => {
    if (count > 0 && visible) frame ||= requestAnimationFrame(draw);
  };
  const onScroll = () => {
    const range = hero.offsetHeight - pin.offsetHeight;
    goal = range > 0 ? phase(-hero.getBoundingClientRect().top, 0, range) : 0;
    pin.style.setProperty('--hp', goal.toFixed(4));
    pin.classList.toggle('is-past', goal > 0.2);
    request();
  };
  const readColors = () => {
    colors = [root.querySelector('.lp2-tag') ?? hanzi, hanzi].map(
      (item) => getComputedStyle(item).color,
    );
    request();
  };

  /** Draws 汉路 off screen and gives every particle its three stops. */
  const layout = () => {
    const box = pin.getBoundingClientRect();
    const width = Math.round(box.width);
    const height = Math.round(box.height);
    if (!width || !height) return; // Detached: the page is being left.
    const dpr = Math.min(window.devicePixelRatio, maxDpr);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx?.scale(dpr, dpr);

    const ink = document.createElement('canvas');
    Object.assign(ink, { width, height });
    const pen = ink.getContext('2d', { willReadFrequently: true });
    if (!pen) return;
    const { fontSize, fontFamily } = getComputedStyle(hanzi);
    pen.font = `700 ${fontSize} ${fontFamily}`;
    pen.textAlign = 'center';
    for (const cell of cells) {
      const rect = cell.getBoundingClientRect();
      const text = cell.textContent ?? '';
      const font = pen.measureText(text);
      const drop = font.fontBoundingBoxAscent - font.fontBoundingBoxDescent;
      pen.fillText(
        text,
        rect.left - box.left + rect.width / 2,
        rect.top - box.top + (rect.height + drop) / 2,
      );
    }
    const most = width < NARROW ? COUNT_NARROW : COUNT_WIDE;
    const wanted = Math.min(most, maxCount);
    const { data } = pen.getImageData(0, 0, width, height);
    const { points, inked } = sampleInk(data, width, wanted, Math.random);
    // Without ink there is nothing to show: the static characters stay.
    count = inked > 0 ? wanted : 0;
    hero.classList.toggle('has-canvas', count > 0);
    size = Math.max(1.4, Math.sqrt(inked / wanted) * 1.1);
    stops = new Float32Array(wanted * 7);
    for (let i = 0; i < wanted; i += 1) {
      stops.set(points.subarray(i * 2, i * 2 + 2), i * 7);
      const away = [Math.random() * width, Math.random() * height];
      const home = gridPoint(width, height, Math.random);
      stops.set([...away, ...home, Math.random() * LAG], i * 7 + 2);
    }
    onScroll();
    if (scroll < 0) scroll = goal;
  };

  /** Steps down once per slow stretch: 1× pixels first, then fewer particles. */
  const watchSpeed = (dt: number) => {
    speed.sum += Math.min(dt, 50); // One long stall is not a slow machine.
    speed.frames += 1;
    if (speed.frames < SLOW_FRAMES) return;
    const slow = speed.sum / speed.frames > SLOW_MS;
    Object.assign(speed, { sum: 0, frames: 0 });
    if (!slow || count <= 1000) return;
    if (maxDpr > 1 && window.devicePixelRatio > 1) maxDpr = 1;
    else maxCount = Math.round(count * 0.6);
    layout();
  };

  function draw(now: number) {
    frame = 0;
    if (!ctx) return;
    // A first frame, or one after a rest, counts as 16ms.
    const steady = last > 0 && now - last < 250;
    const dt = steady ? now - last : 16;
    if (steady) watchSpeed(dt);
    last = now;
    const follow = (value: number, target: number, ms: number) => {
      const next = target + (value - target) * Math.exp(-dt / ms);
      return Math.abs(next - target) < 0.001 ? target : next;
    };
    clock += dt;
    scroll = follow(scroll, goal, 90);
    mouse.x = follow(mouse.x, mouse.toX, 40);
    mouse.y = follow(mouse.y, mouse.toY, 40);
    mouse.force = follow(mouse.force, mouse.on, 120);

    const gather = clock / GATHER_MS;
    const out = phase(scroll, 0.1, 0.5);
    const settle = phase(scroll, 0.55, 0.95);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1 - 0.45 * out;
    // Every eighth particle is jade, drawn first so the glyph stays red.
    for (const jade of [true, false]) {
      ctx.fillStyle = colors[jade ? 0 : 1] ?? '';
      for (let i = 0; i < count; i += 1) {
        if ((i % 8 === 0) !== jade) continue;
        const at = (k: number) => stops[i * 7 + k] ?? 0;
        const step = (t: number) => phase(t, at(6), at(6) + 1 - LAG);
        // 0 in the glyph, 1 scattered; the gathering runs it backwards.
        const away = Math.max((1 - step(gather)) ** 3, smooth(step(out)));
        const home = smooth(step(settle));
        let x = at(0) + (at(2) - at(0)) * away + (at(4) - at(2)) * home;
        let y = at(1) + (at(3) - at(1)) * away + (at(5) - at(3)) * home;
        if (mouse.force > 0) {
          const distance = Math.hypot(x - mouse.x, y - mouse.y) || 1;
          const push = (nudge(distance) * mouse.force) / distance;
          x += (x - mouse.x) * push;
          y += (y - mouse.y) * push;
        }
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
    }
    const still =
      gather >= 1 &&
      scroll === goal &&
      mouse.force === mouse.on &&
      (!mouse.on || (mouse.x === mouse.toX && mouse.y === mouse.toY));
    if (still) last = 0;
    else request();
  }

  const onPointer = ({ clientX, clientY }: PointerEvent) => {
    const { left, top } = pin.getBoundingClientRect();
    Object.assign(mouse, { toX: clientX - left, toY: clientY - top, on: 1 });
    if (mouse.force === 0) {
      Object.assign(mouse, { x: mouse.toX, y: mouse.toY });
    }
    request();
  };
  const onPointerEnd = () => {
    mouse.on = 0;
    request();
  };
  const sizes = new ResizeObserver(() => {
    layout();
    // Now, not next frame: a resized canvas is empty until it is drawn.
    cancelAnimationFrame(frame);
    draw(performance.now());
  });
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    request();
  });
  const themes = new MutationObserver(readColors);

  /** Back to the static characters; the scroll stage goes on without them. */
  const release = () => {
    count = 0;
    cancelAnimationFrame(frame);
    for (const observer of [sizes, sight, themes]) observer.disconnect();
    canvas.remove();
    hero.classList.remove('has-canvas');
  };

  const showParticles = () => {
    if (signal.aborted || !ctx) return;
    // Already on screen (late chunk, or resumed): no second entrance.
    if (getComputedStyle(glyph).opacity !== '0') clock = GATHER_MS;
    pin.prepend(canvas);
    readColors();
    sizes.observe(pin);
    sight.observe(hero);
    themes.observe(root, { attributeFilter: ['data-theme'] });
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', readColors, { signal });
    pin.addEventListener('pointerdown', onPointer, { passive: true, signal });
    pin.addEventListener('pointermove', onPointer, { passive: true, signal });
    pin.addEventListener('pointercancel', onPointerEnd, { signal });
    pin.addEventListener('pointerleave', onPointerEnd, { signal });
    canvas.addEventListener('contextlost', release, { signal });
  };

  window.addEventListener('scroll', onScroll, { passive: true, signal });
  // Tab back into a hero that has faded out: show it again. Not `focusin`,
  // which also fires when the browser tab comes back.
  const onKey = ({ key, ctrlKey }: KeyboardEvent) => {
    if (key === 'Tab' && !ctrlKey && goal > 0.1) window.scrollTo(0, 0);
  };
  hero.addEventListener('keyup', onKey, { signal });
  onScroll();
  // The particles need the real glyphs, so the font comes first.
  document.fonts
    .load(`700 100px ${getComputedStyle(hanzi).fontFamily}`, '汉路')
    .then(showParticles, showParticles);
  return () => {
    stop.abort();
    release();
    pin.style.removeProperty('--hp');
    pin.classList.remove('is-past');
  };
}
