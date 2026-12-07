import { readAiChatConfig } from './ai-chat-config';
import { AI_STALE_TURN_MS } from './ai-turn-ledger';

describe('readAiChatConfig (chat-spec §4)', () => {
  it('allows three messages a minute per learner', () => {
    expect(readAiChatConfig().userPerMinute).toBe(3);
  });

  it('gives up on rag-api before a reservation counts as stale', () => {
    expect(AI_STALE_TURN_MS).toBe(120_000);
    expect(readAiChatConfig().ragTimeoutMs).toBe(60_000);
    expect(readAiChatConfig().ragTimeoutMs).toBeLessThan(AI_STALE_TURN_MS);
  });
});
