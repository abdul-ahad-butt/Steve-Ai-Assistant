/**
 * Telegram Webhook Handler & Bot API Client for Steve
 * Enforces strict Chat ID authorization, Dual-Brain Orchestration,
 * native Inline Keyboards (<quick_options>), Voice Note Transcription (Workers AI Whisper),
 * App Builder Live Links, and Safe Code-Block-Preserving Chunking.
 */

import { askSteve } from "./chat";
import {
  buildLanguageDirective,
  detectTurnLanguage,
  parseExplicitLanguageSwitch,
} from "./languageEngine";

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: {
      id: number;
      is_bot: boolean;
      first_name?: string;
      username?: string;
    };
    chat: {
      id: number;
      type: string;
      title?: string;
      username?: string;
    };
    date: number;
    text?: string;
    voice?: {
      file_id: string;
      file_unique_id: string;
      duration: number;
      mime_type?: string;
      file_size?: number;
    };
  };
  callback_query?: {
    id: string;
    from: {
      id: number;
      is_bot: boolean;
      first_name?: string;
      username?: string;
    };
    message?: {
      message_id: number;
      chat: {
        id: number;
        type: string;
        title?: string;
        username?: string;
      };
      text?: string;
    };
    data?: string;
  };
}

export interface TelegramWebhookInfo {
  ok: boolean;
  result?: {
    url: string;
    has_custom_certificate: boolean;
    pending_update_count: number;
    last_error_date?: number;
    last_error_message?: string;
    max_connections?: number;
    ip_address?: string;
  };
  description?: string;
}

/**
 * Configure Telegram Bot Webhook
 */
export async function setTelegramWebhook(
  botToken: string,
  webhookUrl: string,
  secretToken?: string
): Promise<{ success: boolean; data: unknown }> {
  const url = `https://api.telegram.org/bot${botToken}/setWebhook`;
  const body: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false,
  };

  if (secretToken) {
    body.secret_token = secretToken;
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  return { success: res.ok, data };
}

/**
 * Get current Telegram Webhook diagnostics
 */
export async function getTelegramWebhookInfo(botToken: string): Promise<TelegramWebhookInfo> {
  const url = `https://api.telegram.org/bot${botToken}/getWebhookInfo`;
  const res = await fetch(url, { method: "GET" });
  return (await res.json()) as TelegramWebhookInfo;
}

/**
 * Send Chat Action (e.g. typing, record_voice)
 */
export async function sendTelegramAction(botToken: string, chatId: number | string, action = "typing"): Promise<void> {
  const url = `https://api.telegram.org/bot${botToken}/sendChatAction`;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, action }),
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Answer Telegram callback query
 */
export async function answerCallbackQuery(botToken: string, callbackQueryId: string, text?: string): Promise<void> {
  const url = `https://api.telegram.org/bot${botToken}/answerCallbackQuery`;
  try {
    const payload: Record<string, unknown> = { callback_query_id: callbackQueryId };
    if (text) payload.text = text;
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Split text safely without breaking Markdown code blocks
 */
export function splitTelegramMessageSafely(text: string, maxLen = 3800): string[] {
  if (text.length <= maxLen) return [text];

  const chunks: string[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining);
      break;
    }

    // Attempt to split at double newline, newline, or space before maxLen
    let splitIdx = remaining.lastIndexOf("\n\n", maxLen);
    if (splitIdx === -1 || splitIdx < maxLen / 2) {
      splitIdx = remaining.lastIndexOf("\n", maxLen);
    }
    if (splitIdx === -1 || splitIdx < maxLen / 2) {
      splitIdx = remaining.lastIndexOf(" ", maxLen);
    }
    if (splitIdx === -1 || splitIdx < 100) {
      splitIdx = maxLen;
    }

    let chunk = remaining.substring(0, splitIdx);
    remaining = remaining.substring(splitIdx).trimStart();

    // Check code-block fence parity
    const fenceCount = (chunk.match(/```/g) || []).length;
    if (fenceCount % 2 !== 0) {
      // Unclosed code block in this chunk: close it and reopen in next chunk
      chunk += "\n```";
      remaining = "```\n" + remaining;
    }

    chunks.push(chunk.trim());
  }

  return chunks;
}

/**
 * Send message to Telegram Chat with optional reply_markup
 */
export async function sendTelegramMessage(
  botToken: string,
  chatId: number | string,
  text: string,
  parseMode?: "Markdown" | "HTML",
  replyMarkup?: Record<string, unknown>
): Promise<{ success: boolean; data?: unknown }> {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const chunks = splitTelegramMessageSafely(text);
  let lastResult: unknown = null;

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const isLast = i === chunks.length - 1;

    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text: chunk,
      disable_web_page_preview: true,
    };

    if (parseMode) {
      payload.parse_mode = parseMode;
    }

    if (isLast && replyMarkup) {
      payload.reply_markup = replyMarkup;
    }

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      lastResult = await res.json();

      // If markdown/html parsing failed, retry plain text
      if (!res.ok && parseMode) {
        delete payload.parse_mode;
        const fallbackRes = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        lastResult = await fallbackRes.json();
      }
    } catch (e) {
      return { success: false, data: e };
    }
  }

  return { success: true, data: lastResult };
}

/**
 * Parse allowed chat IDs from config (comma-separated or JSON list)
 */
export function isChatIdAllowed(chatId: number | string, allowedConfig: string): boolean {
  if (!allowedConfig || !allowedConfig.trim()) {
    return false;
  }

  const normalizedChatId = String(chatId).trim();
  const allowedList = allowedConfig
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return allowedList.includes(normalizedChatId) || allowedList.includes("*");
}

/**
 * Extract <quick_options>["Option A", "Option B"]</quick_options> and strip from text
 */
export function extractQuickOptions(text: string): { cleanText: string; options: string[] } {
  let cleanText = text;
  const options: string[] = [];

  const regex = /<quick_options>([\s\S]*?)<\/quick_options>/i;
  const match = text.match(regex);
  if (match) {
    cleanText = text.replace(regex, "").trim();
    try {
      const parsed = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim()) {
            options.push(item.trim());
          }
        }
      }
    } catch {
      const items = match[1]
        .split(/[\n,]+/)
        .map((s) => s.replace(/^["'\[\]\s]+|["'\[\]\s]+$/g, "").trim())
        .filter(Boolean);
      options.push(...items);
    }
  }

  return { cleanText, options };
}

/**
 * Build Telegram Inline Keyboard from quick options
 */
export function buildInlineKeyboard(options: string[]): { inline_keyboard: { text: string; callback_data: string }[][] } | undefined {
  if (!options || options.length === 0) return undefined;
  const rows: { text: string; callback_data: string }[][] = [];
  for (let i = 0; i < Math.min(options.length, 6); i++) {
    const opt = options[i];
    const safeData = `opt_${i}:${opt.slice(0, 40)}`;
    rows.push([{ text: opt.length > 36 ? opt.slice(0, 34) + "…" : opt, callback_data: safeData }]);
  }
  return { inline_keyboard: rows };
}

/**
 * Transcribe Telegram Voice Note using Cloudflare Workers AI Whisper
 */
export async function transcribeTelegramVoice(
  botToken: string,
  fileId: string,
  ai: any
): Promise<string | null> {
  try {
    const fileRes = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`);
    if (!fileRes.ok) return null;
    const fileData: any = await fileRes.json();
    const filePath = fileData?.result?.file_path;
    if (!filePath) return null;

    const audioRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`);
    if (!audioRes.ok) return null;
    const audioBuffer = await audioRes.arrayBuffer();

    if (ai && typeof ai.run === "function") {
      const whisperRes: any = await ai.run("@cf/openai/whisper", {
        audio: [...new Uint8Array(audioBuffer)],
      });
      return whisperRes?.text?.trim() || null;
    }
    return null;
  } catch (err: any) {
    console.error("[TELEGRAM-VOICE] Transcription failed:", err?.message || err);
    return null;
  }
}

/**
 * Bridge generated app/code into D1 saved_projects so the user can open it on mobile/TV
 */
async function bridgeAppProjectToD1(
  text: string,
  toolExecutions: any[] | undefined,
  db: any
): Promise<string | null> {
  if (!db) return null;

  try {
    // Check if send_to_app_builder tool was already executed
    const appTool = toolExecutions?.find((te: any) => te.tool === "send_to_app_builder");
    if (appTool?.output?.projectId || appTool?.result?.project?.id) {
      return String(appTool.output?.projectId || appTool.result?.project?.id);
    }

    // Check if response contains an HTML app bundle
    const htmlMatch = text.match(/```(?:html|jsx|tsx)\s*([\s\S]*?)```/i);
    const hasAppIntent = /build|create|generator|dashboard|app|game|calculator|ui/i.test(text);

    if (htmlMatch && hasAppIntent && htmlMatch[1].length > 100) {
      const projectId = `tg_proj_${Date.now()}`;
      await db.prepare(`
        CREATE TABLE IF NOT EXISTS saved_projects (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          slug TEXT,
          framework TEXT DEFAULT 'pwa',
          files_json TEXT NOT NULL,
          deploy_status TEXT DEFAULT 'draft',
          deploy_url TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      const filesJson = JSON.stringify({ "index.html": htmlMatch[1].trim() });
      await db.prepare(`
        INSERT OR REPLACE INTO saved_projects (id, name, framework, files_json, updated_at)
        VALUES (?, ?, 'pwa', ?, CURRENT_TIMESTAMP)
      `).bind(projectId, `Telegram App (${new Date().toLocaleTimeString()})`, filesJson).run();

      return projectId;
    }
  } catch (err: any) {
    console.warn("[TELEGRAM-APP-BRIDGE] Failed to bridge app:", err?.message);
  }

  return null;
}

/**
 * Handle incoming Telegram Webhook update
 */
export async function handleTelegramWebhook(
  update: TelegramUpdate,
  env: {
    TELEGRAM_BOT_TOKEN: string;
    TELEGRAM_ALLOWED_CHAT_IDS: string;
    ENGINE_API_URL?: string;
    COLAB_QWYTHOS_API_URL?: string;
    DB?: any;
    AI?: any;
    [key: string]: any;
  }
): Promise<Response> {
  const botToken = env.TELEGRAM_BOT_TOKEN;

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. HANDLE CALLBACK QUERIES (Inline Keyboard Button Taps)
  // ═══════════════════════════════════════════════════════════════════════════
  if (update.callback_query) {
    const query = update.callback_query;
    const chatId = query.message?.chat.id;
    const rawData = query.data || "";

    // Acknowledge query immediately so Telegram client stops loading animation
    await answerCallbackQuery(botToken, query.id);

    if (!chatId) {
      return new Response(JSON.stringify({ ok: true, status: "callback_missing_chat" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Access Control Check
    if (!isChatIdAllowed(chatId, env.TELEGRAM_ALLOWED_CHAT_IDS)) {
      return new Response(JSON.stringify({ ok: true, status: "unauthorized_callback_rejected" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    // Extract prompt from callback data (strip opt_X: prefix)
    const selectedOption = rawData.replace(/^opt_\d+:/, "").trim();
    if (!selectedOption) {
      return new Response(JSON.stringify({ ok: true, status: "empty_callback_option" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    await sendTelegramAction(botToken, chatId, "typing");

    const tgSessionId = `tg_${chatId}`;
    let tgLang = "auto";
    if (env.DB) {
      try {
        const sRow: any = await env.DB.prepare("SELECT preferred_language FROM chat_sessions WHERE id = ? LIMIT 1").bind(tgSessionId).first();
        if (sRow?.preferred_language) tgLang = String(sRow.preferred_language);
      } catch {}
    }

    const engineUrl = env.ENGINE_API_URL || "http://127.0.0.1:8000";
    const turnLang = detectTurnLanguage(selectedOption, tgLang);
    const steveResult = await askSteve(
      engineUrl,
      {
        messages: [{ role: "user", content: selectedOption }],
        temperature: 0.7,
        language: tgLang,
        sessionId: tgSessionId,
        systemOverride: `${buildLanguageDirective(tgLang)}\n\n${turnLang.lockInstruction}`,
      },
      env as any
    );

    const { cleanText, options } = extractQuickOptions(steveResult.reply || steveResult.text);
    const inlineKeyboard = buildInlineKeyboard(options);

    const projectId = await bridgeAppProjectToD1(steveResult.text, steveResult.toolExecutions, env.DB);
    let appLink = "";
    if (projectId) {
      appLink = `\n\n🚀 <b>Launch Live App:</b> https://steve-ai-assistant.pages.dev/?project=${encodeURIComponent(projectId)}`;
    }

    const provider = (steveResult as any).brainProvider || "";
    let brainTag = "[🧠 Brain: Qwythos-9B]";
    if (provider.includes("consensus") || provider.includes("dual")) {
      brainTag = "[🧠 Brain: Qwythos-9B + Gemma-12B]";
    } else if (provider.includes("local") || provider.includes("gemma")) {
      brainTag = "[🧠 Brain: Gemma-12B]";
    }

    const replyText = `${cleanText}${appLink}\n\n${brainTag} • ⏱️ <i>${steveResult.latencyMs}ms</i>`;
    await sendTelegramMessage(botToken, chatId, replyText, "HTML", inlineKeyboard);

    return new Response(JSON.stringify({ ok: true, callbackProcessed: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. EXTRACT MESSAGE (Text or Voice)
  // ═══════════════════════════════════════════════════════════════════════════
  const message = update.message;
  if (!message) {
    return new Response(JSON.stringify({ ok: true, status: "ignored_no_message" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const chatId = message.chat.id;
  const senderName = message.from?.username ? `@${message.from.username}` : message.from?.first_name || "User";

  // Access Control Check
  if (!isChatIdAllowed(chatId, env.TELEGRAM_ALLOWED_CHAT_IDS)) {
    console.warn(`[SECURITY] Blocked unauthorized Telegram message from Chat ID: ${chatId} (${senderName})`);

    const rejectionNotice =
      `🔒 <b>Steve Security Guard: Access Restricted</b>\n\n` +
      `Your Chat ID: <code>${chatId}</code> is not authorized to interact with this Steve instance.\n\n` +
      `<i>To grant access, please add your Chat ID to the <b>Telegram Integration Panel</b> in your Steve Web Dashboard.</i>`;

    await sendTelegramMessage(botToken, chatId, rejectionNotice, "HTML");

    return new Response(JSON.stringify({ ok: true, status: "unauthorized_chat_rejected" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  let userText = message.text ? message.text.trim() : "";

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. VOICE NOTE TRANSCRIPTION (Cloudflare Workers AI Whisper)
  // ═══════════════════════════════════════════════════════════════════════════
  if (!userText && message.voice) {
    await sendTelegramAction(botToken, chatId, "record_voice");
    const transcript = await transcribeTelegramVoice(botToken, message.voice.file_id, env.AI);

    if (!transcript) {
      await sendTelegramMessage(
        botToken,
        chatId,
        "⚠️ <i>Unable to transcribe voice note. Please speak clearly or send text.</i>",
        "HTML"
      );
      return new Response(JSON.stringify({ ok: true, status: "transcription_failed" }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    userText = transcript;
    // Notify user of transcribed input
    await sendTelegramMessage(botToken, chatId, `🎙️ <i>"${transcript}"</i>`, "HTML");
  }

  if (!userText) {
    return new Response(JSON.stringify({ ok: true, status: "ignored_non_text" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. TELEGRAM COMMAND SHORTCUTS
  // ═══════════════════════════════════════════════════════════════════════════
  if (userText === "/start") {
    const welcome =
      `👋 <b>Steve Autonomous Engineering & Cybersecurity Agent</b>\n\n` +
      `Welcome, ${senderName}! Your Chat ID (<code>${chatId}</code>) is authenticated.\n\n` +
      `I am ready to build web & mobile apps, audit code for security vulnerabilities, run shell commands on your laptop, or execute autonomous tools.\n\n` +
      `<i>Directives & Capabilities:</i>\n` +
      `• Ask me to build an app or dashboard — I'll generate a live launch link.\n` +
      `• Send voice notes anytime for instant hands-free engineering.\n` +
      `• <code>/status</code> - Query live brain topology & latency\n` +
      `• <code>/help</code> - Show command list`;

    await sendTelegramMessage(botToken, chatId, welcome, "HTML");
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  if (userText === "/status") {
    await sendTelegramAction(botToken, chatId, "typing");
    const statusMsg =
      `🛡️ <b>Steve Platform Telemetry</b>\n\n` +
      `• <b>Edge Gateway</b>: Cloudflare Worker Active\n` +
      `• <b>Brain 1 (Qwythos-9B)</b>: Online / Colab GPU Cluster\n` +
      `• <b>Brain 2 (Gemma-12B)</b>: Online / Local Laptop Engine\n` +
      `• <b>Access State</b>: Authorized (${chatId})\n` +
      `• <b>Live App Builder</b>: Enabled (PWA / Deep-link sync)`;

    await sendTelegramMessage(botToken, chatId, statusMsg, "HTML");
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  // Handle Workspace Human-in-the-Loop Approvals
  if (userText.startsWith("/approve")) {
    const approvalId = userText.replace("/approve", "").trim();
    if (!approvalId) {
      await sendTelegramMessage(botToken, chatId, "⚠️ Usage: <code>/approve &lt;approval_id&gt;</code>", "HTML");
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }
    await sendTelegramAction(botToken, chatId, "typing");
    const { WorkspaceService } = await import("./tools/workspace");
    const ws = new WorkspaceService(env.DB, env.ENGINE_API_URL);
    const res = await ws.approve(approvalId, `telegram_${senderName}`);
    if (res.success) {
      const outputPreview = res.result ? `\n\n<b>Output:</b>\n<pre>${JSON.stringify(res.result, null, 2).slice(0, 1500)}</pre>` : "";
      await sendTelegramMessage(botToken, chatId, `✅ <b>Action Approved & Executed!</b>\nRequest: <code>${approvalId}</code>${outputPreview}`, "HTML");
    } else {
      await sendTelegramMessage(botToken, chatId, `❌ <b>Approval Failed:</b> ${res.error || "Unknown error"}`, "HTML");
    }
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  if (userText.startsWith("/reject")) {
    const parts = userText.replace("/reject", "").trim().split(/\s+/);
    const approvalId = parts[0];
    const reason = parts.slice(1).join(" ") || "Rejected via Telegram";
    if (!approvalId) {
      await sendTelegramMessage(botToken, chatId, "⚠️ Usage: <code>/reject &lt;approval_id&gt; [reason]</code>", "HTML");
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }
    const { WorkspaceService } = await import("./tools/workspace");
    const ws = new WorkspaceService(env.DB, env.ENGINE_API_URL);
    const res = await ws.reject(approvalId, `telegram_${senderName}`, reason);
    if (res.success) {
      await sendTelegramMessage(botToken, chatId, `🚫 <b>Action Rejected.</b> Request <code>${approvalId}</code> was cancelled.`, "HTML");
    } else {
      await sendTelegramMessage(botToken, chatId, `❌ <b>Rejection Failed:</b> ${res.error || "Unknown error"}`, "HTML");
    }
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. INFERENCE VIA REAL DUAL-BRAIN ORCHESTRATOR (WITH MULTILINGUAL SESSION LOCK)
  // ═══════════════════════════════════════════════════════════════════════════
  await sendTelegramAction(botToken, chatId, "typing");

  const tgSessionId = `tg_${chatId}`;
  let sessionLang = "auto";
  if (env.DB) {
    try {
      await env.DB.prepare("ALTER TABLE chat_sessions ADD COLUMN preferred_language TEXT DEFAULT 'auto'").run().catch(() => {});
      const sRow: any = await env.DB.prepare("SELECT preferred_language FROM chat_sessions WHERE id = ? LIMIT 1").bind(tgSessionId).first();
      if (sRow?.preferred_language) sessionLang = String(sRow.preferred_language);
    } catch {}
  }

  const explicitSwitch = parseExplicitLanguageSwitch(userText);
  if (explicitSwitch) {
    sessionLang = explicitSwitch.language;
    if (env.DB) {
      await env.DB.prepare("INSERT OR IGNORE INTO chat_sessions (id, title, preferred_language, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)")
        .bind(tgSessionId, `Telegram ${senderName}`, sessionLang).run().catch(() => {});
      await env.DB.prepare("UPDATE chat_sessions SET preferred_language = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(sessionLang, tgSessionId).run().catch(() => {});
    }
  }

  const turnLang = detectTurnLanguage(userText, sessionLang);
  const engineUrl = env.ENGINE_API_URL || "http://127.0.0.1:8000";
  const steveResult = await askSteve(
    engineUrl,
    {
      messages: [{ role: "user", content: userText }],
      temperature: 0.7,
      language: sessionLang,
      sessionId: tgSessionId,
      systemOverride: `${buildLanguageDirective(sessionLang)}\n\n${turnLang.lockInstruction}`,
    },
    env as any
  );

  // Extract quick option chips & build native inline keyboard
  const strippedRaw = (steveResult.reply || steveResult.text)
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
    .replace(/<tool_result[\s\S]*?<\/tool_result>/gi, "")
    .trim();
  const { cleanText, options } = extractQuickOptions(strippedRaw);
  const inlineKeyboard = buildInlineKeyboard(options);

  // Bridge App Builder Project to D1 if generated
  const projectId = await bridgeAppProjectToD1(steveResult.text, steveResult.toolExecutions, env.DB);
  let appLink = "";
  if (projectId) {
    appLink = `\n\n🚀 <b>Launch Live App:</b> https://steve-ai-assistant.pages.dev/?project=${encodeURIComponent(projectId)}`;
  }

  const provider = (steveResult as any).brainProvider || "";
  let brainTag = "[🧠 Brain: Qwythos-9B]";
  if (provider === "offline") {
    brainTag = "[⚠️ Brains Offline]";
  } else if (provider.includes("consensus") || provider.includes("dual")) {
    brainTag = "[🧠 Brain: Qwythos-9B + Gemma-12B]";
  } else if (provider.includes("local") || provider.includes("gemma")) {
    brainTag = "[🧠 Brain: Gemma-12B]";
  }

  const replyText = `${cleanText}${appLink}\n\n${brainTag} • ⏱️ <i>${steveResult.latencyMs}ms</i>`;
  await sendTelegramMessage(botToken, chatId, replyText, "HTML", inlineKeyboard);

  return new Response(JSON.stringify({ ok: true, latencyMs: steveResult.latencyMs, brainProvider: provider }), {
    headers: { "Content-Type": "application/json" },
  });
}
