import 'server-only';

import { cookies } from 'next/headers';

import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';
import { serverEnv } from '@/lib/config/server-env';

import {
  backendVideoDetailSchema,
  backendVideoListSchema,
  type VideoDetail,
  type VideoListResponse,
} from './video-contract';

async function sessionToken(): Promise<string> {
  const token = (await cookies()).get(serverEnv.SESSION_COOKIE_NAME)?.value;
  if (!token) {
    throw new BackendRequestError({
      status: 401,
      kind: 'session_expired',
      message: 'Your session has expired.',
      retryable: false,
    });
  }
  return token;
}

export async function loadVideos(
  params: URLSearchParams,
): Promise<VideoListResponse> {
  const token = await sessionToken();
  return backendVideoListSchema.parse(
    await backend.request(`/api/v1/admin/cms/videos?${params.toString()}`, {
      token,
    }),
  );
}

export async function loadVideo(videoId: number): Promise<VideoDetail> {
  const token = await sessionToken();
  return backendVideoDetailSchema.parse(
    await backend.request(`/api/v1/admin/cms/videos/${videoId}`, { token }),
  ).data;
}
