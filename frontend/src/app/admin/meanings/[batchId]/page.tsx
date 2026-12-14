import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { loadSessionAdminId } from '@/features/content/content-service';
import { parseRouteId } from '@/features/content/content-values';
import { MeaningBatchDetailView } from '@/features/meanings/meaning-batch-detail';
import { loadMeaningBatch } from '@/features/meanings/meanings-service';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../admin-meanings.css';

export const metadata: Metadata = { title: 'Chi tiết lô nghĩa' };

export default async function MeaningBatchPage({
  params,
}: {
  params: Promise<{ batchId: string }>;
}) {
  const id = parseRouteId((await params).batchId);
  if (id === null) notFound();
  let detail;
  let sessionAdminId;
  try {
    [detail, sessionAdminId] = await Promise.all([
      loadMeaningBatch(id),
      loadSessionAdminId(),
    ]);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // Layouts do not re-render on client navigation, so the admin layout's
    // role check can be stale; the backend's per-request 403 is authoritative.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    if (error instanceof BackendRequestError && error.status === 404)
      notFound();
    throw error;
  }
  return (
    <MeaningBatchDetailView detail={detail} sessionAdminId={sessionAdminId} />
  );
}
