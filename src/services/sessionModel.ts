import { ChatSession } from '../types/chat';

export function resolveSessionModelDisplay(session: ChatSession): string {
  const validAssistantModels = (session.messages || [])
    .filter((msg) => !msg.error && msg.role === 'assistant' && msg.model)
    .map((msg) => msg.model as string);

  if (validAssistantModels.length > 0) {
    const latestModel = validAssistantModels[validAssistantModels.length - 1];
    if (latestModel === 'Local onboarding') {
      return 'Local onboarding (No model was called)';
    }
    return latestModel;
  }

  if (session.model === 'Local onboarding') {
    return 'Local onboarding (No model was called)';
  }
  return session.model || 'Unknown';
}
