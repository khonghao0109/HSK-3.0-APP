import {
  depthAt,
  edgeFade,
  FLOW_LANES,
  flowAlpha,
  flowPoint,
  follow,
  laneU,
  lanePoint,
  LANES,
  mix,
  nudge,
  phase,
  project,
  sampleInk,
  shades,
  smooth,
  viewOf,
} from './hero-math';

/**
 * Hero of `/` (Q540, Q544): particles gather into 汉路, turn in depth with the
 * mouse and let a flow of dots run out to the right. Where the hero is pinned
 * (learner-landing.css) they scatter with the scroll and end as twelve lanes
 * running both ways around the closing line. Canvas 2D; without a canvas the
 * static characters stay. The loop runs only while the hero is on screen.
 */

const COUNT = { wide: 6000, narrow: 2000 };
const FLOW = { wide: 750, narrow: 250 };
const NARROW = 760;
const MAX_DPR = 1.5;
const GATHER_MS = 1200;
/** Share of a move that the last particle waits before it starts. */
const LAG = 0.33;
const PUSH_PX = 46;
/** Radians: idle sway and reach of the mouse, yaw then pitch. */
const SWAY = [0.2, 0.05] as const;
const REACH = [0.25, 0.14] as const;
/** Drawn in groups, so the canvas changes state 64 times a frame at most. */
const SHADES = 8;
const LEVELS = 8;
/** Slower than this on average, the canvas gets smaller, then emptier. */
const SLOW_MS = 22;
const SLOW_FRAMES = 40;

/** Numbers per particle: see `layout` for the order. */
const FIELDS = 10;

export function startHero(root: HTMLElement): () => void {
  const hero = root.querySelector<HTMLElement>('.lp2-hero');
  const pin = root.querySelector<HTMLElement>('.lp2-hero__pin');
  const hanzi = root.querySelector<HTMLElement>('.lp2-stage__hanzi');
  const glyph = hanzi?.firstElementChild;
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
  let logo = new Float32Array();
  let flow: Float32Array = new Float32Array();
  // One chain of particles per colour and opacity, rebuilt every frame.
  const heads = new Int32Array(SHADES * (LEVELS + 1));
  let chain = new Int32Array();
  let placed = new Float32Array();
  /** Centre, half width and letter size of 汉路; size of the canvas. */
  const at = { x: 0, y: 0, half: 1, size: 1, width: 1, height: 1 };

  let goal = 0; // scroll progress of the pinned hero
  let scroll = -1; // the same, eased
  let clock = 0; // ms since the gathering began
  let yaw = 0;
  let pitch = 0;
  let visible = true;
  let frame = 0;
  let last = 0;
  const speed = { sum: 0, frames: 0 };
  /** Place on the screen and on the canvas, then -1…1 across the window. */
  const mouse = { cx: 0, cy: 0, x: 0, y: 0, nx: 0, ny: 0, force: 0, on: 0 };
  // Drawn once: a resize or a step down in quality must not shuffle anything.
  const dice = Float32Array.from({ length: COUNT.wide * 6 }, Math.random);
  const flowDice = Float32Array.from({ length: FLOW.wide * 3 }, Math.random);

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
    // Navy, jade, mint of the theme, as these three elements show them.
    const items = [root.querySelector('h1'), root.querySelector('.lp2-tag')];
    const stops = [...items, hanzi].map(
      (item) => getComputedStyle(item ?? hanzi).color,
    );
    colors = shades(stops, SHADES);
    request();
  };

  /** Draws 汉路 off screen and gives every particle its places. */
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
    const rect = hanzi.getBoundingClientRect();
    Object.assign(at, {
      x: rect.left - box.left + rect.width / 2,
      y: rect.top - box.top + rect.height / 2,
      half: rect.width / 2,
      size: parseFloat(fontSize),
      width,
      height,
    });
    pen.font = `700 ${fontSize} ${fontFamily}`;
    pen.textAlign = 'center';
    const chars = Array.from(hanzi.textContent ?? '');
    chars.forEach((char, i) => {
      const font = pen.measureText(char);
      const drop = font.fontBoundingBoxAscent - font.fontBoundingBoxDescent;
      // The middle of its span, which an animation may be moving right now.
      const middle = ((i + 0.5) / chars.length) * 2 - 1;
      pen.fillText(char, at.x + middle * at.half, at.y + drop / 2);
    });
    const room = width < NARROW ? 'narrow' : 'wide';
    const wanted = Math.min(COUNT[room], maxCount);
    const { data } = pen.getImageData(0, 0, width, height);
    const { points, inked } = sampleInk(data, width, wanted, Math.random);
    // Without ink there is nothing to show: the static characters stay.
    count = inked > 0 ? wanted : 0;
    hero.classList.toggle('has-canvas', count > 0);
    size = Math.max(1.4, Math.sqrt(inked / wanted) * 1.1);

    logo = new Float32Array(count * FIELDS);
    for (let i = 0; i < count; i += 1) {
      const x = ((points[i * 2] ?? 0) - at.x) / at.half;
      const y = ((points[i * 2 + 1] ?? 0) - at.y) / at.half;
      const z = depthAt((x + 1) / 2) + (Math.random() - 0.5) * 0.07;
      // In 汉路 (x, y, depth), scattered (x, y), in a lane (place, offset),
      // then the share it lags, the phase of its breathing and its colour.
      const tone = phase(x + y * 0.5, -1, 1);
      const [a = 0, b = 0, ...rest] = dice.subarray(i * 6, i * 6 + 6);
      logo.set([x, y, z, a * width, b * height, ...rest, tone], i * FIELDS);
    }
    // The flow thins out with the rest: place, speed, grain of each dot.
    const dots = Math.round((FLOW[room] * wanted) / COUNT[room]);
    flow = flowDice.subarray(0, dots * 3);
    chain = new Int32Array(count + dots);
    placed = new Float32Array((count + dots) * 3);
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

  /** Pushes a particle off the pointer and files it under colour and opacity. */
  const place = (
    i: number,
    point: { x: number; y: number },
    side: number,
    tone: number,
    opacity: number,
  ) => {
    let alpha = opacity;
    if (mouse.force > 0) {
      const dx = point.x - mouse.x;
      const dy = point.y - mouse.y;
      const distance = Math.hypot(dx, dy) || 1;
      const near = nudge(distance) * mouse.force;
      const push = (near * near * PUSH_PX) / distance;
      point.x += dx * push;
      point.y += dy * push;
      alpha *= 1 + 0.6 * near;
    }
    const level = Math.round(Math.min(1, alpha) * LEVELS);
    const group = level * SHADES + Math.round(tone * (SHADES - 1));
    placed[i * 3] = point.x - side / 2;
    placed[i * 3 + 1] = point.y - side / 2;
    placed[i * 3 + 2] = side;
    chain[i] = heads[group] ?? -1;
    heads[group] = i;
  };

  function draw(now: number) {
    frame = 0;
    if (!ctx || count === 0) return;
    // A first frame, or one after a rest, counts as 16ms.
    const steady = last > 0 && now - last < 250;
    const dt = steady ? Math.min(now - last, 64) : 16;
    if (steady) watchSpeed(dt);
    last = now;
    clock += dt;
    scroll = follow(scroll, goal, 0.12, dt);
    mouse.force = follow(mouse.force, mouse.on, 0.08, dt);
    if (mouse.force < 0.001) mouse.force = 0;
    const seconds = clock / 1000;
    const awake = phase(clock - GATHER_MS, 0, 1500);
    const turn = Math.sin(seconds * 0.35) * SWAY[0] + mouse.nx * REACH[0];
    const nod = Math.sin(seconds * 0.27) * SWAY[1] + mouse.ny * REACH[1];
    yaw = follow(yaw, turn * awake, 0.05, dt);
    pitch = follow(pitch, nod * awake, 0.05, dt);

    // Measured here: the page may scroll under a still mouse.
    const box = canvas.getBoundingClientRect();
    mouse.x = mouse.cx - box.left;
    mouse.y = mouse.cy - box.top;

    const view = viewOf(yaw, pitch);
    const gather = clock / GATHER_MS;
    const out = phase(scroll, 0.1, 0.5);
    const spot = { x: 0, y: 0, k: 1 };
    const row = { x: 0, y: 0, k: 1 };
    heads.fill(-1);
    for (let i = 0; i < count; i += 1) {
      const get = (field: number) => logo[i * FIELDS + field] ?? 0;
      const lag = get(7);
      const wait = lag * LAG;
      const step = (t: number) => phase(t, wait, wait + 1 - LAG);
      // 0 in the characters, 1 scattered; the gathering runs it backwards.
      const away = Math.max((1 - step(gather)) ** 3, smooth(step(out)));
      const breath = 0.03 * Math.sin(seconds * 1.1 + get(8) * 2 * Math.PI);
      project(spot, get(0), get(1), get(2) + breath, view);
      spot.x = mix(at.x + spot.x * at.half, get(3), away);
      spot.y = mix(at.y + spot.y * at.half, get(4), away);
      let side = size * spot.k;
      let tone = get(9);
      let alpha = 0.95 - 0.4 * away;
      const home = smooth(phase(scroll, 0.5 + lag * 0.12, 0.8 + lag * 0.12));
      if (home > 0) {
        const lane = i % LANES;
        const u = laneU(lane, get(5), seconds);
        lanePoint(row, lane, u, get(6), at.width, at.height);
        spot.x = mix(spot.x, row.x, home);
        spot.y = mix(spot.y, row.y, home);
        side = mix(side, 1.6 + 1.2 * lag, home);
        tone = mix(tone, u, home);
        // Faded at the ends early on, so a wrap is never seen.
        alpha =
          mix(alpha, 0.85, home) * mix(1, edgeFade(u), phase(home, 0, 0.02));
      }
      place(i, spot, side, tone, alpha);
    }

    // Out of the middle of 路; it does not turn with the characters.
    const source = { ...at, x: at.x + at.half / 2 };
    const flowing =
      phase(clock - GATHER_MS, 0, 1200) * (1 - smooth(phase(scroll, 0, 0.14)));
    for (let i = 0; i < flow.length / 3 && flowing > 0; i += 1) {
      const grain = flow[i * 3 + 2] ?? 0;
      const rate = 0.08 + 0.09 * (flow[i * 3 + 1] ?? 0);
      const t = ((flow[i * 3] ?? 0) + rate * seconds) % 1;
      flowPoint(spot, t, i % FLOW_LANES, source);
      const tone = 0.45 + 0.55 * grain * grain;
      place(count + i, spot, 1.4 + grain, tone, 0.85 * flowing * flowAlpha(t));
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let group = SHADES; group < heads.length; group += 1) {
      let i = heads[group] ?? -1;
      if (i < 0) continue;
      ctx.globalAlpha = Math.floor(group / SHADES) / LEVELS;
      ctx.fillStyle = colors[group % SHADES] ?? '';
      for (; i >= 0; i = chain[i] ?? -1) {
        const side = placed[i * 3 + 2] ?? 0;
        ctx.fillRect(placed[i * 3] ?? 0, placed[i * 3 + 1] ?? 0, side, side);
      }
    }
    request();
  }

  const onPointer = ({ clientX, clientY }: PointerEvent) => {
    Object.assign(mouse, { cx: clientX, cy: clientY, on: 1 });
  };
  const onPointerEnd = () => {
    mouse.on = 0;
  };
  /** The characters face the mouse wherever it is on the page. */
  const onTurn = ({ clientX, clientY, pointerType }: PointerEvent) => {
    if (pointerType !== 'mouse') return;
    mouse.nx = (clientX / window.innerWidth) * 2 - 1;
    mouse.ny = (clientY / window.innerHeight) * 2 - 1;
  };
  const onTurnEnd = () => {
    Object.assign(mouse, { nx: 0, ny: 0 });
  };
  const sizes = new ResizeObserver(() => {
    layout();
    // Now, not next frame: a resized canvas is empty until it is drawn.
    cancelAnimationFrame(frame);
    draw(performance.now());
  });
  const sight = new IntersectionObserver(([entry]) => {
    const back = !visible;
    visible = entry?.isIntersecting ?? true;
    // Back after a jump: the scene of this place, not the way to it.
    if (back && visible) scroll = goal;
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
    for (const query of [
      '(prefers-color-scheme: dark)',
      '(forced-colors: active)',
    ]) {
      const media = window.matchMedia(query);
      media.addEventListener('change', readColors, { signal });
    }
    pin.addEventListener('pointerdown', onPointer, { passive: true, signal });
    pin.addEventListener('pointermove', onPointer, { passive: true, signal });
    pin.addEventListener('pointercancel', onPointerEnd, { signal });
    pin.addEventListener('pointerleave', onPointerEnd, { signal });
    root.addEventListener('pointermove', onTurn, { passive: true, signal });
    root.addEventListener('pointerleave', onTurnEnd, { signal });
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
