import { ChatMessage, GeminiModelInfo } from '../../types/chat';
import { parseModelVersion } from './modelCatalog';
import { resolveModelProfile } from './modelProfiles';
import { GeminiPart, GeminiRequestBody, GeminiRequestContent } from './types';

const DATA_URL_REGEX = /^data:([^;]+);base64,(.+)$/;

export function buildGeminiContents(messages: ChatMessage[]): GeminiRequestContent[] {
  const contents: GeminiRequestContent[] = [];

  for (const msg of messages) {
    if (msg.error) continue;

    const parts: GeminiPart[] = [];
    if (msg.images && msg.images.length > 0) {
      for (const imgUrl of msg.images) {
        const match = DATA_URL_REGEX.exec(imgUrl);
        if (match) {
          parts.push({
            inlineData: { mimeType: match[1], data: match[2] },
          });
        }
      }
    }

    if (msg.content && msg.content.trim()) {
      parts.push({ text: msg.content });
    }

    if (parts.length > 0) {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }
  }

  return contents;
}

export function buildChatRequestBody(
  activeModel: string,
  activeInfo: GeminiModelInfo | undefined,
  contents: GeminiRequestContent[],
  fullSystemText: string,
  temperature: number,
  includeThinkingConfig: boolean
): GeminiRequestBody {
  const profile = resolveModelProfile(
    activeModel,
    parseModelVersion(activeModel),
    activeInfo?.maxOutputTokens
  );

  return {
    contents,
    generationConfig: {
      maxOutputTokens: profile.defaultMaxOutputTokens,
      ...(profile.supportsTemperature ? { temperature } : {}),
      ...(profile.supportsThinkingLevel && profile.chatThinkingLevel && includeThinkingConfig
        ? { thinkingConfig: { thinkingLevel: profile.chatThinkingLevel } }
        : {}),
    },
    systemInstruction: {
      parts: [{ text: fullSystemText }],
    },
  };
}
