export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
  image?: string; // Optional base64 snapshot
}

export interface EscalationConfig {
  allowEscalation?: boolean;
  anthropicApiKey?: string;
  openaiApiKey?: string;
}

export interface SteveChatOptions {
  messages: ChatMessage[];
  systemOverride?: string;
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
  image?: string;
  geminiKey?: string;
  claudeKey?: string;
  openaiKey?: string;
  deepseekKey?: string;
  escalationConfig?: EscalationConfig;
  language?: string;
  sessionId?: string;
  activeProjectId?: string;
  brain2DirectResponse?: string;
}

export interface ChatResponse {
  reply: string;
  latencyMs: number;
  model: string;
  toolExecutions?: any[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}
