import 'server-only';

import { cache } from 'react';

import { backend } from '@/lib/api/server-backend';

import {
  backendLearningHomeSchema,
  type LearningHome,
} from './learning-home-contract';

/** `cache`: the sidebar and the page share one read per render (Q545). */
export const getLearningHome = cache(
  async (token: string): Promise<LearningHome> => {
    const response = await backend.request('/api/v1/learning/home', { token });
    return backendLearningHomeSchema.parse(response).data;
  },
);
