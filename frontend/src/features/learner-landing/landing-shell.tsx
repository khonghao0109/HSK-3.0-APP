'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';

import { Icon } from '@/components/ui/icon';

import {
  readLandingTheme,
  saveLandingTheme,
  type LandingTheme,
} from './landing-theme';

type LandingState = {
  dark: boolean;
  toggleTheme: () => void;
  /** False on the server, when paused and with `prefers-reduced-motion`. */
  motion: boolean;
};

const LandingContext = createContext<LandingState>({
  dark: false,
  toggleTheme: () => undefined,
  motion: false,
});

export const useLanding = () => useContext(LandingContext);

function useMedia(query: string, onServer: boolean): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => onServer,
  );
}

const never = () => () => undefined;

type PauseState = 'paused' | 'resumed' | undefined;
/** Kept for the document: Back must find the page as tall as it was left. */
let remembered: PauseState;

/**
 * Root of `/`: holds the theme (`data-theme`, absent = follow the system) and
 * the pause state (`data-motion`), and loads the effects after hydration. The
 * page is complete without them.
 */
export function LandingShell({
  className,
  initialTheme,
  children,
}: {
  /** Added to `lp2` by a page that shares this root (sign-in, Q546). */
  className?: string;
  initialTheme: LandingTheme | null;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<LandingTheme | null>(null);
  // The cookie beats `initialTheme` when the router restores a cached page.
  const stored = useSyncExternalStore(
    never,
    readLandingTheme,
    () => initialTheme,
  );
  const theme = chosen ?? stored;
  const systemDark = useMedia('(prefers-color-scheme: dark)', false);
  const dark = theme ? theme === 'dark' : systemDark;

  const [state, setState] = useState(remembered);
  const paused = state === 'paused';
  const reduced = useMedia('(prefers-reduced-motion: reduce)', true);
  const motion = !reduced && !paused;

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const onScroll = () =>
      element.toggleAttribute('data-scrolled', window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const element = root.current;
    if (!element || !motion) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import('./landing-motion')
      .then(({ startLandingMotion }) => {
        if (!cancelled) stop = startLandingMotion(element);
      })
      // Chunk not loaded: the static page, without the pinned hero.
      .catch(() => setState('paused'));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [motion]);

  const toggleTheme = () => {
    const next = dark ? 'light' : 'dark';
    saveLandingTheme(next);
    setChosen(next);
  };

  /** The pinned hero is one screen taller, so what follows it would jump. */
  const togglePause = () => {
    const next = root.current?.querySelector('#levels');
    const top = () => next?.getBoundingClientRect().top ?? 0;
    const before = top();
    remembered = paused ? 'resumed' : 'paused';
    flushSync(() => setState(remembered));
    const shift = top() - before;
    // Still in the hero: back to its start, not to the end of its scroll.
    const inHero = shift > 0 && window.scrollY < before;
    window.scrollBy(0, inHero ? -window.scrollY : shift);
  };

  return (
    <LandingContext value={{ dark, toggleTheme, motion }}>
      <div
        ref={root}
        className={className ? `lp2 ${className}` : 'lp2'}
        data-theme={theme ?? undefined}
        data-motion={state}
      >
        {children}
        <button
          type="button"
          className="lp2-round lp2-pause"
          aria-label="Tạm dừng chuyển động"
          aria-pressed={paused}
          onClick={togglePause}
        >
          <Icon name={paused ? 'play' : 'pause'} />
        </button>
      </div>
    </LandingContext>
  );
}

export function LandingThemeButton() {
  const { dark, toggleTheme } = useLanding();
  return (
    <button
      type="button"
      className="lp2-round"
      aria-label="Chế độ tối"
      aria-pressed={dark}
      onClick={toggleTheme}
    >
      <span className="lp2-theme" aria-hidden="true" />
    </button>
  );
}
