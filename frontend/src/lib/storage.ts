/**
 * Steve Platform - Unified Local Storage & API Key Bridge
 * Single source of truth for saving and retrieving API keys across SettingsModal, ChatView, and api.ts.
 */

export const STORAGE_KEYS = {
  GEMINI: "steve_gemini_key",
  CLAUDE: "steve_claude_key",
  OPENAI: "steve_openai_key",
  DEEPSEEK: "steve_deepseek_key",
} as const;

export interface ActiveApiKeys {
  gemini: string;
  claude: string;
  openai: string;
  deepseek: string;
}

export function getActiveApiKeys(): ActiveApiKeys {
  if (typeof window === "undefined" || !window.localStorage) {
    return { gemini: "", claude: "", openai: "", deepseek: "" };
  }

  const gemini =
    localStorage.getItem(STORAGE_KEYS.GEMINI) ||
    localStorage.getItem("steve_gemini_api_key") ||
    localStorage.getItem("geminiApiKey") ||
    localStorage.getItem("gemini_api_key") ||
    localStorage.getItem("geminiKey") ||
    "";

  const claude =
    localStorage.getItem(STORAGE_KEYS.CLAUDE) ||
    localStorage.getItem("steve_claude_api_key") ||
    localStorage.getItem("steve_anthropic_api_key") ||
    localStorage.getItem("claudeApiKey") ||
    localStorage.getItem("claude_api_key") ||
    localStorage.getItem("claudeKey") ||
    "";

  const openai =
    localStorage.getItem(STORAGE_KEYS.OPENAI) ||
    localStorage.getItem("steve_openai_api_key") ||
    localStorage.getItem("openAiApiKey") ||
    localStorage.getItem("openai_api_key") ||
    localStorage.getItem("openaiKey") ||
    "";

  const deepseek =
    localStorage.getItem(STORAGE_KEYS.DEEPSEEK) ||
    localStorage.getItem("steve_deepseek_api_key") ||
    localStorage.getItem("deepseekApiKey") ||
    localStorage.getItem("deepseek_api_key") ||
    localStorage.getItem("deepseekKey") ||
    "";

  return {
    gemini: gemini.trim(),
    claude: claude.trim(),
    openai: openai.trim(),
    deepseek: deepseek.trim(),
  };
}

export function saveApiKeys(keys: {
  gemini?: string;
  claude?: string;
  openai?: string;
  deepseek?: string;
}): void {
  if (typeof window === "undefined" || !window.localStorage) return;

  if (keys.gemini !== undefined) {
    const val = keys.gemini.trim();
    localStorage.setItem(STORAGE_KEYS.GEMINI, val);
    localStorage.setItem("steve_gemini_api_key", val);
    localStorage.setItem("geminiApiKey", val);
    localStorage.setItem("gemini_api_key", val);
    localStorage.setItem("geminiKey", val);
  }

  if (keys.claude !== undefined) {
    const val = keys.claude.trim();
    localStorage.setItem(STORAGE_KEYS.CLAUDE, val);
    localStorage.setItem("steve_claude_api_key", val);
    localStorage.setItem("steve_anthropic_api_key", val);
    localStorage.setItem("claudeApiKey", val);
    localStorage.setItem("claude_api_key", val);
    localStorage.setItem("claudeKey", val);
  }

  if (keys.openai !== undefined) {
    const val = keys.openai.trim();
    localStorage.setItem(STORAGE_KEYS.OPENAI, val);
    localStorage.setItem("steve_openai_api_key", val);
    localStorage.setItem("openAiApiKey", val);
    localStorage.setItem("openai_api_key", val);
  }

  if (keys.deepseek !== undefined) {
    const val = keys.deepseek.trim();
    localStorage.setItem(STORAGE_KEYS.DEEPSEEK, val);
    localStorage.setItem("steve_deepseek_api_key", val);
    localStorage.setItem("deepseekApiKey", val);
    localStorage.setItem("deepseek_api_key", val);
  }
}
