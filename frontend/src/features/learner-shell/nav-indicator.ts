import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Q545: one highlight per navigation that slides to the current item. Its box
 * goes to CSS as `--ix/--iy/--iw/--ih` (CSSOM, the learner CSP blocks inline
 * styles). `data-ind` says it is placed: `still` after a resize, `slide` after
 * a page change. Without it the current item paints its own background, so the
 * page is complete before hydration.
 */
export function placeIndicator(nav: HTMLElement, how: 'still' | 'slide') {
  const item = nav.querySelector<HTMLElement>('[aria-current="page"]');
  // Width 0: the frame is hidden (the other breakpoint, a player screen).
  if (!item?.offsetWidth) {
    delete nav.dataset.ind;
    return;
  }
  // The first placement never slides in from the corner.
  nav.dataset.ind = nav.dataset.ind ? how : 'still';
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = item;
  nav.style.setProperty('--ix', `${offsetLeft}px`);
  nav.style.setProperty('--iy', `${offsetTop}px`);
  nav.style.setProperty('--iw', `${offsetWidth}px`);
  nav.style.setProperty('--ih', `${offsetHeight}px`);
}

/** `current`: changes whenever another item may have become the current one. */
export function useNavIndicator<T extends HTMLElement>(
  current: string,
): RefObject<T | null> {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    if (ref.current) placeIndicator(ref.current, 'slide');
  }, [current]);

  useLayoutEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const observer = new ResizeObserver(() => placeIndicator(nav, 'still'));
    observer.observe(nav);
    // The sidebar card has a fixed height: larger text only resizes its blocks.
    for (const block of nav.children) observer.observe(block);
    return () => observer.disconnect();
  }, []);

  return ref;
}
