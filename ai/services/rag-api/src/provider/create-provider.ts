import type { AppConfig } from '../config/env';
import type { ChatProvider } from './chat-provider';
import { FakeProvider } from './fake.provider';
import { GeminiProvider } from './gemini.provider';

export function createProvider(config: AppConfig): ChatProvider {
  if (config.provider === 'fake')
    return new FakeProvider({ turnsFile: config.fakeScriptFile });
  const { geminiApiKey, chatModel, embeddingModel } = config;
  // loadConfig guarantees these; never fall back to the fake silently.
  if (!geminiApiKey || !chatModel || !embeddingModel)
    throw new Error('Gemini provider is not configured');
  return new GeminiProvider({
    apiKey: geminiApiKey,
    fallbackApiKeys: config.geminiApiKeyFallbacks,
    chatModel,
    fallbackModel: config.fallbackModel,
    thinkingLevel: config.chatThinkingLevel,
    videoModel: config.videoModel,
    videoResolution: config.videoResolution,
    embeddingModel,
    embeddingDimensions: config.embeddingDimensions,
  });
}
