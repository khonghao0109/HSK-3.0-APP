import 'server-only';

import { sessionToken } from '@/features/content/content-service';
import { backend } from '@/lib/api/server-backend';

import {
  meaningBatchDetailSchema,
  meaningBatchListSchema,
} from './meanings-contract';
import {
  serializeMeaningBatchQuery,
  type MeaningBatchDetail,
  type MeaningBatchQuery,
} from './meanings-values';

/** GET danh sách lô nghĩa (A.8g), 20 lô một trang, mới nhất trước. */
export async function loadMeaningBatches(query: MeaningBatchQuery) {
  const token = await sessionToken();
  return meaningBatchListSchema.parse(
    await backend.request(
      `/api/v1/admin/cms/meaning-batches?${serializeMeaningBatchQuery(query).toString()}`,
      { token },
    ),
  );
}

export async function loadMeaningBatch(
  id: number,
): Promise<MeaningBatchDetail> {
  const token = await sessionToken();
  return meaningBatchDetailSchema.parse(
    await backend.request(`/api/v1/admin/cms/meaning-batches/${id}`, {
      token,
    }),
  ).data;
}
