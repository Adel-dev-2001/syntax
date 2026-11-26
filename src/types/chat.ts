export type GeminiErrorKind =
  | 'invalid_key'
  | 'region'
  | 'quota'
  | 'network'
  | 'server'
  | 'blocked'
  | 'empty'
  | 'all_models_failed';

export type Role = 'user' | 'assistant' | 'system';

export type ModelSwitchReason = 'quota' | 'overload' | 'deprecated' | 'recovered';

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  timestamp: number;
  model?: string;
  switchedFrom?: string;
  switchedReason?: ModelSwitchReason;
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

export interface GeminiModelInfo {
  id: string;
  name: string;
  description: string;
  badge: string;
  maxTokens: number;
  recommendedFor: string;
  unverified?: boolean;
  probed?: boolean;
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
  /** Empty or undefined selects Auto (Recommended); a model ID tries that model first. */
  preferredModelId?: string;
  temperature: number;
  customSystemPrompt: string;
  selectedPersonaId?: string;
  streamResponse: boolean;
  memoryEnabled?: boolean;
  memoryItems?: MemoryItem[];
  userCustomInstructions?: string;
  theme?: 'light' | 'dark';
}
