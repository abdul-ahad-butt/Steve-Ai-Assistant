/**
 * Steve Platform API Client
 * Manages authenticated requests and SSE token streaming to Cloudflare Worker Edge Backend.
 */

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
  | { type: "done"; status?: string; classification?: string }
  | { type: "error"; message: string };

export interface ChatResponse {
  reply: string;
  latencyMs: number;
  model: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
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

  async sendChatMessage(
    messages: ChatMessage[],
    systemOverride?: string,
    temperature = 0.7,
    maxTokens = 1024,
    image?: string
  ): Promise<ChatResponse> {
    return this.request<ChatResponse>("/api/chat", {
      method: "POST",
      body: JSON.stringify({
        messages,
        systemOverride,
        temperature,
        maxTokens,
        image,
      }),
    });
  },

  /**
   * Real-time SSE token streaming from /api/chat/stream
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
    const token = this.getToken();

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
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
        maxTokens: options.maxTokens ?? 1024,
        image: options.image,
        escalationConfig: options.escalationConfig,
      }),
      signal: options.signal,
    });

    if (response.status === 401) {
      this.clearToken();
      window.dispatchEvent(new CustomEvent("steve:unauthorized"));
      throw new Error("Session expired or unauthorized. Please log in again.");
    }

    if (!response.ok || !response.body) {
      const errorText = await response.text();
      throw new Error(`Streaming failed (${response.status}): ${errorText}`);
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

            // Extract delta text for response
            const delta =
              (parsed.type === "token" ? parsed.content : null) ||
              parsed.choices?.[0]?.delta?.content ||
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
};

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


