/**
 * Steve Dual-Brain Real-Time Orchestration Engine
 *
 * Guarantees:
 * 1. ZERO Cloudflare Edge AI (@cf/meta/...) chat or code-generation hijacking.
 * 2. Strict Active-Brain Execution: Brain 1 (Colab Qwythos-9B) and/or Brain 2 (Local Gemma-12B).
 * 3. Instant single-brain routing when 1 brain is online; parallel collaboration when both are online.
 * 4. Clean SSE delta extraction + autonomous tool calling + auto App Builder handoff.
 * 5. Dead-tunnel cache invalidation on HTTP 530 / 502 / 503.
 */

import { AttachmentItem, ChatMessage, SteveChatOptions } from "./types";
import { BUILTIN_SKILLS, buildMasterSystemPrompt } from "./skillsRegistry";
import { loadEnabledD1Skills, runAutonomousToolLoop, ToolExecutionResult } from "./toolEngine";

export const MAX_AUTONOMOUS_HOPS = 8;

const OBSERVATION_TOOLS = new Set([
  "gmail_search_emails",
  "gmail_read_thread",
  "browser_open_and_inspect",
  "browser_interact_and_run_online_tool",
  "web_recon_and_bug_bounty_audit",
  "security_audit_code_or_url",
  "http_api_tester",
  "memory_store_and_recall",
  "self_evolve_skill",
  "synthesize_and_run_tool",
  "device_scan_and_inspect",
  "detect_plugged_devices",
  "software_diagnose_and_repair",
  "diagnose_and_fix_software",
  "linux_wsl_and_shell_runner",
  "run_linux_or_shell_tool",
  "run_terminal_command",
  "device_install_and_push_app",
  "deploy_or_install_to_device",
]);

function stripInternalTags(raw: string): string {
  return raw
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
    .replace(/<tool_result[\s\S]*?<\/tool_result>/gi, "")
    .replace(/<continue_loop\s*\/?>/gi, "")
    .trim();
}

function shouldContinueAutonomousHop(
  rawText: string,
  execs: ToolExecutionResult[],
  hop: number,
  maxHops = MAX_AUTONOMOUS_HOPS
): boolean {
  if (hop >= maxHops || execs.length === 0) return false;
  if (/<continue_loop\s*\/?>/i.test(rawText)) return true;

  // Auto-continue if verification caught runtime console errors that Steve can self-patch
  const failedVerify = execs.find(
    (e) => e.tool === "browser_verify_built_app" && Array.isArray(e.output?.consoleErrors) && e.output.consoleErrors.length > 0
  );
  if (failedVerify) return true;

  // Auto-continue when brain ran intermediate read/inspect tools without a full user answer outside XML
  const outsideText = stripInternalTags(rawText);
  const allInspectOps = execs.every((e) => OBSERVATION_TOOLS.has(e.tool));
  if (allInspectOps && outsideText.length < 140) {
    return true;
  }
  return false;
}

function formatToolObservationPrompt(execs: ToolExecutionResult[], hop: number): string {
  const summaries = execs.map((e) => {
    const compactOutput = (() => {
      try {
        const clone = e.output && typeof e.output === "object"
          ? { ...e.output, screenshotBase64: e.output.screenshotBase64 ? "[screenshot captured]" : undefined }
          : e.output;
        return JSON.stringify(clone).slice(0, 3500);
      } catch {
        return String(e.output || "").slice(0, 1500);
      }
    })();
    return `<tool_result tool="${e.tool}" status="${e.status}">\nSummary: ${e.formattedSummary}\nData: ${compactOutput}\n</tool_result>`;
  }).join("\n\n");

  return (
    `[AUTONOMOUS WORKFLOW HOP ${hop}/${MAX_AUTONOMOUS_HOPS} OBSERVATIONS]\n` +
    `${summaries}\n\n` +
    `Use these real tool outputs to execute the next required step (via <tool_call>...) OR deliver your final complete answer with NO <tool_call> tag.`
  );
}

export type BrainId = "brain1" | "brain2";
export type BrainTopologyMode = "dual" | "brain1_only" | "brain2_only" | "offline";

export interface BrainStatus {
  id: BrainId;
  name: string;
  model: string;
  url: string;
  online: boolean;
  latencyMs: number;
  lastChecked: number;
  error?: string;
}

export interface BrainTopology {
  mode: BrainTopologyMode;
  brain1: BrainStatus;
  brain2: BrainStatus;
  lastChecked: number;
}

export interface OrchestratedChatResult {
  text: string;
  reply: string;
  latencyMs: number;
  model: string;
  brainProvider: string;
  modelsUsed: string[];
  toolExecutions: ToolExecutionResult[];
  topologyMode: BrainTopologyMode;
  offline?: boolean;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

// In-memory module cache for tunnel URLs and topology
let activeTunnelUrl: string | null = null;
let activeColabUrl: string | null = null;
let lastUrlCacheTime = 0;

let cachedTopology: BrainTopology | null = null;
const TOPOLOGY_CACHE_TTL_MS = 10000; // 10s circuit-breaker cache
const HEALTH_PROBE_TIMEOUT_MS = 2000; // 2s probe timeout
const INFERENCE_TIMEOUT_MS = 150000; // 150s ceiling for multi-file app generation

/**
 * Invalidates cached URL when a tunnel returns 530/502/503 or dies.
 */
export function invalidateBrainUrl(brainId: BrainId): void {
  if (brainId === "brain1") {
    activeColabUrl = null;
  } else {
    activeTunnelUrl = null;
  }
  lastUrlCacheTime = 0;
  cachedTopology = null;
}

/**
 * Resolves dynamic tunnel URLs from D1, KV, or Environment variables.
 */
export async function resolveDynamicBrainUrls(env: any, forceRefresh = false): Promise<{ colabUrl: string; engineUrl: string }> {
  const now = Date.now();
  if (!forceRefresh && lastUrlCacheTime > 0 && (activeTunnelUrl || activeColabUrl) && now - lastUrlCacheTime < 10000) {
    return { colabUrl: activeColabUrl || env?.COLAB_QWYTHOS_API_URL || "", engineUrl: activeTunnelUrl || env?.ENGINE_URL || env?.ENGINE_API_URL || "" };
  }

  let foundColab: string | null = null;
  let foundEngine: string | null = null;

  const db = env?.DB || env?.STEVE_DB;
  if (db) {
    try {
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS brain_endpoints (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      const rows: any = await db.prepare("SELECT id, url FROM brain_endpoints").all();
      if (rows?.results && Array.isArray(rows.results)) {
        for (const r of rows.results) {
          if (r.id === "brain1_qwythos" && r.url && typeof r.url === "string" && r.url.trim()) {
            foundColab = r.url.trim();
          }
          if (r.id === "brain2_gemma" && r.url && typeof r.url === "string" && r.url.trim()) {
            foundEngine = r.url.trim();
          }
        }
      }

      // Fallback to system_config table
      if (!foundColab) {
        const colabRow: any = await db.prepare("SELECT value FROM system_config WHERE key = 'STEVE_COLAB_URL' LIMIT 1").first();
        if (colabRow?.value) foundColab = String(colabRow.value).trim();
      }
      if (!foundEngine) {
        const tunnelRow: any = await db.prepare("SELECT value FROM system_config WHERE key = 'STEVE_TUNNEL_URL' LIMIT 1").first();
        if (tunnelRow?.value) foundEngine = String(tunnelRow.value).trim();
      }
    } catch (d1Err: any) {
      console.warn("[BRAIN-ORCHESTRATOR] D1 endpoint lookup notice:", d1Err?.message);
    }
  }

  // Fallback to KV
  if (env?.KV_MEMORY) {
    try {
      if (!foundColab) {
        const kvColab = await env.KV_MEMORY.get("STEVE_COLAB_URL");
        if (kvColab && typeof kvColab === "string" && kvColab.trim()) foundColab = kvColab.trim();
      }
      if (!foundEngine) {
        const kvTunnel = await env.KV_MEMORY.get("STEVE_TUNNEL_URL");
        if (kvTunnel && typeof kvTunnel === "string" && kvTunnel.trim()) foundEngine = kvTunnel.trim();
      }
    } catch {}
  }

  activeColabUrl = foundColab;
  activeTunnelUrl = foundEngine;
  lastUrlCacheTime = now;

  const finalColab = (activeColabUrl || env?.COLAB_QWYTHOS_API_URL || "").trim();
  const finalEngine = (activeTunnelUrl || env?.ENGINE_URL || env?.ENGINE_API_URL || "").trim();

  return { colabUrl: finalColab, engineUrl: finalEngine };
}

/**
 * Pings an individual brain endpoint with a fast 2000ms timeout.
 */
async function probeSingleBrain(url: string, timeoutMs = HEALTH_PROBE_TIMEOUT_MS): Promise<{ online: boolean; latencyMs: number; error?: string; status?: number }> {
  if (!url || !url.startsWith("http")) {
    return { online: false, latencyMs: 9999, error: "No URL configured" };
  }
  const clean = url.replace(/\/+$/, "");
  if (clean.includes("127.0.0.1") || clean.includes("localhost")) {
    return { online: false, latencyMs: 9999, error: "Loopback URL requires active Cloudflare Tunnel" };
  }

  const start = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const res = await fetch(`${clean}/health`, {
      method: "GET",
      headers: { "User-Agent": "Steve-BrainOrchestrator/4.5" },
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const latencyMs = Date.now() - start;
    if (res.ok) {
      return { online: true, latencyMs, status: res.status };
    }
    return { online: false, latencyMs, status: res.status, error: `HTTP ${res.status}` };
  } catch (err: any) {
    clearTimeout(t);
    return { online: false, latencyMs: Date.now() - start, error: err?.message || "Unreachable" };
  }
}

/**
 * Fast parallel health prober & circuit breaker.
 */
export async function getBrainTopology(env: any, forceRefresh = false): Promise<BrainTopology> {
  const now = Date.now();
  if (!forceRefresh && cachedTopology && (now - cachedTopology.lastChecked < TOPOLOGY_CACHE_TTL_MS)) {
    return cachedTopology;
  }

  const { colabUrl, engineUrl } = await resolveDynamicBrainUrls(env, forceRefresh);

  const [b1Result, b2Result] = await Promise.allSettled([
    probeSingleBrain(colabUrl, HEALTH_PROBE_TIMEOUT_MS),
    probeSingleBrain(engineUrl, HEALTH_PROBE_TIMEOUT_MS),
  ]);

  const b1Health = b1Result.status === "fulfilled" ? b1Result.value : { online: false, latencyMs: 9999, error: "Probe rejected" };
  const b2Health = b2Result.status === "fulfilled" ? b2Result.value : { online: false, latencyMs: 9999, error: "Probe rejected" };

  const brain1: BrainStatus = {
    id: "brain1",
    name: "Brain 1: Qwythos-9B-Claude-Mythos",
    model: "Qwythos-9B-Claude-Mythos-5-1M",
    url: colabUrl,
    online: b1Health.online,
    latencyMs: b1Health.latencyMs,
    lastChecked: now,
    error: b1Health.error,
  };

  const brain2: BrainStatus = {
    id: "brain2",
    name: "Brain 2: Gemma-12B Local Core",
    model: "Gemma-4-12b-it",
    url: engineUrl,
    online: b2Health.online,
    latencyMs: b2Health.latencyMs,
    lastChecked: now,
    error: b2Health.error,
  };

  let mode: BrainTopologyMode = "offline";
  if (brain1.online && brain2.online) {
    mode = "dual";
  } else if (brain1.online) {
    mode = "brain1_only";
  } else if (brain2.online) {
    mode = "brain2_only";
  } else {
    mode = "offline";
  }

  cachedTopology = { mode, brain1, brain2, lastChecked: now };
  return cachedTopology;
}

export async function purgeStaleBrainUrlInStorage(env: any, brainId: BrainId): Promise<void> {
  if (!env) return;
  const endpointId = brainId === "brain1" ? "brain1_qwythos" : "brain2_gemma";
  const configKey = brainId === "brain1" ? "STEVE_COLAB_URL" : "STEVE_TUNNEL_URL";
  try {
    if (env.KV_MEMORY) {
      await env.KV_MEMORY.delete(configKey);
    }
  } catch {}
  try {
    const db = env.DB || env.STEVE_DB;
    if (db) {
      await db.prepare("DELETE FROM brain_endpoints WHERE id = ? AND url LIKE '%trycloudflare.com%'").bind(endpointId).run();
      await db.prepare("DELETE FROM system_config WHERE key = ? AND value LIKE '%trycloudflare.com%'").bind(configKey).run();
    }
  } catch {}
}

/**
 * Mid-flight circuit-breaker invalidation.
 */
export function markBrainOffline(brainId: BrainId, clearCachedUrl = false, env?: any): void {
  if (clearCachedUrl) {
    invalidateBrainUrl(brainId);
    if (env) {
      void purgeStaleBrainUrlInStorage(env, brainId);
    }
  }
  if (!cachedTopology) return;
  if (brainId === "brain1") {
    cachedTopology.brain1.online = false;
  } else {
    cachedTopology.brain2.online = false;
  }

  if (cachedTopology.brain1.online && cachedTopology.brain2.online) {
    cachedTopology.mode = "dual";
  } else if (cachedTopology.brain1.online) {
    cachedTopology.mode = "brain1_only";
  } else if (cachedTopology.brain2.online) {
    cachedTopology.mode = "brain2_only";
  } else {
    cachedTopology.mode = "offline";
  }
}

/**
 * Fast task classification.
 */
export function isComplexTask(query: string): boolean {
  const clean = (query || "").trim().toLowerCase();
  if (!clean) return false;

  const complexKeywords = [
    "build", "create", "scaffold", "architect", "game", "app", "website",
    "pwa", "audit", "security", "vuln", "cve", "recon", "terminal",
    "command", "exec", "tool", "script", "fullstack", "api", "docker",
    "deploy", "database", "sql", "bug bounty", "reverse engineer",
    "jwt", "crypto", "exploit", "patch", "analyze code", "refactor", "scanner"
  ];

  if (complexKeywords.some((kw) => clean.includes(kw))) return true;
  if (clean.length > 150) return true;
  return false;
}

/**
 * Extracts attachment text/file trees & first image frame for Brain 1 / Brain 2 inference.
 */
function prepareMessagesAndImages(
  messages: ChatMessage[],
  systemPrompt: string,
  options: SteveChatOptions
): { oaiMessages: { role: string; content: string }[]; primaryImage?: string; allImages: string[] } {
  const allImages: string[] = [];
  if (options.image) allImages.push(options.image);
  if (Array.isArray(options.images)) allImages.push(...options.images);

  const oaiMessages: { role: string; content: string }[] = [{ role: "system", content: systemPrompt }];

  const formatAtts = (atts?: AttachmentItem[]): string => {
    if (!atts || atts.length === 0) return "";
    const parts: string[] = [];
    for (const att of atts) {
      if (att.dataUrl) allImages.push(att.dataUrl);
      if (Array.isArray(att.frames)) allImages.push(...att.frames);
      if (att.content) {
        const label = att.relativePath || att.name;
        parts.push(`\n--- ATTACHED FILE: ${label} (${att.kind}, ${att.size || att.content.length} bytes) ---\n${att.content.slice(0, 24000)}\n--- END ${label} ---`);
      } else if (att.kind === "video") {
        parts.push(`\n[Attached Video: ${att.name} (${att.mimeType || "video"}, extracted ${att.frames?.length || 0} keyframes for visual inspection)]`);
      } else if (att.kind === "image") {
        parts.push(`\n[Attached Screenshot/Image: ${att.name}]`);
      }
    }
    return parts.join("\n");
  };

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role === "system") continue;
    if (msg.image) allImages.push(msg.image);
    if (Array.isArray(msg.images)) allImages.push(...msg.images);

    let combined = msg.content || "";
    const msgAttText = formatAtts(msg.attachments);
    if (msgAttText) combined += "\n" + msgAttText;

    // Also attach top-level options.attachments to the final user turn
    if (i === messages.length - 1 && msg.role === "user" && options.attachments?.length) {
      combined += "\n" + formatAtts(options.attachments);
    }

    oaiMessages.push({ role: msg.role, content: combined });
  }

  const dedupedImages = Array.from(new Set(allImages.filter(Boolean)));
  return {
    oaiMessages,
    primaryImage: dedupedImages[0],
    allImages: dedupedImages,
  };
}

/**
 * Queries Brain 1 (Colab Qwythos-9B) via OpenAI-compatible endpoint.
 */
async function queryBrain1(
  url: string,
  messages: ChatMessage[],
  options: SteveChatOptions,
  systemPrompt: string,
  signal?: AbortSignal,
  env?: any
): Promise<{ text: string; latencyMs: number; model: string }> {
  const cleanUrl = url.replace(/\/+$/, "");
  const startTime = Date.now();
  const ctrl = new AbortController();
  const timeoutMs = options.timeoutMs || INFERENCE_TIMEOUT_MS;
  const timeoutId = setTimeout(() => ctrl.abort("Inference timeout"), timeoutMs);

  if (signal) {
    signal.addEventListener("abort", () => ctrl.abort("Caller aborted"));
  }

  try {
    const { oaiMessages, primaryImage, allImages } = prepareMessagesAndImages(messages, systemPrompt, options);
    const res = await fetch(`${cleanUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DualBrain/4.5" },
      body: JSON.stringify({
        messages: oaiMessages,
        max_tokens: options.maxTokens ?? 4096,
        temperature: options.temperature ?? 0.65,
        image: primaryImage,
        images: allImages.slice(0, 4),
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timeoutId);

    if (res.status === 530 || res.status === 502 || res.status === 503) {
      markBrainOffline("brain1", true, env);
      throw new Error(`Brain 1 tunnel returned HTTP ${res.status}`);
    }

    if (res.ok) {
      const data: any = await res.json();
      const reply = data.choices?.[0]?.message?.content || data.reply || data.response || "";
      if (reply && reply.trim()) {
        return { text: reply.trim(), latencyMs: Date.now() - startTime, model: "Brain 1: Qwythos-9B-Claude-Mythos" };
      }
    }
    throw new Error(`Brain 1 returned HTTP ${res.status}`);
  } catch (err: any) {
    clearTimeout(timeoutId);
    markBrainOffline("brain1", true, env);
    throw err;
  }
}

/**
 * Queries Brain 2 (Local Gemma-12B) via OpenAI-compatible or /api/chat endpoint.
 */
async function queryBrain2(
  url: string,
  messages: ChatMessage[],
  options: SteveChatOptions,
  systemPrompt: string,
  signal?: AbortSignal,
  env?: any
): Promise<{ text: string; latencyMs: number; model: string }> {
  const cleanUrl = url.replace(/\/+$/, "");
  const startTime = Date.now();
  const ctrl = new AbortController();
  const timeoutMs = options.timeoutMs || INFERENCE_TIMEOUT_MS;
  const timeoutId = setTimeout(() => ctrl.abort("Inference timeout"), timeoutMs);

  if (signal) {
    signal.addEventListener("abort", () => ctrl.abort("Caller aborted"));
  }

  try {
    const { oaiMessages, primaryImage, allImages } = prepareMessagesAndImages(messages, systemPrompt, options);
    let res = await fetch(`${cleanUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Steve-DualBrain/4.5" },
      body: JSON.stringify({
        messages: oaiMessages,
        max_tokens: options.maxTokens ?? 4096,
        temperature: options.temperature ?? 0.65,
        image: primaryImage,
        images: allImages.slice(0, 4),
      }),
      signal: ctrl.signal,
    }).catch(() => null);

    if (res && (res.status === 530 || res.status === 502 || res.status === 503)) {
      markBrainOffline("brain2", true, env);
      throw new Error(`Brain 2 tunnel returned HTTP ${res.status}`);
    }

    // Fallback to /api/chat if /v1/chat/completions failed cleanly (404/405)
    if (!res || !res.ok) {
      res = await fetch(`${cleanUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Steve-DualBrain/4.5" },
        body: JSON.stringify({
          messages: oaiMessages,
          max_tokens: options.maxTokens ?? 4096,
          temperature: options.temperature ?? 0.65,
          image: primaryImage,
          images: allImages.slice(0, 4),
        }),
        signal: ctrl.signal,
      });
    }

    clearTimeout(timeoutId);

    if (res && (res.status === 530 || res.status === 502 || res.status === 503)) {
      markBrainOffline("brain2", true, env);
      throw new Error(`Brain 2 tunnel returned HTTP ${res.status}`);
    }

    if (res && res.ok) {
      const data: any = await res.json();
      const reply = data.choices?.[0]?.message?.content || data.reply || data.response || "";
      if (reply && reply.trim()) {
        return { text: reply.trim(), latencyMs: Date.now() - startTime, model: "Brain 2: Gemma-12B" };
      }
    }
    throw new Error(`Brain 2 returned HTTP ${res?.status || "error"}`);
  } catch (err: any) {
    clearTimeout(timeoutId);
    markBrainOffline("brain2", true, env);
    throw err;
  }
}

/**
 * Universal Non-Streaming Chat Orchestrator.
 * Strictly routes to active Brain 1 / Brain 2 with ZERO Cloudflare Edge AI fallback.
 */
export async function orchestrateChat(
  options: SteveChatOptions,
  env: any,
  systemPromptOverride?: string
): Promise<OrchestratedChatResult> {
  const startTime = Date.now();
  const db = env?.DB || env?.STEVE_DB;
  const [topology, customSkills] = await Promise.all([
    getBrainTopology(env),
    loadEnabledD1Skills(db),
  ]);

  const latestUserMsg = options.messages.filter((m) => m.role === "user").pop()?.content || "";
  const effectiveSystemPrompt = buildMasterSystemPrompt(
    BUILTIN_SKILLS,
    latestUserMsg,
    systemPromptOverride || options.systemOverride || "",
    customSkills
  );

  const isComplex = isComplexTask(latestUserMsg);

  const makeFollowup = (brainId: "brain1" | "brain2") => async (msgs: ChatMessage[]) => {
    const res =
      brainId === "brain1"
        ? await queryBrain1(topology.brain1.url, msgs, options, effectiveSystemPrompt, undefined, env)
        : await queryBrain2(topology.brain2.url, msgs, options, effectiveSystemPrompt, undefined, env);
    return res.text;
  };

  const finalize = async (
    initialText: string,
    model: string,
    brainProvider: string,
    modelsUsed: string[],
    runFollowup?: (msgs: ChatMessage[]) => Promise<string>
  ): Promise<OrchestratedChatResult> => {
    const seenSignatures = new Set<string>();
    const allExecutions: ToolExecutionResult[] = [];
    const transcriptMsgs: ChatMessage[] = [...options.messages];
    let currentRaw = initialText;
    let combinedCleanParts: string[] = [];

    for (let hop = 1; hop <= MAX_AUTONOMOUS_HOPS; hop++) {
      const toolRun = await runAutonomousToolLoop(
        currentRaw,
        env,
        db,
        model,
        latestUserMsg,
        options.sessionId,
        seenSignatures
      );
      allExecutions.push(...toolRun.toolExecutions);
      const stepClean = stripInternalTags(toolRun.finalText);
      if (stepClean) combinedCleanParts.push(stepClean);

      if (!runFollowup || !shouldContinueAutonomousHop(currentRaw, toolRun.toolExecutions, hop)) {
        break;
      }

      transcriptMsgs.push({ role: "assistant", content: currentRaw });
      transcriptMsgs.push({
        role: "user",
        content: formatToolObservationPrompt(toolRun.toolExecutions, hop),
      });

      try {
        currentRaw = await runFollowup(transcriptMsgs);
        if (!currentRaw.trim()) break;
      } catch {
        break;
      }
    }

    const finalCleanReply = combinedCleanParts.join("\n\n").trim() || stripInternalTags(currentRaw) || currentRaw;
    return {
      text: currentRaw,
      reply: finalCleanReply,
      latencyMs: Date.now() - startTime,
      model,
      brainProvider,
      modelsUsed,
      toolExecutions: allExecutions,
      topologyMode: topology.mode,
    };
  };

  // 1. DUAL-BRAIN MODE
  if (topology.mode === "dual") {
    if (!isComplex) {
      const primaryBrainId: BrainId = topology.brain1.latencyMs <= topology.brain2.latencyMs ? "brain1" : "brain2";
      const fallbackBrainId: BrainId = primaryBrainId === "brain1" ? "brain2" : "brain1";

      try {
        const primaryRes = primaryBrainId === "brain1"
          ? await queryBrain1(topology.brain1.url, options.messages, options, effectiveSystemPrompt, undefined, env)
          : await queryBrain2(topology.brain2.url, options.messages, options, effectiveSystemPrompt, undefined, env);

        return await finalize(
          primaryRes.text,
          `🧠 Dual-Brain (Fast Path: ${primaryRes.model})`,
          `dual-fast:${primaryBrainId}`,
          [primaryRes.model],
          makeFollowup(primaryBrainId)
        );
      } catch (primaryErr: any) {
        console.warn(`[ORCHESTRATOR] Primary brain (${primaryBrainId}) failed, failing over to ${fallbackBrainId}:`, primaryErr?.message);
        const fallbackRes = fallbackBrainId === "brain1"
          ? await queryBrain1(topology.brain1.url, options.messages, options, effectiveSystemPrompt, undefined, env)
          : await queryBrain2(topology.brain2.url, options.messages, options, effectiveSystemPrompt, undefined, env);

        return await finalize(
          fallbackRes.text,
          `🧠 Dual-Brain (Failover: ${fallbackRes.model})`,
          `dual-failover:${fallbackBrainId}`,
          [fallbackRes.model],
          makeFollowup(fallbackBrainId)
        );
      }
    }

    // Parallel Specialist Synthesis for complex tasks
    try {
      const [b1Result, b2Result] = await Promise.allSettled([
        queryBrain1(topology.brain1.url, options.messages, options, effectiveSystemPrompt, undefined, env),
        queryBrain2(topology.brain2.url, options.messages, options, effectiveSystemPrompt, undefined, env),
      ]);

      const b1Ok = b1Result.status === "fulfilled";
      const b2Ok = b2Result.status === "fulfilled";

      if (b1Ok && b2Ok) {
        const b1 = b1Result.value;
        const b2 = b2Result.value;
        const b1HasTools = b1.text.includes("<tool_call") || b1.text.includes("filepath:");
        const b2HasTools = b2.text.includes("<tool_call") || b2.text.includes("filepath:");
        const useB2 = !((b1HasTools && !b2HasTools) || (!b2HasTools && b1.text.length >= b2.text.length));
        const combinedText = useB2 ? b2.text : b1.text;

        return await finalize(
          combinedText,
          "🧠 Dual-Brain: Qwythos-9B + Gemma-12B (Parallel Consensus)",
          "dual-consensus:qwythos9b+gemma4",
          ["Qwythos-9B-Claude-Mythos-5-1M", "Gemma-4-12b-it"],
          makeFollowup(useB2 ? "brain2" : "brain1")
        );
      } else if (b1Ok) {
        return await finalize(
          b1Result.value.text,
          "🧠 Brain 1: Qwythos-9B-Mythos",
          "colab:qwythos-9b-claude-mythos",
          ["Qwythos-9B-Claude-Mythos-5-1M"],
          makeFollowup("brain1")
        );
      } else if (b2Ok) {
        return await finalize(
          b2Result.value.text,
          "🧠 Brain 2: Gemma-12B",
          "local:gemma-4-12b",
          ["Gemma-4-12b-it"],
          makeFollowup("brain2")
        );
      }
    } catch (dualErr: any) {
      console.warn("[ORCHESTRATOR] Parallel dual-brain query error:", dualErr?.message);
    }
  }

  // 2. ONLY BRAIN 1 ACTIVE (QWYTHOS-9B)
  if (topology.mode === "brain1_only" || topology.brain1.online) {
    try {
      const res = await queryBrain1(topology.brain1.url, options.messages, options, effectiveSystemPrompt, undefined, env);
      return await finalize(
        res.text,
        "🧠 Brain 1: Qwythos-9B-Mythos (Single-Brain Mode)",
        "colab:qwythos-9b-claude-mythos",
        ["Qwythos-9B-Claude-Mythos-5-1M"],
        makeFollowup("brain1")
      );
    } catch (err: any) {
      console.warn("[ORCHESTRATOR] Single-brain Brain 1 failed:", err?.message);
    }
  }

  // 3. ONLY BRAIN 2 ACTIVE (GEMMA-12B)
  if (topology.mode === "brain2_only" || topology.brain2.online) {
    try {
      const res = await queryBrain2(topology.brain2.url, options.messages, options, effectiveSystemPrompt, undefined, env);
      return await finalize(
        res.text,
        "🧠 Brain 2: Gemma-12B (Single-Brain Mode)",
        "local:gemma-4-12b",
        ["Gemma-4-12b-it"],
        makeFollowup("brain2")
      );
    } catch (err: any) {
      console.warn("[ORCHESTRATOR] Single-brain Brain 2 failed:", err?.message);
    }
  }

  // NO Cloudflare Edge AI fallback. Honest diagnostic error so caller returns clean 503.
  const err: any = new Error(
    "Both Brain 1 (Colab Qwythos-9B) and Brain 2 (Laptop Gemma-12B) are currently offline or unreachable. Turn on your laptop engine or Colab notebook to run live inference."
  );
  err.offline = true;
  err.status = 503;
  throw err;
}

/**
 * Helper: Extract text deltas cleanly from an OpenAI/Steve SSE chunk line.
 */
function extractDeltaFromSseLine(line: string): { delta: string; done: boolean } {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.startsWith("data:")) return { delta: "", done: false };
  const payloadStr = trimmed.slice(5).trim();
  if (payloadStr === "[DONE]") return { delta: "", done: true };
  try {
    const parsed = JSON.parse(payloadStr);
    const delta =
      (parsed.type === "token" ? parsed.content : null) ||
      parsed.choices?.[0]?.delta?.content ||
      parsed.choices?.[0]?.text ||
      parsed.response ||
      parsed.token ||
      "";
    return { delta: typeof delta === "string" ? delta : "", done: false };
  } catch {
    return { delta: "", done: false };
  }
}

export interface StreamCompletionMeta {
  fullText: string;
  thought: string;
  cleanReply: string;
  brainProvider: string;
  latencyMs: number;
  toolExecutions: ToolExecutionResult[];
}

/**
 * Creates a streaming Response for SSE token events.
 * Strictly routes to active Brain 1 / Brain 2 with ZERO Cloudflare Edge AI fallback.
 */
export async function orchestrateChatStream(
  options: SteveChatOptions,
  env: any,
  systemPromptOverride?: string,
  onComplete?: (meta: StreamCompletionMeta) => Promise<void> | void
): Promise<Response> {
  const startTime = Date.now();
  const db = env?.DB || env?.STEVE_DB;
  const [topology, customSkills] = await Promise.all([
    getBrainTopology(env),
    loadEnabledD1Skills(db),
  ]);
  const latestUserMsg = options.messages.filter((m) => m.role === "user").pop()?.content || "";
  const effectiveSystemPrompt = buildMasterSystemPrompt(
    BUILTIN_SKILLS,
    latestUserMsg,
    systemPromptOverride || options.systemOverride || "",
    customSkills
  );

  const isComplex = isComplexTask(latestUserMsg);
  const encoder = new TextEncoder();
  const { oaiMessages, primaryImage, allImages } = prepareMessagesAndImages(options.messages, effectiveSystemPrompt, options);

  // Helper to open upstream SSE stream to a given brain endpoint with fast connect timeout
  const openUpstreamStream = async (
    brainId: BrainId,
    url: string,
    messagesOverride?: { role: string; content: string }[]
  ): Promise<Response | null> => {
    if (!url || url.includes("127.0.0.1") || url.includes("localhost")) return null;
    const cleanUrl = url.replace(/\/+$/, "");
    const payloadMsgs = messagesOverride || oaiMessages;

    const fetchWithConnectTimeout = async (endpoint: string, bodyObj: Record<string, any>): Promise<Response | null> => {
      const connectCtrl = new AbortController();
      const timer = setTimeout(() => connectCtrl.abort(), 18000);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": "Steve-DualBrain/4.5" },
          body: JSON.stringify(bodyObj),
          signal: connectCtrl.signal,
        });
        clearTimeout(timer);
        return res;
      } catch {
        clearTimeout(timer);
        return null;
      }
    };

    const res = await fetchWithConnectTimeout(`${cleanUrl}/v1/chat/completions`, {
      messages: payloadMsgs,
      max_tokens: options.maxTokens ?? 4096,
      temperature: options.temperature ?? 0.65,
      stream: true,
      image: primaryImage,
      images: allImages.slice(0, 4),
    });
    if (res) {
      if (res.status === 530 || res.status === 502 || res.status === 503) {
        markBrainOffline(brainId, true, env);
        return null;
      }
      if (res.ok && res.body) return res;
    } else {
      markBrainOffline(brainId, true, env);
    }

    // Fallback for Brain 2: /api/chat/stream
    if (brainId === "brain2") {
      const res2 = await fetchWithConnectTimeout(`${cleanUrl}/api/chat/stream`, {
        messages: payloadMsgs,
        max_tokens: options.maxTokens ?? 4096,
        temperature: options.temperature ?? 0.65,
        image: primaryImage,
        images: allImages.slice(0, 4),
      });
      if (res2) {
        if (res2.status === 530 || res2.status === 502 || res2.status === 503) {
          markBrainOffline("brain2", true, env);
          return null;
        }
        if (res2.ok && res2.body) return res2;
      } else {
        markBrainOffline("brain2", true, env);
      }
    }

    return null;
  };

  // Determine candidate brains based on live topology
  let targetBrainId: BrainId | null = null;
  let targetUrl = "";
  let activeModels: string[] = [];
  let providerName = "offline";

  if (topology.mode === "dual") {
    if (!isComplex) {
      targetBrainId = topology.brain1.latencyMs <= topology.brain2.latencyMs ? "brain1" : "brain2";
      targetUrl = targetBrainId === "brain1" ? topology.brain1.url : topology.brain2.url;
      activeModels = targetBrainId === "brain1" ? ["Qwythos-9B-Claude-Mythos-5-1M"] : ["Gemma-4-12b-it"];
      providerName = `dual-fast:${targetBrainId}`;
    } else {
      targetBrainId = "brain1";
      targetUrl = topology.brain1.url;
      activeModels = ["Qwythos-9B-Claude-Mythos-5-1M", "Gemma-4-12b-it"];
      providerName = "dual-consensus:qwythos9b+gemma4";
    }
  } else if (topology.mode === "brain1_only") {
    targetBrainId = "brain1";
    targetUrl = topology.brain1.url;
    activeModels = ["Qwythos-9B-Claude-Mythos-5-1M"];
    providerName = "colab:qwythos-9b-claude-mythos";
  } else if (topology.mode === "brain2_only") {
    targetBrainId = "brain2";
    targetUrl = topology.brain2.url;
    activeModels = ["Gemma-4-12b-it"];
    providerName = "local:gemma-4-12b";
  }

  let upstream: Response | null = null;
  if (targetBrainId && targetUrl) {
    upstream = await openUpstreamStream(targetBrainId, targetUrl);

    if (!upstream && topology.mode === "dual") {
      const failoverId: BrainId = targetBrainId === "brain1" ? "brain2" : "brain1";
      const failoverUrl = failoverId === "brain1" ? topology.brain1.url : topology.brain2.url;
      console.warn(`[ORCHESTRATOR-STREAM] ${targetBrainId} failed, failing over to ${failoverId}`);
      upstream = await openUpstreamStream(failoverId, failoverUrl);
      if (upstream) {
        targetBrainId = failoverId;
        providerName = failoverId === "brain1" ? "colab:qwythos-9b-claude-mythos" : "local:gemma-4-12b";
        activeModels = failoverId === "brain1" ? ["Qwythos-9B-Claude-Mythos-5-1M"] : ["Gemma-4-12b-it"];
      }
    }
  }

  // Shared reader for one upstream SSE/JSON hop
  const readHopStream = async (
    resp: Response,
    emitToken: (tok: string) => void
  ): Promise<string> => {
    if (!resp.body) return "";
    const contentType = (resp.headers.get("content-type") || "").toLowerCase();
    const reader = resp.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let rawLineBuffer = "";
    let extracted = "";

    if (contentType.includes("application/json")) {
      let fullJsonRaw = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        fullJsonRaw += decoder.decode(value, { stream: true });
      }
      fullJsonRaw += decoder.decode();
      try {
        const parsed: any = JSON.parse(fullJsonRaw);
        const jsonReply = parsed?.choices?.[0]?.message?.content || parsed?.reply || parsed?.response || "";
        if (jsonReply) {
          extracted = String(jsonReply);
          emitToken(extracted);
        }
      } catch {
        if (fullJsonRaw.trim()) {
          extracted = fullJsonRaw.trim();
          emitToken(extracted);
        }
      }
      return extracted;
    }

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      rawLineBuffer += decoder.decode(value, { stream: true });
      const lines = rawLineBuffer.split("\n");
      rawLineBuffer = lines.pop() || "";

      for (const line of lines) {
        const { delta, done: isDoneLine } = extractDeltaFromSseLine(line);
        if (delta) {
          extracted += delta;
          emitToken(delta);
        }
        if (isDoneLine) break;
      }
    }

    if (rawLineBuffer.trim()) {
      const { delta } = extractDeltaFromSseLine(rawLineBuffer);
      if (delta) {
        extracted += delta;
        emitToken(delta);
      } else if (!extracted && rawLineBuffer.trim().startsWith("{")) {
        try {
          const parsed: any = JSON.parse(rawLineBuffer.trim());
          const jsonReply = parsed?.choices?.[0]?.message?.content || parsed?.reply || parsed?.response || "";
          if (jsonReply) {
            extracted = String(jsonReply);
            emitToken(extracted);
          }
        } catch {}
      }
    }
    return extracted;
  };

  // If streaming succeeded on active brain(s) — execute 1..6 autonomous hops cleanly
  if (upstream && upstream.body && targetBrainId) {
    const initialResp = upstream;
    const activeId = targetBrainId;
    const activeUrl = targetUrl;

    const transformStream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "brain_status",
              mode: topology.mode,
              activeBrain: activeId,
              provider: providerName,
              models: activeModels,
            })}\n\n`
          )
        );

        const allExecutions: ToolExecutionResult[] = [];
        const seenSignatures = new Set<string>();
        const conversationMsgs: { role: string; content: string }[] = [...oaiMessages];
        const combinedRawParts: string[] = [];
        const combinedCleanParts: string[] = [];

        try {
          let currentResp: Response | null = initialResp;

          for (let hop = 1; hop <= MAX_AUTONOMOUS_HOPS; hop++) {
            if (!currentResp) break;
            const hopRaw = await readHopStream(currentResp, (tok) => {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "token", content: tok })}\n\n`));
            });
            combinedRawParts.push(hopRaw);

            let hopExecs: ToolExecutionResult[] = [];
            let hopModifiedText = hopRaw;
            try {
              const toolRun = await runAutonomousToolLoop(
                hopRaw,
                env,
                db,
                providerName,
                latestUserMsg,
                options.sessionId,
                seenSignatures
              );
              hopModifiedText = toolRun.finalText;
              hopExecs = toolRun.toolExecutions;
              allExecutions.push(...hopExecs);

              for (const exec of hopExecs) {
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({
                      type: "tool_result",
                      hop,
                      tool: exec.tool,
                      result: exec.output,
                      formattedSummary: exec.formattedSummary,
                      success: exec.status === "success",
                    })}\n\n`
                  )
                );

                if (exec.tool === "set_conversation_language" && exec.status === "success" && exec.output?.language) {
                  controller.enqueue(
                    encoder.encode(
                      `data: ${JSON.stringify({
                        type: "language_changed",
                        language: exec.output.language,
                        label: exec.output.label,
                        persisted: Boolean(exec.output.persisted),
                      })}\n\n`
                    )
                  );
                }
              }
            } catch (toolErr) {
              console.warn("[ORCHESTRATOR-STREAM] Post-stream tool execution notice:", toolErr);
            }

            const hopClean = stripInternalTags(hopModifiedText);
            if (hopClean) combinedCleanParts.push(hopClean);

            if (!shouldContinueAutonomousHop(hopRaw, hopExecs, hop)) {
              break;
            }

            const lastTools = hopExecs.map((e) => e.tool).join(", ");
            const hopActionLabel =
              lastTools.includes("device_scan") || lastTools.includes("plugged_devices")
                ? "Inspecting plugged devices & hardware bridge"
                : lastTools.includes("diagnose")
                ? "Diagnosing & repairing software environment"
                : lastTools.includes("install") || lastTools.includes("deploy_or_install")
                ? "Deploying package onto target device"
                : lastTools.includes("wsl") || lastTools.includes("linux") || lastTools.includes("terminal")
                ? "Evaluating Linux/WSL & terminal output"
                : lastTools.includes("browser_")
                ? "Inspecting Chrome DOM, network & visual state"
                : `Processing ${hopExecs.length} tool observation(s)`;

            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "thought",
                  content: `Hop ${hop + 1}/${MAX_AUTONOMOUS_HOPS}: ${hopActionLabel} via ${activeId}...`,
                })}\n\n`
              )
            );

            conversationMsgs.push({ role: "assistant", content: hopRaw });
            conversationMsgs.push({
              role: "user",
              content: formatToolObservationPrompt(hopExecs, hop),
            });

            currentResp = await openUpstreamStream(activeId, activeUrl, conversationMsgs);
            if (!currentResp && topology.mode === "dual") {
              const failoverId: BrainId = activeId === "brain1" ? "brain2" : "brain1";
              const failoverUrl = failoverId === "brain1" ? topology.brain1.url : topology.brain2.url;
              currentResp = await openUpstreamStream(failoverId, failoverUrl, conversationMsgs);
            }
          }
        } catch (pipeErr) {
          console.warn("[ORCHESTRATOR-STREAM] Stream pipe error:", pipeErr);
        } finally {
          const finalRaw = combinedRawParts.join("\n\n");
          const thoughtMatch = finalRaw.match(/<thought>([\s\S]*?)<\/thought>/i);
          const thought = thoughtMatch ? thoughtMatch[1].trim() : "";
          const cleanReply = combinedCleanParts.join("\n\n").trim() || stripInternalTags(finalRaw);

          if (onComplete) {
            try {
              await onComplete({
                fullText: finalRaw,
                thought,
                cleanReply: cleanReply || finalRaw,
                brainProvider: providerName,
                latencyMs: Date.now() - startTime,
                toolExecutions: allExecutions,
              });
            } catch (cbErr) {
              console.warn("[ORCHESTRATOR-STREAM] onComplete hook notice:", cbErr);
            }
          }

          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        }
      },
    });

    return new Response(transformStream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "Access-Control-Allow-Origin": "*",
        "X-Brain-Provider": providerName,
        "X-Brain-Topology": topology.mode,
      },
    });
  }

  // Fallback to non-streaming query on whichever active brain is online (only if stream endpoint isn't implemented on a brain, NOT Workers AI!)
  if (topology.mode !== "offline") {
    try {
      const nonStreamRes = await orchestrateChat(options, env, systemPromptOverride);
      const bodyStream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                type: "brain_status",
                mode: topology.mode,
                provider: nonStreamRes.brainProvider,
                models: nonStreamRes.modelsUsed,
              })}\n\n`
            )
          );
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "token", content: nonStreamRes.text })}\n\n`)
          );
          for (const exec of nonStreamRes.toolExecutions) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  type: "tool_result",
                  tool: exec.tool,
                  result: exec.output,
                  formattedSummary: exec.formattedSummary,
                  success: exec.status === "success",
                })}\n\n`
              )
            );
          }
          if (onComplete) {
            const thoughtMatch = nonStreamRes.text.match(/<thought>([\s\S]*?)<\/thought>/i);
            await onComplete({
              fullText: nonStreamRes.text,
              thought: thoughtMatch ? thoughtMatch[1].trim() : "",
              cleanReply: nonStreamRes.reply,
              brainProvider: nonStreamRes.brainProvider,
              latencyMs: nonStreamRes.latencyMs,
              toolExecutions: nonStreamRes.toolExecutions,
            });
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });

      return new Response(bodyStream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Access-Control-Allow-Origin": "*",
          "X-Brain-Provider": nonStreamRes.brainProvider,
          "X-Brain-Topology": topology.mode,
        },
      });
    } catch {}
  }

  // ZERO Cloudflare Edge AI fallback — honest 503 diagnostic for offline brains
  return new Response(
    JSON.stringify({
      error:
        "Both Brain 1 (Colab Qwythos-9B) and Brain 2 (Laptop Gemma-12B) are currently offline. Please start your laptop engine or Colab server.",
      offline: true,
      topology,
    }),
    {
      status: 503,
      headers: {
        "Content-Type": "application/json",
        "X-Steve-Offline": "true",
        "X-Brain-Provider": "offline",
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}
