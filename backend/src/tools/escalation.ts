/**
 * Escalation Model Adapter (Phase 5)
 * Safely escalates hard or failed tasks to frontier models (Anthropic Claude or OpenAI)
 * when configured by the user. If no key is configured, gracefully advises the user.
 */

import { ChatMessage, EscalationConfig } from "../types";

export interface EscalationResult {
  escalated: boolean;
  provider?: "anthropic" | "openai" | "none";
  text: string;
  error?: string;
}

export async function escalateTask(options: {
  messages: ChatMessage[];
  systemPrompt?: string;
  config?: EscalationConfig;
  env?: any;
}): Promise<EscalationResult> {
  const allowEscalation =
    options.config?.allowEscalation ??
    (options.env?.ALLOW_FRONTIER_ESCALATION === "true" || options.env?.ALLOW_FRONTIER_ESCALATION === true);

  const anthropicKey = (options.config?.anthropicApiKey || options.env?.ANTHROPIC_API_KEY || "").trim();
  const openAiKey = (options.config?.openaiApiKey || options.env?.OPENAI_API_KEY || "").trim();

  // If user has not enabled escalation or neither key is present
  if (!allowEscalation || (!anthropicKey && !openAiKey)) {
    return {
      escalated: false,
      provider: "none",
      text: "Configured model could not resolve this. Add an Anthropic or OpenAI API key in Settings to enable escalation.",
    };
  }

  // 1. Try Anthropic Claude if key provided
  if (anthropicKey) {
    try {
      const systemContent = options.systemPrompt || "You are an expert AI assistant specializing in software engineering and security.";
      const formattedMessages = options.messages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
        }));

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: "claude-3-5-sonnet-20241022",
          max_tokens: 2048,
          system: systemContent,
          messages: formattedMessages,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as any;
        const textBlock = data.content?.find((c: any) => c.type === "text");
        if (textBlock && textBlock.text) {
          return {
            escalated: true,
            provider: "anthropic",
            text: textBlock.text,
          };
        }
      } else {
        const errData = await res.text();
        console.warn(`[ESCALATION] Anthropic API rejected request (${res.status}): ${errData}`);
      }
    } catch (e) {
      console.warn("[ESCALATION] Anthropic request failure:", e);
    }
  }

  // 2. Try OpenAI if key provided
  if (openAiKey) {
    try {
      const messagesPayload: any[] = [];
      if (options.systemPrompt) {
        messagesPayload.push({ role: "system", content: options.systemPrompt });
      }
      for (const m of options.messages) {
        if (m.role !== "system") {
          messagesPayload.push({ role: m.role, content: m.content });
        }
      }

      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o",
          messages: messagesPayload,
          max_tokens: 2048,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as any;
        const reply = data.choices?.[0]?.message?.content;
        if (reply) {
          return {
            escalated: true,
            provider: "openai",
            text: reply,
          };
        }
      } else {
        const errData = await res.text();
        console.warn(`[ESCALATION] OpenAI API rejected request (${res.status}): ${errData}`);
      }
    } catch (e) {
      console.warn("[ESCALATION] OpenAI request failure:", e);
    }
  }

  // Fallback if APIs failed or could not be reached
  return {
    escalated: false,
    provider: "none",
    text: "Configured model could not resolve this. Add an Anthropic or OpenAI API key in Settings to enable escalation.",
    error: "Frontier API connection failed or keys were invalid.",
  };
}
