import { AI_DAILY_TURN_LIMIT } from './ai-chat-data';

export const AI_CHAT_CONFIG = Symbol('AI_CHAT_CONFIG');

export interface AiChatConfig {
  /** `AI_CHAT_ENABLED=true` turns the chat on (default off, ADR-010 §1). */
  enabled: boolean;
  /** `AI_DAILY_TURNS`: turns per learner and local day (Q390). */
  dailyTurns: number;
  /** chat-spec §4: messages per learner and minute. */
  userPerMinute: number;
  /**
   * `AI_PROJECT_DAILY_CAP`, `AI_PROJECT_PER_MINUTE_CAP` (ADR-010 §5): provider
   * calls of the whole project. Unset means the chat refuses, never "unlimited".
   */
  projectDailyCap?: number;
  projectPerMinuteCap?: number;
  /** `AI_RAG_URL`, `AI_RAG_SHARED_SECRET`: the internal call to `rag-api`. */
  ragUrl?: string;
  ragSecret?: string;
  /** One whole turn. Stays under the 2 minutes that make a reservation stale. */
  ragTimeoutMs: number;
}

const positiveInteger = (value: string | undefined): number | undefined => {
  const parsed = Number(value);
  return value !== undefined && Number.isInteger(parsed) && parsed > 0
    ? parsed
    : undefined;
};

export const readAiChatConfig = (): AiChatConfig => ({
  enabled: process.env.AI_CHAT_ENABLED === 'true',
  dailyTurns: Number(process.env.AI_DAILY_TURNS ?? AI_DAILY_TURN_LIMIT),
  userPerMinute: 3,
  projectDailyCap: positiveInteger(process.env.AI_PROJECT_DAILY_CAP),
  projectPerMinuteCap: positiveInteger(process.env.AI_PROJECT_PER_MINUTE_CAP),
  ragUrl: process.env.AI_RAG_URL || undefined,
  ragSecret: process.env.AI_RAG_SHARED_SECRET || undefined,
  ragTimeoutMs: 60_000,
});

/** Read once when the module is built, like `PLACEMENT_ENABLED`. */
export const aiChatConfigProvider = {
  provide: AI_CHAT_CONFIG,
  useFactory: readAiChatConfig,
};
