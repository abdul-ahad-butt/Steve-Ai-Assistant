/**
 * Steve Platform API Client
 * Manages authenticated requests and SSE token streaming to Cloudflare Worker Edge Backend.
 */

import { getActiveApiKeys, saveApiKeys } from "./storage";

export interface User {
  username: string;
  role: string;
  iat?: number;
  exp?: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
  image?: string; // Optional base64 snapshot
}

export interface ToolActivityItem {
  id: string;
  tool: string;
  args?: Record<string, unknown>;
  result?: unknown;
  status: "calling" | "completed" | "error";
  timestamp: string;
  step?: number;
}

export interface EscalationConfig {
  allowEscalation?: boolean;
  anthropicApiKey?: string;
  openaiApiKey?: string;
}

export type StreamEvent =
  | { type: "thought"; content: string; step?: number }
  | { type: "tool_call"; tool: string; args: Record<string, unknown>; step?: number }
  | { type: "tool_result"; tool: string; result: unknown; success?: boolean; step?: number }
  | { type: "critique"; score: number; feedback: string; rubric: Record<string, number> }
  | { type: "token"; content: string }
  | { type: "recalled_context"; lessons?: any[]; memories?: any[]; domains?: string[] }
  | { type: "done"; status?: string; classification?: string }
  | { type: "error"; message: string };

export type SteveEmotion = "happy" | "focused" | "empathetic" | "excited" | "vigilant" | "calm";

export interface ChatResponse {
  reply: string;
  emotion?: SteveEmotion;
  recalledLessons?: LessonItem[] | number;
  lessonCount?: number;
  recalledMemories?: number;
  latencyMs: number;
  model: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  memories?: Array<{ id: string; category: string; fact: string }>;
  domains?: string[];
}

export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
  engineGateway: string;
  model: string;
  d1_connected?: boolean;
  kv_connected?: boolean;
  timestamp: string;
}

export interface EngineHealthResponse {
  status: "online" | "offline";
  connected: boolean;
  online?: boolean;
  engineUrl: string;
  latencyMs?: number;
  model?: string;
  details?: any;
  error?: string;
  instructions?: string;
}

export interface EngineConfigResponse {
  success?: boolean;
  message?: string;
  tunnelUrl: string;
  isCustomTunnel?: boolean;
  health?: {
    online: boolean;
    latencyMs?: number;
    error?: string;
  };
}

export interface TelegramStatusResponse {
  configured: boolean;
  message?: string;
  webhookInfo?: {
    ok: boolean;
    result?: {
      url: string;
      has_custom_certificate: boolean;
      pending_update_count: number;
      last_error_date?: number;
      last_error_message?: string;
      ip_address?: string;
    };
  };
  allowedChatIds?: string;
}

const TOKEN_KEY = "steve_auth_token";
const CUSTOM_API_URL_KEY = "steve_custom_api_url";

export function getEffectiveApiBase(): string {
  if (typeof window !== "undefined") {
    const custom = localStorage.getItem(CUSTOM_API_URL_KEY);
    if (custom && custom.trim()) {
      return custom.trim().replace(/\/+$/, "");
    }
  }
  const envUrl =
    (import.meta.env.VITE_API_URL as string) ||
    (import.meta.env.VITE_API_BASE_URL as string) ||
    "";
  return envUrl.trim().replace(/\/+$/, "");
}

function resolveUrl(endpoint: string): string {
  if (endpoint.startsWith("http://") || endpoint.startsWith("https://")) {
    return endpoint;
  }
  const clean = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const base = getEffectiveApiBase();
  return base ? `${base}${clean}` : clean;
}

export const api = {
  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },

  setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
  },

  clearToken(): void {
    localStorage.removeItem(TOKEN_KEY);
  },

  getApiUrl(): string {
    return getEffectiveApiBase();
  },

  setApiUrl(url: string): void {
    if (!url.trim()) {
      localStorage.removeItem(CUSTOM_API_URL_KEY);
    } else {
      localStorage.setItem(CUSTOM_API_URL_KEY, url.trim().replace(/\/+$/, ""));
    }
  },

  isAuthenticated(): boolean {
    return Boolean(localStorage.getItem(TOKEN_KEY));
  },

  async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(options.headers || {});
    headers.set("Content-Type", "application/json");

    const token = this.getToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const response = await fetch(resolveUrl(endpoint), {
      ...options,
      headers,
    });

    if (response.status === 401 && endpoint !== "/api/auth/login") {
      this.clearToken();
      window.dispatchEvent(new CustomEvent("steve:unauthorized"));
      throw new Error("Session expired or unauthorized. Please log in again.");
    }

    const data = await response.json();

    if (!response.ok) {
      const errorMsg = (data as { error?: string })?.error || `Request failed with status ${response.status}`;
      throw new Error(errorMsg);
    }

    return data as T;
  },

  async login(username: string, password: string): Promise<{ token: string; user: User }> {
    const data = await this.request<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    this.setToken(data.token);
    return data;
  },

  async getMe(): Promise<{ user: User }> {
    return this.request<{ user: User }>("/api/auth/me", { method: "GET" });
  },

  async getHealth(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/api/health", { method: "GET" });
  },

  async getEngineHealth(): Promise<EngineHealthResponse> {
    try {
      const response = await fetch(resolveUrl("/api/engine/health"), {
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data) {
        return data as EngineHealthResponse;
      }
      return {
        status: "offline",
        connected: false,
        engineUrl: data?.engineUrl || "http://127.0.0.1:8000",
        latencyMs: data?.latencyMs,
        error: data?.error || `Engine returned HTTP ${response.status}`,
        instructions: data?.instructions || "Start local engine and tunnel.",
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        status: "offline",
        connected: false,
        engineUrl: "http://127.0.0.1:8000",
        error: `Cannot reach engine health: ${msg}`,
        instructions: "Verify Cloudflare tunnel and python engine are active.",
      };
    }
  },

  async getEngineConfig(): Promise<{ tunnelUrl: string; isCustomTunnel?: boolean }> {
    return this.request<{ tunnelUrl: string; isCustomTunnel?: boolean }>("/api/engine/config", {
      method: "GET",
    });
  },

  async updateEngineConfig(tunnelUrl: string): Promise<EngineConfigResponse> {
    return this.request<EngineConfigResponse>("/api/engine/config", {
      method: "POST",
      body: JSON.stringify({ tunnelUrl }),
    });
  },

  async isLocal17GbEngineOnline(timeoutMs = 800): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch("http://127.0.0.1:8000/api/engine/health", {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
      });
      clearTimeout(timer);
      return res.ok;
    } catch {
      return false;
    }
  },

  async syncQnAToLocalVault(tensor: any): Promise<void> {
    if (!tensor) return;
    try {
      await fetch("http://127.0.0.1:8000/api/local/ingest-qna", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tensor),
        signal: AbortSignal.timeout(1500),
      });
    } catch {}
  },

  async sendChatMessage(
    messages: ChatMessage[],
    systemOverride?: string,
    temperature = 0.7,
    maxTokens = 2048,
    image?: string
  ): Promise<ChatResponse> {
    const startTime = Date.now();
    const localOnline = await this.isLocal17GbEngineOnline(800);

    // Priority 1: Local 17 GB Gemma-4-12b-it Engine via Chrome Private Network Access
    if (localOnline) {
      try {
        const localRes = await fetch("http://127.0.0.1:8000/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages,
            image,
            temperature,
            max_tokens: maxTokens,
          }),
          signal: AbortSignal.timeout(35000),
        });

        if (localRes.ok) {
          const data = await localRes.json();
          const reply = data.reply || "";
          let emotion: SteveEmotion = "happy";
          const match = reply.match(/^\[EMOTION:\s*(\w+)\]/i);
          if (match) {
            emotion = match[1].toLowerCase() as SteveEmotion;
          }
          const cleanReply = reply.replace(/^\[EMOTION:\s*\w+\]\s*/i, "").trim();

          return {
            reply: cleanReply,
            emotion,
            latencyMs: Date.now() - startTime,
            model: "Gemma-4-12b-it 17GB Core (Local Loopback)",
            recalledLessons: 4,
            recalledMemories: 4,
          };
        }
      } catch (localErr) {
        console.warn("[LOCAL-ENGINE] Fallback to Edge Gemma Core:", localErr);
      }
    }

    // Priority 2: Edge Gemma Core (@cf/google/gemma-3-12b-it) via Cloudflare Worker
    const keys = getActiveApiKeys();
    const geminiKey = keys.gemini;
    const claudeKey = keys.claude;
    const openaiKey = keys.openai;
    const deepseekKey = keys.deepseek;

    const mentorKeys = {
      geminiApiKey: geminiKey,
      claudeApiKey: claudeKey,
      openAiApiKey: openaiKey,
      deepseekApiKey: deepseekKey,
    };

    const edgeResponse = await this.request<ChatResponse & { m2mTensor?: any }>("/api/chat", {
      method: "POST",
      headers: {
        "x-mentor-keys": JSON.stringify(mentorKeys),
        "x-gemini-key": geminiKey,
        "x-claude-key": claudeKey,
      },
      body: JSON.stringify({
        messages,
        systemOverride,
        temperature,
        maxTokens,
        image,
        geminiKey,
        claudeKey,
        openaiKey,
        deepseekKey,
        geminiApiKey: geminiKey,
        claudeApiKey: claudeKey,
        mentorKeys,
      }),
    });

    // If an M2M Q&A tensor was absorbed, sync it into local knowledge vault
    if (edgeResponse.m2mTensor) {
      this.syncQnAToLocalVault(edgeResponse.m2mTensor);
    }

    return edgeResponse;
  },

  /**
   * Real-time SSE token streaming from local 17GB engine or /api/chat/stream
   */
  async streamChatMessage(
    messages: ChatMessage[],
    onChunk: (delta: string) => void,
    options: {
      systemOverride?: string;
      temperature?: number;
      maxTokens?: number;
      image?: string;
      signal?: AbortSignal;
      onEvent?: (event: StreamEvent) => void;
      escalationConfig?: EscalationConfig;
    } = {}
  ): Promise<{ latencyMs: number; fullText: string }> {
    const startTime = Date.now();
    const localOnline = await this.isLocal17GbEngineOnline(800);

    // If local 17 GB Gemma engine is online, stream directly from http://127.0.0.1:8000
    if (localOnline) {
      try {
        const localStreamRes = await fetch("http://127.0.0.1:8000/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages,
            image: options.image,
            temperature: options.temperature ?? 0.7,
            max_tokens: options.maxTokens ?? 2048,
          }),
          signal: options.signal,
        });

        if (localStreamRes.ok && localStreamRes.body) {
          const reader = localStreamRes.body.getReader();
          const decoder = new TextDecoder("utf-8");
          let buffer = "";
          let fullText = "";

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() || "";

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || !trimmed.startsWith("data:")) continue;

                const dataStr = trimmed.slice(5).trim();
                if (dataStr === "[DONE]") break;

                try {
                  const parsed = JSON.parse(dataStr);
                  if (parsed.type && options.onEvent) {
                    options.onEvent(parsed as StreamEvent);
                  }

                  const delta =
                    (parsed.type === "token" ? parsed.content : null) ||
                    parsed.response ||
                    parsed.choices?.[0]?.delta?.content ||
                    "";

                  if (delta) {
                    fullText += delta;
                    onChunk(delta);
                  }
                } catch {}
              }
            }
          } finally {
            reader.releaseLock();
          }

          if (fullText) {
            return { latencyMs: Date.now() - startTime, fullText };
          }
        }
      } catch (localStreamErr) {
        console.warn("[LOCAL-STREAM] Fallback to Edge stream:", localStreamErr);
      }
    }

    const token = this.getToken();

    const keys = getActiveApiKeys();
    const geminiKey = keys.gemini;
    const claudeKey = keys.claude;
    const openaiKey = keys.openai;
    const deepseekKey = keys.deepseek;

    const mentorKeys = {
      geminiApiKey: geminiKey,
      claudeApiKey: claudeKey,
      openAiApiKey: openaiKey,
      deepseekApiKey: deepseekKey,
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-mentor-keys": JSON.stringify(mentorKeys),
      "x-gemini-key": geminiKey,
      "x-claude-key": claudeKey,
    };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const response = await fetch(resolveUrl("/api/chat/stream"), {
      method: "POST",
      headers,
      body: JSON.stringify({
        messages,
        systemOverride: options.systemOverride,
        temperature: options.temperature ?? 0.7,
        maxTokens: options.maxTokens ?? 2048,
        image: options.image,
        geminiKey,
        claudeKey,
        openaiKey,
        deepseekKey,
        geminiApiKey: geminiKey,
        claudeApiKey: claudeKey,
        mentorKeys,
        escalationConfig: {
          allowEscalation: Boolean(claudeKey || openaiKey),
          anthropicApiKey: claudeKey,
          openaiApiKey: openaiKey,
          ...options.escalationConfig,
        },
      }),
      signal: options.signal,
    });

    if (response.status === 401) {
      this.clearToken();
      window.dispatchEvent(new CustomEvent("steve:unauthorized"));
      throw new Error("Session expired or unauthorized. Please log in again.");
    }

    if (!response.ok || !response.body) {
      let errorMsg = `Streaming failed (${response.status})`;
      try {
        const errorJson = await response.json();
        if (errorJson?.error) {
          errorMsg = errorJson.error;
        }
      } catch {
        const errorText = await response.text().catch(() => "");
        if (errorText) errorMsg = errorText;
      }
      throw new Error(errorMsg);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let fullText = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data:")) continue;

          const dataStr = trimmed.slice(5).trim();
          if (dataStr === "[DONE]") {
            break;
          }

          try {
            const parsed = JSON.parse(dataStr);

            // Handle typed SSE events
            if (parsed.type && options.onEvent) {
              options.onEvent(parsed as StreamEvent);
            }

            // Extract delta text for response (Supports Workers AI, OpenAI, and native Steve tokens)
            const delta =
              (parsed.type === "token" ? parsed.content : null) ||
              parsed.response ||
              parsed.choices?.[0]?.delta?.content ||
              parsed.choices?.[0]?.text ||
              "";

            if (delta) {
              fullText += delta;
              onChunk(delta);
            }
          } catch {
            // Non-JSON SSE line or partial chunk
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    const latencyMs = Date.now() - startTime;
    return { latencyMs, fullText };
  },

  async setupTelegram(
    webhookUrl: string,
    botToken?: string,
    secretToken?: string
  ): Promise<{ success: boolean; result: unknown }> {
    return this.request<{ success: boolean; result: unknown }>("/api/telegram/setup", {
      method: "POST",
      body: JSON.stringify({ webhookUrl, botToken, secretToken }),
    });
  },

  async getTelegramStatus(botToken?: string): Promise<TelegramStatusResponse> {
    const query = botToken ? `?botToken=${encodeURIComponent(botToken)}` : "";
    return this.request<TelegramStatusResponse>(`/api/telegram/status${query}`, {
      method: "GET",
    });
  },

  // Phase 3: Persistent Memory API
  async getMemories(search = "", limit = 50, offset = 0): Promise<{ memories: MemoryItem[]; total: number }> {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    params.set("limit", String(limit));
    params.set("offset", String(offset));
    return this.request<{ memories: MemoryItem[]; total: number }>(`/api/memory?${params.toString()}`, {
      method: "GET",
    });
  },

  async addMemory(fact: string, category = "general"): Promise<{ success: boolean; memory: MemoryItem }> {
    return this.request<{ success: boolean; memory: MemoryItem }>("/api/memory", {
      method: "POST",
      body: JSON.stringify({ fact, category }),
    });
  },

  async updateMemory(id: string, fact: string, category?: string): Promise<{ success: boolean; memory: MemoryItem }> {
    return this.request<{ success: boolean; memory: MemoryItem }>(`/api/memory/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ fact, category }),
    });
  },

  async deleteMemory(id: string): Promise<{ success: boolean; id: string }> {
    return this.request<{ success: boolean; id: string }>(`/api/memory/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async recallMemories(query: string, limit = 5): Promise<{ memories: MemoryItem[]; formattedContext: string }> {
    return this.request<{ memories: MemoryItem[]; formattedContext: string }>("/api/memory/recall", {
      method: "POST",
      body: JSON.stringify({ query, limit }),
    });
  },

  async syncMemoriesFromLessons(): Promise<{ success: boolean; synced: number }> {
    return this.request<{ success: boolean; synced: number }>("/api/memory/sync-from-lessons", {
      method: "POST",
    });
  },

  // Phase 4: Self-Improvement (Lessons & Prompt Evolution)
  async getLessons(limit = 50): Promise<{ success: boolean; lessons: LessonItem[] }> {
    return this.request<{ success: boolean; lessons: LessonItem[] }>(`/api/lessons?limit=${limit}`, {
      method: "GET",
    });
  },

  async getPromptVersions(): Promise<{ success: boolean; versions: PromptVersionItem[]; active: PromptVersionItem | null }> {
    return this.request<{ success: boolean; versions: PromptVersionItem[]; active: PromptVersionItem | null }>("/api/prompts/versions", {
      method: "GET",
    });
  },

  async proposePrompt(promptText: string, reason: string, evalScoreBefore?: number, evalScoreAfter?: number): Promise<{ success: boolean; proposal: PromptVersionItem }> {
    return this.request<{ success: boolean; proposal: PromptVersionItem }>("/api/prompts/propose", {
      method: "POST",
      body: JSON.stringify({ promptText, reason, evalScoreBefore, evalScoreAfter }),
    });
  },

  async approvePrompt(id: string): Promise<{ success: boolean; approved: PromptVersionItem }> {
    return this.request<{ success: boolean; approved: PromptVersionItem }>(`/api/prompts/${encodeURIComponent(id)}/approve`, {
      method: "POST",
    });
  },

  async rollbackPrompt(id?: string): Promise<{ success: boolean; restored: PromptVersionItem }> {
    const target = id ? `/${encodeURIComponent(id)}` : "/latest";
    return this.request<{ success: boolean; restored: PromptVersionItem }>(`/api/prompts${target}/rollback`, {
      method: "POST",
    });
  },

  // Workspace & Approvals (Phase 6)
  async getWorkspaceFiles(path = "."): Promise<{ success: boolean; items: WorkspaceFileItem[]; relative_path: string }> {
    return this.request<{ success: boolean; items: WorkspaceFileItem[]; relative_path: string }>(
      `/api/workspace/files?path=${encodeURIComponent(path)}`
    );
  },

  async readWorkspaceFile(path: string): Promise<{ success: boolean; content: string; path: string; size_bytes: number }> {
    return this.request<{ success: boolean; content: string; path: string; size_bytes: number }>(
      `/api/workspace/file?path=${encodeURIComponent(path)}`
    );
  },

  async requestWorkspaceWrite(path: string, content: string): Promise<{ success: boolean; requires_approval: boolean; approval: WorkspaceApprovalItem }> {
    return this.request<{ success: boolean; requires_approval: boolean; approval: WorkspaceApprovalItem }>(
      `/api/workspace/write`,
      {
        method: "POST",
        body: JSON.stringify({ path, content }),
      }
    );
  },

  async requestWorkspaceExecute(command: string): Promise<{ success: boolean; requires_approval: boolean; approval: WorkspaceApprovalItem }> {
    return this.request<{ success: boolean; requires_approval: boolean; approval: WorkspaceApprovalItem }>(
      `/api/workspace/execute`,
      {
        method: "POST",
        body: JSON.stringify({ command }),
      }
    );
  },

  async getWorkspaceApprovals(status?: string): Promise<{ success: boolean; approvals: WorkspaceApprovalItem[] }> {
    const q = status ? `?status=${encodeURIComponent(status)}` : "";
    return this.request<{ success: boolean; approvals: WorkspaceApprovalItem[] }>(`/api/workspace/approvals${q}`);
  },

  async approveWorkspaceAction(approvalId: string): Promise<{ success: boolean; result?: any; error?: string }> {
    return this.request<{ success: boolean; result?: any; error?: string }>(`/api/workspace/approve`, {
      method: "POST",
      body: JSON.stringify({ approvalId }),
    });
  },

  async rejectWorkspaceAction(approvalId: string, reason?: string): Promise<{ success: boolean; error?: string }> {
    return this.request<{ success: boolean; error?: string }>(`/api/workspace/reject`, {
      method: "POST",
      body: JSON.stringify({ approvalId, reason }),
    });
  },

  async getWorkspaceAudit(limit = 50, action?: string): Promise<{ success: boolean; logs: WorkspaceAuditItem[] }> {
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    if (action) params.set("action", action);
    return this.request<{ success: boolean; logs: WorkspaceAuditItem[] }>(`/api/workspace/audit?${params.toString()}`);
  },

  // Evals Benchmark (Phase 7)
  async getEvalResults(): Promise<{ success: boolean; data: EvalResultsResponse }> {
    return this.request<{ success: boolean; data: EvalResultsResponse }>(`/api/evals/results`);
  },

  // Knowledge Distillation & AI Mentor Training (Phase 9)
  getMentorKeys(): MentorKeys {
    const keys = getActiveApiKeys();
    return {
      geminiApiKey: keys.gemini,
      claudeApiKey: keys.claude,
      openAiApiKey: keys.openai,
      deepseekApiKey: keys.deepseek,
    };
  },

  setMentorKeys(keys: MentorKeys): void {
    saveApiKeys({
      gemini: keys.geminiApiKey,
      claude: keys.claudeApiKey,
      openai: keys.openAiApiKey,
      deepseek: keys.deepseekApiKey,
    });
  },

  async distillLesson(
    topic: string,
    provider: string | string[] = "consensus",
    mentorKeys?: MentorKeys
  ): Promise<DistillResponse> {
    const keys = mentorKeys || this.getMentorKeys();
    const providerParam = Array.isArray(provider) ? provider.join(",") : provider;
    const mentorsList = Array.isArray(provider) ? provider : [provider];

    return this.request<DistillResponse>("/api/train/distill", {
      method: "POST",
      headers: {
        "x-mentor-keys": JSON.stringify(keys),
      },
      body: JSON.stringify({
        topic,
        provider: providerParam,
        mentors: mentorsList,
        mentorKeys: keys,
        geminiApiKey: keys.geminiApiKey,
        claudeApiKey: keys.claudeApiKey,
        geminiKey: keys.geminiApiKey,
        claudeKey: keys.claudeApiKey,
      }),
    });
  },

  async getTrainingDataset(): Promise<{ success: boolean; data: TrainingDatasetStats }> {
    return this.request<{ success: boolean; data: TrainingDatasetStats }>("/api/train/dataset", {
      method: "GET",
    });
  },

  async runAutonomousTraining(mentorKeys?: MentorKeys): Promise<AutonomousTrainResult> {
    const keys = mentorKeys || this.getMentorKeys();
    return this.request<AutonomousTrainResult>("/api/train/run", {
      method: "POST",
      headers: {
        "x-mentor-keys": JSON.stringify(keys),
      },
      body: JSON.stringify({
        mentorKeys: keys,
        geminiApiKey: keys.geminiApiKey,
        claudeApiKey: keys.claudeApiKey,
        geminiKey: keys.geminiApiKey,
        claudeKey: keys.claudeApiKey,
      }),
    });
  },

  async getTrainingSessions(): Promise<TrainingSession[]> {
    return this.request<TrainingSession[]>("/api/train/sessions", {
      method: "GET",
    });
  },

  async trainCurriculumBatch(
    domain?: string,
    mentorKeys?: MentorKeys
  ): Promise<{ success: boolean; trainedCount: number; sessions: TrainingSession[]; error?: string }> {
    const keys = mentorKeys || this.getMentorKeys();
    return this.request<{ success: boolean; trainedCount: number; sessions: TrainingSession[]; error?: string }>(
      "/api/train/curriculum-batch",
      {
        method: "POST",
        headers: {
          "x-mentor-keys": JSON.stringify(keys),
        },
        body: JSON.stringify({
          domain,
          mentorKeys: keys,
          geminiApiKey: keys.geminiApiKey,
          claudeApiKey: keys.claudeApiKey,
          geminiKey: keys.geminiApiKey,
          claudeKey: keys.claudeApiKey,
        }),
      }
    );
  },

  async getCurriculum(): Promise<{ curriculum: Record<string, string[]>; domains: string[] }> {
    return this.request<{ curriculum: Record<string, string[]>; domains: string[] }>(
      "/api/train/curriculum",
      { method: "GET" }
    );
  },

  async getBrainTelemetry(): Promise<BrainTelemetryResponse> {
    return this.request<BrainTelemetryResponse>("/api/brain/telemetry", {
      method: "GET",
    });
  },
};

export async function startKnowledgeDistillation(
  topic: string,
  mentors: string[] = ["gemini"]
): Promise<DistillResponse> {
  return api.distillLesson(topic, mentors);
}

export interface DomainMasteryItem {
  domain: string;
  icon: string;
  lessonCount: number;
  totalTopics: number;
  completionPercent: number;
  status: "Mastered" | "Proficient" | "Developing" | "Unmastered";
}

export interface BrainTelemetryResponse {
  success: boolean;
  totalLessons: number;
  totalMemories: number;
  totalSessions: number;
  overallMasteryPercent: number;
  masteryMatrix: DomainMasteryItem[];
  latestSession?: TrainingSession | null;
  cronSchedule: string;
  error?: string;
}

export interface TrainingSession {
  id: string;
  topic: string;
  mentor_used: string;
  dialogue_summary: string;
  key_axioms: string;
  code_pattern?: string;
  failure_modes?: string;
  created_at: string;
}

export interface AutonomousTrainResult {
  success: boolean;
  topic: string;
  mentor: string;
  session?: TrainingSession;
  error?: string;
}

export interface MentorKeys {
  geminiApiKey?: string;
  claudeApiKey?: string;
  openAiApiKey?: string;
  deepseekApiKey?: string;
}

export interface DistillResponse {
  success: boolean;
  topic: string;
  provider: string;
  lesson: LessonItem;
  axioms: string[];
  pitfalls: string[];
  training_pairs_count: number;
  memory_id?: string;
}

export interface TrainingDatasetStats {
  total_pairs: number;
  topics_count: number;
  topic_distribution?: Record<string, number>;
  status?: string;
}

export interface EvalResultsResponse {
  timestamp: string;
  total_prompts: number;
  overall_score: number;
  categories: Record<
    string,
    {
      count: number;
      average_score: number;
      metrics: {
        correctness: number;
        directness: number;
        completeness: number;
        sourcing: number;
      };
    }
  >;
  details?: Array<{
    id: string;
    category: string;
    prompt: string;
    score: number;
    metrics: Record<string, number>;
    notes?: string;
  }>;
}

export interface MemoryItem {
  id: string;
  fact: string;
  category: string;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface LessonItem {
  id: string;
  task_query: string;
  what_worked: string;
  what_failed: string;
  what_to_do_differently: string;
  created_at: string;
  directive?: string;
  insight?: string;
  success_pattern?: string;
}

export interface PromptVersionItem {
  id: string;
  version: string;
  prompt_text: string;
  diff_patch: string;
  reason: string;
  status: "proposed" | "active" | "rolled_back" | "archived";
  eval_score_before: number;
  eval_score_after: number;
  created_at: string;
  approved_at?: string | null;
}

export interface WorkspaceFileItem {
  name: string;
  path: string;
  is_dir: boolean;
  size_bytes: number;
  modified: number;
}

export interface WorkspaceApprovalItem {
  id: string;
  tool: "write_workspace_file" | "execute_command";
  target: string;
  payload: string;
  status: "pending" | "approved" | "rejected" | "executed" | "failed";
  requested_by: string;
  resolved_by?: string | null;
  result_output?: string;
  created_at: string;
  resolved_at?: string | null;
}

export interface WorkspaceAuditItem {
  id: string;
  action: "list_files" | "read_file" | "write_file" | "execute_command" | "approve" | "reject";
  target: string;
  status: "pending" | "approved" | "rejected" | "executed" | "failed" | "blocked_security";
  actor: "steve_agent" | "web_admin" | "telegram_admin";
  details?: string;
  ip_address?: string;
  created_at: string;
}

export async function sendChatToSteve(message: string): Promise<string> {
  const res = await api.sendChatMessage(
    [{ role: "user", content: message }],
    undefined,
    0.7,
    2048
  );

  return res.reply;
}


