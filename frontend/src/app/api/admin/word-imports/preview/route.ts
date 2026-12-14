import { NextRequest } from 'next/server';

import { handleWordImportPreview } from '@/features/exercise-import/exercise-import-route-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return handleWordImportPreview(request);
}
