import { ChatMessage } from '../../types/chat';
import { parseModelVersion } from './modelCatalog';
import { GeminiPart, GeminiRequestBody, GeminiRequestContent } from './types';

const DATA_URL_REGEX = /^data:([^;]+);base64,(.+)$/;

export function buildGeminiContents(messages: ChatMessage[]): GeminiRequestContent[] {
  const contents: GeminiRequestContent[] = [];
  for (const msg of messages) {
    if (msg.error) continue;
    const parts: GeminiPart[] = [];
    for (const imgUrl of msg.images || []) {
      const match = DATA_URL_REGEX.exec(imgUrl);
      if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
    }
    if (msg.content?.trim()) parts.push({ text: msg.content });
    if (parts.length > 0) {
      contents.push({ role: msg.role === 'assistant' ? 'model' : 'user', parts });
    }
  }
  return contents;
}

export function buildChatRequestBody(
  activeModel: string,
  contents: GeminiRequestContent[],
  fullSystemText: string,
  temperature: number,
  includeThinkingConfig: boolean,
  pinnedModel: boolean
): GeminiRequestBody {
  const parsedVersion = parseModelVersion(activeModel);
  const isGen4OrNewer = parsedVersion !== null && parsedVersion.major >= 4;
  const isGen3OrNewer = parsedVersion !== null && parsedVersion.major >= 3;
  const gen4ThinkingLevel = pinnedModel ? 'medium' : 'low';

  return {
    contents,
    generationConfig: {
      ...(isGen3OrNewer ? {} : { maxOutputTokens: 8192 }),
      ...(isGen4OrNewer ? {} : { temperature }),
      ...(isGen4OrNewer && includeThinkingConfig
        ? { thinkingConfig: { thinkingLevel: gen4ThinkingLevel } }
        : {}),
    },
    systemInstruction: { parts: [{ text: fullSystemText }] },
  };
}
