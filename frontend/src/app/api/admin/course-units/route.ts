import { NextRequest } from 'next/server';

import { handleUnitCreate } from '@/features/courses/course-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleUnitCreate(request);
}
