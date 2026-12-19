/**
 * Q545: the screens where the learner works on something keep the system
 * cursor: the `.w-focus` frame (players, review sessions, every exam screen
 * from its intro on) and a video, whose embedded player takes the mouse away.
 * By route, so a lesson's vocabulary and grammar pages are out in both of
 * their layouts.
 */
const FOCUS_ROUTES = [
  /^\/learn\/lessons\/[^/]+\/./u,
  /^\/learn\/review\/(mistakes\/)?session$/u,
  /^\/learn\/exam\/(?!history$)./u,
  /^\/learn\/videos\/./u,
];

export function cursorOnRoute(pathname: string): boolean {
  return !FOCUS_ROUTES.some((route) => route.test(pathname));
}
