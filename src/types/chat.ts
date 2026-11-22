export type GeminiErrorKind =
  | 'invalid_key'
  | 'permission'
  | 'region'
  | 'not_found'
  | 'quota'
  | 'overloaded'
  | 'timeout'
  | 'network'
  | 'server'
  | 'blocked'
  | 'empty'
  | 'all_models_failed';

export type Role = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  timestamp: number;
  model?: string;
  latencyMs?: number;
  tokensEstimated?: number;
  images?: string[];
  personaId?: string;
  error?: boolean;
  errorKind?: GeminiErrorKind;
  interruptedReason?: string;
  isStreaming?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  model: string;
  // Legacy optional field preserved for stored session compatibility.
  personaId?: string;
  systemPrompt?: string;
  isPinned?: boolean;
}

export type GeminiModelTier = 'frontier' | 'pro' | 'hydrogen' | 'flash' | 'flash-lite' | 'unknown';

export interface GeminiModelInfo {
  id: string;
  name: string;
  description: string;
  badge: string;
  tier?: GeminiModelTier;
  maxTokens: number;
  maxOutputTokens?: number;
  supportsStreaming?: boolean;
  routedToModelId?: string;
  routingNotice?: string;
  recommendedFor: string;
  unverified?: boolean;
}

export interface ModelSyncError {
  kind: 'offline' | 'auth' | 'error';
  message: string;
}

export interface MemoryItem {
  id: string;
  text: string;
  createdAt: number;
}

export interface AppSettings {
  apiKey: string;
  rememberApiKey?: boolean;
  selectedModel: string;
  manualModelPin?: boolean;
  temperature: number;
  customSystemPrompt: string;
  selectedPersonaId?: string;
  streamResponse: boolean;
  memoryEnabled?: boolean;
  memoryItems?: MemoryItem[];
  userCustomInstructions?: string;
  theme?: 'light' | 'dark';
}
