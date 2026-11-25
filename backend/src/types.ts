export interface AttachmentItem {
  name: string;
  kind: "image" | "video" | "file" | "folder";
  mimeType?: string;
  size?: number;
  content?: string; // Extracted text/code content for files & folders
  dataUrl?: string; // Base64 image data URL or video poster frame
  frames?: string[]; // Keyframes extracted from uploaded videos
  relativePath?: string; // Folder-relative path when uploading a directory
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
  image?: string; // Optional base64 snapshot
  images?: string[]; // Multiple screenshots / video keyframes
  attachments?: AttachmentItem[];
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
  images?: string[];
  attachments?: AttachmentItem[];
  geminiKey?: string;
  claudeKey?: string;
  openaiKey?: string;
  deepseekKey?: string;
  escalationConfig?: EscalationConfig;
  language?: string;
  sessionId?: string;
  activeProjectId?: string;
  brain2DirectResponse?: string;
  timeoutMs?: number;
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
