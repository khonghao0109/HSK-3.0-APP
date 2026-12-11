import type { NextRequest } from 'next/server';

import { oauthDependencies } from '@/features/auth/oauth-dependencies';
import { handleOAuthCallback } from '@/features/auth/oauth-route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: RouteContext<'/api/auth/oauth/[provider]/callback'>,
) {
  const { provider } = await context.params;
  return handleOAuthCallback(request, provider, oauthDependencies());
}
