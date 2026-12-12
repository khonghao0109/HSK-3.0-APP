import type { NextRequest } from 'next/server';

import { mistakesDependencies } from '@/features/learner-mistakes/mistakes-dependencies';
import { handleMistakesSummary } from '@/features/learner-mistakes/mistakes-route-handler';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return handleMistakesSummary(request, mistakesDependencies());
}
