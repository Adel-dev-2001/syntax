import { GeminiModelInfo } from '../../types/chat';

export interface GoogleModel {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export interface GoogleModelListResponse {
  models?: GoogleModel[];
  nextPageToken?: string;
}

export interface GeminiPart {
  text?: string;
  thought?: boolean;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GeminiCandidate {
  content?: {
    role?: string;
    parts?: GeminiPart[];
  };
  finishReason?: string;
}

export interface UsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

export interface GoogleErrorPayload {
  code?: number;
  message?: string;
  status?: string;
  details?: unknown;
}

export interface GenerateContentResponse {
  candidates?: GeminiCandidate[];
  usageMetadata?: UsageMetadata;
  error?: GoogleErrorPayload;
}

export type GenerateContentChunk = GenerateContentResponse;

export interface GeminiRequestContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export interface GeminiRequestBody {
  contents: GeminiRequestContent[];
  generationConfig: {
    temperature?: number;
    maxOutputTokens: number;
    thinkingConfig?: {
      thinkingLevel?: string;
    };
  };
  systemInstruction?: {
    parts: Array<{ text: string }>;
  };
}

export interface ParsedModelVersion {
  major: number;
  minor: number;
  patch: number;
}

export type ProbeStatus =
  'ok' | 'rate_limited' | 'overloaded' | 'timed_out' | 'zero_quota' | 'dead' | 'unknown';

export interface LiveModelSyncResult {
  hasChanges: boolean;
  updatedModels: GeminiModelInfo[];
  newModelsDetected: GeminiModelInfo[];
  deletedModelsDetected: GeminiModelInfo[];
  fallbackModelNeeded?: GeminiModelInfo;
  unverified?: boolean;
}

export interface GeminiChatResponse {
  text: string;
  modelUsed: string;
  latencyMs: number;
  estimatedTokens: number;
  switchedFrom?: string;
  switchedReason?: 'quota' | 'overloaded' | 'timeout' | 'deprecated' | 'recovered';
  switchDetail?: string;
  isAllQuotaExhausted?: boolean;
  isSafetyBlocked?: boolean;
  usedLocalOnboarding?: boolean;
}

export interface GeminiConnectionResult {
  success: boolean;
  unverified?: boolean;
  message: string;
  models?: GeminiModelInfo[];
}
