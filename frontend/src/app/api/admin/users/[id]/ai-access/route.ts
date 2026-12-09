import { NextRequest } from 'next/server';

import {
  handleAdminUserAiAccessRead,
  handleAdminUserAiAccessWrite,
} from '@/features/admin-users/admin-users-route-handler';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  return handleAdminUserAiAccessRead(request, (await params).id);
}

export async function PUT(request: NextRequest, { params }: Context) {
  return handleAdminUserAiAccessWrite(request, (await params).id);
}
