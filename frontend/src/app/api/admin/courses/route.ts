import { NextRequest } from 'next/server';

import { handleCourseCreate } from '@/features/courses/course-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleCourseCreate(request);
}
