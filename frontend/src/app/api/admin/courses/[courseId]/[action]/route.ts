import { NextRequest } from 'next/server';

import { handleCourseAction } from '@/features/courses/course-route-handler';

export const dynamic = 'force-dynamic';

/** publish | archive; action khác → 400 trong handler. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ courseId: string; action: string }> },
) {
  const { courseId, action } = await params;
  return handleCourseAction(request, courseId, action);
}
