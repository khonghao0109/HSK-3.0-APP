import type { NextRequest } from 'next/server';

import { oauthDependencies } from '@/features/auth/oauth-dependencies';
import { handleOAuthStart } from '@/features/auth/oauth-route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: RouteContext<'/api/auth/oauth/[provider]/start'>,
) {
  const { provider } = await context.params;
  return handleOAuthStart(request, provider, oauthDependencies());
}
