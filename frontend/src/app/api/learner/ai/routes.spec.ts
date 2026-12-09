import { autoImplementMethods } from 'next/dist/server/route-modules/app-route/helpers/auto-implement-methods';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parseServerEnv } from '@/lib/config/env-schema';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import * as conversations from './conversations/route';
import * as conversation from './conversations/[id]/route';
import * as feedback from './messages/[id]/feedback/route';
import * as settings from './settings/route';

const env = parseServerEnv();
const meta = { requestId: 'r', timestamp: 't' };
type Handler = (request: NextRequest, context: never) => Promise<Response>;
type Route = Record<string, unknown>;

function request(method: string, path: string, body?: unknown) {
  return new NextRequest(new URL(path, env.APP_ORIGIN), {
    method,
    headers: {
      origin: env.APP_ORIGIN,
      cookie: `${env.LEARNER_SESSION_COOKIE_NAME}=tok`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

// Next answers 405 for a method the route file does not export
// (next/dist/docs/01-app/01-getting-started/15-route-handlers.md, "Supported
// HTTP Methods"); autoImplementMethods is the helper the router uses for it.
const cases: [string, Route, string, string, unknown, string, unknown][] = [
  [
    'conversations',
    conversations,
    'DELETE',
    '/api/learner/ai/conversations',
    undefined,
    '/api/v1/ai/conversations',
    null,
  ],
  [
    'conversations/[id]',
    conversation,
    'DELETE',
    '/api/learner/ai/conversations/7',
    undefined,
    '/api/v1/ai/conversations/7',
    null,
  ],
  [
    'messages/[id]/feedback',
    feedback,
    'POST',
    '/api/learner/ai/messages/7/feedback',
    { rating: 'helpful' },
    '/api/v1/ai/messages/7/feedback',
    { messageId: 7, rating: 'helpful', reason: null, note: null },
  ],
  [
    'settings',
    settings,
    'PUT',
    '/api/learner/ai/settings',
    { tutorEnabled: true },
    '/api/v1/ai/settings',
    { tutorEnabled: true },
  ],
];
const EXPORTED: Record<string, string[]> = {
  conversations: ['DELETE', 'GET'],
  'conversations/[id]': ['DELETE'],
  'messages/[id]/feedback': ['POST'],
  settings: ['PUT'],
};

beforeEach(() => backendRequest.mockReset());

describe('learner AI write route files (M7.4d2 B1)', () => {
  it.each(cases)(
    '%s exports only its methods; the others answer 405',
    async (name, route) => {
      const verbs = Object.keys(route).filter((key) => /^[A-Z]+$/.test(key));
      expect(verbs.sort()).toEqual(EXPORTED[name]);
      const methods = autoImplementMethods(
        route as Parameters<typeof autoImplementMethods>[0],
      );
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter(
        (m) => !verbs.includes(m),
      )) {
        const answer = await (
          methods[method as keyof typeof methods] as Handler
        )(request(method, '/x'), {} as never);
        expect(answer.status).toBe(405);
      }
    },
  );

  it.each(cases)(
    '%s wires the handler to the backend path',
    async (_name, route, method, path, body, backendPath, data) => {
      backendRequest.mockResolvedValue({ success: true, data, meta });
      const context = { params: Promise.resolve({ id: '7' }) };
      const response = await (
        route[method] as (
          r: NextRequest,
          c: typeof context,
        ) => Promise<Response>
      )(request(method, path, body), context);
      expect(backendRequest).toHaveBeenCalledWith(backendPath, {
        token: 'tok',
        method,
        ...(body === undefined ? {} : { body }),
      });
      expect(await response.json()).toEqual({ success: true, data });
    },
  );
});
