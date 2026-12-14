import { NextRequest } from 'next/server';

import { handleCourseUpdate } from '@/features/courses/course-route-handler';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ courseId: string }> },
) {
  return handleCourseUpdate(request, (await params).courseId);
}
