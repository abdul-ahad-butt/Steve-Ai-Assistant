/**
 * Telegram Webhook Handler & Bot API Client for Steve
 * Enforces strict Chat ID authorization and forwards commands to Steve agent.
 */

import { askSteve } from "./chat";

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
    allowed_updates: ["message"],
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
 * Send Chat Action (e.g. typing)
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
 * Send message to Telegram Chat
 */
export async function sendTelegramMessage(
  botToken: string,
  chatId: number | string,
  text: string,
  parseMode?: "Markdown" | "HTML"
): Promise<{ success: boolean; data?: unknown }> {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  // Telegram limit is 4096 characters per message
  const MAX_LEN = 4000;
  const chunks: string[] = [];

  if (text.length <= MAX_LEN) {
    chunks.push(text);
  } else {
    for (let i = 0; i < text.length; i += MAX_LEN) {
      chunks.push(text.substring(i, i + MAX_LEN));
    }
  }

  let lastResult: unknown = null;

  for (const chunk of chunks) {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text: chunk,
      disable_web_page_preview: true,
    };
    if (parseMode) {
      payload.parse_mode = parseMode;
    }

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      lastResult = await res.json();

      // If markdown parsing failed, retry plain text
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
    // If empty in dev, deny all by default for security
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
  const message = update.message;

  if (!message || !message.text) {
    return new Response(JSON.stringify({ ok: true, status: "ignored_non_text" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const chatId = message.chat.id;
  const userText = message.text.trim();
  const senderName = message.from?.username ? `@${message.from.username}` : message.from?.first_name || "User";

  // Access Control Check
  if (!isChatIdAllowed(chatId, env.TELEGRAM_ALLOWED_CHAT_IDS)) {
    console.warn(`[SECURITY] Blocked unauthorized Telegram message from Chat ID: ${chatId} (${senderName})`);

    const rejectionNotice =
      `🔒 <b>Steve Security Guard: Access Restricted</b>\n\n` +
      `Your Chat ID: <code>${chatId}</code> is not authorized to interact with this Steve instance.\n\n` +
      `<i>To grant access, please add your Chat ID to the <b>Telegram Integration Panel</b> in your Steve Web Dashboard.</i>`;

    await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, rejectionNotice, "HTML");

    return new Response(JSON.stringify({ ok: true, status: "unauthorized_chat_rejected" }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // Handle Telegram command shortcuts
  if (userText === "/start") {
    const welcome =
      `👋 <b>Steve Cybersecurity & Engineering Assistant</b>\n\n` +
      `Welcome, ${senderName}! Your Chat ID (<code>${chatId}</code>) is authenticated.\n\n` +
      `You can now send me technical queries, code architecture challenges, security review tasks, or operational directives directly from Telegram.\n\n` +
      `<i>Commands:</i>\n` +
      `• <code>/status</code> - Query local engine & platform telemetry\n` +
      `• <code>/help</code> - Show assistance options`;

    await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, welcome, "HTML");
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  if (userText === "/status") {
    await sendTelegramAction(env.TELEGRAM_BOT_TOKEN, chatId, "typing");
    const statusMsg =
      `🛡️ <b>Steve Platform Telemetry</b>\n\n` +
      `• <b>Edge Worker</b>: Active\n` +
      `• <b>Engine Gateway</b>: <code>${env.ENGINE_API_URL}</code>\n` +
      `• <b>Model</b>: Gemma-4-12b-it\n` +
      `• <b>Access State</b>: Authorized (${chatId})\n` +
      `• <b>Security Layer</b>: Active Webhook Verification`;

    await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, statusMsg, "HTML");
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  // Handle Workspace Human-in-the-Loop Approvals (Phase 6)
  if (userText.startsWith("/approve")) {
    const approvalId = userText.replace("/approve", "").trim();
    if (!approvalId) {
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, "⚠️ Usage: <code>/approve &lt;approval_id&gt;</code>", "HTML");
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }
    await sendTelegramAction(env.TELEGRAM_BOT_TOKEN, chatId, "typing");
    const { WorkspaceService } = await import("./tools/workspace");
    const ws = new WorkspaceService(env.DB, env.ENGINE_API_URL);
    const res = await ws.approve(approvalId, `telegram_${senderName}`);
    if (res.success) {
      const outputPreview = res.result ? `\n\n<b>Output:</b>\n<pre>${JSON.stringify(res.result, null, 2).slice(0, 1500)}</pre>` : "";
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, `✅ <b>Action Approved & Executed!</b>\nRequest: <code>${approvalId}</code>${outputPreview}`, "HTML");
    } else {
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, `❌ <b>Approval Failed:</b> ${res.error || "Unknown error"}`, "HTML");
    }
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  if (userText.startsWith("/reject")) {
    const parts = userText.replace("/reject", "").trim().split(/\s+/);
    const approvalId = parts[0];
    const reason = parts.slice(1).join(" ") || "Rejected via Telegram";
    if (!approvalId) {
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, "⚠️ Usage: <code>/reject &lt;approval_id&gt; [reason]</code>", "HTML");
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }
    const { WorkspaceService } = await import("./tools/workspace");
    const ws = new WorkspaceService(env.DB, env.ENGINE_API_URL);
    const res = await ws.reject(approvalId, `telegram_${senderName}`, reason);
    if (res.success) {
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, `🚫 <b>Action Rejected.</b> Request <code>${approvalId}</code> was cancelled.`, "HTML");
    } else {
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, `❌ <b>Rejection Failed:</b> ${res.error || "Unknown error"}`, "HTML");
    }
    return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
  }

  // Forward conversation prompt through Dual-Brain Orchestrator (Qwythos-9B Primary + Gemma-4-12B Secondary)
  await sendTelegramAction(env.TELEGRAM_BOT_TOKEN, chatId, "typing");

  const engineUrl = env.ENGINE_API_URL || "http://127.0.0.1:8000";
  const steveResult = await askSteve(
    engineUrl,
    {
      messages: [{ role: "user", content: userText }],
      temperature: 0.7,
    },
    env as any
  );

  const provider = (steveResult as any).brainProvider || "";
  let brainTag = "[🧠 Brain: Qwythos-9B]";
  if (provider.includes("consensus")) {
    brainTag = "[🧠 Brain: Qwythos-9B + Gemma-4-12B]";
  } else if (provider.includes("local")) {
    brainTag = "[🧠 Brain: Gemma-4-12B]";
  } else if (provider.includes("colab")) {
    brainTag = "[🧠 Brain: Qwythos-9B]";
  } else {
    brainTag = "[☁️ Brain: Cloud Fallback]";
  }

  const replyText = `${steveResult.text}\n\n${brainTag} • ⏱️ <i>${steveResult.latencyMs}ms</i>`;
  await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, replyText);

  return new Response(JSON.stringify({ ok: true, latencyMs: steveResult.latencyMs, brainProvider: provider }), {
    headers: { "Content-Type": "application/json" },
  });
}
