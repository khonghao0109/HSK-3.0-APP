import { decideWebViewNavigation, isPlayerMessage, isPlayerPage, type NavigationDecision } from '../video/webview-navigation';

const ID = 'dQw4w9WgXcQ';
const WATCH = { openExternal: `https://www.youtube.com/watch?v=${ID}` };
const BASE = 'https://vn.hanlo.app';
/** `tapped`: the learner touched the player just before (the screen's own touch record). */
const untouched = { baseUrl: BASE, tapped: false };
const touched = { baseUrl: BASE, tapped: true };

type Row = [string, { url: string; isTopFrame?: boolean; navigationType?: string }, typeof untouched, NavigationDecision];

/** TL's rules (M3.8b C4): allow the own page and the nocookie embed frame, open rebuilt YouTube links, block the rest. */
const ROWS: Row[] = [
  ['blank frame (iOS)', { url: 'about:blank', isTopFrame: false }, untouched, 'allow'],
  ['blank as the whole page', { url: 'about:blank', isTopFrame: true }, untouched, 'block'],
  // Android, react-native-webview 14.0.1: the blocking call sends no isTopFrame and no navigationType; its fallback
  // (remote JS debugging) sends isTopFrame: true and navigationType 'other' for every navigation (frames included).
  ['blank on Android (no isTopFrame)', { url: 'about:blank' }, untouched, 'block'],
  ['blank on Android fallback (isTopFrame true)', { url: 'about:blank', isTopFrame: true, navigationType: 'other' }, untouched, 'block'],
  ['own baseUrl page', { url: `${BASE}/`, isTopFrame: true }, untouched, 'allow'],
  ['nocookie embed in a frame (iOS)', { url: `https://www.youtube-nocookie.com/embed/${ID}?enablejsapi=1`, isTopFrame: false }, untouched, 'allow'],
  ['nocookie embed on Android (no isTopFrame)', { url: `https://www.youtube-nocookie.com/embed/${ID}` }, untouched, 'allow'],
  ['nocookie embed on Android fallback (isTopFrame true)', { url: `https://www.youtube-nocookie.com/embed/${ID}`, isTopFrame: true, navigationType: 'other' }, untouched, 'block'],
  ['nocookie embed as the whole page', { url: `https://www.youtube-nocookie.com/embed/${ID}`, isTopFrame: true }, untouched, 'block'],
  ['nocookie, not an embed path', { url: 'https://www.youtube-nocookie.com/watch?v=x', isTopFrame: false }, untouched, 'block'],
  ['look-alike host', { url: `https://www.youtube-nocookie.com.evil.com/embed/${ID}`, isTopFrame: false }, untouched, 'block'],
  ['userinfo trick', { url: `https://www.youtube-nocookie.com@evil.com/embed/${ID}`, isTopFrame: false }, untouched, 'block'],
  ['http embed', { url: `http://www.youtube-nocookie.com/embed/${ID}`, isTopFrame: false }, untouched, 'block'],
  ['ad frame of another host', { url: 'https://googleads.g.doubleclick.net/pagead/x', isTopFrame: false }, untouched, 'block'],
  ['YouTube logo tap (watch)', { url: `https://www.youtube.com/watch?v=${ID}&feature=emb_logo`, isTopFrame: true, navigationType: 'click' }, untouched, WATCH],
  ['youtu.be tap', { url: `https://youtu.be/${ID}?t=12`, isTopFrame: true, navigationType: 'click' }, untouched, WATCH],
  ['m.youtube.com tap', { url: `https://m.youtube.com/watch?v=${ID}`, isTopFrame: true, navigationType: 'click' }, untouched, WATCH],
  // Measured on the iOS Simulator (M3.8b C4): the player opens its logo link by script, so iOS says `other`.
  ['YouTube logo tap as iOS reports it (other, just touched)', { url: `https://www.youtube.com/watch?v=${ID}`, isTopFrame: true, navigationType: 'other' }, touched, WATCH],
  ['youtube.com tap on Android (no isTopFrame, no navigationType)', { url: `https://youtube.com/watch?v=${ID}` }, touched, WATCH],
  ['YouTube watch tap on Android fallback (isTopFrame true, other)', { url: `https://www.youtube.com/watch?v=${ID}`, isTopFrame: true, navigationType: 'other' }, touched, WATCH],
  ['YouTube link by script or redirect, no touch (iOS)', { url: `https://www.youtube.com/watch?v=${ID}`, isTopFrame: true, navigationType: 'other' }, untouched, 'block'],
  ['YouTube link by script or redirect, no touch (Android)', { url: `https://youtube.com/watch?v=${ID}` }, untouched, 'block'],
  ['just touched, but a look-alike YouTube host', { url: `https://www.youtube.com.evil.example/watch?v=${ID}`, isTopFrame: true, navigationType: 'other' }, touched, 'block'],
  ['YouTube link with a bad id', { url: 'https://www.youtube.com/watch?v=bad"id', isTopFrame: true, navigationType: 'click' }, untouched, 'block'],
  ['YouTube link inside a frame', { url: `https://www.youtube.com/watch?v=${ID}`, isTopFrame: false, navigationType: 'click' }, untouched, 'block'],
  ['intent scheme', { url: 'intent://youtube.com/#Intent;end', isTopFrame: true }, untouched, 'block'],
  ['javascript scheme', { url: 'javascript:alert(1)', isTopFrame: true, navigationType: 'click' }, untouched, 'block'],
  ['data scheme', { url: 'data:text/html,hi', isTopFrame: true }, untouched, 'block'],
  ['file scheme', { url: 'file:///etc/hosts', isTopFrame: true }, untouched, 'block'],
  ['itms-apps scheme', { url: 'itms-apps://apps.apple.com/app/id1', isTopFrame: true, navigationType: 'click' }, untouched, 'block'],
  ['another path of the own origin', { url: `${BASE}/other`, isTopFrame: true }, untouched, 'block'],
  ['look-alike of the own origin', { url: `${BASE}.evil.example/`, isTopFrame: true }, untouched, 'block'],
  ['not a URL', { url: 'not a url', isTopFrame: true }, untouched, 'block'],
];

describe('decideWebViewNavigation', () => {
  it.each(ROWS)('%s', (_name, request, options, expected) => {
    expect(decideWebViewNavigation(request, options)).toEqual(expected);
  });
});

/** Messages (H2) and main-frame loads (H3) count only from the player page. */
describe('isPlayerPage', () => {
  it.each([
    ['the app origin', `${BASE}/`, true],
    ['the app origin, no slash', BASE, true],
    ['the blank page', 'about:blank', true],
    ['another host', 'https://evil.example/', false],
    ['a look-alike of the app origin', `${BASE}.evil.example/`, false],
    ['a subdomain of the app origin', 'https://x.vn.hanlo.app/', false],
    ['the embed frame', `https://www.youtube-nocookie.com/embed/${ID}`, false],
    ['YouTube', `https://www.youtube.com/watch?v=${ID}`, false],
    ['not a URL', 'not a url', false],
    ['an empty URL', '', false],
  ])('%s', (_name, url, expected) => {
    expect(isPlayerPage(url, BASE)).toBe(expected);
  });
});

/** H2: who may post to the app. On iOS any frame can post and an about:blank frame says about:blank. */
describe('isPlayerMessage', () => {
  it.each([
    ['ios', `${BASE}/`, true],
    ['android', `${BASE}/`, true],
    ['ios', 'about:blank', false],
    ['android', 'about:blank', true],
    ['ios', `https://www.youtube-nocookie.com/embed/${ID}`, false],
    ['android', 'https://evil.example/', false],
  ] as const)('%s at %s', (os, url, expected) => {
    expect(isPlayerMessage(url, BASE, os)).toBe(expected);
  });
});
